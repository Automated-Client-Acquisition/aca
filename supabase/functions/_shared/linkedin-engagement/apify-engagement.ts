/**
 * LinkedIn post engagement scraped with Apify (harvestapi actors).
 *
 * Unipile is for connections and messaging only; reading who reacted to or
 * commented on a post is scraping, so it runs here instead of through a user's
 * LinkedIn account:
 *   - harvestapi/linkedin-post-reactions  ($0.002 per reaction)
 *   - harvestapi/linkedin-post-comments   ($0.002 per comment)
 *   - harvestapi/linkedin-profile-posts   ($0.002 per post, + per reaction/comment if scraped)
 *
 * Runs are async: callers start a run, keep {runId, datasetId, offset} in their
 * own state, and ingest the dataset on later invocations. Every run carries a
 * maxTotalChargeUsd ceiling so a single source can never run away with credit.
 *
 * Engagers are normalized to the shape processUser() expects. provider_id is
 * the ACoAA… member id, the same id Unipile returned, so contacts and identities
 * created by the old Unipile path still dedup.
 */

import { decryptApiKey } from '../apify-leads-utils.ts';

const APIFY = 'https://api.apify.com/v2';
export const REACTIONS_ACTOR = 'harvestapi~linkedin-post-reactions';
export const COMMENTS_ACTOR = 'harvestapi~linkedin-post-comments';
export const PROFILE_POSTS_ACTOR = 'harvestapi~linkedin-profile-posts';
/** Per-result price on the FREE/BRONZE tier; used to size maxTotalChargeUsd. */
export const PRICE_PER_RESULT_USD = 0.002;
export const DATASET_PAGE_SIZE = 200;

// deno-lint-ignore no-explicit-any
type Db = any;
export type Item = Record<string, unknown>;

export type ApifyRunStatus = 'READY' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMING-OUT' | 'TIMED-OUT' | 'ABORTING' | 'ABORTED' | string;

export interface ApifyRun {
  id: string;
  datasetId: string;
}

const str = (value: unknown) => (typeof value === 'string' ? value : value == null ? '' : String(value));

/** Org's own Apify key first, then the platform key (same order as campaign comment triggers). */
export async function apifyTokenForOrg(supabase: Db, orgId: string, cache?: Map<string, string | null>): Promise<string | null> {
  if (cache?.has(orgId)) return cache.get(orgId)!;
  let token: string | null = null;
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
  if (encryptionKey) {
    const { data } = await supabase.from('api_keys').select('key_encrypted')
      .eq('organization_id', orgId).eq('provider', 'apify').eq('is_valid', true).maybeSingle();
    if (data?.key_encrypted) {
      try { token = await decryptApiKey(data.key_encrypted, encryptionKey); } catch { token = null; }
    }
  }
  token = token || Deno.env.get('APIFY_TOKEN') || Deno.env.get('APIFY_API_TOKEN') || null;
  cache?.set(orgId, token);
  return token;
}

export const NO_APIFY_KEY = 'No Apify key. Connect Apify in Settings → Integrations.';

/** Start an actor run. maxChargeUsd is a hard ceiling Apify enforces on pay-per-event actors. */
export async function startActorRun(token: string, actor: string, input: Item, maxChargeUsd: number): Promise<ApifyRun> {
  const params = new URLSearchParams({ token, maxTotalChargeUsd: maxChargeUsd.toFixed(2) });
  const response = await fetch(`${APIFY}/acts/${actor}/runs?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Apify start failed (${response.status}): ${text.substring(0, 200)}`);
  }
  const data = (await response.json())?.data ?? {};
  if (!data.id || !data.defaultDatasetId) throw new Error('Apify start returned no run');
  return { id: data.id, datasetId: data.defaultDatasetId };
}

/** Run status. waitSecs > 0 long-polls Apify until the run finishes or the wait elapses (max 60). */
export async function getRunStatus(token: string, runId: string, waitSecs = 0): Promise<ApifyRunStatus> {
  const params = new URLSearchParams({ token });
  if (waitSecs > 0) params.set('waitForFinish', String(Math.min(60, waitSecs)));
  const response = await fetch(`${APIFY}/actor-runs/${runId}?${params}`, { signal: AbortSignal.timeout((waitSecs + 15) * 1000) });
  if (!response.ok) throw new Error(`Apify run lookup failed (${response.status})`);
  return str((await response.json())?.data?.status);
}

export async function abortRun(token: string, runId: string): Promise<void> {
  await fetch(`${APIFY}/actor-runs/${runId}/abort?token=${encodeURIComponent(token)}`, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

export async function readDatasetPage(token: string, datasetId: string, offset: number, limit = DATASET_PAGE_SIZE): Promise<Item[]> {
  const params = new URLSearchParams({ token, format: 'json', clean: 'true', offset: String(offset), limit: String(limit) });
  const response = await fetch(`${APIFY}/datasets/${datasetId}/items?${params}`, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Apify dataset read failed (${response.status})`);
  const items = await response.json();
  return Array.isArray(items) ? items : [];
}

/** Synchronous run for small request/response callers. Throws on actor failure or timeout. */
export async function runActorSync(token: string, actor: string, input: Item, maxChargeUsd: number, timeoutSecs = 120): Promise<Item[]> {
  const params = new URLSearchParams({ token, format: 'json', clean: 'true', timeout: String(timeoutSecs), maxTotalChargeUsd: maxChargeUsd.toFixed(2) });
  const response = await fetch(`${APIFY}/acts/${actor}/run-sync-get-dataset-items?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout((timeoutSecs + 20) * 1000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Apify run failed (${response.status}): ${text.substring(0, 200)}`);
  }
  const items = await response.json();
  return Array.isArray(items) ? items : [];
}

export const RUN_IN_FLIGHT = new Set(['READY', 'RUNNING']);

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** LinkedIn's reaction names (what the UI stores) → the actor's enum. */
const REACTION_FILTER_MAP: Record<string, string> = {
  LIKE: 'LIKE',
  CELEBRATE: 'PRAISE', PRAISE: 'PRAISE',
  SUPPORT: 'APPRECIATION', APPRECIATION: 'APPRECIATION',
  LOVE: 'EMPATHY', EMPATHY: 'EMPATHY',
  INSIGHTFUL: 'INTEREST', INTEREST: 'INTEREST',
  FUNNY: 'ENTERTAINMENT', ENTERTAINMENT: 'ENTERTAINMENT',
};
const ALL_ACTOR_REACTIONS = new Set(Object.values(REACTION_FILTER_MAP));

/** Actor reactionTypeFilter, or undefined when the selection means "all types". */
export function actorReactionFilter(reactionTypes: string[] | undefined): string[] | undefined {
  const mapped = [...new Set((reactionTypes || []).map(t => REACTION_FILTER_MAP[t.toUpperCase()]).filter(Boolean))];
  if (mapped.length === 0 || mapped.length >= ALL_ACTOR_REACTIONS.size) return undefined;
  return mapped;
}

export function reactionsInput(postUrl: string, maxItems: number, reactionTypes?: string[]): Item {
  const filter = actorReactionFilter(reactionTypes);
  return { posts: [postUrl], maxItems, profileScraperMode: 'short', ...(filter ? { reactionTypeFilter: filter } : {}) };
}

/** postedLimit undefined = every comment on the post. */
export function commentsInput(postUrl: string, maxItems: number, postedLimit?: '24h' | 'week' | 'month'): Item {
  return { posts: [postUrl], maxItems, scrapeReplies: false, profileScraperMode: 'short', ...(postedLimit ? { postedLimit } : {}) };
}

/** Map a lookback in days to the profile-posts postedLimit enum (0/undefined = cap at 3 months). */
export function postedLimitForDays(days: number | undefined): string {
  if (!days || days <= 0) return '3months';
  if (days <= 1) return '24h';
  if (days <= 7) return 'week';
  if (days <= 31) return 'month';
  if (days <= 92) return '3months';
  if (days <= 183) return '6months';
  return 'year';
}

/** Normalize a post URL or URN into something the actors accept. */
export function actorPostUrl(urlOrUrn: string): string {
  const value = urlOrUrn.trim();
  if (value.startsWith('urn:li:')) return `https://www.linkedin.com/feed/update/${value}/`;
  if (/^\d{15,}$/.test(value)) return `https://www.linkedin.com/feed/update/urn:li:activity:${value}/`;
  return value;
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

export interface Engager {
  kind: 'reaction' | 'comment';
  userId: string;
  /** processUser() input shape. */
  author: Item;
  postId: string;
  reactionType?: string;
  commentText?: string;
  occurredAt?: string;
}

const cleanUrl = (value: string) => value.split(/[?#]/)[0].replace(/\/+$/, '');

function toEngager(kind: 'reaction' | 'comment', item: Item, fallbackPostId: string): Engager | null {
  const actor = (item.actor ?? (typeof item.author === 'object' ? item.author : null)) as Item | null;
  if (!actor) return null;
  // The post author replying under their own post is not a lead.
  if (actor.author === true) return null;
  const userId = str(actor.id);
  const profileUrl = cleanUrl(str(actor.linkedinUrl));
  // Company pages react and comment too; they are not people.
  if (!userId || profileUrl.includes('/company/') || userId.startsWith('urn:li:fsd_company')) return null;
  const name = str(actor.name) || [str(actor.firstName), str(actor.lastName)].filter(Boolean).join(' ');
  return {
    kind,
    userId,
    author: {
      provider_id: userId,
      name: name || undefined,
      first_name: str(actor.firstName) || undefined,
      last_name: str(actor.lastName) || undefined,
      headline: str(actor.position) || str(actor.headline) || undefined,
      profile_picture_url: str(actor.pictureUrl) || str((actor.picture as Item | undefined)?.url) || undefined,
      profile_url: profileUrl || undefined,
    },
    postId: str(item.postId) || fallbackPostId,
    reactionType: kind === 'reaction' ? str(item.reactionType) || undefined : undefined,
    commentText: kind === 'comment' ? str(item.commentary ?? item.text) || undefined : undefined,
    occurredAt: kind === 'comment' ? str(item.createdAt) || undefined : undefined,
  };
}

/**
 * Engagers in a dataset page from any of the three actors. profile-posts emits
 * engagement both as standalone items and nested in each post, so callers
 * should dedup by userId (they already do, via processed ids).
 */
export function engagersOf(items: Item[], defaultKind?: 'reaction' | 'comment'): Engager[] {
  const out: Engager[] = [];
  for (const item of items) {
    const type = str(item.type);
    if (type === 'post') {
      const postId = str(item.id);
      for (const nested of Array.isArray(item.reactions) ? item.reactions as Item[] : []) {
        const e = toEngager('reaction', nested, postId); if (e) out.push(e);
      }
      for (const nested of Array.isArray(item.comments) ? item.comments as Item[] : []) {
        const e = toEngager('comment', nested, postId); if (e) out.push(e);
      }
      continue;
    }
    const kind: 'reaction' | 'comment' | undefined = type === 'reaction' || 'reactionType' in item ? 'reaction'
      : type === 'comment' || 'commentary' in item ? 'comment'
      : defaultKind;
    if (!kind) continue;
    const e = toEngager(kind, item, '');
    if (e) out.push(e);
  }
  return out;
}

export interface ProfilePost {
  activityId: string;
  url: string;
  postedAt: number | null;
  isRepost: boolean;
  reactionCount: number | null;
  commentCount: number | null;
}

/** Posts in a profile-posts dataset page, with their engagement counts. */
export function postsOf(items: Item[]): ProfilePost[] {
  const out: ProfilePost[] = [];
  for (const item of items) {
    if (str(item.type) && str(item.type) !== 'post') continue;
    const activityId = str(item.id).replace(/^urn:li:(activity|share|ugcPost):/, '');
    if (!/^\d+$/.test(activityId)) continue;
    const postedAt = item.postedAt as Item | string | undefined;
    const ts = typeof postedAt === 'string' ? Date.parse(postedAt)
      : postedAt ? Number(postedAt.timestamp) || Date.parse(str(postedAt.date)) : NaN;
    const engagement = (item.engagement ?? {}) as Item;
    const reactions = Array.isArray(engagement.reactions)
      ? (engagement.reactions as Item[]).reduce((sum, r) => sum + (Number(r.count) || 0), 0)
      : typeof engagement.likes === 'number' ? engagement.likes as number : null;
    const comments = typeof engagement.comments === 'number' ? engagement.comments as number : null;
    out.push({
      activityId,
      url: str(item.linkedinUrl) || `https://www.linkedin.com/feed/update/urn:li:activity:${activityId}/`,
      postedAt: Number.isFinite(ts) ? ts : null,
      isRepost: !!(item.repostedBy || item.isRepost || item.header && /reposted/i.test(str((item.header as Item).text))),
      reactionCount: reactions,
      commentCount: comments,
    });
  }
  return out;
}
