import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { ApiError, decodeCursor, paginated, parseLimit, requireUuid } from './rest-api.ts';

export const TABLE_COLUMN_TYPES = [
  'text', 'number', 'url', 'email', 'phone', 'boolean',
  'enrichment', 'waterfall', 'ai', 'agent', 'signal', 'formula',
] as const;

const COLUMN_FIELDS = 'id,list_id,key,name,type,config,hidden,position,width,created_at,updated_at';
const EDITABLE_FIELDS = ['name', 'config', 'hidden', 'position', 'width'];
const COLUMN_PAGE_SIZE = 200;

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function workspace(orgId: string): string {
  if (!orgId) throw new ApiError('A workspace is required', 403);
  return orgId;
}

export async function listDataTables(
  supabase: SupabaseClient,
  orgId: string,
  options: { limit?: unknown; cursor?: unknown } = {},
) {
  workspace(orgId);
  const pagination = new URL('https://pagination.invalid');
  if (options.limit !== undefined) pagination.searchParams.set('limit', String(options.limit));
  if (options.cursor != null) pagination.searchParams.set('cursor', String(options.cursor));
  const limit = parseLimit(pagination);
  const cursor = decodeCursor(pagination);
  let query = supabase.from('lead_lists').select('id,name,description,status,lead_count,created_at,updated_at')
    .eq('organization_id', orgId).eq('source_type', 'table').order('id').limit(limit + 1);
  if (cursor) query = query.gt('id', cursor);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return paginated(data ?? [], limit, 'id');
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
