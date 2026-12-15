import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import type { CellResult, Row } from './table-runners.ts';

const MATCH_MODES = ['one', 'all', 'count'] as const;
const ROUTE_MODES = ['copy', 'upsert', 'fan_out'] as const;
const EDITABLE_TYPES = ['text', 'number', 'url', 'email', 'phone', 'boolean'];
const MAX_ROUTE_ROWS = 100;
const MAX_ROUTE_BYTES = 256_000;
const COLUMN_KEY = /^[a-z0-9_]{1,80}$/;
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export class TableCrossTableConfigurationError extends Error {}

type SourceColumn = { id?: string; list_id: string; type?: string; config: unknown };
type TableObject = Record<string, unknown>;
export const isCrossTableColumn = (col: { type?: string; config?: { kind?: string } } | null) =>
  col?.type === 'enrichment' && ['table_lookup', 'table_route'].includes(col.config?.kind ?? '');

function isObject(value: unknown): value is TableObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function key(value: unknown, label: string): string {
  if (typeof value !== 'string' || !COLUMN_KEY.test(value)) throw new TableCrossTableConfigurationError(label);
  return value;
}

function readConfig(value: unknown) {
  if (!isObject(value) || typeof value.target_list_id !== 'string' || !UUID.test(value.target_list_id)) {
    throw new TableCrossTableConfigurationError('Choose a destination table.');
  }
  const targetListId = value.target_list_id;
  if (value.kind === 'table_lookup') {
    const mode = MATCH_MODES.find((option) => option === value.mode);
    if (!mode) throw new TableCrossTableConfigurationError('Choose a lookup mode.');
    return {
      kind: value.kind, targetListId, mode,
      sourceKey: key(value.source_key, 'Choose a source match column.'),
      targetKey: key(value.target_key, 'Choose a destination match column.'),
      resultKey: mode !== 'count' && value.result_key ? key(value.result_key, 'Choose a destination result column.') : null,
    } as const;
  }
  if (value.kind !== 'table_route') throw new TableCrossTableConfigurationError('Choose a cross-table action.');
  const mode = ROUTE_MODES.find((option) => option === value.mode);
  if (!mode) throw new TableCrossTableConfigurationError('Choose a routing mode.');
  if (!isObject(value.mapping) || !Object.keys(value.mapping).length || Object.keys(value.mapping).length > 100) {
    throw new TableCrossTableConfigurationError('Map one to 100 destination columns.');
  }
  const mapping = Object.entries(value.mapping).map(([target, source]): [string, string] => {
    key(target, 'Select an editable destination column.');
    if (typeof source !== 'string' || !source.trim() || source.length > 1024 || (mode !== 'fan_out' && !COLUMN_KEY.test(source))) {
      throw new TableCrossTableConfigurationError('Enter an exact source field for each destination column.');
    }
    return [target, source];
  });
  const targetKey = mode === 'upsert' ? key(value.target_key, 'Choose a destination upsert key.') : null;
  if (targetKey && !Object.hasOwn(value.mapping, targetKey)) throw new TableCrossTableConfigurationError('Map a source field to the destination upsert key.');
  const sourceKey = mode === 'fan_out' ? key(value.source_key, 'Choose a source array column.') : null;
  return { kind: value.kind, targetListId, mode, mapping, targetKey, sourceKey } as const;
}

export function mapRouteActionRow(data: TableObject, sourceKey: string | null, mapping: Array<[string, string]>): TableObject[] {
  const values = sourceKey === null ? [data] : data[sourceKey];
  if (values == null) return [];
  if (!Array.isArray(values)) throw new TableCrossTableConfigurationError('Fan out needs an array of objects in the selected column.');
  if (values.length > MAX_ROUTE_ROWS) throw new TableCrossTableConfigurationError('One source row can route up to 100 destination rows.');
  const mapped = values.map((value) => {
    if (!isObject(value)) throw new TableCrossTableConfigurationError('Every fan-out item must be an object.');
    return Object.fromEntries(mapping.filter(([, field]) => Object.hasOwn(value, field)).map(([target, source]) => [target, value[source]]));
  }).filter((value) => Object.keys(value).length > 0);
  if (new TextEncoder().encode(JSON.stringify(mapped)).byteLength > MAX_ROUTE_BYTES) {
    throw new TableCrossTableConfigurationError('The destination rows exceed the 256 KB routing limit.');
  }
  return mapped;
}

function cell(value: unknown, outcome: CellResult['outcome'], table: string, extra?: Record<string, unknown>): CellResult {
  return {
    value, outcome, credits: 0,
    meta: { status: outcome, provider: table, at: new Date().toISOString(), ...extra },
  };
}

export async function makeCrossTableRunner(supabase: SupabaseClient, col: SourceColumn, organizationId: string) {
  const config = readConfig(col.config);
  if (col.list_id === config.targetListId) throw new TableCrossTableConfigurationError('Choose a table other than this one.');

  const [tables, columns] = await Promise.all([
    supabase.from('lead_lists').select('id,name,status').eq('organization_id', organizationId)
      .eq('source_type', 'table').in('id', [col.list_id, config.targetListId]),
    supabase.from('list_columns').select('list_id,key,type').eq('organization_id', organizationId)
      .in('list_id', [col.list_id, config.targetListId]),
  ]);
  if (tables.error || columns.error) throw new Error('Could not load the cross-table action.');
  const targetTable = tables.data?.find((item) => item.id === config.targetListId);
  const sourceTable = tables.data?.find((item) => item.id === col.list_id);
  if (!targetTable || !sourceTable || targetTable.status === 'archived' || sourceTable.status === 'archived') {
    throw new TableCrossTableConfigurationError('Choose an active destination table in this workspace.');
  }
  const targetColumns = new Map((columns.data ?? []).filter((item) => item.list_id === config.targetListId).map((item) => [item.key, item.type]));
  const sourceKeys = new Set((columns.data ?? []).filter((item) => item.list_id === col.list_id).map((item) => item.key));
  if (config.sourceKey && !sourceKeys.has(config.sourceKey)) throw new TableCrossTableConfigurationError('The source column is no longer available.');
  if (config.targetKey && !targetColumns.has(config.targetKey)) throw new TableCrossTableConfigurationError('The destination match column is no longer available.');
  const tableName: string = targetTable.name;

  if (config.kind === 'table_lookup') {
    if (config.resultKey && !targetColumns.has(config.resultKey)) throw new TableCrossTableConfigurationError('The destination result column is no longer available.');
    return async (row: Row): Promise<CellResult> => {
      const match = row.data[config.sourceKey];
      if (match == null || match === '') return cell(config.mode === 'count' ? 0 : config.mode === 'all' ? [] : null, 'not_found', tableName, { matches: 0 });
      if (!['string', 'number', 'boolean'].includes(typeof match)) {
        return cell(null, 'error', tableName, { error: 'A lookup key must be text, a number, or true/false.' });
      }
      const { data, error } = await supabase.rpc('lookup_table_action_rows', {
        p_organization_id: organizationId, p_source_list_id: col.list_id, p_target_list_id: config.targetListId,
        p_target_key: config.targetKey, p_match: match, p_mode: config.mode, p_result_key: config.resultKey,
      });
      if (error?.code === '22023') return cell(null, 'error', tableName, { error: error.message });
      if (error || !data) throw new Error('Could not look up the destination table.');
      return cell(data.value, config.mode === 'count' || data.matches > 0 ? 'found' : 'not_found', tableName, { matches: data.matches });
    };
  }

  if (!col.id) throw new TableCrossTableConfigurationError('Save the routing column before sending rows.');
  if (config.mapping.some(([target]) => !EDITABLE_TYPES.includes(targetColumns.get(target) ?? ''))) {
    throw new TableCrossTableConfigurationError('One or more destination columns are unavailable or read-only.');
  }
  if (config.mode !== 'fan_out' && config.mapping.some(([, source]) => !sourceKeys.has(source))) {
    throw new TableCrossTableConfigurationError('One or more mapped source columns are unavailable.');
  }
  return async (row: Row): Promise<CellResult> => {
    let rows: TableObject[];
    try {
      rows = mapRouteActionRow(row.data, config.sourceKey, config.mapping);
    } catch (error) {
      if (!(error instanceof TableCrossTableConfigurationError)) throw error;
      return cell(null, 'error', tableName, { error: error.message });
    }
    if (!rows.length) return cell(0, 'not_found', tableName, { row_count: 0, row_ids: [] });
    const { data, error } = await supabase.rpc('route_table_action_rows', {
      p_organization_id: organizationId, p_source_list_id: col.list_id, p_source_row_id: row.id,
      p_column_id: col.id, p_target_list_id: config.targetListId, p_mode: config.mode,
      p_target_key: config.targetKey, p_rows: rows,
    });
    if (error?.code === '22023') return cell(null, 'error', tableName, { error: error.message });
    if (error || !data) throw new Error('Could not route the row to the destination table.');
    return cell(data.row_count, 'found', tableName, { row_count: data.row_count, row_ids: data.row_ids, target_list_id: config.targetListId });
  };
}
