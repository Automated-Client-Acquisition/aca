import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { pageCachePatch, patchAccountMetadata, readPageCache } from './linkedin-page-cache.ts';
import { activityKey } from './unipile/linkedin-comment-counters.ts';
import { listCompanyPagesV2 } from './unipile/posts-v2.ts';
import { v2ApiKeyForAccount } from './unipile/v2-accounts.ts';
import { accountPath, UnipileV2Client } from './unipile/v2-client.ts';

const ACCOUNT_LIMIT = 4;
const MANAGED_PAGE_LIMIT = 4;
const PUBLISHED_PAGE_LIMIT = 10;
const PAGE_SIZE = 25;
const POST_PAGE_LIMIT = 2;
const LOOKBACK_MS = 90 * 86_400_000;

export interface LinkedInOwnedPost {
  accountId: string;
  postId: string;
  url: string;
  text: string;
  publishedAt: string;
  impressions: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

interface Feed {
  accountId: string;
  userId: string;
  authorIds: string[];
  organization: boolean;
}

type JsonRecord = Record<string, unknown>;
function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function counter(value: unknown): number | null {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function reactions(value: unknown): number | null {
  if (!Array.isArray(value)) return counter(value);
  const counts = value.map((entry) => counter(record(entry).count));
  if (counts.some((count) => count === null)) return null;
  return counts.reduce<number>((total, count) => total + (count ?? 0), 0);
}

function postIdentity(raw: JsonRecord): { url: string; postId: string } | null {
  const url = URL.parse(text(raw.share_url));
  if (url?.protocol === 'https:' && /^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname) &&
      !url.username && !url.password && !url.port &&
      /^\/(?:posts\/[^/]+|feed\/update\/urn:li:(?:activity|share|ugcPost):\d+)\/?$/i.test(url.pathname)) {
    const postId = activityKey(url.pathname) ?? activityKey(text(raw.id));
    if (postId) return { url: `https://www.linkedin.com${url.pathname.replace(/\/$/, '')}`, postId };
  }
  const postId = activityKey(text(raw.id));
  return postId ? { url: `https://www.linkedin.com/feed/update/urn:li:activity:${postId}`, postId } : null;
}

function authorId(value: unknown): string {
  return text(value).replace(/^urn:li:(?:organization|member|person):/i, '').toLowerCase();
}

export function normalizeOwnedLinkedInPost(value: unknown, feed: Feed, now: number): LinkedInOwnedPost | null {
  const raw = record(value);
  const author = record(raw.author);
  if (raw.is_repost === true) return null;
  if (feed.organization !== (author.type === 'organization')) return null;
  const knownIds = feed.authorIds.map(authorId).filter(Boolean);
  if (knownIds.length && ![author.id, author.public_identifier].some((id) => knownIds.includes(authorId(id)))) return null;

  const published = Date.parse(text(raw.created_at));
  if (!Number.isFinite(published) || published > now || published < now - LOOKBACK_MS) return null;
  const identity = postIdentity(raw);
  if (!identity) return null;

  return {
    ...identity,
    accountId: feed.accountId,
    publishedAt: new Date(published).toISOString(),
    text: (text(raw.text) || text(raw.title)).slice(0, 2_500),
    impressions: counter(record(raw.analytics).impressions_counter),
    likes: reactions(raw.reactions_counter),
    comments: counter(raw.comments_counter),
    shares: counter(raw.reposts_counter ?? raw.resposts_counter),
    saves: null,
  };
}

export async function fetchOwnedLinkedInMetrics(
  supabase: SupabaseClient,
  orgId: string,
  now = Date.now(),
): Promise<{ posts: LinkedInOwnedPost[]; companyFeeds: Array<{ pageId: string; received: boolean }>; warning: string | null }> {
  const { data: accounts, error } = await supabase.from('unipile_accounts')
    .select('id,unipile_account_id,access_token_encrypted,metadata,username')
    .eq('organization_id', orgId).eq('provider', 'LINKEDIN').eq('api_version', 'v2').eq('status', 'active')
    .order('last_synced_at', { ascending: false, nullsFirst: false }).order('id').limit(ACCOUNT_LIMIT + 1);
  if (error) return { posts: [], companyFeeds: [], warning: 'Connected LinkedIn accounts could not be loaded.' };
  if (!accounts?.length) return { posts: [], companyFeeds: [], warning: null };

  const { data: publications, error: destinationsError } = await supabase.from('publish_queue')
    .select('account_id').eq('organization_id', orgId).eq('platform', 'linkedin').eq('status', 'published')
    .like('account_id', 'unipile:%').gte('published_at', new Date(now - LOOKBACK_MS).toISOString())
    .order('published_at', { ascending: false }).limit(1000);
  const destinationRank = new Map<string, number>();
  for (const { account_id } of publications ?? []) if (!destinationRank.has(account_id)) destinationRank.set(account_id, destinationRank.size);

  let incomplete = accounts.length > ACCOUNT_LIMIT || !!destinationsError;
  const companyFeeds = new Map<string, boolean>();
  const groups = await Promise.all(accounts.slice(0, ACCOUNT_LIMIT).map(async (account) => {
    const metadata = record(account.metadata);
    const identity = record(metadata.unipile_v2);
    const memberId = text(identity.user_id);
    const profile: Feed = {
      accountId: `linkedin-profile:${memberId || account.id}`,
      userId: 'me',
      authorIds: [memberId, text(identity.member_id), text(account.username)],
      organization: false,
    };
    const feeds = [profile];
    const cached = readPageCache(metadata, now);
    const deadline = AbortSignal.timeout(35_000);
    try {
      const apiKey = await v2ApiKeyForAccount(account, Deno.env.get('ENCRYPTION_KEY') ?? '');
      const client = new UnipileV2Client({ apiKey, timeoutMs: 8_000, maxRetries: 0 });
      if (Date.parse(text(metadata.v2_post_list_paused_until)) > now) {
        incomplete = true;
        return [];
      }

      try {
        const pages = cached?.fresh ? cached.pages : await listCompanyPagesV2(client, account.unipile_account_id);
        if (!cached?.fresh) await patchAccountMetadata(supabase, account.id, pageCachePatch(pages, new Date(now)));
        const rank = (pageId: string) => destinationRank.get(`unipile:${account.id}:${pageId}`) ?? Number.POSITIVE_INFINITY;
        const publishedPages = pages.filter((page) => Number.isFinite(rank(page.id))).sort((a, b) => rank(a.id) - rank(b.id));
        const selected = publishedPages.length ? publishedPages : pages;
        const pageLimit = publishedPages.length ? PUBLISHED_PAGE_LIMIT : MANAGED_PAGE_LIMIT;
        if (selected.length > pageLimit) incomplete = true;
        const selectedPages = selected.slice(0, pageLimit);
        for (const { id } of selectedPages) if (!companyFeeds.has(id)) companyFeeds.set(id, false);
        feeds.push(...selectedPages.map((page) => ({
          accountId: `linkedin-page:${page.id}`, userId: page.id, authorIds: [page.id], organization: true,
        })));
      } catch {
        incomplete = true;
      }

      const feedPosts: LinkedInOwnedPost[] = [];
      // Read targets sequentially within each connection. Other ACA routines share its Unipile rate limits.
      for (const feed of feeds) {
        if (deadline.aborted) {
          incomplete = true;
          break;
        }
        try {
          let cursor: string | undefined;
          for (let index = 0; index < POST_PAGE_LIMIT; index++) {
            const response = await client.get<{ data?: unknown[]; items?: unknown[]; next_cursor?: string }>(
              accountPath(account.unipile_account_id, `/users/${encodeURIComponent(feed.userId)}/posts`),
              { query: { limit: PAGE_SIZE, cursor }, noCache: true, signal: deadline },
            );
            const items = response?.data ?? response?.items;
            if (!Array.isArray(items)) {
              incomplete = true;
              break;
            }
            if (feed.organization) companyFeeds.set(feed.userId, true);
            for (const item of items.slice(0, PAGE_SIZE)) {
              const post = normalizeOwnedLinkedInPost(item, feed, now);
              if (post) feedPosts.push(post);
            }
            const next = text(response?.next_cursor);
            if (!items.length || !next || next === cursor) break;
            cursor = next;
          }
        } catch {
          incomplete = true;
        }
      }
      return feedPosts;
    } catch {
      incomplete = true;
      return [];
    }
  }));
  const postsById = new Map<string, LinkedInOwnedPost>();
  for (const post of groups.flat()) {
    const previous = postsById.get(post.postId);
    if (!previous || (previous.impressions === null && post.impressions !== null)) postsById.set(post.postId, post);
  }
  const posts = [...postsById.values()];
  const warnings = [];
  if (incomplete) warnings.push('Some connected LinkedIn feeds could not be fully checked.');
  if (!posts.some((post) => [post.impressions, post.likes, post.comments, post.shares].some((value) => value !== null))) {
    warnings.push('Connected LinkedIn feeds returned no usable post metrics.');
  } else if (!posts.some((post) => post.impressions !== null)) {
    warnings.push('Connected LinkedIn feeds returned public engagement only. Private impressions were unavailable.');
  }
  return {
    posts,
    companyFeeds: [...companyFeeds].map(([pageId, received]) => ({ pageId, received })),
    warning: warnings.join(' ') || null,
  };
}
