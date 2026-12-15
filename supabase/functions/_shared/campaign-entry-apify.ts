/**
 * Comment monitoring for campaign entry triggers, scraped with Apify.
 *
 * Unipile is for connections and messaging only. Watching comments, on your own
 * posts or a competitor's, is scraping, so it runs on harvestapi actors:
 *   - harvestapi/linkedin-post-comments  → one watched post
 *   - harvestapi/linkedin-profile-posts  → a watched profile or company page
 *     (its recent posts plus their comments, in one run)
 *
 * Runs are async. Each worker tick (every 5 min) first ingests finished runs,
 * a bounded slice at a time (ingest_offset), then starts runs for sources that
 * are due. One row per (organization, source) in campaign_trigger_apify_sources,
 * shared by every campaign and trigger that watches the same post or profile;
 * enqueueCampaignEntryEvent fans each comment out to the matching triggers.
 */
import { decryptApiKey } from './apify-leads-utils.ts';
import { enqueueCampaignEntryEvent } from './campaign-entry-events.ts';
import { entryTriggerProblem, isCommentEntryTrigger, normalizeEntryPostId, normalizeEntryProfileUrl, type CampaignEntryTrigger } from './campaign-entry-rules.ts';

const APIFY = 'https://api.apify.com/v2';
const COMMENTS_ACTOR = 'harvestapi~linkedin-post-comments';
const PROFILE_POSTS_ACTOR = 'harvestapi~linkedin-profile-posts';
const POST_INTERVAL_MS = 60 * 60_000;
const PROFILE_INTERVAL_MS = 3 * 60 * 60_000;
const RUN_STALL_MS = 60 * 60_000;
const MAX_STARTS_PER_TICK = 8;
const MAX_COMMENTS_PER_TICK = 120;
const INGEST_BUDGET_MS = 40_000;
const PAGE_SIZE = 200;

type Kind = 'post' | 'profile';
interface WantedSource { organizationId: string; key: string; kind: Kind; target: string; startedAt: string }
interface SourceRow {
  organization_id: string; source_key: string; kind: Kind; target: string;
  run_id: string | null; dataset_id: string | null; run_started_at: string | null; ingest_offset: number;
  started_at: string; checked_at: string | null; last_success_at: string | null;
}
type Item = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
type Db = any;

const str = (value: unknown) => (typeof value === 'string' ? value : value == null ? '' : String(value));
const cleanUrl = (value: string) => value.split(/[?#]/)[0].replace(/\/+$/, '');

function postUrl(target: string): string {
  return target.startsWith('urn:li:') ? `https://www.linkedin.com/feed/update/${target}/` : target;
}

/** Org's own Apify key first, then the platform key (same order as linkedin-profile-fetch). */
async function apifyToken(supabase: Db, orgId: string, cache: Map<string, string | null>): Promise<string | null> {
  if (cache.has(orgId)) return cache.get(orgId)!;
  let token: string | null = null;
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
  if (encryptionKey) {
    const { data } = await supabase.from('api_keys').select('key_encrypted').eq('organization_id', orgId).eq('provider', 'apify').eq('is_valid', true).maybeSingle();
    if (data?.key_encrypted) {
      try { token = await decryptApiKey(data.key_encrypted, encryptionKey); } catch { token = null; }
    }
  }
  token = token || Deno.env.get('APIFY_TOKEN') || Deno.env.get('APIFY_API_TOKEN') || null;
  cache.set(orgId, token);
  return token;
}

/** Every post and profile watched by an enabled comment trigger of an active campaign. */
function wantedSources(campaigns: { organization_id: string; started_at: string | null; entry_triggers: unknown }[]): Map<string, WantedSource> {
  const sources = new Map<string, WantedSource>();
  for (const campaign of campaigns) {
    for (const rule of (Array.isArray(campaign.entry_triggers) ? campaign.entry_triggers : []) as CampaignEntryTrigger[]) {
      if (!rule?.enabled || !isCommentEntryTrigger(rule) || entryTriggerProblem(rule)) continue;
      const baseline = Math.max(Date.parse(campaign.started_at || '1970-01-01'), Date.parse(rule.createdAt || campaign.started_at || '1970-01-01'));
      if (!Number.isFinite(baseline)) continue;
      const startedAt = new Date(baseline).toISOString();
      const put = (kind: Kind, target: string) => {
        if (!target) return;
        const key = `${kind}:${target}`;
        const id = `${campaign.organization_id}|${key}`;
        const previous = sources.get(id);
        if (!previous || Date.parse(startedAt) < Date.parse(previous.startedAt)) {
          sources.set(id, { organizationId: campaign.organization_id, key, kind, target, startedAt });
        }
      };
      for (const value of (rule.postIds || []).slice(0, 20)) put('post', normalizeEntryPostId(value));
      for (const value of (rule.profileUrls || []).slice(0, 10)) put('profile', normalizeEntryProfileUrl(value));
    }
  }
  return sources;
}

/** Comments in a dataset, with the post they belong to when the run returned posts too. */
function commentsOf(items: Item[]): { comment: Item; post: Item | null }[] {
  const posts = new Map<string, Item>();
  for (const item of items) if (str(item.type) === 'post' && item.id) posts.set(str(item.id), item);
  const out: { comment: Item; post: Item | null }[] = [];
  for (const item of items) {
    if (str(item.type) === 'post') {
      for (const nested of Array.isArray(item.comments) ? item.comments as Item[] : []) out.push({ comment: nested, post: item });
    } else if (str(item.type) === 'comment' || (item.actor && 'commentary' in item)) {
      out.push({ comment: item, post: posts.get(str(item.postId)) ?? null });
    }
  }
  return out;
}

async function startRun(token: string, source: SourceRow | WantedSource & { last_success_at?: string | null }): Promise<{ id: string; datasetId: string }> {
  const recent = source.last_success_at && Date.now() - Date.parse(source.last_success_at) < 20 * 60 * 60_000;
  const input = source.kind === 'post'
    ? { posts: [postUrl(source.target)], maxItems: 100, postedLimit: recent ? '24h' : 'week', scrapeReplies: false, profileScraperMode: 'short' }
    : {
      targetUrls: [source.target], maxPosts: 5, postedLimit: 'month', includeReposts: false, includeQuotePosts: true,
      scrapeComments: true, maxComments: 50, commentsPostedLimit: recent ? '24h' : 'week', scrapeReactions: false,
    };
  const actor = source.kind === 'post' ? COMMENTS_ACTOR : PROFILE_POSTS_ACTOR;
  const response = await fetch(`${APIFY}/acts/${actor}/runs?token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Apify start failed (${response.status})`);
  const data = (await response.json())?.data ?? {};
  if (!data.id || !data.defaultDatasetId) throw new Error('Apify start returned no run');
  return { id: data.id, datasetId: data.defaultDatasetId };
}

async function runStatus(token: string, runId: string): Promise<string> {
  const response = await fetch(`${APIFY}/actor-runs/${runId}?token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Apify run lookup failed (${response.status})`);
  return str((await response.json())?.data?.status);
}

async function datasetPage(token: string, datasetId: string, offset: number): Promise<Item[]> {
  const params = new URLSearchParams({ token, format: 'json', clean: 'true', offset: String(offset), limit: String(PAGE_SIZE) });
  const response = await fetch(`${APIFY}/datasets/${datasetId}/items?${params}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Apify dataset read failed (${response.status})`);
  const items = await response.json();
  return Array.isArray(items) ? items : [];
}

/** Queue one comment as a post_comment entry event. Returns how many triggers it was queued for. */
async function queueComment(supabase: Db, row: SourceRow, comment: Item, post: Item | null, ownProfiles: Set<string>): Promise<number> {
  const actor = (comment.actor ?? comment.author) as Item | undefined;
  const commentId = str(comment.id);
  const platformId = str(actor?.id);
  const occurredAt = str(comment.createdAt) || (comment.createdAtTimestamp ? new Date(Number(comment.createdAtTimestamp)).toISOString() : '');
  const when = Date.parse(occurredAt);
  if (!actor || !commentId || !platformId || !Number.isFinite(when) || when < Date.parse(row.started_at)) return 0;
  // The post's author replying under their own post is not a lead.
  if (actor.author === true) return 0;
  const profileUrl = cleanUrl(str(actor.linkedinUrl));
  if (!profileUrl || profileUrl.includes('/company/')) return 0;
  if (ownProfiles.has(normalizeEntryProfileUrl(profileUrl))) return 0;
  const postAuthor = post?.author as Item | undefined;
  if (postAuthor?.linkedinUrl && normalizeEntryProfileUrl(str(postAuthor.linkedinUrl)) === normalizeEntryProfileUrl(profileUrl)) return 0;

  const { data: contactId, error } = await supabase.rpc('resolve_campaign_entry_contact', {
    p_org: row.organization_id, p_account: null, p_platform_id: platformId, p_name: str(actor.name) || platformId,
    p_profile_url: profileUrl, p_job_title: str(actor.position) || null, p_avatar: str(actor.pictureUrl) || null,
  });
  if (error || !contactId) throw new Error(error?.message || 'Commenter could not be resolved');

  const postId = row.kind === 'post' ? row.target : `urn:li:activity:${str(comment.postId) || str(post?.id)}`;
  const queued = await enqueueCampaignEntryEvent(supabase, {
    organizationId: row.organization_id, accountId: null, type: 'post_comment', eventId: `comment:li:${commentId}`,
    contactId, channel: 'linkedin', text: str(comment.commentary ?? comment.text), postId,
    profileUrl: row.kind === 'profile' ? row.target : undefined,
    context: {
      native: true, source: 'apify', platformUserId: platformId, commentId, occurredAt: new Date(when).toISOString(),
      commentUrl: str(comment.linkedinUrl) || null, postUrl: str(post?.linkedinUrl) || postUrl(postId),
      monitoredProfile: row.kind === 'profile' ? row.target : null,
      postAuthor: str(postAuthor?.name) || null,
    },
  });
  return queued.queued;
}

/** LinkedIn profiles of the org's own connected accounts; their comments are never leads. */
async function ownProfilesFor(supabase: Db, orgId: string, cache: Map<string, Set<string>>): Promise<Set<string>> {
  if (cache.has(orgId)) return cache.get(orgId)!;
  const { data } = await supabase.from('unipile_accounts').select('profile_url').eq('organization_id', orgId).eq('provider', 'LINKEDIN');
  const set = new Set<string>(((data || []) as { profile_url: string | null }[]).map(a => normalizeEntryProfileUrl(a.profile_url || '')).filter(Boolean));
  cache.set(orgId, set);
  return set;
}

/** Full row (kind/target/started_at known): insert or update. */
async function upsertRow(supabase: Db, row: Partial<SourceRow> & { organization_id: string; source_key: string; kind: Kind; target: string; started_at: string }, extra: Record<string, unknown> = {}) {
  const { error } = await supabase.from('campaign_trigger_apify_sources').upsert({ ...row, ...extra, updated_at: new Date().toISOString() }, { onConflict: 'organization_id,source_key' });
  if (error) throw new Error(error.message);
}

/** Existing row: patch only the given columns. */
async function saveRow(supabase: Db, row: Partial<SourceRow> & { organization_id: string; source_key: string }, extra: Record<string, unknown> = {}) {
  const { organization_id, source_key, ...patch } = row;
  const { error } = await supabase.from('campaign_trigger_apify_sources').update({ ...patch, ...extra, updated_at: new Date().toISOString() })
    .eq('organization_id', organization_id).eq('source_key', source_key);
  if (error) throw new Error(error.message);
}

export async function pollCampaignCommentMonitors(supabase: Db): Promise<{ started: number; ingested: number; queued: number; errors: string[] }> {
  const result = { started: 0, ingested: 0, queued: 0, errors: [] as string[] };
  const { data: campaigns, error } = await supabase.from('linkedin_campaigns').select('organization_id, started_at, entry_triggers').eq('status', 'active');
  if (error) throw new Error(error.message);
  const wanted = wantedSources(campaigns || []);
  const orgIds = [...new Set([...wanted.values()].map(s => s.organizationId))];
  const { data: rowsData, error: rowsError } = await supabase.from('campaign_trigger_apify_sources')
    .select('organization_id,source_key,kind,target,run_id,dataset_id,run_started_at,ingest_offset,started_at,checked_at,last_success_at')
    .or(`run_id.not.is.null${orgIds.length ? `,organization_id.in.(${orgIds.join(',')})` : ''}`);
  if (rowsError) throw new Error(rowsError.message);
  const rows = new Map<string, SourceRow>(((rowsData || []) as SourceRow[]).map(row => [`${row.organization_id}|${row.source_key}`, row]));
  const tokens = new Map<string, string | null>();
  const ownProfiles = new Map<string, Set<string>>();
  const tickStarted = Date.now();
  let commentBudget = MAX_COMMENTS_PER_TICK;

  // 1. Finish runs that are in flight.
  for (const [id, row] of rows) {
    if (!row.run_id || !row.dataset_id) continue;
    if (Date.now() - tickStarted > INGEST_BUDGET_MS || commentBudget <= 0) break;
    const token = await apifyToken(supabase, row.organization_id, tokens);
    try {
      if (!token) throw new Error('No Apify key');
      if (!wanted.has(id)) { await saveRow(supabase, { organization_id: row.organization_id, source_key: row.source_key, run_id: null, dataset_id: null, run_started_at: null, ingest_offset: 0 }); continue; }
      const status = await runStatus(token, row.run_id);
      if (['READY', 'RUNNING'].includes(status)) {
        if (row.run_started_at && Date.now() - Date.parse(row.run_started_at) > RUN_STALL_MS) throw new Error('Apify run stalled');
        continue;
      }
      if (status !== 'SUCCEEDED') throw new Error(`Apify run ${status.toLowerCase() || 'unknown'}`);
      const own = await ownProfilesFor(supabase, row.organization_id, ownProfiles);
      let offset = row.ingest_offset || 0;
      let done = false;
      while (!done && commentBudget > 0 && Date.now() - tickStarted < INGEST_BUDGET_MS) {
        const page = await datasetPage(token, row.dataset_id, offset);
        if (!page.length) { done = true; break; }
        for (const { comment, post } of commentsOf(page)) {
          try { result.queued += await queueComment(supabase, row, comment, post, own); }
          catch (err) { result.errors.push(`${row.source_key}: ${err instanceof Error ? err.message : 'comment failed'}`); }
          commentBudget--;
        }
        // A page is the unit of progress; a page is never half-ingested across ticks.
        offset += page.length;
        if (page.length < PAGE_SIZE) done = true;
      }
      if (done) {
        const now = new Date().toISOString();
        await saveRow(supabase, { organization_id: row.organization_id, source_key: row.source_key, run_id: null, dataset_id: null, run_started_at: null, ingest_offset: 0, checked_at: now, last_success_at: now }, { last_error: null });
        row.run_id = null; row.checked_at = now; row.last_success_at = now;
        result.ingested++;
      } else {
        await saveRow(supabase, { organization_id: row.organization_id, source_key: row.source_key, ingest_offset: offset });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Apify run failed';
      result.errors.push(`${row.source_key}: ${message}`);
      // Clear the run so the source is retried on its next interval rather than stuck.
      await saveRow(supabase, { organization_id: row.organization_id, source_key: row.source_key, run_id: null, dataset_id: null, run_started_at: null, ingest_offset: 0, checked_at: new Date().toISOString() }, { last_error: message.slice(0, 500) });
      row.run_id = null; row.checked_at = new Date().toISOString();
    }
  }

  // 2. Start runs for sources that are due, least recently checked first.
  const due = [...wanted.entries()].filter(([id, source]) => {
    const row = rows.get(id);
    if (row?.run_id) return false;
    const interval = source.kind === 'post' ? POST_INTERVAL_MS : PROFILE_INTERVAL_MS;
    return !row?.checked_at || Date.now() - Date.parse(row.checked_at) >= interval;
  }).sort(([a], [b]) => Date.parse(rows.get(a)?.checked_at || '1970-01-01') - Date.parse(rows.get(b)?.checked_at || '1970-01-01'))
    .slice(0, MAX_STARTS_PER_TICK);
  for (const [id, source] of due) {
    const row = rows.get(id);
    // The earliest activation wins; later rules on the same source filter by their own baseline in enqueue.
    const startedAt = row?.started_at && Date.parse(row.started_at) < Date.parse(source.startedAt) ? row.started_at : source.startedAt;
    const base = { organization_id: source.organizationId, source_key: source.key, kind: source.kind, target: source.target, started_at: startedAt };
    try {
      const token = await apifyToken(supabase, source.organizationId, tokens);
      if (!token) throw new Error('No Apify key. Connect Apify in Settings → Integrations.');
      const run = await startRun(token, { ...source, last_success_at: row?.last_success_at ?? null });
      await upsertRow(supabase, { ...base, run_id: run.id, dataset_id: run.datasetId, run_started_at: new Date().toISOString(), ingest_offset: 0 });
      result.started++;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Apify start failed';
      result.errors.push(`${source.key}: ${message}`);
      await upsertRow(supabase, { ...base, checked_at: new Date().toISOString() }, { last_error: message.slice(0, 500) });
    }
  }
  return result;
}
