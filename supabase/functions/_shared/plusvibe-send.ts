/**
 * Send a reply from an ACA conversation through PlusVibe's Unibox.
 *
 * PlusVibe threads are mailbox-less email conversations with provider
 * 'plusvibe'; metadata.plusvibe (written by plusvibe-webhook) holds the
 * connection, the sender address and last_email_id (the reply_to_id).
 *
 * PlusVibe answers with its own email id, not the RFC Message-ID. The message is
 * marked metadata.plusvibe.awaiting_echo; when PlusVibe's UNIBOX_EMAIL_SENT
 * webhook for this send arrives, the webhook attaches the Message-ID to this
 * row instead of storing the send a second time.
 */

import { decryptApiKey } from './unipile-client.ts';
import { PlusVibeClient } from './plusvibe-client.ts';

export function isPlusVibeConversation(conv: { channel?: string | null; mailbox_id?: string | null; provider?: string | null }): boolean {
  return conv.channel === 'email' && !conv.mailbox_id && conv.provider === 'plusvibe';
}

export interface PlusVibeSendResult {
  success: boolean;
  plusvibeEmailId?: string;
  error?: { message: string; code?: string };
}

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadAttachments(
  attachments: Array<{ url: string; filename?: string }> | undefined,
): Promise<Array<{ file_name: string; content: string }>> {
  const out: Array<{ file_name: string; content: string }> = [];
  for (const a of (attachments || []).slice(0, 10)) {
    if (!a?.url) continue;
    if (new URL(a.url).protocol !== 'https:') throw new Error(`Attachment ${a.filename || a.url} must be an https URL`);
    const res = await fetch(a.url);
    if (!res.ok) throw new Error(`Could not fetch attachment ${a.filename || a.url} (${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_ATTACHMENT_BYTES) throw new Error(`Attachment ${a.filename || a.url} is over PlusVibe's 10 MB limit`);
    const name = a.filename || decodeURIComponent(new URL(a.url).pathname.split('/').pop() || 'attachment');
    out.push({ file_name: name, content: toBase64(bytes) });
  }
  return out;
}

/**
 * Sends `html` as a reply in the conversation's PlusVibe thread and records the
 * PlusVibe email id on the message and as the conversation's new last_email_id.
 */
export async function sendPlusVibeReply(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  input: {
    organizationId: string;
    conversationId: string;
    messageId: string;
    html: string;
    subject?: string;
    cc?: string[];
    bcc?: string[];
    attachments?: Array<{ url: string; filename?: string }>;
  },
): Promise<PlusVibeSendResult> {
  const { data: conv } = await supabase
    .from('crm_conversations')
    .select('id, metadata, external_participant_id')
    .eq('id', input.conversationId)
    .eq('organization_id', input.organizationId)
    .maybeSingle();
  const pv = ((conv?.metadata as Record<string, unknown>)?.plusvibe || {}) as Record<string, string>;
  if (!pv.connection_id || !pv.last_email_id || !pv.sender_email) {
    return {
      success: false,
      error: { message: 'This PlusVibe thread has no reply context yet (no reply received from PlusVibe).', code: 'INVALID_CONVERSATION' },
    };
  }
  const to = conv?.external_participant_id;
  if (!to) return { success: false, error: { message: 'Conversation has no recipient', code: 'INVALID_RECIPIENT' } };

  const { data: conn } = await supabase
    .from('email_tool_connections')
    .select('id, organization_id, api_key_encrypted, external_workspace_id, status')
    .eq('id', pv.connection_id)
    .eq('organization_id', input.organizationId)
    .eq('tool_type', 'plusvibe')
    .maybeSingle();
  if (!conn) {
    return { success: false, error: { message: 'The PlusVibe connection for this thread was removed. Reconnect PlusVibe in Settings.', code: 'ACCOUNT_DISCONNECTED' } };
  }

  // Subject: keep the thread's ("Re: ..."), as PlusVibe recommends for threading.
  let subject = input.subject?.trim();
  if (!subject) {
    const { data: recent } = await supabase
      .from('crm_messages')
      .select('email_subject')
      .eq('conversation_id', input.conversationId)
      .not('email_subject', 'is', null)
      .order('created_at', { ascending: false })
      .limit(10);
    const s = ((recent || []) as Array<{ email_subject: string }>)
      .map((m) => (m.email_subject || '').trim())
      .find((x) => x && !/\(no subject\)/i.test(x));
    subject = s ? (/^\s*re\s*:/i.test(s) ? s : `Re: ${s}`) : 'Re:';
  }

  try {
    const apiKey = await decryptApiKey(conn.api_key_encrypted, Deno.env.get('ENCRYPTION_KEY')!);
    const client = new PlusVibeClient(apiKey, conn.external_workspace_id ?? undefined);
    const res = await client.replyToEmail({
      replyToId: pv.last_email_id,
      subject,
      from: pv.sender_email,
      to,
      body: input.html,
      cc: input.cc?.join(', ') || undefined,
      bcc: input.bcc?.join(', ') || undefined,
      attachments: await loadAttachments(input.attachments),
    });

    const sentId = res?.id;
    // The next reply threads off the newest message, like PlusVibe's last_email_id.
    await supabase
      .from('crm_conversations')
      .update({ metadata: { ...(conv!.metadata as Record<string, unknown>), plusvibe: { ...pv, ...(sentId && { last_email_id: sentId }) } } })
      .eq('id', input.conversationId);
    const { data: msg } = await supabase.from('crm_messages').select('metadata').eq('id', input.messageId).maybeSingle();
    await supabase.from('crm_messages').update({
      email_subject: subject,
      email_from: pv.sender_email,
      email_to: [to],
      metadata: {
        ...((msg?.metadata as Record<string, unknown>) || {}),
        plusvibe: { email_id: sentId ?? null, awaiting_echo: true, connection_id: conn.id },
      },
    }).eq('id', input.messageId);

    return { success: true, plusvibeEmailId: sentId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string })?.code;
    return { success: false, error: { message, code: code === 'AUTHENTICATION_FAILED' ? 'ACCOUNT_DISCONNECTED' : code } };
  }
}
