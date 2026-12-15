/**
 * PlusVibe webhook event handlers (called by plusvibe-webhook).
 *
 * PlusVibe senders are not ACA mailboxes, so threads are mailbox-less email
 * conversations with provider = 'plusvibe' (one per contact). The conversation's
 * metadata.plusvibe holds what a reply through PlusVibe needs (Phase 4):
 * connection_id, thread_id, last_email_id (= reply_to_id), sender address.
 *
 * A lead reply gets the same downstream behaviour as an IMAP reply
 * (workers/imap-poller processInboundEmail): CRM message, OOO snooze,
 * enrollment stop/pause, AI classification + lead_intent, reply-intent
 * automation triggers, unsubscribe cascade, follow-up rules, momentum, autopilot.
 * Conversation counters, unread, reopen-on-reply and webhooks come from the
 * crm_messages triggers.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2.39.0';
import {
  detectAutoReply,
  detectOutOfOffice,
  calculateOOOResumeAt,
  processReplyForEnrollment,
  processReplyForConversationEnrollments,
} from './reply-processing.ts';
import { parseOOOReturnDate } from './ooo-date-parser.ts';
import { classifyReply, type LeadIntent } from './reply-classifier.ts';
import { evaluateFollowupRules } from './followup-rule-engine.ts';
import { computeMomentum } from './momentum-calculator.ts';
import { processAutopilot } from './conversation-autopilot.ts';
import { applyUnsubscribe } from './unsubscribe.ts';
import { decryptApiKey } from './unipile-client.ts';

// deno-lint-ignore no-explicit-any
type Payload = Record<string, any>;

export interface PlusVibeConnectionRow {
  id: string;
  organization_id: string;
  external_workspace_id: string | null;
  name?: string;
}

export type HandlerOutcome = { status: 'processed' | 'ignored'; note?: string };

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const lowerEmail = (v: unknown) => str(v).trim().toLowerCase();

/** "Jane Doe <jane@x.com>" -> { name: 'Jane Doe', email: 'jane@x.com' } */
export function parseAddress(header: unknown): { name: string; email: string } {
  const h = str(header).replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  const m = h.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim(), email: m[2].trim().toLowerCase() };
  return { name: '', email: h.toLowerCase() };
}

/** PlusVibe label key -> ACA lead intent. Unknown/custom labels map to null. */
export function labelToIntent(label: string): LeadIntent | null {
  switch (label.toUpperCase()) {
    case 'INTERESTED':
    case 'HOT_LEAD':
      return 'interested';
    case 'NOT_INTERESTED':
    case 'WRONG_PERSON':
      return 'not_interested';
    case 'MEETING_BOOKED':
    case 'MEETING_SCHEDULED':
      return 'meeting_booked';
    case 'OUT_OF_OFFICE':
      return 'out_of_office';
    case 'AUTOMATIC_REPLY':
    case 'AUTO_REPLY':
      return 'auto_reply';
    case 'UNSUBSCRIBED':
    case 'UNSUBSCRIBE':
      return 'unsubscribe';
    case 'DO_NOT_CONTACT':
      return 'do_not_contact';
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Contacts + conversations
// ---------------------------------------------------------------------------

async function findContactId(supabase: SupabaseClient, orgId: string, email: string): Promise<string | null> {
  if (!email) return null;
  const { data, error } = await supabase.rpc('crm_contact_ids_by_email', {
    p_organization_id: orgId,
    p_email: email,
  });
  if (error) throw new Error(`Contact lookup failed: ${error.message}`);
  return ((data ?? []) as Array<{ id: string }>)[0]?.id ?? null;
}

/** Finds the lead's contact, creating it from the PlusVibe lead fields if new. */
export async function resolveContact(
  supabase: SupabaseClient,
  orgId: string,
  email: string,
  p: Payload,
): Promise<string> {
  const existing = await findContactId(supabase, orgId, email);
  if (existing) return existing;

  const first = str(p.first_name).trim() || null;
  const last = str(p.last_name).trim() || null;
  const display = [first, last].filter(Boolean).join(' ') || email;
  const { data, error } = await supabase
    .from('crm_contacts')
    .insert({
      organization_id: orgId,
      first_name: first,
      last_name: last,
      display_name: display,
      primary_email: email,
      company: str(p.company_name).trim() || null,
      job_title: str(p.job_title).trim() || null,
      // linkedin_url is a generated column (= primary_linkedin_url)
      primary_linkedin_url: str(p.linkedin_person_url).trim() || null,
      source: 'plusvibe',
      status: 'active',
    })
    .select('id')
    .single();
  if (data?.id) return data.id;
  if (error?.code === '23505') {
    const again = await findContactId(supabase, orgId, email);
    if (again) return again;
  }
  throw new Error(`Could not create contact for ${email}: ${error?.message ?? 'unknown error'}`);
}

async function getOrCreateConversation(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  contactId: string,
  leadEmail: string,
  threadId: string | null,
): Promise<string> {
  const { data, error } = await supabase.rpc('get_or_create_conversation', {
    p_org_id: conn.organization_id,
    p_contact_id: contactId,
    p_channel: 'email',
    p_channel_account_id: null,
    p_external_conversation_id: threadId,
    p_external_participant_id: leadEmail,
    p_mailbox_id: null,
    p_provider: 'plusvibe',
  });
  if (error || !data) throw new Error(`Conversation lookup failed: ${error?.message ?? 'no id'}`);
  return data as string;
}

/** Merges the PlusVibe reply context into the conversation's metadata. */
async function updateConversationPlusVibe(
  supabase: SupabaseClient,
  conversationId: string,
  patch: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<{ status: string } | null> {
  const { data: conv } = await supabase
    .from('crm_conversations')
    .select('metadata, status')
    .eq('id', conversationId)
    .single();
  const metadata = (conv?.metadata as Record<string, unknown>) || {};
  const prev = (metadata.plusvibe as Record<string, unknown>) || {};
  const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  await supabase
    .from('crm_conversations')
    .update({ metadata: { ...metadata, plusvibe: { ...prev, ...clean } }, ...extra })
    .eq('id', conversationId);
  return conv ? { status: conv.status } : null;
}

/** Inserts a message unless its Message-ID is already stored. */
async function insertMessage(
  supabase: SupabaseClient,
  row: Record<string, unknown> & { external_message_id: string | null },
): Promise<{ id: string; duplicate: boolean }> {
  if (row.external_message_id) {
    const { data: dup } = await supabase
      .from('crm_messages')
      .select('id')
      .eq('external_message_id', row.external_message_id)
      .eq('organization_id', row.organization_id as string)
      .maybeSingle();
    if (dup) return { id: dup.id, duplicate: true };
  }
  const { data, error } = await supabase.from('crm_messages').insert(row).select('id').single();
  if (data) return { id: data.id, duplicate: false };
  if (error?.code === '23505' && row.external_message_id) {
    const { data: dup } = await supabase
      .from('crm_messages')
      .select('id')
      .eq('external_message_id', row.external_message_id)
      .maybeSingle();
    if (dup) return { id: dup.id, duplicate: true };
  }
  throw new Error(`Message insert failed: ${error?.message ?? 'unknown error'}`);
}

const messageIdOf = (p: Payload): string | null => {
  const raw = str(p.message_id).replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  return raw || null;
};

const plusvibeContext = (conn: PlusVibeConnectionRow, p: Payload, senderEmail: string) => ({
  connection_id: conn.id,
  workspace_id: str(p.workspace_id) || conn.external_workspace_id,
  thread_id: str(p.thread_id) || str(p.last_thread_id) || undefined,
  last_email_id: str(p.last_email_id) || undefined,
  email_account_id: str(p.email_account_id) || undefined,
  sender_email: senderEmail || undefined,
  campaign_id: str(p.campaign_id) || str(p.camp_id) || undefined,
  campaign_name: str(p.campaign_name) || undefined,
  lead_id: str(p.lead_id) || str(p._id) || undefined,
  label: str(p.label) || undefined,
});

// ---------------------------------------------------------------------------
// Replies (ALL_EMAIL_REPLIES, FIRST_EMAIL_REPLIES, ALL_POSITIVE_REPLIES, ALL_SUBSEQUENCE_REPLIES)
// ---------------------------------------------------------------------------

export async function handleReply(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
  occurredAt: string,
): Promise<HandlerOutcome> {
  if (str(p.direction).toUpperCase() === 'OUT') return { status: 'ignored', note: 'outbound in a reply event' };

  const orgId = conn.organization_id;
  const leadEmail = lowerEmail(p.email) || lowerEmail(p.from_email) || parseAddress(p.from).email;
  if (!leadEmail) return { status: 'ignored', note: 'no lead email' };
  const fromAddr = parseAddress(p.from);
  const replyFrom = lowerEmail(p.actual_replied_from) || lowerEmail(p.from_email) || leadEmail;
  const senderEmail = lowerEmail(p.to_email) || parseAddress(p.to).email;
  const subject = str(p.subject);
  const textBody = str(p.text_body) || str(p.snippet);
  const htmlBody = str(p.body);

  const contactId = await resolveContact(supabase, orgId, leadEmail, p);
  const conversationId = await getOrCreateConversation(supabase, conn, contactId, leadEmail, str(p.thread_id) || null);

  const isOOO = detectOutOfOffice(subject, textBody);
  const isAutoReply = !isOOO && detectAutoReply(subject, textBody);

  const msg = await insertMessage(supabase, {
    organization_id: orgId,
    conversation_id: conversationId,
    contact_id: contactId,
    direction: 'inbound',
    sender_type: 'contact',
    content: htmlBody || textBody,
    content_type: htmlBody ? 'html' : 'text',
    email_subject: subject || null,
    email_from: replyFrom,
    email_to: senderEmail ? [senderEmail] : [],
    email_cc: p.cc ? str(p.cc).split(',').map((s) => parseAddress(s).email).filter(Boolean) : [],
    external_message_id: messageIdOf(p),
    external_thread_id: str(p.thread_id) || null,
    status: 'delivered',
    delivered_at: occurredAt,
    created_at: occurredAt,
    metadata: {
      source: 'plusvibe_webhook',
      email_from_name: fromAddr.name || null,
      email_references: str(p.references) || null,
      plusvibe: {
        email_id: str(p.last_email_id) || null,
        campaign_id: str(p.campaign_id) || null,
        step: p.step ?? null,
        variation: p.variation ?? null,
        label: str(p.label) || null,
        sentiment: str(p.sentiment) || null,
        event: str(p.webhook_event),
      },
    },
  });

  // Reply context for Phase 4 (replying through PlusVibe) + status fix-ups.
  const conv = await updateConversationPlusVibe(supabase, conversationId, plusvibeContext(conn, p, senderEmail));
  if (conv?.status === 'archived' && !isAutoReply) {
    await supabase.from('crm_conversations').update({ status: 'open' }).eq('id', conversationId);
  }

  if (msg.duplicate) return { status: 'processed', note: 'message already stored' };

  // OOO snooze (mirrors the IMAP worker).
  let resumeAt: Date | undefined;
  if (isOOO) {
    const parsed = parseOOOReturnDate(textBody);
    resumeAt = calculateOOOResumeAt(parsed);
    await supabase.from('crm_conversations').update({
      status: 'snoozed',
      snooze_type: 'until_ooo_ends',
      snoozed_until: resumeAt.toISOString(),
      snooze_context: {
        parsed_return_date: parsed?.toISOString() ?? null,
        resume_at: resumeAt.toISOString(),
        used_fallback_date: !parsed,
      },
    }).eq('id', conversationId);
  }

  // Stop / pause the contact's ACA email enrollments.
  const enrollments = await openEnrollments(supabase, contactId);
  for (const e of enrollments) {
    await processReplyForEnrollment(
      supabase,
      { id: '', sequence_id: e.sequence_id, lead_id: e.lead_id, organization_id: orgId },
      replyFrom,
      isAutoReply,
      { isOutOfOffice: isOOO, resumeAt, conversationId },
    );
  }
  await processReplyForConversationEnrollments(supabase, {
    organizationId: orgId,
    conversationId,
    fromEmail: replyFrom,
    isAutoReply,
    isOutOfOffice: isOOO,
    resumeAt,
  }).catch((err: unknown) => console.warn('[plusvibe] continuation enrollments:', err));

  // PlusVibe's own label, when it already has one, seeds lead_intent.
  const labelIntent = labelToIntent(str(p.label));
  if (labelIntent) {
    await supabase.from('crm_conversations').update({ lead_intent: labelIntent }).eq('id', conversationId);
  }

  await runClassification(supabase, {
    orgId,
    contactId,
    conversationId,
    messageId: msg.id,
    fromEmail: replyFrom,
    subject,
    text: textBody,
    isOOO,
    enrollments,
    repliedAt: occurredAt,
  });

  return { status: 'processed' };
}

async function openEnrollments(supabase: SupabaseClient, contactId: string) {
  const { data, error } = await supabase.rpc('contact_open_email_enrollments', { p_contact_id: contactId });
  if (error) {
    console.warn('[plusvibe] enrollment lookup failed:', error.message);
    return [] as Array<{ enrollment_id: string; sequence_id: string; lead_id: string; status: string }>;
  }
  return (data ?? []) as Array<{ enrollment_id: string; sequence_id: string; lead_id: string; status: string }>;
}

// ---------------------------------------------------------------------------
// Classification pipeline (port of the IMAP worker's runClassificationPipeline)
// ---------------------------------------------------------------------------

const DEFAULT_REPLY_TRIGGER_INTENTS = ['interested', 'meeting_booked'];

function wordsMatch(text: string, keywords: string[]): boolean {
  const normalized = text.normalize('NFKC').toLocaleLowerCase();
  return keywords.some((word) => {
    const phrase = word.trim().normalize('NFKC').toLocaleLowerCase();
    return !!phrase &&
      new RegExp(`(^|[^\\p{L}\\p{N}_])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u')
        .test(normalized);
  });
}

/** Same rules as workers/imap-poller emailReplyTriggerMatches. */
// deno-lint-ignore no-explicit-any
export function replyTriggerMatches(trigger: any, ev: { intent: string; confidence: number; text: string; sequenceId: string | null }): boolean {
  if (!trigger?.enabled || trigger.type !== 'reply_intent') return false;
  if (trigger.channel && trigger.channel !== 'any' && trigger.channel !== 'email') return false;
  if (trigger.accountIds?.length) return false;
  const intents = trigger.intents?.length ? trigger.intents : DEFAULT_REPLY_TRIGGER_INTENTS;
  if (!intents.includes(ev.intent)) return false;
  if (ev.confidence < (trigger.minConfidence ?? 0.6)) return false;
  if (trigger.sequenceIds?.length && (!ev.sequenceId || !trigger.sequenceIds.includes(ev.sequenceId))) return false;
  if (trigger.mailboxIds?.length) return false; // PlusVibe senders are not ACA mailboxes
  if (trigger.stepNumbers?.length) return false; // no ACA step for a PlusVibe send
  if (trigger.sourceCampaignIds?.length) return false;
  if (trigger.keywords?.length && !wordsMatch(ev.text, trigger.keywords)) return false;
  return true;
}

async function emitReplyIntentEvent(
  supabase: SupabaseClient,
  ev: {
    orgId: string; contactId: string; messageId: string; conversationId: string;
    intent: string; confidence: number; text: string; sequenceId: string | null; leadId: string | null; repliedAt: string;
  },
): Promise<void> {
  if (['do_not_contact', 'unsubscribe'].includes(ev.intent)) return;
  const { data: campaigns } = await supabase
    .from('linkedin_campaigns')
    .select('id, entry_triggers')
    .eq('organization_id', ev.orgId)
    .eq('status', 'active')
    .contains('entry_triggers', [{ type: 'reply_intent' }]);
  for (const campaign of campaigns ?? []) {
    for (const trigger of Array.isArray(campaign.entry_triggers) ? campaign.entry_triggers : []) {
      if (!replyTriggerMatches(trigger, ev)) continue;
      const { error } = await supabase.from('campaign_trigger_events').insert({
        organization_id: ev.orgId,
        campaign_id: campaign.id,
        trigger_id: trigger.id,
        trigger_snapshot: trigger,
        source_event_id: `email-reply:${ev.messageId}`,
        event_type: 'reply_intent',
        contact_id: ev.contactId,
        account_id: null,
        channel: 'email',
        context: {
          native: true,
          source: 'plusvibe',
          intent: ev.intent,
          confidence: ev.confidence,
          messageId: ev.messageId,
          replyConversationId: ev.conversationId,
          sequenceId: ev.sequenceId,
          step: null,
          mailboxId: null,
          leadId: ev.leadId,
          repliedAt: ev.repliedAt,
          text: ev.text.slice(0, 10000),
        },
      });
      if (error && error.code !== '23505') console.error('[plusvibe] reply trigger insert failed:', error.message);
    }
  }
}

async function runClassification(
  supabase: SupabaseClient,
  i: {
    orgId: string; contactId: string; conversationId: string; messageId: string; fromEmail: string;
    subject: string; text: string; isOOO: boolean; repliedAt: string;
    enrollments: Array<{ enrollment_id: string; sequence_id: string; lead_id: string }>;
  },
): Promise<void> {
  try {
    const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
    const { data: keyRow } = await supabase
      .from('api_keys')
      .select('key_encrypted')
      .eq('organization_id', i.orgId)
      .eq('provider', 'openrouter')
      .maybeSingle();
    if (!keyRow?.key_encrypted || !encryptionKey) return;
    const openRouterKey = await decryptApiKey(keyRow.key_encrypted, encryptionKey);

    const { data: orgSettings } = await supabase
      .from('organization_settings')
      .select('default_llm_model')
      .eq('organization_id', i.orgId)
      .maybeSingle();
    const model = orgSettings?.default_llm_model || undefined;

    const c = await classifyReply({ from_email: i.fromEmail, subject: i.subject, body_text: i.text }, openRouterKey, model);

    const { data: msgRow } = await supabase.from('crm_messages').select('metadata').eq('id', i.messageId).single();
    await supabase.from('crm_messages').update({
      metadata: {
        ...((msgRow?.metadata as Record<string, unknown>) || {}),
        classification: {
          intent: c.intent,
          confidence: c.confidence,
          reasoning: c.reasoning,
          needs_human_review: c.needs_human_review,
          classified_at: new Date().toISOString(),
        },
      },
    }).eq('id', i.messageId);
    await supabase.from('crm_conversations').update({ lead_intent: c.intent }).eq('id', i.conversationId);

    const first = i.enrollments[0];
    await emitReplyIntentEvent(supabase, {
      orgId: i.orgId,
      contactId: i.contactId,
      messageId: i.messageId,
      conversationId: i.conversationId,
      intent: c.intent,
      confidence: c.confidence,
      text: i.text,
      sequenceId: first?.sequence_id ?? null,
      leadId: first?.lead_id ?? null,
      repliedAt: i.repliedAt,
    }).catch((err) => console.error('[plusvibe] reply trigger emit failed:', err));

    if (c.intent === 'unsubscribe' || c.intent === 'do_not_contact') {
      await unsubscribeContact(supabase, i.orgId, i.contactId, i.enrollments, c.intent);
    }

    for (const e of i.enrollments) {
      await evaluateFollowupRules(supabase, {
        sequenceId: e.sequence_id,
        leadId: e.lead_id,
        organizationId: i.orgId,
        intent: c.intent,
        confidence: c.confidence,
        triggerType: 'intent_match',
      }).catch((err) => console.warn('[plusvibe] follow-up rules:', err));
    }

    try {
      const m = await computeMomentum(supabase, i.conversationId, i.orgId);
      await supabase.from('crm_conversations')
        .update({ momentum_score: m.score, momentum_trend: m.trend })
        .eq('id', i.conversationId);
    } catch { /* non-fatal */ }

    if (!i.isOOO) {
      await processAutopilot(supabase, {
        conversationId: i.conversationId,
        contactId: i.contactId,
        organizationId: i.orgId,
        intent: c.intent,
        confidence: c.confidence,
        inboundMessageId: i.messageId,
        channel: 'email',
        sequenceId: first?.sequence_id,
        messageContent: i.text,
        model,
      }, openRouterKey).catch((err) => console.warn('[plusvibe] autopilot:', err));
    }
  } catch (err) {
    console.error('[plusvibe] classification pipeline error (non-fatal):', err);
  }
}

async function unsubscribeContact(
  supabase: SupabaseClient,
  orgId: string,
  contactId: string,
  enrollments: Array<{ enrollment_id: string; lead_id: string }>,
  intent: 'unsubscribe' | 'do_not_contact',
): Promise<void> {
  const contactStatus = intent === 'do_not_contact' ? 'do_not_contact' : 'unsubscribed';
  const leadIds = [...new Set(enrollments.map((e) => e.lead_id))];
  for (const leadId of leadIds) {
    // deno-lint-ignore no-explicit-any
    await applyUnsubscribe(supabase as any, { organizationId: orgId, leadId, contactStatus })
      .catch((err) => console.warn('[plusvibe] applyUnsubscribe:', err));
  }
  let q = supabase.from('crm_contacts').update({ status: contactStatus, updated_at: new Date().toISOString() })
    .eq('id', contactId).eq('organization_id', orgId);
  if (contactStatus === 'unsubscribed') q = q.neq('status', 'do_not_contact');
  await q;
}

// ---------------------------------------------------------------------------
// UNIBOX_EMAIL_SENT: a message sent from PlusVibe's Unibox (manual, AI, scheduled)
// ---------------------------------------------------------------------------

export async function handleUniboxSent(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
  occurredAt: string,
): Promise<HandlerOutcome> {
  const orgId = conn.organization_id;
  const leadEmail = lowerEmail(p.email) || parseAddress(p.to).email;
  if (!leadEmail) return { status: 'ignored', note: 'no lead email' };
  const senderEmail = lowerEmail(p.from_email) || parseAddress(p.from).email;

  const contactId = await resolveContact(supabase, orgId, leadEmail, p);
  const conversationId = await getOrCreateConversation(supabase, conn, contactId, leadEmail, str(p.thread_id) || null);
  const sentVia = str(p.sent_via).toUpperCase();
  const html = str(p.body);
  const text = str(p.text_body) || str(p.snippet);
  const rfcId = messageIdOf(p);

  // A reply sent from ACA through PlusVibe comes back as this event: attach its
  // Message-ID to the ACA message instead of storing it twice (see plusvibe-send.ts).
  if (rfcId) {
    const { data: known } = await supabase
      .from('crm_messages').select('id').eq('external_message_id', rfcId).eq('organization_id', orgId).maybeSingle();
    if (!known) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: pending } = await supabase
        .from('crm_messages')
        .select('id, metadata')
        .eq('conversation_id', conversationId)
        .eq('direction', 'outbound')
        .is('external_message_id', null)
        .eq('metadata->plusvibe->>awaiting_echo', 'true')
        .gte('created_at', since)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (pending) {
        const meta = (pending.metadata as Record<string, unknown>) || {};
        await supabase.from('crm_messages').update({
          external_message_id: rfcId,
          external_thread_id: str(p.thread_id) || null,
          metadata: { ...meta, plusvibe: { ...((meta.plusvibe as Record<string, unknown>) || {}), awaiting_echo: false, sent_via: sentVia || null } },
        }).eq('id', pending.id);
        await updateConversationPlusVibe(supabase, conversationId, plusvibeContext(conn, p, senderEmail));
        return { status: 'processed', note: 'matched reply sent from ACA' };
      }
    }
  }

  const msg = await insertMessage(supabase, {
    organization_id: orgId,
    conversation_id: conversationId,
    contact_id: contactId,
    direction: 'outbound',
    sender_type: sentVia.includes('AI') ? 'ai' : sentVia.includes('FOLLOW') ? 'automation' : 'user',
    content: html || text,
    content_type: html ? 'html' : 'text',
    email_subject: str(p.subject) || null,
    email_from: senderEmail,
    email_to: [leadEmail],
    external_message_id: messageIdOf(p),
    external_thread_id: str(p.thread_id) || null,
    status: 'sent',
    created_at: occurredAt,
    metadata: { source: 'plusvibe_webhook', plusvibe: { sent_via: sentVia || null, event: 'UNIBOX_EMAIL_SENT' } },
  });
  await updateConversationPlusVibe(supabase, conversationId, plusvibeContext(conn, p, senderEmail));
  return { status: 'processed', note: msg.duplicate ? 'message already stored' : undefined };
}

// ---------------------------------------------------------------------------
// EMAIL_SENT: a campaign step went out. Only appended to an existing PlusVibe
// thread, so sending a campaign doesn't open an inbox conversation per lead.
// ---------------------------------------------------------------------------

export async function handleCampaignSent(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
  occurredAt: string,
): Promise<HandlerOutcome> {
  const orgId = conn.organization_id;
  const leadEmail = lowerEmail(p.lead_email) || lowerEmail(p.email);
  if (!leadEmail) return { status: 'ignored', note: 'no lead email' };
  const contactId = await findContactId(supabase, orgId, leadEmail);
  if (!contactId) return { status: 'ignored', note: 'lead not in ACA' };

  const { data: conv } = await supabase
    .from('crm_conversations')
    .select('id')
    .eq('organization_id', orgId)
    .eq('contact_id', contactId)
    .eq('channel', 'email')
    .eq('provider', 'plusvibe')
    .is('mailbox_id', null)
    .maybeSingle();
  if (!conv) return { status: 'ignored', note: 'no PlusVibe thread yet' };

  const isText = String(p.is_text) === '1';
  const senderEmail = lowerEmail(p.email_account_name);
  await insertMessage(supabase, {
    organization_id: orgId,
    conversation_id: conv.id,
    contact_id: contactId,
    direction: 'outbound',
    sender_type: 'automation',
    content: str(p.body),
    content_type: isText ? 'text' : 'html',
    email_subject: str(p.subject) || null,
    email_from: senderEmail || null,
    email_to: [leadEmail],
    external_message_id: messageIdOf(p),
    status: 'sent',
    created_at: str(p.sent_on) || occurredAt,
    metadata: {
      source: 'plusvibe_webhook',
      plusvibe: { event: 'EMAIL_SENT', campaign_id: str(p.campaign_id) || null, step: p.current_step ?? null, variation: p.variation ?? null },
    },
  });
  return { status: 'processed' };
}

// ---------------------------------------------------------------------------
// LEAD_MARKED_AS_<LABEL>
// ---------------------------------------------------------------------------

export async function handleLabel(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
  webhookEvent: string,
): Promise<HandlerOutcome> {
  const orgId = conn.organization_id;
  const label = str(p.label) || webhookEvent.replace(/^LEAD_MARKED_AS_/, '');
  const leadEmail = lowerEmail(p.email);
  if (!leadEmail) return { status: 'ignored', note: 'no lead email' };
  const contactId = await findContactId(supabase, orgId, leadEmail);
  if (!contactId) return { status: 'ignored', note: 'lead not in ACA' };

  const intent = labelToIntent(label);

  // Tag the contact with the PlusVibe label (e.g. "plusvibe:interested").
  const tag = `plusvibe:${label.toLowerCase()}`;
  const { data: contact } = await supabase.from('crm_contacts').select('tags').eq('id', contactId).single();
  const tags: string[] = Array.isArray(contact?.tags) ? contact.tags : [];
  const keep = tags.filter((t) => !t.startsWith('plusvibe:'));
  await supabase.from('crm_contacts').update({ tags: [...keep, tag] }).eq('id', contactId);

  if (intent) {
    await supabase
      .from('crm_conversations')
      .update({ lead_intent: intent })
      .eq('organization_id', orgId)
      .eq('contact_id', contactId)
      .eq('channel', 'email')
      .eq('provider', 'plusvibe')
      .is('mailbox_id', null);
  }

  if (intent === 'unsubscribe' || intent === 'do_not_contact') {
    const enrollments = await openEnrollments(supabase, contactId);
    await unsubscribeContact(supabase, orgId, contactId, enrollments, intent);
  }
  return { status: 'processed', note: intent ? `intent ${intent}` : `tag ${tag}` };
}

// ---------------------------------------------------------------------------
// BOUNCED_EMAIL
// ---------------------------------------------------------------------------

export async function handleBounce(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
): Promise<HandlerOutcome> {
  const orgId = conn.organization_id;
  const bounceType = str(p.bounce_type).toUpperCase();
  if (bounceType === 'SENDER') {
    // Our mailbox/domain was rejected: the lead is fine. Surface it like an alert.
    await recordAlert(supabase, conn, {
      alert: 'SENDER_BOUNCE',
      data: { sender_email: str(p.sender_email), campaign: str(p.campaign_name), msg: str(p.msg).slice(0, 500) },
    });
    return { status: 'processed', note: 'sender-side bounce recorded as alert' };
  }

  const leadEmail = lowerEmail(p.lead_email);
  if (!leadEmail) return { status: 'ignored', note: 'no lead email' };
  const contactId = await findContactId(supabase, orgId, leadEmail);
  const now = new Date().toISOString();

  if (contactId) {
    await supabase.from('crm_contacts')
      .update({ status: 'bounced', updated_at: now })
      .eq('id', contactId)
      .eq('status', 'active');

    const enrollments = await openEnrollments(supabase, contactId);
    if (enrollments.length) {
      await supabase.from('email_sequence_enrollments')
        .update({ status: 'bounced', updated_at: now })
        .in('id', enrollments.map((e) => e.enrollment_id))
        .eq('status', 'active');
      const leadIds = [...new Set(enrollments.map((e) => e.lead_id))];
      await supabase.from('leads').update({ email_status: 'bounced' }).in('id', leadIds);
    }
  }

  if (p.is_camp_paused === true || str(p.is_camp_paused) === 'true') {
    await recordAlert(supabase, conn, {
      alert: 'CAMPAIGN_AUTO_PAUSED',
      data: { campaign: str(p.campaign_name), campaign_id: str(p.campaign_id), reason: 'bounce rate' },
    });
  }
  return { status: contactId ? 'processed' : 'ignored', note: contactId ? 'contact marked bounced' : 'lead not in ACA' };
}

// ---------------------------------------------------------------------------
// SYSTEM_ALERT
// ---------------------------------------------------------------------------

export async function recordAlert(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  a: { alert: string; data?: unknown; alert_type?: string },
): Promise<void> {
  await supabase.from('email_tool_connections').update({
    last_alert: { alert: a.alert, alert_type: a.alert_type ?? 'URGENT', data: a.data ?? null, at: new Date().toISOString() },
  }).eq('id', conn.id);
}

export async function handleSystemAlert(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  p: Payload,
): Promise<HandlerOutcome> {
  const alert = str(p.alert) || 'UNKNOWN';
  await recordAlert(supabase, conn, { alert, data: p.data ?? null, alert_type: str(p.alert_type) || undefined });
  // A deleted/disabled ACA webhook means replies stop syncing: flag the connection.
  if (alert === 'WEBHOOK_DISABLED' && str((p.data as Payload)?.webhook_url).includes('/plusvibe-webhook/')) {
    await supabase.from('email_tool_connections')
      .update({ error_message: 'PlusVibe disabled the reply-sync webhook. Reconnect to restore it.' })
      .eq('id', conn.id);
  }
  return { status: 'processed', note: alert };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export async function processPlusVibeEvent(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  webhookEvent: string,
  payload: Payload,
  occurredAt: string,
): Promise<HandlerOutcome> {
  switch (webhookEvent) {
    case 'ALL_EMAIL_REPLIES':
    case 'FIRST_EMAIL_REPLIES':
    case 'ALL_POSITIVE_REPLIES':
    case 'ALL_SUBSEQUENCE_REPLIES':
      return await handleReply(supabase, conn, payload, occurredAt);
    case 'UNIBOX_EMAIL_SENT':
      return await handleUniboxSent(supabase, conn, payload, occurredAt);
    case 'EMAIL_SENT':
      return await handleCampaignSent(supabase, conn, payload, occurredAt);
    case 'BOUNCED_EMAIL':
      return await handleBounce(supabase, conn, payload);
    case 'SYSTEM_ALERT':
      return await handleSystemAlert(supabase, conn, payload);
    default:
      if (webhookEvent.startsWith('LEAD_MARKED_AS_')) return await handleLabel(supabase, conn, payload, webhookEvent);
      return { status: 'ignored', note: `unhandled event ${webhookEvent}` };
  }
}
