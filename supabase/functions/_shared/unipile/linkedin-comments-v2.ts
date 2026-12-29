/**
 * LinkedIn lead magnets on Unipile v2: a post's comments in, a threaded reply out.
 *
 * Comments come back in the v1 LinkedIn shape (`author` name + `author_details`) that
 * unipile-poll-comments already parses, so the poller only branches on where it reads from and
 * how it posts the reply. Works the same on member posts and company page posts: the post id is
 * the one Create a Post (publish-to-linkedin) or List Posts returned.
 *
 * v2 changes vs v1 (docs/planning/unipile-v2-reference.md 3.5): `author_details.*` moved into
 * `author.*`, `network_distance` into `author.specifics`, `date` became `created_at`, LinkedIn
 * comments page by offset, and replies go to `POST /posts/{post_id}/comments/{comment_id}`.
 * The `mentions` array is gone, so replies carry no @mention (a threaded reply notifies them).
 */

import { accountPath, type UnipileV2Client } from './v2-client.ts';
import { v2ErrorString, type V2ActionResult } from './linkedin-v2.ts';
import type { UnipileLinkedInComment } from '../unipile-client.ts';

type Obj = Record<string, unknown>;
type Distance = UnipileLinkedInComment['author_details']['network_distance'];

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? v as Obj : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Comments read per request; LinkedIn pages comments by offset. */
export const LINKEDIN_COMMENTS_PAGE = 100;

/**
 * Pages to read for `newComments` comments since the last read: comments come newest first
 * (sort_by MOST_RECENT), so the new ones sit on the first pages. Capped so one viral post can't
 * spend the account's daily reads in one go; what's left is caught on the next read.
 */
export function commentPagesFor(newComments: number, maxPages = 10): number {
  return Math.min(maxPages, Math.max(1, Math.ceil(newComments / LINKEDIN_COMMENTS_PAGE)));
}

/** One v2 LinkedIn comment in the v1 shape (`isLinkedInComment` accepts it). */
export function toV1LinkedInComment(c: Obj, postId: string): UnipileLinkedInComment {
  const author = obj(c.author);
  const specifics = obj(author.specifics);
  const publicId = str(author.public_identifier);
  const fullName = [str(author.first_name), str(author.last_name)].filter(Boolean).join(' ');
  return {
    object: 'Comment',
    id: str(c.id) ?? '',
    post_id: postId,
    post_urn: str(c.post_urn) ?? str(c.post_id) ?? postId,
    author: str(author.display_name) ?? (fullName || null) ?? publicId,
    author_details: {
      id: str(author.id),
      headline: str(author.headline) ?? str(author.description) ?? str(author.occupation),
      profile_url: str(author.profile_url) ?? (publicId ? `https://www.linkedin.com/in/${publicId}` : null),
      profile_picture_url: str(author.public_picture_url) ?? str(author.profile_picture_url),
      // Live payloads say DISTANCE_1..3 (the poller accepts both spellings).
      network_distance: (str(specifics.network_distance) ?? str(author.network_distance)) as Distance,
      public_identifier: publicId,
    },
    date: str(c.created_at) ?? new Date().toISOString(),
    text: str(c.text) ?? '',
    reaction_counter: num(c.reactions_counter),
    reply_counter: num(c.replies_counter),
  };
}

/**
 * A post's top-level comments, newest pages first as LinkedIn returns them, up to `maxPages`
 * requests. Same contract as the poller's v1 fetch; there is no cursor to resume from (offset
 * paging), so `lastCursor` is always null and already-seen comments are skipped by comment id.
 */
export async function listLinkedInComments(
  client: UnipileV2Client,
  accountId: string,
  postId: string,
  maxPages = 2,
): Promise<{ comments: UnipileLinkedInComment[]; lastCursor: null }> {
  const comments: UnipileLinkedInComment[] = [];
  for (let page = 0; page < maxPages; page++) {
    const res = await client.get<{ data?: Obj[] }>(
      accountPath(accountId, `/posts/${encodeURIComponent(postId)}/comments`),
      { query: { offset: page * LINKEDIN_COMMENTS_PAGE, limit: LINKEDIN_COMMENTS_PAGE, sort_by: 'MOST_RECENT' }, noCache: true },
    );
    const items = res?.data ?? [];
    for (const c of items) {
      const comment = toV1LinkedInComment(c, postId);
      if (comment.id) comments.push(comment);
    }
    if (items.length < LINKEDIN_COMMENTS_PAGE) break;
  }
  return { comments, lastCursor: null };
}

/** Posts `text` as a reply under `commentId`, as the member or the Page it administers. */
export async function replyToLinkedInComment(
  client: UnipileV2Client,
  accountId: string,
  postId: string,
  commentId: string,
  text: string,
  pageId?: string | null,
): Promise<V2ActionResult> {
  try {
    const res = await client.post<Obj>(
      accountPath(accountId, `/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`),
      { body: { text, ...(pageId ? { comment_as: pageId } : {}) } },
    );
    return { success: true, externalId: str(obj(res).id) ?? undefined };
  } catch (error) {
    return { success: false, error: v2ErrorString(error) };
  }
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * When to read a monitored LinkedIn post again. Reads count against Unipile's per-route limit for the
 * whole account (profile and every page): every 15 min for a day, hourly until day 3, every 4 hours
 * until day 14 so viral posts stay covered, then stop ('expired').
 */
export function linkedInV2PollPlan(
  post: { post_created_at?: string | null; created_at?: string | null; last_polled_at?: string | null },
  now = Date.now(),
): 'due' | 'wait' | 'expired' {
  const born = Date.parse(post.post_created_at ?? post.created_at ?? '');
  const age = Number.isFinite(born) ? now - born : 0;
  if (age > 14 * DAY_MS) return 'expired';
  const every = age < DAY_MS ? 15 * MINUTE_MS : age < 3 * DAY_MS ? HOUR_MS : 4 * HOUR_MS;
  const last = post.last_polled_at ? Date.parse(post.last_polled_at) : NaN;
  return !Number.isFinite(last) || now - last >= every ? 'due' : 'wait';
}
