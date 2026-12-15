/**
 * AI signal agents: a table that an AI agent fills on a schedule (New table > From an AI agent).
 *
 * The user describes the signal in plain words ("B2B SaaS in France that posted a Head of Sales job
 * this week"). Each run, the agent searches the web, checks each hit against the description and
 * returns companies or people with what happened, the date and the source. ACA dedupes them against
 * the table and adds one row per new hit; the table's auto-run columns then enrich them.
 *
 * lead_lists.source_config: { kind: 'signal_agent', prompt, entity: 'companies'|'people',
 *   schedule: 'daily'|'weekly'|'biweekly'|'monthly', max_rows, paused, next_run_at, last_run_at,
 *   last_added, last_error, last_engine }
 *
 * Who does the research:
 * - The org's own agent (Claude, Codex or Grok), the default engine: a find_rows task on the agent
 *   queue. A task nobody picks up within FALLBACK_AFTER_MS is run through OpenRouter instead, when
 *   the org has a key, so scheduled runs don't depend on a laptop being on.
 * - OpenRouter with live web search, when organizations.settings.ai_engine = 'api'.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { llmChatCompletion } from './llm-client.ts';
import { openRouterKey, str } from './table-runners.ts';
import { aiEngine } from './agent-research.ts';
import { openTask } from './agent-task-store.ts';

export const FALLBACK_AFTER_MS = 2 * 60 * 60 * 1000;
export const API_MODEL = 'anthropic/claude-sonnet-4.5';
const SCHEDULE_DAYS: Record<string, number> = { daily: 1, weekly: 7, biweekly: 14, monthly: 30 };

type Cfg = Record<string, any>;
type List = { id: string; organization_id: string; name: string; source_config: Cfg };

export const HIT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['hits'],
  properties: {
    hits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['company_name', 'domain', 'company_linkedin_url', 'person_name', 'person_title', 'person_linkedin_url', 'signal', 'what_happened', 'signal_date', 'source_url'],
        properties: {
          company_name: { type: 'string' },
          domain: { type: ['string', 'null'], description: "The company's own website domain, e.g. acme.com" },
          company_linkedin_url: { type: ['string', 'null'] },
          person_name: { type: ['string', 'null'], description: 'Only when the signal is about a person' },
          person_title: { type: ['string', 'null'] },
          person_linkedin_url: { type: ['string', 'null'] },
          signal: { type: 'string', description: '2 to 4 words, e.g. "Hiring Head of Sales", "Raised Series A"' },
          what_happened: { type: 'string', description: 'One sentence with the facts (who, what, how much), no hype' },
          signal_date: { type: ['string', 'null'], description: 'YYYY-MM-DD when it happened, null if unknown' },
          source_url: { type: 'string', description: 'The page that shows it happened' },
        },
      },
    },
  },
};

export function rules(cfg: Cfg): string[] {
  const people = cfg.entity === 'people';
  return [
    `Find ${people ? 'people' : 'companies'} that match the description right now. Only real, recent events you can point to a page for.`,
    'Open the source page and check it says what you claim, for this exact company (same name and domain, not a namesake).',
    `Return at most ${maxRows(cfg)} hits, best first. Fewer is fine; none is fine.`,
    'Skip anything in context.already_in_table (by domain, LinkedIn URL or name).',
    people ? 'Each hit is one person: fill person_name, person_title and person_linkedin_url when you can.' : 'Each hit is one company: leave the person fields null.',
    'Never use em dashes. Never invent a URL, a date or an amount.',
  ];
}

export const FIND_HOW = 'Follow context.instructions with context.rules: search the web (news, job boards, LinkedIn posts, company sites), open the pages, and check each hit. Reply with an object matching context.hit_schema, then complete_task { id, result: { hits: [...] } }. Nothing found: complete with { hits: [] }. Cannot do it at all: release_task { id }.';

const maxRows = (cfg: Cfg) => Math.min(100, Math.max(1, Number(cfg.max_rows) || 25));

const normDomain = (v: unknown) => str(v).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
const normUrl = (v: unknown) => {
  const s = str(v);
  return /^https?:\/\//i.test(s) ? s.split('?')[0].replace(/\/$/, '') : '';
};
const clean = (v: unknown) => str(v).replace(/\s*—\s*/g, ', ').replace(/\[(\d+|source)\]/gi, '').trim();

/** What the table already has, so the agent doesn't bring it back. */
async function knownKeys(supabase: SupabaseClient, listId: string) {
  const { data } = await supabase.from('list_rows').select('dedupe_key, data').eq('list_id', listId).order('id', { ascending: false }).limit(400);
  return (data ?? []).map((r: any) => str(r.data?.company_url) || str(r.data?.linkedin_url) || str(r.data?.company_name)).filter(Boolean);
}

export async function findContext(supabase: SupabaseClient, list: List) {
  const cfg = list.source_config ?? {};
  return {
    for: `Table "${list.name}": an AI signal agent that adds a row for each new ${cfg.entity === 'people' ? 'person' : 'company'} it finds.`,
    instructions: str(cfg.prompt),
    entity: cfg.entity === 'people' ? 'people' : 'companies',
    max_rows: maxRows(cfg),
    today: new Date().toISOString().slice(0, 10),
    already_in_table: await knownKeys(supabase, list.id),
    rules: rules(cfg),
    hit_schema: HIT_SCHEMA,
  };
}

/** Hits → table rows, deduped against the table. Returns how many rows were added. */
export async function writeHits(supabase: SupabaseClient, list: List, raw: unknown, engineLabel: string): Promise<number> {
  const hits = Array.isArray((raw as any)?.hits) ? (raw as any).hits : Array.isArray(raw) ? raw : [];
  const cfg = list.source_config ?? {};
  const people = cfg.entity === 'people';
  const today = new Date().toISOString().slice(0, 10);
  const rows = new Map<string, Record<string, unknown>>();
  for (const h of hits.slice(0, maxRows(cfg))) {
    const company = clean(h?.company_name);
    const domain = normDomain(h?.domain);
    const personUrl = normUrl(h?.person_linkedin_url);
    const person = clean(h?.person_name);
    const source = normUrl(h?.source_url);
    if (!company && !person) continue;
    if (!source) continue; // no evidence, no row
    const key = people
      ? `agent:${personUrl || `${person.toLowerCase()}@${domain || company.toLowerCase()}`}`
      : `agent:${domain || company.toLowerCase()}`;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(str(h?.signal_date)) ? str(h?.signal_date) : null;
    const data: Record<string, unknown> = {
      company_name: company || null,
      company_url: domain || null,
      company_linkedin: normUrl(h?.company_linkedin_url) || null,
      signal_type: clean(h?.signal).slice(0, 80) || null,
      signal_detail: clean(h?.what_happened).slice(0, 1000) || null,
      signal_date: date,
      evidence_url: source,
      detected_at: today,
      ...(people ? { full_name: person || null, title: clean(h?.person_title) || null, linkedin_url: personUrl || null } : {}),
    };
    rows.set(key, Object.fromEntries(Object.entries(data).filter(([, v]) => v != null)));
  }
  if (!rows.size) return 0;
  const payload = [...rows].map(([dedupe_key, data]) => ({
    list_id: list.id, organization_id: list.organization_id, dedupe_key, data,
    cell_meta: { _signal_agent: { engine: engineLabel, at: new Date().toISOString() } },
  }));
  const { data: inserted, error } = await supabase.from('list_rows')
    .upsert(payload, { onConflict: 'list_id,dedupe_key', ignoreDuplicates: true }).select('id');
  if (error) throw new Error(error.message);
  return inserted?.length ?? 0;
}

/** Record a finished run and when the next one is due. */
export async function finishRun(supabase: SupabaseClient, list: List, patch: { added?: number; error?: string | null; engine: string }) {
  const cfg = list.source_config ?? {};
  const days = SCHEDULE_DAYS[String(cfg.schedule)] ?? 7;
  const now = new Date();
  const { data: fresh } = await supabase.from('lead_lists').select('source_config').eq('id', list.id).maybeSingle();
  await supabase.from('lead_lists').update({
    source_config: {
      ...(fresh?.source_config ?? cfg),
      last_run_at: now.toISOString(),
      next_run_at: new Date(now.getTime() + days * 86400_000).toISOString(),
      last_added: patch.added ?? 0,
      last_error: patch.error ?? null,
      last_engine: patch.engine,
      running: false,
    },
  }).eq('id', list.id);
}

export { hasOpenRouter };

/** Run now through OpenRouter with live web search. */
export async function runViaApi(supabase: SupabaseClient, list: List): Promise<number> {
  const key = await openRouterKey(supabase, list.organization_id);
  const ctx = await findContext(supabase, list);
  const system = [
    'You are a research agent that finds buying signals for a sales team using live web search.',
    ...ctx.rules,
    `Reply with only a JSON object, no markdown, of this shape: {"hits": [{"company_name", "domain", "company_linkedin_url", "person_name", "person_title", "person_linkedin_url", "signal", "what_happened", "signal_date", "source_url"}]}. Use null for anything you cannot confirm.`,
  ].join('\n');
  const user = `Today is ${ctx.today}.\n\nWhat to find:\n${ctx.instructions}\n\nAlready in the table (skip these):\n${ctx.already_in_table.slice(0, 200).join(', ') || '(nothing yet)'}`;
  const res = await llmChatCompletion({
    model: API_MODEL,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: 0,
    max_tokens: 6000,
    openRouterApiKey: key,
    timeoutMs: 140_000,
    extraBody: { plugins: [{ id: 'web', max_results: 10 }] },
  });
  const text = String(res.content ?? '').replace(/```(json)?/g, '');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return 0;
  let parsed: unknown;
  try { parsed = JSON.parse(m[0]); } catch { throw new Error('The model returned malformed JSON.'); }
  return await writeHits(supabase, list, parsed, API_MODEL);
}

/** Queue a run for the org's own agent. Returns the task id (null when one is already open). */
export async function queueForAgent(supabase: SupabaseClient, list: List): Promise<string | null> {
  return await openTask(supabase, {
    organization_id: list.organization_id,
    kind: 'find_rows',
    subject_type: 'list',
    subject_id: list.id,
    title: `Find new rows for "${list.name}"`,
    priority: 5,
    payload: { list_id: list.id },
    source: 'table',
  });
}

export async function loadList(supabase: SupabaseClient, listId: string, orgId?: string): Promise<List | null> {
  let q = supabase.from('lead_lists').select('id, organization_id, name, source_config, status')
    .eq('id', listId).eq('source_type', 'table').eq('source_config->>kind', 'signal_agent');
  if (orgId) q = q.eq('organization_id', orgId);
  const { data } = await q.maybeSingle();
  return data && data.status !== 'archived' ? (data as List) : null;
}

/** Is one of the org's agents online and taking find_rows tasks (or every kind)? */
export async function agentOnline(supabase: SupabaseClient, orgId: string): Promise<boolean> {
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data } = await supabase.from('agent_runners').select('kinds').eq('organization_id', orgId).gte('last_seen_at', since);
  return (data ?? []).some((r: any) => !r.kinds?.length || r.kinds.includes('find_rows'));
}

async function hasOpenRouter(supabase: SupabaseClient, orgId: string) {
  try { await openRouterKey(supabase, orgId); return true; } catch { return false; }
}

/**
 * Start one run. On the agent engine (the default) it goes to the org's own agent when one is
 * online, else straight to OpenRouter when the org has a key, else it waits in the queue.
 * Orgs that run AI on their key (ai_engine = 'api') always use OpenRouter.
 */
export async function startRun(supabase: SupabaseClient, list: List): Promise<{ engine: 'agent' | 'api'; added?: number; queued?: boolean }> {
  let engine = await aiEngine(supabase, list.organization_id);
  if (engine === 'agent' && !(await agentOnline(supabase, list.organization_id)) && (await hasOpenRouter(supabase, list.organization_id))) engine = 'api';
  const startedAt = new Date().toISOString();
  await supabase.from('lead_lists').update({
    source_config: { ...list.source_config, running: true, started_at: startedAt, last_error: null },
  }).eq('id', list.id);
  if (engine === 'agent') {
    await queueForAgent(supabase, list);
    return { engine, queued: true };
  }
  try {
    const added = await runViaApi(supabase, list);
    await finishRun(supabase, list, { added, engine: API_MODEL });
    return { engine, added };
  } catch (e) {
    await finishRun(supabase, list, { added: 0, error: (e as Error).message.slice(0, 300), engine: API_MODEL });
    throw e;
  }
}
