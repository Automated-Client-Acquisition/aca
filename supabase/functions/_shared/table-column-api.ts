import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { ApiError, decodeCursor, paginated, parseLimit, requireUuid } from './rest-api.ts';

export const TABLE_COLUMN_TYPES = [
  'text', 'number', 'url', 'email', 'phone', 'boolean',
  'enrichment', 'waterfall', 'ai', 'agent', 'signal', 'formula',
] as const;

const TABLE_FIELDS = 'id,name,description,status,lead_count,source_config,created_at,updated_at';
const COLUMN_FIELDS = 'id,list_id,key,name,type,config,hidden,position,width,created_at,updated_at';
const EDITABLE_FIELDS = ['name', 'config', 'hidden', 'position', 'width'];
const COLUMN_PAGE_SIZE = 200;
const MAX_ROWS_PER_ADD = 500;
const MAX_ROWS_PER_DELETE = 5000;
const MAX_COLUMNS_PER_CREATE = 100;

const DEFAULT_STARTER_COLUMNS = [
  { key: 'full_name', name: 'Full name', type: 'text' as const, width: 190 },
  { key: 'company_name', name: 'Company', type: 'text' as const, width: 190 },
  { key: 'company_url', name: 'Domain', type: 'url' as const, width: 170 },
  { key: 'email', name: 'Email', type: 'email' as const, width: 220 },
];

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function workspace(orgId: string): string {
  if (!orgId) throw new ApiError('A workspace is required', 403);
  return orgId;
}

function normalizeColumnKey(raw: string): string {
  const norm = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80);
  return norm || `c_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
}

function titleCaseKey(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120);
}

function guessColumnType(key: string): 'text' | 'number' | 'url' | 'email' | 'phone' | 'boolean' {
  const k = key.toLowerCase();
  if (k.includes('email')) return 'email';
  if (k.includes('phone') || k.includes('mobile')) return 'phone';
  if (k.includes('url') || k.includes('website') || k.includes('domain') || k.includes('linkedin')) return 'url';
  if (k.startsWith('has_') || k.startsWith('is_')) return 'boolean';
  return 'text';
}

export async function listDataTables(
  supabase: SupabaseClient,
  orgId: string,
  options: { limit?: unknown; cursor?: unknown; include_archived?: boolean } = {},
) {
  workspace(orgId);
  const pagination = new URL('https://pagination.invalid');
  if (options.limit !== undefined) pagination.searchParams.set('limit', String(options.limit));
  if (options.cursor != null) pagination.searchParams.set('cursor', String(options.cursor));
  const limit = parseLimit(pagination);
  const cursor = decodeCursor(pagination);
  let query = supabase.from('lead_lists').select('id,name,description,status,lead_count,created_at,updated_at')
    .eq('organization_id', orgId).eq('source_type', 'table').order('id').limit(limit + 1);
  if (!options.include_archived) query = query.neq('status', 'archived');
  if (cursor) query = query.gt('id', cursor);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return paginated(data ?? [], limit, 'id');
}

export async function getDataTable(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
) {
  const tableId = requireUuid(rawTableId, 'table_id');
  const { data: table, error } = await supabase.from('lead_lists').select(TABLE_FIELDS)
    .eq('organization_id', workspace(orgId)).eq('source_type', 'table').eq('id', tableId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!table) throw new ApiError('Table not found', 404);
  const columns = await listTableColumns(supabase, orgId, tableId);
  return { ...table, columns };
}

export async function createDataTable(
  supabase: SupabaseClient,
  orgId: string,
  input: unknown,
  userId?: string | null,
) {
  workspace(orgId);
  if (!isObject(input)) throw new ApiError('Provide a JSON object with a table name');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 120) {
    throw new ApiError('name must contain 1 to 120 characters');
  }
  const name = input.name.trim();
  let description: string | null = null;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== 'string' || input.description.length > 1000) {
      throw new ApiError('description must be a string of at most 1,000 characters');
    }
    description = input.description.trim() || null;
  }

  const rawRows = input.rows;
  if (rawRows !== undefined && (!Array.isArray(rawRows) || rawRows.length > MAX_ROWS_PER_ADD || rawRows.some((r) => !isObject(r)))) {
    throw new ApiError(`rows must be an array of at most ${MAX_ROWS_PER_ADD} JSON objects`);
  }
  const rows = (rawRows ?? []) as JsonObject[];

  const rawColumns = input.columns;
  if (rawColumns !== undefined && (!Array.isArray(rawColumns) || rawColumns.length > MAX_COLUMNS_PER_CREATE)) {
    throw new ApiError(`columns must be an array of at most ${MAX_COLUMNS_PER_CREATE} column definitions`);
  }

  const validatedColumns: JsonObject[] = [];
  const usedKeys = new Set<string>();
  if (Array.isArray(rawColumns)) {
    for (let i = 0; i < rawColumns.length; i++) {
      const colInput = rawColumns[i];
      if (!isObject(colInput)) throw new ApiError(`columns[${i}] must be an object`);
      const fields = columnFields({ type: 'text', ...colInput }, true);
      const key = typeof fields.key === 'string' ? fields.key : normalizeColumnKey(String(fields.name));
      if (usedKeys.has(key)) throw new ApiError(`Duplicate column key "${key}"`, 409);
      usedKeys.add(key);
      validatedColumns.push({ ...fields, key, position: fields.position ?? i });
    }
  } else if (rows.length === 0) {
    DEFAULT_STARTER_COLUMNS.forEach((col, i) => {
      usedKeys.add(col.key);
      validatedColumns.push({ ...col, hidden: false, position: i, config: {} });
    });
  }

  // Ensure columns exist for any keys present in initial rows
  for (const row of rows) {
    for (const rawKey of Object.keys(row)) {
      const key = /^[a-z0-9_]{1,80}$/.test(rawKey) ? rawKey : normalizeColumnKey(rawKey);
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        validatedColumns.push({
          key,
          name: titleCaseKey(key),
          type: guessColumnType(key),
          width: 170,
          hidden: false,
          position: validatedColumns.length,
          config: {},
        });
      }
    }
  }

  const { data: table, error: tableErr } = await supabase.from('lead_lists').insert({
    organization_id: orgId,
    name,
    description,
    source_type: 'table',
    lead_count: 0,
    source_config: { kind: rows.length ? 'api' : 'blank' },
    ...(userId ? { created_by: userId } : {}),
  }).select(TABLE_FIELDS).single();
  if (tableErr) throw new Error(tableErr.message);

  let insertedColumns: unknown[] = [];
  if (validatedColumns.length) {
    const { data: cols, error: colErr } = await supabase.from('list_columns').insert(
      validatedColumns.map((c) => ({ ...c, list_id: table.id, organization_id: orgId })),
    ).select(COLUMN_FIELDS);
    if (colErr) throw new Error(colErr.message);
    insertedColumns = cols ?? [];
  }

  let rowsAdded = 0;
  if (rows.length) {
    const rowPayloads = rows.map((row) => {
      const data: JsonObject = {};
      for (const [k, v] of Object.entries(row)) {
        const key = /^[a-z0-9_]{1,80}$/.test(k) ? k : normalizeColumnKey(k);
        data[key] = v === '' ? null : v;
      }
      return { list_id: table.id, organization_id: orgId, data };
    });
    const { data: insertedRows, error: rowErr } = await supabase.from('list_rows').insert(rowPayloads).select('id');
    if (rowErr) throw new Error(rowErr.message);
    rowsAdded = insertedRows?.length ?? rowPayloads.length;
  }

  return {
    ...table,
    lead_count: rowsAdded,
    columns: insertedColumns,
    rows_added: rowsAdded,
  };
}

export async function updateDataTable(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  input: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  if (!isObject(input) || !Object.keys(input).length) throw new ApiError('Supply at least one table field');
  const patch: JsonObject = {};
  for (const field of Object.keys(input)) {
    if (!['name', 'description', 'status'].includes(field)) {
      throw new ApiError(`Table field "${field}" cannot be edited`);
    }
  }
  if ('name' in input) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 120) {
      throw new ApiError('name must contain 1 to 120 characters');
    }
    patch.name = input.name.trim();
  }
  if ('description' in input) {
    if (input.description !== null && (typeof input.description !== 'string' || input.description.length > 1000)) {
      throw new ApiError('description must be a string of at most 1,000 characters, or null');
    }
    patch.description = input.description === null ? null : input.description.trim() || null;
  }
  if ('status' in input) {
    if (input.status !== 'active' && input.status !== 'archived') {
      throw new ApiError('status must be "active" or "archived"');
    }
    patch.status = input.status;
  }
  const { data, error } = await supabase.from('lead_lists').update({
    ...patch,
    updated_at: new Date().toISOString(),
  }).eq('organization_id', orgId).eq('source_type', 'table').eq('id', tableId).select(TABLE_FIELDS).single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteDataTable(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const { error } = await supabase.from('lead_lists').update({
    status: 'archived',
    updated_at: new Date().toISOString(),
  }).eq('organization_id', orgId).eq('source_type', 'table').eq('id', tableId);
  if (error) throw new Error(error.message);
  return { id: tableId, status: 'archived', deleted: true };
}

async function requireTable(supabase: SupabaseClient, orgId: string, value: unknown): Promise<string> {
  const tableId = requireUuid(value, 'table_id');
  const { data, error } = await supabase.from('lead_lists').select('id')
    .eq('organization_id', workspace(orgId)).eq('source_type', 'table').eq('id', tableId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError('Table not found', 404);
  return tableId;
}

function columnsInTable(supabase: SupabaseClient, orgId: string, tableId: string) {
  return supabase.from('list_columns').select(COLUMN_FIELDS)
    .eq('organization_id', orgId).eq('list_id', tableId);
}

async function requireColumn(supabase: SupabaseClient, orgId: string, tableId: string, value: unknown) {
  const columnId = requireUuid(value, 'column_id');
  const { data, error } = await columnsInTable(supabase, orgId, tableId).eq('id', columnId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError('Column not found', 404);
  return data;
}

export async function listTableColumns(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  columnId?: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  if (columnId !== undefined) return await requireColumn(supabase, orgId, tableId, columnId);
  const columns = [];
  for (let offset = 0;; offset += COLUMN_PAGE_SIZE) {
    const { data, error } = await columnsInTable(supabase, orgId, tableId)
      .order('position').order('id').range(offset, offset + COLUMN_PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    columns.push(...(data ?? []));
    if ((data?.length ?? 0) < COLUMN_PAGE_SIZE) return columns;
  }
}

export async function listTableRows(supabase: SupabaseClient, orgId: string, url: URL) {
  const tableId = await requireTable(supabase, orgId, url.searchParams.get('table_id'));
  const limit = parseLimit(url);
  const cursor = decodeCursor(url, /^[1-9]\d{0,15}$/);
  if (cursor !== null && !Number.isSafeInteger(Number(cursor))) {
    throw new ApiError('Invalid row cursor');
  }
  const rawFields = url.searchParams.get('fields');
  const fields = rawFields === null ? null : [...new Set(rawFields.split(','))];
  if (fields && (fields.length > 50 || fields.some((key) => !/^[a-z0-9_]{1,80}$/.test(key)))) {
    throw new ApiError('fields must contain up to 50 comma-separated column keys');
  }
  let filters: unknown;
  const rawFilters = url.searchParams.get('filters') ?? '{}';
  try {
    if (rawFilters.length > 4096) throw new Error();
    filters = JSON.parse(rawFilters);
  } catch {
    throw new ApiError('filters must be a JSON object of column keys and exact values');
  }
  if (!isObject(filters) || Object.entries(filters).length > 10 || Object.entries(filters).some(([key, value]) =>
    !/^[a-z0-9_]{1,80}$/.test(key) || (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) ||
    (typeof value === 'number' && !Number.isFinite(value)))) {
    throw new ApiError('filters accepts at most 10 scalar column values');
  }
  const keys = [...new Set([...(fields ?? []), ...Object.keys(filters)])];
  if (keys.length) {
    const { data, error } = await supabase.from('list_columns').select('key')
      .eq('organization_id', orgId).eq('list_id', tableId).in('key', keys);
    if (error) throw new Error(error.message);
    if (data?.length !== keys.length) throw new ApiError('A requested column key is not in this table');
  }
  let query = supabase.from('list_rows').select('id,data,created_at,updated_at')
    .eq('organization_id', orgId).eq('list_id', tableId).order('id').limit(limit + 1);
  if (cursor !== null) query = query.gt('id', Number(cursor));
  if (Object.keys(filters).length) query = query.contains('data', JSON.stringify(filters));
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return paginated((data ?? []).map((row) => ({
    ...row,
    data: fields ? Object.fromEntries(fields.map((key) => [key, row.data?.[key] ?? null])) : row.data,
  })), limit, 'id');
}

/** Merge config objects, replace arrays/scalars, and remove keys explicitly set to null. */
export function mergeColumnConfig(current: JsonObject, patch: JsonObject, depth = 0): JsonObject {
  if (depth > 20) throw new ApiError('Column config is nested too deeply');
  const fields = new Map(Object.entries(current));
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      fields.delete(key);
    } else if (isObject(value)) {
      const previous = fields.get(key);
      fields.set(key, mergeColumnConfig(isObject(previous) ? previous : {}, value, depth + 1));
    } else {
      fields.set(key, value);
    }
  }
  return Object.fromEntries(fields);
}

function columnFields(input: unknown, create = false): JsonObject {
  if (!isObject(input) || !Object.keys(input).length) throw new ApiError('Supply at least one column field');
  const allowed = create ? [...EDITABLE_FIELDS, 'type', 'key'] : EDITABLE_FIELDS;
  for (const field of Object.keys(input)) {
    if (!allowed.includes(field)) throw new ApiError(`Column field "${field}" cannot be ${create ? 'set' : 'edited'}`);
  }

  const fields = { ...input };
  if (create || 'name' in fields) {
    if (typeof fields.name !== 'string' || !fields.name.trim() || fields.name.trim().length > 120) {
      throw new ApiError('name must contain 1 to 120 characters');
    }
    fields.name = fields.name.trim();
  }
  if (create) {
    if (!TABLE_COLUMN_TYPES.some((type) => type === fields.type)) throw new ApiError('Unsupported column type');
    if ('key' in fields && (typeof fields.key !== 'string' || !/^[a-z0-9_]{1,80}$/.test(fields.key))) {
      throw new ApiError('key must contain 1 to 80 lowercase letters, digits or underscores');
    }
  }
  if ('config' in fields) {
    if (!isObject(fields.config) || JSON.stringify(fields.config).length > 48_000) {
      throw new ApiError('config must be a JSON object of at most 48,000 characters');
    }
    const { name_aliases: _internal, ...config } = fields.config;
    fields.config = config;
  }
  if ('hidden' in fields && typeof fields.hidden !== 'boolean') throw new ApiError('hidden must be a boolean');
  if ('position' in fields && (!Number.isInteger(fields.position) || Number(fields.position) < 0 || Number(fields.position) > 2_147_483_646)) {
    throw new ApiError('position must be a nonnegative integer');
  }
  if ('width' in fields && fields.width !== null && (!Number.isInteger(fields.width) || Number(fields.width) < 80 || Number(fields.width) > 640)) {
    throw new ApiError('width must be an integer between 80 and 640, or null');
  }
  return fields;
}

export async function createTableColumn(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  input: unknown,
) {
  const fields = columnFields(input, true);
  const tableId = await requireTable(supabase, orgId, rawTableId);
  if (fields.position === undefined) {
    const { data, error } = await supabase.from('list_columns').select('position')
      .eq('organization_id', orgId).eq('list_id', tableId).order('position', { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    fields.position = (data?.position ?? -1) + 1;
  }
  const { data, error } = await supabase.from('list_columns').insert({
    ...fields,
    key: fields.key ?? `c_${crypto.randomUUID().replaceAll('-', '')}`,
    list_id: tableId,
    organization_id: orgId,
  }).select(COLUMN_FIELDS).single();
  if (error?.code === '23505') throw new ApiError('A column already uses that key in this table', 409);
  if (error) throw new Error(error.message);
  return data;
}

export async function updateTableColumn(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  columnId: unknown,
  input: unknown,
) {
  const fields = columnFields(input);
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const current = await requireColumn(supabase, orgId, tableId, columnId);
  if (isObject(fields.config)) fields.config = mergeColumnConfig(current.config ?? {}, fields.config);
  if (typeof fields.name === 'string' && fields.name !== current.name) {
    const config = (fields.config ?? current.config ?? {}) as JsonObject;
    const aliases = Array.isArray(config.name_aliases) ? config.name_aliases : [];
    fields.config = { ...config, name_aliases: [...new Set([current.name, ...aliases])] };
  }
  const revision = new Date(Math.max(Date.now(), Date.parse(current.updated_at) + 1)).toISOString();
  const { data, error } = await supabase.from('list_columns').update({ ...fields, updated_at: revision })
    .eq('organization_id', orgId).eq('list_id', tableId).eq('id', current.id)
    .eq('updated_at', current.updated_at).select(COLUMN_FIELDS).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError('The column changed during this edit. Read it again and retry.', 409);
  return data;
}

export async function deleteTableColumn(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  columnId: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const current = await requireColumn(supabase, orgId, tableId, columnId);
  const { error } = await supabase.from('list_columns').delete()
    .eq('organization_id', orgId).eq('list_id', tableId).eq('id', current.id);
  if (error) throw new Error(error.message);
  return { id: current.id, key: current.key, name: current.name, deleted: true };
}

export async function listTableRowsFromArgs(
  supabase: SupabaseClient,
  orgId: string,
  args: { table_id?: unknown; limit?: unknown; cursor?: unknown; fields?: unknown; filters?: unknown },
) {
  const url = new URL('https://rows.invalid');
  if (args.table_id !== undefined && args.table_id !== null) url.searchParams.set('table_id', String(args.table_id));
  if (args.limit !== undefined && args.limit !== null) url.searchParams.set('limit', String(args.limit));
  if (args.cursor !== undefined && args.cursor !== null) url.searchParams.set('cursor', String(args.cursor));
  if (Array.isArray(args.fields)) {
    url.searchParams.set('fields', args.fields.map(String).join(','));
  } else if (typeof args.fields === 'string' && args.fields.trim()) {
    url.searchParams.set('fields', args.fields.trim());
  }
  if (args.filters !== undefined && args.filters !== null) {
    url.searchParams.set('filters', typeof args.filters === 'string' ? args.filters : JSON.stringify(args.filters));
  }
  return await listTableRows(supabase, orgId, url);
}

export async function addTableRows(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  input: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  let rawRows: unknown;
  let autoCreateColumns = true;
  if (Array.isArray(input)) {
    rawRows = input;
  } else if (isObject(input)) {
    rawRows = input.rows;
    if (input.auto_create_columns === false) autoCreateColumns = false;
  } else {
    throw new ApiError('Provide a rows array or { rows: [...] }');
  }
  if (!Array.isArray(rawRows) || rawRows.length === 0 || rawRows.length > MAX_ROWS_PER_ADD || rawRows.some((r) => !isObject(r))) {
    throw new ApiError(`rows must be a non-empty array of at most ${MAX_ROWS_PER_ADD} JSON objects`);
  }
  const rows = rawRows as JsonObject[];

  const normalizedRows = rows.map((row) => {
    const data: JsonObject = {};
    for (const [rawKey, value] of Object.entries(row)) {
      const key = /^[a-z0-9_]{1,80}$/.test(rawKey) ? rawKey : normalizeColumnKey(rawKey);
      data[key] = value === '' ? null : value;
    }
    return data;
  });

  let createdColumns: unknown[] = [];
  if (autoCreateColumns) {
    const existingCols = await listTableColumns(supabase, orgId, tableId) as Array<{ key: string; position: number }>;
    const existingKeys = new Set(existingCols.map((c) => c.key));
    let nextPos = existingCols.reduce((max, c) => Math.max(max, c.position ?? -1), -1) + 1;
    const missingKeys: string[] = [];
    for (const data of normalizedRows) {
      for (const key of Object.keys(data)) {
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          missingKeys.push(key);
        }
      }
    }
    if (missingKeys.length) {
      const { data: cols, error: colErr } = await supabase.from('list_columns').insert(
        missingKeys.map((key) => ({
          list_id: tableId,
          organization_id: orgId,
          key,
          name: titleCaseKey(key),
          type: guessColumnType(key),
          width: 170,
          hidden: false,
          position: nextPos++,
          config: {},
        })),
      ).select(COLUMN_FIELDS);
      if (colErr) throw new Error(colErr.message);
      createdColumns = cols ?? [];
    }
  }

  const { data: inserted, error } = await supabase.from('list_rows').insert(
    normalizedRows.map((data) => ({ list_id: tableId, organization_id: orgId, data })),
  ).select('id,data,created_at,updated_at');
  if (error) throw new Error(error.message);
  return {
    inserted: inserted?.length ?? 0,
    rows: inserted ?? [],
    created_columns: createdColumns,
  };
}

function requireRowId(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value.trim()) ? Number(value.trim()) : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) throw new ApiError('row_id must be a positive integer');
  return n;
}

export async function updateTableRow(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  rawRowId: unknown,
  input: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const rowId = requireRowId(rawRowId);
  const rawPatch = isObject(input) && isObject(input.data) ? input.data : input;
  if (!isObject(rawPatch) || !Object.keys(rawPatch).length) {
    throw new ApiError('Supply a non-empty JSON object of cell values');
  }
  const { data: existing, error: fetchErr } = await supabase.from('list_rows').select('id,data')
    .eq('organization_id', orgId).eq('list_id', tableId).eq('id', rowId).maybeSingle();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!existing) throw new ApiError('Row not found', 404);

  const merged: JsonObject = { ...(isObject(existing.data) ? existing.data : {}) };
  for (const [key, value] of Object.entries(rawPatch)) {
    if (!/^[a-z0-9_]{1,80}$/.test(key)) throw new ApiError(`Invalid column key "${key}"`);
    merged[key] = value === '' ? null : value;
  }

  const { data, error } = await supabase.from('list_rows').update({
    data: merged,
    updated_at: new Date().toISOString(),
  }).eq('organization_id', orgId).eq('list_id', tableId).eq('id', rowId)
    .select('id,data,created_at,updated_at').single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteTableRows(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  input: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const rawIds = Array.isArray(input) ? input : isObject(input) ? input.row_ids : undefined;
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_ROWS_PER_DELETE) {
    throw new ApiError(`row_ids must be a non-empty array of at most ${MAX_ROWS_PER_DELETE} row IDs`);
  }
  const rowIds = [...new Set(rawIds.map((id) => requireRowId(id)))];
  let deleted = 0;
  for (let i = 0; i < rowIds.length; i += 500) {
    const chunk = rowIds.slice(i, i + 500);
    const { data, error } = await supabase.from('list_rows').delete()
      .eq('organization_id', orgId).eq('list_id', tableId).in('id', chunk).select('id');
    if (error) throw new Error(error.message);
    deleted += data?.length ?? 0;
  }
  return { deleted, row_ids: rowIds };
}

async function invokeInternalEdgeFn(fnName: string, body: JsonObject): Promise<JsonObject> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Server configuration missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  const res = await fetch(`${supabaseUrl}/functions/v1/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: JsonObject = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text };
  }
  if (!res.ok || parsed.success === false) {
    const status = res.status >= 400 && res.status < 500 ? res.status : 400;
    throw new ApiError(String(parsed.error || `${fnName} failed with HTTP ${res.status}`), status);
  }
  return parsed;
}

export async function startTableColumnRun(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  columnId: unknown,
  input: unknown = {},
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const col = await requireColumn(supabase, orgId, tableId, columnId);
  const opts = isObject(input) ? input : {};
  const scope = opts.scope === 'all' || opts.scope === 'rows' ? opts.scope : 'empty';
  const payload: JsonObject = {
    action: 'start',
    organization_id: orgId,
    list_id: tableId,
    column_id: col.id,
    scope,
  };
  if (Array.isArray(opts.row_ids)) payload.row_ids = opts.row_ids;
  if (opts.row_limit !== undefined && opts.row_limit !== null) payload.row_limit = opts.row_limit;
  if (isObject(opts.filter)) payload.filter = opts.filter;
  if (Array.isArray(opts.except_ids)) payload.except_ids = opts.except_ids;
  const result = await invokeInternalEdgeFn('table-column-run', payload);
  return {
    run_id: result.run_id,
    table_id: tableId,
    column_id: col.id,
    scope,
    estimate: result.estimate,
    engine: result.engine,
  };
}

export async function listTableColumnRuns(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  rawColumnId?: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  let query = supabase.from('list_column_runs')
    .select('id,list_id,column_id,status,scope,engine,total_estimate,processed,succeeded,failed,error,created_at,started_at,finished_at')
    .eq('organization_id', orgId)
    .eq('list_id', tableId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (rawColumnId !== undefined && rawColumnId !== null && rawColumnId !== '') {
    query = query.eq('column_id', requireUuid(rawColumnId, 'column_id'));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function stopTableColumnRun(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  rawColumnId?: unknown,
  rawRunId?: unknown,
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const payload: JsonObject = { action: 'stop', organization_id: orgId, list_id: tableId };
  if (rawRunId !== undefined && rawRunId !== null && rawRunId !== '') {
    payload.run_id = requireUuid(rawRunId, 'run_id');
  } else {
    const col = await requireColumn(supabase, orgId, tableId, rawColumnId);
    payload.column_id = col.id;
  }
  const result = await invokeInternalEdgeFn('table-column-run', payload);
  return { stopped: result.stopped ?? 0 };
}

function autoDetectPromoteMapping(columns: Array<{ key: string; name: string; type: string }>): Record<string, string> {
  const keys = new Set(columns.map((c) => c.key));
  const pick = (...candidates: string[]) => candidates.find((k) => keys.has(k));
  const mapping: Record<string, string> = {};
  const email = pick('primary_email', 'email', 'work_email', 'home_page_email') ??
    columns.find((c) => c.type === 'email' || (c.type === 'waterfall' && c.key.includes('email')))?.key;
  if (email) mapping.primary_email = email;
  const linkedin = pick('primary_linkedin_url', 'employee_linkedin', 'linkedin_url', 'linkedin');
  if (linkedin) mapping.primary_linkedin_url = linkedin;
  const fullName = pick('full_name', 'name');
  if (fullName) mapping.full_name = fullName;
  const firstName = pick('first_name');
  if (firstName) mapping.first_name = firstName;
  const lastName = pick('last_name');
  if (lastName) mapping.last_name = lastName;
  const title = pick('job_title', 'title');
  if (title) mapping.job_title = title;
  const company = pick('company', 'company_name');
  if (company) mapping.company = company;
  const website = pick('company_website', 'company_url', 'domain', 'website');
  if (website) mapping.company_website = website;
  const phone = pick('primary_phone', 'phone', 'company_phone');
  if (phone) mapping.primary_phone = phone;
  const city = pick('city');
  if (city) mapping.city = city;
  const country = pick('country', 'country_code');
  if (country) mapping.country = country;
  return mapping;
}

export async function promoteTableRows(
  supabase: SupabaseClient,
  orgId: string,
  rawTableId: unknown,
  input: unknown = {},
) {
  const tableId = await requireTable(supabase, orgId, rawTableId);
  const opts = isObject(input) ? input : {};
  let mapping: Record<string, string>;
  if (isObject(opts.mapping) && Object.keys(opts.mapping).length) {
    mapping = Object.fromEntries(Object.entries(opts.mapping).map(([k, v]) => [k, String(v)]));
  } else {
    const cols = await listTableColumns(supabase, orgId, tableId) as Array<{ key: string; name: string; type: string }>;
    mapping = autoDetectPromoteMapping(cols);
  }
  const selection = isObject(opts.selection)
    ? opts.selection
    : Array.isArray(opts.row_ids)
    ? { row_ids: opts.row_ids }
    : opts.row_limit
    ? { row_limit: opts.row_limit }
    : {};
  const action = opts.preview === true ? 'preview' : 'start';
  const payload: JsonObject = {
    action,
    organization_id: orgId,
    list_id: tableId,
    selection,
    mapping,
  };
  if (opts.target_list_id) payload.target_list_id = String(opts.target_list_id);
  if (opts.new_list_name) payload.new_list_name = String(opts.new_list_name);
  if (opts.sequence_id) payload.sequence_id = String(opts.sequence_id);
  if (opts.campaign_id) payload.campaign_id = String(opts.campaign_id);
  if (opts.require_email === true) payload.require_email = true;
  if (opts.only_unlinked === true) payload.only_unlinked = true;
  const result = await invokeInternalEdgeFn('table-promote', payload);
  return { ...result, mapping };
}
