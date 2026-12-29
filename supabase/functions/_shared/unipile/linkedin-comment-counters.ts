/**
 * LinkedIn lead magnets on Unipile v2: decide which posts need their comments read.
 *
 * Unipile limits each account per route (about 100 a day), and listing a post's comments is the
 * route that ran out (2026-12-02, "We only allow 100 requests. Retry in 24 hours"). Listing a
 * place's posts (the member's own feed, or a company page) returns every recent post with its
 * `comments_counter`, so one request per place says which posts got new comments. Comments are
 * read only for those, once per post whatever the number of campaigns watching it.
 *
 * State lives on unipile_monitored_posts:
 *   linkedin_page_id      the page the post went out on (NULL = the member's own feed)
 *   comments_checked_at   when the place's counters were last listed
 *   comments_counter_seen the counter that listing returned
 *   comments_count        the counter as of the last successful comment read
 * A row is due for a read while comments_counter_seen > coalesce(comments_count, 0).
 */

import { accountPath, type UnipileV2Client } from './v2-client.ts';

type Obj = Record<string, unknown>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * The LinkedIn activity number inside any post id form: Unipile's base64 id
 * (WyJhY3Rpdml0eTo3NTMz...= is ["activity:7533..."]), `urn:li:activity:7533...`, or a post URL.
 */
export function activityKey(id: string | null | undefined): string | null {
  if (!id) return null;
  const direct = id.match(/\d{15,}/);
  if (direct) return direct[0];
  try {
    const decoded = atob(id.replace(/-/g, '+').replace(/_/g, '/'));
    return decoded.match(/\d{15,}/)?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Allocate the per-account listing budget across places, reserving 36 calls/day
 * for places with known high engagement and 48 for the rest (84 max/day).
 * A hot place remains hot within the monitored 14-day window: a viral post does
 * not become cold just because it is more than one day old. 429s still back off.
 */
const DAY_MS = 24 * HOUR_MS;
const LIST_REQUESTS_PER_DAY = 84;
const HOT_REQUESTS_PER_DAY = 36;

export function isHotCommentPlace(rows: Array<{ comments_counter_seen?: number | null; comments_count?: number | null }>): boolean {
  return rows.some((r) => {
    const seen = r.comments_counter_seen ?? 0;
    return seen >= 20 || seen - (r.comments_count ?? 0) >= 5;
  });
}

export function placeCheckInterval(youngestPostAgeMs: number, placeCount = 1, hotPlaceCount = 0, hot = false): number {
  const count = Math.max(1, placeCount);
  const hotCount = Math.max(0, Math.min(count, hotPlaceCount));
  const baseline = youngestPostAgeMs < 6 * HOUR_MS ? 30 * MINUTE_MS :
    youngestPostAgeMs < 24 * HOUR_MS ? 2 * HOUR_MS : 6 * HOUR_MS;
  if (hot && hotCount > 0) {
    const budget = hotCount === count ? LIST_REQUESTS_PER_DAY : HOT_REQUESTS_PER_DAY;
    return Math.max(30 * MINUTE_MS, Math.ceil(DAY_MS * hotCount / budget));
  }
  const ordinaryCount = Math.max(1, count - hotCount);
  const budget = hotCount > 0 ? LIST_REQUESTS_PER_DAY - HOT_REQUESTS_PER_DAY : LIST_REQUESTS_PER_DAY;
  return Math.max(baseline, Math.ceil(DAY_MS * ordinaryCount / budget));
}

/** Jitter delays, rather than accelerates, calls against the daily budget. */
export function placeDue(
  youngestPostAgeMs: number,
  lastCheckedAt: string | null | undefined,
  now = Date.now(),
  jitterMs = 0,
  placeCount = 1,
  hotPlaceCount = 0,
  hot = false,
): boolean {
  const last = lastCheckedAt ? Date.parse(lastCheckedAt) : NaN;
  if (!Number.isFinite(last)) return true;
  return now - last >= placeCheckInterval(youngestPostAgeMs, placeCount, hotPlaceCount, hot) + Math.max(0, jitterMs);
}

/** True when a counter listing saw more comments than the last read processed. */
export function needsCommentRead(row: { comments_counter_seen?: number | null; comments_count?: number | null }): boolean {
  return (row.comments_counter_seen ?? 0) > (row.comments_count ?? 0);
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return null;
};

/** A post's comment counter, whatever the payload calls it (v2 `comments_counter`, v1 `comment_counter`). */
export function commentsCounterOf(post: Obj): number | null {
  return num(post.comments_counter) ?? num(post.comment_counter) ?? num((post.counters as Obj | undefined)?.comments) ?? null;
}

/**
 * Counters for a place's recent posts, keyed by activity number: one request.
 * `userId` is the member's own provider id for the profile, the organization id for a page.
 */
export async function listPlaceCounters(
  client: Pick<UnipileV2Client, 'get'>,
  accountId: string,
  userId: string,
  limit = 20,
): Promise<{ counters: Map<string, number>; items: number }> {
  const res = await client.get<{ data?: Obj[]; items?: Obj[] }>(
    accountPath(accountId, `/users/${encodeURIComponent(userId)}/posts`),
    { query: { limit }, noCache: true },
  );
  const items = res?.data ?? res?.items ?? [];
  const counters = new Map<string, number>();
  for (const post of items) {
    const counter = commentsCounterOf(post);
    if (counter === null) continue;
    for (const field of ['id', 'social_id', 'urn', 'share_url', 'url']) {
      const key = activityKey(typeof post[field] === 'string' ? post[field] as string : null);
      if (key) counters.set(key, counter);
    }
  }
  return { counters, items: items.length };
}

/** Counter for one post (Get a Post), for a place whose listing did not include it. */
export async function getPostCounter(
  client: Pick<UnipileV2Client, 'get'>,
  accountId: string,
  postId: string,
): Promise<number | null> {
  const post = await client.get<Obj>(accountPath(accountId, `/posts/${encodeURIComponent(postId)}`), { noCache: true });
  return commentsCounterOf(post ?? {});
}
