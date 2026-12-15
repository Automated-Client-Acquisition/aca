/**
 * AI search for data tables: type what you want, get people from QuickEnrich.
 *
 * Every action takes kind: 'people' (default) | 'companies'.
 * POST { organization_id, action: 'lookups' }                   → exact values for the filter pickers.
 *      { organization_id, action: 'technologies', q }           → technology names matching q (tech-stack picker).
 * POST { organization_id, action: 'parse',   prompt, filters? }  → Claude turns the prompt (and any
 *                                                                current filters, for refinements)
 *                                                                into QuickEnrich filters, then previews.
 *      { organization_id, action: 'preview', filters }          → preview edited filters (free search).
 *      { organization_id, action: 'build',   filters, name?, prompt?, max_rows? }
 *                                                              → create a table and start a background
 *                                                                import of every match (up to max_rows).
 * → { success: true, ... } | { success: false, error, code? }
 * User-fixable problems return 200 with success: false (supabase-js drops non-2xx bodies).
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { authenticateRequest, AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { resolveApiKey } from '../_shared/resolve-api-key.ts';
import { decryptApiKey as decryptLlmKey, llmChatCompletion } from '../_shared/llm-client.ts';
import {
  companyColumnRows, companyDedupeKey, CompanyFilters, ensureColumns, hasAnyCompanyFilter, personDedupeKey, hasAnyFilter, peopleColumnRows, PeopleFilters,
  quickenrichLookup, QuickenrichHttpError, searchTechnologies, sanitizeCompanyFilters, sanitizePeopleFilters, UserFacingError,
} from '../_shared/data-tables.ts';
import {
  connectedSearchProviders, jobSource, resolveSearchProvider, searchErrorMessage, sourceCount, sourceSearch, vocabularyKey, type SearchProvider,
} from '../_shared/data-providers/search.ts';
import { DATA_PROVIDERS } from '../_shared/data-providers/registry.ts';

type Kind = 'people' | 'companies';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const MODEL = 'anthropic/claude-sonnet-4.5';
const PREVIEW_SIZE = 25;
const MAX_ROWS_CAP = 2_000_000;

async function promptToFilters(supabase: any, organizationId: string, qeKey: string, prompt: string, current: Record<string, unknown> | null, kind: Kind = 'people') {
  const key = await resolveApiKey(supabase, organizationId, 'openrouter');
  if (!key) throw new UserFacingError('AI search needs an OpenRouter API key. Add it in Settings > Integrations.', 'MISSING_API_KEY');
  const openRouterApiKey = await decryptLlmKey(key.key_encrypted);
  const [industries, sizes, revenues, countries, press, regions] = await Promise.all([
    quickenrichLookup(qeKey, 'industries'), quickenrichLookup(qeKey, 'employee-ranges'),
    quickenrichLookup(qeKey, 'revenue-ranges'), quickenrichLookup(qeKey, 'country-codes'),
    quickenrichLookup(qeKey, 'press'), quickenrichLookup(qeKey, 'region-codes'),
  ]);
  const signals = signalLines(press, regions);
  const system = kind === 'companies' ? companySystem(industries, sizes, revenues, countries, !!current, signals) : `You turn a request for B2B prospects into filters for the QuickEnrich people search.
Return only a JSON object with this shape (omit filters you don't need):
{
  "name": "2 to 6 word table name",
  "summary": "one short sentence saying who this finds",
  "filters": {
    "title": {"include": [...], "exclude": [...]},          // job titles, free text, each one a title people really use (e.g. "Head of Sales", "VP Sales", "Sales Director")
    "industry_linkedin": {"include": [...], "exclude": [...]}, // ONLY exact values from INDUSTRIES
    "number_of_employees": {"include": [...], "exclude": []}, // ONLY exact values from SIZES
    "revenue": {"include": [...], "exclude": []},             // ONLY exact values from REVENUES
    "country_code": {"include": [...], "exclude": []},        // ONLY ISO codes from COUNTRIES (UK is GB)
    "city": {"include": [...], "exclude": []},
    "company_name": {"include": [...], "exclude": []},
    "company_url": {"include": [...], "exclude": []},         // bare domains
    "bio_li": {"include": [...], "exclude": []},              // keywords in the company's LinkedIn description
${signals.fields}
    "has_email": true                                          // only when the user wants people with an email
  }
}
Rules: values inside one filter are ORed, different filters are ANDed. Expand a role into the 3 to 8 title
variants people actually use. A size like "50 to 500" maps to every SIZES bucket that overlaps it.
Pick every industry that fits, not just one. Never invent values for the lookup filters.
${signals.rules}
${current ? 'The user is refining an existing search. Start from CURRENT and apply only the change they ask for.' : ''}

INDUSTRIES: ${industries.join(' | ')}
SIZES: ${sizes.join(' | ')}
REVENUES: ${revenues.join(' | ')}
COUNTRIES: ${countries.join(' ')}
${signals.lists}`;
  const user = current ? `CURRENT: ${JSON.stringify(current)}\n\nCHANGE: ${prompt}` : prompt;
  const res = await llmChatCompletion({
    model: MODEL,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0.1,
    max_tokens: 1500,
    openRouterApiKey,
    timeoutMs: 45_000,
  });
  const match = String(res.content).match(/\{[\s\S]*\}/);
  if (!match) throw new UserFacingError("Couldn't turn that into a search. Try naming a job title, an industry or a country.", 'PARSE_FAILED');
  let parsed: any;
  try { parsed = JSON.parse(match[0]); } catch { throw new UserFacingError("Couldn't turn that into a search. Try rephrasing it.", 'PARSE_FAILED'); }
  return { name: String(parsed.name ?? '').slice(0, 80), summary: String(parsed.summary ?? '').slice(0, 240), filters: parsed.filters ?? {} };
}

/** Tech stack, hiring and press filters (QuickEnrich changelog 2026-11-30), shared by both prompts. */
function signalLines(press: string[], regions: string[]) {
  return {
    fields: `    "region_code": {"include": [...], "exclude": []},         // ONLY codes from REGIONS (US states), with country_code US
    "technology": {"include": [...], "exclude": [...]},       // tools on their tech stack, official product names (e.g. "HubSpot", "Salesforce", "Shopify")
    "hiring_for": {"include": [...], "exclude": []},          // job titles the company posted in the last 3 months (e.g. "Account Executive")
    "press": {"include": [...], "exclude": []},               // ONLY exact values from PRESS (news about the company)`,
    rules: `Use technology when they name a tool the company uses, hiring_for when they want companies hiring for a role,
press for news like funding or a new location. Leave these out unless the request asks for them.`,
    lists: `PRESS: ${press.join(' | ')}\nREGIONS: ${regions.join(' ')}`,
  };
}

function companySystem(industries: string[], sizes: string[], revenues: string[], countries: string[], refining: boolean, signals: ReturnType<typeof signalLines>) {
  return `You turn a request for target companies into filters for the QuickEnrich company search.
Return only a JSON object with this shape (omit filters you don't need):
{
  "name": "2 to 6 word table name",
  "summary": "one short sentence saying which companies this finds",
  "filters": {
    "industry": {"include": [...], "exclude": [...]},            // ONLY exact values from INDUSTRIES
    "number_of_employees": {"include": [...], "exclude": []},    // ONLY exact values from SIZES
    "revenue": {"include": [...], "exclude": []},                // ONLY exact values from REVENUES
    "country_code": {"include": [...], "exclude": []},           // ONLY ISO codes from COUNTRIES (UK is GB)
    "city": {"include": [...], "exclude": []},
    "company_name": {"include": [...], "exclude": []},
    "services": {"include": [...], "exclude": []},               // services the company sells, short phrases
    "home_page_text": {"include": [...], "exclude": []},         // keywords that appear on their website
    "bio_li": {"include": [...], "exclude": []},                 // keywords in their LinkedIn description
${signals.fields}
  }
}
Rules: values inside one filter are ORed, different filters are ANDed. A size like "50 to 500" maps to every SIZES
bucket that overlaps it. Pick every industry that fits. Use keywords for niches the industry list can't express.
Never invent values for the lookup filters.
${signals.rules}
${refining ? 'The user is refining an existing search. Start from CURRENT and apply only the change they ask for.' : ''}

INDUSTRIES: ${industries.join(' | ')}
SIZES: ${sizes.join(' | ')}
REVENUES: ${revenues.join(' | ')}
COUNTRIES: ${countries.join(' ')}
${signals.lists}`;
}

/** Filters are checked against QuickEnrich's vocabulary (ACA's filter language), whatever provider runs the search. */
const sanitize = (kind: Kind, qeKey: string, raw: unknown) =>
  kind === 'companies' ? sanitizeCompanyFilters(qeKey, raw) : sanitizePeopleFilters(qeKey, raw);

function hasSearchFilters(kind: Kind, provider: SearchProvider, filters: PeopleFilters | CompanyFilters): boolean {
  return kind === 'companies'
    ? hasAnyCompanyFilter(filters as CompanyFilters, provider === 'quickenrich')
    : hasAnyFilter(filters as PeopleFilters, provider === 'quickenrich');
}

function assertKnownFilterValues(dropped: string[]) {
  if (dropped.length) {
    throw new UserFacingError(`QuickEnrich doesn't recognize these values: ${dropped.join(', ')}.`, 'UNKNOWN_FILTER_VALUES');
  }
}

/** One page of matches on the chosen provider. Pass the previous next_cursor to page on ("Load more"). */
const PAID_SAMPLE_SIZE = 10;
async function preview(provider: SearchProvider, apiKey: string, filters: PeopleFilters | CompanyFilters, kind: Kind, options: { cursor?: string; sample?: boolean; includeWebsiteMarkdown: boolean }) {
  const { cursor, sample, includeWebsiteMarkdown } = options;
  if (!hasSearchFilters(kind, provider, filters)) throw new UserFacingError('Add at least one filter, such as an industry or a country.', 'NO_FILTERS');
  // GetLeads and BlitzAPI bill every row returned, so the live preview is a count; rows come only
  // when the user asks for a sample (sample: true) or loads more.
  if (provider !== 'quickenrich' && !sample && !cursor) {
    const c = await sourceCount(provider, apiKey, kind, filters);
    return {
      rows: [], total: c.total, next_cursor: null, credits_used: provider === 'blitzapi' ? 1 : 0,
      provider, provider_label: DATA_PROVIDERS[provider].label, unsupported: c.dropped, sample_available: true,
      has_matches: c.any,
    };
  }
  const perPage = includeWebsiteMarkdown || provider !== 'quickenrich' ? PAID_SAMPLE_SIZE : cursor ? 50 : PREVIEW_SIZE;
  const page = await sourceSearch(provider, apiKey, kind, filters, { perPage, cursor, includeWebsiteMarkdown });
  return {
    rows: page.rows, total: page.total, next_cursor: page.hasMore ? page.nextCursor : null, credits_used: page.creditsUsed,
    provider, provider_label: DATA_PROVIDERS[provider].label, unsupported: page.dropped,
  };
}

const MAX_SELECTED = 5000;
/** Keep a client-sent row to plain scalar fields with safe keys. */
function cleanRow(r: unknown, includeWebsiteMarkdown: boolean): Record<string, unknown> | null {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r as Record<string, unknown>).slice(0, 80)) {
    if (!/^[a-z0-9_]{1,60}$/.test(k)) continue;
    if (k === 'website_markdown') {
      if (includeWebsiteMarkdown) out[k] = typeof v === 'string' ? v : null;
    } else if (v == null || typeof v === 'number' || typeof v === 'boolean') out[k] = v ?? null;
    else if (typeof v === 'string') out[k] = v.slice(0, 2000);
  }
  return Object.keys(out).length ? out : null;
}

/** Start the import now; the per-minute cron picks it up if this kick is lost. */
function kickWorker(jobId: string) {
  const kick = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-import-worker`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ job_id: jobId }),
  }).catch((e) => console.error('kick table-import-worker failed', e));
  // @ts-ignore EdgeRuntime is available in Supabase edge functions
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(kick);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const body = await req.json().catch(() => ({}));
    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);
    const action = String(body.action ?? 'parse');
    const kind: Kind = body.kind === 'companies' ? 'companies' : 'people';
    // Vocabulary (lookups, filter checks) always comes from QuickEnrich; the search itself runs on
    // the provider the user picked, or Auto: the first connected of QuickEnrich, GetLeads, BlitzAPI.
    const qeKey = await vocabularyKey(supabase, organizationId);
    const searchOn = () => resolveSearchProvider(supabase, organizationId, body.provider);
    const wantsWebsiteMarkdown = (provider: unknown) =>
      body.include_website_markdown === true && kind === 'companies' && provider === 'quickenrich';

    if (action === 'sources') {
      const connected = await connectedSearchProviders(supabase, organizationId);
      return json({
        success: true,
        sources: (['quickenrich', 'getleads', 'blitzapi'] as SearchProvider[]).map((id) => ({
          id, label: DATA_PROVIDERS[id].label, domain: DATA_PROVIDERS[id].domain, billing: DATA_PROVIDERS[id].billing,
          connected: connected.includes(id), free_count: DATA_PROVIDERS[id].freeCount,
        })),
        auto: connected[0] ?? null,
      });
    }

    if (action === 'lookups') {
      const [industries, sizes, revenues, countries, press, regions, technologies] = await Promise.all([
        quickenrichLookup(qeKey, 'industries'), quickenrichLookup(qeKey, 'employee-ranges'),
        quickenrichLookup(qeKey, 'revenue-ranges'), quickenrichLookup(qeKey, 'country-codes'),
        quickenrichLookup(qeKey, 'press'), quickenrichLookup(qeKey, 'region-codes'),
        searchTechnologies('').catch(() => [] as string[]),
      ]);
      return json({ success: true, industries, sizes, revenues, countries, press, regions, technologies });
    }

    if (action === 'technologies') {
      return json({ success: true, technologies: await searchTechnologies(String(body.q ?? '')) });
    }

    if (action === 'parse') {
      const prompt = String(body.prompt ?? '').trim().slice(0, 1500);
      if (!prompt) return json({ success: false, error: 'Describe who you want to find.' });
      const current = body.filters && typeof body.filters === 'object' && Object.keys(body.filters).length ? body.filters as Record<string, unknown> : null;
      const ai = await promptToFilters(supabase, organizationId, qeKey, prompt, current, kind);
      const { filters, dropped } = await sanitize(kind, qeKey, ai.filters);
      const { provider, apiKey } = await searchOn();
      const p = await preview(provider, apiKey, filters, kind, { includeWebsiteMarkdown: wantsWebsiteMarkdown(provider) });
      return json({ success: true, name: ai.name, summary: ai.summary, filters, dropped, ...p });
    }

    if (action === 'preview') {
      const { filters, dropped } = await sanitize(kind, qeKey, body.filters);
      assertKnownFilterValues(dropped);
      const cursor = typeof body.cursor === 'string' && body.cursor ? body.cursor : undefined;
      const { provider, apiKey } = await searchOn();
      const p = await preview(provider, apiKey, filters, kind, { cursor, sample: body.sample === true, includeWebsiteMarkdown: wantsWebsiteMarkdown(provider) });
      return json({ success: true, filters, dropped, ...p });
    }

    if (action === 'build_selected') {
      // A table from the rows the user ticked in the preview. Rows come straight from the preview, so no new search.
      const includeWebsiteMarkdown = wantsWebsiteMarkdown(body.provider);
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, MAX_SELECTED)
        .map((row: unknown) => cleanRow(row, includeWebsiteMarkdown)).filter(Boolean) as Record<string, unknown>[];
      if (!rows.length) return json({ success: false, error: 'Select at least one row.' });
      if (includeWebsiteMarkdown && new TextEncoder().encode(JSON.stringify(rows)).byteLength > 4 * 1024 * 1024) {
        return json({ success: false, error: 'This selection contains too much website Markdown for one request. Select fewer rows or import by filters.' });
      }
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const name = String(body.name ?? '').trim().slice(0, 120) || `${kind === 'companies' ? 'Companies' : 'People'} ${new Date().toISOString().slice(0, 10)}`;
      const { data: list, error: listErr } = await supabase.from('lead_lists').insert({
        organization_id: organizationId, name, description: String(body.prompt ?? '').slice(0, 500) || null, source_type: 'table',
        source_config: { kind, provider: typeof body.provider === 'string' && body.provider !== 'auto' ? body.provider : null, filters: body.filters ?? null, prompt: body.prompt ?? null, selected: rows.length, ...(includeWebsiteMarkdown ? { include_website_markdown: true } : {}) },
        lead_count: 0, created_by: caller?.user_id ?? null,
      }).select('id').single();
      if (listErr) throw listErr;
      const { error: colErr } = await supabase.from('list_columns').insert(kind === 'companies' ? companyColumnRows(list.id, organizationId, includeWebsiteMarkdown) : peopleColumnRows(list.id, organizationId));
      if (colErr) throw colErr;
      await ensureColumns(supabase, list.id, organizationId, rows);
      const batchSize = includeWebsiteMarkdown ? 25 : 500;
      for (let i = 0; i < rows.length; i += batchSize) {
        const payload = rows.slice(i, i + batchSize).map((data) => {
          const key = kind === 'companies' ? companyDedupeKey(data) : personDedupeKey(data);
          return { list_id: list.id, organization_id: organizationId, data, ...(key ? { dedupe_key: key } : {}) };
        });
        const { error } = await supabase.from('list_rows').upsert(payload, { onConflict: 'list_id,dedupe_key', ignoreDuplicates: true });
        if (error) throw error;
      }
      return json({ success: true, list_id: list.id, rows: rows.length });
    }

    if (action === 'build') {
      const { filters, dropped } = await sanitize(kind, qeKey, body.filters);
      assertKnownFilterValues(dropped);
      const { provider, apiKey } = await searchOn();
      const includeWebsiteMarkdown = wantsWebsiteMarkdown(provider);
      if (!hasSearchFilters(kind, provider, filters)) return json({ success: false, error: 'Add at least one filter before building a table.' });
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const first = await sourceCount(provider, apiKey, kind, filters);
      // Never build on a wider search than the one asked for: a filter the provider can't apply stops the build.
      if (first.dropped.length) {
        return json({ success: false, code: 'UNSUPPORTED_FILTERS', unsupported: first.dropped,
          error: `${DATA_PROVIDERS[provider].label} can't apply: ${first.dropped.join(', ')}. Remove them or search with another provider.` });
      }
      // total is null when the provider has matches but reports no count (BlitzAPI hiring search).
      const total = first.total;
      if (!first.any) return json({ success: false, error: kind === 'companies' ? 'No company matches these filters. Loosen one and try again.' : 'No one matches these filters. Loosen one and try again.' });
      const ceiling = total ?? MAX_ROWS_CAP;
      const maxRows = Math.min(MAX_ROWS_CAP, Math.max(1, Math.floor(Number(body.max_rows) || ceiling)), ceiling);
      const name = String(body.name ?? '').trim().slice(0, 120) || `${kind === 'companies' ? 'Company' : 'People'} search ${new Date().toISOString().slice(0, 10)}`;

      const { data: list, error: listErr } = await supabase.from('lead_lists').insert({
        organization_id: organizationId,
        name,
        description: String(body.prompt ?? '').slice(0, 500) || null,
        source_type: 'table',
        source_config: { kind, provider, filters, prompt: body.prompt ?? null, total_matches: total, ...(includeWebsiteMarkdown ? { include_website_markdown: true } : {}) },
        lead_count: 0,
        created_by: caller?.user_id ?? null,
      }).select('id').single();
      if (listErr) throw listErr;

      const { error: colErr } = await supabase.from('list_columns').insert(kind === 'companies' ? companyColumnRows(list.id, organizationId, includeWebsiteMarkdown) : peopleColumnRows(list.id, organizationId));
      if (colErr) throw colErr;

      const { data: job, error: jobErr } = await supabase.from('table_import_jobs').insert({
        organization_id: organizationId,
        list_id: list.id,
        source: jobSource(provider, kind),
        filters,
        ...(includeWebsiteMarkdown ? { state: { include_website_markdown: true } } : {}),
        prompt: body.prompt ?? null,
        total_estimate: total,
        max_rows: maxRows,
        created_by: caller?.user_id ?? null,
      }).select('id').single();
      if (jobErr) throw jobErr;

      kickWorker(job.id);

      return json({ success: true, list_id: list.id, job_id: job.id, total, max_rows: maxRows, provider });
    }

    return json({ success: false, error: `Unknown action "${action}"` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    if (err instanceof UserFacingError) return json({ success: false, error: err.message, code: err.code });
    const providerMsg = searchErrorMessage(err);
    if (providerMsg) return json({ success: false, error: providerMsg, code: 'PROVIDER_ERROR' });
    if (err instanceof QuickenrichHttpError) {
      const msg = err.status === 429 ? 'QuickEnrich is rate limiting searches. Wait a minute and try again.'
        : err.status === 401 || err.status === 403 ? 'QuickEnrich rejected your API key. Check it in Settings > Integrations.'
        : `QuickEnrich search failed (HTTP ${err.status}).`;
      return json({ success: false, error: msg, code: 'PROVIDER_ERROR' });
    }
    console.error('ai-table-search error', err);
    return json({ success: false, error: err instanceof Error ? err.message : 'Unknown error' }, 500);
  }
});
