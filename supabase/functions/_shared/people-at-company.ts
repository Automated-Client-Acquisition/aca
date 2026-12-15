/**
 * "Find people at company": an enrichment column on a company table (column type 'enrichment',
 * config.kind 'people'), like Clay's Find People at These Companies but as a normal column.
 *
 * For each company row it searches people at that company (domain first, company name as the
 * fallback) with the column's filters, keeps up to per_company, and upserts them as rows of the
 * column's linked people table (config.target_list_id). Each person carries company_row_id (the
 * company row's id) plus any company columns chosen to "bring along". The company cell gets the
 * number of people found, and cell_meta keeps a small sample (names, titles) for the avatars.
 *
 * config: {
 *   kind: 'people', inputs: { domain?, company?, country? }  (column keys of the company table)
 *   titles: string[], exclude_titles: string[], countries: string[], per_company: number,
 *   has_email?: boolean, target_list_id: uuid, carry: { [sourceKey]: targetKey }, auto_run?: boolean
 * }
 *
 * Search runs on QuickEnrich (free people search) or GetLeads; BlitzAPI's people search has no
 * company filter. One provider call per company row, asking for exactly per_company people, so
 * providers that bill per returned row (GetLeads) bill only what lands in the table.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { ensureColumns, peopleColumnRows, personDedupeKey, UserFacingError, type PeopleFilters } from './data-tables.ts';
import { connectedSearchProviders, providerHttpError, resolveSearchProvider, sourceSearch, type SearchProvider } from './data-providers/search.ts';
import { providersWith } from './data-providers/registry.ts';
import type { CellResult, Row } from './table-runners.ts';

export const isPeopleColumn = (col: any) => col?.type === 'enrichment' && col?.config?.kind === 'people';

const MAX_PER_COMPANY = 25;
const SAMPLE = 5;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const normDomain = (v: unknown) => String(v ?? '').trim().toLowerCase()
  .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');

const cleanList = (v: unknown, max = 30) => [...new Set((Array.isArray(v) ? v : [])
  .map((x) => String(x ?? '').trim()).filter(Boolean))].slice(0, max);

export interface PeopleConfig {
  inputs?: { domain?: string; company?: string; country?: string };
  titles?: string[]; exclude_titles?: string[]; countries?: string[];
  per_company?: number; has_email?: boolean;
  target_list_id?: string; carry?: Record<string, string>;
}

export const perCompanyOf = (cfg: PeopleConfig) => Math.min(MAX_PER_COMPANY, Math.max(1, Math.floor(Number(cfg.per_company) || 3)));

/** The people filters for one company: the column's who-to-look-for plus that company's domain (or name). */
export function companyFilters(cfg: PeopleConfig, company: { domain?: string; name?: string; country?: string }): PeopleFilters {
  const titles = cleanList(cfg.titles);
  const exclude = cleanList(cfg.exclude_titles);
  const countries = company.country ? [company.country.toUpperCase()] : cleanList(cfg.countries).map((c) => c.toUpperCase());
  return {
    ...(titles.length || exclude.length ? { title: { include: titles, exclude } } : {}),
    ...(company.domain ? { company_url: { include: [company.domain], exclude: [] } } : { company_name: { include: [company.name ?? ''], exclude: [] } }),
    ...(countries.length ? { country_code: { include: countries, exclude: [] } } : {}),
    ...(cfg.has_email ? { has_email: true } : {}),
  };
}

/** QuickEnrich first (free people search), then GetLeads. BlitzAPI can't search by company. */
export async function peopleSearchProvider(supabase: SupabaseClient, organizationId: string): Promise<{ provider: SearchProvider; apiKey: string }> {
  const capable = (await connectedSearchProviders(supabase, organizationId)).find((p) => p !== 'blitzapi');
  if (!capable) throw new UserFacingError('Connect QuickEnrich or GetLeads in Settings > Integrations to find people at companies.', 'NO_KEY');
  return resolveSearchProvider(supabase, organizationId, capable);
}

/** One company's people, retrying rate limits a few times. */
async function searchCompany(provider: SearchProvider, apiKey: string, filters: PeopleFilters, perCompany: number) {
  let wait = 2000;
  for (let attempt = 0; ; attempt++) {
    try {
      return await sourceSearch(provider, apiKey, 'people', filters, { perPage: perCompany, maxPerCompany: perCompany });
    } catch (e) {
      const http = providerHttpError(e);
      if (http && (http.status === 429 || http.status >= 500) && attempt < 3) {
        await sleep(http.retryAfter ? http.retryAfter * 1000 : wait);
        wait *= 2;
        continue;
      }
      if (http && (http.status === 401 || http.status === 403)) throw new Error(`${http.label} rejected the API key. Check it in Settings > Integrations.`);
      if (http?.status === 402) throw new Error(`${http.label} says your plan's credits are used up.`);
      throw e;
    }
  }
}

export async function makePeopleAtCompany(supabase: SupabaseClient, col: any, organizationId: string) {
  const cfg: PeopleConfig = col.config ?? {};
  if (!cfg.target_list_id) throw new Error('This column has no people table. Edit the column and save it again.');
  const { data: target } = await supabase.from('lead_lists').select('id').eq('id', cfg.target_list_id).eq('organization_id', organizationId).maybeSingle();
  if (!target) throw new Error('The people table for this column was deleted. Edit the column and pick a new one.');
  const { provider, apiKey } = await peopleSearchProvider(supabase, organizationId);
  const perCompany = perCompanyOf(cfg);
  const carry = Object.entries(cfg.carry ?? {});
  const seenKeys = new Set<string>();

  return async (row: Row): Promise<CellResult> => {
    const at = new Date().toISOString();
    const domain = cfg.inputs?.domain ? normDomain(row.data[cfg.inputs.domain]) : '';
    const name = cfg.inputs?.company ? String(row.data[cfg.inputs.company] ?? '').trim() : '';
    const country = cfg.inputs?.country ? String(row.data[cfg.inputs.country] ?? '').trim() : '';
    if (!domain.includes('.') && !name) {
      return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', provider, at, error: 'No company domain or name on this row' } };
    }
    try {
      const page = await searchCompany(provider, apiKey, companyFilters(cfg, { domain: domain.includes('.') ? domain : undefined, name, country: country.length === 2 ? country : undefined }), perCompany);
      // Providers match the domain loosely; keep people whose company domain is this one when they say.
      const people = page.rows.filter((p) => !domain || !p.company_url || normDomain(p.company_url) === domain).slice(0, perCompany);
      if (!people.length) {
        return { value: null, credits: page.creditsUsed, outcome: 'not_found', meta: { status: 'not_found', provider, at, list_id: cfg.target_list_id } };
      }
      const extra: Record<string, unknown> = { company_row_id: row.id };
      for (const [from, to] of carry) extra[to] = row.data[from] ?? null;
      const data = people.map((p) => ({ ...p, ...extra }));
      const fresh = data.filter((d) => Object.keys(d).some((k) => !seenKeys.has(k)));
      if (fresh.length) {
        await ensureColumns(supabase, cfg.target_list_id!, organizationId, fresh);
        for (const d of fresh) for (const k of Object.keys(d)) seenKeys.add(k);
      }
      const payload = data.map((d) => {
        const key = personDedupeKey(d);
        return { list_id: cfg.target_list_id, organization_id: organizationId, data: d, ...(key ? { dedupe_key: key } : {}) };
      });
      const { error } = await supabase.from('list_rows').upsert(payload, { onConflict: 'list_id,dedupe_key', ignoreDuplicates: true });
      if (error) throw new Error(`Saving people failed: ${error.message}`);
      const sample = people.slice(0, SAMPLE).map((p) => ({ name: p.full_name ?? null, title: p.title ?? null }));
      return { value: people.length, credits: page.creditsUsed, outcome: 'found', meta: { status: 'found', provider, at, list_id: cfg.target_list_id, sample } };
    } catch (e) {
      return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', provider, at, error: (e as Error).message } };
    }
  };
}

/** Free preview: one search across the first 50 companies, so the panel can show who matches. */
export async function previewPeople(supabase: SupabaseClient, organizationId: string, listId: string, cfg: PeopleConfig) {
  const domainKey = cfg.inputs?.domain;
  const nameKey = cfg.inputs?.company;
  if (!domainKey && !nameKey) throw new UserFacingError('Map the company domain (or company name) column.', 'NO_INPUT');
  const key = domainKey ?? nameKey!;
  const { count: companies } = await supabase.from('list_rows').select('id', { count: 'exact', head: true })
    .eq('list_id', listId).not(`data->>${key}`, 'is', null);
  const { data: rows, error } = await supabase.from('list_rows').select(`id, v:data->>${key}`)
    .eq('list_id', listId).not(`data->>${key}`, 'is', null).order('id').limit(50);
  if (error) throw error;
  const values = [...new Set((rows ?? []).map((r: any) => (domainKey ? normDomain(r.v) : String(r.v ?? '').trim())).filter((v: string) => (domainKey ? v.includes('.') : !!v)))];
  if (!values.length) return { companies: companies ?? 0, sampled: 0, sample_total: 0, rows: [] };
  const { provider, apiKey } = await peopleSearchProvider(supabase, organizationId);
  const base = companyFilters(cfg, domainKey ? { domain: 'x' } : { name: 'x' });
  const filters: PeopleFilters = domainKey
    ? { ...base, company_url: { include: values, exclude: [] } }
    : { ...base, company_name: { include: values, exclude: [] } };
  const page = await sourceSearch(provider, apiKey, 'people', filters, { perPage: 25 });
  return { companies: companies ?? 0, sampled: values.length, sample_total: page.total, rows: page.rows.slice(0, 8), provider };
}

/**
 * The people table a Find people column writes to: a new one ("People at <table>") or an existing
 * people table. Adds the hidden company_row_id column, a column per company field brought along,
 * and, when asked, ready-mapped Work email / Mobile phone waterfalls that run on new rows.
 */
export async function preparePeopleTable(supabase: SupabaseClient, organizationId: string, args: {
  sourceListId: string; targetListId?: string | null; name?: string; carry: string[]; email: boolean; phone: boolean; userId?: string | null;
}): Promise<{ list_id: string; carry: Record<string, string> }> {
  const { data: source } = await supabase.from('lead_lists').select('id, name').eq('id', args.sourceListId).eq('organization_id', organizationId).maybeSingle();
  if (!source) throw new UserFacingError('Table not found.', 'NOT_FOUND');
  let listId = args.targetListId ?? null;
  if (listId) {
    const { data: t } = await supabase.from('lead_lists').select('id').eq('id', listId).eq('organization_id', organizationId).eq('source_type', 'table').maybeSingle();
    if (!t) throw new UserFacingError('That people table no longer exists.', 'NOT_FOUND');
  } else {
    const name = String(args.name ?? '').trim().slice(0, 120) || `People at ${source.name}`;
    const { data: list, error } = await supabase.from('lead_lists').insert({
      organization_id: organizationId, name, description: `People found at the companies in ${source.name}`.slice(0, 500),
      source_type: 'table', source_config: { kind: 'people', from_table_id: source.id, from_table_name: source.name },
      lead_count: 0, created_by: args.userId ?? null,
    }).select('id').single();
    if (error) throw error;
    listId = list.id as string;
    const { error: colErr } = await supabase.from('list_columns').insert(peopleColumnRows(listId, organizationId));
    if (colErr) throw colErr;
  }

  const { data: existing } = await supabase.from('list_columns').select('key, name, type, config, position').eq('list_id', listId);
  const have = new Map((existing ?? []).map((c: any) => [c.key, c]));
  const names = new Set((existing ?? []).map((c: any) => String(c.name).toLowerCase()));
  let pos = Math.max(-1, ...(existing ?? []).map((c: any) => c.position ?? 0)) + 1;
  const toInsert: any[] = [];
  const add = (c: Record<string, unknown>) => { toInsert.push({ list_id: listId, organization_id: organizationId, width: 170, hidden: false, position: pos++, config: {}, ...c }); names.add(String(c.name).toLowerCase()); };

  if (!have.has('company_row_id')) add({ key: 'company_row_id', name: 'Company row', type: 'number', hidden: true, width: 110 });

  const { data: srcCols } = await supabase.from('list_columns').select('key, name, type').eq('list_id', args.sourceListId);
  const srcByKey = new Map((srcCols ?? []).map((c: any) => [c.key, c]));
  const carry: Record<string, string> = {};
  for (const k of args.carry.slice(0, 20)) {
    const src = srcByKey.get(k);
    if (!src) continue;
    const to = `co_${k}`.slice(0, 60);
    carry[k] = to;
    if (have.has(to)) continue;
    const plain = ['text', 'number', 'url', 'email', 'phone', 'boolean'].includes(src.type) ? src.type : 'text';
    add({ key: to, name: names.has(String(src.name).toLowerCase()) ? `Company ${src.name}` : src.name, type: plain, config: { from_table_id: args.sourceListId, from_key: k } });
  }

  // Same default order as the Add enrichment panel (src/lib/data-providers.ts DEFAULT_WATERFALL_ORDER).
  const ORDER = ['quickenrich', 'getleads', 'blitzapi', 'prospeo', 'moltsets', 'hunter', 'apollo'];
  const ordered = (cap: 'email' | 'phone') => providersWith(cap).map((p) => p.id as string)
    .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const inputs = { first_name: 'first_name', last_name: 'last_name', full_name: 'full_name', company_domain: 'company_url', company_name: 'company_name', linkedin_url: 'employee_linkedin' };
  const hasWaterfall = (kind: string) => (existing ?? []).some((c: any) => c.type === 'waterfall' && c.config?.kind === kind) || toInsert.some((c) => c.type === 'waterfall' && c.config?.kind === kind);
  if (args.email && !hasWaterfall('email')) {
    add({ key: 'work_email', name: 'Work email', type: 'waterfall', width: 220, config: { kind: 'email', providers: ordered('email'), inputs, auto_run: true, auto_run_from_start: true } });
  }
  if (args.phone && !hasWaterfall('phone')) {
    add({ key: 'mobile_phone', name: 'Mobile phone', type: 'waterfall', width: 170, config: { kind: 'phone', providers: ordered('phone'), inputs, auto_run: true, auto_run_from_start: true } });
  }
  if (toInsert.length) {
    const { error } = await supabase.from('list_columns').upsert(toInsert, { onConflict: 'list_id,key', ignoreDuplicates: true });
    if (error) throw error;
  }
  return { list_id: listId!, carry };
}
