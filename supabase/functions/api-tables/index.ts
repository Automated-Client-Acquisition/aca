import { ApiError, createResource, json } from '../_shared/rest-api.ts';
import { createTableColumn, listDataTables, listTableColumns, listTableRows, updateTableColumn } from '../_shared/table-column-api.ts';

Deno.serve(createResource({
  GET: async ({ url, caller, supabase }) => {
    if (url.searchParams.get('resource') === 'rows') {
      return json({ success: true, data: await listTableRows(supabase, caller.organization_id, url) });
    }
    const tableId = url.searchParams.get('table_id');
    const columnId = url.searchParams.get('column_id') ?? undefined;
    if (!tableId && columnId) throw new ApiError('table_id is required when fetching a column');
    const data = tableId
      ? await listTableColumns(supabase, caller.organization_id, tableId, columnId)
      : await listDataTables(supabase, caller.organization_id, {
        limit: url.searchParams.get('limit') ?? undefined,
        cursor: url.searchParams.get('cursor'),
      });
    return json({ success: true, data });
  },
  POST: async ({ url, caller, supabase, body }) => {
    if (url.searchParams.get('resource') === 'rows') throw new ApiError('Row queries are read-only', 405);
    if (url.searchParams.has('column_id')) throw new ApiError('Use PATCH to edit a column', 405);
    const data = await createTableColumn(supabase, caller.organization_id, url.searchParams.get('table_id'), body);
    return json({ success: true, data }, 201);
  },
  PATCH: async ({ url, caller, supabase, body }) => {
    if (url.searchParams.get('resource') === 'rows') throw new ApiError('Row queries are read-only', 405);
    const data = await updateTableColumn(supabase, caller.organization_id, url.searchParams.get('table_id'), url.searchParams.get('column_id'), body);
    return json({ success: true, data });
  },
}, { scope: 'cli' }));
