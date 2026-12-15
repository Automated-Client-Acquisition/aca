/**
 * Twilio onboarding: US carrier registration (A2P 10DLC, toll-free verification) and
 * WhatsApp sender registration, run on the customer's own Twilio account.
 * Plan: tasks/twilio-compliance-onboarding-2026-11-11.md
 *
 * Actions (user, org member):
 *  - { action: "save", organization_id, registration_id?, api_key_id, kind, brand_type?, form, sender_ids }
 *  - { action: "check", registration_id }        our checks + website checks, nothing sent to Twilio
 *  - { action: "submit", registration_id, acknowledge_fees: true }
 *  - { action: "refresh", registration_id }      poll Twilio and move forward
 *  - { action: "cancel", registration_id }       drafts are deleted; submitted ones marked cancelled
 *  - { action: "wa_create_sender", key_id, phone, display_name, verification_method }
 *  - { action: "wa_verify_sender", key_id, sender_sid, code }
 *  - { action: "wa_sender_status", key_id, sender_sid }
 * Cron (service role):
 *  - { action: "tick" }  moves due registrations forward
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { normalizePhone } from '../_shared/phone.ts';
import { statusCallbackUrl } from '../_shared/messaging/sms.ts';
import { importSenders } from '../_shared/messaging/twilio-senders.ts';
import {
  addNumberToService,
  assignToBundle,
  createAddress,
  createAddressDocument,
  createBrandRegistration,
  createEndUser,
  createMessagingService,
  createTollfreeVerification,
  createTrustBundle,
  createUsCampaign,
  createWhatsAppSender,
  credentialsFromKeyRow,
  evaluateBundle,
  fetchBrandRegistration,
  fetchTollfreeVerification,
  fetchUsCampaign,
  fetchWhatsAppSender,
  POLICY_A2P_PROFILE,
  POLICY_CUSTOMER_PROFILE,
  submitBundle,
  TwilioError,
  verifyWhatsAppSender,
  type TwilioCredentials,
} from '../_shared/twilio-client.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// ── Form + checks ─────────────────────────────────────────────────────────────

interface RegistrationForm {
  business?: {
    legalName?: string; businessType?: string; industry?: string; ein?: string; website?: string;
    companyType?: string; stockExchange?: string; stockTicker?: string;
  };
  contact?: { firstName?: string; lastName?: string; email?: string; phone?: string; title?: string; jobPosition?: string };
  address?: { street?: string; city?: string; region?: string; postalCode?: string; country?: string };
  notificationEmail?: string;
  campaign?: {
    usecase?: string; description?: string; messageFlow?: string; samples?: string[];
    hasEmbeddedLinks?: boolean; hasEmbeddedPhone?: boolean; privacyPolicyUrl?: string; termsUrl?: string;
  };
  tollfree?: { useCaseCategories?: string[]; optInType?: string; optInImageUrls?: string[]; messageVolume?: string };
}

interface Registration {
  id: string;
  organization_id: string;
  api_key_id: string;
  kind: 'a2p_10dlc' | 'toll_free';
  brand_type: 'low_volume_standard' | 'standard' | null;
  status: string;
  step: string | null;
  form: RegistrationForm;
  sender_ids: string[];
  twilio: Record<string, any>;
}

const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at)\b/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const blank = (v: unknown) => typeof v !== 'string' || v.trim() === '';
const isUrl = (v: unknown) => {
  if (blank(v)) return false;
  try { return ['http:', 'https:'].includes(new URL(String(v)).protocol); } catch { return false; }
};

/** Problems that block submission. Mirrors src/lib/twilio-registration.ts. */
function formProblems(kind: Registration['kind'], form: RegistrationForm): string[] {
  const p: string[] = [];
  const b = form.business ?? {};
  const c = form.contact ?? {};
  const a = form.address ?? {};
  const camp = form.campaign ?? {};
  if (blank(b.legalName)) p.push('Legal business name is required');
  if (!/^\d{2}-?\d{7}$/.test(String(b.ein ?? '').trim())) p.push('EIN should look like 12-3456789');
  if (!isUrl(b.website)) p.push('Website must be a full URL (https://…)');
  if (kind === 'a2p_10dlc') {
    if (blank(b.businessType)) p.push('Business type is required');
    if (blank(b.industry)) p.push('Industry is required');
    if (blank(b.companyType)) p.push('Company type is required');
    if (b.companyType === 'public' && (blank(b.stockExchange) || blank(b.stockTicker))) p.push('Public companies need the stock exchange and ticker');
  }
  if (blank(c.firstName) || blank(c.lastName)) p.push('Contact first and last name are required');
  if (!EMAIL.test(String(c.email ?? ''))) p.push('Contact email is invalid');
  if (!normalizePhone(c.phone ?? '', { orgDefault: 'US' })?.phone_e164) p.push('Contact phone is invalid');
  if (kind === 'a2p_10dlc' && (blank(c.title) || blank(c.jobPosition))) p.push('Contact title and job position are required');
  if (blank(a.street) || blank(a.city) || blank(a.region) || blank(a.postalCode)) p.push('Full business address is required');
  if (!EMAIL.test(String(form.notificationEmail ?? ''))) p.push('Notification email is invalid');

  const samples = (camp.samples ?? []).map((s) => s.trim()).filter(Boolean);
  if (String(camp.description ?? '').trim().length < 40) p.push('Describe what you text people about (at least 40 characters)');
  if (String(camp.messageFlow ?? '').trim().length < 40) p.push('Explain how people agree to get texts (at least 40 characters)');
  if (String(camp.messageFlow ?? '').includes('[describe')) p.push('Replace the [describe …] part with how people actually opt in');
  if (kind === 'a2p_10dlc') {
    if (blank(camp.usecase)) p.push('Pick a use case');
    if (samples.length < 2 || samples.length > 5) p.push('Add 2 to 5 sample messages');
    if (!isUrl(camp.privacyPolicyUrl)) p.push('Privacy policy URL is required');
  } else if (samples.length < 1) {
    p.push('Add a sample message');
  }
  for (const [i, s] of samples.entries()) {
    if (s.length < 20) p.push(`Sample ${i + 1} is too short (20 characters minimum)`);
    if (SHORTENERS.test(s)) p.push(`Sample ${i + 1} uses a link shortener; carriers reject those. Use your own domain.`);
  }
  const name = String(b.legalName ?? '').trim().toLowerCase().split(/\s+/)[0];
  if (name && samples.length && !samples.some((s) => s.toLowerCase().includes(name))) {
    p.push('At least one sample must include your business name');
  }
  if (samples.length && !samples.some((s) => /\bstop\b/i.test(s))) p.push('At least one sample should say how to opt out (e.g. "Reply STOP to opt out")');
  if (kind === 'toll_free') {
    const t = form.tollfree ?? {};
    if (!t.useCaseCategories?.length) p.push('Pick at least one use case category');
    if (blank(t.optInType)) p.push('Pick how people opt in');
    if (!(t.optInImageUrls ?? []).some(isUrl)) p.push('Add a link to a screenshot of your opt-in (form, checkbox or message)');
    if (blank(t.messageVolume)) p.push('Pick a monthly message volume');
  }
  return p;
}

async function pageText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; registration-check)' } });
    if (!res.ok) return null;
    const html = await res.text();
    return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  } catch {
    return null;
  }
}

/** Website checks carriers reject on most often. Warnings only: we can't read every site. */
async function websiteWarnings(form: RegistrationForm): Promise<string[]> {
  const w: string[] = [];
  const site = form.business?.website;
  if (isUrl(site) && !(await pageText(site!))) w.push(`Your website (${site}) didn't load for us. Carriers check it, so make sure it's live.`);
  const privacy = form.campaign?.privacyPolicyUrl;
  if (isUrl(privacy)) {
    const text = await pageText(privacy!);
    if (!text) {
      w.push("Your privacy policy page didn't load for us.");
    } else {
      if (!/\b(sms|text messag|mobile)/i.test(text)) w.push("Your privacy policy doesn't mention SMS or text messages.");
      if (!/(not|never)\s+(be\s+)?(shared|sold|rent)|will not share|won't share|do not share|does not share/i.test(text)) {
        w.push('Carriers want the privacy policy to say mobile numbers and SMS consent are not shared with or sold to third parties.');
      }
    }
  }
  return w;
}

// ── Advancing a submitted registration ───────────────────────────────────────

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

async function loadCreds(supabase: SupabaseClient, apiKeyId: string): Promise<TwilioCredentials> {
  const { data: key } = await supabase.from('api_keys').select('key_encrypted, metadata').eq('id', apiKeyId).maybeSingle();
  if (!key) throw new Error('The Twilio connection for this registration was removed');
  return credentialsFromKeyRow(key);
}

async function save(supabase: SupabaseClient, reg: Registration, patch: Record<string, unknown>) {
  Object.assign(reg, patch);
  await supabase.from('messaging_registrations').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', reg.id);
}

async function setTwilio(supabase: SupabaseClient, reg: Registration, values: Record<string, unknown>) {
  reg.twilio = { ...reg.twilio, ...values };
  await supabase.from('messaging_registrations').update({ twilio: reg.twilio, updated_at: new Date().toISOString() }).eq('id', reg.id);
}

async function markSenders(supabase: SupabaseClient, reg: Registration, status: string, detail: string) {
  if (!reg.sender_ids.length) return;
  await supabase
    .from('messaging_senders')
    .update({ registration_status: status, registration_detail: detail, registration_id: reg.id, updated_at: new Date().toISOString() })
    .in('id', reg.sender_ids);
}

async function senderRows(supabase: SupabaseClient, reg: Registration) {
  const { data } = await supabase
    .from('messaging_senders')
    .select('id, address, address_type, provider_sender_id')
    .in('id', reg.sender_ids.length ? reg.sender_ids : ['00000000-0000-0000-0000-000000000000']);
  return data ?? [];
}

/** Customer profile (Trust Hub): business, authorized contact, address. Free. */
async function stepProfile(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  const f = reg.form;
  const b = f.business!, c = f.contact!, a = f.address!;
  const t = reg.twilio;
  if (!t.customer_profile_sid) {
    await setTwilio(supabase, reg, {
      customer_profile_sid: await createTrustBundle(creds, 'CustomerProfiles', {
        friendlyName: `${b.legalName} (ACA)`, email: f.notificationEmail!, policySid: POLICY_CUSTOMER_PROFILE,
      }),
    });
  }
  const profile = reg.twilio.customer_profile_sid;
  if (!t.business_end_user_sid) {
    const sid = await createEndUser(creds, 'customer_profile_business_information', `${b.legalName} business information`, {
      business_name: b.legalName,
      business_type: b.businessType,
      business_industry: b.industry,
      business_registration_identifier: 'EIN',
      business_registration_number: String(b.ein).replace(/\D/g, '').replace(/^(\d{2})/, '$1-'),
      business_regions_of_operation: 'USA_AND_CANADA',
      website_url: b.website,
      business_identity: 'direct_customer',
    });
    await assignToBundle(creds, 'CustomerProfiles', profile, sid);
    await setTwilio(supabase, reg, { business_end_user_sid: sid });
  }
  if (!t.representative_end_user_sid) {
    const sid = await createEndUser(creds, 'authorized_representative_1', `${c.firstName} ${c.lastName}`, {
      first_name: c.firstName, last_name: c.lastName, email: c.email,
      phone_number: normalizePhone(c.phone ?? '', { orgDefault: 'US' })?.phone_e164,
      business_title: c.title, job_position: c.jobPosition,
    });
    await assignToBundle(creds, 'CustomerProfiles', profile, sid);
    await setTwilio(supabase, reg, { representative_end_user_sid: sid });
  }
  if (!t.address_document_sid) {
    const addressSid = t.address_sid ?? await createAddress(creds, {
      customerName: b.legalName!, street: a.street!, city: a.city!, region: a.region!, postalCode: a.postalCode!, isoCountry: a.country || 'US',
    });
    if (!t.address_sid) await setTwilio(supabase, reg, { address_sid: addressSid });
    const docSid = await createAddressDocument(creds, `${b.legalName} address`, addressSid);
    await assignToBundle(creds, 'CustomerProfiles', profile, docSid);
    await setTwilio(supabase, reg, { address_document_sid: docSid });
  }
  const problems = await evaluateBundle(creds, 'CustomerProfiles', profile, POLICY_CUSTOMER_PROFILE);
  if (problems.length) {
    await save(supabase, reg, { status: 'action_needed', errors: problems, last_error: 'Twilio says the business profile is incomplete' });
    return false;
  }
  await submitBundle(creds, 'CustomerProfiles', profile);
  await save(supabase, reg, { step: 'a2p_profile' });
  return true;
}

/** US A2P messaging profile (Trust Hub TrustProduct). Free. */
async function stepA2pProfile(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  const b = reg.form.business!;
  if (!reg.twilio.a2p_profile_sid) {
    await setTwilio(supabase, reg, {
      a2p_profile_sid: await createTrustBundle(creds, 'TrustProducts', {
        friendlyName: `${b.legalName} A2P (ACA)`, email: reg.form.notificationEmail!, policySid: POLICY_A2P_PROFILE,
      }),
    });
  }
  const product = reg.twilio.a2p_profile_sid;
  if (!reg.twilio.a2p_end_user_sid) {
    const sid = await createEndUser(creds, 'us_a2p_messaging_profile_information', `${b.legalName} messaging profile`, {
      company_type: b.companyType,
      ...(b.companyType === 'public' ? { stock_exchange: b.stockExchange, stock_ticker: b.stockTicker, brand_contact_email: reg.form.contact?.email } : {}),
    });
    await assignToBundle(creds, 'TrustProducts', product, sid);
    await assignToBundle(creds, 'TrustProducts', product, reg.twilio.customer_profile_sid);
    await setTwilio(supabase, reg, { a2p_end_user_sid: sid });
  }
  const problems = await evaluateBundle(creds, 'TrustProducts', product, POLICY_A2P_PROFILE);
  if (problems.length) {
    await save(supabase, reg, { status: 'action_needed', errors: problems, last_error: 'Twilio says the messaging profile is incomplete' });
    return false;
  }
  await submitBundle(creds, 'TrustProducts', product);
  await save(supabase, reg, { step: 'brand' });
  return true;
}

/** Brand registration (billable once) and its carrier review. */
async function stepBrand(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  if (!reg.twilio.brand_sid) {
    const brand = await createBrandRegistration(creds, {
      customerProfileSid: reg.twilio.customer_profile_sid,
      a2pProfileSid: reg.twilio.a2p_profile_sid,
      lowVolume: reg.brand_type !== 'standard',
    });
    await setTwilio(supabase, reg, { brand_sid: brand.sid });
  }
  const brand = await fetchBrandRegistration(creds, reg.twilio.brand_sid);
  const status = String(brand.status || '').toUpperCase();
  await setTwilio(supabase, reg, { brand_status: status, brand_identity_status: brand.identity_status ?? null });
  if (status === 'APPROVED') {
    await save(supabase, reg, { step: 'messaging_service' });
    return true;
  }
  if (status === 'FAILED' || status === 'SUSPENDED') {
    const reasons = [brand.failure_reason, ...(brand.errors ?? []).map((e) => e.description)].filter(Boolean) as string[];
    await save(supabase, reg, { status: 'failed', errors: reasons, last_error: 'Brand registration was rejected' });
    await markSenders(supabase, reg, 'failed', `Brand rejected${reasons[0] ? `: ${reasons[0]}` : ''}`);
    return false;
  }
  await save(supabase, reg, { status: 'in_review', next_check_at: minutes(30) });
  await markSenders(supabase, reg, 'in_review', 'Brand in carrier review');
  return false;
}

async function stepMessagingService(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  if (!reg.twilio.messaging_service_sid) {
    await setTwilio(supabase, reg, {
      messaging_service_sid: await createMessagingService(creds, `${reg.form.business?.legalName ?? 'ACA'} US texting (ACA)`, statusCallbackUrl()),
    });
  }
  await save(supabase, reg, { step: 'campaign' });
  return true;
}

/** Campaign (billable: vetting fee, then monthly) and its carrier review. */
async function stepCampaign(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  const camp = reg.form.campaign!;
  const service = reg.twilio.messaging_service_sid;
  if (!reg.twilio.campaign_sid) {
    const created = await createUsCampaign(creds, service, {
      brandSid: reg.twilio.brand_sid,
      usecase: camp.usecase!,
      description: camp.description!.trim(),
      messageFlow: camp.messageFlow!.trim(),
      samples: (camp.samples ?? []).map((s) => s.trim()).filter(Boolean),
      hasEmbeddedLinks: !!camp.hasEmbeddedLinks,
      hasEmbeddedPhone: !!camp.hasEmbeddedPhone,
      privacyPolicyUrl: camp.privacyPolicyUrl,
      termsUrl: camp.termsUrl || undefined,
    });
    await setTwilio(supabase, reg, { campaign_sid: created.sid });
  }
  const campaign = await fetchUsCampaign(creds, service, reg.twilio.campaign_sid);
  const status = String(campaign.campaign_status || '').toUpperCase();
  await setTwilio(supabase, reg, { campaign_status: status });
  if (status === 'VERIFIED') {
    await save(supabase, reg, { step: 'numbers' });
    return true;
  }
  if (status === 'FAILED') {
    const reasons = (campaign.errors ?? []).map((e) => e.description).filter(Boolean) as string[];
    await save(supabase, reg, { status: 'failed', errors: reasons, last_error: 'The campaign was rejected' });
    await markSenders(supabase, reg, 'failed', `Campaign rejected${reasons[0] ? `: ${reasons[0]}` : ''}`);
    return false;
  }
  await save(supabase, reg, { status: 'in_review', next_check_at: minutes(60) });
  await markSenders(supabase, reg, 'in_review', 'Campaign in carrier review (usually up to 5 business days)');
  return false;
}

async function stepNumbers(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  const problems: string[] = [];
  for (const s of await senderRows(supabase, reg)) {
    try {
      await addNumberToService(creds, reg.twilio.messaging_service_sid, s.provider_sender_id);
    } catch (err) {
      problems.push(`${s.address}: ${(err as Error).message}`);
    }
  }
  if (problems.length) {
    await save(supabase, reg, { status: 'action_needed', errors: problems, last_error: "Some numbers couldn't be added to the registered Messaging Service" });
    return false;
  }
  await finish(creds, supabase, reg);
  return false;
}

/** Toll-free: one verification per number (free), then review. */
async function stepTollfree(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration): Promise<boolean> {
  const f = reg.form;
  const verifications: Record<string, string> = { ...(reg.twilio.tollfree_verifications ?? {}) };
  const senders = await senderRows(supabase, reg);
  for (const s of senders) {
    if (verifications[s.id]) continue;
    const samples = (f.campaign?.samples ?? []).map((x) => x.trim()).filter(Boolean);
    const v = await createTollfreeVerification(creds, {
      phoneNumberSid: s.provider_sender_id,
      businessName: f.business!.legalName!,
      website: f.business!.website!,
      notificationEmail: f.notificationEmail!,
      useCaseCategories: f.tollfree!.useCaseCategories!,
      useCaseSummary: `${f.campaign!.description!.trim()} ${f.campaign!.messageFlow!.trim()}`.slice(0, 1000),
      sample: samples[0],
      optInType: f.tollfree!.optInType!,
      optInImageUrls: (f.tollfree!.optInImageUrls ?? []).filter(isUrl),
      messageVolume: f.tollfree!.messageVolume!,
      street: f.address!.street!, city: f.address!.city!, region: f.address!.region!, postalCode: f.address!.postalCode!, country: f.address!.country || 'US',
      contactFirstName: f.contact!.firstName!, contactLastName: f.contact!.lastName!, contactEmail: f.contact!.email!,
      contactPhone: normalizePhone(f.contact?.phone ?? '', { orgDefault: 'US' })?.phone_e164 ?? f.contact!.phone!,
      registrationNumber: String(f.business!.ein ?? '').replace(/\D/g, '') || undefined,
      additionalInformation: samples.slice(1).join(' | ') || undefined,
    });
    verifications[s.id] = v.sid;
    await setTwilio(supabase, reg, { tollfree_verifications: verifications });
  }

  const states: Record<string, string> = {};
  const reasons: string[] = [];
  for (const s of senders) {
    const v = await fetchTollfreeVerification(creds, verifications[s.id]);
    states[s.id] = String(v.status || '').toUpperCase();
    if (states[s.id] === 'TWILIO_REJECTED') reasons.push(`${s.address}: ${v.rejection_reason ?? 'rejected'}`);
  }
  await setTwilio(supabase, reg, { tollfree_status: states });
  const all = Object.values(states);
  if (all.length && all.every((x) => x === 'TWILIO_APPROVED')) {
    await finish(creds, supabase, reg);
    return false;
  }
  if (reasons.length) {
    await save(supabase, reg, { status: 'failed', errors: reasons, last_error: 'Toll-free verification was rejected' });
    await markSenders(supabase, reg, 'failed', `Toll-free verification rejected: ${reasons[0]}`);
    return false;
  }
  await save(supabase, reg, { status: 'in_review', next_check_at: minutes(60) });
  await markSenders(supabase, reg, 'in_review', 'Toll-free verification in review (usually up to 3 business days)');
  return false;
}

async function finish(creds: TwilioCredentials, supabase: SupabaseClient, reg: Registration) {
  await save(supabase, reg, { status: 'approved', step: 'done', approved_at: new Date().toISOString(), errors: [], last_error: null, next_check_at: null });
  // Re-read the account so the senders pick up their Messaging Service and registered state
  try {
    await importSenders(supabase, reg.organization_id, reg.api_key_id, creds);
  } catch (err) {
    console.error('[twilio-onboarding] sender sync after approval failed:', (err as Error).message);
    await markSenders(supabase, reg, 'registered', reg.kind === 'toll_free' ? 'Toll-free verification approved' : 'Campaign approved');
  }
}

/** Runs every step it can right now. Stops at a review wait, a problem, or the end. */
async function advance(supabase: SupabaseClient, reg: Registration): Promise<void> {
  if (!['submitting', 'in_review'].includes(reg.status)) return;
  const creds = await loadCreds(supabase, reg.api_key_id);
  await save(supabase, reg, { last_checked_at: new Date().toISOString() });
  try {
    for (let i = 0; i < 8; i++) {
      const step = reg.step ?? (reg.kind === 'toll_free' ? 'tollfree' : 'profile');
      const next = step === 'profile' ? await stepProfile(creds, supabase, reg)
        : step === 'a2p_profile' ? await stepA2pProfile(creds, supabase, reg)
        : step === 'brand' ? await stepBrand(creds, supabase, reg)
        : step === 'messaging_service' ? await stepMessagingService(creds, supabase, reg)
        : step === 'campaign' ? await stepCampaign(creds, supabase, reg)
        : step === 'numbers' ? await stepNumbers(creds, supabase, reg)
        : step === 'tollfree' ? await stepTollfree(creds, supabase, reg)
        : false;
      if (!next) return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[twilio-onboarding] ${reg.id} at ${reg.step}:`, message);
    // Twilio refused the input: the user has to change something. Otherwise retry later.
    if (err instanceof TwilioError && err.status >= 400 && err.status < 500 && err.status !== 429) {
      await save(supabase, reg, { status: 'action_needed', last_error: `Twilio: ${message}${err.code ? ` (${err.code})` : ''}`, errors: [message] });
    } else {
      await save(supabase, reg, { last_error: message, next_check_at: minutes(30) });
    }
  }
}

async function loadRegistration(req: Request, supabase: SupabaseClient, id: string): Promise<Registration> {
  if (!id) throw new Error('registration_id is required');
  const { data } = await supabase.from('messaging_registrations').select('*').eq('id', id).maybeSingle();
  if (!data) throw new Error('Registration not found');
  await assertOrgAccess(req, supabase, data.organization_id);
  return data as Registration;
}

async function loadKey(req: Request, supabase: SupabaseClient, keyId: string) {
  const { data: row } = await supabase
    .from('api_keys')
    .select('id, organization_id, key_encrypted, metadata')
    .eq('id', keyId)
    .eq('provider', 'twilio')
    .maybeSingle();
  if (!row) throw new Error('Twilio connection not found');
  await assertOrgAccess(req, supabase, row.organization_id);
  return row;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === 'tick') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const { data: due } = await supabase
        .from('messaging_registrations')
        .select('*')
        .in('status', ['submitting', 'in_review'])
        .or(`next_check_at.is.null,next_check_at.lte.${new Date().toISOString()}`)
        .order('next_check_at', { ascending: true, nullsFirst: true })
        .limit(20);
      for (const reg of (due ?? []) as Registration[]) {
        try {
          await advance(supabase, reg);
        } catch (err) {
          console.error(`[twilio-onboarding] tick ${reg.id}:`, (err as Error).message);
          await supabase.from('messaging_registrations').update({ last_error: (err as Error).message, next_check_at: minutes(60) }).eq('id', reg.id);
        }
      }
      return json({ success: true, checked: due?.length ?? 0 });
    }

    if (body.action === 'save') {
      const organizationId = body.organization_id;
      await assertOrgAccess(req, supabase, organizationId);
      const kind = body.kind === 'toll_free' ? 'toll_free' : 'a2p_10dlc';
      const { data: key } = await supabase.from('api_keys').select('id').eq('id', body.api_key_id).eq('organization_id', organizationId).eq('provider', 'twilio').maybeSingle();
      if (!key) return json({ error: 'Twilio connection not found' }, 404);
      const senderIds: string[] = Array.isArray(body.sender_ids) ? body.sender_ids : [];
      const { data: senders } = await supabase
        .from('messaging_senders')
        .select('id, address_type, country')
        .eq('organization_id', organizationId)
        .eq('api_key_id', key.id)
        .in('id', senderIds.length ? senderIds : ['00000000-0000-0000-0000-000000000000']);
      const valid = (senders ?? []).filter((s) => kind === 'toll_free' ? s.address_type === 'toll_free' : s.address_type === 'long_code' && s.country === 'US');
      const values = {
        organization_id: organizationId,
        api_key_id: key.id,
        kind,
        brand_type: kind === 'a2p_10dlc' ? (body.brand_type === 'standard' ? 'standard' : 'low_volume_standard') : null,
        form: body.form ?? {},
        sender_ids: valid.map((s) => s.id),
        updated_at: new Date().toISOString(),
      };
      if (body.registration_id) {
        const reg = await loadRegistration(req, supabase, body.registration_id);
        if (!['draft', 'action_needed'].includes(reg.status)) return json({ error: 'This registration was already submitted' }, 409);
        // After submission only the answers can change; Twilio objects already created are reused
        const patch = reg.status === 'draft' ? values : { form: values.form, updated_at: values.updated_at };
        await supabase.from('messaging_registrations').update(patch).eq('id', reg.id);
        return json({ success: true, registration_id: reg.id, problems: formProblems(kind, values.form) });
      }
      const { data: created, error } = await supabase.from('messaging_registrations').insert(values).select('id').single();
      if (error) throw new Error(error.message);
      return json({ success: true, registration_id: created.id, problems: formProblems(kind, values.form) });
    }

    if (body.action === 'check') {
      const reg = await loadRegistration(req, supabase, body.registration_id);
      const problems = formProblems(reg.kind, reg.form);
      if (!reg.sender_ids.length) problems.push(reg.kind === 'toll_free' ? 'Pick at least one toll-free number' : 'Pick at least one US number');
      return json({ problems, warnings: await websiteWarnings(reg.form) });
    }

    if (body.action === 'submit') {
      const reg = await loadRegistration(req, supabase, body.registration_id);
      if (!['draft', 'action_needed'].includes(reg.status)) return json({ error: `Already ${reg.status.replace('_', ' ')}` }, 409);
      if (body.acknowledge_fees !== true) return json({ error: 'Confirm the Twilio fees first' }, 400);
      const problems = formProblems(reg.kind, reg.form);
      if (!reg.sender_ids.length) problems.push('Pick at least one number');
      if (problems.length) return json({ error: 'Fix these first', problems }, 400);
      await save(supabase, reg, {
        status: 'submitting',
        fees_acknowledged_at: new Date().toISOString(),
        submitted_at: (reg as any).submitted_at ?? new Date().toISOString(),
        errors: [],
        last_error: null,
        next_check_at: null,
      });
      await markSenders(supabase, reg, 'in_review', 'Registration submitted from ACA');
      await advance(supabase, reg);
      const { data: fresh } = await supabase.from('messaging_registrations').select('*').eq('id', reg.id).single();
      return json({ success: true, registration: fresh });
    }

    if (body.action === 'refresh') {
      const reg = await loadRegistration(req, supabase, body.registration_id);
      await advance(supabase, reg);
      const { data: fresh } = await supabase.from('messaging_registrations').select('*').eq('id', reg.id).single();
      return json({ success: true, registration: fresh });
    }

    if (body.action === 'cancel') {
      const reg = await loadRegistration(req, supabase, body.registration_id);
      if (reg.status === 'draft') {
        await supabase.from('messaging_registrations').delete().eq('id', reg.id);
      } else {
        await save(supabase, reg, { status: 'cancelled', next_check_at: null });
        // Senders fall back to whatever the next sync reads from Twilio
        await supabase.from('messaging_senders').update({ registration_id: null }).eq('registration_id', reg.id);
      }
      return json({ success: true });
    }

    // ── WhatsApp: more numbers on the account's WhatsApp Business Account ──
    if (body.action === 'wa_create_sender') {
      const key = await loadKey(req, supabase, body.key_id);
      const creds = await credentialsFromKeyRow(key);
      const phone = normalizePhone(String(body.phone ?? ''), { orgDefault: key.metadata?.default_country ?? 'US' });
      if (!phone?.phone_e164) return json({ error: 'Enter the number with its country code (+1…, +44…)' }, 400);
      const displayName = String(body.display_name ?? '').trim();
      if (displayName.length < 3) return json({ error: 'Display name is required (it must match your business name)' }, 400);
      // The account's WhatsApp Business Account comes from a sender already on it
      const { data: existing } = await supabase
        .from('messaging_senders')
        .select('metadata')
        .eq('api_key_id', key.id)
        .eq('channel', 'whatsapp_business');
      const wabaId = (existing ?? []).map((s) => (s.metadata as any)?.waba_id).find(Boolean);
      if (!wabaId) {
        return json({ error: 'Create your first WhatsApp sender in the Twilio Console, then sync. More numbers can be added here after that.' }, 400);
      }
      const sender = await createWhatsAppSender(creds, {
        phoneE164: phone.phone_e164, wabaId, displayName,
        verificationMethod: body.verification_method === 'voice' ? 'voice' : 'sms',
        webhookUrl: statusCallbackUrl(),
      });
      return json({ success: true, sender_sid: sender.sid, status: sender.status });
    }

    if (body.action === 'wa_verify_sender') {
      const key = await loadKey(req, supabase, body.key_id);
      const creds = await credentialsFromKeyRow(key);
      const code = String(body.code ?? '').replace(/\D/g, '');
      if (code.length < 4) return json({ error: 'Enter the code Meta sent to the number' }, 400);
      const sender = await verifyWhatsAppSender(creds, String(body.sender_sid), code);
      return json({ success: true, status: sender.status });
    }

    if (body.action === 'wa_sender_status') {
      const key = await loadKey(req, supabase, body.key_id);
      const creds = await credentialsFromKeyRow(key);
      const sender = await fetchWhatsAppSender(creds, String(body.sender_sid));
      if (sender.status === 'ONLINE') await importSenders(supabase, key.organization_id, key.id, creds);
      return json({ success: true, status: sender.status, offline_reasons: sender.offline_reasons ?? null });
    }

    return json({ error: `Unknown action: ${body.action}` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    const message = err instanceof Error ? err.message : String(err);
    console.error('[twilio-onboarding]', message);
    if (err instanceof TwilioError) return json({ error: message, code: err.code }, err.status === 401 ? 400 : 502);
    const status = /not found/i.test(message) ? 404 : 500;
    return json({ error: message }, status);
  }
});
