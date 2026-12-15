/**
 * AI work done by the org's own agent (Claude, Codex or Grok) through the task queue
 * (tasks/agent-columns-on-your-agent.md). ACA lays out the work and checks the result;
 * the agent searches, reads pages and verifies on the subscription its CLI is logged into.
 *
 *   research_rows  up to 10 rows to research with one AI spec. Three sources:
 *                  a table column run   payload { run_id, list_id, column_id, row_ids }
 *                  an agent test        payload { test: true, spec, rows, input_map, columns }
 *                  a workflow AI step   payload { workflow_run_id, node_id, spec, rows, input_map, columns }
 *   draft_agent    "describe it" / "change it": payload { request, current?, columns? }
 *
 * The OpenRouter path (makeAi) stays for orgs that opt in: organizations.settings.ai_engine = 'api'.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { changedSinceLastCheck, classificationCategories, matchAiCategory, outputKey, PROMPT_COLUMN_SELECT, promptFiller, resolveAiSpec, str, type AiOutput, type AiSpec, type PromptColumn } from './table-runners.ts';

export type AiEngine = 'agent' | 'api';

/** Which engine runs this org's AI: its own agent (default) or its OpenRouter key (opt-in). */
export async function aiEngine(supabase: SupabaseClient, orgId: string): Promise<AiEngine> {
  const { data } = await supabase.from('organizations').select('settings').eq('id', orgId).maybeSingle();
  return (data?.settings as Record<string, unknown> | null)?.ai_engine === 'api' ? 'api' : 'agent';
}

export const ROWS_PER_TASK = 10;
type PayloadRow = { row_id: number; label: string; data: Record<string, unknown>; cell_meta?: Record<string, unknown> | null };

export const rowLabel = (data: Record<string, unknown>, id: number) =>
  str(data.full_name) || str(data.company_name) || str(data.name) || Object.values(data).map(str).filter(Boolean).slice(0, 2).join(' · ') || `Row ${id}`;

// ---------------------------------------------------------------------------
// What the agent is asked for

const OUTPUT_TYPES = ['text', 'url', 'number', 'boolean', 'email'];

/** JSON Schema for one row's answer. Strict-compatible (every key required, nulls allowed) so Codex accepts it too. */
export function rowSchema(spec: Pick<AiSpec, 'use_case' | 'categories' | 'outputs'>): Record<string, unknown> {
  const classify = spec.use_case === 'classify';
  const categories = classificationCategories(spec);
  const outputs = classify ? [] : spec.outputs.filter((o) => o?.name?.trim());
  const typeOf = (t?: string) => (t === 'number' ? ['number', 'null'] : t === 'boolean' ? ['boolean', 'null'] : ['string', 'null']);
  const props: Record<string, unknown> = {
    status: { type: 'string', enum: ['found', 'not_found'], description: 'found when you are confident in at least one value' },
  };
  if (outputs.length) {
    props.fields = {
      type: 'object',
      additionalProperties: false,
      required: outputs.map((o) => outputKey(o.name)),
      properties: Object.fromEntries(outputs.map((o) => [outputKey(o.name), {
        type: typeOf(o.type),
        description: `${o.name}${o.description ? `: ${o.description}` : ''}${o.type === 'url' ? ' (a full https URL)' : o.type === 'email' ? ' (an email address)' : ''}. null if you cannot confirm it.`,
      }])),
    };
  } else if (classify) {
    props.value = { type: ['string', 'null'], enum: [...categories, null], description: 'Exactly one of the categories, or null if none fits' };
  } else {
    props.value = { type: ['string', 'null'], description: 'The value for the cell, plain text. null if you cannot answer.' };
  }
  props.sources = { type: 'array', items: { type: 'string' }, description: 'The URLs you relied on (empty when you used only the inputs)' };
  props.notes = { type: 'string', description: 'One or two sentences: where you found it and how you checked it is the right company or person. When not found, say what you tried.' };
  return { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props };
}

export function rulesFor(spec: Pick<AiSpec, 'use_case' | 'categories'>): string[] {
  const common = [
    'Values are plain text: no markdown, no citation markers, no em dashes.',
    'Use null (and status not_found) rather than guessing. A wrong value is worse than an empty one.',
  ];
  if (spec.use_case === 'web') {
    return [
      'Research this row on the live web: search, open the pages that matter, and search again if the first results are thin.',
      "Prefer the company's own website, its LinkedIn page and recent news. Read the page itself, not just the search snippet.",
      'Check you have the exact company or person (same name and domain, or same person at that company), not a namesake.',
      'Do not answer from memory for facts that change (prices, roles, funding, headcount).',
      'Put every URL you relied on in sources.',
      ...common,
    ];
  }
  if (spec.use_case === 'classify') return ['Pick exactly one category from the schema, using the instructions and inputs. null if none fits or you cannot tell.', ...common];
  return ['Use the inputs given. Search only if the instructions ask for facts that are not in them.', ...common];
}

export const RESEARCH_HOW = 'For each row in context.rows, follow row.instructions with context.rules (web research: search, open the pages, check it is the right company or person). Answer each row with an object matching context.row_schema. Then complete_task { id, result: { rows: [{ row_id, status, fields | value, sources, notes }] } }. A row you cannot do: status not_found with notes saying why. Cannot do the task at all: release_task { id }.';

/** How a good agent prompt is laid out (Clay's "a prompt is a contract", in our words). */
export const INSTRUCTIONS_SHAPE = `Write the instructions as a contract, with these labelled parts, each on its own line:
Context: what each row gives you, naming the inputs as {{Input name}}.
Goal: one sentence on what to find.
Where to look: the sources to check, in order (the company's own site, LinkedIn, news, job boards...).
Steps: numbered steps, one per line.
Check: how to confirm it is the right company or person before answering.
Return: each output field and what goes in it.
If not found: when to return null instead of guessing.`;

export const DRAFT_HOW = 'Design the agent for context.request (when context.current is set, change it as asked and keep the rest). Follow context.instructions_shape. Reply with an object matching context.draft_schema, then complete_task { id, result: { draft } }.';

export const DRAFT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'description', 'use_case', 'inputs', 'instructions', 'outputs', 'categories'],
  properties: {
    name: { type: 'string', description: '2 to 4 words' },
    description: { type: 'string', description: 'One sentence: what it finds' },
    use_case: { type: 'string', enum: ['web', 'content', 'classify'], description: 'web: needs live facts from the internet. classify: a fixed set of labels. content: writes or answers from the inputs.' },
    inputs: {
      type: 'array', description: '1 to 3 inputs each row gives the agent',
      items: { type: 'object', additionalProperties: false, required: ['name', 'description'], properties: { name: { type: 'string' }, description: { type: 'string' } } },
    },
    instructions: { type: 'string', description: 'The contract (see instructions_shape), referencing inputs as {{Input name}}' },
    outputs: {
      type: 'array', description: '1 to 5 fields (empty for classify). Add a short Reasoning or Evidence text field when the answer is a judgement.',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'type', 'description'],
        properties: { name: { type: 'string' }, type: { type: 'string', enum: OUTPUT_TYPES }, description: { type: 'string' } },
      },
    },
    categories: { type: 'array', items: { type: 'string' }, description: 'Only for classify: 2 to 8 short labels. Empty otherwise.' },
  },
};

/** A draft from the agent (or from the API drafter) → a clean agent draft. */
export function normalizeAgentDraft(out: any) {
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    name: String(out?.name ?? 'New agent').slice(0, 60),
    description: String(out?.description ?? '').slice(0, 300),
    use_case: ['classify', 'web', 'content'].includes(out?.use_case) ? out.use_case : 'web',
    inputs: arr(out?.inputs).slice(0, 6).map((i: any) => ({ name: String(i?.name ?? '').slice(0, 60), description: String(i?.description ?? '').slice(0, 200) })).filter((i: any) => i.name),
    instructions: String(out?.instructions ?? '').replace(/[ \t]*—[ \t]*/g, ', ').slice(0, 8000),
    outputs: arr(out?.outputs).slice(0, 8).map((o: any) => ({ name: String(o?.name ?? '').slice(0, 60), type: OUTPUT_TYPES.includes(o?.type) ? o.type : 'text', description: String(o?.description ?? '').slice(0, 200) })).filter((o: any) => o.name),
    categories: arr(out?.categories).map(String).filter(Boolean).slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Queueing

async function insertTask(supabase: SupabaseClient, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await supabase.from('agent_tasks').insert({ status: 'open', priority: 0, ...row }).select('id').single();
  if (error) throw new Error(`Could not queue the work for your agent: ${error.message}`);
  return data.id as string;
}

/** A table run's rows, 10 per task. Undated, so tests and workflow steps (due now) are taken first. */
export async function queueTableRows(supabase: SupabaseClient, run: { id: string; organization_id: string; list_id: string; column_id: string; subscription_owner_id?: string | null }, colName: string, rowIds: number[]) {
  const tasks = [];
  for (let i = 0; i < rowIds.length; i += ROWS_PER_TASK) {
    const chunk = rowIds.slice(i, i + ROWS_PER_TASK);
    tasks.push({
      status: 'open', priority: 0, organization_id: run.organization_id, kind: 'research_rows', subject_type: 'table_rows', subject_id: crypto.randomUUID(),
      title: `${colName}: ${chunk.length} row${chunk.length === 1 ? '' : 's'}`.slice(0, 300), due_at: null, source: 'table',
      ...(run.subscription_owner_id ? { subscription_owner_id: run.subscription_owner_id } : {}),
      payload: { run_id: run.id, list_id: run.list_id, column_id: run.column_id, row_ids: chunk },
    });
  }
  if (!tasks.length) return [];
  const { data, error } = await supabase.from('agent_tasks').insert(tasks).select('id');
  if (error) throw new Error(`Could not queue the work for your agent: ${error.message}`);
  return (data ?? []).map((t: { id: string }) => t.id);
}

export async function queueInline(supabase: SupabaseClient, orgId: string, input: {
  title: string; spec: AiSpec; rows: PayloadRow[]; input_map?: Record<string, string>; columns?: PromptColumn[];
  test?: boolean; workflow_run_id?: string; node_id?: string; subscription_owner_id?: string | null;
}) {
  return await insertTask(supabase, {
    organization_id: orgId, kind: 'research_rows',
    subject_type: input.workflow_run_id ? 'workflow_run' : 'agent_test', subject_id: input.workflow_run_id ?? crypto.randomUUID(),
    title: input.title.slice(0, 300), due_at: new Date().toISOString(), priority: 10, source: input.workflow_run_id ? 'workflow' : 'user',
    ...(!input.workflow_run_id && input.subscription_owner_id ? { subscription_owner_id: input.subscription_owner_id } : {}),
    payload: {
      ...(input.test ? { test: true } : {}),
      ...(input.workflow_run_id ? { workflow_run_id: input.workflow_run_id, node_id: input.node_id } : {}),
      spec: { use_case: input.spec.use_case, prompt: input.spec.prompt, categories: input.spec.categories ?? [], outputs: input.spec.outputs ?? [], name: input.spec.name ?? null },
      rows: input.rows.slice(0, ROWS_PER_TASK), input_map: input.input_map ?? {}, columns: input.columns ?? [],
    },
  });
}

export async function queueDraft(supabase: SupabaseClient, orgId: string, input: { request: string; current?: unknown; columns?: string[]; subscription_owner_id?: string | null }) {
  return await insertTask(supabase, {
    organization_id: orgId, kind: 'draft_agent', subject_type: 'agent_draft', subject_id: crypto.randomUUID(),
    title: `${input.current ? 'Change an agent' : 'Design an agent'}: ${input.request}`.slice(0, 300), due_at: new Date().toISOString(), priority: 10, source: 'user',
    ...(input.subscription_owner_id ? { subscription_owner_id: input.subscription_owner_id } : {}),
    payload: { request: input.request.slice(0, 4000), current: input.current ?? null, columns: (input.columns ?? []).slice(0, 60) },
  });
}

// ---------------------------------------------------------------------------
// Context (built on read)

type Resolved = { spec: AiSpec & { agentVersion?: number }; rows: PayloadRow[]; inputMap: Record<string, unknown>; columns: PromptColumn[]; where: string; col?: any; run?: any };

async function resolveTask(supabase: SupabaseClient, orgId: string, p: Record<string, any>): Promise<Resolved | null> {
  if (p.run_id) {
    const { data: run } = await supabase.from('list_column_runs').select('id, status, column_id, list_id').eq('id', p.run_id).eq('organization_id', orgId).maybeSingle();
    if (!run || !['queued', 'running'].includes(run.status)) return null;
    const { data: col } = await supabase.from('list_columns').select('id, key, name, config').eq('id', run.column_id).maybeSingle();
    if (!col) return null;
    const spec = await resolveAiSpec(supabase, col.config, orgId).catch(() => null);
    if (!spec) return null;
    const [{ data: columns }, { data: rows }, { data: list }] = await Promise.all([
      supabase.from('list_columns').select(PROMPT_COLUMN_SELECT).eq('list_id', run.list_id),
      supabase.from('list_rows').select('id, data, cell_meta').eq('list_id', run.list_id).in('id', (p.row_ids ?? []).map(Number)),
      supabase.from('lead_lists').select('name').eq('id', run.list_id).maybeSingle(),
    ]);
    return {
      spec, columns: columns ?? [], inputMap: col.config?.input_map ?? {}, col, run,
      rows: (rows ?? []).map((r: any) => ({ row_id: r.id, label: rowLabel(r.data ?? {}, r.id), data: r.data ?? {}, cell_meta: r.cell_meta ?? {} })),
      where: `Table "${list?.name ?? 'Table'}", column "${col.name}"`,
    };
  }
  if (!p.spec) return null;
  const spec = { model: '', max_results: 5, ...p.spec, categories: p.spec.categories ?? [], outputs: p.spec.outputs ?? [] } as AiSpec;
  return {
    spec, rows: p.rows ?? [], inputMap: p.input_map ?? {}, columns: p.columns ?? [],
    where: p.workflow_run_id ? 'A workflow step: the run continues when you complete this.' : 'A test on the agent page: nothing is written to a table.',
  };
}

export async function researchContext(supabase: SupabaseClient, orgId: string, task: { payload?: Record<string, any> }) {
  const r = await resolveTask(supabase, orgId, task.payload ?? {});
  if (!r) return null;
  const filler = promptFiller(r.spec.prompt, r.inputMap, r.columns.length ? r.columns : Object.keys(r.rows[0]?.data ?? {}).map((k) => ({ key: k, name: k })));
  return {
    for: r.where,
    agent: {
      name: r.spec.name ?? r.col?.name ?? 'AI column', use_case: r.spec.use_case,
      outputs: r.spec.outputs.map((o: AiOutput) => ({ name: o.name, key: outputKey(o.name), type: o.type ?? 'text', description: o.description ?? '' })),
      ...(r.spec.use_case === 'classify' ? { categories: r.spec.categories } : {}),
    },
    rules: rulesFor(r.spec),
    row_schema: rowSchema(r.spec),
    rows: r.rows.map((row) => ({ row_id: row.row_id, label: row.label, inputs: filler.inputs(row.data), instructions: filler.fill(row.data) })),
  };
}

export function draftContext(task: { payload?: Record<string, any> }) {
  const p = task.payload ?? {};
  return {
    request: p.request ?? '',
    current: p.current ?? null,
    columns: p.columns ?? [],
    instructions_shape: INSTRUCTIONS_SHAPE,
    draft_schema: DRAFT_SCHEMA,
    rules: ['Never use em dashes.', 'Inputs should match columns the user is likely to have (see columns) when possible.', 'Prefer web for anything that needs current facts.'],
  };
}

// ---------------------------------------------------------------------------
// Results

export type AgentRow = {
  row_id: number; label?: string; status: 'found' | 'not_found' | 'error'; value: unknown; fields: Record<string, unknown> | null;
  extra?: Record<string, unknown>; sources: string[]; notes: string | null; error?: string | null;
};

const clean = (t: string) => t.replace(/\s*—\s*/g, ', ').replace(/\[(\d+|source)\]/gi, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1').trim();

/** One row from the agent → the cell value, fields and meta, the same shape makeAi produces. */
export function normalizeRow(spec: Pick<AiSpec, 'use_case' | 'categories' | 'outputs'>, raw: any, outputColumns: Record<string, string> = {}): Omit<AgentRow, 'row_id'> {
  const sources = (Array.isArray(raw?.sources) ? raw.sources : []).map(String).filter((u: string) => /^https?:\/\//i.test(u)).slice(0, 10);
  const notes = typeof raw?.notes === 'string' && raw.notes.trim() ? clean(raw.notes).slice(0, 800) : null;
  const classify = spec.use_case === 'classify';
  const outputs = classify ? [] : spec.outputs.filter((o) => o?.name?.trim());
  if (outputs.length) {
    const src = raw?.fields && typeof raw.fields === 'object' ? raw.fields : raw ?? {};
    const fields: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    for (const o of outputs) {
      let v = src[outputKey(o.name)] ?? src[o.name] ?? null;
      if (typeof v === 'string') { v = clean(v); if (v === '' || v === 'N/A' || v.toLowerCase() === 'null') v = null; }
      if (o.type === 'number' && typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.replace(/,/g, '')))) v = Number(v.replace(/,/g, ''));
      fields[o.name] = v;
      if (outputColumns[o.name]) extra[outputColumns[o.name]] = v;
    }
    const fmtV = (v: unknown) => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'object' ? JSON.stringify(v) : String(v));
    const firstHit = outputs.find((o) => fields[o.name] != null && fields[o.name] !== '');
    const value = !firstHit ? null : firstHit === outputs[0] ? fmtV(fields[firstHit.name]) : `${firstHit.name}: ${fmtV(fields[firstHit.name])}`;
    return { status: firstHit ? 'found' : 'not_found', value, fields, extra, sources, notes };
  }
  const answer = typeof raw?.value === 'string' ? raw.value.trim() : '';
  const v = classify ? matchAiCategory(answer, classificationCategories(spec))
    : answer && answer !== 'N/A' ? clean(answer).slice(0, 4000) : null;
  return { status: v ? 'found' : 'not_found', value: v, fields: null, sources, notes };
}

function rowsFrom(result: unknown): any[] {
  const r = result as any;
  const rows = Array.isArray(r) ? r : Array.isArray(r?.rows) ? r.rows : null;
  if (!rows) throw new ResearchError('result must be { rows: [{ row_id, status, fields | value, sources, notes }] }, one per row in context.rows');
  return rows;
}

export class ResearchError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = 'ResearchError'; }
}

/** Apply a research_rows result: write the cells (table), resume the run (workflow), or just return it (test). */
export async function completeResearch(supabase: SupabaseClient, orgId: string, task: { id: string; payload?: Record<string, any> }, result: unknown, runnerLabel: string) {
  const p = task.payload ?? {};
  const r = await resolveTask(supabase, orgId, p);
  const got = rowsFrom(result);
  if (!r) {
    // The run was cancelled or the column deleted: nothing to write.
    return { rows: [], note: 'The run behind this task was cancelled, so nothing was written.' };
  }
  const outputColumns: Record<string, string> = r.col?.config?.output_columns ?? {};
  const byId = new Map(got.map((x: any) => [Number(x?.row_id), x]));
  const at = new Date().toISOString();
  const rows: AgentRow[] = r.rows.map((row) => {
    const raw = byId.get(Number(row.row_id));
    if (!raw) return { row_id: row.row_id, label: row.label, status: 'error', value: null, fields: null, sources: [], notes: null, error: 'Your agent did not return this row.' };
    return { row_id: row.row_id, label: row.label, ...normalizeRow(r.spec, raw, outputColumns) };
  });
  const counts = { found: rows.filter((x) => x.status === 'found').length, not_found: rows.filter((x) => x.status === 'not_found').length, errors: rows.filter((x) => x.status === 'error').length };

  if (r.run && r.col) {
    const before = new Map(r.rows.map((row) => [Number(row.row_id), row]));
    const updates = rows.map((x) => {
      const prev = before.get(Number(x.row_id));
      const fresh = x.status === 'found' && !!prev && changedSinceLastCheck(r.col, { data: prev.data, cell_meta: prev.cell_meta }, x.value, x.fields);
      return {
      id: x.row_id,
      data: { [r.col.key]: x.value, ...(x.extra ?? {}) },
      meta: { [r.col.key]: {
        status: x.status, provider: runnerLabel, engine: 'agent', at, ...(fresh ? { new: true } : {}),
        ...(x.sources.length ? { sources: x.sources } : {}), ...(x.notes ? { notes: x.notes } : {}),
        ...(x.fields ? { fields: x.fields } : {}), ...(x.error ? { error: x.error } : {}),
        ...(r.spec.agentVersion ? { agent_version: r.spec.agentVersion } : {}),
      } },
      };
    });
    for (let i = 0; i < updates.length; i += 25) {
      const { error } = await supabase.rpc('apply_list_cells', { p_list_id: r.run.list_id, p_updates: updates.slice(i, i + 25) });
      if (error) throw new ResearchError(`Saving cells failed: ${error.message}`, 500);
    }
    const { error } = await supabase.rpc('record_agent_cells', { p_run: r.run.id, p_processed: rows.length, p_found: counts.found, p_not_found: counts.not_found, p_errors: counts.errors });
    if (error) throw new ResearchError(`Updating column run progress failed: ${error.message}`, 500);
    return { written: rows.length, ...counts };
  }

  if (p.workflow_run_id) {
    const x = rows[0];
    const output = x ? { value: x.value, ...(x.fields ?? {}), found: x.status === 'found', sources: x.sources, notes: x.notes, by: runnerLabel } : { value: null, found: false };
    await resumeWorkflow(supabase, orgId, p.workflow_run_id, p.node_id, output, x?.status === 'error' ? (x.error ?? 'The agent failed') : null);
    return { workflow_run_id: p.workflow_run_id, ...counts, rows };
  }

  return { ...counts, rows };
}

/** Skipping a table task: its rows get an error so the run can finish; a workflow step fails its run. */
export async function skipResearch(supabase: SupabaseClient, orgId: string, task: { payload?: Record<string, any> }, reason: string, runnerLabel: string) {
  const p = task.payload ?? {};
  if (p.run_id) {
    const r = await resolveTask(supabase, orgId, p);
    if (!r?.run || !r.col) return;
    const at = new Date().toISOString();
    const updates = r.rows.map((x) => ({ id: x.row_id, data: {}, meta: { [r.col.key]: { status: 'error', provider: runnerLabel, engine: 'agent', at, error: `Skipped by ${runnerLabel}: ${reason}`.slice(0, 300) } } }));
    for (let i = 0; i < updates.length; i += 25) await supabase.rpc('apply_list_cells', { p_list_id: r.run.list_id, p_updates: updates.slice(i, i + 25) });
    await supabase.rpc('record_agent_cells', { p_run: r.run.id, p_processed: updates.length, p_found: 0, p_not_found: 0, p_errors: updates.length });
  } else if (p.workflow_run_id) {
    await resumeWorkflow(supabase, orgId, p.workflow_run_id, p.node_id, null, `Skipped by ${runnerLabel}: ${reason}`);
  }
}

/** A workflow run waiting on its AI step: record the step and put the run back in line (or fail it). */
async function resumeWorkflow(supabase: SupabaseClient, orgId: string, runId: string, nodeId: string, output: Record<string, unknown> | null, error: string | null) {
  // The runner saves 'waiting' just after queueing the task; a very quick answer can land first.
  let run: any = null;
  for (let i = 0; i < 6; i++) {
    ({ data: run } = await supabase.from('workflow_runs').select('id, status, context').eq('id', runId).eq('organization_id', orgId).maybeSingle());
    if (!run || run.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!run || run.status !== 'waiting') return;
  const now = new Date().toISOString();
  const { data: step } = await supabase.from('workflow_run_steps').select('id, label').eq('run_id', runId).eq('node_id', nodeId).eq('status', 'waiting')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (step) await supabase.from('workflow_run_steps').update({ status: 'failed', error: error.slice(0, 500) }).eq('id', step.id);
    await supabase.from('workflow_runs').update({ status: 'failed', error: `${step?.label ?? 'AI step'}: ${error}`.slice(0, 500), finished_at: now, locked_until: null, resume_at: null }).eq('id', runId);
    return;
  }
  if (step) await supabase.from('workflow_run_steps').update({ status: 'done', output }).eq('id', step.id);
  await supabase.from('workflow_runs').update({ context: { ...(run.context ?? {}), [nodeId]: output }, status: 'queued', resume_at: null, updated_at: now }).eq('id', runId);
  await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/workflow-runner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ action: 'work' }),
  }).catch((e) => console.error('kick workflow-runner failed', e));
}

/** Who asks the queue for work, so the app can say which agents are connected. Never throws. */
export async function touchRunner(supabase: SupabaseClient, orgId: string, runner: { label: string; userId: string | null }, kinds: string[] | null, claimed: number) {
  const l = runner.label.toLowerCase();
  const agent = /^gemini\b/.test(l) ? 'gemini' : /codex/.test(l) ? 'codex' : /grok/.test(l) ? 'grok' : /claude/.test(l) ? 'claude' : null;
  const now = new Date().toISOString();
  // One row per label AND kinds: the slot loop and `aca work watch` on one machine share a label, and
  // keyed by label alone each heartbeat overwrote the other's kinds ('' = takes every kind).
  const kindSet = kinds?.length ? [...new Set(kinds)].sort().join(',') : '';
  const kindsKey = agent === 'gemini' && runner.userId ? `${kindSet}|user:${runner.userId}` : kindSet;
  const { error } = await supabase.from('agent_runners').upsert({
    organization_id: orgId, label: runner.label.slice(0, 120), kinds_key: kindsKey, user_id: runner.userId, agent, kinds, last_seen_at: now,
    ...(claimed ? { last_claim_at: now } : {}),
  }, { onConflict: 'organization_id,label,kinds_key' });
  if (error) console.error(`[agent-research] runner heartbeat failed: ${error.message}`);
}
