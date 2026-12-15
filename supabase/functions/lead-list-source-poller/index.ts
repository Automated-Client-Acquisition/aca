import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import { extractPostInfo } from '../_shared/linkedin-engagement/post-resolver.ts';
import { processUser } from '../_shared/linkedin-engagement/process-user.ts';
import {
  apifyTokenForOrg,
  abortRun,
  actorPostUrl,
  commentsInput,
  engagersOf,
  getRunStatus,
  NO_APIFY_KEY,
  postedLimitForDays,
  postsOf,
  PRICE_PER_RESULT_USD,
  PROFILE_POSTS_ACTOR,
  reactionsInput,
  readDatasetPage,
  RUN_IN_FLIGHT,
  startActorRun,
  COMMENTS_ACTOR,
  REACTIONS_ACTOR,
} from '../_shared/linkedin-engagement/apify-engagement.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { AuthError, unauthorized } from '../_shared/cli-auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const LOG_PREFIX = '[Lead List Source Poller]';

// How many due sources one cron tick (every 15 min) will look at.
const POLL_BATCH_SIZE = 20;
// New Apify runs started per tick, across all sources. Bounds spend per tick.
const MAX_RUN_STARTS_PER_TICK = 10;
// Engagers written to lists per tick; the rest of a dataset waits for the next tick.
const MAX_ENGAGERS_PER_TICK = 600;
// Claim lock TTL — must exceed the worst-case single-source poll duration.
const CLAIM_LOCK_SECONDS = 600;
// Stop starting new sources after this much wall-clock time; the rest stay due.
const WALL_CLOCK_MS = 50000;
// Dataset rows read per request while ingesting.
const INGEST_PAGE = 100;
// A run still READY/RUNNING after this long is aborted and counted as a failure.
const RUN_STALL_MS = 60 * 60_000;
// How soon to look again while a run is in flight or a dataset is half-ingested.
const RECHECK_MINUTES = 5;

// --- Post watchers --------------------------------------------------------
// Reactions can't be scraped incrementally (the actor has no date filter and
// charges for every reactor again), so a post's reactors are scraped at most
// this many times, each after a growing gap since the previous scrape. After
// that only new comments are watched until the post expires.
const REACTION_SCRAPE_GAPS_HOURS = [0, 12, 48, 168];
const MAX_REACTIONS_PER_RUN = 500;
const MAX_COMMENTS_PER_RUN = 300;
// --- Creator watchers -----------------------------------------------------
// First poll backfills within post_lookback_days (capped at 3 months); later
// polls only list the last week's posts. Posts only, no engagement: each new
// post becomes a child post watcher, and known posts get their engagement
// counts written onto the child so it skips scrapes when nothing changed.
const CREATOR_BACKFILL_MAX_POSTS = 20;
const CREATOR_REFRESH_MAX_POSTS = 10;
const CREATOR_RUN_MAX_CHARGE_USD = 0.10;
// State size caps.
const PROCESSED_IDS_CAP = 5000;
const KNOWN_POST_IDS_CAP = 1000;
// Consecutive failures before a source is parked as status='error'.
const MAX_STRIKES = 5;
// Empty polls before the effective interval starts doubling, and its ceiling.
const BACKOFF_AFTER_EMPTY_POLLS = 3;
const MAX_INTERVAL_MINUTES = 1440;
// Creator watchers never back off on empty polls (a quiet day doesn't mean the
// creator stopped posting) and are capped at a steady cadence so a same-day post
// is picked up within one interval instead of up to 24h later.
const CREATOR_MAX_INTERVAL_MINUTES = 360;

// deno-lint-ignore no-explicit-any
type Supabase = any;

type RunKind = 'reactions' | 'comments' | 'posts';
interface RunState { kind: RunKind; id: string; dataset_id: string; offset: number; done?: boolean; failed?: string }
interface ApifyState { runs: RunState[]; started_at: string }
interface Counts { reactions?: number | null; comments?: number | null }

interface PollResult {
  imported: number;
  spawned: number;
  newState: Record<string, unknown>;
  emptyPoll: boolean;
  /** Runs were started this poll. */
  started?: number;
  /** Look again in RECHECK_MINUTES (run in flight / dataset half-ingested) instead of the interval. */
  recheckSoon?: boolean;
  /** Error to strike the source with, after the state above is saved. */
  error?: string;
}

interface SourceRow {
  id: string;
  organization_id: string;
  list_id: string;
  parent_source_id: string | null;
  source_type: 'linkedin_post' | 'linkedin_creator';
  source_url: string;
  source_key: string;
  config: Record<string, unknown>;
  state: Record<string, unknown>;
  status: string;
  consecutive_errors: number;
  poll_interval_minutes: number;
  expires_at: string | null;
  total_imported: number;
}

interface TickBudget { runStarts: number; engagers: number; startedAt: number }

const SOURCE_FIELDS = 'id, organization_id, list_id, parent_source_id, source_type, source_url, source_key, config, state, status, consecutive_errors, poll_interval_minutes, expires_at, total_imported';

/**
 * Lead List Source Poller
 *
 * Cron-invoked (see migration 20260710100100). Walks due lead_list_sources and
 * scrapes them with Apify (harvestapi actors). No LinkedIn account is used:
 * Unipile is reserved for connections and messaging.
 *  - linkedin_post: reactions + comments runs, ingested into the list via the
 *    shared processUser path.
 *  - linkedin_creator: a posts-only run that spawns child linkedin_post sources
 *    for new posts and feeds known children their latest engagement counts.
 *
 * Runs are async: a poll starts runs and stores them in state.apify; later
 * polls (RECHECK_MINUTES apart, i.e. the next 15-min tick) check the runs and
 * ingest their datasets a bounded slice at a time.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Cron worker: its pg_cron job sends the service-role key; nothing else may
  // trigger it (the anon key is public).
  if (!isServiceRoleRequest(req)) return unauthorized(new AuthError('Forbidden', 403), corsHeaders);

  const startTime = Date.now();
  const tally = { polled: 0, imported: 0, spawned: 0, runsStarted: 0, waiting: 0, skippedLocked: 0, errored: 0, expired: 0 };

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing required environment variables');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Expire post sources whose watch window has passed.
    const { data: expiredRows } = await supabase
      .from('lead_list_sources')
      .update({ status: 'expired' })
      .in('status', ['active', 'paused'])
      .not('expires_at', 'is', null)
      .lt('expires_at', new Date().toISOString())
      .select('id');
    tally.expired = expiredRows?.length || 0;

    // Pick up due sources, oldest first.
    const { data: candidates, error: fetchError } = await supabase
      .from('lead_list_sources')
      .select('id')
      .eq('status', 'active')
      .lte('next_poll_at', new Date().toISOString())
      .order('next_poll_at', { ascending: true })
      .limit(POLL_BATCH_SIZE * 2);

    if (fetchError) throw new Error(`Failed to fetch due sources: ${fetchError.message}`);

    const tokens = new Map<string, string | null>();
    const budget: TickBudget = { runStarts: MAX_RUN_STARTS_PER_TICK, engagers: MAX_ENGAGERS_PER_TICK, startedAt: startTime };
    let started = 0;

    for (const { id } of (candidates || []) as { id: string }[]) {
      if (started >= POLL_BATCH_SIZE) break;
      if (Date.now() - startTime > WALL_CLOCK_MS) {
        console.log(`${LOG_PREFIX} Wall clock guard hit, leaving remaining sources for next tick`);
        break;
      }
      started++;

      const { data: claimedId } = await supabase.rpc('claim_lead_list_source', {
        p_source_id: id,
        p_lock_seconds: CLAIM_LOCK_SECONDS,
      });
      if (!claimedId) {
        tally.skippedLocked++;
        continue;
      }

      // Read the row after claiming: a creator polled earlier in this tick may
      // have just written fresh engagement counts onto this child's state.
      const { data: row } = await supabase.from('lead_list_sources').select(SOURCE_FIELDS).eq('id', id).maybeSingle();
      const source = row as SourceRow | null;
      if (!source) continue;

      try {
        const token = await apifyTokenForOrg(supabase, source.organization_id, tokens);
        if (!token) {
          await recordSourceError(supabase, source, NO_APIFY_KEY);
          tally.errored++;
          continue;
        }

        const result = source.source_type === 'linkedin_post'
          ? await pollPostSource(supabase, source, token, budget)
          : await pollCreatorSource(supabase, source, token, budget);

        tally.polled++;
        tally.imported += result.imported;
        tally.spawned += result.spawned;
        tally.runsStarted += result.started || 0;
        if (result.recheckSoon) tally.waiting++;

        const now = new Date();
        const previousEmpty = (source.state.empty_polls as number) || 0;
        // Only a finished poll counts toward backoff; waiting on a run is neither empty nor not.
        const emptyPolls = result.recheckSoon ? previousEmpty : result.emptyPoll ? previousEmpty + 1 : 0;
        const nextPollAt = result.recheckSoon
          ? new Date(now.getTime() + RECHECK_MINUTES * 60_000)
          : new Date(now.getTime() + nextIntervalMinutes(source, emptyPolls) * 60_000);

        const state: Record<string, unknown> = { ...result.newState, empty_polls: emptyPolls };
        delete state.poller_lock_at;
        delete state.last_account_id;

        if (result.error) {
          await supabase.from('lead_list_sources').update({ state }).eq('id', source.id);
          await recordSourceError(supabase, source, result.error);
          tally.errored++;
          continue;
        }

        await supabase
          .from('lead_list_sources')
          .update({
            state,
            status: 'active',
            error_message: null,
            consecutive_errors: 0,
            last_polled_at: now.toISOString(),
            ...(result.imported > 0 ? { last_new_leads_at: now.toISOString() } : {}),
            total_imported: source.total_imported + result.imported,
            next_poll_at: nextPollAt.toISOString(),
          })
          .eq('id', source.id);

      } catch (err) {
        console.error(`${LOG_PREFIX} Error polling source ${source.id}:`, err);
        await recordSourceError(supabase, source, err instanceof Error ? err.message : 'Unknown error');
        tally.errored++;
      } finally {
        await supabase.rpc('release_lead_list_source', { p_source_id: id });
      }
    }

    console.log(`${LOG_PREFIX} Tick done:`, JSON.stringify(tally));
    return new Response(JSON.stringify({ success: true, ...tally }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error(`${LOG_PREFIX} Fatal error:`, error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      ...tally,
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

/**
 * Empty polls back the interval off: base until BACKOFF_AFTER_EMPTY_POLLS,
 * then doubling per extra empty poll, capped at MAX_INTERVAL_MINUTES.
 * Derived from the counter so the user-configured base is never mutated.
 */
function effectiveInterval(baseMinutes: number, emptyPolls: number): number {
  const doublings = Math.max(0, emptyPolls - (BACKOFF_AFTER_EMPTY_POLLS - 1));
  return Math.min(baseMinutes * Math.pow(2, doublings), MAX_INTERVAL_MINUTES);
}

/**
 * Next poll cadence by source type. Post watchers back off as they go quiet
 * (a post stops drawing engagement). Creator watchers must NOT — a creator with
 * no new post today is still likely to post tomorrow, and backing off means a
 * fresh post is discovered up to a full interval late, past its high-engagement
 * window. Keep creators on a steady cadence capped at CREATOR_MAX_INTERVAL_MINUTES.
 */
function nextIntervalMinutes(source: SourceRow, emptyPolls: number): number {
  if (source.source_type === 'linkedin_creator') {
    return Math.min(source.poll_interval_minutes, CREATOR_MAX_INTERVAL_MINUTES);
  }
  return effectiveInterval(source.poll_interval_minutes, emptyPolls);
}

async function recordSourceError(supabase: Supabase, source: SourceRow, message: string): Promise<void> {
  const strikes = source.consecutive_errors + 1;
  await supabase
    .from('lead_list_sources')
    .update({
      consecutive_errors: strikes,
      error_message: message.substring(0, 500),
      status: strikes >= MAX_STRIKES ? 'error' : 'active',
      last_polled_at: new Date().toISOString(),
      next_poll_at: new Date(Date.now() + source.poll_interval_minutes * 60000).toISOString(),
    })
    .eq('id', source.id);
}

// ============================================================================
// Shared: advance the runs a source has in flight
// ============================================================================

type RunProgress =
  | { phase: 'waiting' }
  | { phase: 'ingesting' }
  | { phase: 'done'; failures: string[] };

/**
 * Check every unfinished run and ingest finished datasets a page at a time,
 * calling onItems for each page. Mutates run offsets/done flags in place.
 */
async function advanceRuns(
  token: string,
  apify: ApifyState,
  budget: TickBudget,
  onItems: (run: RunState, items: Record<string, unknown>[]) => Promise<number>,
): Promise<RunProgress> {
  const stalled = Date.now() - Date.parse(apify.started_at) > RUN_STALL_MS;
  let waiting = false;

  for (const run of apify.runs) {
    if (run.done) continue;
    const status = await getRunStatus(token, run.id);
    if (RUN_IN_FLIGHT.has(status)) {
      if (stalled) {
        await abortRun(token, run.id);
        run.done = true;
        run.failed = 'Apify run stalled';
      } else {
        waiting = true;
      }
      continue;
    }
    if (status !== 'SUCCEEDED') {
      run.done = true;
      run.failed = `Apify ${run.kind} run ${status.toLowerCase() || 'failed'}`;
    }
  }
  if (waiting) return { phase: 'waiting' };

  for (const run of apify.runs) {
    while (!run.done) {
      if (budget.engagers <= 0 || Date.now() - budget.startedAt > WALL_CLOCK_MS) return { phase: 'ingesting' };
      const page = await readDatasetPage(token, run.dataset_id, run.offset, INGEST_PAGE);
      if (page.length > 0) budget.engagers -= await onItems(run, page);
      // A page is the unit of progress; a page is never half-ingested across ticks.
      run.offset += page.length;
      if (page.length < INGEST_PAGE) run.done = true;
    }
  }
  return { phase: 'done', failures: apify.runs.map(r => r.failed).filter((f): f is string => !!f) };
}

// ============================================================================
// Post source polling
// ============================================================================

/** Did the parent creator report more engagement than at our last scrape? Unknown = yes. */
function countGrew(state: Record<string, unknown>, key: keyof Counts): boolean {
  const reported = (state.reported_counts as Counts | undefined)?.[key];
  const scraped = (state.scraped_counts as Counts | undefined)?.[key];
  if (typeof reported !== 'number' || typeof scraped !== 'number') return true;
  return reported > scraped;
}

/** Comments posted since the last scrape: a narrow window is cheaper (comments are charged per result). */
function commentsWindow(lastScrapeAt: string | undefined): '24h' | 'week' | 'month' | undefined {
  if (!lastScrapeAt) return undefined;
  const age = Date.now() - Date.parse(lastScrapeAt);
  if (!Number.isFinite(age)) return undefined;
  if (age < 20 * 3_600_000) return '24h';
  if (age < 6 * 86_400_000) return 'week';
  if (age < 28 * 86_400_000) return 'month';
  return undefined;
}

async function pollPostSource(
  supabase: Supabase,
  source: SourceRow,
  token: string,
  budget: TickBudget,
): Promise<PollResult> {
  const config = source.config as {
    include_reactors?: boolean;
    include_commenters?: boolean;
    reaction_types?: string[];
  };
  const includeReactors = config.include_reactors !== false;
  const includeCommenters = config.include_commenters !== false;

  const state: Record<string, unknown> = { ...source.state };
  // Unipile-era bookkeeping; meaningless for Apify.
  delete state.social_id;
  delete state.last_reaction_count;
  delete state.last_comment_count;

  const apify = state.apify as ApifyState | undefined;

  // --- 1. Runs in flight: check and ingest --------------------------------
  if (apify?.runs?.length) {
    const processedIds = new Set<string>((state.processed_provider_ids as string[]) || []);
    let imported = 0;
    const sourceData = {
      source_id: source.id,
      post_url: source.source_url,
      scraped_with: 'apify',
      ...(source.parent_source_id ? { parent_source_id: source.parent_source_id } : {}),
    };

    const progress = await advanceRuns(token, apify, budget, async (run, items) => {
      let handled = 0;
      for (const engager of engagersOf(items, run.kind === 'reactions' ? 'reaction' : 'comment')) {
        if (processedIds.has(engager.userId)) continue;
        processedIds.add(engager.userId);
        handled++;
        try {
          const result = await processUser(
            supabase,
            source.organization_id,
            source.list_id,
            engager.author,
            engager.kind === 'reaction' ? 'post_reactor' : 'post_commenter',
            sourceData,
            LOG_PREFIX,
          );
          if (result === 'imported') imported++;
        } catch (err) {
          console.error(`${LOG_PREFIX} Error processing engager:`, err);
        }
      }
      return handled;
    });

    state.processed_provider_ids = Array.from(processedIds).slice(-PROCESSED_IDS_CAP);
    if (progress.phase !== 'done') {
      state.apify = apify;
      return { imported, spawned: 0, newState: state, emptyPoll: false, recheckSoon: true };
    }
    delete state.apify;
    const allFailed = progress.failures.length === apify.runs.length;
    if (progress.failures.length && !allFailed) console.warn(`${LOG_PREFIX} Source ${source.id}: ${progress.failures.join('; ')}`);
    return {
      imported,
      spawned: 0,
      newState: state,
      emptyPoll: imported === 0,
      error: allFailed ? progress.failures.join('; ') : undefined,
    };
  }

  // --- 2. Nothing in flight: decide what (if anything) to scrape ----------
  const now = Date.now();
  const reactionScrapes = (state.reaction_scrapes as number) || 0;
  const lastReactionAt = Date.parse((state.last_reaction_scrape_at as string) || '');
  const gapHours = REACTION_SCRAPE_GAPS_HOURS[reactionScrapes];
  const wantReactions = includeReactors
    && gapHours !== undefined
    && (!Number.isFinite(lastReactionAt) || now - lastReactionAt >= gapHours * 3_600_000)
    && countGrew(state, 'reactions');
  const wantComments = includeCommenters && countGrew(state, 'comments');

  if (!wantReactions && !wantComments) {
    // Nothing worth paying for this round; costs nothing.
    return { imported: 0, spawned: 0, newState: state, emptyPoll: true };
  }
  if (budget.runStarts < (wantReactions ? 1 : 0) + (wantComments ? 1 : 0)) {
    // Out of run starts this tick — look again next tick without striking or backing off.
    return { imported: 0, spawned: 0, newState: state, emptyPoll: false, recheckSoon: true };
  }

  const postUrl = actorPostUrl(source.source_url);
  const runs: RunState[] = [];
  const failures: string[] = [];
  const reported = (state.reported_counts as Counts | undefined) || {};
  const scraped: Counts = { ...((state.scraped_counts as Counts | undefined) || {}) };

  if (wantReactions) {
    try {
      const run = await startActorRun(token, REACTIONS_ACTOR,
        reactionsInput(postUrl, MAX_REACTIONS_PER_RUN, config.reaction_types),
        MAX_REACTIONS_PER_RUN * PRICE_PER_RESULT_USD + 0.05);
      runs.push({ kind: 'reactions', id: run.id, dataset_id: run.datasetId, offset: 0 });
      budget.runStarts--;
      state.reaction_scrapes = reactionScrapes + 1;
      state.last_reaction_scrape_at = new Date(now).toISOString();
      if (typeof reported.reactions === 'number') scraped.reactions = reported.reactions;
    } catch (err) {
      failures.push(err instanceof Error ? err.message : 'Apify start failed');
    }
  }
  if (wantComments) {
    try {
      const run = await startActorRun(token, COMMENTS_ACTOR,
        commentsInput(postUrl, MAX_COMMENTS_PER_RUN, commentsWindow(state.last_comment_scrape_at as string | undefined)),
        MAX_COMMENTS_PER_RUN * PRICE_PER_RESULT_USD + 0.05);
      runs.push({ kind: 'comments', id: run.id, dataset_id: run.datasetId, offset: 0 });
      budget.runStarts--;
      state.last_comment_scrape_at = new Date(now).toISOString();
      if (typeof reported.comments === 'number') scraped.comments = reported.comments;
    } catch (err) {
      failures.push(err instanceof Error ? err.message : 'Apify start failed');
    }
  }
  state.scraped_counts = scraped;
  if (failures.length && runs.length) console.warn(`${LOG_PREFIX} Source ${source.id}: ${failures.join('; ')}`);

  if (runs.length === 0) {
    return { imported: 0, spawned: 0, newState: state, emptyPoll: false, error: failures.join('; ') };
  }
  state.apify = { runs, started_at: new Date(now).toISOString() } satisfies ApifyState;
  return { imported: 0, spawned: 0, newState: state, emptyPoll: false, started: runs.length, recheckSoon: true };
}

// ============================================================================
// Creator source polling — discover new posts, spawn child post sources
// ============================================================================

const normalizePostKey = (key: string) => key.replace(/^urn:li:(activity|share|ugcPost):/, '');

async function pollCreatorSource(
  supabase: Supabase,
  source: SourceRow,
  token: string,
  budget: TickBudget,
): Promise<PollResult> {
  const config = source.config as {
    include_reactors?: boolean;
    include_commenters?: boolean;
    reaction_types?: string[];
    watch_days?: number;
    post_lookback_days?: number;
  };
  // post_lookback_days <= 0 (or unset) used to mean full history; on Apify the
  // backfill is capped at 3 months so one creator can't scrape hundreds of posts.
  const lookbackDays = config.post_lookback_days ?? 0;
  const lookbackCutoff = Date.now() - (lookbackDays > 0 ? lookbackDays : 92) * 86_400_000;
  const watchDays = config.watch_days || 60;

  const state: Record<string, unknown> = { ...source.state };
  delete state.provider_id;
  const apify = state.apify as ApifyState | undefined;

  // --- 1. Nothing in flight: start a posts-only run ------------------------
  if (!apify?.runs?.length) {
    if (budget.runStarts < 1) {
      return { imported: 0, spawned: 0, newState: state, emptyPoll: false, recheckSoon: true };
    }
    const backfilled = !!state.apify_backfilled;
    const run = await startActorRun(token, PROFILE_POSTS_ACTOR, {
      targetUrls: [source.source_url],
      maxPosts: backfilled ? CREATOR_REFRESH_MAX_POSTS : CREATOR_BACKFILL_MAX_POSTS,
      postedLimit: backfilled ? 'week' : postedLimitForDays(lookbackDays),
      includeReposts: false,
      includeQuotePosts: true,
      scrapeReactions: false,
      scrapeComments: false,
    }, CREATOR_RUN_MAX_CHARGE_USD);
    budget.runStarts--;
    state.apify = { runs: [{ kind: 'posts', id: run.id, dataset_id: run.datasetId, offset: 0 }], started_at: new Date().toISOString() } satisfies ApifyState;
    return { imported: 0, spawned: 0, newState: state, emptyPoll: false, started: 1, recheckSoon: true };
  }

  // --- 2. Run in flight: check and ingest ----------------------------------
  const knownPostIds = new Set<string>(((state.known_post_ids as string[]) || []).map(normalizePostKey));
  let spawned = 0;

  const progress = await advanceRuns(token, apify, budget, async (_run, items) => {
    const posts = postsOf(items);
    for (const post of posts) {
      if (post.isRepost) continue;
      if (post.postedAt && post.postedAt < lookbackCutoff) continue;
      const counts: Counts = { reactions: post.reactionCount, comments: post.commentCount };
      // Same key the UI and earlier polls use for this post's child watcher.
      const sourceKey = extractPostInfo(post.url).activityId || post.activityId;

      if (knownPostIds.has(sourceKey)) {
        await reportCounts(supabase, source, sourceKey, counts);
        continue;
      }

      const { error: insertError } = await supabase
        .from('lead_list_sources')
        .upsert({
          organization_id: source.organization_id,
          list_id: source.list_id,
          parent_source_id: source.id,
          source_type: 'linkedin_post',
          source_url: post.url,
          source_key: sourceKey,
          config: {
            include_reactors: config.include_reactors !== false,
            include_commenters: config.include_commenters !== false,
            reaction_types: config.reaction_types || [],
            watch_days: watchDays,
          },
          state: { reported_counts: { ...counts, at: new Date().toISOString() } },
          status: 'active',
          poll_interval_minutes: 360,
          next_poll_at: new Date().toISOString(),
          // Watch each post for watch_days from NOW, not from its (possibly old)
          // publish date — otherwise backfilled posts would expire on spawn.
          expires_at: new Date(Date.now() + watchDays * 86_400_000).toISOString(),
        }, { onConflict: 'list_id,source_key', ignoreDuplicates: true });

      if (insertError) {
        console.error(`${LOG_PREFIX} Failed to spawn child source for post ${sourceKey}:`, insertError.message);
      } else {
        spawned++;
      }
      knownPostIds.add(sourceKey);
    }
    return posts.length;
  });

  state.known_post_ids = Array.from(knownPostIds).slice(-KNOWN_POST_IDS_CAP);
  if (progress.phase !== 'done') {
    state.apify = apify;
    return { imported: 0, spawned, newState: state, emptyPoll: false, recheckSoon: true };
  }
  delete state.apify;
  if (progress.failures.length) {
    return { imported: 0, spawned, newState: state, emptyPoll: false, error: progress.failures.join('; ') };
  }
  state.apify_backfilled = true;
  return { imported: 0, spawned, newState: state, emptyPoll: spawned === 0 };
}

/** Write a known post's latest engagement counts onto its child watcher. */
async function reportCounts(supabase: Supabase, parent: SourceRow, activityId: string, counts: Counts): Promise<void> {
  if (typeof counts.reactions !== 'number' && typeof counts.comments !== 'number') return;
  const { data: child } = await supabase
    .from('lead_list_sources')
    .select('id, state, status')
    .eq('list_id', parent.list_id)
    .eq('source_key', activityId)
    .maybeSingle();
  if (!child || child.status !== 'active') return;
  const previous = (child.state?.reported_counts || {}) as Counts;
  if (previous.reactions === counts.reactions && previous.comments === counts.comments) return;
  await supabase
    .from('lead_list_sources')
    .update({ state: { ...(child.state || {}), reported_counts: { ...counts, at: new Date().toISOString() } } })
    .eq('id', child.id);
}
