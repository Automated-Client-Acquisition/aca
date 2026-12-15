import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { HttpRequestConfigurationError, makeHttpRequest } from './table-http-request.ts';
import { isNativeTableIntegrationColumn, isNativeTableIntegrationWrite, makeNativeTableIntegration } from './table-native-integrations.ts';
import { makeWaterfall, providerKeys, type CellResult, type Row } from './table-runners.ts';

const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
type Candidate = { id: string; type: string; key: string; name: string; config: Record<string, unknown> };
type Column = { id?: string; type?: string; list_id?: string; config?: Record<string, unknown> | null };
type Runner = (row: Row) => Promise<CellResult>;

export const isCustomTableWaterfallColumn = (col: Column | null) =>
  col?.type === 'enrichment' && col.config?.kind === 'custom_waterfall';

function canFallback(col: Candidate): boolean {
  return col.type === 'waterfall' ||
    (col.type === 'enrichment' && col.config?.kind === 'http_request' && col.config.method === 'GET') ||
    (isNativeTableIntegrationColumn(col) && !isNativeTableIntegrationWrite(col));
}

function passesRules(col: Candidate, row: Row): boolean {
  const rules = (col.config?.run_if as { filters?: Array<{ key: string; op: string; value?: string }> })?.filters;
  return !Array.isArray(rules) || rules.every(({ key, op, value }) => {
    const raw = row.data[key];
    const actual = raw == null ? null : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
    const expected = String(value ?? '').replace(/[%,()*]/g, ' ').trim();
    if (op === 'empty') return actual == null;
    if (op === 'not_empty') return actual != null;
    if (op === 'equals') return !expected || actual === expected;
    if (op === 'contains') return !expected || (actual ?? '').toLowerCase().includes(expected.toLowerCase());
    return true;
  });
}

function usable(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === 'string') return !!value.trim();
  if (Array.isArray(value)) return value.length !== 0;
  if (typeof value === 'object') return Object.keys(value).length !== 0;
  return true;
}

type Step = { column: Candidate; run: Runner };
type Trace = { provider: string; outcome: 'found' | 'not_found' | 'error' | 'skipped'; reason?: string };

/** A custom waterfall runs a step only if every earlier eligible lookup missed. */
export function combineTableWaterfall(steps: Step[], stopOnError = false): Runner {
  return async (row) => {
    const trace: Trace[] = [];
    let credits = 0;
    for (const { column, run } of steps) {
      if (!passesRules(column, row)) {
        trace.push({ provider: column.name, outcome: 'skipped', reason: 'Run conditions were not met' });
        continue;
      }
      let result: CellResult;
      try {
        result = await run(row);
      } catch {
        result = { value: null, credits: 0, outcome: 'error', meta: { error: 'The lookup could not be completed.' } };
      }
      credits += result.credits;
      if (result.outcome === 'found' && usable(result.value)) {
        trace.push({ provider: column.name, outcome: 'found' });
        return {
          value: result.value, credits, outcome: 'found',
          meta: { ...result.meta, status: 'found', provider: column.name, steps: trace },
          ...(result.fields ? { fields: result.fields } : {}),
        };
      }
      if (result.outcome === 'error') {
        trace.push({
          provider: column.name, outcome: 'error',
          reason: typeof result.meta.error === 'string' ? result.meta.error : 'The lookup could not be completed.',
        });
        if (stopOnError) break;
      } else {
        trace.push({ provider: column.name, outcome: 'not_found' });
      }
    }
    const error = trace.find((step) => step.outcome === 'error')?.reason;
    const outcome = error ? 'error' : 'not_found';
    return {
      value: null, credits, outcome,
      meta: { status: outcome, steps: trace, at: new Date().toISOString(), ...(error ? { error } : {}) },
    };
  };
}

export async function makeCustomTableWaterfall(supabase: SupabaseClient, col: Column, orgId: string) {
  const ids = col.config?.steps;
  if (!col.list_id || !Array.isArray(ids) || !ids.length || ids.length > 5 || new Set(ids).size !== ids.length ||
    ids.some((id) => typeof id !== 'string' || !UUID.test(id) || id === col.id)) {
    throw new HttpRequestConfigurationError('Choose between 1 and 5 distinct lookup columns in this table.');
  }
  const { data, error } = await supabase.from('list_columns').select('id,type,key,name,config')
    .eq('organization_id', orgId).eq('list_id', col.list_id).in('id', ids);
  if (error) throw new Error('Could not load waterfall steps.');
  const byId = new Map((data ?? []).map((candidate) => [candidate.id, candidate as Candidate]));
  const candidates = ids.map((id) => byId.get(id));
  if (candidates.some((candidate) => !candidate || !canFallback(candidate))) {
    throw new HttpRequestConfigurationError('A waterfall step was removed or cannot be used as a read-only lookup.');
  }
  const columns = candidates as Candidate[];
  const keys = columns.some((column) => column.type === 'waterfall') ? await providerKeys(supabase, orgId) : new Map();
  const steps = await Promise.all(columns.map(async (column): Promise<Step> => {
    try {
      const run = column.type === 'waterfall' ? makeWaterfall(column, keys, { supabase, organizationId: orgId })
        : isNativeTableIntegrationColumn(column) ? await makeNativeTableIntegration(supabase, column, orgId)
        : await makeHttpRequest(supabase, orgId, column.config);
      return { column, run };
    } catch (error) {
      const errorMessage = error instanceof HttpRequestConfigurationError ? error.message : 'The lookup could not be prepared.';
      return {
        column, run: () => Promise.resolve({ outcome: 'error', credits: 0, value: null, meta: { error: errorMessage } }),
      };
    }
  }));
  return combineTableWaterfall(steps, col.config?.stop_on_error === true);
}
