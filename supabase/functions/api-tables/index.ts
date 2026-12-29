import { ApiError, createResource, json } from '../_shared/rest-api.ts';
import {
  addTableRows,
  createDataTable,
  createTableColumn,
  deleteDataTable,
  deleteTableColumn,
  deleteTableRows,
  getDataTable,
  listDataTables,
  listTableColumnRuns,
  listTableColumns,
  listTableRows,
  promoteTableRows,
  startTableColumnRun,
  stopTableColumnRun,
  updateDataTable,
  updateTableColumn,
  updateTableRow,
} from '../_shared/table-column-api.ts';

Deno.serve(createResource({
  GET: async ({ url, caller, supabase }) => {
    const resource = url.searchParams.get('resource');
    const tableId = url.searchParams.get('table_id');
    const columnId = url.searchParams.get('column_id') ?? undefined;
    if (resource === 'rows') {
      return json({ success: true, data: await listTableRows(supabase, caller.organization_id, url) });
    }
    if (resource === 'runs') {
      return json({ success: true, data: await listTableColumnRuns(supabase, caller.organization_id, tableId, columnId) });
    }
    if (resource === 'table') {
      return json({ success: true, data: await getDataTable(supabase, caller.organization_id, tableId) });
    }
    if (!tableId && columnId) throw new ApiError('table_id is required when fetching a column');
    const data = tableId
      ? await listTableColumns(supabase, caller.organization_id, tableId, columnId)
      : await listDataTables(supabase, caller.organization_id, {
        limit: url.searchParams.get('limit') ?? undefined,
        cursor: url.searchParams.get('cursor'),
        include_archived: url.searchParams.get('include_archived') === 'true',
      });
    return json({ success: true, data });
  },
  POST: async ({ url, caller, supabase, body }) => {
    const resource = url.searchParams.get('resource');
    const tableId = url.searchParams.get('table_id');
    const columnId = url.searchParams.get('column_id');
    if (resource === 'rows') {
      const data = await addTableRows(supabase, caller.organization_id, tableId, body);
      return json({ success: true, data }, 201);
    }
    if (resource === 'run') {
      const data = await startTableColumnRun(supabase, caller.organization_id, tableId, columnId, body);
      return json({ success: true, data }, 202);
    }
    if (resource === 'promote') {
      const data = await promoteTableRows(supabase, caller.organization_id, tableId, body);
      const isPreview = body && typeof body === 'object' && (body as Record<string, unknown>).preview === true;
      return json({ success: true, data }, isPreview ? 200 : 202);
    }
    if (url.searchParams.has('column_id')) throw new ApiError('Use PATCH to edit a column', 405);
    if (!tableId) {
      const data = await createDataTable(supabase, caller.organization_id, body, caller.user_id);
      return json({ success: true, data }, 201);
    }
    const data = await createTableColumn(supabase, caller.organization_id, tableId, body);
    return json({ success: true, data }, 201);
  },
  PATCH: async ({ url, caller, supabase, body }) => {
    const resource = url.searchParams.get('resource');
    const tableId = url.searchParams.get('table_id');
    const columnId = url.searchParams.get('column_id');
    if (resource === 'rows') {
      const data = await updateTableRow(supabase, caller.organization_id, tableId, url.searchParams.get('row_id'), body);
      return json({ success: true, data });
    }
    if (!columnId) {
      const data = await updateDataTable(supabase, caller.organization_id, tableId, body);
      return json({ success: true, data });
    }
    const data = await updateTableColumn(supabase, caller.organization_id, tableId, columnId, body);
    return json({ success: true, data });
  },
  DELETE: async ({ req, url, caller, supabase }) => {
    const resource = url.searchParams.get('resource');
    const tableId = url.searchParams.get('table_id');
    const columnId = url.searchParams.get('column_id');
    if (resource === 'rows') {
      const rawIds = url.searchParams.get('row_ids');
      const input = rawIds
        ? { row_ids: rawIds.split(',').filter(Boolean) }
        : await req.json().catch(() => ({}));
      const data = await deleteTableRows(supabase, caller.organization_id, tableId, input);
      return json({ success: true, data });
    }
    if (resource === 'run') {
      const data = await stopTableColumnRun(supabase, caller.organization_id, tableId, columnId, url.searchParams.get('run_id'));
      return json({ success: true, data });
    }
    if (columnId) {
      const data = await deleteTableColumn(supabase, caller.organization_id, tableId, columnId);
      return json({ success: true, data });
    }
    const data = await deleteDataTable(supabase, caller.organization_id, tableId);
    return json({ success: true, data });
  },
}, { scope: 'cli' }));
