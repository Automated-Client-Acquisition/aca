import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { HttpRequestConfigurationError, makeTableHttpClient, prepareTableHttpRequest, validateTableHttpUrl } from './table-http-request.ts';

const MAX_ROWS = 50_000;
const MAX_PAGES = 10_000;
const MAX_FIELDS = 250;
const FIELD_LENGTH = 1024;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_SNOWFLAKE_RESPONSE_BYTES = 4_000_000;
const WORK_BUDGET_MS = 100_000;
const MODES = ['off', 'query', 'body', 'next_url'] as const;
const COUNTERS = ['$page', '$pageZeroIndex', '$offset'];

type RecordValue = Record<string, unknown>;
type PaginationMode = typeof MODES[number];
type CursorValue = string | number | boolean;
type SnowflakePartition = { handle: string; partition: number; count: number; fields: string[] };
type NextRequest = { url?: string; cursors?: Record<string, CursorValue>; snowflake?: SnowflakePartition };
type Job = { id: string; organization_id: string; locked_until: string; page: number; rows_fetched: number; max_rows: number; attempts: number };
type ImportOutcome = 'done' | 'paused' | 'failed' | 'cancelled' | 'waiting';
const object = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);
const own = (value: unknown, key: string): unknown => value && typeof value === 'object' && Object.hasOwn(value, key)
  ? (value as RecordValue)[key] : undefined;

function optionalPath(raw: unknown, label: string): string {
  const path = typeof raw === 'string' ? raw.trim() : '';
  if (path.length > 256 || path.split('.').some((part) => path && !part)) {
    throw new HttpRequestConfigurationError(`Enter a dot-separated ${label}.`);
  }
  return path;
}

function readPath(value: unknown, path: string): unknown {
  return path ? path.split('.').reduce(own, value) : value;
}

function setBodyPath(body: RecordValue, path: string, value: CursorValue) {
  const parts = path.split('.');
  let current = body;
  for (const [index, key] of parts.entries()) {
    if (Array.isArray(current) && (!/^(0|[1-9]\d{0,2})$/.test(key))) {
      throw new HttpRequestConfigurationError('Array pagination paths must use a numeric index below 1000.');
    }
    if (index === parts.length - 1) {
      current[key] = value;
      break;
    }
    const child = own(current, key);
    if (child == null) current[key] = /^(0|[1-9]\d{0,2})$/.test(parts[index + 1]) ? [] : {};
    else if (typeof child !== 'object') throw new HttpRequestConfigurationError('A body pagination path crosses a non-object value.');
    current = current[key] as RecordValue;
  }
}

function paginationConfig(raw: unknown, method: string) {
  const pagination = object(raw) ? raw : {};
  const mode = pagination.mode ?? 'off';
  if (!MODES.some((candidate) => candidate === mode)) throw new HttpRequestConfigurationError('Choose a supported pagination mode.');
  if (mode === 'body' && method === 'GET') throw new HttpRequestConfigurationError('Choose a method with a request body to use body pagination.');
  const nextPath = mode === 'next_url' ? optionalPath(pagination.next_path, 'next URL path') : '';
  if (mode === 'next_url' && !nextPath) throw new HttpRequestConfigurationError('Enter the response field that contains the next URL.');
  const parameters = [];
  if (mode === 'query' || mode === 'body') {
    if (!Array.isArray(pagination.parameters) || !pagination.parameters.length || pagination.parameters.length > 8) {
      throw new HttpRequestConfigurationError('Enter one to eight pagination parameters.');
    }
    const used = new Set<string>();
    for (const item of pagination.parameters) {
      const key = optionalPath(item?.key, 'pagination parameter name');
      const value = optionalPath(item?.value, 'pagination value or response path');
      if (!key || !value || used.has(key)) throw new HttpRequestConfigurationError('Enter a distinct name and value for each pagination parameter.');
      if (mode === 'body' && key.split('.').some((part) => ['__proto__', 'prototype', 'constructor'].includes(part))) {
        throw new HttpRequestConfigurationError('Choose a supported body pagination path.');
      }
      used.add(key);
      parameters.push({ key, value });
    }
  }
  return {
    mode: mode as PaginationMode,
    parameters,
    next_path: nextPath,
    continue_path: optionalPath(pagination.continue_path, 'continue flag path'),
    total_pages_path: optionalPath(pagination.total_pages_path, 'total pages path'),
  };
}

function headerRecords(records: unknown[]): RecordValue[] {
  if (!records.length) return [];
  const [header, ...rows] = records;
  if (!Array.isArray(header) || header.length > MAX_FIELDS) {
    throw new HttpRequestConfigurationError('The sheet needs a header row with up to 250 columns.');
  }
  const fields = header.map((cell, index) => String(cell ?? '').trim() || `Column ${index + 1}`);
  if (new Set(fields).size !== fields.length || fields.some((field) => field.length > FIELD_LENGTH)) {
    throw new HttpRequestConfigurationError('Use distinct sheet column names.');
  }
  return rows.flatMap((row) => {
    if (!Array.isArray(row)) throw new HttpRequestConfigurationError('The sheet contains an invalid row.');
    if (!row.length || row.every((cell) => cell == null || cell === '')) return [];
    if (row.length > fields.length) throw new HttpRequestConfigurationError('Include a header for each sheet column in the range.');
    return [Object.fromEntries(fields.map((field, index) => [field, row[index] ?? null]))];
  });
}

const STATEMENT_HANDLE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SNOWFLAKE_SELECT = /^SELECT [a-z][a-z0-9_]{0,79}(?:, [a-z][a-z0-9_]{0,79}){0,49} FROM [a-z][a-z0-9_]{0,79}(?:\.[a-z][a-z0-9_]{0,79}){2} LIMIT 50000$/i;

function snowflakePage(payload: unknown, state?: SnowflakePartition) {
  const metadata = own(payload, 'resultSetMetaData');
  const columns = own(metadata, 'rowType');
  const partitions = own(metadata, 'partitionInfo');
  const handle = state?.handle ?? own(payload, 'statementHandle');
  const count = state?.count ?? (Array.isArray(partitions) ? partitions.length : 1);
  const partition = state?.partition ?? 0;
  const fields = state?.fields ?? (Array.isArray(columns) ? columns.map((field) => own(field, 'name')) : []);
  const data = own(payload, 'data');
  if (typeof handle !== 'string' || !STATEMENT_HANDLE.test(handle) || !Array.isArray(data) ||
    !fields.length || fields.length > MAX_FIELDS || fields.some((field) => typeof field !== 'string' || !field || field.length > FIELD_LENGTH) ||
    new Set(fields).size !== fields.length) {
    throw new HttpRequestConfigurationError('Snowflake did not return a result set with distinct column names.');
  }
  const names = fields as string[];
  const records = data.map((row) => {
    if (!Array.isArray(row)) throw new HttpRequestConfigurationError('Snowflake returned an invalid result row.');
    return Object.fromEntries(names.map((field, index) => [field, row[index] ?? null]));
  });
  const next = partition + 1 < Math.min(count, MAX_PAGES)
    ? { snowflake: { handle, partition: partition + 1, count, fields: names } } : null;
  return { records, next };
}

export function prepareTableHttpImport(raw: unknown) {
  if (!object(raw)) throw new HttpRequestConfigurationError('Configure the API import first.');
  if (!['GET', 'POST', 'PUT', 'PATCH'].some((method) => method === raw.method)) {
    throw new HttpRequestConfigurationError('Choose GET, POST, PUT, or PATCH to fetch API records.');
  }
  const spec = prepareTableHttpRequest({
    method: raw.method, url: raw.url, body: raw.body, headers: raw.headers, credential_id: raw.credential_id,
  });
  const base = spec.forRow({});
  const layout = raw.record_layout ?? 'records';
  if (layout !== 'records' && layout !== 'header_row' && layout !== 'snowflake') {
    throw new HttpRequestConfigurationError('Choose a supported record layout.');
  }
  const config = {
    method: spec.method,
    url: base.url.href,
    body: base.body ?? '',
    headers: Object.entries(base.headers).map(([name, value]) => ({ name, value })),
    credential_id: spec.credentialId,
    records_path: optionalPath(raw.records_path, 'records array path'),
    ...(layout !== 'records' && { record_layout: layout }),
    pagination: paginationConfig(raw.pagination, spec.method),
  };
  if (layout === 'header_row' && config.pagination.mode !== 'off') {
    throw new HttpRequestConfigurationError('Header-row imports require a single sheet range.');
  }
  if (layout === 'snowflake') {
    const statement = own(spec.jsonBody, 'statement');
    if (spec.method !== 'POST' || !base.url.hostname.endsWith('.snowflakecomputing.com') ||
      base.url.pathname !== '/api/v2/statements' || config.pagination.mode !== 'off' ||
      typeof statement !== 'string' || !SNOWFLAKE_SELECT.test(statement) ||
      !object(spec.jsonBody) || Object.keys(spec.jsonBody).some((key) => key !== 'statement' && key !== 'timeout')) {
      throw new HttpRequestConfigurationError('Choose columns from a Snowflake table or view to import.');
    }
  }
  const maxResponseBytes = layout === 'snowflake' ? MAX_SNOWFLAKE_RESPONSE_BYTES : MAX_RESPONSE_BYTES;
  if (config.pagination.mode === 'body' && spec.jsonBody !== undefined && !object(spec.jsonBody)) {
    throw new HttpRequestConfigurationError('Body pagination requires a JSON object.');
  }
  const result = {
    config,
    origin: spec.origin,
    request(page: number, offset: number, state: NextRequest, rowLimit = MAX_ROWS) {
      if (layout === 'snowflake' && state.snowflake) {
        const { handle, partition } = state.snowflake;
        if (!STATEMENT_HANDLE.test(handle) || !Number.isInteger(partition) || partition < 1 || partition >= MAX_PAGES) {
          throw new HttpRequestConfigurationError('Snowflake returned an invalid result partition.');
        }
        const url = new URL(`/api/v2/statements/${handle}`, spec.origin);
        url.searchParams.set('partition', String(partition));
        return { method: 'GET', url, headers: base.headers, maxResponseBytes };
      }
      const pagination = config.pagination;
      const url = new URL(state.url ?? base.url.href);
      let body = base.body;
      if (layout === 'snowflake' && rowLimit < MAX_ROWS) {
        const query = spec.jsonBody as { statement: string; timeout?: number };
        const safeLimit = Math.max(1, Math.floor(rowLimit));
        body = JSON.stringify({ ...query, statement: query.statement.replace(/ LIMIT 50000$/i, ` LIMIT ${safeLimit}`) });
      }
      const values = { $page: page + 1, $pageZeroIndex: page, $offset: offset };
      if (pagination.mode === 'query' || pagination.mode === 'body') {
        const payload = JSON.parse(base.body ?? '{}');
        for (const parameter of pagination.parameters) {
          const value = own(values, parameter.value) ?? own(state.cursors, parameter.key);
          if (value === undefined) continue; // Preserve the configured first request cursor.
          if (pagination.mode === 'query') url.searchParams.set(parameter.key, String(value));
          else setBodyPath(payload, parameter.key, value as CursorValue);
        }
        if (pagination.mode === 'body') body = JSON.stringify(payload);
      }
      return { method: config.method, url, body, headers: base.headers, maxResponseBytes };
    },
    page(payload: unknown, currentUrl: URL, page: number, state?: NextRequest): { records: RecordValue[]; next: NextRequest | null } {
      if (layout === 'snowflake') return snowflakePage(payload, state?.snowflake);
      const records = readPath(payload, config.records_path);
      if (!Array.isArray(records)) throw new HttpRequestConfigurationError('The records path must point to a JSON array.');
      const rows = layout === 'header_row' ? headerRecords(records) : records.map((record) => object(record) ? record : { value: record });
      const pagination = config.pagination;
      if (!rows.length || pagination.mode === 'off' || page + 1 >= MAX_PAGES ||
          (pagination.continue_path && !readPath(payload, pagination.continue_path))) return { records: rows, next: null };
      if (pagination.total_pages_path) {
        const value = readPath(payload, pagination.total_pages_path);
        if (!['number', 'string'].includes(typeof value) || value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0) {
          throw new HttpRequestConfigurationError('The total pages path must point to a nonnegative integer.');
        }
        if (page + 1 >= Number(value)) return { records: rows, next: null };
      }
      if (pagination.mode === 'next_url') {
        const link = readPath(payload, pagination.next_path);
        if (link == null || link === '') return { records: rows, next: null };
        if (typeof link !== 'string' || link.length > 8192) {
          throw new HttpRequestConfigurationError('The next URL field must contain a supported HTTPS URL.');
        }
        let next: URL;
        try {
          next = validateTableHttpUrl(new URL(link, currentUrl).href);
        } catch {
          throw new HttpRequestConfigurationError('The API returned an invalid next-page URL.');
        }
        if (next.origin !== spec.origin) throw new HttpRequestConfigurationError('A next-page URL points to a different API origin.');
        return { records: rows, next: { url: next.href } };
      }
      const cursors = new Map<string, CursorValue>();
      for (const parameter of pagination.parameters) {
        if (COUNTERS.includes(parameter.value)) continue;
        const value = readPath(payload, parameter.value);
        if (value == null || value === '') return { records: rows, next: null };
        if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
          throw new HttpRequestConfigurationError('A pagination cursor must be a string, number, or boolean.');
        }
        cursors.set(parameter.key, value);
      }
      return { records: rows, next: { cursors: Object.fromEntries(cursors) } };
    },
  };
  // Validate request-body pagination paths before creating the job.
  result.request(0, 0, {});
  return result;
}

function inspectFields(records: RecordValue[], selected?: string[] | null): string[] {
  if (selected) return selected;
  const fields = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (key.length > FIELD_LENGTH) throw new HttpRequestConfigurationError('The API returned a field name longer than 1,024 characters.');
      fields.add(key);
      if (fields.size > MAX_FIELDS) throw new HttpRequestConfigurationError('The API returned more than 250 fields.');
    }
  }
  return [...fields];
}

function selectFields(raw: unknown): string[] | null {
  if (raw == null) return null;
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_FIELDS ||
    raw.some((field) => typeof field !== 'string' || field.length > FIELD_LENGTH)) {
    throw new HttpRequestConfigurationError('Choose up to 250 fields to import.');
  }
  return [...new Set<string>(raw)];
}

function responsePayload(response: { status: number; text: string }): unknown {
  if (response.status < 200 || response.status >= 300) {
    const hint = response.status >= 300 && response.status < 400 ? ' Enter the final URL.' : '';
    throw new HttpRequestConfigurationError(`The API returned HTTP ${response.status}.${hint}`);
  }
  try {
    return JSON.parse(response.text);
  } catch {
    throw new HttpRequestConfigurationError('The API did not return valid JSON.');
  }
}

type ImportRequest = ReturnType<ReturnType<typeof prepareTableHttpImport>['request']>;
type ImportClient = Awaited<ReturnType<typeof makeTableHttpClient>>;

async function sendImportRequest(client: ImportClient, request: ImportRequest, snowflake: boolean, idempotencyKey?: string) {
  let response = await client({ ...request, idempotencyKey });
  if (!snowflake || response.status !== 202) return response;
  const handle = own(responsePayload(response), 'statementHandle');
  if (typeof handle !== 'string' || !STATEMENT_HANDLE.test(handle)) {
    throw new HttpRequestConfigurationError('Snowflake did not return a valid statement handle.');
  }
  const url = new URL(`/api/v2/statements/${handle}`, request.url.origin);
  for (const delay of [350, 800, 1400]) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    response = await client({ ...request, url, method: 'GET', body: undefined });
    if (response.status !== 202) return response;
  }
  throw new HttpRequestConfigurationError('Snowflake is still running the query. Use a smaller result or a faster warehouse.');
}

async function fingerprint(request: ImportRequest): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([request.url.href, request.body])));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function previewTableHttpImport(supabase: SupabaseClient, organizationId: string, raw: unknown) {
  const plan = prepareTableHttpImport(raw);
  const send = await makeTableHttpClient(supabase, organizationId, { url: plan.config.url, credentialId: plan.config.credential_id });
  const request = plan.request(0, 0, {}, 5);
  const response = await sendImportRequest(send, request, plan.config.record_layout === 'snowflake');
  const { records } = response.status === 204 ? { records: [] } : plan.page(responsePayload(response), request.url, 0);
  return { rows: records.slice(0, 5), fields: inspectFields(records) };
}

export async function startTableHttpImport(
  supabase: SupabaseClient, organizationId: string, userId: string | null, input: RecordValue,
): Promise<{ list_id: string; job_id: string }> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 120) throw new HttpRequestConfigurationError('Enter a table name of up to 120 characters.');
  const maxRows = input.max_rows == null ? MAX_ROWS : Number(input.max_rows);
  if (!Number.isSafeInteger(maxRows) || maxRows < 1 || maxRows > MAX_ROWS) {
    throw new HttpRequestConfigurationError('Choose a row limit between 1 and 50,000.');
  }
  const plan = prepareTableHttpImport(input.config);
  const fields = selectFields(input.fields);
  await makeTableHttpClient(supabase, organizationId, { url: plan.config.url, credentialId: plan.config.credential_id });
  const { data, error } = await supabase.rpc('start_http_table_import', {
    p_organization_id: organizationId, p_created_by: userId, p_name: name,
    p_origin: plan.origin, p_config: plan.config, p_max_rows: maxRows, p_fields: fields,
  });
  if (error || !data?.list_id || !data?.job_id) throw new Error('Could not create the API import.');
  return data;
}

export function kickTableHttpImport(jobId: string): Promise<Response | void> {
  return fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-import-worker`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ job_id: jobId }),
  }).catch(() => console.error('Could not start the HTTP import worker.'));
}

export async function updateTableHttpImport(
  supabase: SupabaseClient, job: Job, update: RecordValue, retryAfterMs = 0,
): Promise<boolean> {
  const { data, error } = await supabase.from('table_import_jobs').update({
    ...update, locked_until: retryAfterMs ? new Date(Date.now() + retryAfterMs).toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq('id', job.id).eq('status', 'running').eq('locked_until', job.locked_until).select('id').maybeSingle();
  if (error) throw new Error('Could not update HTTP import progress.');
  return !!data;
}

export async function deferTableHttpImport(supabase: SupabaseClient, job: Job, error: string): Promise<'waiting' | 'cancelled'> {
  const delay = Math.min(60_000, 2_000 * 2 ** Math.max(0, job.attempts - 1));
  // The cron reclaims this job after the delay so a long backoff never
  // occupies a worker lease or prevents cancellation.
  return await updateTableHttpImport(supabase, job, { error }, delay) ? 'waiting' : 'cancelled';
}

export async function workTableHttpImport(supabase: SupabaseClient, job: Job): Promise<ImportOutcome> {
  const started = Date.now();
  try {
    const { data, error } = await supabase.from('table_http_import_states').select('config,selected_fields,next_request,seen_fingerprints')
      .eq('job_id', job.id).single();
    if (error || !data) throw new Error('Could not load HTTP import state.');
    const plan = prepareTableHttpImport(data.config);
    const send = await makeTableHttpClient(supabase, job.organization_id, { url: plan.config.url, credentialId: plan.config.credential_id });
    const fingerprints = new Set<string>(data.seen_fingerprints);
    let next: NextRequest = data.next_request;
    let page = job.page;
    let fetched = job.rows_fetched;
    while (Date.now() - started < WORK_BUDGET_MS) {
      const { data: current, error: stateError } = await supabase.from('table_import_jobs').select('status,locked_until')
        .eq('id', job.id).maybeSingle();
      if (stateError) throw new Error('Could not check the active HTTP import.');
      if (current?.status !== 'running' || current.locked_until !== job.locked_until) return 'cancelled';
      const request = plan.request(page, fetched, next, job.max_rows);
      const signature = await fingerprint(request);
      const response = await sendImportRequest(send, request, plan.config.record_layout === 'snowflake',
        request.method === 'GET' ? undefined : `aca-import-${job.id}-${page}`);
      if (response.status === 429 || response.status >= 500) {
        return await deferTableHttpImport(supabase, job, `The API returned HTTP ${response.status}.`);
      }
      const result = response.status === 204 ? { records: [], next: null } : plan.page(responsePayload(response), request.url, page, next);
      const rows = result.records.slice(0, Math.max(0, job.max_rows - fetched));
      const fields = inspectFields(rows, data.selected_fields);
      const selectedRows = data.selected_fields
        ? rows.map((row) => Object.fromEntries(fields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]])))
        : rows;
      let done = !result.next || fetched + rows.length >= job.max_rows;
      if (!done && result.next) {
        const upcoming = await fingerprint(plan.request(page + 1, fetched + rows.length, result.next, job.max_rows));
        done = upcoming === signature || fingerprints.has(upcoming);
      }
      const { data: committed, error: writeError } = await supabase.rpc('commit_http_table_import_page', {
        p_job_id: job.id, p_lease: job.locked_until, p_page: page, p_rows: selectedRows, p_fields: fields,
        p_fingerprint: signature, p_next_request: result.next ?? {}, p_done: done,
      });
      if (writeError?.code === '22023') throw new HttpRequestConfigurationError(writeError.message);
      if (writeError) throw new Error('Could not save an HTTP import page.');
      if (!committed) return 'cancelled';
      if (done || !result.next) return 'done';
      fetched += rows.length;
      page += 1;
      next = result.next;
      fingerprints.add(signature);
    }
    return await updateTableHttpImport(supabase, job, {}) ? 'paused' : 'cancelled';
  } catch (error) {
    if (!(error instanceof HttpRequestConfigurationError)) throw error;
    return await updateTableHttpImport(supabase, job, {
      status: 'failed', error: error.message, finished_at: new Date().toISOString(),
    }) ? 'failed' : 'cancelled';
  }
}
