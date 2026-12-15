/**
 * detect-compromised-senders — flags inbound phishing, and turns hacked business
 * mailboxes into cyber leads.
 *
 * Small businesses get their mailbox taken over and the attacker mails everyone in
 * it a "proposal / shared document" lure. Our cold-email senders are in those
 * mailboxes, so the phish reaches the ACA inbox from a real business domain. Each
 * one is (1) a click risk for whoever reads the inbox, and (2) a business that was
 * breached days ago — a warm lead for a security offer.
 *
 * Scoring lives in ./scoring.ts (pure). This file fetches, adds the history-based
 * signals, and writes:
 *   crm_messages.metadata.phishing           {score, kind, reasons, lure_hosts, …}
 *   crm_conversations.metadata.phishing_warning  (drives the inbox banner/badge)
 *   crm_contacts.tags += 'hacked-mailbox' | 'phishing'
 *   crm_contacts.custom_fields  hacked_mailbox_at, phish_subject, lure_host, phish_kind
 * all through apply_phishing_verdict(), one row at a time (a bulk crm_contacts
 * UPDATE fires one webhook per row — keep it per-contact and only when flagged).
 *
 * For hacked_mailbox in orgs with organization_settings.cyber_leads_enabled, the
 * contact is queued in cyber_lead_scan_queue and scanned with CyberScore Labs
 * (POST /api/scan {domain}); results land in custom_fields.cyberscore_*. The scan
 * fails soft: errors back off and retry, they never block flagging.
 *
 * Those same contacts get outreach evidence (./evidence.ts): custom_fields
 * phish_date ("12 Nov") and phish_card_url (CyberScore Labs image of the phish,
 * signed in Postgres with the Vault secret phish_card_secret, the same value as
 * PHISH_CARD_SECRET on Vercel cyberlead; skipped while it is unset). Once
 * phish_date, phish_card_url, phish_subject, lure_host and cyberscore_domain are
 * all set, the contact joins organization_settings.cyber_leads_list_id, which
 * feeds the outreach sequence. Progress: cyber_lead_scan_queue.evidence_status.
 *
 * Modes (service-role only):
 *   cron      {}                                         pg_cron every 10 min; watermark in phishing_scan_state
 *   backfill  {since, until?, cursor?, organization_id?}  one-off sweep, returns next_cursor until done
 *   evidence  {force?}                                   evidence + list for every queued contact
 *                                                        (force: recompute even listed / finished ones)
 * Every mode takes dry_run: true (score and report, write nothing); cron and
 * backfill take rescore: true (re-score messages that already carry metadata.phishing).
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import {
  detectAutoReply,
  detectBounce,
  detectOutOfOffice,
  detectWarmup,
} from '../_shared/reply-processing.ts';
import {
  analyzeContent,
  AUTOMATED_SENDER_RE,
  baseSubject,
  emailDomain,
  FLAG_THRESHOLD,
  maxPossibleScore,
  registrableDomain,
  SCORER_VERSION,
  threadIdsPointAtOwnDomain,
  verdictFor,
  type Verdict,
} from './scoring.ts';
import {
  buildEvidence,
  cleanContactName,
  hmacSigner,
  type Persona,
  phishCardToken,
  phishCardUrl,
  phishDateLabel,
  type PhishCardSigner,
} from './evidence.ts';

const STATE_ID = 'detect-compromised-senders';
/** Inbound created_at is the email's Date header, so late-polled mail can land behind the watermark. */
const OVERLAP_MS = 2 * 60 * 60 * 1000;
const FIRST_RUN_LOOKBACK_MS = 60 * 60 * 1000;
const PAGE_SIZE = 40;
const TIME_BUDGET_MS = 100_000;
/** Scoring CPU per request. The platform allows ~2s; JSON parsing and the client need the rest. */
const CPU_BUDGET_MS = 700;
/**
 * Body bytes per request. Parsing the RPC pages is CPU the scoring timer cannot
 * see; the first real backfill (5 windows at once) died with WORKER_RESOURCE_LIMIT.
 */
const BYTE_BUDGET = 4_000_000;

const CYBERSCORE_URL = 'https://www.cyberscorelab.com/api/scan';
const CYBERSCORE_TIMEOUT_MS = 25_000;
const CYBERSCORE_PER_RUN = 5;
const CYBERSCORE_MAX_ATTEMPTS = 6;

/** Third-party warmup pools stamp a fixed fake Outlook Message-ID: <BN6PR18MB1299…@BBB1794417593.00000000.prod.example.com>. */
const WARMUP_POOL_MESSAGE_ID = /@BBB\d+\.0+\.prod\./i;

interface MessageRow {
  id: string;
  organization_id: string;
  conversation_id: string | null;
  contact_id: string | null;
  created_at: string;
  email_from: string | null;
  email_subject: string | null;
  content: string | null;
  metadata: Record<string, unknown> | null;
  external_message_id: string | null;
}

interface OrgContext {
  ownDomains: Set<string>;
  ownEmails: Set<string>;
  cyberLeadsEnabled: boolean;
}

interface Cursor {
  created_at: string;
  id: string;
}

interface RunStats {
  scanned: number;
  already_flagged: number;
  skipped: Record<string, number>;
  scored: number;
  flagged: number;
  by_kind: Record<string, number>;
  cyber_queued: number;
  cyber_scanned: number;
  cyber_failed: number;
  errors: number;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

// ---------------------------------------------------------------------------
// Org context
// ---------------------------------------------------------------------------

async function loadOrgContext(supabase: SupabaseClient, orgId: string): Promise<OrgContext> {
  const ownEmails = new Set<string>();
  const ownDomains = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('email_mailboxes')
      .select('email_address')
      .eq('organization_id', orgId)
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(`email_mailboxes: ${error.message}`);
    for (const row of data ?? []) {
      const email = str(row.email_address).trim().toLowerCase();
      if (!email) continue;
      ownEmails.add(email);
      const domain = emailDomain(email);
      if (domain) ownDomains.add(registrableDomain(domain));
    }
    if (!data || data.length < 1000) break;
  }

  const [{ data: org }, { data: settings }] = await Promise.all([
    supabase.from('organizations').select('primary_domain').eq('id', orgId).maybeSingle(),
    supabase.from('organization_settings').select('cyber_leads_enabled').eq('organization_id', orgId).maybeSingle(),
  ]);
  const primary = str(org?.primary_domain).trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (primary) ownDomains.add(registrableDomain(primary));

  return { ownDomains, ownEmails, cyberLeadsEnabled: settings?.cyber_leads_enabled === true };
}

// ---------------------------------------------------------------------------
// History-based signals (exact, indexed lookups only)
// ---------------------------------------------------------------------------

function messageIdForms(id: string): string[] {
  const bare = id.trim().replace(/^<|>$/g, '');
  return bare ? [bare, `<${bare}>`] : [];
}

/**
 * True when the message answers mail this org sent: In-Reply-To / References point
 * at one of our Message-IDs, or the subject is "Re: <a subject we sent them>"
 * (gateways that strip threading headers).
 */
async function repliesToOurMail(
  supabase: SupabaseClient,
  orgId: string,
  org: OrgContext,
  ids: string[],
  sender: string,
  subject: string,
): Promise<boolean> {
  if (threadIdsPointAtOwnDomain(ids, org.ownDomains)) return true;

  if (/^\s*(re|aw|sv|réf|ref)\s*:/i.test(subject)) {
    const wanted = baseSubject(subject);
    const { data: sentSubjects } = await supabase
      .from('email_send_log')
      .select('subject')
      .eq('recipient_email', sender)
      .eq('organization_id', orgId)
      .limit(50);
    if (wanted && (sentSubjects ?? []).some((r) => baseSubject(str(r.subject)) === wanted)) return true;
  }

  const forms = ids.flatMap(messageIdForms);
  if (forms.length === 0) return false;
  const { data: sent } = await supabase
    .from('email_send_log')
    .select('id')
    .in('email_message_id', forms)
    .eq('organization_id', orgId)
    .limit(1);
  if (sent && sent.length > 0) return true;

  const { data: out } = await supabase
    .from('crm_messages')
    .select('id')
    .in('external_message_id', forms)
    .eq('organization_id', orgId)
    .eq('direction', 'outbound')
    .limit(1);
  return !!out && out.length > 0;
}

async function isFirstContact(supabase: SupabaseClient, m: MessageRow): Promise<boolean> {
  if (!m.contact_id) return true;
  const { data } = await supabase
    .from('crm_messages')
    .select('id')
    .eq('contact_id', m.contact_id)
    .eq('direction', 'inbound')
    .lt('created_at', m.created_at)
    .limit(1);
  return !data || data.length === 0;
}

async function orgEmailedSender(
  supabase: SupabaseClient,
  orgId: string,
  sender: string,
  contactId: string | null,
): Promise<boolean> {
  const { data: sent } = await supabase
    .from('email_send_log')
    .select('id')
    .eq('recipient_email', sender)
    .eq('organization_id', orgId)
    .limit(1);
  if (sent && sent.length > 0) return true;
  if (!contactId) return false;
  const { data: out } = await supabase
    .from('crm_messages')
    .select('id')
    .eq('contact_id', contactId)
    .eq('direction', 'outbound')
    .limit(1);
  return !!out && out.length > 0;
}

// ---------------------------------------------------------------------------
// CyberScore scan (fail soft)
// ---------------------------------------------------------------------------

interface ScanResult {
  ok: boolean;
  fields?: Record<string, unknown>;
  error?: string;
}

/** The parts of CyberScore Labs' POST /api/scan response we keep. */
interface ScanResponse {
  success?: boolean;
  report?: {
    grade?: string;
    score?: number;
    criticalCount?: number;
    warningCount?: number;
    rawTelemetry?: { mailProvider?: string };
  };
}

interface RequestBody {
  mode?: string;
  dry_run?: boolean;
  rescore?: boolean;
  force?: boolean;
  organization_id?: string;
  near_misses?: boolean;
  since?: string;
  until?: string;
  cursor?: Partial<Cursor>;
}

async function scanDomain(domain: string): Promise<ScanResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CYBERSCORE_TIMEOUT_MS);
  try {
    const res = await fetch(CYBERSCORE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const body = await res.json().catch(() => null) as ScanResponse | null;
    const report = body?.report;
    if (!body?.success || !report || !report.grade) return { ok: false, error: 'no_report' };
    return {
      ok: true,
      fields: {
        cyberscore_grade: report.grade,
        cyberscore_score: typeof report.score === 'number' ? report.score : null,
        cyberscore_critical_count: typeof report.criticalCount === 'number' ? report.criticalCount : null,
        cyberscore_warning_count: typeof report.warningCount === 'number' ? report.warningCount : null,
        mail_provider: report.rawTelemetry?.mailProvider ?? null,
        cyberscore_domain: domain,
        cyberscore_scanned_at: new Date().toISOString(),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? (e.name === 'AbortError' ? 'timeout' : e.message) : 'error' };
  } finally {
    clearTimeout(timer);
  }
}

/** Drain a few due rows of cyber_lead_scan_queue. Never throws. */
async function drainCyberQueue(supabase: SupabaseClient, stats: RunStats, deadline: number): Promise<void> {
  const { data: due, error } = await supabase
    .from('cyber_lead_scan_queue')
    .select('contact_id, organization_id, domain, attempts')
    .is('done_at', null)
    .lt('attempts', CYBERSCORE_MAX_ATTEMPTS)
    .lte('next_attempt_at', new Date().toISOString())
    .order('next_attempt_at')
    .limit(CYBERSCORE_PER_RUN);
  if (error) {
    console.warn('[detect-compromised-senders] cyber queue read failed:', error.message);
    return;
  }
  const byDomain = new Map<string, ScanResult>();
  for (const row of due ?? []) {
    if (Date.now() > deadline) break;
    const domain = str(row.domain);
    let result = byDomain.get(domain);
    if (!result) {
      result = await scanDomain(domain);
      byDomain.set(domain, result);
    }
    const attempts = Number(row.attempts ?? 0) + 1;
    if (result.ok && result.fields) {
      const { error: mergeErr } = await supabase.rpc('merge_contact_custom_fields', {
        p_organization_id: row.organization_id,
        p_contact_id: row.contact_id,
        p_patch: result.fields,
      });
      if (mergeErr) console.warn('[detect-compromised-senders] cyber merge failed:', mergeErr.message);
      await supabase
        .from('cyber_lead_scan_queue')
        .update({ attempts, done_at: new Date().toISOString(), last_error: mergeErr?.message ?? null, result: result.fields })
        .eq('contact_id', row.contact_id);
      stats.cyber_scanned++;
    } else if (result.error === 'http_429') {
      // Rate limited: not the domain's fault. Leave attempts alone, try again next
      // run, and stop hammering the API for this one.
      await supabase
        .from('cyber_lead_scan_queue')
        .update({ last_error: 'http_429', next_attempt_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() })
        .eq('contact_id', row.contact_id);
      stats.cyber_failed++;
      break;
    } else {
      // 10 min, 40 min, 2.5 h, 10 h, 40 h — the scan API may simply not be live yet.
      const backoffMs = 10 * 60 * 1000 * Math.pow(4, attempts - 1);
      await supabase
        .from('cyber_lead_scan_queue')
        .update({ attempts, last_error: result.error ?? 'unknown', next_attempt_at: new Date(Date.now() + backoffMs).toISOString() })
        .eq('contact_id', row.contact_id);
      stats.cyber_failed++;
    }
  }
}

// ---------------------------------------------------------------------------
// Evidence + outreach list (hacked_mailbox contacts in opted-in orgs)
// ---------------------------------------------------------------------------

/** What the outreach sequence merges in; a contact joins the list only with all of them. */
const OUTREACH_FIELDS = ['phish_date', 'phish_card_url', 'phish_subject', 'lure_host', 'cyberscore_domain'] as const;
const EVIDENCE_PER_RUN = 40;
/** Statuses a cron run does not revisit; a new hacked_mailbox flag resets the status. */
const SETTLED_STATUSES = ['no_phish_message', 'not_hacked_mailbox', 'duplicate_email'];

interface EvidenceStats {
  checked: number;
  fields_written: number;
  names_fixed: number;
  listed: number;
  status: Record<string, number>;
  errors: number;
  secret_missing: boolean;
}

interface EvidenceOptions {
  deadline: number;
  cpuBudgetMs: number;
  dryRun: boolean;
  force: boolean;
  seed: boolean;
  report: Array<Record<string, unknown>> | null;
}

interface QueueRow {
  contact_id: string;
  organization_id: string;
  listed_at: string | null;
  evidence_status: string | null;
}

interface PhishMessageRow {
  id: string;
  conversation_id: string | null;
  created_at: string;
  email_from: string | null;
  email_subject: string | null;
  from_name: string | null;
  phishing: {
    kind?: string;
    dismissed_at?: string;
    lure_hosts?: string[];
    signals?: Record<string, number>;
  } | null;
}

const sameInstant = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string' && Date.parse(a) === Date.parse(b);

/**
 * The phish the card shows: the contact's undismissed hacked-mailbox message that
 * set hacked_mailbox_at, else their first one, and never their "we were hacked"
 * notice (no lure to show).
 */
async function pickEvidenceMessage(
  supabase: SupabaseClient,
  orgId: string,
  contactId: string,
  hackedAt: unknown,
): Promise<PhishMessageRow | null> {
  const { data, error } = await supabase
    .from('crm_messages')
    .select('id, conversation_id, created_at, email_from, email_subject, from_name:metadata->>email_from_name, phishing:metadata->phishing')
    .eq('contact_id', contactId)
    .eq('organization_id', orgId)
    .eq('direction', 'inbound')
    .not('metadata->phishing', 'is', null)
    .order('created_at')
    .limit(50);
  if (error) throw new Error(`evidence messages: ${error.message}`);
  const candidates = ((data ?? []) as PhishMessageRow[]).filter((m) =>
    m.phishing?.kind === 'hacked_mailbox' &&
    !m.phishing.dismissed_at &&
    !m.phishing.signals?.compromise_notice &&
    (m.phishing.lure_hosts?.length ?? 0) > 0
  );
  return candidates.find((m) => sameInstant(m.created_at, hackedAt)) ?? candidates[0] ?? null;
}

/** The persona that received the phish (conversation → mailbox): redacted from the card. */
async function receivingPersona(supabase: SupabaseClient, conversationId: string | null): Promise<Persona | null> {
  if (!conversationId) return null;
  const { data: conv } = await supabase.from('crm_conversations').select('mailbox_id').eq('id', conversationId).maybeSingle();
  if (!conv?.mailbox_id) return null;
  const { data: mb } = await supabase
    .from('email_mailboxes')
    .select('email_address, first_name, last_name, display_name')
    .eq('id', conv.mailbox_id)
    .maybeSingle();
  return mb
    ? { email: mb.email_address, firstName: mb.first_name, lastName: mb.last_name, displayName: mb.display_name }
    : null;
}

/** Hacked-mailbox contacts flagged before their org opted in have no queue row yet. */
async function seedQueueFromTags(supabase: SupabaseClient, orgIds: string[]): Promise<void> {
  for (const orgId of orgIds) {
    const { data, error } = await supabase
      .from('crm_contacts')
      .select('id, email')
      .eq('organization_id', orgId)
      .contains('tags', ['hacked-mailbox'])
      .limit(1000);
    if (error) {
      console.warn('[detect-compromised-senders] evidence seed failed:', error.message);
      continue;
    }
    const rows = (data ?? [])
      .map((c) => ({ contact_id: c.id, organization_id: orgId, domain: registrableDomain(emailDomain(str(c.email))) }))
      .filter((r) => r.domain);
    if (rows.length === 0) continue;
    const { error: upErr } = await supabase
      .from('cyber_lead_scan_queue')
      .upsert(rows, { onConflict: 'contact_id', ignoreDuplicates: true });
    if (upErr) console.warn('[detect-compromised-senders] evidence seed upsert failed:', upErr.message);
  }
}

async function evidenceForRow(
  supabase: SupabaseClient,
  row: QueueRow,
  listId: string | null,
  signer: PhishCardSigner | null,
  orgs: Map<string, OrgContext>,
  opts: EvidenceOptions,
  stats: EvidenceStats,
  cpu: { ms: number },
): Promise<{ status: string; report?: Record<string, unknown> }> {
  const { data: contact, error: cErr } = await supabase
    .from('crm_contacts')
    .select('id, email, tags, custom_fields, first_name, last_name, company, company_name')
    .eq('id', row.contact_id)
    .maybeSingle();
  if (cErr) throw new Error(`contact: ${cErr.message}`);
  if (!contact || !((contact.tags ?? []) as string[]).includes('hacked-mailbox')) return { status: 'not_hacked_mailbox' };

  const cf = (contact.custom_fields ?? {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  let report: Record<string, unknown> | undefined;

  if (opts.force || !cf.phish_date || (signer && !cf.phish_card_url)) {
    const msg = await pickEvidenceMessage(supabase, row.organization_id, row.contact_id, cf.hacked_mailbox_at);
    if (!msg) return { status: 'no_phish_message' };
    const { data: full, error: mErr } = await supabase.from('crm_messages').select('content').eq('id', msg.id).maybeSingle();
    if (mErr) throw new Error(`evidence content: ${mErr.message}`);

    let org = orgs.get(row.organization_id);
    if (!org) {
      org = await loadOrgContext(supabase, row.organization_id);
      orgs.set(row.organization_id, org);
    }
    const html = str(full?.content).slice(0, 200_000);
    const sender = str(msg.email_from).trim().toLowerCase();
    const subject = str(msg.email_subject);
    const fromName = str(msg.from_name);
    const persona = await receivingPersona(supabase, msg.conversation_id);

    const cpuStart = performance.now();
    // Re-read the links with today's unwrapping: the stored lure host can be a
    // gateway's rewriter (mibc-fr-10.mailinblack.com) instead of the phish.
    const analysis = analyzeContent({ senderEmail: sender, fromName, subject, html, ownDomains: org.ownDomains });
    const ev = buildEvidence({
      html,
      senderEmail: sender,
      fromName,
      subject,
      receivedAt: msg.created_at,
      lureHosts: analysis.lureHosts,
      ownDomains: org.ownDomains,
      fallbackLureHost: msg.phishing?.lure_hosts?.[0],
      persona,
    });
    cpu.ms += performance.now() - cpuStart;

    const wanted: Record<string, unknown> = {
      phish_date: ev.phishDate,
      phish_subject: ev.subject,
      lure_host: ev.lureHost,
    };
    let token = '';
    if (signer) {
      token = await phishCardToken(ev.payload, signer);
      wanted.phish_card_url = phishCardUrl(token);
    }
    for (const [k, v] of Object.entries(wanted)) {
      if (v && cf[k] !== v) patch[k] = v;
    }
    if (opts.report) {
      report = {
        contact_id: row.contact_id,
        email: contact.email,
        message_id: msg.id,
        phish_date: ev.phishDate,
        lure_host: ev.lureHost,
        lure_url: ev.lureUrl,
        subject: ev.subject,
        sender_name: ev.payload.n ?? null,
        excerpt: ev.payload.b,
        token_chars: token.length || null,
        card_url: wanted.phish_card_url ?? null,
        changes: Object.keys(patch),
      };
    }
    if (Object.keys(patch).length > 0 && !opts.dryRun) {
      const { error: mergeErr } = await supabase.rpc('merge_contact_custom_fields', {
        p_organization_id: row.organization_id,
        p_contact_id: row.contact_id,
        p_patch: patch,
      });
      if (mergeErr) throw new Error(`merge evidence: ${mergeErr.message}`);
      stats.fields_written++;
    }

    // {{first_name}}: attackers set display names like "WorkFlow Notifys".
    const name = cleanContactName({
      firstName: contact.first_name,
      lastName: contact.last_name,
      company: contact.company_name || contact.company,
      senderEmail: sender,
      fromName,
    });
    if (name.firstName !== contact.first_name || name.lastName !== contact.last_name) {
      if (report) report.name = { from: [contact.first_name, contact.last_name], to: [name.firstName, name.lastName] };
      if (!opts.dryRun) {
        const { error: nameErr } = await supabase
          .from('crm_contacts')
          .update({ first_name: name.firstName, last_name: name.lastName })
          .eq('id', row.contact_id)
          .eq('organization_id', row.organization_id);
        if (nameErr) throw new Error(`contact name: ${nameErr.message}`);
        stats.names_fixed++;
      }
    }
  }

  const merged = { ...cf, ...patch };
  const missing = OUTREACH_FIELDS.filter((k) => !merged[k]);
  if (missing.length > 0) {
    if (missing.includes('phish_card_url') && !signer) return { status: 'pending_secret', report };
    if (missing.includes('cyberscore_domain')) return { status: 'pending_scan', report };
    return { status: `missing:${missing.join(',')}`, report };
  }
  if (!listId) return { status: 'no_list', report };
  if (row.listed_at && !opts.force) return { status: 'listed', report };
  if (opts.dryRun) return { status: 'would_list', report };

  const { error: insErr } = await supabase
    .from('lead_list_members')
    .upsert(
      { list_id: listId, contact_id: row.contact_id, source_data: { source: 'detect-compromised-senders' } },
      { onConflict: 'list_id,contact_id', ignoreDuplicates: true },
    );
  if (insErr) {
    // The list's other unique index: another contact with this email is already in it.
    if (insErr.code === '23505') return { status: 'duplicate_email', report };
    throw new Error(`list add: ${insErr.message}`);
  }
  if (!row.listed_at) stats.listed++;
  return { status: 'listed', report };
}

/**
 * The phish-card key is the Vault secret phish_card_secret (the project is at
 * Supabase's 100 edge-function-secret cap): Postgres signs via sign_phish_card
 * and the key never reaches this function. A PHISH_CARD_SECRET in the function
 * env would win. Null while neither exists.
 */
async function resolveSigner(supabase: SupabaseClient): Promise<PhishCardSigner | null> {
  const envSecret = Deno.env.get('PHISH_CARD_SECRET');
  if (envSecret) return hmacSigner(envSecret);
  const sign: PhishCardSigner = async (body) => {
    const { data, error } = await supabase.rpc('sign_phish_card', { p_body: body });
    if (error) throw new Error(`sign_phish_card: ${error.message}`);
    if (typeof data !== 'string' || !data) throw new Error('sign_phish_card: no key in Vault');
    return data;
  };
  try {
    await sign('probe');
    return sign;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!message.includes('no key in Vault')) console.warn('[detect-compromised-senders]', message);
    return null;
  }
}

/** phish_date / phish_card_url for queued hacked-mailbox contacts, then the outreach list. Never throws. */
async function fillEvidence(
  supabase: SupabaseClient,
  orgs: Map<string, OrgContext>,
  opts: EvidenceOptions,
): Promise<EvidenceStats> {
  const signer = await resolveSigner(supabase);
  const stats: EvidenceStats = { checked: 0, fields_written: 0, names_fixed: 0, listed: 0, status: {}, errors: 0, secret_missing: !signer };
  try {
    const { data: settings, error: sErr } = await supabase
      .from('organization_settings')
      .select('organization_id, cyber_leads_list_id')
      .eq('cyber_leads_enabled', true);
    if (sErr) throw new Error(`organization_settings: ${sErr.message}`);
    const listByOrg = new Map((settings ?? []).map((s) => [str(s.organization_id), (s.cyber_leads_list_id as string | null) ?? null]));
    if (listByOrg.size === 0) return stats;

    if (opts.seed && !opts.dryRun) await seedQueueFromTags(supabase, [...listByOrg.keys()]);

    let query = supabase
      .from('cyber_lead_scan_queue')
      .select('contact_id, organization_id, listed_at, evidence_status')
      .in('organization_id', [...listByOrg.keys()])
      .order('created_at')
      .limit(opts.force ? 1000 : EVIDENCE_PER_RUN);
    if (!opts.force) {
      // Without the signing key nothing changes for a contact that already has its date.
      const settled = signer ? SETTLED_STATUSES : [...SETTLED_STATUSES, 'pending_secret'];
      query = query.is('listed_at', null).or(`evidence_status.is.null,evidence_status.not.in.(${settled.join(',')})`);
    }
    const { data: rows, error: qErr } = await query;
    if (qErr) throw new Error(`cyber_lead_scan_queue: ${qErr.message}`);

    const cpu = { ms: 0 };
    for (const row of (rows ?? []) as QueueRow[]) {
      if (Date.now() > opts.deadline || cpu.ms > opts.cpuBudgetMs) break;
      stats.checked++;
      try {
        const { status, report } = await evidenceForRow(
          supabase, row, listByOrg.get(row.organization_id) ?? null, signer, orgs, opts, stats, cpu,
        );
        stats.status[status] = (stats.status[status] ?? 0) + 1;
        if (opts.report) opts.report.push({ ...(report ?? { contact_id: row.contact_id }), status });
        if (!opts.dryRun && status !== row.evidence_status) {
          const update: Record<string, unknown> = { evidence_status: status };
          if (status === 'listed' && !row.listed_at) update.listed_at = new Date().toISOString();
          await supabase.from('cyber_lead_scan_queue').update(update).eq('contact_id', row.contact_id);
        }
      } catch (e) {
        stats.errors++;
        console.error(`[detect-compromised-senders] evidence ${row.contact_id}:`, e instanceof Error ? e.message : e);
      }
    }
    if (!signer && (stats.status.pending_secret ?? 0) > 0) {
      console.warn(`[detect-compromised-senders] Vault secret phish_card_secret is not set: ${stats.status.pending_secret} contact(s) wait for phish_card_url and the outreach list`);
    }
  } catch (e) {
    stats.errors++;
    console.error('[detect-compromised-senders] evidence pass failed:', e instanceof Error ? e.message : e);
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------

/**
 * phishing_scan_candidates() does the cheap filtering in Postgres (no link, no
 * domain, no "compromised", warmup-pool Message-IDs) and caps bodies at 100 KB:
 * edge functions only get ~2s of CPU per request.
 */
async function fetchPage(
  supabase: SupabaseClient,
  since: string,
  until: string,
  cursor: Cursor | null,
  orgId: string | null,
): Promise<MessageRow[]> {
  const { data, error } = await supabase.rpc('phishing_scan_candidates', {
    p_since: since,
    p_until: until,
    p_after_created: cursor?.created_at ?? null,
    p_after_id: cursor?.id ?? null,
    p_organization_id: orgId,
    p_limit: PAGE_SIZE,
  });
  if (error) throw new Error(`phishing_scan_candidates: ${error.message}`);
  return (data ?? []) as MessageRow[];
}

interface FlaggedReport {
  message_id: string;
  conversation_id: string | null;
  contact_id: string | null;
  organization_id: string;
  created_at: string;
  sender: string;
  subject: string;
  verdict: Verdict;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!isServiceRoleRequest(req)) return json({ error: 'Unauthorized' }, 401);

  const started = Date.now();
  const deadline = started + TIME_BUDGET_MS;
  const body = await req.json().catch(() => ({})) as RequestBody;
  const mode: 'cron' | 'backfill' | 'evidence' = body.mode === 'backfill' || body.mode === 'evidence' ? body.mode : 'cron';
  const dryRun = body.dry_run === true;
  const rescore = body.rescore === true;
  const orgFilter = typeof body.organization_id === 'string' ? body.organization_id : null;
  const reportNearMisses = body.near_misses === true;

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );

  if (mode === 'evidence') {
    const report: Array<Record<string, unknown>> = [];
    const evidence = await fillEvidence(supabase, new Map(), {
      deadline: started + 120_000,
      cpuBudgetMs: 1_200,
      dryRun,
      force: body.force === true,
      seed: true,
      report,
    });
    return json({ success: evidence.errors === 0, mode, dry_run: dryRun, evidence, contacts: report, ms: Date.now() - started });
  }

  let since: string;
  let until: string;
  if (mode === 'cron') {
    const { data: state } = await supabase.from('phishing_scan_state').select('watermark').eq('id', STATE_ID).maybeSingle();
    const wm = state?.watermark ? Date.parse(state.watermark) : started - FIRST_RUN_LOOKBACK_MS;
    since = new Date(wm - OVERLAP_MS).toISOString();
    until = new Date(started).toISOString();
  } else {
    since = typeof body.since === 'string' ? body.since : new Date(started - 60 * 86400_000).toISOString();
    until = typeof body.until === 'string' ? body.until : new Date(started).toISOString();
  }

  const stats: RunStats = {
    scanned: 0, already_flagged: 0, skipped: {}, scored: 0, flagged: 0, by_kind: {},
    cyber_queued: 0, cyber_scanned: 0, cyber_failed: 0, errors: 0,
  };
  const skip = (why: string) => { stats.skipped[why] = (stats.skipped[why] ?? 0) + 1; };
  const flagged: FlaggedReport[] = [];
  const nearMisses: Array<Record<string, unknown>> = [];
  const orgs = new Map<string, OrgContext>();

  let cursor: Cursor | null = body.cursor?.created_at && body.cursor.id
    ? { created_at: body.cursor.created_at, id: body.cursor.id }
    : null;
  let done = false;

  let cpuMs = 0;
  let bytes = 0;
  let stoppedEarly = false;
  let evidence: EvidenceStats | null = null;

  try {
    while (Date.now() < deadline && bytes < BYTE_BUDGET) {
      const page = await fetchPage(supabase, since, until, cursor, orgFilter);
      for (const m of page) {
        // ~2s CPU per request: leave the rest for the next call (cursor / watermark).
        if (cpuMs > CPU_BUDGET_MS || Date.now() > deadline) { stoppedEarly = true; break; }
        cursor = { created_at: m.created_at, id: m.id };
        bytes += str(m.content).length;
        stats.scanned++;
        try {
          const meta = m.metadata ?? {};
          // A message someone marked "not phishing" (dismiss_phishing_warning) is never re-flagged, even on rescore.
          const prior = meta.phishing as { dismissed_at?: string } | undefined;
          if (prior && (!rescore || prior.dismissed_at)) { stats.already_flagged++; continue; }

          const sender = str(m.email_from).trim().toLowerCase();
          const senderDomain = emailDomain(sender);
          if (!senderDomain) { skip('no_sender'); continue; }

          let org = orgs.get(m.organization_id);
          if (!org) {
            org = await loadOrgContext(supabase, m.organization_id);
            orgs.set(m.organization_id, org);
          }
          if (org.ownEmails.has(sender) || org.ownDomains.has(registrableDomain(senderDomain))) { skip('own_mailbox'); continue; }
          if (AUTOMATED_SENDER_RE.test(sender)) { skip('automated_sender'); continue; }

          const subject = str(m.email_subject);
          const fromName = str(meta.email_from_name);
          // Subject-only on purpose: the body-level auto-reply patterns ("do not reply to
          // this", "noreply") also appear in phishing templates.
          if (detectBounce(sender, fromName, subject) || detectOutOfOffice(subject, '') || detectAutoReply(subject, '')) {
            skip('bounce_or_auto_reply');
            continue;
          }

          const html = str(m.content);
          const cpuStart = performance.now();
          const warmup = detectWarmup(html) || WARMUP_POOL_MESSAGE_ID.test(str(m.external_message_id));
          const analysis = warmup
            ? null
            : analyzeContent({ senderEmail: sender, fromName, subject, html, ownDomains: org.ownDomains });
          cpuMs += performance.now() - cpuStart;
          if (!analysis) { skip('warmup'); continue; }
          if (analysis.isNewsletter && !analysis.hasHardSignal) { skip('newsletter'); continue; }
          if (!analysis.hasPhishySignal || maxPossibleScore(analysis) < FLAG_THRESHOLD) { skip('low_score'); continue; }

          stats.scored++;
          const threadIds = [str(meta.email_in_reply_to), ...((Array.isArray(meta.email_references) ? meta.email_references : []) as unknown[]).map(str)]
            .filter(Boolean);
          const notReply = !(await repliesToOurMail(supabase, m.organization_id, org, threadIds, sender, subject));
          const firstContact = await isFirstContact(supabase, m);
          const emailed = await orgEmailedSender(supabase, m.organization_id, sender, m.contact_id);
          const verdict = verdictFor({ analysis, senderEmail: sender, notReply, firstContact, orgEmailedSender: emailed });

          if (!verdict.flagged) {
            if (reportNearMisses) {
              nearMisses.push({ message_id: m.id, sender, subject, score: verdict.score, reasons: verdict.reasons });
            }
            continue;
          }

          stats.flagged++;
          stats.by_kind[verdict.kind] = (stats.by_kind[verdict.kind] ?? 0) + 1;
          flagged.push({
            message_id: m.id, conversation_id: m.conversation_id, contact_id: m.contact_id,
            organization_id: m.organization_id, created_at: m.created_at, sender, subject, verdict,
          });
          if (dryRun) continue;

          const detectedAt = new Date().toISOString();
          const phishing = {
            score: verdict.score,
            kind: verdict.kind,
            reasons: verdict.reasons,
            lure_hosts: verdict.lure_hosts,
            signals: verdict.signals,
            sender,
            subject: subject.slice(0, 200),
            detected_at: detectedAt,
            version: SCORER_VERSION,
          };
          const fields: Record<string, unknown> = {
            phish_subject: subject.slice(0, 200),
            phish_kind: verdict.kind,
          };
          if (verdict.lure_hosts[0]) fields.lure_host = verdict.lure_hosts[0];
          if (verdict.kind === 'hacked_mailbox') {
            fields.hacked_mailbox_at = m.created_at;
            // The phish itself, not their "we were hacked" notice. Orgs without the
            // cyber-lead opt-in get no evidence pass, so the date is written here too.
            if (verdict.lure_hosts.length > 0 && !analysis.compromiseNotice) fields.phish_date = phishDateLabel(m.created_at);
          }

          const { error: applyErr } = await supabase.rpc('apply_phishing_verdict', {
            p_message_id: m.id,
            p_verdict: phishing,
            p_contact_tag: verdict.kind === 'hacked_mailbox' ? 'hacked-mailbox' : 'phishing',
            p_contact_fields: fields,
          });
          if (applyErr) throw new Error(`apply_phishing_verdict: ${applyErr.message}`);

          if (verdict.kind === 'hacked_mailbox' && org.cyberLeadsEnabled && m.contact_id) {
            const { error: qErr, count } = await supabase
              .from('cyber_lead_scan_queue')
              .upsert(
                { contact_id: m.contact_id, organization_id: m.organization_id, domain: registrableDomain(senderDomain), source_message_id: m.id },
                { onConflict: 'contact_id', ignoreDuplicates: true, count: 'exact' },
              );
            if (qErr) console.warn('[detect-compromised-senders] cyber queue insert failed:', qErr.message);
            else if (count) stats.cyber_queued += count;
            else {
              // Already queued: a new phish can turn "no_phish_message" into a lead, so let the evidence pass look again.
              await supabase
                .from('cyber_lead_scan_queue')
                .update({ evidence_status: null })
                .eq('contact_id', m.contact_id)
                .is('listed_at', null)
                .not('evidence_status', 'is', null);
            }
          }
        } catch (e) {
          stats.errors++;
          console.error(`[detect-compromised-senders] message ${m.id}:`, e instanceof Error ? e.message : e);
        }
      }
      if (stoppedEarly) break;
      if (page.length < PAGE_SIZE) { done = true; break; }
    }

    // Last scan may start at +115s and run 25s: inside the cron's 150s timeout.
    if (!dryRun) await drainCyberQueue(supabase, stats, started + 115_000);
    // After the drain, so a contact scanned this run can join the outreach list this run.
    if (mode === 'cron' && !dryRun) {
      evidence = await fillEvidence(supabase, orgs, {
        deadline: started + 140_000,
        cpuBudgetMs: 400,
        dryRun: false,
        force: false,
        seed: false,
        report: null,
      });
    }

    if (mode === 'cron' && !dryRun) {
      const watermark = done ? until : cursor?.created_at ?? since;
      await supabase.from('phishing_scan_state').upsert({
        id: STATE_ID,
        watermark,
        last_run_at: new Date().toISOString(),
        last_result: { ...stats, evidence, done, since, until, ms: Date.now() - started },
      });
    }
  } catch (e) {
    console.error('[detect-compromised-senders] run failed:', e instanceof Error ? e.message : e);
    return json({ success: false, error: e instanceof Error ? e.message : String(e), stats, next_cursor: cursor }, 500);
  }

  if (stats.flagged > 0) {
    console.log(`[detect-compromised-senders] ${mode}${dryRun ? ' (dry run)' : ''}: flagged ${stats.flagged} of ${stats.scanned}`, JSON.stringify(stats.by_kind));
  }

  return json({
    success: true,
    mode,
    dry_run: dryRun,
    since,
    until,
    done,
    next_cursor: done ? null : cursor,
    stats,
    evidence,
    flagged: flagged.map((f) => ({
      message_id: f.message_id,
      conversation_id: f.conversation_id,
      contact_id: f.contact_id,
      organization_id: f.organization_id,
      created_at: f.created_at,
      sender: f.sender,
      subject: f.subject,
      kind: f.verdict.kind,
      score: f.verdict.score,
      reasons: f.verdict.reasons,
      lure_hosts: f.verdict.lure_hosts,
    })),
    ...(reportNearMisses ? { near_misses: nearMisses } : {}),
    ms: Date.now() - started,
  });
});
