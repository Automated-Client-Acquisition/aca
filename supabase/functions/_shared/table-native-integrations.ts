import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { HttpRequestConfigurationError, makeTableHttpClient, validateTableHttpUrl } from './table-http-request.ts';
import type { CellResult, Row } from './table-runners.ts';

const SALESFORCE_VERSION = 'v66.0';
const SHEETS_ORIGIN = 'https://sheets.googleapis.com';
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;
const COLUMN_KEY = /^[a-z0-9_]{1,100}$/;
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

const ACTIONS = {
  salesforce_find: { method: 'GET', provider: 'Salesforce' },
  salesforce_upsert: { method: 'PATCH', provider: 'Salesforce' },
  sheets_lookup: { method: 'GET', provider: 'Google Sheets' },
  sheets_append: { method: 'POST', provider: 'Google Sheets' },
  snowflake_lookup: { method: 'POST', provider: 'Snowflake' },
} as const;

type NativeAction = keyof typeof ACTIONS;
type RecordValue = Record<string, unknown>;
type Column = { type?: string; config?: RecordValue | null };
type Mapping = Array<{ field: string; column: string }>;
type NativeConfig = {
  kind: 'native_integration';
  origin: string;
  credential_id: string;
  method: 'GET' | 'PATCH' | 'POST';
  run_if?: unknown;
} & (
  { action: 'salesforce_find'; object: string; match_field: string; match_column: string; return_fields: string[]; result_field: string | null } |
  { action: 'salesforce_upsert'; object: string; match_field: string; match_column: string; mappings: Mapping } |
  { action: 'sheets_lookup'; spreadsheet_id: string; range: string; match_column: string; sheet_match_position: number; sheet_value_position: number } |
  { action: 'sheets_append'; spreadsheet_id: string; range: string; columns: string[] } |
  { action: 'snowflake_lookup'; relation: string; match_field: string; match_column: string; return_fields: string[]; result_field: string | null; warehouse: string | null }
);

function record(value: unknown): RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
}

function fail(message: string): never {
  throw new HttpRequestConfigurationError(message);
}

function text(value: unknown, max: number, label: string): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean || clean.length > max || /[\r\n\0]/.test(clean)) fail(`Enter a valid ${label}.`);
  return clean;
}

function identifier(value: unknown, label: string): string {
  const name = text(value, 80, label);
  if (!IDENTIFIER.test(name)) fail(`Enter a valid ${label} using only letters, numbers and underscores.`);
  return name;
}

function columnKey(value: unknown, label: string): string {
  if (typeof value !== 'string' || !COLUMN_KEY.test(value)) fail(`Choose a table column for ${label}.`);
  return value;
}

function fields(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) fail('Choose between 1 and 12 result fields.');
  const names = value.map((field) => identifier(field, 'result field'));
  if (new Set(names.map((field) => field.toLowerCase())).size !== names.length) fail('Choose distinct result fields.');
  return names;
}

function output(value: unknown, names: string[]): string | null {
  if (value == null || value === '') return null;
  const name = identifier(value, 'output field');
  return names.find((field) => field.toLowerCase() === name.toLowerCase()) ?? fail('Include the output field in the result fields.');
}

function mappings(value: unknown): Mapping {
  if (!Array.isArray(value) || !value.length || value.length > 20) fail('Map between 1 and 20 fields to table columns.');
  const entries = value.map((item) => {
    const field = identifier(record(item).field, 'destination field');
    return { field, column: columnKey(record(item).column, field) };
  });
  if (new Set(entries.map(({ field }) => field.toLowerCase())).size !== entries.length) {
    fail('Map each destination field only once.');
  }
  return entries;
}

function sheetPosition(value: unknown): number {
  const position = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(position) || position < 1 || position > 100) fail('Choose a column position between 1 and 100.');
  return position;
}

function actionOf(config: RecordValue): NativeAction {
  if (typeof config.action !== 'string' || !Object.hasOwn(ACTIONS, config.action)) fail('Choose a supported integration action.');
  return config.action as NativeAction;
}

export const isNativeTableIntegrationColumn = (col: Column | null) =>
  col?.type === 'enrichment' && col.config?.kind === 'native_integration';

export const isNativeTableIntegrationWrite = (col: Column | null) =>
  isNativeTableIntegrationColumn(col) && ['salesforce_upsert', 'sheets_append'].includes(String(col?.config?.action));

/** Keep the queued connection, operation and mappings immutable during a run. */
export function getNativeHttpRunConfig(config: unknown): NativeConfig {
  const raw = record(config);
  const action = actionOf(raw);
  if (typeof raw.credential_id !== 'string' || !UUID.test(raw.credential_id)) fail('Choose a saved credential for this integration.');
  const url = validateTableHttpUrl(text(raw.origin, 300, 'connection URL'));
  const hostname = url.hostname;
  if (url.pathname !== '/' || url.search) fail('Enter the HTTPS connection origin without a path.');
  if (action.startsWith('salesforce_') && !hostname.endsWith('.salesforce.com')) fail('Enter your Salesforce HTTPS instance URL.');
  if (action.startsWith('sheets_') && url.origin !== SHEETS_ORIGIN) fail('Use a saved Google Sheets credential.');
  if (action === 'snowflake_lookup' && !hostname.endsWith('.snowflakecomputing.com')) fail('Enter your Snowflake HTTPS account URL.');
  const base = {
    kind: 'native_integration' as const, origin: url.origin, credential_id: raw.credential_id, method: ACTIONS[action].method,
    ...(raw.run_if == null ? {} : { run_if: raw.run_if }),
  };

  if (action === 'salesforce_find' || action === 'salesforce_upsert') {
    const values = {
      ...base, object: identifier(raw.object, 'Salesforce object'),
      match_field: identifier(raw.match_field, 'Salesforce match field'),
      match_column: columnKey(raw.match_column, 'the Salesforce match value'),
    };
    if (action === 'salesforce_find') {
      const return_fields = fields(raw.return_fields);
      return { ...values, action, return_fields, result_field: output(raw.result_field, return_fields) };
    }
    const mapped = mappings(raw.mappings);
    if (mapped.some(({ field }) => field.toLowerCase() === values.match_field.toLowerCase())) {
      fail('Use the external ID for matching only. Remove it from the update fields.');
    }
    return { ...values, action, mappings: mapped };
  }

  if (action === 'sheets_lookup' || action === 'sheets_append') {
    const spreadsheet_id = text(raw.spreadsheet_id, 150, 'spreadsheet ID');
    if (!/^[\w-]{10,150}$/.test(spreadsheet_id)) fail('Enter the spreadsheet ID, without the rest of the URL.');
    const range = text(raw.range, 180, 'spreadsheet range');
    if (range === '.' || range === '..') fail('Enter a range in A1 notation.');
    const values = { ...base, spreadsheet_id, range };
    if (action === 'sheets_lookup') {
      return {
        ...values, action, match_column: columnKey(raw.match_column, 'the spreadsheet match value'),
        sheet_match_position: sheetPosition(raw.sheet_match_position),
        sheet_value_position: sheetPosition(raw.sheet_value_position),
      };
    }
    if (!Array.isArray(raw.columns) || !raw.columns.length || raw.columns.length > 20) fail('Select between 1 and 20 columns to append.');
    return { ...values, action, columns: raw.columns.map((column) => columnKey(column, 'the appended value')) };
  }

  const relation = text(raw.relation, 244, 'fully qualified Snowflake table name');
  const parts = relation.split('.');
  if (parts.length !== 3 || !parts.every((part) => IDENTIFIER.test(part))) fail('Enter a Snowflake table as DATABASE.SCHEMA.TABLE.');
  const return_fields = fields(raw.return_fields).map((field) => field.toUpperCase());
  return {
    ...base, action, relation: relation.toUpperCase(), return_fields, result_field: output(raw.result_field, return_fields),
    match_field: identifier(raw.match_field, 'Snowflake match field').toUpperCase(),
    match_column: columnKey(raw.match_column, 'the Snowflake match value'),
    warehouse: raw.warehouse ? identifier(raw.warehouse, 'Snowflake warehouse').toUpperCase() : null,
  };
}

function scalar(row: Row, key: string): string | number | boolean | null {
  const value = Object.hasOwn(row.data, key) ? row.data[key] : null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return typeof value === 'string' && value.trim() ? value : null;
}

function cell(provider: string, value: unknown, outcome: CellResult['outcome'], details: RecordValue = {}): CellResult {
  return { value, outcome, credits: 0, meta: { status: outcome, provider, at: new Date().toISOString(), ...details } };
}

function matched(provider: string, value: unknown, status: number): CellResult {
  return value == null || (typeof value === 'string' && !value.trim())
    ? cell(provider, null, 'not_found', { http_status: status })
    : cell(provider, value, 'found', { http_status: status });
}

function vendorResponse(provider: string, response: { status: number; text: string }) {
  if (response.status < 200 || response.status >= 300) {
    fail(`${provider} returned HTTP ${response.status}. Check the saved credential and destination settings.`);
  }
  try {
    return response.text && JSON.parse(response.text);
  } catch {
    fail(`${provider} did not return valid JSON.`);
  }
}

function soqlValue(value: string | number | boolean): string {
  if (typeof value !== 'string') return String(value);
  // eslint-disable-next-line no-control-regex -- SOQL values must reject literal control characters.
  if (value.length > 1000 || /[\x00-\x1f]/.test(value)) fail('The Salesforce match value is too long or contains a control character.');
  return "'" + value.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'";
}

type Send = Awaited<ReturnType<typeof makeTableHttpClient>>;
const snowflakeDelay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function executeNative(config: NativeConfig, send: Send) {
  const provider = ACTIONS[config.action].provider;
  const sheetsUrl = 'spreadsheet_id' in config
    ? `${config.origin}/v4/spreadsheets/${encodeURIComponent(config.spreadsheet_id)}/values/${encodeURIComponent(config.range)}`
    : '';
  let sheetRows: Promise<{ index: Map<string, unknown>; status: number }> | undefined;

  return async (row: Row, idempotencyKey?: string): Promise<CellResult> => {
    const value = 'match_column' in config ? scalar(row, config.match_column) : null;
    if ('match_column' in config && value == null) return cell(provider, null, 'not_found');

    switch (config.action) {
      case 'salesforce_find': {
        const endpoint = new URL(`/services/data/${SALESFORCE_VERSION}/query`, config.origin);
        endpoint.searchParams.set('q', `SELECT ${config.return_fields.join(', ')} FROM ${config.object} WHERE ${config.match_field} = ${soqlValue(value!)} LIMIT 1`);
        const response = await send({ url: endpoint, method: 'GET' });
        const payload = record(vendorResponse(provider, response));
        if (!Array.isArray(payload.records)) fail('Salesforce returned an unexpected query result.');
        const first = record(payload.records[0]);
        const selected = Object.fromEntries(config.return_fields.filter((field) => Object.hasOwn(first, field))
          .map((field) => [field, first[field]]));
        return matched(provider, config.result_field ? selected[config.result_field] : Object.keys(selected).length ? selected : null, response.status);
      }
      case 'salesforce_upsert': {
        const externalId = String(value);
        if (externalId === '.' || externalId === '..' || externalId.length > 300) fail('The Salesforce external ID is invalid.');
        const body = Object.fromEntries(config.mappings
          .filter(({ column }) => Object.hasOwn(row.data, column))
          .map(({ field, column }) => [field, row.data[column]]));
        if (!Object.keys(body).length) return cell(provider, null, 'not_found');
        const url = `${config.origin}/services/data/${SALESFORCE_VERSION}/sobjects/${config.object}/${config.match_field}/${encodeURIComponent(externalId)}`;
        const response = await send({ url, method: 'PATCH', body: JSON.stringify(body), idempotencyKey });
        const result = record(vendorResponse(provider, response));
        return cell(provider, { success: true, ...(result.id ? { id: result.id } : {}), created: response.status === 201 },
          'found', { http_status: response.status });
      }
      case 'sheets_lookup': {
        if (!sheetRows) {
          const pending = send({ url: `${sheetsUrl}?valueRenderOption=UNFORMATTED_VALUE`, method: 'GET', maxResponseBytes: 1_000_000 })
            .then((response) => {
              const range = record(vendorResponse(provider, response));
              if (range.values !== undefined && !Array.isArray(range.values)) fail('Google Sheets returned an unexpected range.');
              const index = new Map<string, unknown>();
              for (const entries of Array.isArray(range.values) ? range.values : []) {
                if (!Array.isArray(entries) || entries[config.sheet_match_position - 1] == null) continue;
                const key = String(entries[config.sheet_match_position - 1]).trim();
                if (!index.has(key)) index.set(key, entries[config.sheet_value_position - 1]);
              }
              return { index, status: response.status };
            });
          sheetRows = pending.catch((error) => { sheetRows = undefined; throw error; });
        }
        const { index, status } = await sheetRows;
        return matched(provider, index.get(String(value).trim()), status);
      }
      case 'sheets_append': {
        const values = config.columns.map((key) => scalar(row, key));
        if (values.every((value) => value === null)) return cell(provider, null, 'not_found');
        const url = `${sheetsUrl}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
        const response = await send({ url, method: 'POST', body: JSON.stringify({ values: [values.map((entry) => entry ?? '')] }), idempotencyKey });
        const updates = record(record(vendorResponse(provider, response)).updates);
        if (updates.updatedRows !== 1) fail('Google Sheets did not confirm the appended row. Check the destination before retrying.');
        return cell(provider, { range: updates.updatedRange ?? null, rows: 1 }, 'found', { http_status: response.status });
      }
      case 'snowflake_lookup': {
        const endpoint = `${config.origin}/api/v2/statements`;
        const statement = `SELECT ${config.return_fields.join(', ')} FROM ${config.relation} WHERE ${config.match_field} = ? LIMIT 1`;
        const body = JSON.stringify({
          statement, timeout: 8, bindings: { '1': { type: 'TEXT', value: String(value) } },
          ...(config.warehouse ? { warehouse: config.warehouse } : {}),
        });
        let response = await send({ url: endpoint, method: 'POST', body });
        for (const delay of [400, 800]) {
          if (response.status !== 202) break;
          const handle = record(vendorResponse(provider, response)).statementHandle;
          if (typeof handle !== 'string' || !UUID.test(handle)) fail('Snowflake did not return a valid statement handle.');
          await snowflakeDelay(delay);
          response = await send({ url: `${endpoint}/${handle}`, method: 'GET' });
        }
        if (response.status === 202) fail('Snowflake did not finish in time. Try again or use a shorter lookup.');
        const payload = record(vendorResponse(provider, response));
        if (!Array.isArray(payload.data)) fail('Snowflake returned an unexpected lookup result.');
        const first = payload.data[0];
        if (!Array.isArray(first)) return matched(provider, null, response.status);
        const selected = Object.fromEntries(config.return_fields.map((field, i) => [field, first[i] ?? null]));
        return matched(provider, config.result_field ? selected[config.result_field] : selected, response.status);
      }
    }
  };
}

/** Native writes are always dispatched from a durable column run. */
export async function makeNativeTableIntegration(
  supabase: SupabaseClient, col: Column, orgId: string, runId?: string,
  connect: typeof makeTableHttpClient = makeTableHttpClient,
) {
  const config = getNativeHttpRunConfig(col.config);
  const provider = ACTIONS[config.action].provider;
  const send = await connect(supabase, orgId, { url: config.origin, credentialId: config.credential_id });
  const operation = executeNative(config, send);

  return async (row: Row): Promise<CellResult> => {
    const finish = async (result: CellResult) => {
      if (!runId) return result;
      const { error } = await supabase.rpc('finish_table_http_attempt', {
        p_run_id: runId, p_row_id: row.id, p_result: result,
      });
      if (error) throw new Error('Could not persist the integration result.');
      return result;
    };
    if (runId) {
      const { data, error } = await supabase.rpc('claim_table_http_attempt', { p_run_id: runId, p_row_id: row.id });
      if (error) throw new Error('Could not reserve this integration request.');
      if (data?.status === 'previous') {
        return data.result ?? await finish(cell(provider, null, 'error', { error: 'The previous request was interrupted. Check the destination before running this row again.' }));
      }
      if (data?.status !== 'claimed') return cell(provider, null, 'error', { error: 'The request is already in flight or the run was stopped.' });
    }
    if (!runId && isNativeTableIntegrationWrite(col)) {
      return cell(provider, null, 'error', { error: 'Run this saved column to write to the destination.' });
    }

    let result: CellResult;
    try {
      result = await operation(row, runId && isNativeTableIntegrationWrite(col) ? `aca-${runId}-${row.id}` : undefined);
    } catch (error) {
      const message = error instanceof HttpRequestConfigurationError ? error.message
        : isNativeTableIntegrationWrite(col)
        ? 'The response could not be read. Check the destination before running this row again.'
        : `${provider} could not complete the lookup.`;
      result = cell(provider, null, 'error', { error: message });
    }
    return await finish(result);
  };
}
