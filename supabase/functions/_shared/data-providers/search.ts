/**
 * Table sources on any provider: find people or companies with QuickEnrich, GetLeads or BlitzAPI.
 *
 * ACA's filter language is the one Tables already speak (QuickEnrich's names and lookup values,
 * see _shared/data-tables.ts). Each provider gets a translator from those filters to its own
 * request body, and a normalizer that maps its rows back to the same row keys (full_name, title,
 * company_name, company_url, employee_linkedin…), so a table looks the same whatever filled it.
 *
 * A filter a provider can't apply is reported in `dropped`. Previews show it; bulk builds refuse to
 * run with dropped filters, so a search never quietly widens and spends credits on the wrong people.
 *
 * MoltSets search is left out on purpose: its search quota locks the account for days when spent.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import {
  type CompanyFilters, type IncludeExclude, type PeopleFilters, QuickenrichHttpError, quickenrichKey, searchCompanies, searchPeople, UserFacingError,
} from '../data-tables.ts';
import { decryptApiKey } from '../unipile-client.ts';
import { getleadsRequest, GetleadsHttpError } from '../enrichment/getleads.ts';
import { BLITZAPI_BASE, BlitzapiHttpError } from '../enrichment/blitzapi.ts';
import { DATA_PROVIDERS } from './registry.ts';

export type SearchKind = 'people' | 'companies';
export const SEARCH_PROVIDERS = ['quickenrich', 'getleads', 'blitzapi'] as const;
export type SearchProvider = (typeof SEARCH_PROVIDERS)[number];
type AnyFilters = PeopleFilters | CompanyFilters;

export interface SourcePage {
  rows: Record<string, unknown>[];
  total: number | null;
  nextCursor: string | null;
  hasMore: boolean;
  creditsUsed: number;
  dropped: string[];
}

export const isSearchProvider = (p: unknown): p is SearchProvider => SEARCH_PROVIDERS.includes(p as SearchProvider);

/** import-job source name, e.g. getleads_people. */
export const jobSource = (provider: SearchProvider, kind: SearchKind) => `${provider}_${kind}`;
export function parseJobSource(source: string): { provider: SearchProvider; kind: SearchKind } {
  const m = /^(quickenrich|getleads|blitzapi)_(people|companies)$/.exec(source);
  if (!m) throw new Error(`Unknown import source "${source}"`);
  return { provider: m[1] as SearchProvider, kind: m[2] as SearchKind };
}

// ─── Keys ─────────────────────────────────────────────────────────────────────

async function orgKey(supabase: SupabaseClient, organizationId: string, provider: string): Promise<string | null> {
  const { data } = await supabase.from('api_keys').select('key_encrypted, is_valid')
    .eq('organization_id', organizationId).eq('provider', provider).eq('is_valid', true)
    .order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!data?.key_encrypted) return null;
  return await decryptApiKey(data.key_encrypted, Deno.env.get('ENCRYPTION_KEY')!);
}

/** Which search providers this org has a working key for, in Auto order. */
export async function connectedSearchProviders(supabase: SupabaseClient, organizationId: string): Promise<SearchProvider[]> {
  const { data } = await supabase.from('api_keys').select('provider')
    .eq('organization_id', organizationId).eq('is_valid', true).in('provider', [...SEARCH_PROVIDERS]);
  const have = new Set((data ?? []).map((k: any) => k.provider));
  return SEARCH_PROVIDERS.filter((p) => have.has(p));
}

/**
 * The provider a search runs on. "auto" (or nothing) picks QuickEnrich first (people search is
 * free), then GetLeads (free counts), then BlitzAPI.
 */
export async function resolveSearchProvider(supabase: SupabaseClient, organizationId: string, requested: unknown): Promise<{ provider: SearchProvider; apiKey: string }> {
  const connected = await connectedSearchProviders(supabase, organizationId);
  const want = typeof requested === 'string' && requested !== 'auto' ? requested : null;
  if (want && !isSearchProvider(want)) throw new UserFacingError(`${want} can't search for a table.`, 'PROVIDER_ERROR');
  const provider = want ?? connected[0];
  if (!provider || !connected.includes(provider as SearchProvider)) {
    const label = provider ? DATA_PROVIDERS[provider]?.label ?? provider : null;
    throw new UserFacingError(label
      ? `${label} isn't connected. Add its API key in Settings > Integrations.`
      : 'Connect QuickEnrich, GetLeads or BlitzAPI in Settings > Integrations to search for people and companies.', 'NO_KEY');
  }
  const apiKey = provider === 'quickenrich' ? await quickenrichKey(supabase, organizationId) : await orgKey(supabase, organizationId, provider);
  if (!apiKey) throw new UserFacingError(`${DATA_PROVIDERS[provider].label} isn't connected.`, 'NO_KEY');
  return { provider: provider as SearchProvider, apiKey };
}

/**
 * The key used to read filter vocabularies (industries, ranges, countries). Those lookups are free
 * on QuickEnrich, so an org that searches on GetLeads or BlitzAPI alone uses ACA's platform key.
 */
export async function vocabularyKey(supabase: SupabaseClient, organizationId: string): Promise<string> {
  try {
    return await quickenrichKey(supabase, organizationId);
  } catch {
    const platform = Deno.env.get('QUICKENRICH_PLATFORM_KEY');
    if (platform) return platform;
    throw new UserFacingError('Connect QuickEnrich, GetLeads or BlitzAPI in Settings > Integrations to search for people and companies.', 'NO_KEY');
  }
}

// ─── Value mapping ────────────────────────────────────────────────────────────

const inc = (f: IncludeExclude | undefined) => f?.include ?? [];
const exc = (f: IncludeExclude | undefined) => f?.exclude ?? [];

/** "100 - 249" → [100, 249]; "< 5" → [0, 4]; ">10000" → [10000, ∞]; "500k - 1 Million" → [500e3, 1e6]. */
export function parseRange(label: string): [number, number] | null {
  const num = (s: string) => {
    const m = /([\d.,]+)\s*(k|thousand|m|million|b|billion)?/i.exec(s);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    const unit = (m[2] ?? '').toLowerCase();
    return n * (unit.startsWith('b') ? 1e9 : unit.startsWith('m') ? 1e6 : unit === 'k' || unit === 'thousand' ? 1e3 : 1);
  };
  const t = label.trim();
  if (/^not available$/i.test(t)) return null;
  if (t.startsWith('<')) { const n = num(t); return n == null ? null : [0, n - 1]; }
  if (t.startsWith('>') || t.endsWith('+')) { const n = num(t); return n == null ? null : [n, Number.POSITIVE_INFINITY]; }
  const parts = t.split(/\s+(?:-|to)\s+|\s*-\s*/);
  if (parts.length === 2) {
    // "1 - 2.5 Million": the unit on the right applies to both sides.
    const unit = /(k|thousand|million|billion|m|b)\s*$/i.exec(parts[1])?.[1] ?? '';
    const lo = num(/[a-z]/i.test(parts[0]) ? parts[0] : `${parts[0]} ${unit}`), hi = num(parts[1]);
    return lo == null || hi == null ? null : [lo, hi];
  }
  return null;
}

// Strict: ranges that only touch at a boundary ("1 - 10 Million" and "$10M to <$50M") don't count.
const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
/** Provider bands that overlap any of the chosen ranges. */
function bandsFor(chosen: string[], bands: string[], parse: (b: string) => [number, number] | null): string[] {
  const ranges = chosen.map(parseRange).filter(Boolean) as [number, number][];
  return bands.filter((b) => { const r = parse(b); return r && ranges.some((x) => overlaps(x, r)); });
}
/** min/max spanning all chosen ranges (0 = open, as BlitzAPI and GetLeads read it). */
function span(chosen: string[]): { min: number; max: number } | null {
  const ranges = chosen.map(parseRange).filter(Boolean) as [number, number][];
  if (!ranges.length) return null;
  const min = Math.min(...ranges.map((r) => r[0])), max = Math.max(...ranges.map((r) => r[1]));
  return { min, max: Number.isFinite(max) ? max : 0 };
}

const countryName = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return (code: string) => { try { return names.of(code.toUpperCase()) ?? code; } catch { return code; } };
})();

const US_STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

const bareDomain = (d: string) => d.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

/** Names of filters that are set, for the "can't apply" list. */
function setKeys(f: Record<string, any>): string[] {
  return Object.entries(f).filter(([, v]) => v === true || (v && (v.include?.length || v.exclude?.length))).map(([k]) => k);
}

// ─── GetLeads ─────────────────────────────────────────────────────────────────

const GL_SIZES = ['1 to 10', '11 to 50', '51 to 200', '201 to 500', '501 to 1000', '1001 to 5000', '5001 to 10000', '10001+'];
const GL_REVENUE = ['<$1M', '$1M to <$10M', '$10M to <$50M', '$50M to <$100M', '$100M to <$1B', '$1B+'];
const glRevenueRange = (b: string): [number, number] | null => {
  if (b === '<$1M') return [0, 1e6 - 1];
  if (b === '$1B+') return [1e9, Number.POSITIVE_INFINITY];
  const m = /^\$(\d+)([MB]) to <\$(\d+)([MB])$/.exec(b);
  if (!m) return null;
  const v = (n: string, u: string) => Number(n) * (u === 'B' ? 1e9 : 1e6);
  return [v(m[1], m[2]), v(m[3], m[4]) - 1];
};

const glIndustryCache: { at: number; values: string[] } = { at: 0, values: [] };
async function glIndustries(apiKey: string): Promise<string[]> {
  if (Date.now() - glIndustryCache.at < 6 * 3600_000 && glIndustryCache.values.length) return glIndustryCache.values;
  const r = await getleadsRequest(apiKey, 'GET', '/api/v1/contacts/filter-values?field=industries');
  glIndustryCache.values = Array.isArray(r?.values) ? r.values.map(String) : [];
  glIndustryCache.at = Date.now();
  return glIndustryCache.values;
}

/** Translate ACA filters into a GetLeads contacts/companies search body. */
export async function getleadsBody(apiKey: string, kind: SearchKind, f: AnyFilters): Promise<{ body: Record<string, unknown>; dropped: string[] }> {
  const src = f as Record<string, IncludeExclude & any>;
  const body: Record<string, unknown> = {};
  const used = new Set<string>();
  const dropped: string[] = [];
  const take = (key: string, apply: () => void) => { if (src[key]) { apply(); used.add(key); } };
  // GetLeads has no exclude form for these; an exclude must not be silently ignored.
  const includeOnly = (key: string, apply: (vals: string[]) => void) => {
    if (!src[key]) return;
    used.add(key);
    if (inc(src[key]).length) apply(inc(src[key]));
    if (exc(src[key]).length) dropped.push(`${key} (exclude)`);
  };

  const industryKey = kind === 'people' ? 'industry_linkedin' : 'industry';
  if (src[industryKey]) {
    used.add(industryKey);
    const allowed = await glIndustries(apiKey).catch(() => [] as string[]);
    const byLower = new Map(allowed.map((a) => [a.toLowerCase(), a]));
    const map = (vals: string[]) => vals.flatMap((v) => {
      const m = byLower.get(v.toLowerCase());
      if (!m && allowed.length) { dropped.push(`industry: ${v}`); return []; }
      return [m ?? v];
    });
    const i = map(inc(src[industryKey])), e = map(exc(src[industryKey]));
    if (i.length) body.industries = i;
    if (e.length) body.exclude_industries = e;
  }
  take('number_of_employees', () => {
    const bands = bandsFor(inc(src.number_of_employees), GL_SIZES, (b) => parseRange(b.replace(' to ', ' - ')));
    if (bands.length) body.company_size = bands; else dropped.push('number_of_employees');
  });
  take('revenue', () => {
    const bands = bandsFor(inc(src.revenue), GL_REVENUE, glRevenueRange);
    if (bands.length) body.revenue = bands; else dropped.push('revenue');
  });
  // Technologies: substring match on GetLeads' tech stack; QuickEnrich's exact names work as-is.
  includeOnly('technology', (v) => { body.technologies = v; });
  includeOnly('company_name', (v) => { body.company_name = v[0]; v.slice(1).forEach((n) => dropped.push(`company_name: ${n}`)); });
  const description = [...inc(src.services), ...inc(src.bio_li), ...inc(src.home_page_text)];
  if (description.length) { body.company_description = description[0]; ['services', 'bio_li', 'home_page_text'].forEach((k) => src[k] && used.add(k)); }
  const countries = inc(src.country_code).map(countryName), notCountries = exc(src.country_code).map(countryName);
  if (src.country_code) used.add('country_code');

  if (kind === 'people') {
    take('title', () => {
      if (inc(src.title).length) body.job_titles = inc(src.title);
      if (exc(src.title).length) body.exclude_job_titles = exc(src.title);
    });
    take('company_url', () => {
      if (inc(src.company_url).length) body.domains = inc(src.company_url).map(bareDomain);
      if (exc(src.company_url).length) body.exclude_domains = exc(src.company_url).map(bareDomain);
    });
    if (countries.length) body.countries = countries;
    if (notCountries.length) body.exclude_countries = notCountries;
    // Person state; GetLeads matches full names only ("California", not "CA").
    includeOnly('region_code', (v) => { body.states = v.map((c) => US_STATES[c.toUpperCase()] ?? c); });
    includeOnly('city', (v) => { body.cities = v; });
    if (src.has_email === true) { body.require_email = true; used.add('has_email'); }
    if (src.has_phone === true) { body.require_phone = true; used.add('has_phone'); }
  } else {
    if (countries.length) body.headquarters_countries = countries;
    if (notCountries.length) body.exclude_headquarters_countries = notCountries;
    includeOnly('city', (v) => { body.headquarters_cities = v; });
    // No HQ-state filter on GetLeads company search: region_code falls through to dropped.
  }
  // Not on GetLeads search at all: press (no news filter) and hiring_for (job posts are MCP-only).
  for (const k of setKeys(src)) if (!used.has(k)) dropped.push(k);
  return { body, dropped };
}

const first = (v: unknown) => (Array.isArray(v) ? v[0] : typeof v === 'string' ? v.split(',')[0] : v) ?? null;
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' || v === undefined ? null : v]));

export function getleadsPersonRow(c: Record<string, any>): Record<string, unknown> {
  const email = first(c.work_email);
  const phone = first(c.mobile_phone) ?? first(c.direct_dial);
  return clean({
    full_name: c.full_name ?? [c.first_name, c.last_name].filter(Boolean).join(' '),
    first_name: c.first_name, last_name: c.last_name,
    title: c.current_title, headline: c.headline,
    company_name: c.co_name ?? c.current_company_name,
    company_url: c.org_domain ? bareDomain(String(c.org_domain)) : null,
    industry: c.current_company_industry, employee_count: c.employee_count_range, revenue: c.org_revenue_range,
    city: c.contact_city, region_code: c.contact_state, country_code: c.contact_country,
    employee_linkedin: c.linkedin_url, company_linked: c.current_company_linkedin_url,
    seniority: c.current_seniority, department: c.current_function,
    email, email_status: c.email_status, phone,
    has_email: !!email, has_phone: !!phone,
  });
}

export function getleadsCompanyRow(c: Record<string, any>): Record<string, unknown> {
  return clean({
    company_name: c.co_name ?? c.company_name,
    company_url: c.org_domain ? bareDomain(String(c.org_domain)) : c.co_website ? bareDomain(String(c.co_website)) : null,
    industry: c.current_company_industry, employee_count: c.employee_count_range, revenue: c.org_revenue_range,
    city: c.company_hq_city, country_code: c.company_hq_country, company_linkedin: c.current_company_linkedin_url,
    linkedin_description: c.co_description, founded_year: c.co_founded, technologies: Array.isArray(c.company_technologies) ? c.company_technologies.join(', ') : c.company_technologies,
  });
}

async function getleadsSearch(apiKey: string, kind: SearchKind, filters: AnyFilters, perPage: number, cursor: string | null, maxPerCompany?: number): Promise<SourcePage> {
  const { body, dropped } = await getleadsBody(apiKey, kind, filters);
  if (!Object.keys(body).length) throw new UserFacingError(`GetLeads can't apply these filters (${dropped.join(', ')}).`, 'NO_FILTERS');
  const offset = cursor ? Number(cursor) || 0 : 0;
  const r = await getleadsRequest(apiKey, 'POST', kind === 'companies' ? '/api/v1/companies/search' : '/api/v1/contacts/search',
    { ...body, limit: Math.min(5000, Math.max(1, perPage)), offset, ...(kind === 'people' && maxPerCompany ? { max_per_company: maxPerCompany } : {}) });
  const items: any[] = (kind === 'companies' ? r?.companies : r?.contacts) ?? [];
  return {
    rows: items.map(kind === 'companies' ? getleadsCompanyRow : getleadsPersonRow),
    total: typeof r?.total_available === 'number' ? r.total_available : null,
    nextCursor: r?.has_more ? String(r.next_offset ?? offset + items.length) : null,
    hasMore: !!r?.has_more,
    creditsUsed: Number(r?.query_credits_used ?? items.length) || 0,
    dropped,
  };
}

async function getleadsCount(apiKey: string, kind: SearchKind, filters: AnyFilters): Promise<{ total: number | null; dropped: string[] }> {
  const { body, dropped } = await getleadsBody(apiKey, kind, filters);
  if (!Object.keys(body).length) return { total: 0, dropped };
  const r = await getleadsRequest(apiKey, 'POST', kind === 'companies' ? '/api/v1/companies/search/count' : '/api/v1/contacts/search/count', body);
  return { total: typeof r?.total_matching === 'number' ? r.total_matching : null, dropped };
}

// ─── BlitzAPI ─────────────────────────────────────────────────────────────────

const BZ_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5001-10000', '10001+'];

async function blitzSearchPost(apiKey: string, path: string, body: Record<string, unknown>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${BLITZAPI_BASE}${path}`, {
      method: 'POST', headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), signal: controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* gateway page */ }
    if (!res.ok) {
      const ra = Number(res.headers.get('retry-after'));
      const detail = data?.errors?.length ? data.errors.map((e: any) => `${e.field}: ${e.message}`).join('; ') : String(data?.message ?? text);
      throw new BlitzapiHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : null, detail.slice(0, 300));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Translate ACA filters into a BlitzAPI people/companies search body. */
export function blitzBody(kind: SearchKind, f: AnyFilters): { body: Record<string, unknown>; dropped: string[]; endpoint: string } {
  const src = f as Record<string, IncludeExclude & any>;
  const company: Record<string, unknown> = {};
  const people: Record<string, unknown> = {};
  const hq: Record<string, unknown> = {};
  const used = new Set<string>();
  const ie = (v: IncludeExclude) => ({ ...(inc(v).length ? { include: inc(v) } : {}), ...(exc(v).length ? { exclude: exc(v) } : {}) });

  const industryKey = kind === 'people' ? 'industry_linkedin' : 'industry';
  if (src[industryKey]) { company.industry = ie(src[industryKey]); used.add(industryKey); }
  if (src.number_of_employees) {
    const bands = bandsFor(inc(src.number_of_employees), BZ_SIZES, (b) => parseRange(b.replace('-', ' - ')));
    if (bands.length) { company.employee_range = bands; used.add('number_of_employees'); }
  }
  if (src.revenue) {
    const s = span(inc(src.revenue));
    if (s) { company.revenue = s; used.add('revenue'); }
  }
  if (src.company_name) { company.name = ie(src.company_name); used.add('company_name'); }
  // In the news: BlitzAPI has funding data but no news feed. "Funding/Financing" becomes a last
  // round since 1 January of last year (last_funding_year works by calendar year only; max 0 means
  // no upper limit). Every other press type (M&A, New Hire, IPO…) can't be applied.
  const pressDropped: string[] = [];
  if (src.press) {
    for (const v of inc(src.press)) {
      if (/^funding/i.test(v)) company.last_funding_year = { min: new Date().getUTCFullYear() - 1, max: 0 };
      else pressDropped.push(`press: ${v}`);
    }
    if (exc(src.press).length) pressDropped.push('press (exclude)');
    used.add('press');
  }
  const keywords = [...inc(src.services), ...inc(src.bio_li), ...inc(src.home_page_text)];
  if (keywords.length) { company.keywords = { include: keywords }; ['services', 'bio_li', 'home_page_text'].forEach((k) => src[k] && used.add(k)); }

  if (kind === 'people') {
    const location: Record<string, unknown> = {};
    if (src.title) { people.job_title = ie(src.title); used.add('title'); }
    if (src.country_code) { location.country_code = ie(src.country_code); used.add('country_code'); }
    if (src.city) { location.city = ie(src.city); used.add('city'); }
    if (Object.keys(location).length) people.location = location;
    // Person state isn't a BlitzAPI filter; a US state means the company's HQ state.
    if (src.region_code) { hq.state = { include: inc(src.region_code).map((c: string) => US_STATES[c.toUpperCase()] ?? c) }; used.add('region_code'); }
  } else {
    if (src.country_code) { hq.country_code = ie(src.country_code); used.add('country_code'); }
    if (src.city) { hq.city = ie(src.city); used.add('city'); }
    if (src.region_code) { hq.state = { include: inc(src.region_code).map((c: string) => US_STATES[c.toUpperCase()] ?? c) }; used.add('region_code'); }
  }
  if (Object.keys(hq).length) company.hq = hq;

  // Hiring for: companies only, through TAM By Jobs (distinct companies with matching job posts in
  // the last 90 days, like QuickEnrich's 3 months). Its company filter is narrower than search's.
  if (kind === 'companies' && src.hiring_for && inc(src.hiring_for).length) {
    used.add('hiring_for');
    const jobsCompany: Record<string, unknown> = {};
    if (company.industry) jobsCompany.industry = company.industry;
    if (company.employee_range) jobsCompany.size = { include: company.employee_range };
    if (company.keywords) jobsCompany.keywords = company.keywords;
    if (company.hq) jobsCompany.hq = company.hq;
    if (company.name) used.delete('company_name');
    if (company.revenue) used.delete('revenue');
    if (company.last_funding_year) used.delete('press');
    const dropped = [...setKeys(src).filter((k) => !used.has(k)), ...(used.has('press') ? pressDropped : [])];
    if (exc(src.hiring_for).length) dropped.push('hiring_for (exclude)');
    const body: Record<string, unknown> = {
      job: { title: { include: inc(src.hiring_for) }, date_posted: { last_days: 90 } },
      ...(Object.keys(jobsCompany).length ? { company: jobsCompany } : {}),
    };
    return { body, dropped, endpoint: '/v2/company/tam-by-jobs' };
  }

  const dropped = [...setKeys(src).filter((k) => !used.has(k)), ...pressDropped];
  const body: Record<string, unknown> = {};
  if (Object.keys(company).length) body.company = company;
  if (kind === 'people' && Object.keys(people).length) body.people = people;
  return { body, dropped, endpoint: kind === 'companies' ? '/v2/search/companies' : '/v2/search/people' };
}

export function blitzPersonRow(p: Record<string, any>): Record<string, unknown> {
  const job = Array.isArray(p.experiences) ? p.experiences.find((e: any) => e?.job_is_current) ?? p.experiences[0] ?? {} : {};
  return clean({
    full_name: p.full_name ?? [p.first_name, p.last_name].filter(Boolean).join(' '),
    first_name: p.first_name, last_name: p.last_name,
    title: job.job_title, headline: p.headline,
    company_name: job.company_name,
    company_url: job.company_domain ? bareDomain(String(job.company_domain)) : null,
    city: p.location?.city, region_code: p.location?.state_code, country_code: p.location?.country_code,
    employee_linkedin: p.linkedin_url, company_linked: job.company_linkedin_url,
    connections: p.connections_count,
  });
}

export function blitzCompanyRow(c: Record<string, any>): Record<string, unknown> {
  return clean({
    company_name: c.name,
    company_url: c.domain ? bareDomain(String(c.domain)) : c.website ? bareDomain(String(c.website)) : null,
    industry: c.industry, employee_count: c.size, revenue: c.revenue_range,
    city: c.hq?.city, region_code: c.hq?.state, country_code: c.hq?.country_code,
    company_linkedin: c.linkedin_url, linkedin_description: c.about, founded_year: c.founded_year,
    employees_on_linkedin: c.employees_on_linkedin,
  });
}

async function blitzSearch(apiKey: string, kind: SearchKind, filters: AnyFilters, perPage: number, cursor: string | null): Promise<SourcePage> {
  const { body, dropped, endpoint } = blitzBody(kind, filters);
  if (!Object.keys(body).length) throw new UserFacingError(`BlitzAPI can't apply these filters (${dropped.join(', ')}).`, 'NO_FILTERS');
  // Pages are up to 50 on every plan (more on some; 50 is safe everywhere).
  const r = await blitzSearchPost(apiKey, endpoint, { ...body, max_results: Math.min(50, Math.max(1, perPage)), cursor: cursor ?? null });
  const items: any[] = Array.isArray(r?.results) ? r.results : [];
  const byJobs = endpoint.endsWith('tam-by-jobs');
  return {
    // TAM By Jobs wraps each company: { company, matched_jobs }. It reports no total.
    rows: byJobs
      ? items.map((it) => ({ ...blitzCompanyRow(it?.company ?? {}), hiring_jobs: it?.matched_jobs ?? null }))
      : items.map(kind === 'companies' ? blitzCompanyRow : blitzPersonRow),
    total: typeof r?.total_results === 'number' ? r.total_results : null,
    nextCursor: r?.cursor ?? null,
    hasMore: !!r?.cursor,
    creditsUsed: Number(r?.fair_usage?.records_used ?? items.length) || 0,
    dropped,
  };
}

// ─── One entry point ──────────────────────────────────────────────────────────

/** One page of a table source on any provider, rows in Tables' shape. */
export async function sourceSearch(
  provider: SearchProvider, apiKey: string, kind: SearchKind, filters: AnyFilters,
  opts: { perPage: number; cursor?: string | null; maxPerCompany?: number; includeWebsiteMarkdown?: boolean },
): Promise<SourcePage> {
  const cursor = opts.cursor ?? null;
  if (provider === 'getleads') return getleadsSearch(apiKey, kind, filters, opts.perPage, cursor, opts.maxPerCompany);
  if (provider === 'blitzapi') return blitzSearch(apiKey, kind, filters, opts.perPage, cursor);
  const qeOpts = { perPage: opts.perPage, ...(cursor ? { cursor } : { page: 1 }) };
  const page = kind === 'companies'
    ? await searchCompanies(apiKey, filters as CompanyFilters, { ...qeOpts, includeWebsiteMarkdown: opts.includeWebsiteMarkdown })
    : await searchPeople(apiKey, filters as PeopleFilters, qeOpts);
  return { rows: page.rows, total: page.total, nextCursor: page.hasMore ? page.nextCursor : null, hasMore: page.hasMore, creditsUsed: (page as { creditsUsed?: number }).creditsUsed ?? 0, dropped: [] };
}

/**
 * How many match, as cheaply as each provider allows: GetLeads counts are free; QuickEnrich people
 * search is free (company search costs 1 credit for the one row); BlitzAPI bills the 1 row.
 */
/**
 * total is null when the provider reports no count (BlitzAPI's hiring search); any then says
 * whether at least one match came back, so "count unknown" is not mistaken for "no matches".
 */
export async function sourceCount(provider: SearchProvider, apiKey: string, kind: SearchKind, filters: AnyFilters): Promise<{ total: number | null; dropped: string[]; any: boolean }> {
  if (provider === 'getleads') {
    const c = await getleadsCount(apiKey, kind, filters);
    return { ...c, any: (c.total ?? 0) > 0 };
  }
  const page = await sourceSearch(provider, apiKey, kind, filters, { perPage: 1 });
  return { total: page.total, dropped: page.dropped, any: page.rows.length > 0 || (page.total ?? 0) > 0 };
}

/** Status and Retry-After of any search provider's HTTP error (QuickEnrich, GetLeads, BlitzAPI), else null. */
export function providerHttpError(err: unknown): { status: number; retryAfter: number | null; label: string } | null {
  if (err instanceof GetleadsHttpError) return { status: err.status, retryAfter: err.retryAfter, label: 'GetLeads' };
  if (err instanceof BlitzapiHttpError) return { status: err.status, retryAfter: err.retryAfter, label: 'BlitzAPI' };
  if (err instanceof QuickenrichHttpError) return { status: err.status, retryAfter: err.retryAfter, label: 'QuickEnrich' };
  return null;
}

/** A provider error as a sentence for the user, or null if it isn't one. */
export function searchErrorMessage(err: unknown): string | null {
  const label = err instanceof GetleadsHttpError ? 'GetLeads' : err instanceof BlitzapiHttpError ? 'BlitzAPI' : null;
  if (!label) return null;
  const status = (err as GetleadsHttpError | BlitzapiHttpError).status;
  if (status === 429) return `${label} is rate limiting searches. Wait a minute and try again.`;
  if (status === 401 || status === 403) return `${label} rejected your API key. Check it in Settings > Integrations.`;
  if (status === 402) return `${label} says your plan's credits or fair-use limit are used up.`;
  if (status === 400 || status === 422) return `${label} didn't accept this search: ${(err as Error).message.replace(/^\w+ HTTP \d+: /, '')}`;
  return `${label} search failed (HTTP ${status}).`;
}
