/**
 * Approve or ignore a campaign entry event waiting in review. Shared by the
 * app (campaign-trigger-events) and the MCP so both follow the same rules:
 * only 'review' events, never an invitation whose provider outcome is
 * uncertain, and approval re-queues the event so the worker still runs
 * admission (suppression, exclusions, duplicates) before enrolling.
 */
// deno-lint-ignore-file no-explicit-any

export class EntryReviewError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type EntryReviewAction = 'approve' | 'ignore';

export async function reviewCampaignEntryEvent(
  supabase: any,
  input: { organizationId: string; userId: string; eventId: string; campaignId?: string | null; action: EntryReviewAction },
) {
  const { organizationId, userId, eventId, campaignId, action } = input;
  const { data: event, error } = await supabase.from('campaign_trigger_events').select('id,status,decision_state,campaign_id,account_id,context').eq('id', eventId).eq('organization_id', organizationId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!event) throw new EntryReviewError('Event not found', 404);
  if (campaignId && campaignId !== event.campaign_id) throw new EntryReviewError('Event does not belong to this campaign', 404);
  if (event.status !== 'review') throw new EntryReviewError('Only events awaiting review can be reviewed', 409);
  if (action === 'approve' && event.account_id && event.context?.invitationId) {
    const { data: decision, error: decisionError } = await supabase.from('campaign_trigger_invite_decisions').select('state').eq('account_id', event.account_id).eq('invitation_id', event.context.invitationId).maybeSingle();
    if (decisionError) throw new Error(decisionError.message);
    if (decision && decision.state !== 'completed') throw new EntryReviewError('The invitation outcome is uncertain. Check LinkedIn before continuing; this action cannot be retried automatically.', 409);
  }
  const { data: updated, error: updateError } = await supabase.from('campaign_trigger_events').update({
    status: action === 'approve' ? 'pending' : 'ignored',
    reason: action === 'approve' ? 'Approved by an organization member; waiting for admission checks' : 'Ignored after review',
    reviewed_by: userId, reviewed_at: new Date().toISOString(), lease_until: null,
    ...(action === 'ignore' ? { processed_at: new Date().toISOString() } : {}),
  }).eq('id', eventId).eq('organization_id', organizationId).eq('status', 'review').select('*').maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!updated) throw new EntryReviewError('This event was already reviewed', 409);
  return updated;
}

/** Owners, admins, or members with an explicit campaign-write permission (the app's model). */
export async function canManageCampaigns(supabase: any, organizationId: string, userId: string): Promise<boolean> {
  const { data: member, error } = await supabase.from('organization_members').select('role,permissions').eq('organization_id', organizationId).eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return !!member && (['owner', 'admin'].includes(member.role) || (Array.isArray(member.permissions) && member.permissions.some((p: string) => ['campaigns:write', 'manage_campaigns', 'admin:*', '*'].includes(p))));
}
