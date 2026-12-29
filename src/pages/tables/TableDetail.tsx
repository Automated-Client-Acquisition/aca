import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isOnline, useAgentEngine } from "@/hooks/useAgentEngine";
import { AgentMark, ConnectAgent } from "@/components/agents/YourAgent";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Archive, ArrowDown, ArrowUp, Check, ChevronDown, Download, FileUp, Fingerprint, Linkedin, RotateCw, SkipForward, Sparkles, Columns3, Eye, EyeOff, Filter, Globe, Loader2, Mail, Pencil, Play, Plus, Search, Send, Square, Trash2, Webhook, X, Zap } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RowDetails } from "@/components/data-table/RowDetails";
import { ContactSignalsTable } from "@/components/data-table/ContactSignalsTable";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DataGrid, RUNNABLE, type AddColumnKind, type ColumnAction, type RunChoice } from "@/components/data-table/DataGrid";
import { isHttpWriteColumn } from "@/hooks/useTableHttpRequests";
import { TableOutreachRouting, outreachRouteOf } from "@/components/data-table/TableOutreachRouting";
import { SendToPeopleDialog, type SendMode } from "@/components/data-table/SendToPeopleDialog";
import { EnrichmentPanel, type PanelStart, type SavedColumnRequest } from "@/components/data-table/EnrichmentPanel";
import { OnboardingTableBanner } from "@/components/data-table/OnboardingTableBanner";
import { SignalTableBanner } from "@/components/data-table/SignalTableBanner";
import { signalSchedule } from "@/lib/signal-tables";
import { LibrarySignalBanner } from "@/components/data-table/LibrarySignalBanner";
import { SignalAgentBanner } from "@/components/data-table/SignalAgentBanner";
import { TableWebhookSheet } from "@/components/data-table/TableWebhookSheet";
import { TableRefreshDialog } from "@/components/data-table/TableRefreshDialog";
import { TableManagementDialogs, TableSortPopover, TableViewMenu } from "@/components/data-table/TableManagementControls";
import { applyColumnSort, sortDirectionLabels } from "@/components/data-table/tableSortUtils";
import { TableWorkflowDialog, type TableWorkflowMode } from "@/components/data-table/TableWorkflowDialog";
import { isNativeTableWriteColumn } from "@/components/data-table/NativeTableIntegrationEditor";
import { useTableWebhook } from "@/hooks/useTableWebhook";
import { exportTableViewCsv, readSortedTablePrefix, useFilteredRowCount, useManagedTableRows, useTableManagement, type SavedTableView, type TableSort, type TableViewSettings } from "@/hooks/useTableManagement";
import {
  useCancelColumnRun, useCancelImport, useSetCell, useBulkSetCell, usePromoteJob, useCancelPromote, promoteSelection, useColumnRuns, useDataTable, useDataTables, useDeleteTable, useDeleteColumn, useNewSignalCount, useNeedsReviewCount, useDecideSignalRows, NEEDS_REVIEW, useRenameTable,
  useSaveColumn, useStartColumnRun, useTableImportJob, useColumnStats, useDeleteRows, cleanSearch, selectionCount, EMPTY_SELECTION, type Selection, useUpdateColumn, useReorderColumns, type ListColumn, type ListRow, type RowFilter,
} from "@/hooks/useDataTables";
import { useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/EmptyState";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { BuildingGlyph, GridGlyph } from "@/components/glyphs/glyphs";
import { CONCEPTS } from "@/components/glyphs/concepts";

const nf = new Intl.NumberFormat();

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function checkboxFilterValue(value: string | undefined) {
  switch (value?.trim().toLowerCase()) {
    case "yes":
    case "true":
    case "1":
      return "true";
    case "no":
    case "false":
    case "0":
      return "false";
    default:
      return undefined;
  }
}

const SIGNAL_STATUS_VALUES = ["ICP fit", "Needs review", "Below ICP fit", "Skipped"] as const;

function FilterPopover({ columns, filters, onChange, open, onOpenChange, presetKey }: {
  columns: ListColumn[]; filters: RowFilter[]; onChange: (f: RowFilter[]) => void; open: boolean; onOpenChange: (o: boolean) => void; presetKey?: string | null;
}) {
  const [draft, setDraft] = useState<RowFilter>({ key: "", op: "contains", value: "" });
  const nameOf = (k: string) => columns.find((c) => c.key === k)?.name ?? k;
  const opLabel: Record<RowFilter["op"], string> = {
    contains: "contains",
    not_contains: "does not contain",
    equals: "is",
    not_equals: "is not",
    lt: "is less than (<)",
    lte: "is at most (≤)",
    gt: "is greater than (>)",
    gte: "is at least (≥)",
    boolean: "is",
    empty: "is empty",
    not_empty: "is not empty",
    new: "has a new signal",
  };
  const draftCol = columns.find((c) => c.key === draft.key) ?? columns[0];
  const isCheckbox = draftCol?.type === "boolean";
  const isNumber = draftCol?.type === "number";
  const isStatus = draftCol?.key === "signal_status";
  const isSignal = draftCol?.type === "signal" || (draftCol?.type === "ai" && !!signalSchedule(draftCol.config));
  const selectColumn = (key: string) => setDraft((current) => ({ ...current, key, value: "" }));
  useEffect(() => {
    if (open && presetKey) setDraft((current) => ({ ...current, key: presetKey, value: "" }));
  }, [open, presetKey]);

  const allowedOps: RowFilter["op"][] = isCheckbox
    ? ["boolean", "empty", "not_empty"]
    : isNumber
      ? ["lt", "lte", "gt", "gte", "equals", "not_equals", "empty", "not_empty"]
      : isStatus
        ? ["equals", "not_equals", "empty", "not_empty"]
        : ["contains", "not_contains", "equals", "not_equals", "empty", "not_empty", ...(isSignal ? (["new"] as const) : [])];
  const ops = allowedOps.map((k) => [k, opLabel[k]] as const);
  const op: RowFilter["op"] = allowedOps.includes(draft.op) ? draft.op : allowedOps[0];
  const needsValue = op !== "empty" && op !== "not_empty" && op !== "new";
  const value = op === "boolean" ? checkboxFilterValue(draft.value) ?? "" : draft.value?.trim() ?? "";
  const validNumber = !isNumber || !needsValue || /^-?[0-9]+(\.[0-9]+)?$/.test(value);
  const canAdd = !!draftCol && (!needsValue || (!!value && validNumber)) && filters.length < 100;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className={`h-8 shrink-0 px-2 ${filters.length ? "text-primary" : "text-muted-foreground"}`} aria-label="Filter rows" title="Filter">
          <Filter className="h-4 w-4" />{filters.length ? <span className="tabular-nums">{filters.length}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[420px] max-w-[calc(100vw-1rem)] space-y-3">
        {filters.map((f, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <div className="min-w-0 flex-1 break-words">
              <span className="font-medium">{nameOf(f.key)}</span> <span className="text-muted-foreground">{opLabel[f.op]}</span> {f.value && <span>{f.op === "boolean" ? (f.value === "true" ? "Yes" : "No") : ["lt", "lte", "gt", "gte"].includes(f.op) ? f.value : <>“{f.value}”</>}</span>}
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Remove filter" onClick={() => onChange(filters.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          if (!canAdd || !draftCol) return;
          onChange([...filters, { key: draftCol.key, op, ...(needsValue && { value }) }]);
          setDraft({ key: draftCol.key, op, value: "" });
        }}>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Select value={draftCol?.key ?? ""} onValueChange={selectColumn}>
              <SelectTrigger className="h-9" aria-label="Column"><SelectValue placeholder="Column" /></SelectTrigger>
              <SelectContent>{columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={op} onValueChange={(nextOp) => setDraft({ ...draft, op: nextOp as RowFilter["op"], value: "" })}>
              <SelectTrigger className="h-9 w-40" aria-label="Condition"><SelectValue /></SelectTrigger>
              <SelectContent>{ops.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
            {op === "boolean" && (
              <Select value={value} onValueChange={(v) => setDraft({ ...draft, value: v })}>
                <SelectTrigger className="col-span-2 h-9" aria-label="Value"><SelectValue placeholder="Choose Yes or No" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Yes</SelectItem>
                  <SelectItem value="false">No</SelectItem>
                </SelectContent>
              </Select>
            )}
            {needsValue && isStatus && (
              <Select value={value} onValueChange={(v) => setDraft({ ...draft, value: v })}>
                <SelectTrigger className="col-span-2 h-9" aria-label="Status value"><SelectValue placeholder="Choose status" /></SelectTrigger>
                <SelectContent>
                  {SIGNAL_STATUS_VALUES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {needsValue && !isCheckbox && !isStatus && (
              <Input
                className="col-span-2 h-9"
                type={isNumber ? "number" : "text"}
                placeholder={isNumber ? "e.g. 60" : "Value"}
                value={draft.value ?? ""}
                onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                aria-label="Value"
              />
            )}
          </div>
          <Button type="submit" size="sm" variant="cta" disabled={!canAdd}><Plus className="h-4 w-4" /> Add filter</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function ColumnsPopover({ columns, onToggle }: { columns: ListColumn[]; onToggle: (c: ListColumn) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 font-normal text-muted-foreground tabular-nums">
          <Columns3 className="h-4 w-4" /> {columns.filter((c) => !c.hidden).length}/{columns.length} columns
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[60vh] w-72 overflow-auto p-1">
        {columns.map((c) => (
          <button key={c.id} type="button" onClick={() => onToggle(c)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted">
            {c.hidden ? <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> : <Eye className="h-3.5 w-3.5" />}
            <span className={c.hidden ? "text-muted-foreground" : ""}>{c.name}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export default function TableDetail() {
  const [refreshOpen, setRefreshOpen] = useState(false);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useDataTable(id);
  const { data: allTables } = useDataTables();
  const archiveTable = useDeleteTable();
  const { data: job } = useTableImportJob(id);
  const cancel = useCancelImport(id);
  const rename = useRenameTable(id);
  const updateCol = useUpdateColumn(id);
  const reorderCols = useReorderColumns(id);
  const [searchText, setSearchText] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const search = useDebounced(searchText);
  // ?company_row=<id>: the people found at one company row (from a Find people cell on the company table).
  const [searchParams, setSearchParams] = useSearchParams();
  const companyRow = searchParams.get("company_row");
  const webhookOpen = searchParams.get("webhook") === "setup";
  const webhook = useTableWebhook(data?.list?.id);
  const openWebhook = (open: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (open) next.set("webhook", "setup");
    else next.delete("webhook");
    setSearchParams(next, { replace: true });
  };
  const [filters, setFilters] = useState<RowFilter[]>(() => (companyRow ? [{ key: "company_row_id", op: "equals", value: companyRow }] : []));
  const [sorts, setSorts] = useState<TableSort[]>([]);
  const [showRanks, setShowRanks] = useState(true);
  const [activeView, setActiveView] = useState<SavedTableView | null>(null);
  const [visibleKeys, setVisibleKeys] = useState<string[] | null>(null);
  const [managementMode, setManagementMode] = useState<"view" | "rename_view" | "delete_view" | "csv" | "dedupe" | null>(null);
  const [workflowMode, setWorkflowMode] = useState<TableWorkflowMode | null>(null);
  const [exporting, setExporting] = useState(false);
  const management = useTableManagement(id);
  useEffect(() => {
    setActiveView(null);
    setVisibleKeys(null);
    setSorts([]);
    setSearchText("");
    setFilters(companyRow ? [{ key: "company_row_id", op: "equals", value: companyRow }] : []);
    setManagementMode(null);
    setWorkflowMode(null);
  }, [id, companyRow]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterKey, setFilterKey] = useState<string | null>(null);
  const rowsQ = useManagedTableRows(id, search, filters, sorts);
  const count = useFilteredRowCount(id, search, filters);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const selectionVersion = useRef(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<ListColumn | null>(null);
  const deleteRows = useDeleteRows(id);
  const [activeCell, setActiveCell] = useState<{ rowId: number; key: string } | null>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ editing: ListColumn | null; start?: PanelStart } | null>(null);
  const [autoRenameId, setAutoRenameId] = useState<string | null>(null);
  const setCell = useSetCell(id);
  const bulkSetCell = useBulkSetCell(id);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkColKey, setBulkColKey] = useState("");
  const [bulkValue, setBulkValue] = useState("");
  const [workflowShortcut, setWorkflowShortcut] = useState<string>();
  const [routing, setRouting] = useState<{ routeId?: string } | null>(null);
  const [sendMode, setSendMode] = useState<SendMode | null>(null);
  const { data: promoteJob } = usePromoteJob(id);
  const cancelPromote = useCancelPromote(id);
  const { data: runs } = useColumnRuns(id);
  const startRun = useStartColumnRun(id);
  const cancelRun = useCancelColumnRun(id);
  const saveColumn = useSaveColumn(id);
  const deleteColumn = useDeleteColumn(id);

  const rows = useMemo(() => rowsQ.data?.pages.flat() ?? [], [rowsQ.data]);
  const columns = useMemo(() => data?.columns ?? [], [data?.columns]);
  const viewColumns = useMemo(() => visibleKeys ? columns.map((column) => ({ ...column, hidden: !visibleKeys.includes(column.key) })) : columns, [columns, visibleKeys]);
  const viewSnapshot: TableViewSettings = { search: searchText, filters, sorts, visibleKeys: viewColumns.filter((column) => !column.hidden).map((column) => column.key) };
  const applyView = (view: SavedTableView | null) => {
    setActiveView(view);
    setSearchText(view?.settings.search ?? "");
    setFilters((view?.settings.filters ?? []).map((filter) => {
      if (filter.op !== "equals" && filter.op !== "contains") return filter;
      if (!columns.some((column) => column.key === filter.key && column.type === "boolean")) return filter;
      const value = checkboxFilterValue(filter.value);
      return value ? { key: filter.key, op: "boolean", value } : filter;
    }));
    setSorts(view?.settings.sorts ?? []);
    setVisibleKeys(view?.settings.visibleKeys ?? null);
    setActiveCell(null);
  };
  const showManagement = (mode: typeof managementMode) => {
    management.saveView.reset();
    management.deleteView.reset();
    management.saveDedupeRule.reset();
    management.cleanupDedupe.reset();
    management.importCsv.reset();
    setManagementMode(mode);
  };
  const toggleColumn = (column: ListColumn) => {
    if (!activeView) {
      updateCol.mutate({ id: column.id, patch: { hidden: !column.hidden } });
      return;
    }
    const keys = viewSnapshot.visibleKeys ?? [];
    setVisibleKeys(column.hidden ? [...keys, column.key] : keys.filter((key) => key !== column.key));
  };
  const downloadCsv = async (targetSelection?: Selection) => {
    if (!id || exporting) return;
    setExporting(true);
    const notice = toast.loading("Preparing CSV…");
    try {
      await exportTableViewCsv(id, `${data?.list?.name ?? "Table"}${activeView ? ` - ${activeView.name}` : ""}`, viewColumns, viewSnapshot, targetSelection);
      toast.success("CSV exported", { id: notice });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export this view.", { id: notice });
    } finally { setExporting(false); }
  };
  // The first signal column (or scheduled AI column) drives the "new signals" chip in the toolbar.
  const signalCol = columns.find((c) => c.type === "signal") ?? columns.find((c) => c.type === "ai" && !!signalSchedule(c.config));
  const signalRun = signalCol ? runs?.[signalCol.id] : undefined;
  const { data: newSignals } = useNewSignalCount(id, signalCol?.key, signalRun ? `${signalRun.id}:${signalRun.status}` : undefined);
  const showingNew = !!signalCol && filters.some((f) => f.key === signalCol.key && f.op === "new");
  const runsKey = Object.values(runs ?? {}).map((r) => `${r.id}:${r.status}`).join("|");
  const { data: colStats } = useColumnStats(id, columns, runsKey);
  const running = job?.status === "queued" || job?.status === "running";
  const isHttpImport = job?.source === "http_api";

  // While importing, refresh the first pages and the table header as rows arrive.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      qc.invalidateQueries({ queryKey: ["data-table"] });
      if (rows.length < 400) qc.invalidateQueries({ queryKey: ["data-table-rows", id] });
    }, 4000);
    return () => clearInterval(t);
  }, [running, rows.length, id, qc]);
  // Keep the last committed HTTP page visible even if a later page failed or was stopped.
  useEffect(() => {
    if (job?.status === "done" || (isHttpImport && (job?.status === "cancelled" || job?.status === "failed"))) {
      qc.invalidateQueries({ queryKey: ["data-table-rows", id] });
      qc.invalidateQueries({ queryKey: ["data-table-count", id] });
      qc.invalidateQueries({ queryKey: ["data-table"] });
    }
  }, [job?.status, isHttpImport, id, qc]);

  // While a column runs, refresh the loaded rows so cells fill in as results land.
  const runActive = Object.values(runs ?? {}).some((r) => r.status === "queued" || r.status === "running");
  const pagesLoaded = rowsQ.data?.pages.length ?? 0;
  useEffect(() => {
    if (!runActive) return;
    const t = setInterval(() => qc.invalidateQueries({ queryKey: ["data-table-rows", id] }), pagesLoaded <= 3 ? 2500 : 8000);
    return () => clearInterval(t);
  }, [runActive, pagesLoaded, id, qc]);
  useEffect(() => {
    if (runActive) return;
    void qc.invalidateQueries({ queryKey: ["data-table-rows", id] });
    void qc.invalidateQueries({ queryKey: ["data-table-count", id] });
  }, [runActive, id, qc]);

  const loadMore = useCallback(() => { if (rowsQ.hasNextPage && !rowsQ.isFetchingNextPage) rowsQ.fetchNextPage(); }, [rowsQ]);
  const activeRow = activeCell ? rows.find((r) => r.id === activeCell.rowId) : null;
  const total = data?.list?.lead_count ?? 0;
  const filtering = !!search.trim() || filters.length > 0;
  const matching = filtering ? (count.data ?? null) : total;
  const selectedCount = selectionCount(selection, matching);
  const filterSpec = useMemo(() => ({ search: cleanSearch(search), filters }), [search, filters]);
  // Signal tables: rows with a borderline ICP fit wait for Approve or Skip (the old review queue).
  const isSignalTable = data?.list?.source_config?.kind === "signal";
  const { data: needsReview } = useNeedsReviewCount(id, isSignalTable);
  const reviewFilter = (f: RowFilter) => f.key === "signal_status" && f.op === "equals" && f.value === NEEDS_REVIEW;
  const showingReview = filters.some(reviewFilter);
  const decide = useDecideSignalRows(id);
  const editableColumns = useMemo(
    () => columns.filter((c) => ["text", "number", "url", "email", "phone", "boolean"].includes(c.type)),
    [columns],
  );
  const activeBulkCol = useMemo(
    () => editableColumns.find((c) => c.key === bulkColKey)
      ?? editableColumns.find((c) => c.key === "signal_status")
      ?? editableColumns[0]
      ?? null,
    [editableColumns, bulkColKey],
  );
  const applyBulkEdit = (overrideValue?: string | number | boolean | null) => {
    if (!activeBulkCol) return;
    const rowIds =
      selection.mode === "ids"
        ? [...selection.ids]
        : rows
            .filter((r) => !selection.except.has(r.id))
            .slice(0, selection.limit ?? undefined)
            .map((r) => r.id);
    if (rowIds.length === 0) return;

    let finalVal: string | number | boolean | null;
    if (overrideValue !== undefined) {
      finalVal = overrideValue;
    } else if (activeBulkCol.type === "number") {
      const n = Number(bulkValue);
      finalVal = bulkValue.trim() === "" || Number.isNaN(n) ? null : n;
    } else if (activeBulkCol.type === "boolean") {
      finalVal = bulkValue === "true" ? true : bulkValue === "false" ? false : null;
    } else {
      finalVal = bulkValue.trim() === "" ? null : bulkValue.trim();
    }

    bulkSetCell.mutate(
      { rowIds, key: activeBulkCol.key, value: finalVal },
      {
        onSuccess: () => {
          setBulkEditOpen(false);
          setBulkValue("");
          setSelection(EMPTY_SELECTION);
        },
      },
    );
  };

  const canDecide = isSignalTable && selectedCount > 0;
  const decideSelection = (decision: "approve" | "skip") => {
    if (selection.mode === "ids") {
      decide.mutate({ rowIds: [...selection.ids], decision }, { onSuccess: () => setSelection(EMPTY_SELECTION) });
      return;
    }
    const wholeReviewQueue =
      selection.limit == null &&
      !search.trim() &&
      (filters.length === 0 || (showingReview && filters.length === 1));
    if (wholeReviewQueue) {
      decide.mutate({ rowIds: null, except: [...selection.except], decision }, { onSuccess: () => setSelection(EMPTY_SELECTION) });
      return;
    }
    const matchingLoadedIds = rows
      .filter((r) => !selection.except.has(r.id) && r.data?.signal_status === NEEDS_REVIEW)
      .slice(0, selection.limit ?? undefined)
      .map((r) => r.id);
    if (matchingLoadedIds.length === 0) {
      toast.info("No 'Needs review' rows in the current selection.");
      return;
    }
    decide.mutate({ rowIds: matchingLoadedIds, decision }, { onSuccess: () => setSelection(EMPTY_SELECTION) });
  };
  // A new search or filter changes what "all rows" means, so start the selection over.
  useEffect(() => {
    selectionVersion.current++;
    setSelection(EMPTY_SELECTION);
  }, [id, search, filters, sorts]);
  const selectRows = async (choice: Selection) => {
    const version = ++selectionVersion.current;
    if (!id || !sorts.length || choice.mode !== "all" || choice.limit == null) {
      setSelection(choice);
      return;
    }
    // Sorted prefixes must become explicit IDs, otherwise the shared bulk
    // operations interpret "first N" in row-id order.
    setSelection(EMPTY_SELECTION);
    try {
      const ids = await readSortedTablePrefix(id, search, filters, sorts, choice.limit);
      if (selectionVersion.current === version) setSelection({ mode: "ids", ids });
    } catch (error) {
      if (selectionVersion.current === version) toast.error(error instanceof Error ? error.message : "Could not select the sorted rows.");
    }
  };
  const handleSortColumn = useCallback((col: ListColumn, direction?: TableSort["direction"], append?: boolean) => {
    setSorts((prev) => applyColumnSort(prev, col, { direction, append }));
  }, []);
  const handleClearSortColumn = useCallback((col: ListColumn) => {
    setSorts((prev) => prev.filter((s) => s.key !== col.key));
  }, []);
  const handleSelectTopN = (n: number) => {
    const capped = matching != null ? Math.min(n, matching) : n;
    if (capped <= 0) return;
    void selectRows({ mode: "all", limit: capped, except: new Set() });
    toast.success(`Selecting top ${nf.format(capped)} ranked ${capped === 1 ? "row" : "rows"}`);
  };
  const runnableCols = columns.filter((c) => RUNNABLE.includes(c.type) && !outreachRouteOf(c));
  const bulkRunnableCols = runnableCols.filter((column) => !isHttpWriteColumn(column) && !isNativeTableWriteColumn(column) && column.config.kind !== "table_route");
  // Footer progress. Cells skipped by "Only run if" rules aren't recorded, so they count as not run yet.
  const statCols = Object.keys(colStats ?? {});
  const cellsDone = statCols.reduce((n, k) => n + Math.min(colStats?.[k]?.run ?? 0, total), 0);
  const pctDone = statCols.length && total ? Math.min(100, Math.round((cellsDone / (statCols.length * total)) * 100)) : 0;
  const activeRuns = Object.values(runs ?? {}).filter((r) => r.status === "queued" || r.status === "running");
  const cellsRunning = activeRuns.reduce((n, r) => n + Math.max(0, (r.total_estimate ?? r.row_ids?.length ?? 0) - (r.processed ?? 0)), 0);
  // "· x% of table completed · n cells running", appended to the status bar.
  const progressNote = statCols.length && total ? ` · ${pctDone}% of table completed · ${nf.format(cellsRunning)} ${cellsRunning === 1 ? "cell" : "cells"} running` : "";
  // Send acts on the selection, or on every row matching the current search and filters.
  const sendSelection = useMemo(
    () => promoteSelection(selectedCount > 0 ? selection : { mode: "all", limit: null, except: new Set() }, filterSpec),
    [selectedCount, selection, filterSpec],
  );
  const promoting = promoteJob && ["queued", "running", "enrolling"].includes(promoteJob.status);
  const lastPromote = useRef<string | null>(null);
  useEffect(() => {
    if (!promoteJob) return;
    if (promoting) { lastPromote.current = promoteJob.id; return; }
    if (lastPromote.current === promoteJob.id && promoteJob.status === "done") {
      lastPromote.current = null;
      const added = promoteJob.created_count + promoteJob.existing_count;
      if (promoteJob.campaign_id) {
        const r = promoteJob.enroll_result;
        toast.success(r?.campaign_status === "active"
          ? `${nf.format(added)} rows on the automation's list. ${nf.format(r.leads_added ?? 0)} newly enrolled${r.leads_excluded ? `, ${nf.format(r.leads_excluded)} held back by its rules` : ""}.`
          : `${nf.format(added)} rows on the automation's list. They enroll when the automation starts.`);
        qc.invalidateQueries({ queryKey: ["data-table-rows", id] });
        return;
      }
      toast.success(promoteJob.sequence_id
        ? `${nf.format(added)} ${added === 1 ? "row" : "rows"} added to People and handed to the sequence. Enrollment runs in the background.`
        : `${nf.format(promoteJob.created_count)} new contacts, ${nf.format(promoteJob.existing_count)} matched existing${promoteJob.skipped_count ? `, ${nf.format(promoteJob.skipped_count)} skipped` : ""}.`,
        promoteJob.target_list_id ? { action: { label: "Open list", onClick: () => navigate(`/leads/lists/${promoteJob.target_list_id}`) } } : undefined);
      qc.invalidateQueries({ queryKey: ["data-table-rows", id] });
    }
  }, [promoteJob, promoting, navigate, qc, id]);

  /** Start one column on the current selection. Returns false when nothing is selected. */
  const runOnSelection = (col: ListColumn) => {
    if (!selectedCount) return false;
    if (selection.mode === "ids") startRun.mutate({ columnId: col.id, scope: "rows", rowIds: [...selection.ids] });
    else startRun.mutate({ columnId: col.id, scope: "all", rowLimit: selection.limit ?? undefined, filter: filterSpec, exceptIds: [...selection.except] });
    return true;
  };

  const runColumn = (col: ListColumn, choice: RunChoice) => {
    if (outreachRouteOf(col)) { setRouting({ routeId: col.id }); return; }
    if (choice.scope !== "rows") { startRun.mutate({ columnId: col.id, scope: choice.scope, rowLimit: choice.rowLimit }); return; }
    if (runOnSelection(col)) toast.success(`Running ${col.name} on ${nf.format(selectedCount)} rows`);
  };

  const runSelectionAll = () => {
    bulkRunnableCols.forEach(runOnSelection);
    toast.success(`Running ${bulkRunnableCols.length} ${bulkRunnableCols.length === 1 ? "column" : "columns"} on ${nf.format(selectedCount)} rows`);
  };

  const onColumnAction = (col: ListColumn, action: ColumnAction) => {
    if (action === "edit" && outreachRouteOf(col)) setRouting({ routeId: col.id });
    else if (action === "edit") setPanel({ editing: col });
    else if (action === "insert") setPanel({ editing: null, start: "catalog" });
    else if (action === "hide") toggleColumn(col);
    else if (action === "delete") setConfirmDeleteCol(col);
    else if (action === "filter") { setFilterKey(col.key); setFilterOpen(true); }
    else if (action === "new") setFilters((f) => [...f.filter((x) => !(x.key === col.key && x.op === "new")), { key: col.key, op: "new" }]);
  };

  const addColumn = async (kind: AddColumnKind) => {
    if (kind === "enrichment") { setPanel({ editing: null, start: "catalog" }); return; }
    if (kind === "http_request" || kind === "automation" || kind === "formula" || kind === "table_lookup" || kind === "table_route" || kind === "ai" || kind === "classify" || kind === "web" || kind === "email" || kind === "phone") { setPanel({ editing: null, start: kind }); return; }
    const type = kind === "email_field" ? "email" : kind;
    const name = { text: "Text", number: "Number", url: "URL", email: "Email", boolean: "Checkbox" }[type];
    const col = await saveColumn.mutateAsync({ name, type, config: {}, width: 170 });
    setAutoRenameId(col.id);
  };

  const editCell = (r: ListRow, c: ListColumn, raw: string) => {
    const v = raw.trim();
    const value = v === "" ? null : c.type === "number" ? (Number.isFinite(Number(v)) ? Number(v) : v) : c.type === "boolean" ? /^(true|yes|1|y|x)$/i.test(v) : v;
    setCell.mutate({ rowId: r.id, key: c.key, value });
  };

  const onSaveColumn = async (req: SavedColumnRequest) => {
    const col = await saveColumn.mutateAsync({ id: req.id, name: req.name, type: req.type, config: req.config });
    // Agent output fields get their own columns (keys were chosen up front, so the agent column already points at them).
    for (const ch of req.children ?? []) {
      await saveColumn.mutateAsync({ key: ch.key, name: ch.name, type: ch.type, config: { from_column_id: col.id }, width: 190 });
    }
    setPanel(null);
    if (req.run) startRun.mutate({ columnId: col.id, scope: req.run.scope, rowLimit: req.run.rowLimit });
    else toast.success(req.id ? "Column saved" : `Added "${col.name}". Press ▶ on the column to run it.`);
  };

  const doDelete = async () => {
    setConfirmDelete(false);
    const t = toast.loading(`Deleting ${nf.format(selectedCount)} rows…`);
    try {
      const n = await deleteRows.mutateAsync({ selection, filter: filterSpec, onProgress: (k) => toast.loading(`Deleting… ${nf.format(k)} of ${nf.format(selectedCount)}`, { id: t }) });
      toast.success(`Deleted ${nf.format(n)} rows`, { id: t });
      setSelection(EMPTY_SELECTION);
      setActiveCell(null);
    } catch { toast.dismiss(t); }
  };

  const liveRun = columns.map((c) => ({ c, r: runs?.[c.id] })).find(({ r }) => r && (r.status === "queued" || r.status === "running"));
  const { data: engineInfo } = useAgentEngine();
  const agentsOnline = (engineInfo?.runners ?? []).filter((runner) =>
    isOnline(runner) && (!runner.kinds?.length || runner.kinds.includes("research_rows")));
  const failedRun = columns.map((c) => ({ c, r: runs?.[c.id] })).find(({ r }) => r?.status === "failed");
  const otherTables = (allTables ?? []).filter((t) => t.id !== id).slice(0, 8);
  const srcKind = data?.list?.source_config?.kind;
  // Same glyph and tone as the table's row on the Tables page.
  const kindTone = srcKind === "signal" || srcKind === "signal_library" ? { glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone }
    : srcKind === "signal_agent" ? { glyph: CONCEPTS.aiAgents.glyph, tone: CONCEPTS.aiAgents.tone }
    : srcKind === "companies" ? { glyph: BuildingGlyph, tone: "sky" as const }
    : srcKind === "people" ? { glyph: CONCEPTS.people.glyph, tone: CONCEPTS.people.tone }
    : srcKind === "csv" ? { glyph: GridGlyph, tone: CONCEPTS.tables.tone }
    : srcKind === "http_import" ? { glyph: Globe, tone: CONCEPTS.tables.tone }
    : srcKind === "webhook" ? { glyph: Webhook, tone: CONCEPTS.tables.tone }
    : srcKind === "comments" ? { glyph: CONCEPTS.leadMagnets.glyph, tone: CONCEPTS.leadMagnets.tone }
    : { glyph: GridGlyph, tone: "slate" as const };
  const totalRowsLabel = `${nf.format(total)} ${total === 1 ? "row" : "rows"}`;
  const rowsLabel = filtering ? (count.data != null ? `${nf.format(count.data)}/${nf.format(total)} rows` : count.isError ? "Count unavailable" : "Counting…") : totalRowsLabel;

  return (
    <AppLayout workspace disableScroll hideActivationChecklist={activeRuns.length > 0 || (isHttpImport && running)}>
      <div className="relative flex h-full min-h-0 flex-col bg-background">
        {/* Breadcrumb bar */}
        <div className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
          <SidebarTrigger className="h-8 w-8 text-muted-foreground" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground data-[state=open]:bg-muted">
<GridGlyph className="h-4 w-4" /> Tables <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuItem asChild><Link to="/tables"><GridGlyph className="mr-2 h-4 w-4" /> All tables</Link></DropdownMenuItem>
              {otherTables.length > 0 && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Recent</DropdownMenuLabel></>}
              {otherTables.map((t) => (
                <DropdownMenuItem key={t.id} asChild>
                  <Link to={`/tables/${t.id}`} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs tabular-nums text-muted-foreground">{nf.format(t.lead_count ?? 0)}</span></Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="text-muted-foreground/50">/</span>
          {editingName != null ? (
            <Input autoFocus value={editingName} onChange={(e) => setEditingName(e.target.value)} className="h-8 min-w-0 w-80 text-sm font-medium"
              onBlur={() => { const n = editingName.trim(); if (n && n !== data?.list?.name) rename.mutate(n); setEditingName(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditingName(null); }} aria-label="Table name" />
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="flex min-w-0 items-center gap-2 rounded-lg py-1 pl-1 pr-2 text-[15px] font-semibold tracking-tight hover:bg-muted data-[state=open]:bg-muted">
                  <GlyphTile glyph={kindTone.glyph} tone={kindTone.tone} size="sm" variant="soft" className="h-7 w-7" />
                  <span className="truncate">{isLoading ? "Loading…" : data?.list?.name ?? "Table not found"}</span><ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuItem onClick={() => setEditingName(data?.list?.name ?? "")}><Pencil className="mr-2 h-4 w-4" /> Rename table</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => showManagement("csv")}><FileUp className="mr-2 h-4 w-4" /> Import CSV into table…</DropdownMenuItem>
                <DropdownMenuItem disabled={exporting || !viewColumns.some((column) => !column.hidden)} onSelect={() => { void downloadCsv(); }}>
                  <Download className="mr-2 h-4 w-4" /> Export view as CSV
                </DropdownMenuItem>
                <DropdownMenuItem disabled={management.dedupeRule.isPending || management.dedupeRule.isError} onSelect={() => showManagement("dedupe")}>
                  <Fingerprint className="mr-2 h-4 w-4" /> Continuous deduplication…
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Table tools</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem onSelect={() => setWorkflowMode("functions")}>Functions</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setWorkflowMode("templates")}>Templates</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setWorkflowMode("sandbox")}>Sandbox</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setWorkflowMode("versions")}>Versions</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                {(srcKind === "http_import" || ((srcKind === "people" || srcKind === "companies") && !!data?.list.source_config?.provider)) && (
                  <DropdownMenuItem onSelect={() => setRefreshOpen(true)}><RotateCw className="mr-2 h-4 w-4" /> Refresh source</DropdownMenuItem>
                )}
                {data?.list && (total > 0 || filtering || running) && (
                  <DropdownMenuItem onSelect={() => openWebhook(true)}><Webhook className="mr-2 h-4 w-4" /> {webhook.data?.enabled ? "Manage webhook" : "Monitor webhook"}</DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => { if (id) archiveTable.mutate(id, { onSuccess: () => navigate("/tables") }); }}>
                  <Archive className="mr-2 h-4 w-4" /> Archive table
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {data?.list?.source_config?.prompt && (
            <span className="ml-1.5 hidden min-w-0 max-w-[40%] items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground lg:inline-flex" title={data.list.source_config.prompt}>
              <Sparkles className="h-3 w-3 shrink-0 text-primary" /><span className="truncate">{data.list.source_config.prompt}</span>
            </span>
          )}
          <span className="flex-1" />
          {isHttpImport && job && running && (
            <Button variant="outline" size="sm" className="h-8 shrink-0" disabled={cancel.isPending} onClick={() => cancel.mutate(job.id)}>
              {cancel.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
              Stop import
            </Button>
          )}
          {activeRuns.length > 0 && (
            <Button variant="outline" size="sm" className="h-8 shrink-0" disabled={cancelRun.isPending}
              onClick={() => activeRuns.forEach((run) => cancelRun.mutate(run.column_id))}>
              {cancelRun.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
              {activeRuns.length === 1 ? "Stop run" : "Stop all runs"}
            </Button>
          )}
        </div>

        {data?.list?.source_config?.built_by === "onboarding" && id && (
          <OnboardingTableBanner listId={id} withEmail={data.list.source_config.with_email} />
        )}

        {srcKind === "comments" && (
          <p className="mx-4 mt-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            <span className="font-medium text-emerald-600">● Live</span> · People who comment a keyword on your posts. Source is the automation that caught them, and Delivery and Replied update as it runs.{" "}
            <Link to="/automations" className="underline">Automations</Link>
          </p>
        )}
        {srcKind === "signal" && data?.list?.source_config && (
          <SignalTableBanner listId={id} sourceConfig={data.list.source_config as Record<string, unknown>} />
        )}
        {srcKind === "signal_agent" && id && data?.list?.source_config && (
          <SignalAgentBanner listId={id} sourceConfig={data.list.source_config as Record<string, unknown>} />
        )}
        {srcKind === "signal_library" && id && data?.list?.source_config && (
          <LibrarySignalBanner listId={id} sourceConfig={data.list.source_config as Record<string, unknown>} />
        )}

        {/* Toolbar */}
        <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b bg-[color-mix(in_srgb,hsl(var(--muted))_25%,hsl(var(--background)))] px-2">
          <TableViewMenu views={management.views.data ?? []} active={activeView ?? undefined} isBusy={management.saveView.isPending}
            onSelect={applyView} onCreate={() => showManagement("view")} onRename={() => showManagement("rename_view")}
            onRemove={() => showManagement("delete_view")}
            onUpdate={() => {
              if (!activeView) return;
              management.saveView.mutate({ id: activeView.id, name: activeView.name, settings: viewSnapshot }, {
                onSuccess: (view) => { setActiveView(view); toast.success("View updated"); },
                onError: (error) => toast.error(error.message),
              });
            }} />
          <ColumnsPopover columns={viewColumns} onToggle={toggleColumn} />
          {id && data?.list && <ContactSignalsTable
            key={`${id}|${search}|${JSON.stringify(filters)}|${JSON.stringify(sorts)}`}
            listId={id}
            rows={rows}
            selection={selection}
            selectedCount={selectedCount}
            onSelectRows={(ids) => { selectionVersion.current++; setSelection({ mode: "ids", ids }); }}
          />}
          <span className="ml-1 flex h-7 shrink-0 items-center rounded-full bg-muted/70 px-2.5 text-xs font-medium tabular-nums text-muted-foreground">{rowsLabel}</span>
          {signalCol && (showingNew || (newSignals ?? 0) > 0) && (
            <button type="button" aria-pressed={showingNew}
              onClick={() => setFilters((f) => showingNew ? f.filter((x) => !(x.key === signalCol.key && x.op === "new")) : [...f, { key: signalCol.key, op: "new" }])}
              title={showingNew ? "Show every row" : `Rows where ${signalCol.name} found something it hadn't on the previous check`}
              className={cn("ml-1 flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums transition",
                showingNew ? "bg-teal-600 text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-teal-950"
                  : "bg-teal-500/15 text-teal-700 hover:bg-teal-500/25 dark:text-teal-300")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", showingNew ? "bg-white dark:bg-teal-950" : "bg-teal-500")} />
              {nf.format(newSignals ?? 0)} new {newSignals === 1 ? "signal" : "signals"}
              {showingNew && <X className="h-3 w-3" />}
            </button>
          )}
          {isSignalTable && (showingReview || (needsReview ?? 0) > 0) && (
            <button type="button" aria-pressed={showingReview}
              onClick={() => setFilters((f) => showingReview ? f.filter((x) => !reviewFilter(x)) : [...f, { key: "signal_status", op: "equals", value: NEEDS_REVIEW }])}
              title={showingReview ? "Show every row" : "Borderline ICP fits. Select rows, then Approve or Skip them from Actions."}
              className={cn("ml-1 flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums transition",
                showingReview ? "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-amber-950"
                  : "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", showingReview ? "bg-white dark:bg-amber-950" : "bg-amber-500")} />
              {nf.format(needsReview ?? 0)} need review
              {showingReview && <X className="h-3 w-3" />}
            </button>
          )}
          <span className="mx-1 h-4 w-px shrink-0 bg-border" />
          <FilterPopover columns={columns} filters={filters} onChange={setFilters} open={filterOpen} presetKey={filterKey}
            onOpenChange={(o) => { setFilterOpen(o); if (!o) setFilterKey(null); }} />
          <TableSortPopover
            columns={columns}
            sorts={sorts}
            onChange={setSorts}
            showRanks={showRanks}
            onShowRanksChange={setShowRanks}
            onSelectTopN={handleSelectTopN}
            totalRows={matching ?? total}
          />
          {sorts.length > 0 && (
            <div className="flex shrink-0 items-center gap-1" aria-label="Active sorts">
              {sorts.map((sort, idx) => {
                const col = columns.find((c) => c.key === sort.key);
                const labels = sortDirectionLabels(col);
                return (
                  <span
                    key={sort.key}
                    className="inline-flex h-7 items-center overflow-hidden rounded-full border border-primary/25 bg-primary/[0.07] text-xs font-medium text-primary"
                  >
                    <button
                      type="button"
                      onClick={() => setSorts((prev) => prev.map((s, i) => (i === idx ? { ...s, direction: s.direction === "asc" ? "desc" : "asc" } : s)))}
                      title={`${col?.name ?? sort.key}: ${sort.direction === "desc" ? labels.desc : labels.asc} · Click to flip`}
                      className="inline-flex h-full items-center gap-1 pl-2 pr-1.5 transition-colors hover:bg-primary/10"
                    >
                      {sorts.length > 1 && <span className="text-[10px] opacity-75 tabular-nums">{idx + 1}.</span>}
                      <span className="max-w-[120px] truncate">{col?.name ?? sort.key}</span>
                      {sort.direction === "desc" ? <ArrowDown className="h-3 w-3 shrink-0" /> : <ArrowUp className="h-3 w-3 shrink-0" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove sort on ${col?.name ?? sort.key}`}
                      onClick={() => setSorts((prev) => prev.filter((_, i) => i !== idx))}
                      className="grid h-full w-6 place-items-center border-l border-primary/20 transition-colors hover:bg-primary/15"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
          {searchOpen || searchText ? (
            <label className="relative shrink-0">
              <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
              <Input autoFocus value={searchText} onChange={(e) => setSearchText(e.target.value)} onBlur={() => setSearchOpen(false)}
                onKeyDown={(e) => { if (e.key === "Escape") { setSearchText(""); setSearchOpen(false); } }}
                placeholder="Search rows" className="h-8 w-56 pl-8 text-sm" aria-label="Search rows" />
            </label>
          ) : (
            <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-muted-foreground" aria-label="Search rows" title="Search" onClick={() => setSearchOpen(true)}>
              <Search className="h-4 w-4" />
            </Button>
          )}
          <span className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 gap-1.5">
                <Send className="h-3.5 w-3.5" aria-hidden="true" /> Outreach <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Enroll rows now</DropdownMenuLabel>
              <DropdownMenuItem disabled={!total} onClick={() => setSendMode("sequence")}><Mail className="mr-2 h-4 w-4" /> Email sequence…</DropdownMenuItem>
              <DropdownMenuItem disabled={!total} onClick={() => setSendMode("campaign")}><Linkedin className="mr-2 h-4 w-4" /> Campaign…</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setRouting({})}><Zap className="mr-2 h-4 w-4" /> Set up or manage routing…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {selectedCount > 0 ? (
            <>
              <span className="shrink-0 px-2 text-sm tabular-nums text-muted-foreground">
                <span className="font-medium text-foreground">{nf.format(selectedCount)}</span>/{matching != null ? nf.format(matching) : "…"} rows selected
              </span>
              <Button variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => setSelection(EMPTY_SELECTION)}>Clear</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="cta" size="sm" className="h-8 shrink-0">Actions <ChevronDown className="h-3.5 w-3.5" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuItem disabled={!bulkRunnableCols.length} onClick={runSelectionAll}>
                    <Play className="mr-2 h-4 w-4" />
                    <span className="flex-1">Run {nf.format(selectedCount)} {selectedCount === 1 ? "row" : "rows"}</span>
                    <span className="text-xs text-muted-foreground">{bulkRunnableCols.length} {bulkRunnableCols.length === 1 ? "column" : "columns"}</span>
                  </DropdownMenuItem>
                  {(runnableCols.length > 1 || runnableCols.length > bulkRunnableCols.length) && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger><Zap className="mr-2 h-4 w-4" /> Run one column</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-56">
                        {runnableCols.map((c) => <DropdownMenuItem key={c.id} onClick={() => runColumn(c, { scope: "rows" })}>{c.name}</DropdownMenuItem>)}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  {isSignalTable && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={!canDecide || decide.isPending} onClick={() => decideSelection("approve")}>
                        <Check className="mr-2 h-4 w-4" /> Approve
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={!canDecide || decide.isPending} onClick={() => decideSelection("skip")}>
                        <SkipForward className="mr-2 h-4 w-4" /> Skip
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={exporting || !viewColumns.some((column) => !column.hidden)} onSelect={() => { void downloadCsv(selection); }}>
                    <Download className="mr-2 h-4 w-4" /> Export {nf.format(selectedCount)} {selectedCount === 1 ? "row" : "rows"} as CSV
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={deleteRows.isPending} onClick={() => setConfirmDelete(true)}>
                    <Trash2 className="mr-2 h-4 w-4" /> Delete {nf.format(selectedCount)} {selectedCount === 1 ? "row" : "rows"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 shrink-0" disabled={!total}>Actions <ChevronDown className="h-3.5 w-3.5" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{filtering ? `The ${matching != null ? nf.format(matching) : ""} matching rows` : `All ${nf.format(total)} rows`}</DropdownMenuLabel>
                <DropdownMenuItem disabled={exporting || !viewColumns.some((column) => !column.hidden)} onSelect={() => { void downloadCsv(); }}>
                  <Download className="mr-2 h-4 w-4" /> Export as CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </>
          )}
        </div>

        <div className="relative flex min-h-0 flex-1">
          <DataGrid
            key={`${search}|${JSON.stringify(filters)}|${JSON.stringify(sorts)}`}
            columns={viewColumns}
            rows={rows}
            hasMore={!!rowsQ.hasNextPage}
            loadingMore={rowsQ.isFetchingNextPage}
            onLoadMore={loadMore}
            selection={selection}
            onSelectionChange={selectRows}
            selectedCount={selectedCount}
            matchingCount={matching}
            activeCell={activeCell}
            onActiveCell={setActiveCell}
            onResize={(c, width) => updateCol.mutate({ id: c.id, patch: { width } })}
            onRenameColumn={(c, name) => updateCol.mutate({ id: c.id, patch: { name } })}
            onPinColumn={(c, pinned) => {
              const nextConfig = { ...(c.config ?? {}) };
              if (pinned) nextConfig.pinned = true;
              else delete nextConfig.pinned;
              updateCol.mutate({ id: c.id, patch: { config: nextConfig } });
            }}
            onReorderColumns={(orderedIds) => reorderCols.mutate(orderedIds)}
            onColumnAction={onColumnAction}
            onRunColumn={runColumn}
            onStopColumn={(c) => cancelRun.mutate(c.id)}
            stoppingColumnId={cancelRun.isPending ? cancelRun.variables : undefined}
            onRunCell={(c, r) => startRun.mutate({ columnId: c.id, scope: "rows", rowIds: [r.id] })}
            onDecideSignalRow={isSignalTable ? (rowId, decision) => decide.mutate({ rowIds: [rowId], decision }) : undefined}
            onAddColumn={addColumn}
            onEditCell={editCell}
            autoRenameId={autoRenameId}
            onRunRow={(r) => bulkRunnableCols.forEach((c) => startRun.mutate({ columnId: c.id, scope: "rows", rowIds: [r.id] }))}
            runs={runs}
            stats={colStats}
            totalRows={total}
            sorts={sorts}
            onSortColumn={handleSortColumn}
            onClearSortColumn={handleClearSortColumn}
            showRanks={showRanks}
            emptyState={
              rowsQ.isLoading || isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                : rowsQ.isError ? (
                  <EmptyState concept="tables" size="compact" title="Could not load rows"
                    actions={<Button variant="outline" size="sm" onClick={() => rowsQ.refetch()}>Retry</Button>} />
                ) : running ? <EmptyState concept="tables" size="compact" title="Your rows are on their way" description="They appear here as the import runs." />
                : filtering ? (
                  <EmptyState concept="tables" size="compact" title="Loosen the search or filters" description="No rows match what you set."
                    actions={<Button variant="outline" size="sm" onClick={() => { setSearchText(""); setFilters([]); }}>Clear search and filters</Button>} />
                ) : webhook.data?.enabled ? (
                  <EmptyState concept="tables" title="Waiting for webhook data" description="Send a JSON request to your webhook URL to add rows."
                    actions={<Button variant="outline" onClick={() => openWebhook(true)}><Webhook className="h-4 w-4" /> Manage webhook</Button>} />
                ) : (
                  <EmptyState concept="tables" title="This table is ready for rows" description="Send data from another app with a webhook, or start a search or CSV import from Tables."
                    actions={(
                      <>
                        {data?.list && <Button variant="outline" onClick={() => openWebhook(true)}><Webhook className="h-4 w-4" /> Monitor webhook</Button>}
                        <Button variant="outline" asChild><Link to="/tables">Go to Tables</Link></Button>
                      </>
                    )} />
                )
            }
          />

          {panel && (
            <EnrichmentPanel
              key={`${panel.editing?.id ?? "new"}-${panel.start ?? ""}`}
              listId={id}
              tableName={data?.list?.name}
              start={panel.start}
              initialWorkflowId={panel.start === "automation" ? workflowShortcut : undefined}
              totalRows={total}
              columns={columns}
              editing={panel.editing}
              saving={saveColumn.isPending}
              onClose={() => setPanel(null)}
              onSave={(request) => { void onSaveColumn(request).catch(() => undefined); }}
              onDelete={(c) => { deleteColumn.mutate(c.id); setPanel(null); }}
            />
          )}

          {/* Row details */}
          {activeRow && !panel && (
            <RowDetails
              key={activeRow.id}
              row={activeRow}
              columns={columns}
              activeKey={activeCell?.key}
              runs={runs}
              onSelectKey={(key) => setActiveCell({ rowId: activeRow.id, key })}
              onRunCell={(c) => startRun.mutate({ columnId: c.id, scope: "rows", rowIds: [activeRow.id] })}
              onClose={() => setActiveCell(null)}
            />
          )}

          {/* Clay-style floating bottom selection bar — bulk edit any column, run, or delete */}
          {selectedCount > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
              <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border bg-background/95 px-3 py-1.5 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/85">
                <span className="px-1.5 text-xs font-medium tabular-nums text-foreground">
                  {nf.format(selectedCount)} selected
                </span>
                <span className="h-4 w-px bg-border" />
                {editableColumns.length > 0 && (
                  <Popover open={bulkEditOpen} onOpenChange={(o) => { setBulkEditOpen(o); if (o && activeBulkCol) setBulkColKey(activeBulkCol.key); }}>
                    <PopoverTrigger asChild>
                      <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-2.5 text-xs">
                        <Pencil className="mr-1 h-3.5 w-3.5" /> Edit field
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent side="top" align="center" className="w-80 space-y-3 p-3">
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-muted-foreground">Column</span>
                        <Select value={activeBulkCol?.key ?? ""} onValueChange={(k) => { setBulkColKey(k); setBulkValue(""); }}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Choose column" />
                          </SelectTrigger>
                          <SelectContent>
                            {editableColumns.map((c) => (
                              <SelectItem key={c.id} value={c.key}>{c.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {activeBulkCol?.type === "boolean" ? (
                        <div className="flex items-center gap-1.5">
                          <Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled={bulkSetCell.isPending} onClick={() => applyBulkEdit(true)}>Yes</Button>
                          <Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-xs" disabled={bulkSetCell.isPending} onClick={() => applyBulkEdit(false)}>No</Button>
                          <Button type="button" size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" disabled={bulkSetCell.isPending} onClick={() => applyBulkEdit(null)}>Clear</Button>
                        </div>
                      ) : activeBulkCol?.key === "signal_status" ? (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            {SIGNAL_STATUS_VALUES.map((s) => (
                              <Button
                                key={s}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 justify-start text-xs"
                                disabled={bulkSetCell.isPending}
                                onClick={() => applyBulkEdit(s)}
                              >
                                <span className={cn(
                                  "mr-2 h-2 w-2 shrink-0 rounded-full",
                                  s === "ICP fit" ? "bg-emerald-500" : s === "Needs review" ? "bg-amber-500" : "bg-muted-foreground/50",
                                )} />
                                {s}
                              </Button>
                            ))}
                          </div>
                          <div className="flex justify-end pt-0.5">
                            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" disabled={bulkSetCell.isPending} onClick={() => applyBulkEdit(null)}>
                              Clear value
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Input
                            autoFocus
                            className="h-8 text-xs"
                            type={activeBulkCol?.type === "number" ? "number" : "text"}
                            placeholder={`Set ${activeBulkCol?.name ?? "value"}…`}
                            value={bulkValue}
                            onChange={(e) => setBulkValue(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyBulkEdit(); } }}
                          />
                          <div className="flex items-center justify-between pt-1">
                            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" disabled={bulkSetCell.isPending} onClick={() => applyBulkEdit(null)}>
                              Clear value
                            </Button>
                            <Button type="button" size="sm" className="h-7 px-3 text-xs" disabled={bulkSetCell.isPending || !bulkValue.trim()} onClick={() => applyBulkEdit()}>
                              {bulkSetCell.isPending ? "Updating…" : `Apply to ${nf.format(selectedCount)}`}
                            </Button>
                          </div>
                        </div>
                      )}
                    </PopoverContent>
                  </Popover>
                )}
                {bulkRunnableCols.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 rounded-full px-2.5 text-xs"
                    onClick={runSelectionAll}
                  >
                    <Play className="mr-1 h-3.5 w-3.5" /> Run
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 rounded-full px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={deleteRows.isPending}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                </Button>
                <button
                  type="button"
                  aria-label="Clear selection"
                  title="Clear selection"
                  onClick={() => setSelection(EMPTY_SELECTION)}
                  className="ml-0.5 grid h-6 w-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {routing && id && <TableOutreachRouting listId={id} columns={columns} initialRouteId={routing.routeId} onClose={() => setRouting(null)} onSetUpWorkflow={(workflowId) => { setRouting(null); setWorkflowShortcut(workflowId); setPanel({editing:null,start:"automation"}); }} />}
        <SendToPeopleDialog
          open={!!sendMode}
          onOpenChange={(o) => { if (!o) setSendMode(null); }}
          mode={sendMode ?? "sequence"}
          listId={id}
          tableName={data?.list?.name ?? "Table"}
          columns={columns}
          selection={sendSelection}
          selectedCount={selectedCount > 0 ? selectedCount : (matching ?? total)}
          onStarted={() => setSelection(EMPTY_SELECTION)}
        />

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {nf.format(selectedCount)} rows?</AlertDialogTitle>
              <AlertDialogDescription>They are removed from this table for good, with their enrichment results. This can't be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={doDelete}>Delete rows</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={!!confirmDeleteCol} onOpenChange={(o) => { if (!o) setConfirmDeleteCol(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete the “{confirmDeleteCol?.name}” column?</AlertDialogTitle>
              <AlertDialogDescription>The column disappears from this table. To keep it but get it out of the way, hide it instead.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => { if (confirmDeleteCol) deleteColumn.mutate(confirmDeleteCol.id); setConfirmDeleteCol(null); }}>Delete column</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Status footer */}
        <div className="flex h-10 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground">
          {job && running ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="min-w-0 truncate tabular-nums">Importing from {isHttpImport ? "API" : "Finder"} · {nf.format(job.rows_fetched)} of {nf.format(job.max_rows)}{job.rows_updated ? ` · ${nf.format(job.rows_updated)} updated` : ""}{job.rows_skipped ? ` · ${nf.format(job.rows_skipped)} duplicates skipped` : ""}</span>
              <Progress value={Math.min(100, (job.rows_fetched / Math.max(1, job.max_rows)) * 100)} className="hidden h-1.5 w-40 shrink-0 sm:block" />
            </>
          ) : promoting && promoteJob ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="tabular-nums">
                {promoteJob.status === "enrolling" ? "Handing the list to the sequence…" : <>Adding to People · {nf.format(promoteJob.processed)}{promoteJob.total_estimate ? ` of ${nf.format(promoteJob.total_estimate)}` : ""} · {nf.format(promoteJob.created_count)} new · {nf.format(promoteJob.existing_count)} matched{promoteJob.skipped_count ? ` · ${nf.format(promoteJob.skipped_count)} skipped` : ""}</>}
              </span>
              <Progress value={Math.min(100, (promoteJob.processed / Math.max(1, promoteJob.total_estimate ?? promoteJob.processed)) * 100)} className="h-1.5 w-40" />
            </>
          ) : liveRun ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="min-w-0 truncate tabular-nums"><span className="font-medium text-foreground">{liveRun.c.name}</span> · {nf.format(liveRun.r!.processed)}{liveRun.r!.total_estimate ? ` of ${nf.format(liveRun.r!.total_estimate)}` : ""}{liveRun.r!.engine === "agent" ? " answered" : ""} · {nf.format(liveRun.r!.found)} found{liveRun.r!.errors ? ` · ${nf.format(liveRun.r!.errors)} errors` : ""}{progressNote}</span>
              <Progress value={Math.min(100, (liveRun.r!.processed / Math.max(1, liveRun.r!.total_estimate ?? liveRun.r!.processed)) * 100)} className="hidden h-1.5 w-40 shrink-0 xl:block" />
              {liveRun.r!.engine === "agent" && (agentsOnline.length
                ? <span className="hidden shrink-0 items-center gap-1 lg:flex">{agentsOnline.slice(0, 3).map((a) => <AgentMark key={a.label} label={a.label} size={14} />)} on your agent{agentsOnline.length > 1 ? "s" : ""}</span>
                : <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm" className="h-7 shrink-0" aria-label="Connect a subscription agent">Waiting for agent</Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
                      <ConnectAgent />
                    </PopoverContent>
                  </Popover>)}
            </>
          ) : job?.status === "failed" ? (
            <span className="min-w-0 truncate text-destructive" title={job.error ?? undefined}>{isHttpImport ? "API import failed" : "Import stopped"}: {job.error}</span>
          ) : isHttpImport && job?.status === "cancelled" ? (
            <span className="tabular-nums">API import cancelled · {nf.format(job.rows_inserted)} rows imported</span>
          ) : failedRun ? (
            <span className="text-destructive">{failedRun.c.name} stopped: {failedRun.r!.error}</span>
          ) : (
            <span className="tabular-nums">{totalRowsLabel} · {viewColumns.filter((c) => !c.hidden).length} of {columns.length} columns shown{progressNote}</span>
          )}
          <span className="flex-1" />
          {job && running && !isHttpImport && <Button variant="outline" size="sm" className="h-7 shrink-0" onClick={() => cancel.mutate(job.id)}>Stop import</Button>}
          {!running && promoting && promoteJob && promoteJob.status !== "enrolling" && <Button variant="outline" size="sm" className="h-7" onClick={() => cancelPromote.mutate(promoteJob.id)}>Stop</Button>}
          {!running && !promoting && promoteJob?.status === "failed" && <span className="text-destructive">Adding to People stopped: {promoteJob.error}</span>}
        </div>
      </div>
      {webhookOpen && data?.list && <TableWebhookSheet key={data.list.id} listId={data.list.id} status={webhook} onClose={() => openWebhook(false)} />}
      {refreshOpen && id && <TableRefreshDialog key={id} listId={id} running={running} onClose={() => setRefreshOpen(false)} />}
      {managementMode && id && <TableManagementDialogs key={`${id}:${managementMode}`} mode={managementMode} management={management}
        columns={columns} active={activeView ?? undefined} snapshot={viewSnapshot} onClose={() => setManagementMode(null)}
        onSelect={(view) => { if (managementMode === "rename_view") setActiveView(view); else applyView(view); }} />}
      {workflowMode && id && <TableWorkflowDialog key={workflowMode} mode={workflowMode} listId={id} onClose={() => setWorkflowMode(null)} />}
    </AppLayout>
  );
}
