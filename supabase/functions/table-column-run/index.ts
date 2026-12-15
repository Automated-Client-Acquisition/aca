/**
 * Column runs for data tables (the ▶ buttons).
 *
 * User actions (JWT or aca_ token, org-checked):
 *   POST { action: 'providers', organization_id }
 *        → which enrichment providers have a working key
 *   POST { action: 'start', organization_id, list_id, column_id, scope: 'all'|'empty'|'rows', row_ids?, row_limit? }
 *        → queue a run and start it
 * Worker (service-role key only; also the per-minute cron):
 *   POST { action: 'work', run_id? }
 *
 * Column types run here:
 *   waterfall  config { kind: 'email'|'phone', providers: [...], inputs: { first_name, last_name, full_name,
 *              company_domain, company_name, linkedin_url } }  (values are column keys)
 *              Tries providers in order and stops at the first hit.
 *   enrichment config.kind 'investors' (see _shared/vc-referrals.ts) or 'people' (see _shared/people-at-company.ts:
 *              Find people at company, writing people into the column's linked people table)
 *   ai         config { prompt (with {{Column name}} placeholders), model? }
 *              On the agent engine (the default, organizations.settings.ai_engine != 'api') AI rows
 *              are queued as research_rows tasks for the org's own agent (Claude, Codex or Grok)
 *              instead of calling OpenRouter; tests and "describe it" drafts are tasks too.
 *   enrichment config.kind 'http_request' sends a configured HTTPS request for each selected row.
 *
 * Each cell gets data[col.key] = value and cell_meta[col.key] = { status, provider, steps, error, at }.
 * Rows are read by id (keyset) and written 25 at a time with apply_list_cells.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { authenticateRequest, AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { applyRowFilter, withRunIf, type RowFilterSpec } from '../_shared/data-tables.ts';
import { isAutomationColumn, makeSendToAutomation } from '../_shared/table-send.ts';
import {
  deleteHttpCredential, HttpRequestConfigurationError, isHttpRequestColumn, listHttpCredentials, makeHttpRequest, saveHttpCredential,
} from '../_shared/table-http-request.ts';
import { kickTableHttpImport, previewTableHttpImport, startTableHttpImport } from '../_shared/table-http-import.ts';
import { getTableRefresh, isSchedulableTableColumn, refreshTableNow, setTableRefresh, TableRefreshConfigurationError } from '../_shared/table-refresh.ts';
import { makeTableFormula, TableFormulaConfigurationError } from '../_shared/table-formula.ts';
import { isCrossTableColumn, makeCrossTableRunner, TableCrossTableConfigurationError } from '../_shared/table-cross-table.ts';
import { getNativeHttpRunConfig, isNativeTableIntegrationColumn, isNativeTableIntegrationWrite, makeNativeTableIntegration } from '../_shared/table-native-integrations.ts';
import { isCustomTableWaterfallColumn, makeCustomTableWaterfall } from '../_shared/table-custom-waterfall.ts';
import { handleWaterfallPresetAction } from '../_shared/table-waterfall-presets.ts';
import { llmChatCompletion } from '../_shared/llm-client.ts';
import {
  ADAPTERS, AiConfigurationError, PROMPT_COLUMN_SELECT, PROVIDER_TYPES, makeAi, makeSignal, makeWaterfall, openRouterKey, providerKeys, resolveAiSpec, str, type CellResult, type PromptColumn, type Row,
} from '../_shared/table-runners.ts';
import { orgDataProviders } from '../_shared/data-providers/registry.ts';
import { signalsForCompany } from '../_shared/signal-context.ts';
import { makeInvestors } from '../_shared/vc-referrals.ts';
import { isPeopleColumn, makePeopleAtCompany, preparePeopleTable, previewPeople } from '../_shared/people-at-company.ts';
import { aiEngine, normalizeAgentDraft, queueDraft, queueInline, queueTableRows, rowLabel } from '../_shared/agent-research.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const RUN_BUDGET_MS = 100_000;
const BATCH = 25;
const MAX_ROW_IDS = 10_000;

const CONCURRENCY: Record<string, number> = { waterfall: 25, ai: 25, signal: 25, formula: 50 };
const BLOCK = 100;
/** Investors columns read several web pages per row (up to ~110s): small blocks, and start no new
 *  block after 30s, so a block always ends inside the 150s lease. */
const isInvestors = (col: any) => col?.type === 'enrichment' && col?.config?.kind === 'investors';
const INVESTORS_CONCURRENCY = 4;
const INVESTORS_BUDGET_MS = 30_000;
/** Find people: one provider search per company row. */
const PEOPLE_CONCURRENCY = 8;
const HTTP_CONCURRENCY = 3;

async function formulaColumns(supabase: SupabaseClient, listId: string, organizationId: string, exclude?: string) {
  const { data, error } = await supabase.from('list_columns').select('key')
    .eq('list_id', listId).eq('organization_id', organizationId);
  if (error) throw error;
  return (data ?? []).filter(({ key }) => key !== exclude);
}

/** Describe an agent in plain words → name, inputs, instructions, outputs, use case. */
async function draftAgent(supabase: any, organizationId: string, request: string, columnNames: string[]) {
  const openRouterApiKey = await openRouterKey(supabase, organizationId);
  const res = await llmChatCompletion({
    model: 'anthropic/claude-sonnet-4.5',
    messages: [
      { role: 'system', content: `You design a reusable AI research agent for B2B sales. It runs once per row (a person or company) and fills output fields.
${columnNames.length ? `Columns that will usually be available as inputs: ${columnNames.join(', ')}\n` : ''}
Reply with JSON only:
{"name": "2-4 words", "description": "one sentence: what it finds", "use_case": "web" | "content" | "classify",
 "inputs": [{"name": "Company domain", "description": "..."}],
 "instructions": "step-by-step instructions that reference inputs as {{Input name}}; say where to look, how to verify it's the right company/person, and what to return",
 "outputs": [{"name": "Pricing page", "type": "url|text|number|boolean", "description": "what goes in it"}],
 "categories": ["only for classify"]}

Use "web" when it needs live facts from the internet, "classify" for a fixed set of labels, else "content". 1-3 inputs, 1-5 outputs; add a short "Reasoning" or "Evidence" text output when the answer is a judgement. Never use em dashes.` },
      { role: 'user', content: request },
    ],
    temperature: 0.2,
    max_tokens: 1500,
    openRouterApiKey,
    timeoutMs: 60_000,
  });
  const m = String(res.content ?? '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Claude did not return an agent. Try describing it differently.');
  return normalizeAgentDraft(JSON.parse(m[0]));
}

/** Turn a plain-English request into an AI column: name, use case, prompt with {{Column}} placeholders. */
async function draftAiColumn(supabase: any, organizationId: string, listId: string, request: string) {
  const openRouterApiKey = await openRouterKey(supabase, organizationId);
  const { data: columns } = await supabase.from('list_columns').select('key, name, type').eq('list_id', listId).order('position');
  const { data: sample } = await supabase.from('list_rows').select('data').eq('list_id', listId).order('id').limit(1).maybeSingle();
  const cols = (columns ?? []).map((c: any) => `- ${c.name}${sample?.data?.[c.key] != null ? ` (e.g. ${String(sample.data[c.key]).slice(0, 60)})` : ''}`).join('\n');
  const res = await llmChatCompletion({
    model: 'anthropic/claude-sonnet-4.5',
    messages: [
      { role: 'system', content: `You set up an AI column in a sales spreadsheet. Each row is a person or company. The AI runs once per row with your prompt, where {{Column name}} is replaced by that row's value.

Columns in the table:
${cols}

Reply with JSON only:
{"name": "short column name, 1-3 words", "use_case": "content", "classify" or "web", "prompt": "the per-row instruction using {{Column name}} placeholders with exact column names", "categories": ["only for classify: 2-8 short labels"]}

Use "classify" when the user wants each row put into a fixed set of labels (seniority, industry bucket, yes/no fit). Use "web" when the answer needs facts that are not in the columns and must be looked up online (what the company sells, funding, headcount, recent news, tech stack, who the CEO is). Otherwise "content". Write the prompt as a direct instruction to fill one cell, say what to return and how short. Never use em dashes.` },
      { role: 'user', content: request },
    ],
    temperature: 0.2,
    max_tokens: 800,
    openRouterApiKey,
    timeoutMs: 45_000,
  });
  const text = String(res.content ?? '');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Claude did not return a column. Try describing it differently.');
  const out = JSON.parse(m[0]);
  return {
    name: String(out.name ?? 'AI column').slice(0, 60),
    use_case: ['classify', 'web'].includes(out.use_case) ? out.use_case : 'content',
    prompt: String(out.prompt ?? ''),
    categories: Array.isArray(out.categories) ? out.categories.map(String).slice(0, 12) : [],
  };
}


const retryableCellFilter = (key: string) => `cell_meta->${key}.is.null,cell_meta->${key}->>status.in.(error,queued)`;

/** An HTTP error can follow a successful external write. A fresh-cell run leaves it alone. */
function emptyCells<T extends { is: (key: string, value: null) => T; or: (filter: string) => T }>(query: T, key: string, http: boolean, runId?: string): T {
  if (!http) return query.or(retryableCellFilter(key));
  if (runId) return query.or(`cell_meta->${key}.is.null,cell_meta->${key}->>http_attempt.eq.${runId}`);
  return query.is(`cell_meta->${key}`, null);
}

function selectedWindow(run: any, cursor: number): number[] | null {
  if (run.scope !== 'rows') return null;
  return (run.row_ids ?? []).filter((id: number) => id > cursor && id <= run.max_row_id).slice(0, BLOCK);
}

async function runIsCancelled(supabase: any, runId: string): Promise<boolean> {
  const { data, error } = await supabase.from('list_column_runs').select('status').eq('id', runId).single();
  if (error) throw error;
  return data.status === 'cancelled';
}

async function finish(supabase: any, runId: string, patch: Record<string, unknown>) {
  let query = supabase.from('list_column_runs').update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq('id', runId);
  if (patch.status === 'done' || patch.status === 'failed') query = query.in('status', ['queued', 'running']);
  const { error } = await query;
  if (error) throw error;
}

async function work(supabase: any, run: any): Promise<'done' | 'paused' | 'failed' | 'cancelled' | 'waiting'> {
  const started = Date.now();
  const { data: savedColumn } = await supabase.from('list_columns').select('*').eq('id', run.column_id)
    .eq('organization_id', run.organization_id).eq('list_id', run.list_id).maybeSingle();
  if (!savedColumn) { await finish(supabase, run.id, { status: 'failed', error: 'The column was deleted.', finished_at: new Date().toISOString() }); return 'failed'; }
  const outreach = savedColumn.config?.outreach_route;
  if (outreach) {
    const cutoff = Number(outreach.cutoff);
    const validScope = Number.isSafeInteger(cutoff) && cutoff >= 0 && (
      (run.outreach_scope === 'future' && Number(run.cursor) >= cutoff) ||
      (run.outreach_scope === 'existing' && Number(run.max_row_id) <= cutoff)
    );
    if (!savedColumn.config.auto_run || !validScope || run.scope !== 'empty') {
      await finish(supabase, run.id, { status: 'cancelled', error: 'Use Outreach routing to start this route.', finished_at: new Date().toISOString() });
      return 'cancelled';
    }
    const { data: target, error } = await supabase.rpc('table_outreach_destination', {
      p_org: run.organization_id, p_list: run.list_id, p_kind: outreach.kind, p_id: outreach.destination_id,
    });
    if (error || target?.status !== 'active' || target?.blocked_reason) {
      await finish(supabase, run.id, { status: 'cancelled', error: 'The destination is unavailable or already fed by this Table.', finished_at: new Date().toISOString() });
      return 'cancelled';
    }
  }
  if ((run.scheduled || run.dependency_run) && !isSchedulableTableColumn(savedColumn)) {
    await finish(supabase, run.id, { status: 'cancelled', error: 'The column no longer supports automatic runs.', finished_at: new Date().toISOString() });
    return 'cancelled';
  }

  const native = isNativeTableIntegrationColumn(savedColumn);
  const http = isHttpRequestColumn(savedColumn) || native;
  if (http !== (run.http_config != null) || (native !== (run.http_config?.kind === 'native_integration'))) {
    await finish(supabase, run.id, { status: 'failed', error: 'The action needs a new run.', finished_at: new Date().toISOString() });
    return 'failed';
  }
  const col = http ? { ...savedColumn, config: run.http_config } : savedColumn;

  if (col.type === 'ai' && run.engine === 'agent') {
    try {
      await resolveAiSpec(supabase, col.config, run.organization_id);
    } catch (error) {
      if (!(error instanceof AiConfigurationError)) throw error;
      await finish(supabase, run.id, { status: 'failed', error: error.message, finished_at: new Date().toISOString() });
      return 'failed';
    }
    return await queueForAgent(supabase, run, col, started);
  }

  let runner: ((row: Row) => Promise<CellResult>) & { web?: boolean };
  try {
    if (col.type === 'waterfall') runner = makeWaterfall(col, await providerKeys(supabase, run.organization_id), { supabase, organizationId: run.organization_id });
    else if (col.type === 'ai') {
      const { data: columns } = await supabase.from('list_columns').select(PROMPT_COLUMN_SELECT).eq('list_id', run.list_id);
      runner = await makeAi(supabase, col, columns ?? [], run.organization_id);
    } else if (col.type === 'signal') runner = makeSignal(supabase, col, signalsForCompany);
    else if (isInvestors(col)) runner = await makeInvestors(supabase, col, run.organization_id);
    else if (isPeopleColumn(col)) runner = await makePeopleAtCompany(supabase, col, run.organization_id);
    else if (isAutomationColumn(col)) runner = await makeSendToAutomation(supabase, col, run.organization_id);
    else if (col.type === 'formula') runner = makeTableFormula(col.config, await formulaColumns(supabase, run.list_id, run.organization_id, col.key));
    else if (isCrossTableColumn(col)) runner = await makeCrossTableRunner(supabase, col, run.organization_id);
    else if (isCustomTableWaterfallColumn(col)) runner = await makeCustomTableWaterfall(supabase, col, run.organization_id);
    else if (native) runner = await makeNativeTableIntegration(supabase, col, run.organization_id, run.id);
    else if (http) runner = await makeHttpRequest(supabase, run.organization_id, col.config, { id: run.id });
    else throw new Error(`Columns of type "${col.type}" can't be run yet.`);
  } catch (e) {
    await finish(supabase, run.id, { status: 'failed', error: (e as Error).message, finished_at: new Date().toISOString() });
    return 'failed';
  }

  // Web research calls take 10-40s each and hit search; keep fewer in flight.
  // One row at a time for automations: two rows for the same person must not create two contacts.
  const concurrency = http ? HTTP_CONCURRENCY : isAutomationColumn(col) || col.config?.kind === 'table_route' ? 1 : isInvestors(col) ? INVESTORS_CONCURRENCY : isPeopleColumn(col) ? PEOPLE_CONCURRENCY
    : runner.web ? 10 : (CONCURRENCY[col.type] ?? 5);
  const budget = runner.web ? 30_000 : isInvestors(col) ? INVESTORS_BUDGET_MS : RUN_BUDGET_MS;
  const blockSize = http || col.type === 'ai' || isInvestors(col) || col.config?.kind === 'table_route' ? concurrency : BLOCK;
  let { cursor, processed, found, not_found: notFound, errors, credits } = run;

  while (Date.now() - started < budget) {
    if (await runIsCancelled(supabase, run.id)) { await finish(supabase, run.id, { finished_at: new Date().toISOString() }); return 'cancelled'; }

    const left = run.row_limit ? run.row_limit - processed : Infinity;
    if (left <= 0) break;

    const selected = selectedWindow(run, cursor);
    if (selected?.length === 0) break;
    let q = supabase.from('list_rows').select('id, data, cell_meta, contact_id').eq('list_id', run.list_id)
      .gt('id', cursor).lte('id', run.max_row_id).order('id').limit(Math.min(blockSize, left));
    if (http) q = q.eq('organization_id', run.organization_id);
    if (run.scope === 'empty') q = outreach ? q.is(`cell_meta->${col.key}`, null) : emptyCells(q, col.key, http, run.id);
    if (selected) q = q.in('id', selected);
    q = applyRowFilter(q, withRunIf(run.filter, col));
    const { data: fetched, error } = outreach ? await supabase.rpc('table_outreach_rows', {
      p_org: run.organization_id, p_list: run.list_id, p_column: col.id,
      p_cursor: cursor, p_max: run.max_row_id, p_limit: Math.min(blockSize, left), p_scope: run.outreach_scope,
    }) : await q;
    if (error) { await finish(supabase, run.id, { error: `Reading rows failed: ${error.message}` }); return 'paused'; }
    if (!fetched?.length) {
      if (!selected) break;
      cursor = selected[selected.length - 1];
      continue;
    }
    const except = new Set<number>((run.except_ids ?? []).map(Number));
    const rows = fetched.filter((r: Row) => !except.has(r.id));
    if (!rows.length) { cursor = fetched[fetched.length - 1].id; continue; }
    if (http && await runIsCancelled(supabase, run.id)) return 'cancelled';

    // Columns that can batch their lookups (signals) load the whole block up front.
    if (typeof (runner as any).prefetch === 'function') await (runner as any).prefetch(rows);
    // A rolling pool: a slow cell never holds up the other slots.
    const block: Row[] = rows;
    const results: Array<{ id: number; r: CellResult }> = new Array(block.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, block.length) }, async () => {
      while (next < block.length) {
        const i = next++;
        results[i] = { id: block[i].id, r: await runner(block[i]) };
      }
    });
    if (http) {
      // The HTTP runner saves each cell and its attempt together, even if a stop arrives mid-block.
      const outcomes = await Promise.allSettled(workers);
      const failure = outcomes.find((outcome) => outcome.status === 'rejected');
      if (failure) throw failure.reason;
    } else {
      await Promise.all(workers);
      if (await runIsCancelled(supabase, run.id)) return 'cancelled';
      for (let i = 0; i < results.length; i += BATCH) {
        const updates = results.slice(i, i + BATCH).map(({ id, r }) => ({ id, data: { [col.key]: r.value, ...(r.extra ?? {}) }, meta: { [col.key]: r.meta } }));
        const { error: wErr } = await supabase.rpc('apply_list_cells', { p_list_id: run.list_id, p_updates: updates });
        if (wErr) { await finish(supabase, run.id, { error: `Saving cells failed: ${wErr.message}` }); return 'paused'; }
      }
    }
    if (typeof (runner as any).flush === 'function') await (runner as any).flush();
    for (const { r } of results) {
      processed++; credits += r.credits;
      if (r.outcome === 'found') found++; else if (r.outcome === 'not_found') notFound++; else errors++;
    }
    cursor = fetched[fetched.length - 1].id;
    const { error: checkpointError } = await supabase.from('list_column_runs').update({
      cursor, processed, found, not_found: notFound, errors, credits, attempts: 0, error: null, updated_at: new Date().toISOString(),
    }).eq('id', run.id);
    if (checkpointError) throw checkpointError;
    if (http && await runIsCancelled(supabase, run.id)) return 'cancelled';
    // People just landed in the linked table: start its auto-run columns (Work email) on them now.
    if (isPeopleColumn(col) && col.config?.target_list_id) {
      const { error: qErr } = await supabase.rpc('enqueue_auto_run_columns', { p_list_id: col.config.target_list_id });
      if (qErr) console.error('enqueue_auto_run_columns failed', qErr.message);
    }
  }

  const more = await (async () => {
    if (run.row_limit && processed >= run.row_limit) return false;
    const selected = selectedWindow(run, cursor);
    if (selected) return selected.length > 0;
    let q = supabase.from('list_rows').select('id').eq('list_id', run.list_id).gt('id', cursor).lte('id', run.max_row_id).limit(1);
    if (http) q = q.eq('organization_id', run.organization_id);
    if (run.scope === 'empty') q = emptyCells(q, col.key, http, run.id);
    q = applyRowFilter(q, withRunIf(run.filter, col));
    const { data, error } = await q;
    if (error) throw error;
    return !!data?.length;
  })();
  if (!more) {
    if (await runIsCancelled(supabase, run.id)) return 'cancelled';
    await finish(supabase, run.id, { status: 'done', finished_at: new Date().toISOString() });
    // New emails may now exist: let lists that sync from this table (sequence sources) pick them up.
    if (!http) await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
      body: JSON.stringify({ action: 'sync', table_id: run.list_id }),
    }).catch((e) => console.error('table sync kick failed', e));
    return 'done';
  }
  await finish(supabase, run.id, {});
  return 'paused';
}

// Rows waiting on the agent at once per run: enough to keep a few runners busy, small enough to stop cleanly.
const AGENT_WINDOW = 500;

/**
 * Agent engine: queue the run's rows as research_rows tasks (10 per task) instead of calling a model.
 * The agent's complete_task writes the cells and counts them (record_agent_cells), and kicks this worker
 * again while rows are left to queue. Cells waiting on the agent show status 'queued'.
 */
async function queueForAgent(supabase: any, run: any, col: any, started: number): Promise<'done' | 'paused' | 'cancelled' | 'waiting'> {
  let { cursor, queued } = run;
  const release = async (patch: Record<string, unknown> = {}) => {
    const { error } = await supabase.from('list_column_runs').update({
      cursor, queued, attempts: 0, error: null, updated_at: new Date().toISOString(), ...patch,
    }).eq('id', run.id).in('status', ['queued', 'running']);
    if (error) throw error;
  };

  while (Date.now() - started < RUN_BUDGET_MS) {
    const { data: live } = await supabase.from('list_column_runs').select('status, processed').eq('id', run.id).single();
    if (live?.status === 'cancelled') {
      await cancelAgentTasks(supabase, [run.id]);
      await finish(supabase, run.id, { finished_at: new Date().toISOString() });
      return 'cancelled';
    }
    const waiting = queued - (live?.processed ?? 0);
    // Enough queued: the agent's completions kick us again (and the cron looks every minute).
    if (waiting >= AGENT_WINDOW) { await release({ locked_until: new Date(Date.now() + 60_000).toISOString() }); return 'waiting'; }
    const left = run.row_limit ? run.row_limit - queued : Infinity;
    if (left <= 0) break;

    const selected = selectedWindow(run, cursor);
    if (selected?.length === 0) break;
    let q = supabase.from('list_rows').select('id').eq('list_id', run.list_id)
      .gt('id', cursor).lte('id', run.max_row_id).order('id').limit(Math.min(BLOCK, left, AGENT_WINDOW - waiting));
    if (run.scope === 'empty') q = q.or(retryableCellFilter(col.key));
    if (selected) q = q.in('id', selected);
    q = applyRowFilter(q, withRunIf(run.filter, col));
    const { data: fetched, error } = await q;
    if (error) { await finish(supabase, run.id, { error: `Reading rows failed: ${error.message}` }); return 'paused'; }
    if (!fetched?.length) {
      if (!selected) break;
      cursor = selected[selected.length - 1];
      continue;
    }
    const except = new Set<number>((run.except_ids ?? []).map(Number));
    const ids: number[] = fetched.map((r: { id: number }) => r.id).filter((id: number) => !except.has(id));
    cursor = fetched[fetched.length - 1].id;
    if (!ids.length) { await release(); continue; }

    const at = new Date().toISOString();
    for (let i = 0; i < ids.length; i += BATCH) {
      const updates = ids.slice(i, i + BATCH).map((id) => ({ id, data: {}, meta: { [col.key]: { status: 'queued', engine: 'agent', at } } }));
      const { error: writeError } = await supabase.rpc('apply_list_cells', { p_list_id: run.list_id, p_updates: updates });
      if (writeError) throw writeError;
    }
    if (await runIsCancelled(supabase, run.id)) return 'cancelled';
    await queueTableRows(supabase, run, col.name, ids);
    if (await runIsCancelled(supabase, run.id)) {
      await cancelAgentTasks(supabase, [run.id]);
      return 'cancelled';
    }
    queued += ids.length;
    await release();
  }

  const more = await (async () => {
    if (run.row_limit && queued >= run.row_limit) return false;
    const selected = selectedWindow(run, cursor);
    if (selected) return selected.length > 0;
    let q = supabase.from('list_rows').select('id').eq('list_id', run.list_id).gt('id', cursor).lte('id', run.max_row_id).limit(1);
    if (run.scope === 'empty') q = q.or(retryableCellFilter(col.key));
    q = applyRowFilter(q, withRunIf(run.filter, col));
    const { data, error } = await q;
    if (error) throw error;
    return !!data?.length;
  })();
  if (more) { await release({ locked_until: null }); return 'paused'; }

  // Everything is queued. Done once every row is back; if the tasks are gone without answers, close the run.
  await release({ queued_all: true, locked_until: new Date(Date.now() + 10 * 60_000).toISOString() });
  const { data: done, error: countError } = await supabase.rpc('record_agent_cells', { p_run: run.id, p_processed: 0, p_found: 0, p_not_found: 0, p_errors: 0 });
  if (countError) throw countError;
  if (done?.status === 'done') return 'done';
  if (done?.status === 'cancelled') return 'cancelled';
  const { count } = await supabase.from('agent_tasks').select('id', { count: 'exact', head: true })
    .eq('kind', 'research_rows').eq('payload->>run_id', run.id).in('status', ['open', 'claimed']);
  if (!count) {
    await finish(supabase, run.id, { status: 'done', finished_at: new Date().toISOString(), error: `${Math.max(0, queued - (done?.processed ?? 0))} rows came back without an answer. Run "empty and errored" to retry them.` });
    return 'done';
  }
  return 'waiting';
}

async function cancelAgentTasks(supabase: any, runIds: string[]) {
  for (const id of runIds) {
    const { error } = await supabase.from('agent_tasks').update({ status: 'cancelled', result: { reason: 'The column run was stopped' }, completed_at: new Date().toISOString(), claim_expires_at: null })
      .eq('kind', 'research_rows').eq('payload->>run_id', id).in('status', ['open', 'claimed']);
    if (error) throw error;
  }
}

function kick(runId: string) {
  return fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-column-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ action: 'work', run_id: runId }),
  }).catch((e) => console.error('kick table-column-run failed', e));
}

async function canManageHttpCredentials(req: Request, supabase: SupabaseClient, organizationId: string): Promise<boolean> {
  if (isServiceRoleRequest(req)) return true;
  const caller = await authenticateRequest(req, supabase);
  const { data: role, error } = await supabase.rpc('get_user_org_role', {
    p_user_id: caller.user_id, p_organization_id: organizationId,
  });
  if (error) throw error;
  return ['owner', 'admin', 'super_admin'].includes(role);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    if (action === 'work') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const job = (async () => {
        const { data: claimed, error } = await supabase.rpc('claim_list_column_run', { p_run_id: body.run_id ?? null, p_lease_seconds: 150 });
        if (error) { console.error('claim_list_column_run', error); return; }
        const run = Array.isArray(claimed) ? claimed[0] : claimed;
        if (!run) return;
        if (run.attempts > 8) { await finish(supabase, run.id, { status: 'failed', error: run.error ?? 'The run kept stopping without progress.', finished_at: new Date().toISOString() }); return; }
        const outcome = await work(supabase, run).catch(async (e) => {
          console.error('column run crashed', run.id, e);
          await finish(supabase, run.id, { error: String((e as Error)?.message ?? e) });
          return 'paused' as const;
        });
        if (outcome === 'paused') await kick(run.id);
      })();
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(job); return json({ accepted: true }); }
      await job;
      return json({ done: true });
    }

    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);
    // Never derive ownership from request body or a workspace/API token.
    const subscriptionOwner = async () => {
      if (isServiceRoleRequest(req)) return null;
      const caller = await authenticateRequest(req, supabase);
      return caller.auth_method === 'jwt' && caller.organization_id === organizationId ? caller.user_id : null;
    };

    if (action === 'outreach_route') {
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const { data, error } = await supabase.rpc('manage_table_outreach_route', {
        p_org: organizationId, p_list: body.list_id, p_user: caller?.user_id ?? null,
        p_action: body.mode, p_body: body,
      });
      if (error) return json({ success: false, error: error.message }, 400);
      if (data?.run_id) {
        const job = kick(data.run_id);
        // @ts-ignore EdgeRuntime exists in Supabase edge functions
        if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(job);
      }
      return json({ success: true, ...data });
    }

    if (['waterfall_presets', 'waterfall_save_preset', 'waterfall_delete_preset'].includes(action)) {
      return json(await handleWaterfallPresetAction(supabase, organizationId, action, body));
    }

    if (action === 'get_table_refresh' || action === 'set_table_refresh' || action === 'refresh_table_now') {
      const listId = String(body.list_id ?? '');
      if (action === 'get_table_refresh') {
        return json({ success: true, ...(await getTableRefresh(supabase, organizationId, listId)) });
      }
      if (action === 'set_table_refresh') {
        return json({ success: true, ...(await setTableRefresh(supabase, organizationId, listId, body)) });
      }
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const result = await refreshTableNow(supabase, organizationId, listId, caller?.user_id ?? null);
      return json({ success: true, ...result });
    }

    if (action === 'preview_table_column') {
      const { data: list, error } = await supabase.from('lead_lists').select('id')
        .eq('id', body.list_id).eq('organization_id', organizationId).eq('source_type', 'table').maybeSingle();
      if (error) throw error;
      if (!list) return json({ success: false, error: 'Table not found.' }, 404);
      const config = body.config;
      const column = { type: body.column_type, list_id: list.id, config };
      let runner: (row: Row) => Promise<CellResult>;
      if (body.column_type === 'formula') {
        runner = makeTableFormula(config, await formulaColumns(supabase, list.id, organizationId, body.column_key));
      } else if (body.column_type === 'enrichment' && config?.kind === 'table_lookup') {
        runner = await makeCrossTableRunner(supabase, column, organizationId);
      } else if (isNativeTableIntegrationColumn(column) &&
        (body.validate_only === true || !isNativeTableIntegrationWrite(column))) {
        runner = await makeNativeTableIntegration(supabase, column, organizationId);
      } else if (isCustomTableWaterfallColumn(column)) {
        runner = await makeCustomTableWaterfall(supabase, column, organizationId);
      } else {
        return json({ success: false, error: 'Choose a formula, lookup, or read-only action to preview.' }, 400);
      }
      if (body.validate_only === true) return json({ success: true });
      const rows = supabase.from('list_rows').select('id, data, cell_meta')
        .eq('list_id', list.id).eq('organization_id', organizationId);
      const { data: row, error: rowError } = await applyRowFilter(rows, withRunIf(null, { config })).order('id').limit(1).maybeSingle();
      if (rowError) throw rowError;
      if (!row) return json({ success: false, error: 'Add a matching row to test this column.' }, 400);
      const result = await runner(row);
      return json({ success: true, result: { value: result.value, status: result.outcome, error: result.meta.error ?? null } });
    }

    if (action === 'http_import_preview') {
      return json({ success: true, ...(await previewTableHttpImport(supabase, organizationId, body.config)) });
    }

    if (action === 'http_import_start') {
      const caller = isServiceRoleRequest(req) ? null : await authenticateRequest(req, supabase);
      const result = await startTableHttpImport(supabase, organizationId, caller?.user_id ?? null, body);
      const start = kickTableHttpImport(result.job_id);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions.
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(start);
      return json({ success: true, ...result });
    }

    if (action === 'http_credentials') {
      const [credentials, canManage] = await Promise.all([
        listHttpCredentials(supabase, organizationId),
        canManageHttpCredentials(req, supabase, organizationId),
      ]);
      return json({ success: true, credentials, can_manage: canManage });
    }

    if (action === 'http_save_credential' || action === 'http_delete_credential') {
      if (!await canManageHttpCredentials(req, supabase, organizationId)) {
        throw new AuthError('A workspace admin can manage HTTP credentials.', 403);
      }
      if (action === 'http_save_credential') {
        const credential = await saveHttpCredential(supabase, organizationId, body);
        return json({ success: true, credential });
      }
      await deleteHttpCredential(supabase, organizationId, body.credential_id);
      return json({ success: true });
    }

    if (action === 'http_preview') {
      const config = body.config;
      if (String(config?.method ?? '').toUpperCase() !== 'GET') {
        throw new HttpRequestConfigurationError('Only GET requests can be tested here. Save and run one row to send a request.');
      }
      const { data: list, error: listError } = await supabase.from('lead_lists').select('id')
        .eq('id', body.list_id).eq('organization_id', organizationId).eq('source_type', 'table').maybeSingle();
      if (listError) throw listError;
      if (!list) return json({ success: false, error: 'Table not found.' }, 404);
      const previewRow = applyRowFilter(supabase.from('list_rows').select('id, data, cell_meta')
        .eq('list_id', list.id).eq('organization_id', organizationId), withRunIf(null, { config }));
      const { data: row, error: rowError } = await previewRow.order('id').limit(1).maybeSingle();
      if (rowError) throw rowError;
      if (!row) return json({ success: false, error: 'Add a row that passes the run rules to test this request.' }, 400);
      const runner = await makeHttpRequest(supabase, organizationId, config);
      const result = await runner(row);
      return json({ success: true, result: {
        row_id: row.id, value: result.value, status: result.outcome,
        outputs: result.extra,
        error: result.meta.error ?? null, http_status: result.meta.http_status ?? null,
      } });
    }

    if (action === 'providers') {
      // Every data provider, what it can do and whether the org has a key (registry order).
      const all = await orgDataProviders(supabase, organizationId);
      return json({ success: true, providers: all.filter((p) => ADAPTERS[p.id as keyof typeof ADAPTERS]).map((p) => ({ ...p, types: PROVIDER_TYPES[p.id] ?? [] })), all });
    }

    if (action === 'draft_ai') {
      const request = String(body.request ?? '').trim();
      if (!request) return json({ success: false, error: 'Describe what the column should do.' });
      const { data: list } = await supabase.from('lead_lists').select('id').eq('id', body.list_id).eq('organization_id', organizationId).maybeSingle();
      if (!list) return json({ success: false, error: 'Table not found.' });
      if (await aiEngine(supabase, organizationId) === 'agent') {
        const { data: cols } = await supabase.from('list_columns').select('name').eq('list_id', list.id).order('position');
        const taskId = await queueDraft(supabase, organizationId, {
          request: `Create one AI column for this table. Use exact names from the provided columns for {{placeholders}}. Instruct the agent to return one cell value and set outputs to []. User request: ${request}`,
          columns: (cols ?? []).map((c: any) => c.name), subscription_owner_id: await subscriptionOwner(),
        });
        return json({ success: true, queued: true, task_id: taskId, engine: 'agent' });
      }
      return json({ success: true, draft: await draftAiColumn(supabase, organizationId, list.id, request) });
    }

    if (action === 'draft_agent') {
      const request = String(body.request ?? '').trim();
      if (!request) return json({ success: false, error: 'Describe what the agent should find.' });
      let columnNames: string[] = [];
      if (body.list_id) {
        const { data: cols } = await supabase.from('list_columns').select('name').eq('list_id', body.list_id).eq('organization_id', organizationId).order('position');
        columnNames = (cols ?? []).map((c: any) => c.name).slice(0, 40);
      }
      if (await aiEngine(supabase, organizationId) === 'agent') {
        const taskId = await queueDraft(supabase, organizationId, { request, current: body.current ?? null, columns: columnNames, subscription_owner_id: await subscriptionOwner() });
        return json({ success: true, queued: true, task_id: taskId, engine: 'agent' });
      }
      return json({ success: true, draft: await draftAgent(supabase, organizationId, body.current ? `Change this agent: ${request}\n\nCurrent agent: ${JSON.stringify(body.current)}` : request, columnNames) });
    }

    // Test an agent (saved or unsaved) on up to 10 table rows or typed inputs. Nothing is written.
    if (action === 'agent_test') {
      const a = body.agent && typeof body.agent === 'object' ? body.agent : null;
      if (!a || !String(a.instructions ?? '').trim()) return json({ success: false, error: 'Write the instructions first.' });
      const config = {
        use_case: a.use_case, prompt: a.instructions, model: a.model, categories: a.categories ?? [],
        outputs: a.outputs ?? [], max_results: a.max_results ?? 5,
        input_map: body.input_map && typeof body.input_map === 'object' ? body.input_map : {},
      };
      let rows: Row[] = [];
      let columns: PromptColumn[] = [];
      if (Array.isArray(body.inputs_list) && body.inputs_list.length) {
        const names: string[] = (a.inputs ?? []).map((i: any) => String(i.name));
        columns = names.map((n) => ({ key: n, name: n }));
        rows = body.inputs_list.slice(0, 10).map((vals: any, i: number) => ({
          id: i + 1, data: Object.fromEntries(names.map((n) => [n, vals?.[n] ?? ''])), cell_meta: {},
        }));
      } else {
        const { data: list } = await supabase.from('lead_lists').select('id').eq('id', body.list_id).eq('organization_id', organizationId).maybeSingle();
        if (!list) return json({ success: false, error: 'Pick a table to test on, or type test inputs.' });
        const { data: cols } = await supabase.from('list_columns').select(PROMPT_COLUMN_SELECT).eq('list_id', list.id);
        columns = cols ?? [];
        const ids: number[] = (Array.isArray(body.row_ids) ? body.row_ids : []).map(Number).filter(Number.isFinite).slice(0, 10);
        let rq = supabase.from('list_rows').select('id, data, cell_meta').eq('list_id', list.id);
        rq = ids.length ? rq.in('id', ids) : rq.order('id').limit(Math.min(10, Math.max(1, Number(body.limit) || 3)));
        rows = (await rq).data ?? [];
      }
      if (!rows.length) return json({ success: false, error: 'There are no rows to test on.' });
      if (await aiEngine(supabase, organizationId) === 'agent') {
        const spec = await resolveAiSpec(supabase, { ...config, use_case: config.use_case ?? 'web' }, organizationId);
        const taskId = await queueInline(supabase, organizationId, {
          title: `Test agent "${String(a.name ?? 'Untitled agent')}" on ${rows.length} row${rows.length === 1 ? '' : 's'}`,
          spec: { ...spec, name: a.name ?? undefined },
          rows: rows.map((r) => ({ row_id: r.id, label: rowLabel(r.data, r.id), data: r.data })),
          input_map: config.input_map, columns, test: true, subscription_owner_id: await subscriptionOwner(),
        });
        return json({ success: true, queued: true, task_id: taskId, engine: 'agent', rows: rows.map((r) => ({ row_id: r.id, label: rowLabel(r.data, r.id) })) });
      }
      const runner = await makeAi(supabase, { config }, columns, organizationId);
      const results = await Promise.all(rows.map(async (r: Row) => {
        const t0 = Date.now();
        const out = await runner(r);
        const label = str(r.data.full_name) || str(r.data.company_name) || Object.values(r.data).map(str).filter(Boolean).slice(0, 2).join(' · ') || `Row ${r.id}`;
        return { row_id: r.id, label, value: out.value, fields: out.fields ?? null, status: out.outcome, error: out.meta.error ?? null, sources: out.meta.sources ?? [], ms: Date.now() - t0 };
      }));
      return json({ success: true, results });
    }

    // Try an unsaved AI column on a few rows. Nothing is written.
    if (action === 'preview') {
      const { data: list } = await supabase.from('lead_lists').select('id').eq('id', body.list_id).eq('organization_id', organizationId).maybeSingle();
      if (!list) return json({ success: false, error: 'Table not found.' });
      const config = body.config && typeof body.config === 'object' ? body.config : {};
      if (!config.agent_id && !String(config.prompt ?? '').trim()) return json({ success: false, error: 'Write the prompt first.' });
      const { data: columns } = await supabase.from('list_columns').select(PROMPT_COLUMN_SELECT).eq('list_id', list.id);
      const ids: number[] = (Array.isArray(body.row_ids) ? body.row_ids : []).map(Number).filter(Number.isFinite).slice(0, 5);
      let rq = supabase.from('list_rows').select('id, data, cell_meta').eq('list_id', list.id);
      rq = ids.length ? rq.in('id', ids) : rq.order('id').limit(Math.min(5, Math.max(1, Number(body.limit) || 3)));
      const { data: rows } = await rq;
      if (!rows?.length) return json({ success: false, error: 'There are no rows to try it on.' });
      if (await aiEngine(supabase, organizationId) === 'agent') {
        const spec = await resolveAiSpec(supabase, config, organizationId);
        const taskId = await queueInline(supabase, organizationId, {
          title: `Try ${spec.name ? `agent "${spec.name}"` : 'an AI column'} on ${rows.length} row${rows.length === 1 ? '' : 's'}`,
          spec, rows: rows.map((r: Row) => ({ row_id: r.id, label: rowLabel(r.data, r.id), data: r.data })),
          input_map: config.input_map ?? {}, columns: columns ?? [], test: true, subscription_owner_id: await subscriptionOwner(),
        });
        return json({ success: true, queued: true, task_id: taskId, engine: 'agent', rows: rows.map((r: Row) => ({ row_id: r.id, label: rowLabel(r.data, r.id) })) });
      }
      const runner = await makeAi(supabase, { config }, columns ?? [], organizationId);
      const results = await Promise.all((rows ?? []).map(async (r: Row) => {
        const out = await runner(r);
        return { row_id: r.id, label: str(r.data.full_name) || str(r.data.company_name) || `Row ${r.id}`, value: out.value, status: out.outcome, error: out.meta.error ?? null, sources: out.meta.sources ?? [], fields: out.fields ?? null };
      }));
      return json({ success: true, results });
    }

    // Which engine runs this org's AI: its own agent (default) or its OpenRouter key.
    // Find people at company: who matches at the first 50 companies (free), before saving the column.
    if (action === 'people_preview') {
      const { data: list } = await supabase.from('lead_lists').select('id').eq('id', body.list_id).eq('organization_id', organizationId).maybeSingle();
      if (!list) return json({ success: false, error: 'Table not found.' });
      return json({ success: true, ...(await previewPeople(supabase, organizationId, list.id, body.config ?? {})) });
    }

    // Find people at company: create (or reuse) the people table the column writes to.
    if (action === 'people_table') {
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const out = await preparePeopleTable(supabase, organizationId, {
        sourceListId: String(body.list_id ?? ''), targetListId: body.target_list_id ? String(body.target_list_id) : null,
        name: body.name, carry: Array.isArray(body.carry) ? body.carry.map(String) : [],
        email: body.email === true, phone: body.phone === true, userId: caller?.user_id ?? null,
      });
      return json({ success: true, ...out });
    }

    if (action === 'engine') {
      if (body.set === 'agent' || body.set === 'api') {
        const { data: org } = await supabase.from('organizations').select('settings').eq('id', organizationId).single();
        await supabase.from('organizations').update({ settings: { ...(org?.settings ?? {}), ai_engine: body.set } }).eq('id', organizationId);
      }
      const owner = await subscriptionOwner();
      let runnerQuery = supabase.from('agent_runners').select('label, agent, kinds, last_seen_at, last_claim_at')
        .eq('organization_id', organizationId);
      runnerQuery = runnerQuery.or(owner
        ? `agent.is.null,agent.neq.gemini,user_id.eq.${owner}`
        : 'agent.is.null,agent.neq.gemini');
      const [engine, { data: runners }] = await Promise.all([
        aiEngine(supabase, organizationId),
        runnerQuery.order('last_seen_at', { ascending: false }).limit(10),
      ]);
      return json({ success: true, engine, runners: runners ?? [] });
    }

    // Stop a run. The agent's open tasks for it are cancelled so nothing else is written.
    if (action === 'stop') {
      if (!body.run_id && !(body.list_id && body.column_id)) return json({ success: false, error: 'Choose a run to stop.' }, 400);
      let query = supabase.from('list_column_runs').update({
        status: 'cancelled', finished_at: new Date().toISOString(), locked_until: null,
      }).eq('organization_id', organizationId).in('status', ['queued', 'running']);
      query = body.run_id ? query.eq('id', body.run_id) : query.eq('list_id', body.list_id).eq('column_id', body.column_id);
      const { data: stopped, error } = await query.select('id, engine');
      if (error) throw error;
      await cancelAgentTasks(supabase, (stopped ?? []).filter((r: any) => r.engine === 'agent').map((r: any) => r.id));
      return json({ success: true, stopped: stopped?.length ?? 0 });
    }

    if (action === 'start') {
      const { data: col } = await supabase.from('list_columns').select('id, list_id, organization_id, type, key, config')
        .eq('id', body.column_id).maybeSingle();
      if (!col || col.organization_id !== organizationId || col.list_id !== body.list_id) return json({ success: false, error: 'Column not found.' });
      if (col.config?.outreach_route) return json({ success: false, error: 'Review existing rows in Outreach routing before enrolling them.' }, 400);
      const native = isNativeTableIntegrationColumn(col);
      const http = isHttpRequestColumn(col) || native;
      const customWaterfall = isCustomTableWaterfallColumn(col);
      if (!['waterfall', 'ai', 'signal', 'formula'].includes(col.type) && !isInvestors(col) && !isPeopleColumn(col) &&
        !isAutomationColumn(col) && !http && !isCrossTableColumn(col) && !customWaterfall) {
        return json({ success: false, error: 'This column has nothing to run.' });
      }
      const scope = ['all', 'empty', 'rows'].includes(body.scope) ? body.scope : 'empty';
      const rowIds: number[] = scope === 'rows' ? [...new Set<number>((body.row_ids ?? []).map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : [];
      if (scope === 'rows' && !rowIds.length) return json({ success: false, error: 'Select some rows first.' });
      if (rowIds.length > MAX_ROW_IDS) return json({ success: false, error: `Run at most ${MAX_ROW_IDS.toLocaleString()} selected rows at once, or run the whole column.` });
      if (col.type === 'ai') await resolveAiSpec(supabase, col.config, organizationId);
      if (col.type === 'formula') makeTableFormula(col.config, await formulaColumns(supabase, col.list_id, organizationId, col.key));
      if (isCrossTableColumn(col)) await makeCrossTableRunner(supabase, col, organizationId);
      if (customWaterfall) await makeCustomTableWaterfall(supabase, col, organizationId);
      const requestConfig = native ? getNativeHttpRunConfig(col.config) : col.config;
      if (http) {
        const { data: table, error } = await supabase.from('lead_lists').select('id')
          .eq('id', col.list_id).eq('organization_id', organizationId).eq('source_type', 'table').maybeSingle();
        if (error) throw error;
        if (!table) return json({ success: false, error: 'Table not found.' }, 404);
        if (native) await makeNativeTableIntegration(supabase, { ...col, config: requestConfig }, organizationId);
        else await makeHttpRequest(supabase, organizationId, requestConfig);
      }

      // A column-wide run replaces any active one; running a few chosen rows goes alongside it.
      if (scope !== 'rows' && !http) {
        const { data: replaced } = await supabase.from('list_column_runs').update({ status: 'cancelled', finished_at: new Date().toISOString() })
          .eq('column_id', col.id).in('status', ['queued', 'running']).select('id, engine');
        await cancelAgentTasks(supabase, (replaced ?? []).filter((r: any) => r.engine === 'agent').map((r: any) => r.id));
      }

      let lastRow = supabase.from('list_rows').select('id').eq('list_id', col.list_id);
      if (http) lastRow = lastRow.eq('organization_id', organizationId);
      const { data: last } = await lastRow.order('id', { ascending: false }).limit(1).maybeSingle();
      const { data: list } = await supabase.from('lead_lists').select('lead_count').eq('id', col.list_id).single();
      const rowLimit = Number(body.row_limit) > 0 ? Math.floor(Number(body.row_limit)) : null;
      const filter: RowFilterSpec = scope !== 'rows' && body.filter && typeof body.filter === 'object' ? body.filter : null;
      const exceptIds: number[] = scope !== 'rows' ? [...new Set((body.except_ids ?? []).map(Number).filter(Number.isFinite))].slice(0, MAX_ROW_IDS) as number[] : [];
      let pool = list?.lead_count ?? 0;
      if (scope === 'empty' || withRunIf(filter, col)) {
        let cq = supabase.from('list_rows').select('id', { count: 'exact', head: true }).eq('list_id', col.list_id);
        if (http) cq = cq.eq('organization_id', organizationId);
        if (scope === 'empty') cq = emptyCells(cq, col.key, http);
        cq = applyRowFilter(cq, withRunIf(filter, col));
        const { count } = await cq;
        if (typeof count === 'number') pool = count;
      }
      pool = Math.max(0, pool - exceptIds.length);
      const estimate = scope === 'rows' ? rowIds.length : Math.min(rowLimit ?? Infinity, pool);
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      const engine = col.type === 'ai' ? await aiEngine(supabase, organizationId) : 'api';
      const { data: run, error } = await supabase.from('list_column_runs').insert({
        engine,
        ...(engine === 'agent' && caller?.auth_method === 'jwt' && caller.organization_id === organizationId ? { subscription_owner_id: caller.user_id } : {}),
        ...(http ? { http_config: requestConfig } : {}),
        organization_id: organizationId, list_id: col.list_id, column_id: col.id, scope,
        row_ids: scope === 'rows' ? rowIds : null, row_limit: rowLimit, max_row_id: last?.id ?? 0,
        filter, except_ids: exceptIds.length ? exceptIds : null,
        total_estimate: estimate, created_by: caller?.user_id ?? null,
      }).select('id').single();
      if (http && error?.code === '23505') return json({ success: false, error: 'This column already has an active run.' }, 409);
      if (error) throw error;
      const k = kick(run.id);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(k);
      return json({ success: true, run_id: run.id, estimate, engine });
    }

    return json({ success: false, error: `Unknown action "${action}"` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    if (err instanceof TableRefreshConfigurationError) return json({ success: false, error: err.message }, err.status);
    if (err instanceof AiConfigurationError || err instanceof HttpRequestConfigurationError ||
        err instanceof TableFormulaConfigurationError || err instanceof TableCrossTableConfigurationError) return json({ success: false, error: err.message }, 400);
    console.error('table-column-run error', err);
    return json({ success: false, error: err instanceof Error ? err.message : 'Unknown error' }, 500);
  }
});
