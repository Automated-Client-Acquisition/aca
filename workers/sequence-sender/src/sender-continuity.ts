import type { SupabaseClient } from '@supabase/supabase-js';

export interface ThreadSender {
  mailboxId: string | null;
  step?: number;
  inReplyTo?: string;
  references?: string[];
  subject?: string;
}

export type SenderWaitReason =
  'paused' | 'disconnected' | 'removed' | 'domain_hold' |
  'unavailable' | 'daily_limit' | 'missing_thread' | 'replacement_unavailable';

export interface SenderReassignment {
  step: number;
  from_mailbox_id: string | null;
  requested_at: string;
}

export interface SenderMetadata {
  sender_wait?: { reason: SenderWaitReason; mailbox_id: string | null };
  sender_reassignment?: SenderReassignment;
  continue_from_conversation_id?: string;
  source_sequence_id?: string;
}

export const hasContinuationRequest = (metadata: SenderMetadata) =>
  !!(metadata.continue_from_conversation_id || metadata.source_sequence_id);

export function senderPlan(step: number, metadata: SenderMetadata, own: ThreadSender | null, source: ThreadSender | null) {
  const request = metadata.sender_reassignment;
  // A move applies to one step only. After that send, own history becomes the
  // new anchor; never return to the explicitly abandoned external thread.
  if (request?.step === step) {
    const previous = own ?? source;
    return { kind: 'move' as const, excludedMailboxId: previous?.mailboxId ?? request.from_mailbox_id, oldSubject: previous?.subject };
  }
  const movedAlready = !!request && request.step < step;
  const anchor = movedAlready
    ? (own?.step !== undefined && own.step >= request!.step ? own : null)
    : (own ?? source);
  if (anchor?.mailboxId) return { kind: 'pinned' as const, anchor, mailboxId: anchor.mailboxId, external: !!source && !movedAlready };
  if (anchor || hasContinuationRequest(metadata) || movedAlready) return { kind: 'missing' as const };
  return { kind: 'fresh' as const };
}

export function originalSenderInRule(
  mailboxId: string,
  mailboxTags: readonly string[],
  settings: {
    mailbox_ids?: readonly string[] | null;
    mailbox_selection?: { mode?: 'auto' | 'manual'; tags?: readonly string[] | null; tag_match?: 'any' | 'all' } | null;
  },
): boolean {
  const rule = settings.mailbox_selection;
  if (rule?.mode !== 'auto') {
    return !settings.mailbox_ids?.length || settings.mailbox_ids.includes(mailboxId);
  }
  const tags = rule.tags?.filter(Boolean) ?? [];
  if (!tags.length) return true;
  return rule.tag_match === 'all'
    ? tags.every((tag) => mailboxTags.includes(tag))
    : tags.some((tag) => mailboxTags.includes(tag));
}

export function classifyPinnedSender(
  mailbox: {
    status?: string | null;
    imap_connected?: boolean | null;
    health_score?: number | null;
    daily_limit?: number | null;
    daily_sent?: number | null;
  } | null,
  { inRule, warming, domainOnHold, inFlight = 0 }: {
    inRule: boolean;
    warming: boolean;
    domainOnHold: boolean;
    inFlight?: number;
  },
): SenderWaitReason | null {
  if (!mailbox || mailbox.status === 'disconnected') return 'disconnected';
  if (!inRule) return 'removed';
  if (mailbox.status === 'paused') return 'paused';
  if (domainOnHold) return 'domain_hold';
  if (mailbox.status !== 'ready' || !mailbox.imap_connected ||
      warming || (mailbox.health_score ?? 0) < 0.5 || !(Number(mailbox.daily_limit) > 0)) return 'unavailable';
  if ((mailbox.daily_sent ?? 0) + inFlight >= Number(mailbox.daily_limit)) return 'daily_limit';
  return null;
}

export const cleanThreadSubject = (subject: string | null | undefined) =>
  (subject ?? '').replace(/^(?:\s*re\s*:\s*)+/i, '').trim();

export const ACCEPTED_THREAD_SENDS = ['sent', 'delivered', 'opened', 'clicked', 'replied', 'auto_replied'];

export async function resolveOwnThread(
  supabase: SupabaseClient, enrollment: {
    current_step: number; sequence_id: string; lead_id: string; created_at?: string | null;
  }, organizationId: string,
): Promise<ThreadSender | null> {
  if (enrollment.current_step <= 0) return null;
  let query = supabase.from('email_send_log')
    .select('mailbox_id, subject, email_message_id, email_references, sequence_step')
    .eq('organization_id', organizationId)
    .eq('sequence_id', enrollment.sequence_id)
    .eq('lead_id', enrollment.lead_id)
    .lt('sequence_step', enrollment.current_step)
    .in('status', ACCEPTED_THREAD_SENDS);
  if (enrollment.created_at) query = query.gte('created_at', enrollment.created_at);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error; // Never fall back to another mailbox when history could not be read.
  if (!data) return null;
  return {
    mailboxId: data.mailbox_id,
    step: data.sequence_step ?? undefined,
    subject: data.subject ?? undefined,
    inReplyTo: data.email_message_id ?? undefined,
    references: data.email_message_id ? [...(data.email_references ?? []), data.email_message_id] : undefined,
  };
}

