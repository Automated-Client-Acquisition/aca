/**
 * Imports an org's Twilio senders into messaging_senders: numbers, short codes,
 * alphanumeric IDs, WhatsApp senders, plus each US number's carrier registration.
 * Used by twilio-connect (connect / sync) and twilio-onboarding (after a registration
 * is approved).
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { statusCallbackUrl } from './sms.ts';
import {
  discoverSenders,
  discoverUsRegistrations,
  fetchWhatsAppSenderWebhook,
  setNumberSmsUrl,
  setWhatsAppSenderWebhook,
  type TwilioCredentials,
} from '../twilio-client.ts';

export async function importSenders(
  supabase: SupabaseClient,
  organizationId: string,
  keyId: string,
  creds: TwilioCredentials,
) {
  const { senders, warnings } = await discoverSenders(creds);

  // Replies only reach ACA when the number's incoming-SMS webhook points here.
  // Set it when empty (or already ours); a number wired to another app is left
  // alone and flagged, since overwriting would break that app.
  const webhookUrl = statusCallbackUrl();
  for (const s of senders) {
    if (s.channel !== 'sms' || (s.address_type !== 'long_code' && s.address_type !== 'toll_free')) continue;
    const current = (s.metadata.sms_url as string | null) || '';
    if (current === webhookUrl) continue;
    if (!current || current.includes('demo.twilio.com')) {
      try {
        await setNumberSmsUrl(creds, s.provider_sender_id, webhookUrl);
        s.metadata.sms_url = webhookUrl;
      } catch (err) {
        warnings.push(`${s.address}: ${(err as Error).message}`);
      }
    } else {
      let host = current;
      try { host = new URL(current).host; } catch { /* not a URL: show as is */ }
      s.status_detail = `Replies go to another app (${host}), not ACA`;
    }
  }

  // Same for WhatsApp senders: their webhook lives on the sender (Senders API)
  for (const s of senders) {
    if (s.channel !== 'whatsapp_business') continue;
    try {
      const { callback_url: current } = await fetchWhatsAppSenderWebhook(creds, s.provider_sender_id);
      if (current === webhookUrl) continue;
      if (!current) {
        await setWhatsAppSenderWebhook(creds, s.provider_sender_id, webhookUrl);
      } else {
        let host = current;
        try { host = new URL(current).host; } catch { /* not a URL: show as is */ }
        s.status_detail = `Replies go to another app (${host}), not ACA`;
      }
    } catch (err) {
      warnings.push(`${s.address} (WhatsApp): ${(err as Error).message}`);
    }
  }

  // US carrier registration: 10DLC for US local numbers, verification for toll-free.
  // Unregistered numbers stay usable for other countries; US recipients skip them.
  const us = senders.some((s) => s.channel === 'sms' && s.country === 'US' && (s.address_type === 'long_code' || s.address_type === 'toll_free'))
    ? await discoverUsRegistrations(creds)
    : null;
  if (us) warnings.push(...us.warnings);
  for (const s of senders) {
    if (s.channel !== 'sms') continue;
    const usLocal = s.address_type === 'long_code' && s.country === 'US';
    const usTollFree = s.address_type === 'toll_free' && (s.country === 'US' || s.country === 'CA');
    if (!usLocal && !usTollFree) {
      s.registration_status = 'not_required';
      s.registration_detail = null;
      continue;
    }
    if (!us || (usLocal ? !us.tenDlcComplete : !us.tollFreeComplete)) {
      s.registration_status = undefined; // couldn't check: keep what we had
      continue;
    }
    const found = (usLocal ? us.tenDlc : us.tollFree).get(s.provider_sender_id);
    s.registration_status = found?.state ?? 'needs_registration';
    s.registration_detail = found?.detail
      ?? (usLocal
        ? 'Needs A2P 10DLC registration before it can text US numbers'
        : 'Needs toll-free verification before it can text US and Canadian numbers');
    // A registered 10DLC number must send through the Messaging Service holding its campaign
    if (usLocal && found?.messagingServiceSid) s.messaging_service_sid = found.messagingServiceSid;
  }

  const { data: existing } = await supabase
    .from('messaging_senders')
    .select('id, channel, address, status, registration_status, registration_detail, registration_id')
    .eq('organization_id', organizationId)
    .eq('api_key_id', keyId);
  const existingByKey = new Map((existing ?? []).map((s) => [`${s.channel}|${s.address}`, s]));

  // Numbers on a registration ACA submitted that is still in review stay "in review":
  // a 10DLC number only joins the Messaging Service once the campaign is approved.
  const { data: pendingRegs } = await supabase
    .from('messaging_registrations')
    .select('id')
    .eq('api_key_id', keyId)
    .in('status', ['submitting', 'in_review', 'action_needed']);
  const pendingRegIds = new Set((pendingRegs ?? []).map((r) => r.id));

  const rows = senders.map((s) => {
    const prior = existingByKey.get(`${s.channel}|${s.address}`);
    if (s.registration_status === 'needs_registration' && prior?.registration_id && pendingRegIds.has(prior.registration_id)) {
      s.registration_status = undefined; // keep the in-review state the registration set
    }
    return {
      organization_id: organizationId,
      api_key_id: keyId,
      provider: 'twilio',
      ...s,
      // A sender the user switched off stays off across syncs
      status: prior?.status === 'disabled' ? 'disabled' : s.status,
      registration_status: s.registration_status === undefined ? (prior?.registration_status ?? null) : s.registration_status,
      registration_detail: s.registration_status === undefined ? (prior?.registration_detail ?? null) : (s.registration_detail ?? null),
    };
  });

  if (rows.length > 0) {
    const { error } = await supabase
      .from('messaging_senders')
      .upsert(rows, { onConflict: 'organization_id,provider,channel,address' });
    if (error) throw new Error(`Saving senders failed: ${error.message}`);
  }

  // Gone from Twilio: keep the row (campaigns may reference it) but stop using it
  const found = new Set(senders.map((s) => `${s.channel}|${s.address}`));
  const gone = (existing ?? []).filter((s) => !found.has(`${s.channel}|${s.address}`)).map((s) => s.id);
  if (gone.length > 0) {
    await supabase
      .from('messaging_senders')
      .update({ status: 'error', status_detail: 'No longer in the Twilio account' })
      .in('id', gone);
  }

  await supabase
    .from('api_keys')
    .update({ is_valid: true, last_validated: new Date().toISOString() })
    .eq('id', keyId);

  return {
    imported: rows.length,
    sms: rows.filter((r) => r.channel === 'sms').length,
    whatsapp: rows.filter((r) => r.channel === 'whatsapp_business').length,
    removed: gone.length,
    warnings,
  };
}
