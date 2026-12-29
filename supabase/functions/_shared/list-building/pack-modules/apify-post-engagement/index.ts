/**
 * LinkedIn Post Engagement pack module — pack_key `linkedin_post_engagement`.
 *
 * Pulls everyone who reacted to (or commented on) one or more target
 * LinkedIn posts. Use cases:
 *   - "Who liked our launch post?" → content-warmed inbound leads
 *   - "Who reacted to a competitor's product announcement?" → defection signals
 *
 * Backed by harvestapi actors:
 *   - harvestapi/linkedin-post-reactions  (S6mgSO5lezSZKi0zN)
 *   - harvestapi/linkedin-post-comments   (ZI6ykbLlGS3APaPE8)
 *
 * Async pattern (mirrors signalbase): kickoff() POSTs to the actor,
 * returns AsyncRunHandle immediately. apify-poller resumes when Apify
 * marks the run SUCCEEDED, calls mapRecord() on each dataset item.
 *
 * Cost: $0.002 per result (short profile mode). A 200-reactor post ≈ $0.40.
 * Every run carries a maxTotalChargeUsd ceiling.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey } from '../../../apify-leads-utils.ts';
import { splitDisplayName } from '../../../linkedin-engagement/display-name.ts';
import type { PackModule, AsyncRunHandle, DiscoveryRecord, PackRunConfig } from '../types.ts';

const REACTIONS_ACTOR = 'harvestapi~linkedin-post-reactions';
const COMMENTS_ACTOR = 'harvestapi~linkedin-post-comments';
const PROFILE_POSTS_ACTOR = 'harvestapi~linkedin-profile-posts';

interface PostEngagementConfig {
  /** Mode A — specific post URLs to scrape commenters/reactors from. */
  post_urls?: string[];
  /**
   * Mode B — competitor / thought-leader profile URLs to MONITOR. We pull
   * their recent posts via harvestapi/linkedin-profile-posts (one actor
   * call covers posts + reactions + comments per post). Each refresh
   * checks for new posts since `posts_lookback`.
   */
  monitor_profile_urls?: string[];
  /** Which engagement types to pull (Mode A only). Default: both. */
  engagement_types?: Array<'reactions' | 'comments'>;
  /** Hard cap per actor run. 0 = all engagers, or 10..5000. Default 500. */
  limit?: number;
  /** Mode A — comment-side lookback. '24h' | 'week' | 'month'. */
  comments_lookback?: '24h' | 'week' | 'month';
  /** Mode B — how recent the monitored profile's posts must be. Default 'week'. */
  posts_lookback?: '24h' | 'week' | 'month';
  /** Mode B — max posts per profile to scrape engagement from. Default 3. */
  max_posts_per_profile?: number;
  /** Mode B — max reactions/comments per post. 0 = all, or 10..5000. Default 500. */
  max_engagement_per_post?: number;
  /** Mode B — re-scan the previous refresh's window for late comments. Default false (avoids paying twice per post). */
  recheck_previous?: boolean;
  /** Hard per-run Apify spend ceiling in USD (sent as maxTotalChargeUsd). Default $10. */
  max_charge_usd?: number;
}

interface HarvestapiPersonRow {
  // Reaction-side payload (one row per reactor)
  firstName?: string;
  lastName?: string;
  fullName?: string;
  headline?: string | null;
  position?: string | null;
  linkedinUrl?: string;
  publicIdentifier?: string;
  reactionType?: string;       // 'LIKE' | 'CELEBRATE' | 'SUPPORT' | etc.
  // Comment-side payload (one row per comment)
  commentText?: string;
  commentDate?: string;
  author?: {
    firstName?: string;
    lastName?: string;
    headline?: string;
    linkedinUrl?: string;
  };
  // Current harvestapi shape: engager under `actor`, post under `postId`
  actor?: Record<string, unknown>;
  postId?: string;
  // Both
  postUrl?: string;
  // Catch-all so we don't lose data we haven't enumerated
  [key: string]: unknown;
}

async function getApifyToken(orgId: string): Promise<string | null> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
  if (!encryptionKey) return null;
  const supabase = createClient(supabaseUrl, serviceKey);
  const { data } = await supabase
    .from('api_keys')
    .select('key_encrypted')
    .eq('organization_id', orgId)
    .eq('provider', 'apify')
    .eq('is_valid', true)
    .maybeSingle();
  if (!data) return null;
  return decryptApiKey((data as { key_encrypted: string }).key_encrypted, encryptionKey);
}

async function kickoffActor(
  actorId: string,
  apifyToken: string,
  input: Record<string, unknown>,
  maxChargeUsd?: number,
): Promise<{ run_id: string; dataset_id: string } | null> {
  const url = `https://api.apify.com/v2/acts/${actorId}/runs?token=${apifyToken}`
    + (maxChargeUsd ? `&maxTotalChargeUsd=${maxChargeUsd.toFixed(2)}` : '');
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) {
      console.error(`[post-engagement] kickoff ${actorId} failed`, resp.status, await resp.text().catch(() => ''));
      return null;
    }
    const json = await resp.json();
    const data = (json?.data ?? json) as { id?: string; defaultDatasetId?: string };
    if (!data.id || !data.defaultDatasetId) return null;
    return { run_id: data.id, dataset_id: data.defaultDatasetId };
  } catch (err) {
    console.error(`[post-engagement] kickoff ${actorId} threw`, err);
    return null;
  }
}

interface BuildOpts {
  source: 'reactions' | 'comments';
  actorId: string;
  moduleKey: string;
  label: string;
  /** Pack this module is registered in (must match the registry entry). */
  pack?: string;
  /** signal_metadata.type and AsyncRunHandle.signal_type. */
  signalType?: string;
  /** Post URLs/URNs to scrape for this subscription config, or [] to skip. */
  postsFrom?: (cfg: Record<string, unknown>) => string[];
  /** signal_metadata.detail; defaults to "Reacted to / Commented on a LinkedIn post". */
  detail?: (verb: string) => string;
  /** Results per post: overrides cfg.limit. */
  perPostLimit?: (cfg: Record<string, unknown>, runLimit: number | undefined, posts: number) => number;  /**
   * Skip kickoff when a run for the same set of posts started less than this
   * many hours ago (looked up in pack_refresh_jobs.apify_runs). Guards paid
   * re-scrapes against refreshes bumped early, e.g. by Unipile webhooks.
   */
  minHoursBetweenRuns?: number;
}

/** Short stable key for a set of posts. */
async function postsKey(posts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode([...posts].sort().join('|'));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** True when this org already ran `moduleKey` on the same posts within `hours`. */
async function ranRecently(organizationId: string, moduleKey: string, throttleKey: string, hours: number): Promise<boolean> {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await supabase
    .from('pack_refresh_jobs')
    .select('id')
    .eq('organization_id', organizationId)
    .gte('created_at', new Date(Date.now() - hours * 3_600_000).toISOString())
    .contains('apify_runs', [{ module_key: moduleKey, throttle_key: throttleKey }])
    .limit(1);
  // Fail closed: if we can't tell, skip this refresh rather than pay twice.
  if (error) {
    console.warn(`[${moduleKey}] throttle lookup failed, skipping kickoff`, error.message);
    return true;
  }
  return (data ?? []).length > 0;
}

/** Accepts a post URL, a urn:li:activity/share URN or a bare activity id. */
function toPostUrl(value: string): string {
  const v = value.trim();
  if (v.startsWith('urn:li:')) return `https://www.linkedin.com/feed/update/${v}/`;
  if (/^\d{15,}$/.test(v)) return `https://www.linkedin.com/feed/update/urn:li:activity:${v}/`;
  return v;
}

const PRICE_PER_RESULT_USD = 0.002;

function buildModule(opts: BuildOpts): PackModule {
  const signalType = opts.signalType ?? 'linkedin_post_engagement';
  return {
    key: opts.moduleKey,
    pack: opts.pack ?? 'linkedin_post_engagement',
    tier: 'signal',
    label: opts.label,

    // Sync fallback — never used because we always have kickoff(). The
    // PackModule contract requires it for type safety.
    async *run(_config: PackRunConfig): AsyncIterable<DiscoveryRecord> {
      // No-op. Async path is the only supported flow.
    },

    async kickoff({ organizationId, filters, limit }: PackRunConfig): Promise<AsyncRunHandle[]> {
      const cfg = filters as PostEngagementConfig;
      const posts = (opts.postsFrom ? opts.postsFrom(filters) : (cfg.post_urls ?? []))
        .filter((u) => typeof u === 'string' && u.trim())
        .map(toPostUrl);
      if (posts.length === 0) return [];

      // Skip this module if it's not enabled in the user's selected types.
      if (!opts.postsFrom) {
        const enabled = cfg.engagement_types ?? ['reactions', 'comments'];
        if (!enabled.includes(opts.source)) return [];
      }

      const throttleKey = opts.minHoursBetweenRuns ? await postsKey(posts) : undefined;
      if (throttleKey && await ranRecently(organizationId, opts.moduleKey, throttleKey, opts.minHoursBetweenRuns!)) {
        console.log(`[${opts.moduleKey}] same posts scraped within ${opts.minHoursBetweenRuns}h, skipping`);
        return [];
      }

      const apifyToken = await getApifyToken(organizationId);
      if (!apifyToken) {
        console.warn(`[${opts.moduleKey}] no Apify key for org`, organizationId);
        return [];
      }

      // maxItems is per post on both actors. 0 = scrape all available engagers.
      const rawPerPost = opts.perPostLimit ? opts.perPostLimit(filters, limit, posts.length) : (cfg.limit ?? 500);
      const perPost = rawPerPost === 0 ? 0 : clamp(rawPerPost, 10, 5000);
      const baseInput: Record<string, unknown> = {
        posts,
        ...(perPost > 0 ? { maxItems: perPost } : {}),
        // Short mode = name + headline + linkedinUrl, the cheapest profile depth
        // (the actor's enum is 'short' | 'main'). Full enrichment happens later
        // in the list-building pipeline.
        profileScraperMode: 'short',
      };
      if (opts.source === 'comments') {
        baseInput.postedLimit = cfg.comments_lookback ?? 'month';
        baseInput.scrapeReplies = false;
      }

      // Hard spend ceiling Apify enforces on this pay-per-event run.
      const budgetCap = typeof cfg.max_charge_usd === 'number' && cfg.max_charge_usd > 0
        ? clamp(cfg.max_charge_usd, 1, 100)
        : 10;
      const maxCharge = perPost === 0
        ? budgetCap
        : Math.min(posts.length * perPost * PRICE_PER_RESULT_USD + 0.05, budgetCap);
      const handle = await kickoffActor(opts.actorId, apifyToken, baseInput, maxCharge);
      if (!handle) return [];

      console.log(`[${opts.moduleKey}] kicked off run=${handle.run_id} dataset=${handle.dataset_id} for ${posts.length} post(s)`);
      return [{
        run_id: handle.run_id,
        dataset_id: handle.dataset_id,
        module_key: opts.moduleKey,
        signal_type: signalType,
        source: opts.moduleKey,
        ...(throttleKey ? { throttle_key: throttleKey } : {}),
      }];
    },

    mapRecord(raw: Record<string, unknown>, ctx) {
      const r = raw as HarvestapiPersonRow;

      // harvestapi reaction and comment items carry the engager under `actor`
      // ({ id, name, linkedinUrl, position, pictureUrl, author }); older
      // payloads used top-level fields or `author`. Accept all three.
      const nested = (r.actor && typeof r.actor === 'object')
        ? r.actor as Record<string, unknown>
        : (r.author && typeof r.author === 'object') ? r.author as Record<string, unknown> : null;
      const person = (nested ?? r) as HarvestapiPersonRow & { name?: string; author?: unknown };
      // The post author replying under their own post is not a prospect.
      if (nested && nested.author === true) return null;

      const name = String(person.fullName ?? person.name ?? '').trim();
      // Display names carry credentials and emoji ("Jane Doe, PhD 🚀").
      const split = splitDisplayName(name);
      const first = (person.firstName ?? split.firstName ?? '').trim();
      const last = (person.lastName ?? split.lastName ?? '').trim();
      const full = (name || `${first} ${last}`).trim();
      const linkedinUrl = (person.linkedinUrl
        ?? (person.publicIdentifier ? `https://www.linkedin.com/in/${person.publicIdentifier}` : undefined))
        ?.split(/[?#]/)[0];

      // Person posts have a profile URL; org pages don't. Filter org-page
      // engagement out — we want individual prospects, not corporate accounts.
      if (!linkedinUrl) return null;
      if (!full) return null;
      if (linkedinUrl.includes('/company/')) return null;

      const title = String(person.headline ?? person.position ?? '').trim();
      const postId = typeof r.postId === 'string' ? r.postId : '';
      const postUrl = (r.postUrl as string | undefined)
        ?? (postId ? `https://www.linkedin.com/feed/update/urn:li:activity:${postId}/` : '');
      const engagementVerb = opts.source === 'reactions'
        ? `Reacted${r.reactionType ? ` (${(r.reactionType as string).toLowerCase()})` : ''}`
        : `Commented`;

      // We don't have company info in the engagement payload — title often
      // contains it ("Head of Sales at Acme") but parsing that's unreliable.
      // Leave company_name as the LinkedIn page name placeholder; downstream
      // dm-scraper / enrichment fills in the company on first contact.
      return {
        company: {
          company_name: full,  // person-level signal — using their name as the company placeholder
          domain: null,
          website_url: null,
          linkedin_url: null,
          country: null,
          source: 'linkedin' as const,
          raw_html_snippet: null,
        },
        person: {
          first,
          last,
          title,
          linkedin_url: linkedinUrl,
        },
        signal_metadata: {
          type: signalType,
          date: new Date().toISOString().slice(0, 10),
          detail: opts.detail
            ? opts.detail(engagementVerb)
            : postUrl
              ? `${engagementVerb} a LinkedIn post`
              : `${engagementVerb} on LinkedIn`,
          evidence_url: postUrl || linkedinUrl,
        },
        source: ctx.moduleKey,
        source_url: postUrl || linkedinUrl,
        raw_signal: raw,
      };
    },
  };
}

export const linkedinPostReactionsModule = buildModule({
  source: 'reactions',
  actorId: REACTIONS_ACTOR,
  moduleKey: 'linkedin_post_reactions',
  label: 'LinkedIn Post Reactions',
});

export const linkedinPostCommentsModule = buildModule({
  source: 'comments',
  actorId: COMMENTS_ACTOR,
  moduleKey: 'linkedin_post_comments',
  label: 'LinkedIn Post Comments',
});

/**
 * `post_reactors` source of the LinkedIn Inbound pack (`unipile_inbound`).
 * Reading who reacted to a post is scraping, so it runs on Apify rather than
 * through the user's Unipile account (Unipile is for connections and
 * messaging). Followers, connections and invites stay on Unipile in
 * unipile-inbound/. Reactions can't be fetched incrementally, so each refresh
 * re-reads up to the refresh limit split across the posts (max 200 per post),
 * at most once per 20h for the same posts.
 */
export const unipileInboundPostReactorsModule = buildModule({
  source: 'reactions',
  actorId: REACTIONS_ACTOR,
  moduleKey: 'unipile_inbound_post_reactors',
  label: 'LinkedIn Inbound: post reactors',
  pack: 'unipile_inbound',
  signalType: 'unipile_inbound',
  postsFrom: (cfg) => {
    const sources = (cfg.sources as string[] | undefined) ?? [];
    if (!sources.includes('post_reactors')) return [];
    return ((cfg.post_ids as string[] | undefined) ?? []).slice(0, 20);
  },
  perPostLimit: (_cfg, runLimit, posts) => Math.max(10, Math.min(200, Math.floor((runLimit ?? 200) / posts))),
  // The pack is daily, but Unipile webhooks bump it on every new connection.
  minHoursBetweenRuns: 20,
  detail: () => 'Reacted to your LinkedIn post',
});

// ============================================================================
// Mode B — Profile Monitor (primary mode of `linkedin_post_engagement`).
//
// One harvestapi/linkedin-profile-posts run per refresh covers every watched
// profile or company page: their recent posts plus the reactors and
// commenters on each. Reading a competitor's engagement is scraping, so this
// runs on Apify; the old Unipile module (unipile-profile-monitor/) is no
// longer registered (Unipile is for connections and messaging, 2026-11-13).
//
// The actor pushes each reaction and comment as its own dataset item (and
// also nests them inside each post item). mapRecord maps the standalone items
// and ignores post items, so nothing is counted twice.
//
// Re-check: each refresh scans the posts since the last refresh AND the ones
// the previous refresh scanned, so comments and reactions that arrive after a
// post's first scan are caught one run later (most engagement on LinkedIn is
// late). The first refresh reaches back posts_lookback. Engagers already
// handled are dropped before ICP scoring (dropKnownEngagements), so a re-seen
// person is never scored or enrolled twice; only new engagement counts.
//
// Cost: $0.002 per post + $0.002 per reaction/comment, and a re-check pays
// for a post's engagers again. 10 profiles × 5 new posts × 50 engagers × 2
// types ≈ $10 per refresh at the defaults, up to about double with the
// re-check, capped by maxTotalChargeUsd.
// ============================================================================

const PROFILE_MONITOR_KEY = 'linkedin_post_profile_monitor';
const MAX_MONITORED_PROFILES = 25;
const LOOKBACK_MS: Record<'24h' | 'week' | 'month', number> = {
  '24h': 86_400_000,
  week: 7 * 86_400_000,
  month: 31 * 86_400_000,
};

/** Profile/company URL, bare slug, or ACoAA… id → a URL the actor accepts. */
function profileTargetUrl(input: string): string {
  const v = (input ?? '').trim();
  if (!v) return '';
  if (/linkedin\.com\//i.test(v)) return (v.startsWith('http') ? v : `https://${v}`).split(/[?#]/)[0];
  return `https://www.linkedin.com/in/${encodeURIComponent(v)}/`;
}

/**
 * How far back this refresh scans posts. First refresh: posts_lookback.
 * Later refreshes: since the last refresh (plus a small 2h buffer) so posts
 * aren't re-scraped and billed twice. Set `recheckPrevious` to double the
 * window when you explicitly want to catch late comments on older posts.
 * Never more than 31 days.
 */
function postWindow(
  lookback: '24h' | 'week' | 'month',
  sinceIso?: string,
  firstRun?: boolean,
  recheckPrevious = false,
): { ms: number; recheck: boolean } {
  const sinceMs = sinceIso ? Date.now() - Date.parse(sinceIso) : NaN;
  if (firstRun || !Number.isFinite(sinceMs) || sinceMs <= 0) return { ms: LOOKBACK_MS[lookback], recheck: false };
  const multiplier = recheckPrevious ? 2 : 1;
  return { ms: Math.min(multiplier * sinceMs + 2 * 3_600_000, LOOKBACK_MS.month), recheck: recheckPrevious };
}

/** Smallest postedLimit preset that covers the window; postedLimitDate narrows it to the exact start. */
function postedLimitFor(windowMs: number): '24h' | 'week' | 'month' {
  if (windowMs <= LOOKBACK_MS['24h']) return '24h';
  if (windowMs <= LOOKBACK_MS.week) return 'week';
  return 'month';
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const linkedinPostProfileMonitorModule: PackModule = {
  key: PROFILE_MONITOR_KEY,
  pack: 'linkedin_post_engagement',
  tier: 'signal',
  label: 'LinkedIn Profile Monitor',

  async *run(_config: PackRunConfig): AsyncIterable<DiscoveryRecord> {
    // Async-only.
  },

  async kickoff({ organizationId, filters, sinceIso, firstRun }: PackRunConfig): Promise<AsyncRunHandle[]> {
    const cfg = filters as PostEngagementConfig;
    const profiles = [...new Set((cfg.monitor_profile_urls ?? [])
      .filter((u) => typeof u === 'string')
      .map(profileTargetUrl)
      .filter(Boolean))]
      .slice(0, MAX_MONITORED_PROFILES);
    if (profiles.length === 0) return [];

    const types = cfg.engagement_types ?? ['reactions', 'comments'];
    const wantReactions = types.includes('reactions');
    const wantComments = types.includes('comments');
    if (!wantReactions && !wantComments) return [];

    const apifyToken = await getApifyToken(organizationId);
    if (!apifyToken) {
      console.warn('[profile-monitor] no Apify key for org', organizationId);
      return [];
    }

    const window = postWindow(cfg.posts_lookback ?? 'week', sinceIso, firstRun, cfg.recheck_previous === true);
    // The cap is new posts per refresh; only double when re-checking previous posts.
    const maxPosts = clamp(cfg.max_posts_per_profile ?? 3, 1, 20) * (window.recheck ? 2 : 1);
    // 0 means "all" to harvestapi/linkedin-profile-posts; positive values cap per post up to 5,000.
    const rawPerPost = cfg.max_engagement_per_post ?? 500;
    const perPost = rawPerPost === 0 ? 0 : clamp(rawPerPost, 10, 5000);
    const postedLimit = postedLimitFor(window.ms);
    const input: Record<string, unknown> = {
      targetUrls: profiles,
      maxPosts,
      postedLimit,
      postedLimitDate: new Date(Date.now() - window.ms).toISOString(),
      // Reposts and quote posts carry someone else's engagement.
      includeReposts: false,
      includeQuotePosts: false,
      scrapeReactions: wantReactions,
      scrapeComments: wantComments,
      ...(wantReactions ? { maxReactions: perPost } : {}),
      ...(wantComments ? { maxComments: perPost } : {}),
    };
    const typeCount = (wantReactions ? 1 : 0) + (wantComments ? 1 : 0);
    const budgetCap = typeof cfg.max_charge_usd === 'number' && cfg.max_charge_usd > 0
      ? clamp(cfg.max_charge_usd, 1, 100)
      : 10;
    const maxCharge = perPost === 0
      ? budgetCap
      : Math.min(profiles.length * maxPosts * (1 + perPost * typeCount) * PRICE_PER_RESULT_USD + 0.05, budgetCap);

    const handle = await kickoffActor(PROFILE_POSTS_ACTOR, apifyToken, input, maxCharge);
    if (!handle) return [];
    console.log(`[profile-monitor] kicked off run=${handle.run_id} for ${profiles.length} profile(s), postedLimit=${postedLimit}, since ${input.postedLimitDate}${window.recheck ? ' (re-check)' : ''}, cap $${maxCharge.toFixed(2)}`);
    return [{
      run_id: handle.run_id,
      dataset_id: handle.dataset_id,
      module_key: PROFILE_MONITOR_KEY,
      signal_type: 'linkedin_post_engagement',
      source: PROFILE_MONITOR_KEY,
    }];
  },

  mapRecord(raw: Record<string, unknown>, ctx) {
    // Post items are the monitored profile's own posts; their engagement also
    // arrives as standalone items, which are what we map.
    if (raw.type === 'post') return null;
    const kind: 'reaction' | 'comment' | null = raw.type === 'reaction' || 'reactionType' in raw ? 'reaction'
      : raw.type === 'comment' || 'commentary' in raw ? 'comment'
      : null;
    if (!kind) return null;

    const actor = (raw.actor && typeof raw.actor === 'object') ? raw.actor as Record<string, unknown> : null;
    if (!actor) return null;
    // The monitored profile replying under its own post is not a prospect.
    if (actor.author === true) return null;

    const linkedinUrl = String(actor.linkedinUrl ?? '').split(/[?#]/)[0];
    if (!linkedinUrl || linkedinUrl.includes('/company/')) return null;
    const full = String(actor.name ?? '').trim();
    if (!full) return null;
    const split = splitDisplayName(full);

    const postId = String(raw.postId ?? '');
    const postUrl = postId ? `https://www.linkedin.com/feed/update/urn:li:activity:${postId}/` : '';
    const commentText = String(raw.commentary ?? '').trim();
    const reactionType = String(raw.reactionType ?? '').toLowerCase();
    const detail = kind === 'reaction'
      ? `Reacted${reactionType ? ` (${reactionType})` : ''} to a post by a profile you monitor`
      : commentText
        ? `Commented "${commentText.slice(0, 60)}${commentText.length > 60 ? '…' : ''}" on a post by a profile you monitor`
        : 'Commented on a post by a profile you monitor';
    const occurredAt = Date.parse(String(raw.createdAt ?? ''));

    return {
      company: {
        company_name: full,
        domain: null,
        website_url: null,
        linkedin_url: null,
        country: null,
        source: 'linkedin' as const,
        raw_html_snippet: null,
      },
      person: {
        first: split.firstName ?? full.split(/\s+/)[0] ?? '',
        last: split.lastName ?? '',
        title: String(actor.position ?? '').trim(),
        linkedin_url: linkedinUrl,
      },
      signal_metadata: {
        type: 'linkedin_post_engagement',
        date: (Number.isFinite(occurredAt) ? new Date(occurredAt) : new Date()).toISOString().slice(0, 10),
        detail,
        evidence_url: postUrl || linkedinUrl,
      },
      source: ctx.moduleKey,
      source_url: postUrl || linkedinUrl,
      raw_signal: raw,
    };
  },
};
