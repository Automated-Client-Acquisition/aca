/**
 * Data tables (Clay-style tables): shared helpers for AI search and imports.
 *
 * A table is a lead_lists row with source_type 'table'. Its rows live in
 * list_rows.data (every field the source returned) and its columns in
 * list_columns. Rows only become crm_contacts when promoted for outreach.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey } from './unipile-client.ts';
import type { QuickenrichContactFinderFilter } from './enrichment/quickenrich.ts';

const QE_BASE = 'https://app.quickenrich.io/api';

export class UserFacingError extends Error {
  constructor(message: string, readonly code = 'BAD_REQUEST') {
    super(message);
  }
}

export async function quickenrichKey(supabase: SupabaseClient, organizationId: string): Promise<string> {
  const { data } = await supabase
    .from('api_keys')
    .select('key_encrypted, is_valid')
    .eq('organization_id', organizationId)
    .eq('provider', 'quickenrich')
    .maybeSingle();
  if (!data) throw new UserFacingError('Add your QuickEnrich API key in Settings > Integrations to search for people.', 'MISSING_API_KEY');
  if (!(data as any).is_valid) throw new UserFacingError('Your QuickEnrich API key is marked invalid. Re-validate it in Settings > Integrations.', 'INVALID_API_KEY');
  return await decryptApiKey((data as any).key_encrypted, Deno.env.get('ENCRYPTION_KEY')!);
}

// ─── Lookups (exact values QuickEnrich accepts) ────────────────────────────────
export type LookupKind = 'industries' | 'employee-ranges' | 'revenue-ranges' | 'country-codes' | 'press' | 'region-codes';
const lookupCache = new Map<LookupKind, { at: number; values: string[] }>();

export async function quickenrichLookup(apiKey: string, kind: LookupKind): Promise<string[]> {
  const hit = lookupCache.get(kind);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.values;
  const res = await fetch(`${QE_BASE}/lookups/${kind}`, { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`QuickEnrich lookups/${kind}: HTTP ${res.status}`);
  const body = await res.json();
  const values = (Array.isArray(body?.data) ? body.data : [])
    .map((v: unknown) => (typeof v === 'string' ? v : (v as any)?.value ?? (v as any)?.region_code ?? (v as any)?.name ?? ''))
    .filter((v: string) => v && v !== 'Not Available');
  lookupCache.set(kind, { at: Date.now(), values });
  return values;
}

/**
 * Technology names QuickEnrich knows, matching `q` (tens of thousands exist, so
 * this is a search, not a full list). Empty q returns the most common ones.
 */
export async function searchTechnologies(q: string): Promise<string[]> {
  const res = await fetch(`${QE_BASE}/lookups/technologies?q=${encodeURIComponent(q.trim().slice(0, 80))}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`QuickEnrich lookups/technologies: HTTP ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.data)) throw new Error('QuickEnrich returned an invalid technology lookup response.');
  return body.data.map((v: any) => String(v?.value ?? '')).filter(Boolean);
}

/** Map each wanted technology to QuickEnrich's exact spelling; unknown names go to dropped. */
async function exactTechnologies(values: string[], key: string, dropped: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const v of values) {
    const hits = await searchTechnologies(v);
    const m = hits.find((h) => h.toLowerCase().replace(/\s+/g, ' ') === v.toLowerCase().replace(/\s+/g, ' '));
    if (m) out.push(m); else dropped.push(`${key}: ${v}`);
  }
  return [...new Set(out)];
}

/** Technology is validated by search, the other lookups against the full list. */
async function sanitizeTechnology(src: Record<string, any>, read: (k: string) => IncludeExclude, dropped: string[]): Promise<IncludeExclude | null> {
  if (!src.technology) return null;
  const { include, exclude } = read('technology');
  if (!include.length && !exclude.length) return null;
  const inc = await exactTechnologies(include, 'technology', dropped);
  const exc = await exactTechnologies(exclude, 'technology', dropped);
  return inc.length || exc.length ? { include: inc, exclude: exc } : null;
}

// ─── Filters ──────────────────────────────────────────────────────────────────
export type IncludeExclude = { include: string[]; exclude: string[] };
// hiring_for is open text, phrase-matched against job titles posted in the last 3 months.
export const TEXT_FILTER_KEYS = ['title', 'company_name', 'company_url', 'city', 'locality', 'bio_li', 'services', 'hiring_for'] as const;
export const LOOKUP_FILTER_KEYS = {
  industry_linkedin: 'industries',
  number_of_employees: 'employee-ranges',
  revenue: 'revenue-ranges',
  country_code: 'country-codes',
  region_code: 'region-codes',
  press: 'press',
} as const satisfies Record<string, LookupKind>;
export type PeopleFilterKey = (typeof TEXT_FILTER_KEYS)[number] | keyof typeof LOOKUP_FILTER_KEYS | 'technology';
export type PeopleFilters = Partial<Record<PeopleFilterKey, IncludeExclude>> & { has_email?: boolean; has_phone?: boolean };

const asList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [])
    .map((x) => String(x ?? '').trim())
    .filter(Boolean)
    .slice(0, 50);

/**
 * Keep only filters QuickEnrich understands. Lookup values are matched
 * case-insensitively to the exact spelling; values that match nothing are
 * returned in `dropped` so the UI can say so instead of silently ignoring them.
 */
export async function sanitizePeopleFilters(apiKey: string, raw: unknown): Promise<{ filters: PeopleFilters; dropped: string[] }> {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const filters: PeopleFilters = {};
  const dropped: string[] = [];
  for (const key of TEXT_FILTER_KEYS) {
    const include = asList(src[key]?.include ?? (Array.isArray(src[key]) || typeof src[key] === 'string' ? src[key] : []));
    const exclude = asList(src[key]?.exclude);
    if (include.length || exclude.length) filters[key] = { include, exclude };
  }
  for (const [key, kind] of Object.entries(LOOKUP_FILTER_KEYS) as [keyof typeof LOOKUP_FILTER_KEYS, LookupKind][]) {
    const include = asList(src[key]?.include ?? (Array.isArray(src[key]) || typeof src[key] === 'string' ? src[key] : []));
    const exclude = asList(src[key]?.exclude);
    if (!include.length && !exclude.length) continue;
    const allowed = await quickenrichLookup(apiKey, kind);
    const byLower = new Map(allowed.map((a) => [a.toLowerCase().replace(/\s+/g, ' '), a]));
    const fix = (vals: string[]) => vals.flatMap((v) => {
      const m = byLower.get(v.toLowerCase().replace(/\s+/g, ' '));
      if (!m) { dropped.push(`${key}: ${v}`); return []; }
      return [m];
    });
    const inc = fix(include), exc = fix(exclude);
    if (inc.length || exc.length) filters[key] = { include: [...new Set(inc)], exclude: [...new Set(exc)] };
  }
  const tech = await sanitizeTechnology(src, (k) => ({
    include: asList(src[k]?.include ?? (Array.isArray(src[k]) || typeof src[k] === 'string' ? src[k] : [])),
    exclude: asList(src[k]?.exclude),
  }), dropped);
  if (tech) filters.technology = tech;
  if (src.has_email === true) filters.has_email = true;
  if (src.has_phone === true) filters.has_phone = true;
  return { filters, dropped };
}

export function hasAnyFilter(f: PeopleFilters, allowExclusionsAndAvailability = false): boolean {
  const { has_email, has_phone, ...dimensions } = f;
  return (allowExclusionsAndAvailability && (has_email === true || has_phone === true))
    || Object.values(dimensions).some((filter) => !!(filter?.include?.length || (allowExclusionsAndAvailability && filter?.exclude?.length)));
}

// ─── People search ────────────────────────────────────────────────────────────
export interface PeoplePage {
  rows: Record<string, unknown>[];
  total: number | null;
  nextCursor: string | null;
  hasMore: boolean;
  /** meta.credits_used as QuickEnrich reported it (0 for the contact finder). */
  creditsUsed?: number;
}

export class QuickenrichHttpError extends Error {
  constructor(readonly status: number, readonly retryAfter: number | null, detail: string) {
    super(`QuickEnrich contact finder HTTP ${status}: ${detail}`);
  }
}

export async function searchPeople(apiKey: string, filters: PeopleFilters, opts: { perPage: number; cursor?: string | null; page?: number }): Promise<PeoplePage> {
  const body: QuickenrichContactFinderFilter = { ...(filters as QuickenrichContactFinderFilter), per_page: Math.min(100, Math.max(1, opts.perPage)) };
  if (opts.cursor) body.cursor = opts.cursor; else body.page = opts.page ?? 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(`${QE_BASE}/employees/contact-finder`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const ra = Number(res.headers.get('retry-after'));
    throw new QuickenrichHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : null, (await res.text()).slice(0, 300));
  }
  const json = await res.json();
  if (json?.success === false) throw new QuickenrichHttpError(json?.code ?? 400, null, String(json?.message ?? 'search failed'));
  const data = Array.isArray(json?.data) ? json.data : json?.data ? [json.data] : [];
  return {
    rows: data.map(normalizePerson),
    total: typeof json?.meta?.total === 'number' ? json.meta.total : null,
    nextCursor: json?.meta?.next_cursor ?? null,
    hasMore: !!json?.meta?.has_more,
    creditsUsed: Number(json?.meta?.credits_used ?? 0) || 0,
  };
}

// ─── Platform key (ACA's own QuickEnrich account) ─────────────────────────────
// Used only to show new workspaces real leads at signup. It exposes the free
// calls and nothing else: people search (contact finder) and lookups. Email,
// phone, company finder and dataset search cost credits, so they always run on
// the workspace's own key (quickenrichKey above), never on this one.

export class PaidCallBlockedError extends Error {}

/** ACA's QuickEnrich key: the QUICKENRICH_PLATFORM_KEY secret, else the house org's key. */
export async function platformQuickenrichKey(supabase: SupabaseClient): Promise<string> {
  const fromEnv = Deno.env.get('QUICKENRICH_PLATFORM_KEY');
  if (fromEnv) return fromEnv;
  const house = Deno.env.get('ACA_HOUSE_ORG_ID') ?? Deno.env.get('SITE_LEAD_ORG_ID');
  if (!house) throw new Error('No platform QuickEnrich key (set QUICKENRICH_PLATFORM_KEY).');
  return await quickenrichKey(supabase, house);
}

/**
 * People search on the platform key. Throws if QuickEnrich ever reports a
 * credit spent, so a change on their side can't quietly bill us per signup.
 */
export async function searchPeopleFree(apiKey: string, filters: PeopleFilters, opts: { perPage: number; cursor?: string | null; page?: number }): Promise<PeoplePage> {
  const page = await searchPeople(apiKey, filters, opts);
  if ((page.creditsUsed ?? 0) > 0) {
    throw new PaidCallBlockedError(`QuickEnrich charged ${page.creditsUsed} credits for a contact-finder page. Platform searches are stopped.`);
  }
  return page;
}

/** QuickEnrich uses the string "N/A" for missing values; store null instead. */
export function normalizePerson(p: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p ?? {})) {
    if (v === 'N/A' || v === 'Not Available' || v === '' || v === undefined) out[k] = null;
    else out[k] = v;
  }
  const full = [out.first_name, out.last_name].filter(Boolean).join(' ').trim();
  if (full) out.full_name = full;
  return out;
}

export function personDedupeKey(p: Record<string, unknown>): string | null {
  if (p.emp_id != null) return `qe:${p.emp_id}`;
  if (p.employee_linkedin) return `li:${String(p.employee_linkedin).toLowerCase()}`;
  return null;
}

// ─── Columns ──────────────────────────────────────────────────────────────────
type ColType = 'text' | 'number' | 'url' | 'email' | 'phone' | 'boolean';
/** Known QuickEnrich people fields, in display order. Unknown fields are appended as text. */
export const PEOPLE_FIELDS: Array<{ key: string; name: string; type: ColType; width?: number; hidden?: boolean }> = [
  { key: 'full_name', name: 'Full name', type: 'text', width: 190 },
  { key: 'title', name: 'Job title', type: 'text', width: 220 },
  { key: 'company_name', name: 'Company', type: 'text', width: 190 },
  { key: 'company_url', name: 'Domain', type: 'url', width: 170 },
  { key: 'industry', name: 'Industry', type: 'text', width: 190 },
  { key: 'employee_count', name: 'Employees', type: 'text', width: 120 },
  { key: 'revenue', name: 'Revenue', type: 'text', width: 140 },
  { key: 'city', name: 'City', type: 'text', width: 130 },
  { key: 'region_code', name: 'Region', type: 'text', width: 90, hidden: true },
  { key: 'country_code', name: 'Country', type: 'text', width: 90 },
  { key: 'employee_linkedin', name: 'LinkedIn', type: 'url', width: 180 },
  { key: 'company_linked', name: 'Company LinkedIn', type: 'url', width: 180 },
  { key: 'has_email', name: 'Has email', type: 'boolean', width: 100 },
  { key: 'has_phone', name: 'Has phone', type: 'boolean', width: 100 },
  { key: 'has_linkedin', name: 'Has LinkedIn', type: 'boolean', width: 110, hidden: true },
  { key: 'home_page_email', name: 'Company email', type: 'email', width: 200 },
  { key: 'company_phone', name: 'Company phone', type: 'phone', width: 150 },
  { key: 'email_domain', name: 'Email domain', type: 'text', width: 160, hidden: true },
  { key: 'address1', name: 'Address', type: 'text', width: 200, hidden: true },
  { key: 'address2', name: 'Address 2', type: 'text', width: 140, hidden: true },
  { key: 'zip', name: 'Postcode', type: 'text', width: 100, hidden: true },
  { key: 'locality', name: 'Locality', type: 'text', width: 120, hidden: true },
  { key: 'first_name', name: 'First name', type: 'text', width: 130, hidden: true },
  { key: 'last_name', name: 'Last name', type: 'text', width: 130, hidden: true },
  { key: 'emp_id', name: 'QuickEnrich ID', type: 'number', width: 130, hidden: true },
];

const titleCase = (k: string) => k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function peopleColumnRows(listId: string, organizationId: string, extraKeys: string[] = [], startPosition = 0) {
  const known = new Set(PEOPLE_FIELDS.map((f) => f.key));
  const defs = [
    ...PEOPLE_FIELDS,
    ...extraKeys.filter((k) => !known.has(k)).map((k) => ({ key: k, name: titleCase(k), type: 'text' as ColType, width: 150, hidden: false })),
  ];
  return defs.map((f, i) => ({
    list_id: listId,
    organization_id: organizationId,
    key: f.key,
    name: f.name,
    type: f.type,
    width: f.width ?? 150,
    hidden: !!f.hidden,
    position: startPosition + i,
    config: { source: 'quickenrich' },
  }));
}

/** Add a column for any field key the source returned that the table doesn't have yet. */
export async function ensureColumns(supabase: SupabaseClient, listId: string, organizationId: string, rows: Record<string, unknown>[]): Promise<void> {
  const keys = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) keys.add(k);
  const { data: existing } = await supabase.from('list_columns').select('key, position').eq('list_id', listId);
  const have = new Set((existing ?? []).map((c: any) => c.key));
  const missing = [...keys].filter((k) => !have.has(k));
  if (!missing.length) return;
  const maxPos = Math.max(-1, ...(existing ?? []).map((c: any) => c.position ?? 0));
  const known = new Map([...COMPANY_FIELDS, ...PEOPLE_FIELDS].map((f) => [f.key, f]));
  const toInsert = missing.map((k, i) => {
    const f = known.get(k);
    return { list_id: listId, organization_id: organizationId, key: k, name: f?.name ?? titleCase(k), type: f?.type ?? 'text', width: f?.width ?? 150, hidden: !!f?.hidden, position: maxPos + 1 + i, config: { source: 'quickenrich' } };
  });
  await supabase.from('list_columns').upsert(toInsert, { onConflict: 'list_id,key', ignoreDuplicates: true });
}

export type RowFilterSpec = { search?: string; filters?: Array<{ key: string; op: string; value?: string }> } | null;
const SAFE_KEY = /^[a-z0-9_]+$/;
/** Same semantics as the app's search box and filters (and list_rows_filter_sql). */
export function applyRowFilter(q: any, f: RowFilterSpec) {
  if (!f) return q;
  const term = String(f.search ?? '').replace(/[%,()*]/g, ' ').trim();
  if (term) q = q.or(['full_name', 'title', 'company_name', 'company_url'].map((k) => `data->>${k}.ilike.*${term}*`).join(','));
  for (const x of f.filters ?? []) {
    if (!SAFE_KEY.test(x.key)) continue;
    const col = `data->>${x.key}`;
    const v = String(x.value ?? '').trim();
    if (x.op === 'empty') q = q.or(`${col}.is.null,${col}.eq.""`);
    else if (x.op === 'not_empty') q = q.neq(col, '');
    else if (x.op === 'equals' && v) q = q.eq(col, v);
    else if (x.op === 'not_equals' && v) q = q.neq(col, v);
    // PostgREST treats * as a wildcard for ilike. Use a literal regex substring instead.
    else if (x.op === 'contains' && v) q = q.filter(col, 'imatch', v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    else if (x.op === 'not_contains' && v) q = q.not(col, 'imatch', v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    else if ((x.op === 'lt' || x.op === 'lte' || x.op === 'gt' || x.op === 'gte') && /^-?[0-9]+(\.[0-9]+)?$/.test(v)) {
      const jsonCol = `data->${x.key}`;
      const n = Number(v);
      if (x.op === 'lt') q = q.lt(jsonCol, n);
      else if (x.op === 'lte') q = q.lte(jsonCol, n);
      else if (x.op === 'gt') q = q.gt(jsonCol, n);
      else q = q.gte(jsonCol, n);
    } else if (x.op === 'boolean') {
      if (v === 'true') q = q.in(col, ['true', '1']);
      else if (v === 'false') q = q.not(col, 'in', '("true","1","")');
      else throw new Error('Invalid checkbox filter value');
    } else if (x.op === 'new') q = q.eq(`cell_meta->${x.key}->>new`, 'true');
  }
  return q;
}

/**
 * A column's "Only run if" rules (config.run_if = { filters }) on top of a run's own filter, so a
 * run only touches rows that pass them. Same ops as the filter bar: empty, not_empty, equals, contains.
 */
export function withRunIf(f: RowFilterSpec, col: any): RowFilterSpec {
  const rules = Array.isArray(col?.config?.run_if?.filters) ? col.config.run_if.filters : [];
  if (!rules.length) return f;
  return { ...(f ?? {}), filters: [...(f?.filters ?? []), ...rules] };
}

// ─── Company search (QuickEnrich company finder) ─────────────────────────────
export const COMPANY_TEXT_KEYS = ['company_name', 'city', 'services', 'home_page_text', 'bio_li', 'hiring_for'] as const;
export const COMPANY_LOOKUP_KEYS = {
  industry: 'industries',
  number_of_employees: 'employee-ranges',
  revenue: 'revenue-ranges',
  country_code: 'country-codes',
  region_code: 'region-codes',
  press: 'press',
} as const satisfies Record<string, LookupKind>;
export type CompanyFilterKey = (typeof COMPANY_TEXT_KEYS)[number] | keyof typeof COMPANY_LOOKUP_KEYS | 'technology';
export type CompanyFilters = Partial<Record<CompanyFilterKey, IncludeExclude>>;

/** Same rules as sanitizePeopleFilters, for the company finder's filter names. */
export async function sanitizeCompanyFilters(apiKey: string, raw: unknown): Promise<{ filters: CompanyFilters; dropped: string[] }> {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  // Accept the people-search spelling too, so AI output and shared UI can use either.
  if (src.industry_linkedin && !src.industry) src.industry = src.industry_linkedin;
  const filters: CompanyFilters = {};
  const dropped: string[] = [];
  const read = (key: string) => ({
    include: asList(src[key]?.include ?? (Array.isArray(src[key]) || typeof src[key] === 'string' ? src[key] : [])),
    exclude: asList(src[key]?.exclude),
  });
  for (const key of COMPANY_TEXT_KEYS) {
    const { include, exclude } = read(key);
    if (include.length || exclude.length) filters[key] = { include, exclude };
  }
  for (const [key, kind] of Object.entries(COMPANY_LOOKUP_KEYS) as [keyof typeof COMPANY_LOOKUP_KEYS, LookupKind][]) {
    const { include, exclude } = read(key);
    if (!include.length && !exclude.length) continue;
    const allowed = await quickenrichLookup(apiKey, kind);
    const byLower = new Map(allowed.map((a) => [a.toLowerCase().replace(/\s+/g, ' '), a]));
    const fix = (vals: string[]) => vals.flatMap((v) => {
      const m = byLower.get(v.toLowerCase().replace(/\s+/g, ' '));
      if (!m) { dropped.push(`${key}: ${v}`); return []; }
      return [m];
    });
    const inc = fix(include), exc = fix(exclude);
    if (inc.length || exc.length) filters[key] = { include: [...new Set(inc)], exclude: [...new Set(exc)] };
  }
  const tech = await sanitizeTechnology(src, read, dropped);
  if (tech) filters.technology = tech;
  return { filters, dropped };
}

export function hasAnyCompanyFilter(f: CompanyFilters, allowExclusions = false): boolean {
  return Object.values(f).some((filter) => !!(filter?.include?.length || (allowExclusions && filter?.exclude?.length)));
}

export interface CompanyPage extends PeoplePage { creditsUsed: number }

export async function searchCompanies(apiKey: string, filters: CompanyFilters, opts: { perPage: number; cursor?: string | null; page?: number; includeWebsiteMarkdown?: boolean }): Promise<CompanyPage> {
  const body: Record<string, unknown> = { ...filters, per_page: Math.min(100, Math.max(1, opts.perPage)), include_full_text: opts.includeWebsiteMarkdown === true };
  if (opts.cursor) body.cursor = opts.cursor; else body.page = opts.page ?? 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(`${QE_BASE}/companies/company-finder`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const ra = Number(res.headers.get('retry-after'));
    throw new QuickenrichHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : null, (await res.text()).slice(0, 300));
  }
  const json = await res.json();
  if (json?.success === false) throw new QuickenrichHttpError(json?.code ?? 400, null, String(json?.message ?? 'search failed'));
  const data = Array.isArray(json?.data) ? json.data : json?.data ? [json.data] : [];
  return {
    rows: data.map(normalizeCompany),
    total: typeof json?.meta?.total === 'number' ? json.meta.total : null,
    nextCursor: json?.meta?.next_cursor ?? null,
    hasMore: !!json?.meta?.has_more,
    creditsUsed: Number(json?.meta?.credits_used ?? 0) || 0,
  };
}

/** Company rows use the same key names as people rows where they mean the same thing (company_url, company_phone…). */
export function normalizeCompany(c: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const rename: Record<string, string> = { url: 'company_url', phone: 'company_phone', linkedin_url: 'company_linkedin', home_page_text_snippet: 'website_text', home_page_text: 'website_markdown', bio_li_snippet: 'linkedin_description' };
  for (const [k, v] of Object.entries(c ?? {})) {
    if (k === 'final_email_domain') continue;
    const key = rename[k] ?? k;
    if (v === 'N/A' || v === 'Not Available' || v === '' || v === undefined || (Array.isArray(v) && !v.length)) out[key] = null;
    else out[key] = Array.isArray(v) ? v.join(', ') : v;
  }
  if (typeof out.company_url === 'string') out.company_url = out.company_url.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  return out;
}

export function companyDedupeKey(c: Record<string, unknown>): string | null {
  return c.company_url ? `dom:${String(c.company_url).toLowerCase()}` : c.company_name ? `name:${String(c.company_name).toLowerCase()}` : null;
}

export const COMPANY_FIELDS: Array<{ key: string; name: string; type: ColType; width?: number; hidden?: boolean }> = [
  { key: 'company_name', name: 'Company', type: 'text', width: 220 },
  { key: 'company_url', name: 'Domain', type: 'url', width: 180 },
  { key: 'industry', name: 'Industry', type: 'text', width: 200 },
  { key: 'employee_count', name: 'Employees', type: 'text', width: 120 },
  { key: 'revenue', name: 'Revenue', type: 'text', width: 150 },
  { key: 'city', name: 'City', type: 'text', width: 130 },
  { key: 'country_code', name: 'Country', type: 'text', width: 90 },
  { key: 'company_linkedin', name: 'Company LinkedIn', type: 'url', width: 180 },
  { key: 'company_phone', name: 'Company phone', type: 'phone', width: 150 },
  { key: 'home_page_email', name: 'Company email', type: 'email', width: 200 },
  { key: 'services', name: 'Services', type: 'text', width: 220 },
  { key: 'service_count', name: 'Service count', type: 'number', width: 110, hidden: true },
  { key: 'website_text', name: 'Website text', type: 'text', width: 240, hidden: true },
  { key: 'linkedin_description', name: 'LinkedIn description', type: 'text', width: 240, hidden: true },
  { key: 'email_domain', name: 'Email domain', type: 'text', width: 160, hidden: true },
  { key: 'region_code', name: 'Region', type: 'text', width: 90, hidden: true },
];

export function companyColumnRows(listId: string, organizationId: string, includeWebsiteMarkdown = false) {
  const fields = includeWebsiteMarkdown
    ? [...COMPANY_FIELDS, { key: 'website_markdown', name: 'Website Markdown', type: 'text' as const, width: 240, hidden: false }]
    : COMPANY_FIELDS;
  return fields.map((f, i) => ({
    list_id: listId, organization_id: organizationId, key: f.key, name: f.name, type: f.type,
    width: f.width ?? 150, hidden: !!f.hidden, position: i, config: { source: 'quickenrich' },
  }));
}
