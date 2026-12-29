import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { AuthError, callerHasScope, type AuthenticatedCaller } from './cli-auth.ts';
import { LINKEDIN_LEAD_MAGNET_CANARY_PRIORITY, LINKEDIN_CANARY_STALE_MS } from './lead-magnet-linkedin-recovery.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function renderCanaryMessage(template: string, firstName: string, resource: string): string {
  const rendered = template.trim().replaceAll('{first name}', firstName);
  const urls = rendered.match(/https?:\/\/[^\s]+/gi) ?? [];
  if (rendered.length < 1 || rendered.length > 1500 || !rendered.endsWith('?') ||
      urls.length !== 1 || urls[0] !== resource || !resource.startsWith('https://') || /\{[^}]*\}/.test(rendered)) {
    throw new AuthError('Use the exact HTTPS resource link once, end with a question, and use only {first name} as a placeholder.', 400);
  }
  return rendered;
}

export async function assertLeadMagnetCanaryOperator(
  db: SupabaseClient,
  caller: AuthenticatedCaller | null,
  organizationId: string,
) {
  if (!caller || caller.organization_id !== organizationId || !callerHasScope(caller, 'cli')) {
    throw new AuthError('Forbidden.', 403);
  }
  const { data: member, error } = await db.from('organization_members')
    .select('role,is_primary_owner,joined_at').eq('organization_id', organizationId).eq('user_id', caller.user_id).maybeSingle();
  if (error) throw error;
  if (!member?.joined_at || !(member.is_primary_owner || ['owner', 'admin'].includes(member.role))) {
    throw new AuthError('A current workspace owner or admin is required.', 403);
  }
}

/** No campaign, lead, graph, follow-up, or CRM mutations; queues one native LinkedIn DM only. */
export async function leadMagnetCanary(
  db: SupabaseClient,
  organizationId: string,
  workflowId: string,
  body: Record<string, unknown>,
) {
  const leadId = String(body.lead_id ?? '');
  const action = String(body.action ?? '');
  if (!UUID.test(leadId) || !['lead_magnet_test_preview', 'lead_magnet_test_send', 'lead_magnet_test_status'].includes(action)) {
    throw new AuthError('Provide a valid, single captured lead ID.', 400);
  }
  if (action === 'lead_magnet_test_send' && body.confirm_lead_id !== leadId) {
    throw new AuthError('Confirm the exact captured lead ID before sending.', 400);
  }

  const { data: lead, error: leadError } = await db.from('unipile_leads')
    .select('id,campaign_id,post_id,crm_contact_id,sender_account_id,commenter_id,commenter_name,matched_keyword,comment_text,status,is_connected,dm_sent_at,ai_conversation_active,captured_at')
    .eq('organization_id', organizationId).eq('id', leadId).maybeSingle();
  if (leadError) throw leadError;
  if (!lead) throw new AuthError('Captured lead not found.', 404);

  const { data: campaign, error: campaignError } = await db.from('unipile_campaigns')
    .select('id,is_active,lead_magnet_url').eq('organization_id', organizationId).eq('workflow_id', workflowId)
    .eq('id', lead.campaign_id).maybeSingle();
  if (campaignError) throw campaignError;
  if (!campaign) throw new AuthError('This commenter does not belong to the requested workflow.', 404);

  // The queue row uses the captured lead UUID as an idempotency key (queue IDs are otherwise random).
  const { data: canary, error: canaryError } = await db.from('unipile_message_queue')
    .select('id,status,sent_at,attempts,last_attempt_at').eq('organization_id', organizationId)
    .eq('id', leadId).eq('lead_id', leadId).eq('campaign_id', campaign.id).maybeSingle();
  if (canaryError) throw canaryError;
  if (action === 'lead_magnet_test_status' || canary) {
    const stale = canary?.status === 'processing' && Date.now() - Date.parse(canary.last_attempt_at ?? '') > LINKEDIN_CANARY_STALE_MS;
    return { success: true, queued_now: false, test: canary ?? null, needs_provider_verification: stale };
  }

  const matched = String(lead.matched_keyword ?? '').trim().toLowerCase();
  const comment = String(lead.comment_text ?? '').trim().toLowerCase().replace(/[!. ]+$/, '');
  if (!campaign.is_active || !lead.sender_account_id || !lead.commenter_id || !lead.crm_contact_id ||
      !lead.is_connected || lead.dm_sent_at || lead.ai_conversation_active || lead.status !== 'comment_reply_failed' ||
      !matched || comment !== matched || !Number.isFinite(Date.parse(lead.captured_at ?? '')) ||
      Date.now() - Date.parse(lead.captured_at) > 7 * 86400000) {
    throw new AuthError('Canary requires a recent first-degree keyword requester whose public-reply step stopped before any DM.', 409);
  }

  const resources = await Promise.all([
    db.from('unipile_monitored_posts').select('post_url').eq('id', lead.post_id).eq('organization_id', organizationId)
      .eq('campaign_id', campaign.id).eq('provider', 'LINKEDIN').eq('source_account_id', lead.sender_account_id).maybeSingle(),
    db.from('unipile_accounts').select('id,display_name').eq('id', lead.sender_account_id).eq('organization_id', organizationId)
      .eq('status', 'active').eq('provider', 'LINKEDIN').eq('api_version', 'v2').maybeSingle(),
    db.from('crm_contacts').select('first_name').eq('id', lead.crm_contact_id).eq('organization_id', organizationId)
      .eq('status', 'active').eq('outreach_status', 'unreached').maybeSingle(),
    db.from('unipile_message_queue').select('id').eq('organization_id', organizationId).eq('lead_id', leadId).limit(1),
    db.from('workflow_runs').select('id').eq('organization_id', organizationId).eq('input->>lead_id', leadId)
      .in('status', ['queued', 'running', 'waiting']).limit(1),
    db.from('crm_messages').select('id').eq('organization_id', organizationId).eq('contact_id', lead.crm_contact_id)
      .eq('direction', 'outbound').limit(1),
  ]);
  const [post, sender, contact, queued, inFlight, outbound] = resources;
  const failure = resources.find(x => x.error)?.error;
  if (failure) throw failure;
  if (!post.data || !sender.data || !contact.data || queued.data?.length || inFlight.data?.length || outbound.data?.length) {
    throw new AuthError('The sender or post could not be verified, the contact is not eligible, or there is existing or pending outbound activity.', 409);
  }

  const firstName = String(contact.data.first_name || lead.commenter_name || 'there').trim().split(/\s+/)[0] || 'there';
  const message = renderCanaryMessage(String(body.message ?? ''), firstName, campaign.lead_magnet_url ?? '');
  if (action === 'lead_magnet_test_preview') return {
    success: true, preview: true, lead_id: leadId, recipient: lead.commenter_name,
    sender: sender.data.display_name, post: post.data.post_url, message,
  };

  const { data, error } = await db.from('unipile_message_queue').insert({
    id: leadId, organization_id: organizationId, campaign_id: campaign.id, lead_id: leadId,
    account_id: sender.data.id, recipient_platform_id: lead.commenter_id, recipient_name: lead.commenter_name,
    message_text: message, scheduled_for: new Date().toISOString(), status: 'pending',
    priority: LINKEDIN_LEAD_MAGNET_CANARY_PRIORITY, attempts: 0, max_attempts: 3,
  }).select('id,status,sent_at,attempts').single();
  if (error?.code === '23505') throw new AuthError('The one-person test already exists. Check its status; do not resend.', 409);
  if (error) throw error;
  return { success: true, queued_now: true, test: data };
}
