/**
 * Edge Function: Scrape LinkedIn Post Commenters
 *
 * Despite the name (kept so existing callers don't break), this now scrapes with
 * Apify (harvestapi/linkedin-profile-posts with comments), not through a user's
 * Unipile account: Unipile is reserved for connections and messaging.
 *
 * Given a creator's LinkedIn profile (or company page), lists their posts within
 * a lookback window and returns everyone who commented, deduped by profile.
 * One-off ad-hoc lead-gen scrape, not tied to a monitored-post campaign.
 *
 * The scrape is one synchronous run: postsCursor is ignored, nextPostsCursor is
 * always null and donePaginating always true.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import {
  apifyTokenForOrg,
  engagersOf,
  NO_APIFY_KEY,
  postedLimitForDays,
  postsOf,
  PRICE_PER_RESULT_USD,
  PROFILE_POSTS_ACTOR,
  runActorSync,
} from '../_shared/linkedin-engagement/apify-engagement.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_COMMENTS_PER_POST = 100;

interface ScrapeRequest {
  /** LinkedIn public identifier (linkedin.com/in/<slug>) or a full profile/company URL. */
  identifier: string;
  /** Ignored: no LinkedIn account is used. */
  accountId?: string;
  /** Only include posts published within this many days. */
  daysBack?: number;
  /** Max posts to scan (capped at 20). */
  maxPosts?: number;
  /** Ignored: the Apify scrape is not paginated. */
  postsCursor?: string;
}

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

function profileUrl(identifier: string): string {
  const value = identifier.trim();
  if (/linkedin\.com\//i.test(value)) return value.startsWith('http') ? value : `https://${value}`;
  return `https://www.linkedin.com/in/${encodeURIComponent(value)}/`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return respond({ error: 'Missing authorization header' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authError || !user) return respond({ error: 'Invalid authentication' }, 401);

    const { identifier, daysBack = 60, maxPosts = 5 }: ScrapeRequest = await req.json();
    if (!identifier) return respond({ error: 'Missing required field: identifier' }, 400);

    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('organization_id, active_organization_id')
      .eq('id', user.id)
      .single();
    if (userError) return respond({ error: 'Failed to get user organization' }, 500);
    const organizationId = userData.active_organization_id || userData.organization_id;

    const token = await apifyTokenForOrg(supabase, organizationId);
    if (!token) return respond({ success: false, error: NO_APIFY_KEY, code: 'NO_APIFY_KEY' }, 400);

    const posts = Math.max(1, Math.min(maxPosts, 20));
    const items = await runActorSync(token, PROFILE_POSTS_ACTOR, {
      targetUrls: [profileUrl(identifier)],
      maxPosts: posts,
      postedLimit: postedLimitForDays(daysBack),
      includeReposts: false,
      includeQuotePosts: true,
      scrapeReactions: false,
      scrapeComments: true,
      maxComments: MAX_COMMENTS_PER_POST,
    }, posts * (1 + MAX_COMMENTS_PER_POST) * PRICE_PER_RESULT_USD + 0.05, 120);

    const cutoff = Date.now() - daysBack * 86_400_000;
    const postList = postsOf(items).filter(p => !p.postedAt || p.postedAt >= cutoff);
    const inWindow = new Set(postList.map(p => p.activityId));

    const commentersByProfile = new Map<string, Record<string, unknown>>();
    const commentsPerPost = new Map<string, Set<string>>();
    for (const engager of engagersOf(items)) {
      if (engager.kind !== 'comment') continue;
      if (engager.postId && inWindow.size && !inWindow.has(engager.postId)) continue;
      const seen = commentsPerPost.get(engager.postId) || new Set<string>();
      seen.add(`${engager.userId}|${engager.commentText ?? ''}`);
      commentsPerPost.set(engager.postId, seen);
      if (commentersByProfile.has(engager.userId)) continue;
      const url = String(engager.author.profile_url ?? '');
      commentersByProfile.set(engager.userId, {
        name: engager.author.name ?? 'Unknown',
        headline: engager.author.headline ?? null,
        profileUrl: url || null,
        publicIdentifier: url.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1] ?? null,
        providerId: engager.userId,
        networkDistance: null,
        firstSeenCommentText: engager.commentText ?? '',
        firstSeenPostId: engager.postId,
        firstSeenAt: engager.occurredAt ?? null,
      });
    }

    return respond({
      success: true,
      windowDays: daysBack,
      postsScanned: postList.length,
      posts: postList.map(p => ({
        postId: p.activityId,
        shareUrl: p.url,
        date: p.postedAt ? new Date(p.postedAt).toISOString() : '',
        commentCount: commentsPerPost.get(p.activityId)?.size ?? 0,
      })),
      commenters: Array.from(commentersByProfile.values()),
      totalUniqueCommenters: commentersByProfile.size,
      nextPostsCursor: null,
      donePaginating: true,
      source: 'apify',
    });
  } catch (error) {
    console.error('Error scraping post commenters:', error);
    return respond({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
