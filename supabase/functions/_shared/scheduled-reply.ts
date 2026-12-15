/**
 * Scheduled inbox replies ("send later").
 *
 * Queues a reply in crm_message_queue (source_type 'manual' + conversation_id).
 * crm-process-message-queue sends it at scheduled_for through sendThreadedReply,
 * the same path as an immediate reply (signature, threading, every channel).
 * cancel_on_reply: a DB trigger cancels it when the contact replies first.
 *
 * Used by crm-send-message (inbox + aca CLI) and the MCP send_conversation_reply tool.
 */

export interface ScheduleReplyInput {
  organizationId: string;
  conversationId: string;
  content: string;
  contentType?: string;
  subject?: string;
  attachments?: Array<{ type: string; url: string; filename?: string }>;
  cc?: string[];
  bcc?: string[];
  senderType?: 'user' | 'ai' | 'automation' | 'system';
  senderUserId?: string | null;
  sendAt: Date;
  cancelOnReply?: boolean;
  metadata?: Record<string, unknown>;
}

export const MAX_SCHEDULE_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

/** Returns an error string for an unusable send_at, or null. */
export function validateSendAt(sendAt: Date): string | null {
  if (Number.isNaN(sendAt.getTime())) return 'send_at must be an ISO 8601 timestamp';
  if (sendAt.getTime() > Date.now() + MAX_SCHEDULE_AHEAD_MS) return 'send_at must be within the next year';
  return null;
}

export async function scheduleThreadedReply(
  supabase: any,
  input: ScheduleReplyInput,
): Promise<{ item: Record<string, unknown> } | { error: string }> {
  const { data: conv, error: convErr } = await supabase
    .from('crm_conversations')
    .select('id, contact_id, channel, channel_account_id, external_participant_id, mailbox_id, provider, messaging_sender_id, crm_contacts(display_name)')
    .eq('id', input.conversationId)
    .eq('organization_id', input.organizationId)
    .maybeSingle();

  if (convErr || !conv) return { error: 'Conversation not found' };
  if (!conv.contact_id) return { error: 'Conversation has no contact' };
  if (!conv.external_participant_id) return { error: 'Conversation has no recipient' };
  const isSmtpEmail = conv.channel === 'email' && !!conv.mailbox_id;
  const isTwilio = conv.provider === 'twilio';
  if (!isSmtpEmail && !conv.channel_account_id && !(isTwilio && conv.messaging_sender_id)) {
    return { error: 'Conversation has no sending account' };
  }

  const contact = Array.isArray(conv.crm_contacts) ? conv.crm_contacts[0] : conv.crm_contacts;
  const { data: item, error } = await supabase
    .from('crm_message_queue')
    .insert({
      organization_id: input.organizationId,
      conversation_id: conv.id,
      contact_id: conv.contact_id,
      channel: conv.channel,
      channel_account_id: conv.channel_account_id,
      recipient_external_id: conv.external_participant_id,
      recipient_display_name: contact?.display_name || null,
      content: input.content || '',
      content_type: input.contentType || 'text',
      attachments: input.attachments || [],
      email_subject: input.subject || null,
      email_cc: input.cc?.length ? input.cc : null,
      email_bcc: input.bcc?.length ? input.bcc : null,
      sender_type: input.senderType || 'user',
      sender_user_id: input.senderUserId || null,
      source_type: 'manual',
      scheduled_for: input.sendAt.toISOString(),
      // One attempt: a failed provider call may still have delivered, and a
      // duplicate follow-up is worse than a visible "failed" the user can resend.
      max_attempts: 1,
      cancel_on_reply: input.cancelOnReply !== false,
      metadata: { scheduled_reply: true, ...(input.metadata || {}) },
    })
    .select('id, conversation_id, scheduled_for, status, cancel_on_reply, content, content_type, email_subject')
    .single();

  if (error) return { error: error.message };
  return { item };
}
