import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import {
  decryptApiKey,
  UnipileComment,
  UnipileCommentListResponse,
  isLinkedInComment,
  isInstagramComment,
  normalizeDsnUrl,
} from '../_shared/unipile-client.ts';
import { UnipileV2Client } from '../_shared/unipile/v2-client.ts';
import { isUnipileApiError } from '../_shared/unipile/errors.ts';
import { v2ApiKeyForAccount } from '../_shared/unipile/v2-accounts.ts';
import { listPostComments, resolveMessagingId } from '../_shared/unipile/instagram-v2.ts';
import { commentPagesFor, linkedInV2PollPlan, listLinkedInComments } from '../_shared/unipile/linkedin-comments-v2.ts';
import { activityKey, getPostCounter, listPlaceCounters, needsCommentRead, placeDue, isHotCommentPlace } from '../_shared/unipile/linkedin-comment-counters.ts';
import { patchAccountMetadata } from '../_shared/linkedin-page-cache.ts';
import { retryAfterFromMessage } from '../_shared/invoke-error.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Types for campaigns with new fields
interface Campaign {
  id: string;
  organization_id: string;
  trigger_keywords: string;
  dm_template: string;
  dm_delay_seconds: number;
  user_cooldown_hours: number;
  webhook_url: string | null;
  is_active: boolean;
  status: string;
  require_connection_for_linkedin: boolean;
  auto_send_on_connection: boolean;
  comment_reply_templates: string[] | null;
  comment_link_mode: 'gated' | 'direct';
  lead_magnet_url: string | null;
  landing_page_url?: string | null;
  // ICP scoring
  icp_id: string | null;
  icp_threshold: number;
  // AI chatbot
  ai_chatbot_enabled: boolean;
  ai_chatbot_instructions: string | null;
  ai_chatbot_brand_voice_id: string | null;
  ai_chatbot_model: string | null;
  ai_chatbot_max_turns: number;
  ai_chatbot_handoff_keywords: string[] | null;
  // Joined relations
  account: {
    id: string;
    access_token_encrypted: string | null;
    dsn_url: string | null;
    status: string;
    unipile_account_id: string;
    api_version?: string | null;
    metadata?: unknown;
  };
  icp?: {
    id: string;
    name: string;
    description: string | null;
    pain_points: string[] | null;
    desires: string[] | null;
    objections: string[] | null;
    language_style: string | null;
    tags: string[] | null;
  } | null;
  brand_voice?: {
    id: string;
    tone: string | null;
    personality: string | null;
    writing_examples: string[] | null;
  } | null;
}

/**
 * Unipile Poll Comments Edge Function
 *
 * Called by pg_cron every 2 minutes to poll for new comments on monitored posts.
 * Uses the official Unipile SDK.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  // Internal only: cron, workers and other functions send the service key.
  if (!isServiceRoleRequest(req)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseKey);

  const jobId = crypto.randomUUID();
  const startTime = Date.now();
  let postsProcessed = 0;
  let commentsFound = 0;
  let leadsCreated = 0;
  const errors: string[] = [];
  const debugPostComments: Record<string, { postUrl: string; keyword: string; comments: unknown[] }> = {};
  // Track accounts confirmed disconnected this run — skip remaining posts for them
  const disconnectedAccountIds = new Set<string>();
  // Unipile v2 rate-limits each account per route (about 10 comment reads a minute), and this job runs
  // every 2 minutes: read at most V2_COMMENT_READS_PER_RUN posts per v2 account, stop at the first 429.
  // Skipped posts keep their last_polled_at, so they come first next run.
  const V2_COMMENT_READS_PER_RUN = 8;
  const v2CommentReads = new Map<string, number>();
  const v2RateLimited = new Set<string>();
  // Several campaigns watch the same LinkedIn post: read its comments once per run, keyed account:post.
  const v2CommentCache = new Map<string, { comments: UnipileComment[]; lastCursor: string | null }>();

  try {
    console.log(`[Poll Comments] Starting job ${jobId}`);

    // Two-tier fetch so a long tail of old, dead posts (auto_add_posts pulls in a
    // creator's entire history) can't starve freshly-published posts of poll budget.
    // Recent posts (where new comments are actually likely) get a reserved slice of
    // the per-run budget and are polled oldest-first within that slice; whatever's
    // left over is filled from the rest of the queue so old posts still eventually
    // get their turn.
    const POST_SELECT = `
        *,
        campaign:unipile_campaigns(
          *,
          account:unipile_accounts(*),
          icp:library_icps(*),
          brand_voice:library_brand_voices(*)
        ),
        source_account:unipile_accounts!source_account_id(*)
      `;
    const TOTAL_BUDGET = 80;
    const RECENT_BUDGET = 60;
    const RECENT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
    const recentCutoff = new Date(Date.now() - RECENT_WINDOW_MS).toISOString();
    const oldestAllowedCutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(); // 12 months

    const { data: recentPosts, error: recentPostsError } = await supabase
      .from('unipile_monitored_posts')
      .select(POST_SELECT)
      .eq('is_active', true)
      .gte('post_created_at', recentCutoff)
      .order('last_polled_at', { ascending: true, nullsFirst: true })
      .limit(RECENT_BUDGET);

    if (recentPostsError) {
      throw new Error(`Failed to fetch recent posts: ${recentPostsError.message}`);
    }

    const remainingBudget = TOTAL_BUDGET - (recentPosts?.length || 0);
    let olderPosts: typeof recentPosts = [];
    if (remainingBudget > 0) {
      const { data, error: olderPostsError } = await supabase
        .from('unipile_monitored_posts')
        .select(POST_SELECT)
        .eq('is_active', true)
        .gte('post_created_at', oldestAllowedCutoff)
        .lt('post_created_at', recentCutoff)
        .order('last_polled_at', { ascending: true, nullsFirst: true })
        .limit(remainingBudget);

      if (olderPostsError) {
        throw new Error(`Failed to fetch older posts: ${olderPostsError.message}`);
      }
      olderPosts = data;
    }

    // LinkedIn on Unipile v2: list each place's post counters first, then read comments only on the
    // posts whose counter went up (linkedin-comment-counters.ts). Those rows go first, every campaign
    // row of a post together, so one read serves them all.
    let v2DueRows: typeof recentPosts = [];
    try {
      const duePostIds = await refreshV2LinkedInCounters(supabase);
      if (duePostIds.length) {
        const { data } = await supabase
          .from('unipile_monitored_posts')
          .select(POST_SELECT)
          .eq('is_active', true)
          .in('post_id', duePostIds.slice(0, 10));
        v2DueRows = (data ?? []).filter((r: { comments_counter_seen?: number | null; comments_count?: number | null }) => needsCommentRead(r));
      }
    } catch (counterError) {
      console.error('[Poll Comments] LinkedIn counter check failed:', counterError instanceof Error ? counterError.message : counterError);
    }
    const dueIds = new Set((v2DueRows ?? []).map((r: { id: string }) => r.id));
    const posts = [...(v2DueRows ?? []), ...[...(recentPosts || []), ...(olderPosts || [])].filter((r: { id: string }) => !dueIds.has(r.id))];

    if (!posts || posts.length === 0) {
      console.log('[Poll Comments] No active posts to poll');
      await logJob(supabase, jobId, 'completed', startTime, { message: 'No active posts' });
      return new Response(JSON.stringify({ success: true, message: 'No posts to poll' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    console.log(`[Poll Comments] Found ${posts.length} posts to poll (${recentPosts?.length || 0} recent, ${olderPosts?.length || 0} older)`);

    for (const post of posts) {
      try {
        const campaign = post.campaign as Campaign;
        if (!campaign || (campaign.status !== 'active' && !campaign.is_active)) {
          console.log(`[Poll Comments] Skipping post ${post.id} - campaign inactive (status: ${campaign?.status})`);
          // Update last_polled_at to prevent queue starvation
          await supabase.from('unipile_monitored_posts').update({ last_polled_at: new Date().toISOString() }).eq('id', post.id);
          continue;
        }

        // Use source_account (for auto-added posts) or fall back to campaign account
        const sourceAccount = post.source_account as typeof campaign.account | null;
        const account = (sourceAccount && sourceAccount.status === 'active') ? sourceAccount : campaign.account;
        if (!account || account.status !== 'active') {
          console.log(`[Poll Comments] Skipping post ${post.id} - account not active`);
          // Update last_polled_at to prevent queue starvation
          await supabase.from('unipile_monitored_posts').update({ last_polled_at: new Date().toISOString() }).eq('id', post.id);
          continue;
        }

        // Skip if this account was already confirmed disconnected during this run
        if (disconnectedAccountIds.has(account.id)) {
          await supabase.from('unipile_monitored_posts').update({ last_polled_at: new Date().toISOString() }).eq('id', post.id);
          continue;
        }

        // v2 accounts run on ACA's platform key and have no stored DSN. Instagram: comments in, DM out,
        // no public reply. LinkedIn: comments in, threaded reply + DM out, on a decaying cadence because
        // Unipile rate-limits each account per route (linkedInV2PollPlan).
        const isV2 = account.api_version === 'v2';
        const isV2LinkedIn = isV2 && post.provider === 'LINKEDIN';
        if (isV2LinkedIn) {
          const plan = linkedInV2PollPlan(post);
          if (plan === 'expired') {
            // Past the window keyword comments arrive in: stop polling so it never crowds out new posts.
            await supabase.from('unipile_monitored_posts').update({ is_active: false, last_polled_at: new Date().toISOString() }).eq('id', post.id);
            continue;
          }
          // Read only when the counter check saw new comments; otherwise step aside so this row
          // doesn't hold a slot at the front of the queue.
          if (!needsCommentRead(post)) {
            await supabase.from('unipile_monitored_posts').update({ last_polled_at: new Date().toISOString() }).eq('id', post.id);
            continue;
          }
          if (v2ReadsPausedUntil(account.metadata) > Date.now()) continue;
        }

        const commentPostId = post.social_id || post.post_id;
        const v2CacheKey = `${account.id}:${commentPostId}`;
        if (isV2 && !v2CommentCache.has(v2CacheKey)) {
          if (v2RateLimited.has(account.id) || (v2CommentReads.get(account.id) ?? 0) >= V2_COMMENT_READS_PER_RUN) {
            continue;
          }
          v2CommentReads.set(account.id, (v2CommentReads.get(account.id) ?? 0) + 1);
        }

        // Get API credentials
        const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
        const v2Client = isV2 ? new UnipileV2Client({ apiKey: await v2ApiKeyForAccount(account, encryptionKey) }) : null;
        const unipileApiKey = isV2 ? '' : await decryptApiKey(account.access_token_encrypted!, encryptionKey);
        const unipileDsn = normalizeDsnUrl(account.dsn_url);

        // SDK client no longer needed — using direct REST API for comment replies

        // social_id is what the comments API takes (post_id is the activity id); commentPostId is set above.
        const startCursor = post.last_comment_cursor || null;
        // The account's own comments (first comments, replies) never become leads.
        const ownUserId = isV2 ? ownV2UserId(account.metadata) : null;
        console.log(`[Poll Comments] Fetching comments for post ${post.post_id} (social_id: ${commentPostId}, cursor: ${startCursor || 'none'})`);

        let allComments: UnipileComment[];
        let lastCursor: string | null;
        try {
          const cached = v2CommentCache.get(v2CacheKey);
          const result = cached ?? (v2Client
            ? (isV2LinkedIn
              ? await listLinkedInComments(v2Client, account.unipile_account_id, commentPostId, commentPagesFor((post.comments_counter_seen ?? 0) - (post.comments_count ?? 0)))
              : await listPostComments(v2Client, account.unipile_account_id, commentPostId, startCursor))
            : await fetchAllCommentsRest(
              unipileDsn,
              unipileApiKey,
              account.unipile_account_id,
              commentPostId,
              startCursor
            ));
          if (v2Client && !cached) v2CommentCache.set(v2CacheKey, result);
          allComments = result.comments;
          lastCursor = result.lastCursor;
        } catch (fetchError) {
          const errMsg = fetchError instanceof Error ? fetchError.message : String(fetchError);
          console.error(`[Poll Comments] Failed to fetch comments for post ${post.post_id} (commentPostId: ${commentPostId}):`, errMsg);

          // v2 rate limit: not this post's fault. Leave it unpolled and stop reading this account this run.
          if (isV2 && isUnipileApiError(fetchError) && fetchError.code === 'RATE_LIMITED') {
            v2RateLimited.add(account.id);
            if (isV2LinkedIn) {
              // Unipile's window resets hours later: park this account's reads until then instead of
              // spending one rejected call every run.
              const waitSeconds = fetchError.retryAfterSeconds ?? retryAfterFromMessage(errMsg) ?? 15 * 60;
              const until = new Date(Date.now() + waitSeconds * 1000).toISOString();
              await patchAccountMetadata(supabase, account.id, { v2_comment_reads_paused_until: until });
              console.warn(`[Poll Comments] Unipile comment reads rate-limited for ${account.id}; paused until ${until}`);
            }
            continue;
          }
          errors.push(`Post ${post.post_id}: ${errMsg}`);

          // Detect disconnected account — update DB status and skip remaining posts for this account.
          // Not for v2: they share ACA's platform key, so an auth error there is the key, not this account
          // (v2 account status comes from the account.* webhooks).
          if (
            !isV2 && (errMsg.includes('disconnected_account') ||
            errMsg.includes('Disconnected account') ||
            errMsg.includes('invalid_credentials') ||
            errMsg.includes('invalid_authorization') ||
            errMsg.includes(' 401'))
          ) {
            console.warn(`[Poll Comments] Account ${account.id} is disconnected at Unipile — marking in DB and skipping remaining posts`);
            disconnectedAccountIds.add(account.id);
            await supabase.from('unipile_accounts')
              .update({
                status: 'disconnected',
                error_message: 'Account disconnected from provider. Please reconnect in Settings.',
                updated_at: new Date().toISOString(),
              })
              .eq('id', account.id);
          }

          // Update last_polled_at even on failure to prevent queue starvation
          await supabase
            .from('unipile_monitored_posts')
            .update({
              last_polled_at: new Date().toISOString(),
              error_message: errMsg.substring(0, 500),
              error_count: (post.error_count || 0) + 1,
            })
            .eq('id', post.id);
          continue;
        }

        commentsFound += allComments.length;
        console.log(`[Poll Comments] Found ${allComments.length} comments on post ${post.post_id}`);

        // Debug info
        debugPostComments[post.post_id] = {
          postUrl: post.post_url,
          keyword: campaign.trigger_keywords,
          comments: allComments.slice(0, 5).map((c: UnipileComment) => {
            const data = extractCommentData(c, post.provider);
            return {
              text: c.text || '',
              commentId: data?.commentId,
              commenterId: data?.commenterId,
              commenterName: data?.commenterName,
              networkDistance: data?.networkDistance,
            };
          }),
        };

        // Parse trigger keywords
        const triggerKeywords = campaign.trigger_keywords
          .split(',')
          .map((k: string) => k.trim().toLowerCase())
          .filter((k: string) => k.length > 0);

        // Process each comment
        for (const comment of allComments) {
          const commentText = (comment.text || '').toLowerCase();
          const extracted = extractCommentData(comment, post.provider);

          if (!extracted || !extracted.commenterId) {
            console.warn(`[Poll Comments] Could not extract commenter ID from comment`);
            continue;
          }

          const { commentId, commenterName, commenterHeadline, commenterProfileUrl, commenterPublicIdentifier, commentedAt, networkDistance } = extracted;
          let commenterId = extracted.commenterId;
          if (ownUserId && commenterId === ownUserId) {
            console.log(`[Poll Comments] Skipped comment ${commentId} on ${post.post_id}: the account's own`);
            continue;
          }

          // Check if comment matches trigger keywords
          const matchedKeyword = triggerKeywords.find((keyword: string) =>
            commentText.includes(keyword)
          );

          if (!matchedKeyword) {
            console.log(`[Poll Comments] No keyword (${triggerKeywords.join('/')}) in comment ${commentId} by ${commenterName}: "${commentText.slice(0, 80)}"`);
            continue;
          }

          console.log(`[Poll Comments] Matched keyword "${matchedKeyword}" in comment by ${commenterName}`);

          // Check if we already captured this comment
          const { data: existingLead } = await supabase
            .from('unipile_leads')
            .select('id, status')
            .eq('campaign_id', campaign.id)
            .eq('comment_id', commentId)
            .maybeSingle();

          if (existingLead) {
            console.log(`[Poll Comments] Comment ${commentId} already captured`);
            continue;
          }

          // v2 Instagram DMs go to the messaging identifier, and inbound replies are matched to the
          // lead by it, so it becomes the lead's commenter_id (the profile id would match nothing).
          if (v2Client && isInstagramComment(comment)) {
            try {
              const messagingId = await resolveMessagingId(v2Client, account.unipile_account_id, comment);
              if (!messagingId) {
                console.warn(`[Poll Comments] No messaging identifier for ${commenterName}; retrying next poll`);
                continue;
              }
              commenterId = messagingId;
            } catch (resolveErr) {
              // No lead yet, so the comment is read again next poll (a lead with the profile id could never be DMed).
              console.warn(`[Poll Comments] Messaging identifier lookup failed for ${commenterName}; retrying next poll:`, resolveErr);
              continue;
            }
          }

          // Check if this commenter already has a lead for this post (1 person + 1 post = 1 lead max)
          const { data: existingPostLead } = await supabase
            .from('unipile_leads')
            .select('id')
            .eq('campaign_id', campaign.id)
            .eq('commenter_id', commenterId)
            .eq('post_id', post.id)
            .maybeSingle();

          if (existingPostLead) {
            console.log(`[Poll Comments] User ${commenterId} already captured for post ${post.id}`);
            continue;
          }

          // Check user cooldown across posts
          const cooldownHours = campaign.user_cooldown_hours || 24;
          const cooldownTime = new Date(Date.now() - cooldownHours * 60 * 60 * 1000).toISOString();

          const { data: recentLead } = await supabase
            .from('unipile_leads')
            .select('id')
            .eq('campaign_id', campaign.id)
            .eq('commenter_id', commenterId)
            .gte('captured_at', cooldownTime)
            .maybeSingle();

          if (recentLead) {
            console.log(`[Poll Comments] User ${commenterId} in cooldown period`);
            continue;
          }

          // Create lead record
          const { data: lead, error: leadError } = await supabase
            .from('unipile_leads')
            .insert({
              organization_id: campaign.organization_id,
              campaign_id: campaign.id,
              post_id: post.id,
              commenter_id: commenterId,
              commenter_name: commenterName,
              commenter_profile_url: commenterProfileUrl,
              commenter_public_identifier: commenterPublicIdentifier || null,
              comment_id: commentId,
              comment_text: comment.text || '',
              matched_keyword: matchedKeyword,
              status: 'pending',
              sender_account_id: account.id,
              commenter_headline: commenterHeadline || null,
              // The comment payload says when they're already a 1st-degree connection; delivery trusts it.
              ...(networkDistance === 'FIRST_DEGREE' || networkDistance === 'DISTANCE_1' ? { is_connected: true, connection_source: 'comment_payload', connection_checked_at: new Date().toISOString() } : {}),
            })
            .select()
            .single();

          if (leadError) {
            console.error(`[Poll Comments] Failed to create lead: ${leadError.message}`);
            errors.push(`Lead creation failed: ${leadError.message}`);
            continue;
          }

          leadsCreated++;
          console.log(`[Poll Comments] Created lead ${lead.id}`);

          // Sync lead to CRM
          try {
            const { data: syncResult, error: syncError } = await supabase.rpc('sync_lead_to_crm', {
              p_lead_id: lead.id
            });

            if (syncError) {
              console.error(`[Poll Comments] Failed to sync lead to CRM: ${syncError.message}`);
            } else {
              console.log(`[Poll Comments] Lead ${lead.id} synced to CRM contact ${syncResult}`);
            }
          } catch (syncErr) {
            console.error(`[Poll Comments] CRM sync error:`, syncErr);
          }

          // Delivery is the lead magnet's workflow (Automations): the lead's row in the magnet's
          // table starts it, and its "Deliver lead magnet" step calls _shared/lead-magnet-delivery.ts.
        }

        // Update post last_polled_at and cursor for pagination (reset errors on success)
        await supabase
          .from('unipile_monitored_posts')
          .update({
            last_polled_at: new Date().toISOString(),
            last_comment_cursor: lastCursor,
            comments_processed: (post.comments_processed || 0) + allComments.length,
            error_message: null,
            error_count: 0,
            // v2 LinkedIn: the counter this read caught up to (no new read until it rises again).
            ...(isV2LinkedIn ? { comments_count: post.comments_counter_seen ?? 0 } : {}),
          })
          .eq('id', post.id);

        postsProcessed++;
      } catch (postError) {
        console.error(`[Poll Comments] Error processing post ${post.id}:`, postError);
        errors.push(`Post ${post.id}: ${postError instanceof Error ? postError.message : 'Unknown error'}`);
      }
    }

    // Log job completion
    await logJob(supabase, jobId, 'completed', startTime, {
      postsProcessed,
      commentsFound,
      leadsCreated,
      errors: errors.length > 0 ? errors : undefined,
    });

    console.log(`[Poll Comments] Job ${jobId} completed: ${postsProcessed} posts, ${leadsCreated} leads`);

    return new Response(JSON.stringify({
      success: true,
      jobId,
      postsProcessed,
      commentsFound,
      leadsCreated,
      errors: errors.length > 0 ? errors : undefined,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('[Poll Comments] Fatal error:', error);

    await logJob(supabase, jobId, 'failed', startTime, {
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

/**
 * Log job execution
 */
async function logJob(
  supabase: SupabaseClient<any>,
  _jobId: string,
  status: string,
  startTime: number,
  result: Record<string, unknown>
) {
  const duration = Date.now() - startTime;

  await supabase.from('unipile_job_logs').insert({
    job_type: 'poll_comments',
    status,
    items_processed: (result.postsProcessed as number) || 0,
    items_created: (result.leadsCreated as number) || 0,
    items_failed: 0,
    error_message: (result.error as string) || null,
    error_details: result.errors ? { errors: result.errors, commentsFound: result.commentsFound } : null,
    duration_ms: duration,
  });
}


/**
 * LinkedIn lead magnets on v2: list the post counters of every place that is due (the member's
 * feed and each company page with watched posts), one request per place, and record what they
 * show on the watched rows. Returns the post ids whose counter is ahead of the last read.
 * A 429 on the listing parks it for the account (metadata.v2_post_list_paused_until).
 */
async function refreshV2LinkedInCounters(supabase: SupabaseClient, now = Date.now()): Promise<string[]> {
  const since = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await supabase
    .from('unipile_monitored_posts')
    .select('id, post_id, social_id, linkedin_page_id, post_created_at, comments_checked_at, comments_counter_seen, comments_count, source_account_id, campaign:unipile_campaigns(account_id, status, is_active)')
    .eq('is_active', true)
    .eq('provider', 'LINKEDIN')
    .gte('post_created_at', since);
  if (error) throw new Error(error.message);
  type Row = {
    id: string; post_id: string; social_id: string | null; linkedin_page_id: string | null; post_created_at: string;
    comments_checked_at: string | null; comments_counter_seen: number | null; comments_count: number | null;
    source_account_id: string | null; campaign: { account_id: string; status: string | null; is_active: boolean | null } | null;
  };
  const live = ((rows ?? []) as unknown as Row[]).filter((r) => r.campaign && (r.campaign.status === 'active' || r.campaign.is_active));
  const accountIds = [...new Set(live.map((r) => r.source_account_id ?? r.campaign!.account_id))];
  if (!accountIds.length) return [];
  const { data: accounts } = await supabase
    .from('unipile_accounts')
    .select('*')
    .in('id', accountIds)
    .eq('api_version', 'v2')
    .eq('status', 'active');
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  const due = new Set<string>();

  for (const account of accounts ?? []) {
    const meta = (account.metadata ?? {}) as Record<string, unknown>;
    const pausedUntil = typeof meta.v2_post_list_paused_until === 'string' ? Date.parse(meta.v2_post_list_paused_until) : 0;
    const accountRows = live.filter((r) => (r.source_account_id ?? r.campaign!.account_id) === account.id);
    for (const r of accountRows) if (needsCommentRead(r)) due.add(r.post_id);
    if (pausedUntil > now) continue;
    const memberId = ownV2UserId(account.metadata);
    const client = new UnipileV2Client({ apiKey: await v2ApiKeyForAccount(account, encryptionKey) });

    const places = new Map<string, Row[]>();
    for (const r of accountRows) {
      const place = r.linkedin_page_id || 'profile';
      places.set(place, [...(places.get(place) ?? []), r]);
    }
    const placeCount = places.size;
    const hotPlaces = new Set([...places.entries()].filter(([, rows]) => isHotCommentPlace(rows)).map(([place]) => place));
    // Keep an attempted listing timestamp separate from the observed post
    // counter. A missing/failed counter must not make a post look caught up,
    // yet a failed listing must not be reattempted every two-minute tick.
    const rawAttempts = meta.v2_counter_place_attempts;
    const attempts: Record<string, string> = rawAttempts && typeof rawAttempts === 'object' && !Array.isArray(rawAttempts)
      ? Object.fromEntries(Object.entries(rawAttempts).filter(([k, v]) => places.has(k) && typeof v === 'string')) as Record<string, string>
      : {};
    const DAY_MS = 24 * 60 * 60_000;
    const windowReads = (value: unknown) => Array.isArray(value)
      ? value.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > now - DAY_MS && v <= now)
      : [];
    const listReads = windowReads(meta.v2_counter_list_reads);
    const getReads = windowReads(meta.v2_counter_get_reads);
    const orderedPlaces = [...places.entries()].sort(([a], [b]) =>
      Number(hotPlaces.has(b)) - Number(hotPlaces.has(a)) || (a === 'profile' ? -1 : b === 'profile' ? 1 : 0));
    // A single counter fallback budget for this account/run; separate GET post
    // requests must not be multiplied by campaigns or an absent first page.
    const fallbackPausedUntil = typeof meta.v2_post_counter_paused_until === 'string' ? Date.parse(meta.v2_post_counter_paused_until) : 0;
    let fallbackReads = fallbackPausedUntil > now ? 2 : 0;
    for (const [place, placeRows] of orderedPlaces) {
      const youngest = Math.min(...placeRows.map((r) => now - Date.parse(r.post_created_at)));
      const lastChecked = [...placeRows.map((r) => r.comments_checked_at), attempts[place]].filter(Boolean).sort().pop() ?? null;
      const hot = hotPlaces.has(place);
      if (!placeDue(youngest, lastChecked, now, Math.random() * 5 * 60_000, placeCount, hotPlaces.size, hot)) continue;
      const userId = place === 'profile' ? memberId : place;
      if (!userId) continue;
      if (listReads.length >= 84) break;
      attempts[place] = new Date(now).toISOString();
      listReads.push(now);
      await patchAccountMetadata(supabase, account.id, { v2_counter_place_attempts: attempts, v2_counter_list_reads: listReads });
      try {
        const { counters, items } = await listPlaceCounters(client, account.unipile_account_id, userId);
        console.log(`[Poll Comments] Counters for ${account.id} ${place}: ${items} posts listed, ${counters.size} ids with counters`);
        const checkedAt = new Date(now).toISOString();
        const byPost = new Map<string, Row[]>();
        for (const r of placeRows) byPost.set(r.post_id, [...(byPost.get(r.post_id) ?? []), r]);
        // A missing active/viral post gets the first fallback rather than a cold row.
        const orderedPosts = [...byPost.entries()].sort(([, a], [, b]) =>
          Number(isHotCommentPlace(b)) - Number(isHotCommentPlace(a)));
        for (const [postId, postRows] of orderedPosts) {
          const key = activityKey(postRows[0].social_id) ?? activityKey(postId);
          let counter = key ? counters.get(key) : undefined;
          if (counter === undefined && fallbackReads < 2 && getReads.length < 60) {
            fallbackReads++;
            getReads.push(now);
            await patchAccountMetadata(supabase, account.id, { v2_counter_get_reads: getReads });
            try { counter = (await getPostCounter(client, account.unipile_account_id, postId)) ?? undefined; }
            catch (err) {
              // Preserve any provider cooldown on the get-post route; the
              // periodic listing is still valid, but do not keep probing.
              fallbackReads = 2;
              if (isUnipileApiError(err) && err.code === 'RATE_LIMITED') {
                const message = err instanceof Error ? err.message : String(err);
                const waitSeconds = err.retryAfterSeconds ?? retryAfterFromMessage(message) ?? 60 * 60;
                await patchAccountMetadata(supabase, account.id, { v2_post_counter_paused_until: new Date(now + waitSeconds * 1000).toISOString() });
              }
              console.warn(`[Poll Comments] Counter fallback failed for ${postId}: ${err instanceof Error ? err.message : String(err)}`);
            }
          }
          if (counter === undefined) {
            console.warn(`[Poll Comments] No observed counter for ${postId}; leaving observation stale`);
            continue;
          }
          const patch = { comments_checked_at: checkedAt, comments_counter_seen: counter };
          await supabase.from('unipile_monitored_posts').update(patch).in('id', postRows.map((r) => r.id));
          if (postRows.some((r) => counter! > (r.comments_count ?? 0))) {
            due.add(postId);
            console.log(`[Poll Comments] ${postId} has ${counter} comments (read up to ${postRows[0].comments_count ?? 0}): reading`);
          }
        }
      } catch (listError) {
        const msg = listError instanceof Error ? listError.message : String(listError);
        console.error(`[Poll Comments] Could not list ${place} posts for ${account.id}: ${msg}`);
        if (isUnipileApiError(listError) && listError.code === 'RATE_LIMITED') {
          const waitSeconds = listError.retryAfterSeconds ?? retryAfterFromMessage(msg) ?? 60 * 60;
          await patchAccountMetadata(supabase, account.id, { v2_post_list_paused_until: new Date(now + waitSeconds * 1000).toISOString() });
          break;
        }
      }
    }
  }
  return [...due];
}

/** When a 429 parked this account's comment reads, the time they resume (0 if not parked). */
function v2ReadsPausedUntil(metadata: unknown): number {
  const until = (metadata as Record<string, unknown> | null)?.v2_comment_reads_paused_until;
  const t = typeof until === 'string' ? Date.parse(until) : NaN;
  return Number.isFinite(t) ? t : 0;
}

/** The v2 account's own member id, stored at connect time (metadata.unipile_v2.user_id). */
function ownV2UserId(metadata: unknown): string | null {
  const v2 = ((metadata as Record<string, unknown> | null)?.unipile_v2 ?? {}) as Record<string, unknown>;
  return typeof v2.user_id === 'string' && v2.user_id ? v2.user_id : null;
}


/**
 * Fetch all comments with cursor-based pagination using direct REST API
 * Endpoint: GET /api/v1/posts/{post_id}/comments?account_id={account_id}
 */
async function fetchAllCommentsRest(
  dsnUrl: string,
  apiKey: string,
  accountId: string,
  postId: string,
  startCursor: string | null,
  maxPages: number = 5,
  limit: number = 100
): Promise<{ comments: UnipileComment[]; lastCursor: string | null }> {
  const allComments: UnipileComment[] = [];
  let currentCursor = startCursor;
  let pagesProcessed = 0;

  while (pagesProcessed < maxPages) {
    let url = `${dsnUrl}/api/v1/posts/${encodeURIComponent(postId)}/comments?account_id=${encodeURIComponent(accountId)}&limit=${limit}`;
    if (currentCursor) {
      url += `&cursor=${encodeURIComponent(currentCursor)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-API-KEY': apiKey,
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Comments API ${response.status}: ${errorText.substring(0, 300)}`);
    }

    const data = await response.json() as UnipileCommentListResponse;

    if (data.items && data.items.length > 0) {
      allComments.push(...data.items);
    }

    pagesProcessed++;

    // If there is no next cursor, we have reached the end
    if (!data.cursor) {
      currentCursor = null;
      break;
    }

    currentCursor = data.cursor;
  }

  return { comments: allComments, lastCursor: currentCursor };
}

/**
 * Extract normalized comment data based on platform (LinkedIn vs Instagram)
 */
function extractPublicIdentifierFromProfileUrl(profileUrl: string | null | undefined): string | null {
  if (!profileUrl) return null;
  // Extract slug from LinkedIn profile URLs like:
  // https://www.linkedin.com/in/marc-sutter-xyz/
  const match = profileUrl.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return match ? match[1] : null;
}

function extractCommentData(comment: UnipileComment, provider: string): {
  commentId: string;
  commenterId: string | null;
  commenterName: string;
  commenterHeadline: string | null;
  commenterProfileUrl: string | null;
  commenterPublicIdentifier: string | null;
  commentedAt: string;
  networkDistance: string | null;
} | null {
  if (provider === 'LINKEDIN' && isLinkedInComment(comment)) {
    const profileUrl = comment.author_details?.profile_url || null;
    return {
      commentId: comment.id,
      commenterId: comment.author_details?.id || null,
      commenterName: (typeof comment.author === 'string' ? comment.author : null) || 'Unknown',
      commenterHeadline: comment.author_details?.headline || null,
      commenterProfileUrl: profileUrl,
      commenterPublicIdentifier: comment.author_details?.public_identifier ||
        extractPublicIdentifierFromProfileUrl(profileUrl),
      commentedAt: comment.date || new Date().toISOString(),
      networkDistance: comment.author_details?.network_distance || null,
    };
  }

  if (provider === 'INSTAGRAM' && isInstagramComment(comment)) {
    return {
      commentId: comment.provider_id,
      commenterId: comment.author?.provider_id || comment.author?.pk || null,
      commenterName: comment.author?.public_identifier || 'Unknown',
      commenterHeadline: null,
      commenterProfileUrl: comment.author?.public_identifier
        ? `https://instagram.com/${comment.author.public_identifier}`
        : null,
      commenterPublicIdentifier: null,
      commentedAt: comment.created_at
        ? new Date(comment.created_at * 1000).toISOString()
        : new Date().toISOString(),
      networkDistance: null,
    };
  }

  // Fallback for unexpected formats
  const anyComment = comment as unknown as Record<string, unknown>;
  const fallbackId = (anyComment.id || anyComment.provider_id) as string | undefined;
  const authorDetails = anyComment.author_details as Record<string, unknown> | undefined;
  const authorObj = typeof anyComment.author === 'object' ? anyComment.author as Record<string, unknown> : undefined;

  return {
    commentId: fallbackId || '',
    commenterId: (authorDetails?.id || authorDetails?.provider_id || authorObj?.provider_id) as string || null,
    commenterName: (typeof anyComment.author === 'string' ? anyComment.author : null) ||
      (authorDetails?.name || authorObj?.public_identifier || 'Unknown') as string,
    commenterHeadline: (authorDetails?.headline) as string || null,
    commenterProfileUrl: (authorDetails?.profile_url) as string || null,
    commenterPublicIdentifier: null,
    commentedAt: (anyComment.date || new Date().toISOString()) as string,
    networkDistance: (authorDetails?.network_distance) as string || null,
  };
}
