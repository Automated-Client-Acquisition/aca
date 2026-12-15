/**
 * Positive reply follow-up, worker side (the live inbound-email path).
 *
 *  - capturePhoneFromReply: pulls the phone number out of the reply's signature,
 *    records every candidate, and fills the contact's phone when it has none.
 *  - emitReplyIntentEvent: queues a `reply_intent` campaign entry event for every
 *    active automation whose "Positive reply" trigger matches. The edge
 *    campaign-trigger-worker admits it (guards live in admit_campaign_trigger_event).
 *
 * Trigger matching mirrors supabase/functions/_shared/campaign-entry-rules.ts
 * (replyTriggerMatches). KEEP IN SYNC.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { extractSignaturePhone, type PhoneCandidate } from './signature-phone.js';

// ---------------------------------------------------------------------------
// Country hints
// ---------------------------------------------------------------------------

const COUNTRY_ALIASES: Record<string, string> = {
  uk: 'GB', 'united kingdom': 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB',
  'northern ireland': 'GB', usa: 'US', 'u.s.': 'US', 'u.s.a.': 'US', america: 'US', 'united states': 'US',
  'united states of america': 'US', uae: 'AE', 'south korea': 'KR', korea: 'KR', russia: 'RU',
  'czech republic': 'CZ', holland: 'NL', 'the netherlands': 'NL', vietnam: 'VN', 'hong kong': 'HK', turkey: 'TR',
};
const LEGACY_REGION_CODES = new Set(['AN', 'BU', 'CS', 'DD', 'EU', 'EZ', 'FX', 'NT', 'QO', 'SU', 'TP', 'UK', 'UN', 'YD', 'YU', 'ZR', 'ZZ']);
let nameToIso: Map<string, string> | null = null;

/** Same rules as _shared/phone.ts toCountryCode. */
export function toCountryCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const value = input.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!value) return null;
  if (COUNTRY_ALIASES[value]) return COUNTRY_ALIASES[value];
  if (/^[a-z]{2}$/.test(value)) return value === 'uk' ? 'GB' : value.toUpperCase();
  if (!nameToIso) {
    nameToIso = new Map();
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (LEGACY_REGION_CODES.has(code)) continue;
      let name: string | undefined;
      try { name = names.of(code); } catch { continue; }
      if (!name || name === code) continue;
      nameToIso.set(name.toLowerCase(), code);
    }
  }
  return nameToIso.get(value) ?? null;
}

// Country-code TLDs that are mostly used by businesses in that country.
// Excludes vanity TLDs (.io, .co, .ai, .me, .tv, .ly…).
const CCTLD_COUNTRY: Record<string, string> = {
  uk: 'GB', fr: 'FR', de: 'DE', es: 'ES', it: 'IT', nl: 'NL', be: 'BE', ch: 'CH', at: 'AT', ie: 'IE', pt: 'PT',
  se: 'SE', no: 'NO', dk: 'DK', fi: 'FI', pl: 'PL', cz: 'CZ', au: 'AU', nz: 'NZ', ca: 'CA', za: 'ZA', in: 'IN',
  ae: 'AE', sg: 'SG', hk: 'HK', jp: 'JP', br: 'BR', mx: 'MX', ar: 'AR', il: 'IL', lu: 'LU', gr: 'GR', ro: 'RO',
};

export function countryFromEmail(email: string | null | undefined): string | null {
  const domain = (email || '').split('@')[1]?.toLowerCase();
  if (!domain) return null;
  const tld = domain.split('.').pop() || '';
  return CCTLD_COUNTRY[tld] ?? null;
}

// ---------------------------------------------------------------------------
// Phone capture
// ---------------------------------------------------------------------------

/** A number extracted for this many other contacts is ours (quoted signature), not theirs. */
const SHARED_NUMBER_THRESHOLD = 2;

export interface CapturePhoneInput {
  organizationId: string;
  contactId: string;
  messageId: string;
  fromEmail: string;
  html: string | null | undefined;
  text: string | null | undefined;
}

export async function capturePhoneFromReply(
  supabase: SupabaseClient,
  input: CapturePhoneInput,
): Promise<{ applied: PhoneCandidate | null; candidates: number }> {
  const content = input.html || input.text;
  if (!content) return { applied: null, candidates: 0 };

  const { data: contact } = await supabase
    .from('crm_contacts')
    .select('id, primary_phone, phone, country, company_id')
    .eq('id', input.contactId)
    .eq('organization_id', input.organizationId)
    .maybeSingle();
  if (!contact) return { applied: null, candidates: 0 };

  let companyCountry: string | null = null;
  if (contact.company_id) {
    const { data: company } = await supabase.from('crm_companies').select('country').eq('id', contact.company_id).maybeSingle();
    companyCountry = company?.country ?? null;
  }
  const { data: twilioKey } = await supabase
    .from('api_keys')
    .select('metadata')
    .eq('organization_id', input.organizationId)
    .eq('provider', 'twilio')
    .maybeSingle();
  const orgDefault = (twilioKey?.metadata as any)?.default_country ?? null;

  // Our own numbers never belong to a contact
  const { data: senders } = await supabase
    .from('messaging_senders')
    .select('address')
    .eq('organization_id', input.organizationId);
  const exclude = new Set<string>();
  for (const s of senders || []) {
    const addr = String(s.address || '').replace(/^whatsapp:/i, '').trim();
    if (addr.startsWith('+')) exclude.add(addr.replace(/[^\d+]/g, ''));
  }

  const result = extractSignaturePhone(content, input.html ? 'html' : 'text', {
    countries: [
      toCountryCode(contact.country),
      toCountryCode(companyCountry),
      countryFromEmail(input.fromEmail),
      toCountryCode(orgDefault),
    ],
    exclude,
  });
  if (!result.candidates.length) return { applied: null, candidates: 0 };

  // Drop numbers already extracted for several other contacts (our signature in a quote we failed to cut)
  const { data: seen } = await supabase
    .from('crm_contact_phone_candidates')
    .select('phone_e164, contact_id')
    .eq('organization_id', input.organizationId)
    .in('phone_e164', result.candidates.map((c) => c.e164))
    .neq('contact_id', input.contactId)
    .limit(200);
  const otherContacts = new Map<string, Set<string>>();
  for (const row of seen || []) {
    if (!otherContacts.has(row.phone_e164)) otherContacts.set(row.phone_e164, new Set());
    otherContacts.get(row.phone_e164)!.add(row.contact_id);
  }
  const candidates = result.candidates.filter((c) => (otherContacts.get(c.e164)?.size ?? 0) < SHARED_NUMBER_THRESHOLD);
  const best = candidates.find((c) => c.score >= 0.5) ?? null;

  await supabase.from('crm_contact_phone_candidates').upsert(
    candidates.map((c) => ({
      organization_id: input.organizationId,
      contact_id: input.contactId,
      phone_e164: c.e164,
      raw: c.raw.slice(0, 100),
      phone_country: c.country,
      line_type: c.lineType,
      label: c.label,
      score: c.score,
      source: 'email_signature',
      source_message_id: input.messageId,
    })),
    { onConflict: 'contact_id,phone_e164', ignoreDuplicates: true },
  );

  // Never overwrite a phone the contact already has; the candidate stays on record.
  if (!best || contact.primary_phone || contact.phone) return { applied: null, candidates: candidates.length };

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('crm_contacts')
    .update({ primary_phone: best.e164, updated_at: now })
    .eq('id', input.contactId)
    .is('primary_phone', null);
  if (error) {
    console.error('[SignaturePhone] Contact update failed:', error.message);
    return { applied: null, candidates: candidates.length };
  }
  await supabase.from('crm_contact_phones').upsert({
    contact_id: input.contactId,
    organization_id: input.organizationId,
    source_phone: best.e164,
    phone_e164: best.e164,
    phone_country: best.country,
    line_type: best.lineType,
    country_source: 'number',
    status: 'valid',
    normalized_at: now,
    phone_source: 'email_signature',
    source_message_id: input.messageId,
  }, { onConflict: 'contact_id' });
  await supabase
    .from('crm_contact_phone_candidates')
    .update({ applied: true })
    .eq('contact_id', input.contactId)
    .eq('phone_e164', best.e164);
  console.log(`[SignaturePhone] Saved ${best.label} ${best.lineType} number for contact ${input.contactId}`);
  return { applied: best, candidates: candidates.length };
}

// ---------------------------------------------------------------------------
// Positive reply trigger
// ---------------------------------------------------------------------------

const DEFAULT_REPLY_TRIGGER_INTENTS = ['interested', 'meeting_booked'];

interface ReplyTrigger {
  id: string;
  type: string;
  enabled: boolean;
  channel: string;
  accountIds?: string[];
  keywords?: string[];
  intents?: string[];
  minConfidence?: number;
  sequenceIds?: string[];
  mailboxIds?: string[];
  stepNumbers?: number[];
  sourceCampaignIds?: string[];
}

export interface ReplyIntentEvent {
  organizationId: string;
  contactId: string;
  messageId: string;
  conversationId: string;
  intent: string;
  confidence: number;
  text: string;
  sequenceId?: string | null;
  /** 1-based email number in the sequence */
  step?: number | null;
  mailboxId?: string | null;
  leadId?: string | null;
  repliedAt: string;
}

function wordsMatch(text: string, keywords: string[]): boolean {
  const normalized = text.normalize('NFKC').toLocaleLowerCase();
  return keywords.some((word) => {
    const phrase = word.trim().normalize('NFKC').toLocaleLowerCase();
    return !!phrase && new RegExp(`(^|[^\\p{L}\\p{N}_])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(normalized);
  });
}

export function emailReplyTriggerMatches(trigger: ReplyTrigger, event: ReplyIntentEvent): boolean {
  if (!trigger.enabled || trigger.type !== 'reply_intent') return false;
  if (trigger.channel && trigger.channel !== 'any' && trigger.channel !== 'email') return false;
  // Email replies have no Unipile receiving account
  if (trigger.accountIds?.length) return false;
  const intents = trigger.intents?.length ? trigger.intents : DEFAULT_REPLY_TRIGGER_INTENTS;
  if (!intents.includes(event.intent)) return false;
  if (event.confidence < (trigger.minConfidence ?? 0.6)) return false;
  if (trigger.sequenceIds?.length && (!event.sequenceId || !trigger.sequenceIds.includes(event.sequenceId))) return false;
  if (trigger.mailboxIds?.length && (!event.mailboxId || !trigger.mailboxIds.includes(event.mailboxId))) return false;
  if (trigger.stepNumbers?.length && (!event.step || !trigger.stepNumbers.includes(event.step))) return false;
  if (trigger.sourceCampaignIds?.length) return false;
  if (trigger.keywords?.length && !wordsMatch(event.text, trigger.keywords)) return false;
  return true;
}

export async function emitReplyIntentEvent(supabase: SupabaseClient, event: ReplyIntentEvent): Promise<number> {
  if (['do_not_contact', 'unsubscribe'].includes(event.intent)) return 0;
  const { data: campaigns, error } = await supabase
    .from('linkedin_campaigns')
    .select('id, entry_triggers')
    .eq('organization_id', event.organizationId)
    .eq('status', 'active')
    .contains('entry_triggers', [{ type: 'reply_intent' }]);
  if (error || !campaigns?.length) return 0;

  let queued = 0;
  for (const campaign of campaigns) {
    for (const trigger of (Array.isArray(campaign.entry_triggers) ? campaign.entry_triggers : []) as ReplyTrigger[]) {
      if (!emailReplyTriggerMatches(trigger, event)) continue;
      const { error: insertError } = await supabase.from('campaign_trigger_events').insert({
        organization_id: event.organizationId,
        campaign_id: campaign.id,
        trigger_id: trigger.id,
        trigger_snapshot: trigger,
        source_event_id: `email-reply:${event.messageId}`,
        event_type: 'reply_intent',
        contact_id: event.contactId,
        account_id: null,
        channel: 'email',
        context: {
          native: true,
          source: 'imap_poller',
          intent: event.intent,
          confidence: event.confidence,
          messageId: event.messageId,
          replyConversationId: event.conversationId,
          sequenceId: event.sequenceId ?? null,
          step: event.step ?? null,
          mailboxId: event.mailboxId ?? null,
          leadId: event.leadId ?? null,
          repliedAt: event.repliedAt,
          text: event.text.slice(0, 10000),
        },
      });
      if (insertError?.code === '23505') continue;
      if (insertError) {
        console.error('[ReplyTrigger] Queue insert failed:', insertError.message);
        continue;
      }
      queued++;
    }
  }
  if (queued) console.log(`[ReplyTrigger] Queued ${queued} positive-reply automation entr${queued === 1 ? 'y' : 'ies'} for contact ${event.contactId}`);
  return queued;
}
