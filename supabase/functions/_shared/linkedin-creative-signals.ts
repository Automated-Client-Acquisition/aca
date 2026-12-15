import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey } from './apify-leads-utils.ts';
import { listTrending } from './creative-strategy.ts';
import { fetchOwnedLinkedInMetrics, type LinkedInOwnedPost } from './linkedin-owned-metrics.ts';

const DAY = 86_400_000;
const RECENT_DAYS = 7;
const MAX_TARGETS = 5;
const POSTS_PER_TARGET = 15;
const MAX_ACTOR_CHARGE = 0.25;
const APIFY_ACTOR = 'harvestapi~linkedin-profile-posts';

export interface LinkedInCreativeFindingInput {
  source_key: string;
  kind: 'own' | 'watchlist';
  title: string;
  url: string | null;
  reason: string;
  action: string;
}

interface OwnMetric {
  queue_id: string;
  account_id: string;
  status: string;
  post_url: string | null;
  published_at: string;
  impressions: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

class WatchlistError extends Error {}

interface PublicPost {
  id: string;
  author: string;
  displayName: string;
  text: string;
  format: string;
  url: string;
  published: number;
  interactions: number;
}

interface TrendingLinkedInPost {
  url: string | null;
  title: string | null;
  baseline_basis: string;
  ratio: number;
  fit_score: number | null;
  analyzed: boolean;
  formula: string | null;
  author: string | null;
}

type JsonRecord = Record<string, unknown>;

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const record = (value: unknown): JsonRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
const formatNumber = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const firstLine = (value: string, fallback: string) => value.split('\n')[0].trim().slice(0, 130) || fallback;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
}

function linkedinUrl(value: unknown): URL | null {
  try {
    const url = new URL(text(value));
    if (url.protocol !== 'https:' || !/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname) || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

export function normalizeLinkedInWatchTarget(value: unknown): string | null {
  const url = linkedinUrl(value);
  const match = url?.pathname.match(/^\/(in|company|showcase|school)\/([a-z0-9._-]+)(?:\/posts)?\/?$/i);
  return match ? `https://www.linkedin.com/${match[1].toLowerCase()}/${match[2].toLowerCase()}` : null;
}

function postLink(value: unknown): { url: string; key: string } | null {
  const url = linkedinUrl(value);
  if (!url || !/^\/(?:posts\/[^/]+|feed\/update\/urn:li:(?:activity|share|ugcPost):\d+)\/?$/i.test(url.pathname)) return null;
  const pathname = url.pathname.replace(/\/$/, '');
  const activityId = pathname.match(/(?:activity[-:]|share:|ugcPost:)(\d+)/i)?.[1];
  return { url: `https://www.linkedin.com${pathname}`, key: activityId ?? pathname };
}

function hookVariant(caption: string): string {
  const hook = firstLine(caption, '');
  if (hook.includes('?')) return 'its opening question';
  if (/\b\d/.test(hook)) return 'its numbered or quantified opening';
  if (/^how\b/i.test(hook)) return 'its how-to opening';
  return 'its opening structure';
}

export function ownLinkedInFindings(rows: OwnMetric[], captions: Map<string, string>, now: number): LinkedInCreativeFindingInput[] {
  const samples = rows.flatMap((row) => {
    const impressions = Math.max(row.impressions ?? 0, row.views ?? 0);
    const published = Date.parse(row.published_at);
    const interactions = (row.likes ?? 0) + (row.comments ?? 0) + (row.shares ?? 0) + (row.saves ?? 0);
    if (row.status !== 'synced' || !Number.isFinite(published) || published > now || published < now - 90 * DAY || impressions < 200) return [];
    if ([row.likes, row.comments, row.shares, row.saves].every((value) => value === null)) return [];
    return [{ row, published, impressions, interactions, rate: 100 * interactions / impressions }];
  });
  const earlierByAccount = new Map<string, typeof samples>();
  for (const sample of samples) {
    const earlier = earlierByAccount.get(sample.row.account_id) ?? [];
    earlier.push(sample);
    earlierByAccount.set(sample.row.account_id, earlier);
  }
  return samples.flatMap((sample) => {
    if (sample.published < now - RECENT_DAYS * DAY || sample.interactions < 8) return [];
    const baselineSamples = (earlierByAccount.get(sample.row.account_id) ?? [])
      .filter((other) => other.published < sample.published && other.published <= now - 3 * DAY);
    if (baselineSamples.length < 3) return [];
    const baseline = median(baselineSamples.map((other) => other.rate));
    if (!baseline || sample.rate / baseline < 1.5) return [];
    const caption = captions.get(sample.row.queue_id) ?? '';
    return [{
      lift: sample.rate / baseline,
      source_key: `own:${sample.row.queue_id}`,
      kind: 'own' as const,
      title: firstLine(caption, 'Your LinkedIn post'),
      url: postLink(sample.row.post_url)?.url ?? null,
      reason: `${formatNumber(sample.rate)}% engagement from ${formatNumber(sample.impressions)} impressions or views, versus ${formatNumber(baseline)}% across ${baselineSamples.length} earlier posts on this account.`,
      action: `Draft a follow-up that keeps ${hookVariant(caption)} and format. Use a new customer example and compare engagement on the same LinkedIn account.`,
    }];
  }).sort((a, b) => b.lift - a.lift).slice(0, 5).map(({ lift: _lift, ...finding }) => finding);
}

export function directLinkedInFindings(posts: LinkedInOwnedPost[], now: number): LinkedInCreativeFindingInput[] {
  const scored = ownLinkedInFindings(posts.map((post) => ({
    queue_id: post.postId, account_id: post.accountId, status: 'synced',
    post_url: post.url, published_at: post.publishedAt, impressions: post.impressions, views: null,
    likes: post.likes, comments: post.comments, shares: post.shares, saves: post.saves,
  })), new Map(posts.map((post) => [post.postId, post.text])), now)
    .map((finding) => ({ ...finding, source_key: finding.source_key.replace('own:', 'own:linkedin:') }));
  const scoredKeys = new Set(scored.map((finding) => finding.source_key));
  const rateSamples = posts.filter((post) => (post.impressions ?? 0) >= 200
    && [post.likes, post.comments, post.shares, post.saves].some((counter) => counter !== null));
  const publicSamples = posts.flatMap((post) => {
    const published = Date.parse(post.publishedAt);
    const source = postLink(post.url);
    if (!source || !Number.isFinite(published) || published > now || published < now - 90 * DAY) return [];
    if (post.likes === null || post.comments === null) return [];
    return [{ post, source, published, interactions: post.likes + post.comments + (post.shares ?? 0) }];
  });
  const publicFindings = publicSamples.flatMap((sample) => {
    const { post, source, published, interactions } = sample;
    const sourceKey = `own:linkedin:${post.postId}`;
    if (published < now - RECENT_DAYS * DAY || interactions < 8) return [];
    if (rateSamples.includes(post) && rateSamples.filter((other) => {
      const earlier = Date.parse(other.publishedAt);
      return other.accountId === post.accountId && earlier < published && earlier <= now - 3 * DAY && earlier >= now - 90 * DAY;
    }).length >= 3) return [];
    const prior = publicSamples.filter((other) => other.post.accountId === post.accountId && other.published < published
      && other.published <= now - 3 * DAY && (other.post.shares === null) === (post.shares === null));
    if (prior.length < 3) return [];
    const usual = median(prior.map((other) => other.interactions));
    if (usual === null || interactions < 1.5 * usual || interactions - usual < 4) return [];
    return [{
      delta: interactions - usual,
      source_key: sourceKey, kind: 'own' as const, title: firstLine(post.text, 'Your LinkedIn post'), url: source.url,
      reason: `${formatNumber(interactions)} public interactions versus a median of ${formatNumber(usual)} across ${prior.length} earlier posts on this LinkedIn account.`,
      action: `Draft a follow-up that keeps ${hookVariant(post.text)} and format. Use a new customer example and compare public interactions on the same account.`,
    }];
  }).sort((a, b) => b.delta - a.delta).map(({ delta: _delta, ...finding }) => finding);
  for (const finding of publicFindings) scoredKeys.add(finding.source_key);
  const discussionFindings = publicSamples.flatMap(({ post, source, published }) => {
    const sourceKey = `own:linkedin:${post.postId}`;
    const comments = post.comments ?? 0;
    if (scoredKeys.has(sourceKey) || published < now - RECENT_DAYS * DAY || comments < 3) return [];
    const earlier = publicSamples.filter((other) => other.post.accountId === post.accountId
      && other.published < published && other.published <= now - 3 * DAY);
    const usual = median(earlier.map((other) => other.post.comments ?? 0));
    if (earlier.length < 3 || usual === null || comments < usual * 2 || comments - usual < 2) return [];
    return [{
      delta: comments - usual,
      source_key: sourceKey, kind: 'own' as const, title: firstLine(post.text, 'Your LinkedIn post'), url: source.url,
      reason: `${formatNumber(comments)} LinkedIn comments versus a median of ${formatNumber(usual)} across ${earlier.length} earlier posts on this account.`,
      action: 'Read the discussion for repeated questions or objections. Turn one into a follow-up with a concrete example.',
    }];
  }).sort((a, b) => b.delta - a.delta).map(({ delta: _delta, ...finding }) => finding);
  return [...scored, ...publicFindings, ...discussionFindings].slice(0, 5);
}

function publicPost(item: unknown): PublicPost | null {
  const row = record(item);
  const author = record(row.author);
  const dates = record(row.postedAt);
  const engagement = record(row.engagement);
  const visibility = record(row.socialContent);
  const link = postLink(row.linkedinUrl);
  const content = text(row.content);
  const authorUrl = normalizeLinkedInWatchTarget(author.linkedinUrl);
  const parsedDate = Date.parse(text(dates.date));
  const published = Number.isFinite(parsedDate) ? parsedDate : count(dates.timestamp);
  const likes = count(engagement.likes);
  const comments = count(engagement.comments);
  const shares = count(engagement.shares);
  if (row.type !== 'post' || !link || !authorUrl || !content || !published || likes === null || comments === null || shares === null) return null;
  if ([visibility.hideSocialActivityCounts, visibility.hideReactionsCount, visibility.hideCommentsCount, visibility.hideRepostsCount].includes(true)) return null;
  const format = row.document ? 'document format'
    : row.postVideo ? 'video format'
    : Array.isArray(row.postImages) && row.postImages.length ? 'image-led format'
    : 'text format';
  return { id: link.key, author: authorUrl, displayName: text(author.name).slice(0, 80) || 'The author', text: content, format, url: link.url, published, interactions: likes + comments + shares };
}

export function publicLinkedInFindings(items: unknown[], targets: string[], now: number): LinkedInCreativeFindingInput[] {
  const watched = new Set(targets);
  const postsById = new Map<string, PublicPost>();
  for (const item of items) {
    const post = publicPost(item);
    if (post && watched.has(post.author) && post.published <= now && post.published >= now - 90 * DAY) postsById.set(post.id, post);
  }
  const posts = [...postsById.values()];
  return posts.flatMap((post) => {
    if (post.published < now - RECENT_DAYS * DAY || post.interactions < 15) return [];
    const baselinePosts = posts.filter((other) => other.author === post.author && other.published < post.published && other.published <= now - 3 * DAY);
    if (baselinePosts.length < 4) return [];
    const baseline = median(baselinePosts.map((other) => other.interactions));
    if (!baseline || post.interactions / baseline < 2) return [];
    return [{
      lift: post.interactions / baseline,
      source_key: `public:${post.id}`,
      kind: 'watchlist' as const,
      title: firstLine(post.text, 'LinkedIn watchlist post'),
      url: post.url,
      reason: `${formatNumber(post.interactions)} public interactions versus a median of ${formatNumber(baseline)} across ${baselinePosts.length} earlier posts by ${post.displayName}.`,
      action: `Test the ${post.format} and ${hookVariant(post.text)} with an original example for your audience. Judge the test against your own account results.`,
    }];
  }).sort((a, b) => b.lift - a.lift).slice(0, 5).map(({ lift: _lift, ...finding }) => finding);
}

async function ownedLinkedIn(supabase: SupabaseClient, orgId: string, now: number) {
  const [metrics, recentPosts] = await Promise.all([
    supabase.from('social_post_metrics')
      .select('queue_id,account_id,status,post_url,published_at,impressions,views,likes,comments,shares,saves')
      .eq('organization_id', orgId).ilike('platform', 'linkedin')
      .gte('published_at', new Date(now - 90 * DAY).toISOString()).order('published_at', { ascending: false }).limit(2000),
    supabase.from('publish_queue').select('id,publish_content,account_id')
      .eq('organization_id', orgId).eq('status', 'published').ilike('platform', 'linkedin')
      .gte('published_at', new Date(now - RECENT_DAYS * DAY).toISOString()).order('published_at', { ascending: false }).limit(500),
  ]);
  if (metrics.error || recentPosts.error) throw new Error('Owned LinkedIn analytics could not be checked.');
  const rows = metrics.data ?? [];
  const posts = recentPosts.data ?? [];
  const captions = new Map(posts.map((post) => [post.id, text(record(post.publish_content).caption)]));
  const syncedIds = new Set(rows.filter((row) => row.status === 'synced' && Math.max(row.impressions ?? 0, row.views ?? 0) > 0).map((row) => row.queue_id));
  const missingDirect = posts.some((post) => !syncedIds.has(post.id) && !text(post.account_id).startsWith('zernio:'));
  const warning = missingDirect ? 'Some recent LinkedIn posts have no synced analytics. Direct LinkedIn publishing may require checking results in LinkedIn.'
    : !syncedIds.size ? 'No synced LinkedIn analytics found for your recent account history.'
    : posts.some((post) => !syncedIds.has(post.id)) ? 'Some recent LinkedIn posts are still missing synced analytics.'
    : null;
  return { findings: ownLinkedInFindings(rows, captions, now), warning };
}

async function storedLinkedIn(supabase: SupabaseClient, orgId: string): Promise<LinkedInCreativeFindingInput[]> {
  const { posts } = await listTrending(supabase, orgId, { platform: 'linkedin', days: RECENT_DAYS, min_ratio: 3, limit: 30 });
  return posts.flatMap((post: TrendingLinkedInPost) => {
    const link = postLink(post.url);
    if (!link || post.baseline_basis !== 'author' || !Number.isFinite(post.ratio) || post.ratio < 3 || (post.fit_score ?? 0) < 7 || !post.analyzed) return [];
    const structure = text(post.formula).slice(0, 250);
    if (!structure) return [];
    const author = text(post.author).slice(0, 80) || 'this author';
    return [{
      source_key: `public:${link.key}`,
      kind: 'watchlist' as const,
      title: firstLine(text(post.title), 'LinkedIn research post'),
      url: link.url,
      reason: `ACA Trending scored this post at ${formatNumber(post.ratio)}× its engagement baseline for ${author}.`,
      action: `Test this structure with an original example for your audience: ${structure}`,
    }];
  }).slice(0, 5);
}

async function refreshLinkedInWatchlist(supabase: SupabaseClient, orgId: string, targets: string[], now: number) {
  const { data: key, error } = await supabase.from('api_keys').select('key_encrypted')
    .eq('organization_id', orgId).eq('provider', 'apify').eq('is_valid', true).maybeSingle();
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
  if (error || (key?.key_encrypted && !encryptionKey)) throw new WatchlistError('The workspace Apify key could not be read.');
  if (!key?.key_encrypted || !encryptionKey) return { findings: [], warning: 'Connect an Apify key in this workspace to refresh the LinkedIn watchlist.' };
  let token: string;
  try {
    token = (await decryptApiKey(key.key_encrypted, encryptionKey)).trim();
  } catch {
    throw new WatchlistError('The workspace Apify key could not be read.');
  }
  const params = new URLSearchParams({
    timeout: '55', limit: String(targets.length * POSTS_PER_TARGET),
    maxTotalChargeUsd: String(MAX_ACTOR_CHARGE), restartOnError: 'false',
  });
  const response = await fetch(`https://api.apify.com/v2/actors/${APIFY_ACTOR}/run-sync-get-dataset-items?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      targetUrls: targets, maxPosts: POSTS_PER_TARGET, postedLimitDate: new Date(now - 90 * DAY).toISOString(),
      includeReposts: false, includeQuotePosts: false, scrapeReactions: false, scrapeComments: false,
    }),
    signal: AbortSignal.timeout(70_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const rawType = record(record(body).error).type;
    const type = typeof rawType === 'string' && /^[a-z-]{1,60}$/.test(rawType) ? rawType : 'unknown';
    console.warn('Apify rejected the LinkedIn watchlist refresh', response.status, type);
    if (response.status === 402 || type === 'platform-feature-disabled') {
      throw new WatchlistError('Apify blocked the watchlist run. Check the account’s usage limits and billing in Apify.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new WatchlistError('Apify rejected the workspace key. Check it in Settings → Integrations.');
    }
    throw new WatchlistError(`Apify could not refresh the LinkedIn watchlist (${response.status}, ${type}).`);
  }
  const items = await response.json();
  if (!Array.isArray(items)) throw new Error('Apify returned an unexpected LinkedIn response.');
  const posts = items.slice(0, targets.length * POSTS_PER_TARGET);
  const matched = new Set(posts.flatMap((item) => {
    const post = publicPost(item);
    return post ? [post.author] : [];
  }));
  const missing = targets.filter((target) => !matched.has(target)).length;
  const warning = missing ? `Apify returned no usable recent posts for ${missing} of ${targets.length} watchlist sources.` : null;
  return { findings: publicLinkedInFindings(posts, targets, now), warning };
}

export async function collectLinkedInCreativeSignals(supabase: SupabaseClient, orgId: string, urls: string[], fullScan = false): Promise<{ findings: LinkedInCreativeFindingInput[]; warning: string | null }> {
  const now = Date.now();
  const targets = [...new Set(urls.map(normalizeLinkedInWatchTarget).filter((url): url is string => url !== null))].slice(0, MAX_TARGETS);
  const [own, stored, watchlist, direct] = await Promise.allSettled([
    ownedLinkedIn(supabase, orgId, now),
    storedLinkedIn(supabase, orgId),
    targets.length ? refreshLinkedInWatchlist(supabase, orgId, targets, now) : Promise.resolve({ findings: [], warning: null }),
    fullScan ? fetchOwnedLinkedInMetrics(supabase, orgId, now) : Promise.resolve(null),
  ]);
  const directResult = direct.status === 'fulfilled' ? direct.value : null;
  const directPosts = directResult?.posts ?? [];
  const collectedDirect = directPosts.some((post) => post.impressions !== null || (post.likes !== null && post.comments !== null));
  const warnings = [
    own.status === 'fulfilled' ? (fullScan && !collectedDirect ? own.value.warning : null) : 'Stored LinkedIn analytics could not be checked.',
    direct.status === 'rejected' ? 'Connected LinkedIn account analytics could not be refreshed.' : directResult?.warning,
    stored.status === 'rejected' ? 'Saved LinkedIn research could not be checked.' : null,
    watchlist.status === 'fulfilled' ? watchlist.value.warning : watchlist.reason instanceof WatchlistError
      ? watchlist.reason.message : 'The public LinkedIn watchlist could not be refreshed.',
  ].filter(Boolean);
  if (!collectedDirect && own.status === 'rejected' && stored.status === 'rejected' && (watchlist.status === 'rejected' || !targets.length || watchlist.value.warning)) {
    throw new Error(warnings.join(' '));
  }
  const ownedFindings = own.status === 'fulfilled' ? own.value.findings : [];
  const ownedLinks = new Set(ownedFindings.flatMap((finding) => {
    const link = postLink(finding.url);
    return link ? [`public:${link.key}`] : [];
  }));
  const directFindings = directLinkedInFindings(directPosts, now);
  if (fullScan) console.info('LinkedIn owned scan counts', {
    posts: directPosts.length, withImpressions: directPosts.filter((post) => (post.impressions ?? 0) > 0).length,
    recent: directPosts.filter((post) => Date.parse(post.publishedAt) >= now - RECENT_DAYS * DAY).length,
    findings: directFindings.length,
  });
  for (const finding of directFindings) {
    const link = postLink(finding.url);
    if (link && !ownedLinks.has(`public:${link.key}`)) ownedFindings.push(finding);
  }
  const submittedKeys = new Set(ownedFindings.map((finding) => finding.source_key));
  for (const { pageId, received } of directResult?.companyFeeds ?? []) {
    const companyPosts = directPosts.filter((post) => post.accountId === `linkedin-page:${pageId}`);
    console.info('LinkedIn company scan metrics', JSON.stringify({
      organizationId: orgId, pageId, received,
      posts: companyPosts.length,
      withImpressions: companyPosts.filter((post) => post.impressions !== null).length,
      findings: companyPosts.filter((post) => submittedKeys.has(`own:linkedin:${post.postId}`)).map((post) => post.postId),
    }));
  }
  for (const post of directPosts) {
    const link = postLink(post.url);
    if (link) ownedLinks.add(`public:${link.key}`);
  }
  const publicFindings = new Map<string, LinkedInCreativeFindingInput>();
  // The fresh refresh takes precedence when a stored result references the same LinkedIn post.
  for (const finding of watchlist.status === 'fulfilled' ? watchlist.value.findings : []) publicFindings.set(finding.source_key, finding);
  for (const finding of stored.status === 'fulfilled' ? stored.value : []) {
    if (!publicFindings.has(finding.source_key)) publicFindings.set(finding.source_key, finding);
  }
  return {
    findings: [...ownedFindings, ...[...publicFindings.values()].filter((finding) => !ownedLinks.has(finding.source_key)).slice(0, 5)],
    warning: warnings.join(' ') || null,
  };
}
