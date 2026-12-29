import { timingSafeEqual } from 'node:crypto';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const uuid = (x: unknown) => typeof x === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const firstDegree = (v: string) => ['DISTANCE_1', 'FIRST_DEGREE'].includes(v);
const otherDegree = (v: string) => ['DISTANCE_2', 'DISTANCE_3', 'SECOND_DEGREE', 'THIRD_DEGREE', 'OUT_OF_NETWORK'].includes(v);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const enc = new TextEncoder();
  const provided = enc.encode(req.headers.get('authorization') ?? '');
  const expected = enc.encode('Bearer ' + serviceKey);
  if (!serviceKey || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const input = await req.json().catch(() => null);
  if (!input || !uuid(input.organization_id) || !uuid(input.post_id) || !uuid(input.lead_id) ||
      !['inspect', 'apply'].includes(input.mode)) return json({ error: 'invalid_request' }, 400);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('UNIPILE_V2_API_KEY');
  if (!url || !key) return json({ error: 'missing_configuration' }, 503);
  const db = createClient(url, serviceKey);
  const audit = () => db.from('linkedin_lead_magnet_public_backfill');
  const slug = 'v2_public_backfill';
  let claimed = false;
  try {
    const { data: lead, error: leadError } = await db.from('unipile_leads')
      .select('id,organization_id,post_id,campaign_id,commenter_id,comment_id,matched_keyword,sender_account_id,is_connected,dm_sent_at,dm_message_id,comment_replied_at,comment_reply_id')
      .eq('organization_id', input.organization_id).eq('post_id', input.post_id).eq('id', input.lead_id).maybeSingle();
    if (leadError) throw new Error('aca_read_failed');
    if (!lead || !lead.commenter_id || !lead.comment_id || !lead.matched_keyword || !lead.sender_account_id ||
        lead.is_connected !== false || lead.dm_sent_at || lead.dm_message_id || lead.comment_replied_at || lead.comment_reply_id) {
      return json({ result: 'already_handled_or_not_eligible' }, 409);
    }
    const [postRes, senderRes, campaignRes, qRes, repliesRes, ledgerRes] = await Promise.all([
      db.from('unipile_monitored_posts').select('post_id,social_id,linkedin_page_id,provider,campaign_id,source_account_id,is_active').eq('id',lead.post_id).maybeSingle(),
      db.from('unipile_accounts').select('unipile_account_id,status,api_version,provider,display_name,username,metadata,access_token_encrypted').eq('organization_id',lead.organization_id).eq('id',lead.sender_account_id).maybeSingle(),
      db.from('unipile_campaigns').select('id,is_active,lead_magnet_url,auto_accept_connections,auto_send_on_connection,require_connection_for_linkedin').eq('organization_id',lead.organization_id).eq('id',lead.campaign_id).maybeSingle(),
      db.from('unipile_message_queue').select('id').eq('organization_id',lead.organization_id)
        .eq('account_id',lead.sender_account_id).eq('recipient_platform_id',lead.commenter_id)
        .or('status.in.(pending,processing),and(status.eq.sent,message_text.ilike.*automatedclientacquisition.com/guides/claude*)').limit(1),
      db.from('unipile_leads').select('id').eq('organization_id',lead.organization_id).eq('post_id',lead.post_id)
        .eq('sender_account_id',lead.sender_account_id).eq('commenter_id',lead.commenter_id)
        .or('dm_sent_at.not.is.null,dm_message_id.not.is.null,comment_replied_at.not.is.null,comment_reply_id.not.is.null').limit(1),
      audit().select('state').eq('lead_id',lead.id).maybeSingle(),
    ]);
    if ([postRes,senderRes,campaignRes,qRes,repliesRes,ledgerRes].some(r=>r.error)) throw new Error('aca_read_failed');
    const post = postRes.data, sender = senderRes.data, campaign = campaignRes.data;
    const owner = String(post?.linkedin_page_id || sender?.metadata?.unipile_v2?.user_id || '');
    if (ledgerRes.data || qRes.data?.length || repliesRes.data?.length) return json({ result: 'already_handled_or_queued' }, 409);
    if (!post?.is_active || post.provider !== 'LINKEDIN' || post.campaign_id !== lead.campaign_id ||
        post.source_account_id !== lead.sender_account_id || !campaign?.is_active || !campaign.auto_accept_connections || !campaign.auto_send_on_connection || !campaign.require_connection_for_linkedin || lead.matched_keyword.trim().toLowerCase() !== 'claude' ||
        !/^https:\/\/www\.automatedclientacquisition\.com\/guides\/claude(?:[/?#]|$)/.test(campaign.lead_magnet_url ?? '') ||
        sender?.status !== 'active' || sender.provider !== 'LINKEDIN' || sender.api_version !== 'v2' ||
        sender.access_token_encrypted || !owner) {
      return json({ result: 'sender_or_post_not_eligible' }, 409);
    }
    const platformPost = post.social_id || post.post_id;
    if (!platformPost || !sender.unipile_account_id) throw new Error('aca_identifiers_missing');
    const base = 'https://api.unipile.com/v2/' + encodeURIComponent(sender.unipile_account_id) + '/posts/' + encodeURIComponent(platformPost) + '/comments';
    const commentUrl = base + '/' + encodeURIComponent(lead.comment_id);
    const provider = async (target: string, method: 'GET' | 'POST' = 'GET', body?: object) => {
      const result = await fetch(target, { method, redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (!result.ok) throw new Error('provider_' + method.toLowerCase() + '_' + result.status);
      const value = await result.text();
      return value ? JSON.parse(value) : null;
    };
    const recent = await provider(base+'?limit=100&offset=0&sort_by=MOST_RECENT');
    if (!Array.isArray(recent?.data)) throw new Error('provider_comments_unavailable');
    const comment = recent.data.find((item: any) => item?.id === lead.comment_id);
    if (!comment || comment.author?.id !== lead.commenter_id) return json({ result: 'comment_identity_unverified' }, 409);
    const distance = String(comment.author?.specifics?.network_distance ?? comment.author?.network_distance ?? '');
    if (firstDegree(distance)) return json({ result: 'now_connected_no_public_ask' }, 409);
    if (!otherDegree(distance)) return json({ result: 'connection_degree_unverified' }, 409);
    // Some LinkedIn responses omit the counter. Inspect the thread rather than assuming it is empty.
    if (!Number.isInteger(comment.replies_counter) || comment.replies_counter !== 0) {
      const thread = await provider(commentUrl+'/replies?limit=100');
      if (!Array.isArray(thread?.data) || thread.next_cursor || thread.cursor ||
          (Number.isInteger(comment.replies_counter) && thread.data.length < comment.replies_counter)) {
        return json({ result: 'public_thread_unverified' }, 409);
      }
      if (thread.data.some((reply: any) => !reply?.author?.id || String(reply.author.id) === owner)) {
        return json({ result: 'existing_or_unverified_reply_author' }, 409);
      }
    }
    let alreadyLiked = false;
    if (!Number.isInteger(comment.reactions_counter) || comment.reactions_counter > 0) {
      const list = await provider(commentUrl+'/reactions?limit=100');
      if (!Array.isArray(list?.data) || list.next_cursor || list.cursor || (Number.isInteger(comment.reactions_counter) && list.data.length < comment.reactions_counter)) return json({ result: 'reactions_unverified' }, 409);
      const actor = (r: any) => String(r?.author?.id ?? r?.user?.id ?? r?.user_id ?? '');
      if (list.data.some((r: any) => !actor(r))) return json({ result: 'reactions_unverified' }, 409);
      const own = list.data.find((r: any) => actor(r) === owner);
      if (own && (own.reaction ?? own.type) !== 'linkedin_like') return json({ result: 'existing_different_reaction' }, 409);
      alreadyLiked = !!own;
    }
    const namedAdmin = String(sender.display_name || sender.username || '').trim();
    if (post.linkedin_page_id && !namedAdmin) return json({ result: 'page_admin_name_unavailable' }, 409);
    const text = post.linkedin_page_id
      ? 'Thanks for asking for the Claude Code kit! Could you send ' + namedAdmin + ' a connection request? They’ll DM you all six skills once connected.'
      : 'Thanks for asking for the Claude Code kit! Could you send me a connection request? I’ll accept it and DM you all six skills.';
    if (input.mode === 'inspect') return json({ result: 'eligible', actions: [...(alreadyLiked ? [] : ['like']), 'reply'], reply: text });
    const guard = await db.from('unipile_leads').select('id').eq('id',lead.id).eq('organization_id',lead.organization_id)
      .eq('sender_account_id',lead.sender_account_id).eq('is_connected',false)
      .is('comment_replied_at',null).is('comment_reply_id',null).is('dm_sent_at',null).is('dm_message_id',null).maybeSingle();
    if (guard.error || !guard.data) return json({ result: 'lead_changed' }, 409);
    const claim = await audit().insert({lead_id:lead.id,organization_id:lead.organization_id,sender_account_id:lead.sender_account_id,
      post_id:lead.post_id,comment_id:lead.comment_id,state:'claimed'});
    if (claim.error?.code === '23505') return json({ result: 'already_claimed' }, 409);
    if (claim.error) throw new Error('aca_claim_failed');
    claimed = true;
    if (!alreadyLiked) await provider(commentUrl+'/reactions','POST',{reaction:'linkedin_like',...(post.linkedin_page_id ? {react_as:post.linkedin_page_id}: {})});
    const liked = await audit().update({state:'liked',reaction_confirmed:true}).eq('lead_id',lead.id);
    if (liked.error) throw new Error('aca_state_write_failed');
    const posted = await provider(commentUrl,'POST',{text,...(post.linkedin_page_id ? {comment_as:post.linkedin_page_id}: {})});
    if (typeof posted?.id !== 'string' || !posted.id) throw new Error('public_reply_unconfirmed');
    const cached = await db.from('unipile_leads').update({status:'awaiting_connection',comment_reply_id:posted.id,comment_reply_text:text,comment_replied_at:new Date().toISOString()})
      .eq('id',lead.id).eq('organization_id',lead.organization_id).eq('sender_account_id',lead.sender_account_id)
      .eq('is_connected',false).is('dm_sent_at',null).is('dm_message_id',null).is('comment_replied_at',null).is('comment_reply_id',null)
      .select('id').maybeSingle();
    const recorded = await audit().update({state:'complete',reply_id:posted.id,reason:cached.error||!cached.data?'aca_lead_cache_not_updated':null}).eq('lead_id',lead.id);
    if (recorded.error) throw new Error('aca_state_write_failed');
    return json({ result: 'liked_and_replied', lead_cache_updated: !!cached.data });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const reason = /^(provider_(get|post)_\d{3}|provider_comments_unavailable|aca_(read_failed|identifiers_missing|claim_failed|state_write_failed)|public_reply_unconfirmed)$/.test(message) ? message : 'ambiguous_provider_or_aca_error';
    if (claimed) await audit().update({state:'review',reason}).eq('lead_id',input.lead_id);
    console.warn(slug,reason);
    return json({ error: reason, review_before_retry: claimed }, 502);
  }
});
