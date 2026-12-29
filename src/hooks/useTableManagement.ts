import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/contexts/AuthContext";
import { ROW_PAGE_SIZE, type ListColumn, type ListRow, type RowFilter, type Selection, useTableRows } from "@/hooks/useDataTables";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as unknown as SupabaseClient;
const VIEW_KEY = /^[a-z0-9_]{1,80}$/;
const FILTER_OPS: RowFilter["op"][] = ["contains", "not_contains", "equals", "not_equals", "lt", "lte", "gt", "gte", "empty", "not_empty", "boolean", "new"];
export const CSV_WRITABLE_TYPES: ListColumn["type"][] = ["text", "number", "url", "email", "phone", "boolean"];
const MAX_EXPORT_BYTES = 64_000_000;
const PAGE_SIZE = 200;

export type TableSort = { key: string; direction: "asc" | "desc" };
export type TableViewSettings = { search: string; filters: RowFilter[]; sorts: TableSort[]; visibleKeys: string[] | null };
export type SavedTableView = { id: string; name: string; settings: TableViewSettings };

function cleanView(value: unknown): TableViewSettings {
  if (!value || typeof value !== "object") return { search: "", filters: [], sorts: [], visibleKeys: null };
  const draft = value as Partial<TableViewSettings>;
  const filters = Array.isArray(draft.filters) ? draft.filters.filter((filter) => filter && typeof filter.key === "string" &&
    VIEW_KEY.test(filter.key) && FILTER_OPS.includes(filter.op)).slice(0, 100).map((filter) => ({
      key: filter.key, op: filter.op, ...(typeof filter.value === "string" && { value: filter.value.slice(0, 2000) }),
    })) : [];
  const sorts = Array.isArray(draft.sorts) ? draft.sorts.filter((sort) => sort && typeof sort.key === "string" &&
    VIEW_KEY.test(sort.key) && (sort.direction === "asc" || sort.direction === "desc")).slice(0, 5) : [];
  const visibleKeys = Array.isArray(draft.visibleKeys) ? draft.visibleKeys.filter((key) => typeof key === "string" && VIEW_KEY.test(key)) : null;
  return { search: typeof draft.search === "string" ? draft.search.slice(0, 2000) : "", filters, sorts, visibleKeys };
}

async function readViewRows(listId: string, search: string, filters: RowFilter[], sorts: TableSort[], after: number, offset: number, limit: number) {
  const { data, error } = await db.rpc("read_table_view_rows", {
    p_list_id: listId, p_search: search, p_filters: filters, p_sorts: sorts, p_after_id: after,
    p_offset: offset, p_limit: limit,
  });
  if (error) throw Error(error.message);
  return (data ?? []) as ListRow[];
}

export function useManagedTableRows(listId: string | undefined, search: string, filters: RowFilter[], sorts: TableSort[]) {
  const sorted = sorts.length > 0;
  const customView = sorted || !!search.trim() || filters.length > 0;
  const plain = useTableRows(customView ? undefined : listId);
  const view = useInfiniteQuery({
    queryKey: ["data-table-rows", listId, search, filters, sorts],
    initialPageParam: 0,
    enabled: !!listId && customView,
    queryFn: ({ pageParam }) => readViewRows(
      listId!, search, filters, sorts, sorted ? 0 : pageParam, sorted ? pageParam : 0, ROW_PAGE_SIZE,
    ),
    getNextPageParam: (last, pages) => {
      if (last.length < ROW_PAGE_SIZE) return undefined;
      return sorted ? pages.length * ROW_PAGE_SIZE : last[last.length - 1].id;
    },
  });
  return customView ? view : plain;
}

/** The unfiltered count comes from lead_lists.lead_count. */
export function useFilteredRowCount(listId: string | undefined, search: string, filters: RowFilter[]) {
  return useQuery({
    queryKey: ["data-table-count", listId, search, filters],
    enabled: !!listId && (!!search.trim() || filters.length > 0),
    queryFn: async (): Promise<number> => {
      const { data, error } = await db.rpc("count_table_view_rows", {
        p_list_id: listId, p_search: search, p_filters: filters,
      });
      if (error) throw Error(error.message);
      return data;
    },
  });
}

export async function readSortedTablePrefix(listId: string, search: string, filters: RowFilter[], sorts: TableSort[], limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000) throw Error("Select up to 10,000 rows from a sorted view at once.");
  const ids = new Set<number>();
  for (let offset = 0; offset < limit; offset += 500) {
    const size = Math.min(500, limit - offset);
    const rows = await readViewRows(listId, search, filters, sorts, 0, offset, size);
    rows.forEach((row) => ids.add(row.id));
    if (rows.length < size) break;
  }
  return ids;
}

export function useTableManagement(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const client = useQueryClient();
  const viewsKey = ["saved-table-views", organizationId, listId];
  const ruleKey = ["table-dedupe-rule", organizationId, listId];
  const views = useQuery({
    queryKey: viewsKey,
    enabled: !!organizationId && !!listId,
    queryFn: async (): Promise<SavedTableView[]> => {
      const { data, error } = await db.from("table_saved_views").select("id,name,settings")
        .eq("list_id", listId).eq("organization_id", organizationId).order("created_at");
      if (error) throw Error(error.message);
      return (data ?? []).map((view) => ({ id: view.id, name: view.name, settings: cleanView(view.settings) }));
    },
  });
  const saveView = useMutation({
    mutationFn: async ({ id, name, settings }: { id?: string; name: string; settings: TableViewSettings }): Promise<SavedTableView> => {
      const values = { name: name.trim(), settings: cleanView(settings), updated_at: new Date().toISOString() };
      const q = id ? db.from("table_saved_views").update(values).eq("id", id).eq("list_id", listId).eq("organization_id", organizationId)
        : db.from("table_saved_views").insert({ ...values, organization_id: organizationId, list_id: listId });
      const { data, error } = await q.select("id,name,settings").single();
      if (error) throw Error(error.code === "23505" ? "A view already uses that name." : error.message);
      return { id: data.id, name: data.name, settings: cleanView(data.settings) };
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: viewsKey }); },
  });
  const deleteView = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("table_saved_views").delete().eq("id", id).eq("list_id", listId).eq("organization_id", organizationId);
      if (error) throw Error(error.message);
    },
    onSuccess: () => { void client.invalidateQueries({ queryKey: viewsKey }); },
  });
  const dedupeRule = useQuery({
    queryKey: ruleKey,
    enabled: !!organizationId && !!listId,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await db.from("table_dedupe_rules").select("column_id")
        .eq("list_id", listId).eq("organization_id", organizationId).maybeSingle();
      if (error) throw Error(error.message);
      return data?.column_id ?? null;
    },
  });
  const saveDedupeRule = useMutation({
    mutationFn: async (columnId: string | null) => {
      const { error } = columnId
        ? await db.from("table_dedupe_rules").upsert({ list_id: listId, organization_id: organizationId, column_id: columnId }, { onConflict: "list_id" })
        : await db.from("table_dedupe_rules").delete().eq("list_id", listId).eq("organization_id", organizationId);
      if (error) throw Error(error.message);
    },
    onSuccess: (_, columnId) => {
      client.setQueryData(ruleKey, columnId);
      void client.invalidateQueries({ queryKey: ruleKey });
    },
  });
  const cleanupDedupe = useMutation({
    mutationFn: async ({ columnId, expectedCount }: { columnId: string; expectedCount?: number }) => {
      const { data, error } = await db.rpc("clean_table_duplicate_rows", {
        p_list_id: listId, p_column_id: columnId, p_expected_count: expectedCount ?? null,
      });
      if (error) throw Error(error.message);
      return Number(data);
    },
    onSuccess: (_, { expectedCount }) => {
      if (expectedCount === undefined) return;
      void client.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      void client.invalidateQueries({ queryKey: ["data-table-count", listId] });
      void client.invalidateQueries({ queryKey: ["data-table-col-stats", listId] });
      void client.invalidateQueries({ queryKey: ["data-table"] });
      void client.invalidateQueries({ queryKey: ["data-tables"] });
    },
  });
  const importCsv = useMutation({
    mutationFn: async ({ importId, rows, onProgress, resume }: {
      importId: string; rows: Record<string, unknown>[]; onProgress: (done: number, inserted: number) => void;
      resume: { done: number; inserted: number };
    }) => {
      let inserted = resume.inserted;
      let start = resume.done;
      const byteSize = new TextEncoder();
      while (start < rows.length) {
        const batch: Record<string, unknown>[] = [];
        let size = 2;
        for (let i = start; i < rows.length && batch.length < 200; i++) {
          const bytes = byteSize.encode(JSON.stringify(rows[i])).length + 1;
          if (bytes > 1_800_000) throw Error("A CSV row exceeds the import size limit.");
          if (size + bytes > 1_800_000) break;
          batch.push(rows[i]);
          size += bytes;
        }
        const { data, error } = await db.rpc("append_table_csv_rows", {
          p_list_id: listId, p_import_id: importId, p_offset: start, p_rows: batch,
        });
        if (error) throw Error(error.message);
        inserted += Number(data);
        start += batch.length;
        onProgress(start, inserted);
      }
      return { inserted, skipped: rows.length - inserted };
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      void client.invalidateQueries({ queryKey: ["data-table-count", listId] });
      void client.invalidateQueries({ queryKey: ["data-table"] });
      void client.invalidateQueries({ queryKey: ["data-tables"] });
    },
  });
  return { views, saveView, deleteView, dedupeRule, saveDedupeRule, cleanupDedupe, importCsv };
}

export function encodeTableCsvValue(value: unknown): string {
  let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  // CSV opens as executable spreadsheet cells in many apps. Leave numeric
  // values numeric and escape formula-like text, including fullwidth operators.
  if (typeof value === "string" && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export async function exportTableViewCsv(
  listId: string,
  name: string,
  columns: ListColumn[],
  settings: TableViewSettings,
  selection?: Selection,
) {
  const visible = columns.filter((column) => !column.hidden);
  if (!visible.length) throw Error("Show at least one column before exporting.");
  const parts: BlobPart[] = ["\uFEFF", visible.map((column) => encodeTableCsvValue(column.name)).join(",") + "\r\n"];
  let bytes = 0;
  const encoder = new TextEncoder();
  const appendRows = (rows: Pick<ListRow, "data">[]) => {
    if (!rows.length) return;
    const chunk = encoder.encode(rows.map((row) => visible.map((column) => encodeTableCsvValue(row.data[column.key])).join(",")).join("\r\n") + "\r\n");
    bytes += chunk.length;
    if (bytes > MAX_EXPORT_BYTES) throw Error("The export exceeds 64 MB. Narrow your filters or selection before exporting.");
    parts.push(chunk as Uint8Array<ArrayBuffer>);
  };

  if (selection?.mode === "ids") {
    if (!selection.ids.size) throw Error("Select at least one row before exporting.");
    const orderedIds = Array.from(selection.ids);
    if (!settings.sorts.length) orderedIds.sort((a, b) => a - b);
    for (let i = 0; i < orderedIds.length; i += PAGE_SIZE) {
      const chunkIds = orderedIds.slice(i, i + PAGE_SIZE);
      const { data, error } = await db
        .from("list_rows")
        .select("id, data")
        .eq("list_id", listId)
        .in("id", chunkIds);
      if (error) throw Error(error.message);
      const byId = new Map(((data ?? []) as Pick<ListRow, "id" | "data">[]).map((row) => [row.id, row]));
      const rows = chunkIds.map((rowId) => byId.get(rowId)).filter((row): row is Pick<ListRow, "id" | "data"> => !!row);
      appendRows(rows);
    }
  } else {
    let after = 0;
    let offset = 0;
    let seen = 0;
    while (true) {
      const rows = await readViewRows(listId, settings.search, settings.filters, settings.sorts, after, offset, PAGE_SIZE);
      if (!rows.length) break;
      let pageRows = rows;
      if (selection?.mode === "all" && selection.limit != null) {
        const remaining = selection.limit - seen;
        if (remaining <= 0) break;
        if (pageRows.length > remaining) pageRows = pageRows.slice(0, remaining);
        seen += pageRows.length;
      }
      const filtered = selection?.mode === "all" && selection.except.size
        ? pageRows.filter((row) => !selection.except.has(row.id))
        : pageRows;
      appendRows(filtered);
      if (settings.sorts.length) offset += rows.length;
      else after = rows[rows.length - 1].id;
      if (rows.length < PAGE_SIZE) break;
      if (selection?.mode === "all" && selection.limit != null && seen >= selection.limit) break;
    }
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(parts, { type: "text/csv;charset=utf-8" }));
  const fileName = Array.from(name.replace(/[\\/:*?"<>|]/g, "-")).filter((character) => character.charCodeAt(0) >= 32).join("").trim();
  link.download = `${fileName || "table"}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
