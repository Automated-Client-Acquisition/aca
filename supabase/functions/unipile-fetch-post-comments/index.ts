/**
 * Edge Function: Fetch LinkedIn Post Comments
 *
 * Despite the name (kept so existing callers don't break), comments are now
 * scraped with Apify (harvestapi/linkedin-post-comments), not through a user's
 * Unipile account: Unipile is reserved for connections and messaging.
 *
 * Request: { postId (URL, URN or activity id), limit?, accountId? (ignored), cursor? (ignored) }
 * Response keeps the Unipile comment shape: { id, text, date, author, author_details }.
 * Pagination is not supported; cursor is always null. limit caps the scrape (max 100).
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import {
  actorPostUrl,
  apifyTokenForOrg,
  commentsInput,
  COMMENTS_ACTOR,
  engagersOf,
  NO_APIFY_KEY,
  PRICE_PER_RESULT_USD,
  runActorSync,
} from '../_shared/linkedin-engagement/apify-engagement.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FetchPostCommentsRequest {
  postId: string;
  limit?: number;
  /** Ignored: no LinkedIn account is used. */
  accountId?: string;
  /** Ignored: the Apify scrape is not paginated. */
  cursor?: string;
}

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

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

    const { postId, limit = 100 }: FetchPostCommentsRequest = await req.json();
    if (!postId) return respond({ error: 'Missing required field: postId' }, 400);

    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('organization_id, active_organization_id')
      .eq('id', user.id)
      .single();
    if (userError) return respond({ error: 'Failed to get user organization' }, 500);
    const organizationId = userData.active_organization_id || userData.organization_id;

    const token = await apifyTokenForOrg(supabase, organizationId);
    if (!token) return respond({ success: false, error: NO_APIFY_KEY, code: 'NO_APIFY_KEY' }, 400);

    const maxItems = Math.max(1, Math.min(limit, 100));
    const items = await runActorSync(token, COMMENTS_ACTOR, commentsInput(actorPostUrl(postId), maxItems),
      maxItems * PRICE_PER_RESULT_USD + 0.02, 90);

    const comments = items.map((item) => {
      const [engager] = engagersOf([item], 'comment');
      return {
        id: String(item.id ?? ''),
        text: String(item.commentary ?? item.text ?? ''),
        date: String(item.createdAt ?? ''),
        author: engager?.author.name ?? null,
        author_details: engager ? {
          id: engager.userId,
          headline: engager.author.headline ?? null,
          profile_url: engager.author.profile_url ?? null,
          network_distance: null,
        } : null,
        post_id: String(item.postId ?? ''),
      };
    });

    return respond({ success: true, comments, cursor: null, total_items: comments.length, source: 'apify' });
  } catch (error) {
    console.error('Error fetching post comments:', error);
    return respond({ success: false, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
