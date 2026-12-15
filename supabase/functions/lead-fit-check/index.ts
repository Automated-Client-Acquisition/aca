/**
 * lead-fit-check — checks leads against plain-language fit criteria.
 *
 * The criteria ("Marketing decision makers at companies with 2-200
 * employees") live in enroll_filter_criteria.ai_fit.text on a campaign or
 * email sequence. Verdicts go to contact_fit_checks, keyed by
 * ai_fit_key(text); filter_contact_ids_by_criteria lets only 'match' through,
 * so every enrollment path honours them.
 *
 * The check uses data the lead already has (title, bio, company,
 * firmographics, homepage text). It never scrapes. A lead whose data can't
 * decide a criterion gets 'unknown'; only those need a deeper analysis, and
 * they are re-checked once the contact is enriched again.
 *
 * Modes:
 *   preview  { organizationId, listIds, text, sampleSize? }  user — sample + verdicts + counts
 *   summary  { organizationId, listIds, text }                user — counts only
 *   check    { organizationId, contactIds, text, fresh? }     verdicts for given contacts (campaign-processor,
 *            campaign entry triggers). fresh skips the cache, e.g. right after enrichment.
 *   process  { organizationId?, targetType?, targetId? }      cron (service key), or a user
 *            kicking one of their own targets right after launch.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { AuthError } from '../_shared/cli-auth.ts';
import { llmChatCompletion } from '../_shared/llm-client.ts';
import { resolveOpenRouterKey } from '../_shared/openrouter-video.ts';
import { DEFAULT_SCORER_MODEL } from '../_shared/default-models.ts';

const MODEL = DEFAULT_SCORER_MODEL;
const LEADS_PER_CALL = 20;
const CALL_CONCURRENCY = 4;
const PROCESS_PER_TARGET = 200;
const PROCESS_BUDGET_MS = 110_000;

type Verdict = 'match' | 'no_match' | 'unknown';
interface FitResult {
  contact_id: string;
  verdict: Verdict;
  score: number | null;
  reason: string;
  missing: string[];
}

interface Target {
  type: 'campaign' | 'sequence';
  id: string;
  organization_id: string;
  list_ids: string[];
  text: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const clip = (v: unknown, n: number) => {
  if (v === null || v === undefined) return undefined;
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  return s.length > n ? s.slice(0, n) + '…' : s;
};

/** "51-200", "Mid-Market (51-200)", "10001+", "500+" -> numeric bounds. */
function parseBand(v: unknown): { min: number; max: number | null } | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return { min: v, max: v };
  const s = String(v).replace(/,/g, '');
  const range = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = s.match(/(\d+)\s*\+/);
  if (plus) return { min: Number(plus[1]), max: null };
  const single = s.match(/^\s*(\d+)\s*$/);
  if (single) return { min: Number(single[1]), max: Number(single[1]) };
  return null;
}

// enrichment_data keys worth showing the model. Anything else is noise.
const ENRICHMENT_KEYS = [
  'company_summary', 'company_description', 'industry', 'sub_industry', 'business_model',
  'target_customers', 'services', 'value_proposition', 'estimated_company_size',
  'linkedin_employee_count', 'firmographic_employee_count', 'firmographic_employee_band',
  'firmographic_industry', 'firmographic_revenue_band', 'seniority', 'department',
];

const CONTACT_COLUMNS =
  'id, display_name, first_name, last_name, job_title, title, company, company_name, company_industry, ' +
  'company_employee_count, company_employee_range, company_revenue_range, company_website, city, state, ' +
  'country, linkedin_bio, home_page_text, enrichment_data, discovery_metadata, custom_fields';

// deno-lint-ignore no-explicit-any
function leadProfile(c: any, wanted: WantedSize): Record<string, unknown> {
  const p: Record<string, unknown> = {
    id: c.id,
    name: clip(c.display_name || [c.first_name, c.last_name].filter(Boolean).join(' '), 80),
    title: clip(c.job_title || c.title, 160),
    company: clip(c.company_name || c.company, 120),
    industry: clip(c.company_industry, 120),
    employees: c.company_employee_count ?? clip(c.company_employee_range, 40),
    revenue: clip(c.company_revenue_range, 40),
    website: clip(c.company_website, 120),
    location: clip([c.city, c.state, c.country].filter(Boolean).join(', '), 120),
    linkedin_bio: clip(c.linkedin_bio, 500),
    homepage: clip(c.home_page_text, 700),
  };
  const ed = (c.enrichment_data && typeof c.enrichment_data === 'object') ? c.enrichment_data : {};
  const extra: Record<string, unknown> = {};
  for (const k of ENRICHMENT_KEYS) {
    const v = ed[k];
    if (v === null || v === undefined || v === '' || v === 'Unknown') continue;
    extra[k] = typeof v === 'string' ? clip(v, 300) : Array.isArray(v) ? v.slice(0, 8) : v;
  }
  const company = ed.company && typeof ed.company === 'object' ? ed.company : null;
  if (company?.size) extra.company_size = company.size;
  if (company?.industry) extra.company_industry = company.industry;
  const dm = (c.discovery_metadata && typeof c.discovery_metadata === 'object') ? c.discovery_metadata : {};
  for (const [k, v] of Object.entries(dm)) {
    if (/^company_.*range$|^company_(industry|size|employees)/.test(k) && v) extra[k] = clip(v, 60);
  }
  const cf = (c.custom_fields && typeof c.custom_fields === 'object') ? c.custom_fields : {};
  let n = 0;
  for (const [k, v] of Object.entries(cf)) {
    if (n >= 8) break;
    if (typeof v === 'string' || typeof v === 'number') {
      const s = clip(v, 160);
      if (s) { extra[`custom.${k}`] = s; n++; }
    }
  }
  if (Object.keys(extra).length) p.more = extra;
  // Size is judged here, exactly, not by the model: small models misread
  // overlapping bands ("1-50 is below 5-200"). The model gets the answer.
  if (wanted) {
    const band = parseBand(c.company_employee_count)
      ?? parseBand(c.company_employee_range)
      ?? parseBand(ed.firmographic_employee_count)
      ?? parseBand(ed.linkedin_employee_count)
      ?? parseBand(ed.firmographic_employee_band)
      ?? parseBand(company?.size)
      ?? parseBand(ed.estimated_company_size);
    // The verdict only, no numbers: shown "1-50", the model re-judges it.
    if (!band) p.size_check = 'no size data';
    else if (wanted.min !== null && band.max !== null && band.max < wanted.min) p.size_check = 'too small';
    else if (wanted.max !== null && band.min > wanted.max) p.size_check = 'too big';
    else p.size_check = 'fits';
    delete p.employees;
    for (const k of ['estimated_company_size', 'linkedin_employee_count', 'firmographic_employee_count', 'firmographic_employee_band', 'company_size']) delete extra[k];
    for (const k of Object.keys(extra)) if (/^company_.*(employee|size)/.test(k)) delete extra[k];
    if (!Object.keys(extra).length) delete p.more;
  }
  for (const k of Object.keys(p)) if (p[k] === undefined || p[k] === '') delete p[k];
  return p;
}

const SYSTEM_PROMPT = `You qualify B2B leads against a short description of who a campaign should reach.

For each lead, decide:
- "match": the person and the company fit the description, and no known fact contradicts it.
- "no_match": at least one known fact clearly contradicts it (wrong role or function, wrong kind of company, company clearly outside the size range, wrong region).
- "unknown": you cannot tell who the person is or what the company does (no usable title, no company information).

Rules:
- Read titles generously: "CMO", "Head of Growth", "VP Demand Gen", "Founder" of a small agency can all be marketing decision makers. Infer seniority from the title.
- Company size: when a lead has size_check, it was computed exactly from its employee count. "fits" means size is fine; "too small" or "too big" means reject on size; "no size data" means size is missing (secondary). Never re-judge size yourself.
- Location: a state, region or city inside the wanted country counts as that country (Alabama, Texas, Boston are in the US). Only reject on location when it is clearly elsewhere.
- Level: a title that contains a wanted level word counts at that level ("Director of Recruiting" is a director, "Managing Partner" is an owner/partner), unless the description also names a function the title clearly lacks.
- Specialist, niche or vertical versions of the wanted kind of company still count (an aviation recruitment agency or an executive search firm IS a recruitment agency).
- When the person and the type of company clearly fit but secondary details (company size, revenue, location) are missing, return "match" with a score of 60-75 and list the missing field. Missing secondary data never makes a lead "unknown" or "no_match" by itself.
- Never invent facts. Do not guess company size or industry from a name alone.
- Score 0-100 for how well the lead fits.
- Reason: one plain sentence, under 20 words, naming the deciding fact.
- missing: short names of data that is absent and would make you more certain (e.g. "employee_count", "location"). Empty when nothing important is missing.

Return ONLY JSON: {"results":[{"id":"...","verdict":"match|no_match|unknown","score":0,"reason":"...","missing":[]}]}`;

type WantedSize = { min: number | null; max: number | null } | null;
const wantedSizeCache = new Map<string, WantedSize>();

/** The employee-count range the criteria ask for, read once per text. */
async function wantedSize(apiKey: string, criteria: string): Promise<WantedSize> {
  if (wantedSizeCache.has(criteria)) return wantedSizeCache.get(criteria)!;
  let out: WantedSize = null;
  try {
    const res = await llmChatCompletion({
      model: MODEL,
      openRouterApiKey: apiKey,
      temperature: 0,
      max_tokens: 60,
      timeoutMs: 20_000,
      messages: [
        {
          role: 'system',
          content: 'Extract the company headcount (number of employees) range an audience description asks for. "2-200 employees" -> {"min":2,"max":200}. "50+ staff" -> {"min":50,"max":null}. "under 10 people" -> {"min":null,"max":9}. "small businesses" with no number -> {"min":null,"max":null}. Return ONLY JSON {"min":number|null,"max":number|null}.',
        },
        { role: 'user', content: criteria },
      ],
    });
    const m = res.content.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    const min = Number.isFinite(Number(j.min)) && j.min !== null ? Number(j.min) : null;
    const max = Number.isFinite(Number(j.max)) && j.max !== null ? Number(j.max) : null;
    out = min === null && max === null ? null : { min, max };
  } catch (e) {
    // Fall back to the model judging size itself rather than failing the check.
    console.warn('[lead-fit-check] size extraction failed:', e instanceof Error ? e.message : e);
    return null;
  }
  wantedSizeCache.set(criteria, out);
  return out;
}

async function checkChunk(
  apiKey: string,
  criteria: string,
  // deno-lint-ignore no-explicit-any
  contacts: any[],
  wanted: WantedSize,
): Promise<FitResult[]> {
  const leads = contacts.map((c) => leadProfile(c, wanted));
  const res = await llmChatCompletion({
    model: MODEL,
    openRouterApiKey: apiKey,
    temperature: 0,
    max_tokens: 3000,
    timeoutMs: 60_000,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Who this should reach:\n"""${criteria}"""\n\nLeads:\n${JSON.stringify(leads)}`,
      },
    ],
  });
  const raw = res.content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  const parsed = JSON.parse(start >= 0 ? raw.slice(start, end + 1) : raw);
  const byId = new Set(contacts.map((c) => c.id));
  const out: FitResult[] = [];
  for (const r of parsed?.results ?? []) {
    if (!r?.id || !byId.has(r.id)) continue;
    const verdict: Verdict = r.verdict === 'match' || r.verdict === 'no_match' ? r.verdict : 'unknown';
    const score = Number.isFinite(Number(r.score)) ? Math.max(0, Math.min(100, Math.round(Number(r.score)))) : null;
    out.push({
      contact_id: r.id,
      verdict,
      score,
      reason: clip(r.reason, 240) ?? '',
      missing: Array.isArray(r.missing) ? r.missing.map((m: unknown) => String(m).slice(0, 40)).slice(0, 6) : [],
    });
  }
  return out;
}

/** Checks contacts in chunks, writes verdicts, returns them. Failed chunks are skipped (retried next tick). */
async function checkAndStore(
  supabase: SupabaseClient,
  orgId: string,
  apiKey: string,
  text: string,
  key: string,
  contactIds: string[],
): Promise<FitResult[]> {
  if (contactIds.length === 0) return [];
  const { data: contacts, error } = await supabase
    .from('crm_contacts')
    .select(CONTACT_COLUMNS)
    .in('id', contactIds)
    .eq('organization_id', orgId);
  if (error) throw new Error(`contacts read: ${error.message}`);

  const rows = contacts ?? [];
  const chunks: typeof rows[] = [];
  for (let i = 0; i < rows.length; i += LEADS_PER_CALL) chunks.push(rows.slice(i, i + LEADS_PER_CALL));

  const wanted = await wantedSize(apiKey, text);
  const results: FitResult[] = [];
  for (let i = 0; i < chunks.length; i += CALL_CONCURRENCY) {
    const settled = await Promise.allSettled(
      chunks.slice(i, i + CALL_CONCURRENCY).map((ch) => checkChunk(apiKey, text, ch, wanted)),
    );
    for (const s of settled) {
      if (s.status === 'fulfilled') results.push(...s.value);
      else console.warn('[lead-fit-check] chunk failed:', s.reason instanceof Error ? s.reason.message : s.reason);
    }
  }

  if (results.length) {
    const now = new Date().toISOString();
    const { error: upErr } = await supabase.from('contact_fit_checks').upsert(
      results.map((r) => ({
        contact_id: r.contact_id,
        criteria_key: key,
        organization_id: orgId,
        verdict: r.verdict,
        score: r.score,
        reason: r.reason,
        missing: r.missing,
        model: MODEL,
        checked_at: now,
      })),
      { onConflict: 'contact_id,criteria_key' },
    );
    if (upErr) throw new Error(`verdict write: ${upErr.message}`);
  }
  return results;
}

async function fitKey(supabase: SupabaseClient, text: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('ai_fit_key', { p_text: text });
  if (error) throw new Error(`ai_fit_key: ${error.message}`);
  return (data as string | null) ?? null;
}

async function summary(supabase: SupabaseClient, orgId: string, listIds: string[], text: string) {
  const { data, error } = await supabase.rpc('ai_fit_summary', {
    p_org: orgId, p_list_ids: listIds, p_text: text,
  });
  if (error) throw new Error(`summary: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) ?? {};
  return {
    total: row.total ?? 0,
    checked: row.checked ?? 0,
    matched: row.matched ?? 0,
    notMatched: row.not_matched ?? 0,
    unknown: row.unclear ?? 0,
  };
}

function targetFromRow(type: Target['type'], row: Record<string, unknown>): Target | null {
  const crit = (row.enroll_filter_criteria ?? {}) as { ai_fit?: { text?: string } };
  const text = crit.ai_fit?.text?.trim();
  const listIds = ((row.lead_list_ids as string[] | null)?.length
    ? row.lead_list_ids
    : row.lead_list_id ? [row.lead_list_id] : []) as string[];
  if (!text || listIds.length === 0) return null;
  return { type, id: row.id as string, organization_id: row.organization_id as string, list_ids: listIds, text };
}

async function loadTargets(
  supabase: SupabaseClient,
  only?: { type: Target['type']; id: string },
): Promise<Target[]> {
  const cols = 'id, organization_id, lead_list_id, lead_list_ids, enroll_filter_criteria, status';
  const out: Target[] = [];
  for (const [type, table] of [['campaign', 'linkedin_campaigns'], ['sequence', 'email_sequences']] as const) {
    if (only && only.type !== type) continue;
    let q = supabase.from(table).select(cols).not('enroll_filter_criteria->ai_fit', 'is', null);
    q = only ? q.eq('id', only.id) : q.eq('status', 'active');
    const { data, error } = await q.limit(200);
    if (error) { console.warn(`[lead-fit-check] load ${table}: ${error.message}`); continue; }
    for (const row of data ?? []) {
      const t = targetFromRow(type, row);
      if (t) out.push(t);
    }
  }
  return out;
}

/** Hands newly matched contacts to the target's normal enrollment path. */
async function enrollMatches(supabase: SupabaseClient, target: Target, matchedIds: string[]) {
  if (matchedIds.length === 0) return;
  const { data: live } = await supabase
    .from(target.type === 'campaign' ? 'linkedin_campaigns' : 'email_sequences')
    .select('status')
    .eq('id', target.id)
    .maybeSingle();
  if (live?.status !== 'active') return;

  if (target.type === 'campaign') {
    const { error } = await supabase.rpc('initialize_campaign_leads', { p_campaign_id: target.id });
    if (error) console.warn(`[lead-fit-check] campaign ${target.id} enroll: ${error.message}`);
    return;
  }
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/enroll-leads`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
    },
    body: JSON.stringify({
      sequenceId: target.id,
      organizationId: target.organization_id,
      contactIds: matchedIds,
    }),
  });
  if (!res.ok) console.warn(`[lead-fit-check] sequence ${target.id} enroll: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

async function processTargets(supabase: SupabaseClient, targets: Target[]) {
  const started = Date.now();
  const keys = new Map<string, string | null>();
  const apiKeys = new Map<string, string | null>();
  const report: Array<Record<string, unknown>> = [];

  for (const t of targets) {
    if (Date.now() - started > PROCESS_BUDGET_MS) break;
    if (!apiKeys.has(t.organization_id)) {
      apiKeys.set(t.organization_id, await resolveOpenRouterKey(supabase, t.organization_id).catch(() => null));
    }
    const apiKey = apiKeys.get(t.organization_id);
    if (!apiKey) { report.push({ target: t.id, skipped: 'no OpenRouter key' }); continue; }

    if (!keys.has(t.text)) keys.set(t.text, await fitKey(supabase, t.text));
    const key = keys.get(t.text)!;

    const { data: pending, error } = await supabase.rpc('ai_fit_unchecked_contacts', {
      p_org: t.organization_id, p_list_ids: t.list_ids, p_key: key, p_limit: PROCESS_PER_TARGET,
    });
    if (error) { report.push({ target: t.id, error: error.message }); continue; }
    const ids = ((pending ?? []) as Array<{ contact_id: string }>).map((r) => r.contact_id);
    if (ids.length === 0) continue;

    try {
      const results = await checkAndStore(supabase, t.organization_id, apiKey, t.text, key, ids);
      const matched = results.filter((r) => r.verdict === 'match').map((r) => r.contact_id);
      await enrollMatches(supabase, t, matched);
      report.push({ target: t.id, checked: results.length, matched: matched.length });
    } catch (e) {
      report.push({ target: t.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return report;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    const body = await req.json().catch(() => ({}));
    const mode = body.mode as string;

    if (mode === 'process') {
      if (body.targetId) {
        const type = body.targetType === 'sequence' ? 'sequence' : 'campaign';
        const targets = await loadTargets(supabase, { type, id: body.targetId });
        if (targets.length === 0) return json({ ok: true, report: [] });
        await assertOrgAccess(req, supabase, targets[0].organization_id);
        return json({ ok: true, report: await processTargets(supabase, targets) });
      }
      if (!isServiceRoleRequest(req)) throw new AuthError('Forbidden', 403);
      return json({ ok: true, report: await processTargets(supabase, await loadTargets(supabase)) });
    }

    const orgId = body.organizationId as string;
    await assertOrgAccess(req, supabase, orgId);

    // Verdicts for specific contacts (the sequence's "If ICP fit" step).
    // Cached verdicts are reused; only missing ones are checked.
    if (mode === 'check') {
      const checkText = String(body.text ?? '').trim();
      const ids = (Array.isArray(body.contactIds) ? body.contactIds : [])
        .filter((x: unknown) => typeof x === 'string')
        .slice(0, 50) as string[];
      if (!checkText || ids.length === 0) return json({ error: 'text and contactIds are required' }, 400);
      const key = await fitKey(supabase, checkText);
      const { data: existing, error: exErr } = await supabase
        .from('contact_fit_checks')
        .select('contact_id, verdict, score, reason, missing, checked_at')
        .eq('criteria_key', key)
        .in('contact_id', ids);
      if (exErr) throw new Error(`verdict read: ${exErr.message}`);
      // An 'unknown' verdict is stale once the contact has been enriched since
      // (e.g. an Analyze Contact step earlier in the sequence): re-check it,
      // the same rule ai_fit_unchecked_contacts applies for enrollment.
      const unknownIds = (existing ?? []).filter((r) => r.verdict === 'unknown').map((r) => r.contact_id);
      const enrichedAt = new Map<string, string | null>();
      if (unknownIds.length && body.fresh !== true) {
        const { data: enr, error: enrErr } = await supabase
          .from('crm_contacts')
          .select('id, enriched_at')
          .in('id', unknownIds)
          .eq('organization_id', orgId);
        if (enrErr) throw new Error(`contacts read: ${enrErr.message}`);
        for (const c of enr ?? []) enrichedAt.set(c.id, c.enriched_at);
      }
      const stillValid = (r: { contact_id: string; verdict: string; checked_at: string }) => {
        if (r.verdict !== 'unknown') return true;
        const e = enrichedAt.get(r.contact_id);
        return !e || Date.parse(r.checked_at) >= Date.parse(e);
      };
      const known = new Map<string, FitResult>(
        (body.fresh === true ? [] : (existing ?? []).filter(stillValid)).map((r) => {
          const { checked_at: _c, ...rest } = r;
          return [r.contact_id, rest as FitResult];
        }),
      );
      const todo = ids.filter((id) => !known.has(id));
      if (todo.length) {
        const apiKey = await resolveOpenRouterKey(supabase, orgId);
        if (!apiKey) return json({ error: 'No OpenRouter key for this organization' }, 400);
        for (const r of await checkAndStore(supabase, orgId, apiKey, checkText, key!, todo)) {
          known.set(r.contact_id, r);
        }
      }
      return json({ ok: true, results: Object.fromEntries(known) });
    }

    const listIds = (Array.isArray(body.listIds) ? body.listIds : []).filter((x: unknown) => typeof x === 'string');
    const text = String(body.text ?? '').trim();
    if (!text) return json({ error: 'Describe who this should reach first.' }, 400);
    if (listIds.length === 0) return json({ error: 'Pick an audience source first.' }, 400);
    if (text.length > 2000) return json({ error: 'Keep the description under 2,000 characters.' }, 400);

    if (mode === 'summary') {
      return json({ ok: true, summary: await summary(supabase, orgId, listIds, text) });
    }

    if (mode === 'preview') {
      const apiKey = await resolveOpenRouterKey(supabase, orgId);
      if (!apiKey) return json({ error: 'Add an OpenRouter key in Settings → API keys to run AI checks.' }, 400);
      const key = await fitKey(supabase, text);
      const sampleSize = Math.max(4, Math.min(Number(body.sampleSize) || 12, 25));

      const { data: sample, error: sErr } = await supabase.rpc('ai_fit_sample_contacts', {
        p_org: orgId, p_list_ids: listIds, p_limit: sampleSize,
      });
      if (sErr) throw new Error(`sample: ${sErr.message}`);
      const ids = ((sample ?? []) as Array<{ contact_id: string }>).map((r) => r.contact_id);

      const { data: existing } = await supabase
        .from('contact_fit_checks')
        .select('contact_id, verdict, score, reason, missing')
        .eq('criteria_key', key)
        .in('contact_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
      const known = new Map((existing ?? []).map((r) => [r.contact_id, r as FitResult]));
      const fresh = await checkAndStore(supabase, orgId, apiKey, text, key!, ids.filter((id) => !known.has(id)));
      for (const r of fresh) known.set(r.contact_id, r);

      const { data: people } = await supabase
        .from('crm_contacts')
        .select('id, display_name, first_name, last_name, job_title, title, company, company_name, avatar_url')
        .in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
      const leads = (people ?? [])
        .map((p) => {
          const r = known.get(p.id);
          return {
            id: p.id,
            name: p.display_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Unnamed lead',
            title: p.job_title || p.title || null,
            company: p.company_name || p.company || null,
            avatarUrl: p.avatar_url ?? null,
            verdict: r?.verdict ?? null,
            score: r?.score ?? null,
            reason: r?.reason ?? null,
            missing: r?.missing ?? [],
          };
        })
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

      return json({ ok: true, leads, summary: await summary(supabase, orgId, listIds, text) });
    }

    return json({ error: `Unknown mode: ${mode}` }, 400);
  } catch (e) {
    if (e instanceof AuthError) return json({ error: e.message }, e.status);
    console.error('[lead-fit-check]', e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
