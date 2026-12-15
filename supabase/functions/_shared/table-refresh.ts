import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { kickTableHttpImport } from './table-http-import.ts';

const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const schedules = ['off', 'hourly', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly'];
const modes = ['append', 'upsert'];

export function isSchedulableTableColumn(column: { type?: string; config?: { kind?: string; method?: string } } | null) {
  if (!column) return false;
  return ['waterfall', 'ai', 'signal', 'formula'].includes(column.type ?? '') ||
    (column.type === 'enrichment' &&
      (['table_lookup', 'investors'].includes(column.config?.kind ?? '') ||
        (column.config?.kind === 'http_request' && column.config.method === 'GET')));
}

export class TableRefreshConfigurationError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

function listId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new TableRefreshConfigurationError('Select a valid table.');
  return value;
}

function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === 'PT404') throw new TableRefreshConfigurationError('Table not found.', 404);
  if (error.code === 'PT409') throw new TableRefreshConfigurationError(error.message, 409);
  if (error.code === '22023') throw new TableRefreshConfigurationError(error.message);
  console.error('table refresh database operation failed', error.code);
  throw new TableRefreshConfigurationError('The table refresh operation failed.', 500);
}

export async function getTableRefresh(supabase: SupabaseClient, orgId: string, value: unknown) {
  const { data, error } = await supabase.rpc('get_table_source_refresh', {
    p_organization_id: orgId, p_list_id: listId(value),
  });
  check(error);
  return data;
}

export async function setTableRefresh(
  supabase: SupabaseClient, orgId: string, value: unknown, input: Record<string, unknown>,
) {
  const schedule = input.schedule ?? 'off';
  const mode = input.mode ?? 'append';
  const identityField = input.identity_field ?? null;
  const maxRows = input.max_rows ?? null;
  if (typeof schedule !== 'string' || !schedules.includes(schedule)) throw new TableRefreshConfigurationError('Choose a supported refresh schedule.');
  if (typeof mode !== 'string' || !modes.includes(mode)) throw new TableRefreshConfigurationError('Choose how to write refreshed records.');
  if (identityField !== null && (typeof identityField !== 'string' || identityField.length > 1024)) {
    throw new TableRefreshConfigurationError('Choose a valid source identity field.');
  }
  if (maxRows !== null && (typeof maxRows !== 'number' || !Number.isSafeInteger(maxRows) || maxRows < 1 || maxRows > 50_000)) {
    throw new TableRefreshConfigurationError('Choose a refresh limit between 1 and 50,000 rows.');
  }
  const { data, error } = await supabase.rpc('set_table_source_refresh', {
    p_organization_id: orgId, p_list_id: listId(value), p_schedule: schedule,
    p_mode: mode, p_identity_field: identityField, p_max_rows: maxRows,
  });
  check(error);
  return data;
}

export async function refreshTableNow(supabase: SupabaseClient, orgId: string, value: unknown, userId: string | null = null) {
  const { data, error } = await supabase.rpc('queue_table_source_refresh', {
    p_organization_id: orgId, p_list_id: listId(value), p_created_by: userId,
  });
  check(error);
  if (!data?.already_running && data?.job_id) {
    const work = kickTableHttpImport(data.job_id);
    const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil(task: Promise<unknown>): void } }).EdgeRuntime;
    if (runtime) runtime.waitUntil(work);
    else await work;
  }
  return data;
}
