/**
 * Per-row runners shared by table column runs and workflows:
 * enrichment waterfalls (email/phone) and AI cells (content / classify / web research,
 * saved agents, multi-field outputs). A "row" is { id, data, cell_meta }; data holds the
 * values that {{placeholders}} and input maps read from.
 */
import { decryptApiKey } from './unipile-client.ts';
import { decryptApiKey as decryptLlmKey, llmChatCompletion } from './llm-client.ts';
import { resolveApiKey } from './resolve-api-key.ts';
import type { EnrichedData, EnrichmentAdapter, EnrichmentInput, EnrichmentProvider, EnrichmentResult, EnrichmentType } from './enrichment/index.ts';
import { DATA_PROVIDERS, DATA_PROVIDER_IDS } from './data-providers/registry.ts';
import { providerPacing, type Pacing } from './data-providers/pacing.ts';
import { refundRateLimitedProviderRequest, reportEnrichmentProviderRecord, reserveEnrichmentProviderRequest } from './enrichment/rate-limit.ts';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Every provider in the registry with an enrichment adapter. Calls go through the org-wide
// scheduler (data-providers/pacing.ts), so MoltSets' fair-use pacing applies here too.
export const ADAPTERS: Partial<Record<EnrichmentProvider, () => EnrichmentAdapter>> = Object.fromEntries(
  Object.values(DATA_PROVIDERS).flatMap((p) => (p.enrichment ? [[p.id, p.enrichment]] : [])),
);
/** Which waterfall kinds each provider can fill, from the adapter's own supported types. */
export const PROVIDER_TYPES: Record<string, Array<'email' | 'phone'>> = Object.fromEntries(
  Object.entries(ADAPTERS).map(([id, make]) => {
    const t = make!().supportedTypes;
    return [id, (['email', 'phone'] as const).filter((k) => t.includes(k) || (k === 'email' && t.includes('full')))];
  }),
);
/** Default waterfall order when a column names none: the org's connected providers, cheapest-first. */
export const DEFAULT_WATERFALL_ORDER = ['quickenrich', 'getleads', 'blitzapi', 'prospeo', 'moltsets', 'hunter', 'apollo'];

export type ProviderKey = { encrypted: string; metadata: Record<string, unknown> | null };
export type ProviderKeys = Map<string, ProviderKey>;
/** Shared pacing context: when given, every call reserves capacity in the org-wide scheduler. */
export type PacingContext = { supabase: any; organizationId: string; listId?: string };

export type Row = { id: number; data: Record<string, unknown>; cell_meta: Record<string, unknown> };
export type CellResult = { value: unknown; meta: Record<string, unknown>; credits: number; outcome: 'found' | 'not_found' | 'error'; extra?: Record<string, unknown>; fields?: Record<string, unknown> };

export async function providerKeys(supabase: any, organizationId: string): Promise<ProviderKeys> {
  const { data } = await supabase.from('api_keys').select('provider, key_encrypted, metadata')
    .eq('organization_id', organizationId).eq('is_valid', true).in('provider', DATA_PROVIDER_IDS);
  return new Map((data ?? []).map((k: any) => [k.provider, { encrypted: k.key_encrypted, metadata: k.metadata ?? null }]));
}

export const str = (v: unknown) => (v == null ? '' : String(v).trim());

export function enrichmentInput(row: Row, inputs: Record<string, string | undefined>): EnrichmentInput {
  const get = (k?: string) => (k ? str(row.data[k]) : '');
  const first = get(inputs.first_name), last = get(inputs.last_name), full = get(inputs.full_name);
  const domain = get(inputs.company_domain).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '');
  const li = get(inputs.linkedin_url);
  return {
    firstName: first || undefined,
    lastName: last || undefined,
    fullName: full || [first, last].filter(Boolean).join(' ') || undefined,
    companyDomain: domain || undefined,
    companyName: get(inputs.company_name) || undefined,
    linkedinUrl: /linkedin\.com\/in\//i.test(li) ? li : undefined,
  };
}

/**
 * What a waterfall keeps besides the email or phone it was asked for: the rest of the winning
 * provider's answer. The cell keeps them all in meta.fields (by name), fields listed in
 * config.output_columns are written to their own columns, and a workflow step exposes them by key
 * ({{email.job_title}}). Keep in step with WATERFALL_FIELDS in EnrichmentPanel.tsx.
 */
export const WATERFALL_FIELDS: Array<{ name: string; key: string; get: (d: EnrichedData) => unknown }> = [
  { name: 'Job title', key: 'job_title', get: (d) => d.title },
  { name: 'Seniority', key: 'seniority', get: (d) => d.seniority },
  { name: 'Department', key: 'department', get: (d) => d.department },
  { name: 'Location', key: 'location', get: (d) => d.location || [d.city, d.state, d.country].filter(Boolean).join(', ') },
  { name: 'Country', key: 'country', get: (d) => d.country },
  { name: 'LinkedIn URL', key: 'linkedin_url', get: (d) => d.socialProfiles?.find((s) => s.platform === 'linkedin')?.url },
  { name: 'Company', key: 'company', get: (d) => d.company?.name },
  { name: 'Company domain', key: 'company_domain', get: (d) => d.company?.domain },
  { name: 'Company website', key: 'company_website', get: (d) => d.company?.website },
  { name: 'Company LinkedIn', key: 'company_linkedin', get: (d) => d.company?.linkedinUrl },
  { name: 'Industry', key: 'industry', get: (d) => d.company?.industry },
  { name: 'Company size', key: 'company_size', get: (d) => d.company?.size || (d.company?.sizeRange ? `${d.company.sizeRange.min}-${d.company.sizeRange.max}` : null) },
  { name: 'Company revenue', key: 'company_revenue', get: (d) => d.company?.revenue },
  { name: 'Company phone', key: 'company_phone', get: (d) => d.company?.phone },
  { name: 'Company address', key: 'company_address', get: (d) => d.company?.location },
  { name: 'Company description', key: 'company_description', get: (d) => d.company?.description },
  { name: 'Founded', key: 'company_founded', get: (d) => d.company?.foundedYear },
  { name: 'Technologies', key: 'company_technologies', get: (d) => (d.company?.technologies?.length ? d.company.technologies.slice(0, 30).join(', ') : null) },
  { name: 'Twitter', key: 'twitter_url', get: (d) => d.socialProfiles?.find((s) => s.platform === 'twitter')?.url },
  { name: 'Personal emails', key: 'personal_emails', get: (d) => (d.alternateEmails?.length ? d.alternateEmails.join(', ') : null) },
  { name: 'Email', key: 'other_email', get: (d) => d.email },
  { name: 'Phone', key: 'other_phone', get: (d) => d.phone },
];

/** The provider's own answer, kept on the cell so nothing it sent is lost (skipped when huge). */
function rawFor(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const json = JSON.stringify(raw);
  return json.length <= 20_000 ? { raw: JSON.parse(json) } : {};
}

/** The extra fields of one provider answer, by name. Skips the value the waterfall was asked for and empty ones. */
export function waterfallFields(kind: 'email' | 'phone', data: EnrichedData | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!data) return out;
  for (const f of WATERFALL_FIELDS) {
    if ((kind === 'email' && f.key === 'other_email') || (kind === 'phone' && f.key === 'other_phone')) continue;
    const v = f.get(data);
    if (v != null && String(v).trim() !== '' && String(v) !== 'N/A') out[f.name] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

export function makeWaterfall(col: any, keys: ProviderKeys, pacing?: PacingContext) {
  const kind: 'email' | 'phone' = col.config?.kind === 'phone' ? 'phone' : 'email';
  const types: EnrichmentType[] = [kind];
  const outputColumns: Record<string, string> = col.config?.output_columns ?? {};
  const requested: string[] = col.config?.providers?.length ? col.config.providers : DEFAULT_WATERFALL_ORDER.filter((p) => keys.has(p));
  const order: string[] = requested.filter((p: string) => ADAPTERS[p as EnrichmentProvider] && PROVIDER_TYPES[p]?.includes(kind));
  const adapters = new Map(order.map((p) => [p, ADAPTERS[p as EnrichmentProvider]!()]));
  const decrypted = new Map<string, Promise<string>>();
  const keyFor = (p: string) => {
    if (!decrypted.has(p)) decrypted.set(p, decryptApiKey(keys.get(p)!.encrypted, Deno.env.get('ENCRYPTION_KEY')!));
    return decrypted.get(p)!;
  };
  // Pacing is resolved once per provider per run (MoltSets asks its own meter, cached inside).
  const pacingFor = new Map<string, Promise<Pacing>>();
  const pacingOf = (p: string) => {
    if (!pacing) return Promise.resolve({ limits: null } as Pacing);
    if (!pacingFor.has(p)) {
      pacingFor.set(p, keyFor(p).then((k) => providerPacing(pacing.supabase, pacing.organizationId, p, k, keys.get(p)!.metadata))
        .catch((e) => ({ limits: null, exhausted: `Could not read ${p} limits: ${(e as Error).message}` })));
    }
    return pacingFor.get(p)!;
  };

  /** One paced call: reserve capacity, call, refund a provider 429, feed record-metered pacing. */
  const call = async (p: string, adapter: EnrichmentAdapter, input: EnrichmentInput): Promise<EnrichmentResult> => {
    const pace = await pacingOf(p);
    if (pace.exhausted) return { success: false, provider: p as EnrichmentProvider, creditsUsed: 0, data: {}, error: { code: 'QUOTA_EXCEEDED', message: pace.exhausted, retryable: false } };
    let reservationId: string | null = null;
    if (pacing && pace.limits) {
      const r = await reserveEnrichmentProviderRequest(pacing.supabase, pacing.organizationId, p, pace.limits, 20_000, pacing.listId);
      if (r.status === 'daily_exhausted') return { success: false, provider: p as EnrichmentProvider, creditsUsed: 0, data: {}, error: { code: 'QUOTA_EXCEEDED', message: `${DATA_PROVIDERS[p]?.label ?? p} daily limit reached`, retryable: false } };
      if (r.status === 'rate_wait') return { success: false, provider: p as EnrichmentProvider, creditsUsed: 0, data: {}, error: { code: 'RATE_LIMITED', message: 'Waiting for provider capacity', retryable: true, details: { retryAfterMs: r.waitMs } } };
      reservationId = r.reservationId;
    }
    let result: EnrichmentResult;
    try {
      result = await adapter.enrich(await keyFor(p), input, types);
    } catch (e) {
      result = { success: false, provider: p as EnrichmentProvider, creditsUsed: 0, data: {}, error: { code: 'PROVIDER_ERROR', message: (e as Error).message, retryable: true } };
    }
    if (pacing) {
      if (result.error?.code === 'RATE_LIMITED') await refundRateLimitedProviderRequest(pacing.supabase, reservationId);
      if (pace.limits?.recordsPerMinute) await reportEnrichmentProviderRecord(pacing.supabase, pacing.organizationId, p, (result.creditsUsed ?? 0) > 0);
    }
    return result;
  };

  return async (row: Row): Promise<CellResult> => {
    const input = enrichmentInput(row, col.config?.inputs ?? {});
    const steps: Array<Record<string, unknown>> = [];
    let credits = 0;
    for (const p of order) {
      if (!keys.has(p)) { steps.push({ provider: p, outcome: 'skipped', reason: 'No API key' }); continue; }
      const adapter = adapters.get(p)!;
      if (!adapter.canHandle(input, types)) { steps.push({ provider: p, outcome: 'skipped', reason: 'Missing inputs' }); continue; }
      let result: EnrichmentResult | undefined;
      for (let attempt = 0; attempt < 3; attempt++) {
        result = await call(p, adapter, input);
        if (result?.error?.code === 'RATE_LIMITED' && attempt < 2) {
          const wait = Number((result.error.details as any)?.retryAfterMs) || 1500 * (attempt + 1);
          await sleep(Math.min(20_000, wait));
          continue;
        }
        break;
      }
      credits += result?.creditsUsed ?? 0;
      const value = kind === 'email' ? result?.data?.email : result?.data?.phone;
      if (result?.success && value) {
        steps.push({ provider: p, outcome: 'found', value });
        const fields = waterfallFields(kind, result.data);
        const extra: Record<string, unknown> = {};
        for (const [name, colKey] of Object.entries(outputColumns)) if (colKey && fields[name] != null) extra[colKey] = fields[name];
        return {
          value, credits, outcome: 'found', fields, extra,
          meta: { status: 'found', provider: p, steps, at: new Date().toISOString(),
            ...(Object.keys(fields).length ? { fields } : {}),
            ...rawFor(result.data.rawResponse),
            ...(kind === 'email' && result.data.emailVerified != null ? { verified: !!result.data.emailVerified } : {}) },
        };
      }
      steps.push({ provider: p, outcome: result?.error?.code === 'NOT_FOUND' || !result?.error ? 'not_found' : 'error', reason: result?.error?.message ?? null });
    }
    const allSkipped = steps.length > 0 && steps.every((s) => s.outcome === 'skipped');
    const anyError = steps.some((s) => s.outcome === 'error');
    const outcome = !order.length || allSkipped || (anyError && !steps.some((s) => s.outcome === 'not_found')) ? 'error' : 'not_found';
    return {
      value: null, credits, outcome,
      meta: { status: outcome, steps, at: new Date().toISOString(),
        ...(!order.length ? { error: 'No connected provider can find this. Add a key in Settings > API keys.' } : {}),
        ...(allSkipped ? { error: steps[0]?.reason === 'No API key' ? 'No provider in this waterfall has an API key' : 'This row is missing the inputs the providers need' } : {}) },
    };
  };
}

export const AI_SYSTEM = 'You fill one cell of a sales spreadsheet. Answer with only the value for the cell: no preamble, no quotes, no markdown. Do not use em dashes. If you cannot answer from the information given, reply with exactly: N/A';

export async function openRouterKey(supabase: any, organizationId: string) {
  const key = await resolveApiKey(supabase, organizationId, 'openrouter');
  if (!key) throw new Error('AI columns need an OpenRouter API key. Add it in Settings > Integrations.');
  return await decryptLlmKey(key.key_encrypted);
}

export type AiOutput = { name: string; type?: string; description?: string };
export type AiSpec = { use_case: string; prompt: string; model: string; categories: string[]; outputs: AiOutput[]; max_results: number; name?: string };

export class AiConfigurationError extends Error {}

function validateAiSpec<T extends AiSpec>(spec: T): T {
  if (spec.use_case !== 'classify') return spec;
  const categories = classificationCategories(spec);
  if (categories.length < 2) throw new AiConfigurationError('Add at least two distinct categories to classify rows.');
  return { ...spec, categories };
}

/** A column's effective AI spec: its own config, or the saved agent it points at (read live, so agent edits propagate). */
export async function resolveAiSpec(supabase: any, config: any, organizationId: string): Promise<AiSpec & { agentVersion?: number }> {
  if (config?.agent_id) {
    const { data: agent, error } = await supabase.from('ai_agents').select('*').eq('id', config.agent_id).eq('organization_id', organizationId).maybeSingle();
    if (error) throw new Error(`Loading the saved agent failed: ${error.message}`);
    if (!agent || agent.archived_at) throw new AiConfigurationError('The saved agent behind this column was deleted.');
    return validateAiSpec({
      use_case: agent.use_case, prompt: agent.instructions, model: agent.model, name: agent.name,
      categories: Array.isArray(agent.categories) ? agent.categories : [],
      outputs: agent.outputs ?? [], max_results: agent.max_results ?? 5, agentVersion: agent.version,
    });
  }
  return validateAiSpec({
    use_case: String(config?.use_case ?? 'content'), prompt: String(config?.prompt ?? ''),
    model: String(config?.model ?? 'anthropic/claude-haiku-4.5'),
    categories: Array.isArray(config?.categories) ? config.categories : [],
    outputs: Array.isArray(config?.outputs) ? config.outputs : [],
    max_results: Number(config?.max_results) || 5,
  });
}

const SCHEDULES = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly'];

/**
 * A column that re-checks on a schedule changed its answer since the row's last check: the cell
 * gets a New tag. Never on a row's first check, so a new column doesn't flag every row.
 */
export function changedSinceLastCheck(col: any, row: { data: Record<string, unknown>; cell_meta?: Record<string, unknown> | null }, value: unknown, fields?: Record<string, unknown> | null): boolean {
  if (!SCHEDULES.includes(String(col?.config?.schedule))) return false;
  const prev = row.cell_meta?.[col.key] as { status?: string; fields?: unknown } | undefined;
  if (prev?.status !== 'found' && prev?.status !== 'not_found') return false;
  const norm = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).trim().toLowerCase();
  const before = fields && prev.fields ? norm(prev.fields) : norm(row.data?.[col.key]);
  const after = fields && prev.fields ? norm(fields) : norm(value);
  return after !== '' && before !== after;
}

export const outputKey = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'value';

export function classificationCategories(spec: Pick<AiSpec, 'use_case' | 'categories'>): string[] {
  if (spec.use_case !== 'classify') return [];
  const categories = new Map<string, string>();
  for (const raw of spec.categories) {
    if (typeof raw !== 'string') continue;
    const category = raw.trim();
    const key = category.toLowerCase();
    if (category && key !== 'n/a' && !categories.has(key)) categories.set(key, category);
  }
  return [...categories.values()];
}

/** Match the configured label, allowing harmless punctuation around the model's answer. */
export function matchAiCategory(value: unknown, categories: string[]): string | null {
  if (typeof value !== 'string') return null;
  const answer = value.trim().toLowerCase();
  const unwrapped = answer.replace(/\.$/, '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  return categories.find((category) => category.toLowerCase() === answer)
    ?? categories.find((category) => category.toLowerCase() === unwrapped)
    ?? null;
}

export type PromptColumn = { key: string; name: string; aliases?: unknown };
export const PROMPT_COLUMN_SELECT = 'key, name, aliases:config->name_aliases';

/**
 * Fill {{Placeholder}} from an explicit input mapping, a current column name or key, or an older column name.
 * The API runner and agent queue share the same resolution.
 */
export function promptFiller(prompt: string, inputMap: Record<string, unknown>, columns: PromptColumn[]) {
  const map: Record<string, string> = Object.fromEntries(Object.entries(inputMap ?? {}).map(([k, v]) => [String(k).toLowerCase(), String(v)]));
  const byName = new Map(columns.map((c) => [c.name.trim().toLowerCase(), c.key]));
  const byKey = new Set(columns.map((c) => c.key));
  const byAlias = new Map<string, string | null>();
  for (const col of columns) {
    if (!Array.isArray(col.aliases)) continue;
    for (const alias of col.aliases) {
      if (typeof alias !== 'string') continue;
      const name = alias.trim().toLowerCase();
      if (!name) continue;
      // An older name may have belonged to several columns. Avoid sending the wrong data.
      byAlias.set(name, byAlias.has(name) && byAlias.get(name) !== col.key ? null : col.key);
    }
  }
  const keyFor = (name: string) => {
    const lookup = name.trim().toLowerCase();
    return map[lookup] ?? byName.get(lookup) ?? (byKey.has(name) ? name : byAlias.get(lookup)) ?? null;
  };
  return {
    fill: (data: Record<string, unknown>) => prompt.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name: string) => {
      const k = keyFor(name);
      const v = k ? str(data[k]) : '';
      return v || '(empty)';
    }),
    /** The values the prompt reads, by placeholder name. */
    inputs: (data: Record<string, unknown>) => {
      const out: Record<string, string> = {};
      for (const m of prompt.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) { const k = keyFor(m[1]); out[m[1]] = k ? str(data[k]) : ''; }
      return out;
    },
  };
}

/**
 * AI cells. config is either { use_case, prompt, model, categories, outputs, max_results }
 * or { agent_id, input_map: { "Input name": "column_key" } } for a saved agent.
 * - 'classify' answers with exactly one category (or N/A).
 * - 'web' adds live web search (OpenRouter web plugin) and keeps cited URLs in cell_meta.sources.
 * - outputs (Fields): one call returns JSON; the cell shows the first field, every field is in
 *   meta.fields, and fields listed in config.output_columns are also written to their own columns.
 */
export async function makeAi(supabase: any, col: any, columns: PromptColumn[], organizationId: string) {
  const spec = await resolveAiSpec(supabase, col.config, organizationId);
  const openRouterApiKey = await openRouterKey(supabase, organizationId);
  const outputColumns: Record<string, string> = col.config?.output_columns ?? {};
  const model = spec.model;
  const classify = spec.use_case === 'classify';
  const categories = classify ? spec.categories : [];
  const web = spec.use_case === 'web';
  const outputs = classify ? [] : spec.outputs.filter((o) => o?.name?.trim());
  const maxResults = Math.min(10, Math.max(1, spec.max_results));
  const outputSpec = outputs.length
    ? `\n\nReply with only a JSON object, no markdown, with exactly these keys:\n${outputs.map((o) => `- "${outputKey(o.name)}": ${o.type ?? 'text'}${o.description ? `, ${o.description}` : ''}`).join('\n')}\nUse null for anything you cannot find or are not confident about. If nothing can be found, reply with exactly: N/A`
    : '';
  const base = web
    ? 'You research one row of a sales spreadsheet using web search. Search for what the instruction asks, prefer the company\'s own website, LinkedIn and recent news, and check the result matches this exact person or company (same name and domain), not a namesake. No citations in the values. Do not use em dashes.'
      + (outputs.length ? '' : ' Answer with only the value for the cell: no preamble, no quotes, no markdown. If the search does not give a confident answer, reply with exactly: N/A')
    : categories.length
    ? `You sort one row of a sales spreadsheet into a category. Answer with exactly one of these categories, spelled exactly as written, and nothing else: ${categories.join(' | ')}. If none fits or you cannot tell from the information given, reply with exactly: N/A`
    : outputs.length
    ? 'You fill several cells of one row of a sales spreadsheet. Do not use em dashes.'
    : AI_SYSTEM;
  const system = base + outputSpec;
  const filler = promptFiller(spec.prompt, col.config?.input_map ?? {}, columns);
  const run = async (row: Row): Promise<CellResult> => {
    const filled = filler.fill(row.data);
    const at = new Date().toISOString();
    const metaBase = { provider: model, ...(spec.agentVersion ? { agent_version: spec.agentVersion } : {}), at };
    try {
      const res = await llmChatCompletion({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: filled }],
        temperature: categories.length || web || outputs.length ? 0 : 0.3,
        max_tokens: web || outputs.length ? 1500 : 600,
        openRouterApiKey,
        timeoutMs: web ? 110_000 : 45_000,
        ...(web ? { extraBody: { plugins: [{ id: 'web', max_results: maxResults }] } } : {}),
      });
      const sources: string[] = web
        ? [...new Set<string>(((res.raw as any)?.choices?.[0]?.message?.annotations ?? [])
          .map((a: any) => a?.url_citation?.url).filter((u: unknown): u is string => typeof u === 'string'))].slice(0, 8)
        : [];
      const src = sources.length ? { sources } : {};
      const answer = String(res.content ?? '').trim();
      let text = answer.replace(/—/g, ', ');
      const clean = (t: string) => t.replace(/\[(\d+|source)\]/gi, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1').trim();

      if (outputs.length) {
        if (!text || text === 'N/A') return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', ...metaBase, ...src } };
        const m = text.replace(/```(json)?/g, '').match(/\{[\s\S]*\}/);
        if (!m) return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', ...metaBase, ...src, error: 'The model did not return the output fields.' } };
        let obj: Record<string, unknown>;
        try { obj = JSON.parse(m[0]); } catch { return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', ...metaBase, ...src, error: 'The model returned malformed JSON.' } }; }
        const fields: Record<string, unknown> = {};
        const extra: Record<string, unknown> = {};
        for (const o of outputs) {
          let v = obj[outputKey(o.name)] ?? obj[o.name] ?? null;
          if (typeof v === 'string') { v = clean(v); if (v === '' || v === 'N/A') v = null; }
          fields[o.name] = v;
          if (outputColumns[o.name]) extra[outputColumns[o.name]] = v;
        }
        const anyFound = Object.values(fields).some((v) => v != null && v !== '');
        // The agent's own cell shows the first field, or "Field: value" for the first field that has one.
        const fmtV = (v: unknown) => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'object' ? JSON.stringify(v) : String(v));
        const firstHit = outputs.find((o) => fields[o.name] != null && fields[o.name] !== '');
        const value = !firstHit ? null : firstHit === outputs[0] ? fmtV(fields[firstHit.name]) : `${firstHit.name}: ${fmtV(fields[firstHit.name])}`;
        const fresh = anyFound && changedSinceLastCheck(col, row, value, fields);
        return { value, extra, fields, credits: 0, outcome: anyFound ? 'found' : 'not_found', meta: { status: anyFound ? 'found' : 'not_found', ...metaBase, ...src, fields, ...(fresh ? { new: true } : {}) } };
      }

      if (classify) text = matchAiCategory(answer, categories) ?? '';
      else text = (web ? clean(text) : text).slice(0, 4000);
      if (!text || text === 'N/A') return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', ...metaBase, ...src } };
      const fresh = changedSinceLastCheck(col, row, text);
      return { value: text, credits: 0, outcome: 'found', meta: { status: 'found', ...metaBase, ...src, ...(fresh ? { new: true } : {}) } };
    } catch (e) {
      return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', ...metaBase, error: (e as Error).message.slice(0, 300) } };
    }
  };
  return Object.assign(run, { web });
}


/**
 * Buying-signal column: recent public signals for the row's company.
 * config { types?: string[], since_days?: number, inputs: { domain?: key, company?: key } }
 * A database lookup, so it costs no credits. prefetch(rows) loads a whole block's
 * signals in two queries (by domain, then by exact name), so 50k rows is ~500 queries, not 50k.
 */
export function makeSignal(supabase: any, col: any, _signalsForCompany?: unknown) {
  const cfg = col.config ?? {};
  const types: string[] = Array.isArray(cfg.types) ? cfg.types : [];
  const sinceDays = Math.min(3650, Math.max(1, Number(cfg.since_days) || 180));
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString().slice(0, 10);
  const label: Record<string, string> = {
    funding: 'Funding', hiring: 'Hiring', acquisition: 'Acquisition', growth: 'Growth', hiring_demand: 'Hiring demand',
    job_change: 'Job change', executive_hire: 'Executive hire',
  };
  const normDomain = (v: unknown) => str(v).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
  const byDomain = new Map<string, any[]>();
  const byName = new Map<string, any[]>();
  const sel = 'id, signal_type, signal_date, title, amount_label, source_url, why_it_matters, domain, company_name';
  const shape = (r: any) => ({ id: r.id, type: r.signal_type, date: r.signal_date, title: r.title, amount: r.amount_label, source_url: r.source_url, why_it_matters: r.why_it_matters });
  const query = (col2: 'domain' | 'company_name', vals: string[]) => {
    let q = supabase.from('public_signals').select(sel).eq('published', true).gte('signal_date', since).order('signal_date', { ascending: false }).limit(2000);
    // Names: case-insensitive exact match (ilike with LIKE wildcards escaped, quoted for PostgREST).
    const lit = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[%_]/g, (m) => `\\${m}`)}"`;
    q = col2 === 'domain' ? q.in('domain', vals) : q.or(vals.map((v) => `company_name.ilike.${lit(v)}`).join(','));
    if (types.length) q = q.in('signal_type', types);
    return q;
  };

  const runner = async (row: Row): Promise<CellResult> => {
    const domain = cfg.inputs?.domain ? normDomain(row.data[cfg.inputs.domain]) : '';
    const name = cfg.inputs?.company ? str(row.data[cfg.inputs.company]).toLowerCase() : '';
    const at = new Date().toISOString();
    // Domain wins. A name match only counts when the domain can't decide: the row has no domain, or
    // the signal has none. A different domain means a different company (namesake guard).
    const viaDomain = domain ? byDomain.get(domain) ?? [] : [];
    const viaName = !viaDomain.length && name ? (byName.get(name) ?? []).filter((r: any) => !domain || !r.domain) : [];
    const sigs = (viaDomain.length ? viaDomain : viaName).slice(0, 5).map(shape);
    if (!sigs.length) return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', provider: 'signals', at } };
    const s0 = sigs[0];
    const value = [label[s0.type] ?? s0.type, s0.amount, s0.date].filter(Boolean).join(' · ') + (sigs.length > 1 ? ` (+${sigs.length - 1})` : '');
    // "New since last run": only when this cell was checked before, so a first run doesn't flag every row.
    const prev = row.cell_meta?.[col.key] as { status?: string; signals?: Array<{ id?: unknown }> } | undefined;
    const checkedBefore = prev?.status === 'found' || prev?.status === 'not_found';
    const seen = new Set((prev?.signals ?? []).map((x) => String(x?.id)));
    const fresh = checkedBefore ? sigs.filter((x: any) => !seen.has(String(x.id))).length : 0;
    return {
      value, credits: 0, outcome: 'found',
      meta: { status: 'found', provider: 'signals', at, signals: sigs, sources: sigs.map((x: any) => x.source_url).filter(Boolean), ...(fresh ? { new: true, new_count: fresh } : {}) },
    };
  };
  runner.prefetch = async (rows: Row[]) => {
    const domains = [...new Set(rows.map((r) => (cfg.inputs?.domain ? normDomain(r.data[cfg.inputs.domain]) : '')).filter((d) => d && !byDomain.has(d)))];
    for (const d of domains) byDomain.set(d, []);
    for (let i = 0; i < domains.length; i += 200) {
      const { data, error } = await query('domain', domains.slice(i, i + 200));
      if (error) throw new Error(error.message);
      for (const r of data ?? []) byDomain.get(String(r.domain))?.push(r);
    }
    // Exact-name fallback only for rows whose domain found nothing (names are case-sensitive in .in(), so query raw values).
    const names = [...new Set(rows.filter((r) => {
      const d = cfg.inputs?.domain ? normDomain(r.data[cfg.inputs.domain]) : '';
      return !(d && byDomain.get(d)?.length);
    }).map((r) => (cfg.inputs?.company ? str(r.data[cfg.inputs.company]) : '')).filter((n) => n && !byName.has(n.toLowerCase())))];
    for (const n of names) byName.set(n.toLowerCase(), []);
    for (let i = 0; i < names.length; i += 50) {
      const { data, error } = await query('company_name', names.slice(i, i + 50));
      if (error) throw new Error(error.message);
      for (const r of data ?? []) byName.get(String(r.company_name).toLowerCase())?.push(r);
    }
  };
  return runner;
}
