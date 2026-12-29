import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, FileUp, GripVertical, Loader2, Plus, RotateCcw, Table2, Trophy, X } from "lucide-react";
import Papa from "papaparse";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { ListColumn } from "@/hooks/useDataTables";
import {
  CSV_WRITABLE_TYPES, type SavedTableView, type TableSort, type TableViewSettings, type useTableManagement,
} from "@/hooks/useTableManagement";
import {
  defaultSortDirection, reorderSortRules, sortDirectionLabels, suggestedRankColumns,
} from "@/components/data-table/tableSortUtils";

type Management = ReturnType<typeof useTableManagement>;
type ManagementDialog = "view" | "rename_view" | "delete_view" | "csv" | "dedupe";
const nf = new Intl.NumberFormat();

export function TableViewMenu({ views, active, isBusy, onSelect, onCreate, onUpdate, onRename, onRemove }: {
  views: SavedTableView[];
  active?: SavedTableView;
  isBusy?: boolean;
  onSelect: (view: SavedTableView | null) => void;
  onCreate: () => void;
  onUpdate: () => void;
  onRename: () => void;
  onRemove: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 max-w-40 shrink-0 gap-1.5 px-2 font-normal" aria-label="Table views">
          <Table2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{active?.name ?? "Default view"}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuLabel>Views</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => onSelect(null)}>Default view</DropdownMenuItem>
        {views.map((view) => <DropdownMenuItem key={view.id} onSelect={() => onSelect(view)} className="justify-between gap-2">
          <span className="truncate">{view.name}</span>
          {view.id === active?.id && <span className="text-xs text-muted-foreground">Current</span>}
        </DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={isBusy} onSelect={onCreate}>Save as new view…</DropdownMenuItem>
        {active && <>
          <DropdownMenuItem disabled={isBusy} onSelect={onUpdate}>Update current view</DropdownMenuItem>
          <DropdownMenuItem disabled={isBusy} onSelect={onRename}>Rename current view…</DropdownMenuItem>
          <DropdownMenuItem disabled={isBusy} className="text-destructive focus:text-destructive" onSelect={onRemove}>Delete current view…</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TOP_RANK_PRESETS = [10, 25, 50, 100] as const;

export function TableSortPopover({
  columns,
  sorts,
  onChange,
  showRanks = true,
  onShowRanksChange,
  onSelectTopN,
  totalRows,
}: {
  columns: ListColumn[];
  sorts: TableSort[];
  onChange: (value: TableSort[]) => void;
  showRanks?: boolean;
  onShowRanksChange?: (show: boolean) => void;
  onSelectTopN?: (n: number) => void;
  totalRows?: number;
}) {
  const [open, setOpen] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  const available = useMemo(
    () => columns.filter((column) => !sorts.some((sort) => sort.key === column.key)),
    [columns, sorts],
  );
  const suggested = useMemo(() => suggestedRankColumns(columns, 4), [columns]);
  const hasSorts = sorts.length > 0;
  const rankActive = hasSorts && showRanks;

  const addSortForKey = (key: string) => {
    const col = columns.find((c) => c.key === key);
    onChange([...sorts, { key, direction: defaultSortDirection(col) }]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "h-8 shrink-0 gap-1.5 px-2 font-normal transition-colors",
            hasSorts
              ? "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
              : "text-muted-foreground hover:text-foreground",
          )}
          aria-label="Sort and rank rows"
          title="Sort & rank"
        >
          {rankActive ? <Trophy className="h-3.5 w-3.5" /> : <ArrowDownUp className="h-3.5 w-3.5" />}
          <span className="text-xs font-medium">{hasSorts ? (rankActive ? "Ranked" : "Sorted") : "Sort"}</span>
          {sorts.length > 1 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground">
              {sorts.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(430px,calc(100vw-1.5rem))] overflow-hidden p-0">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <ArrowDownUp className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-sm font-semibold tracking-tight">Sort &amp; rank</span>
            {hasSorts && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                {sorts.length}/5
              </span>
            )}
          </div>
          {hasSorts && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => onChange([])}
            >
              <RotateCcw className="h-3 w-3" /> Clear all
            </Button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-2.5 p-3.5">
          {!hasSorts ? (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground">
                Order rows by one or more columns to rank your best matches at the top.
              </p>
              {suggested.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">Quick rank by</p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggested.map((col) => {
                      const dir = defaultSortDirection(col);
                      const labels = sortDirectionLabels(col);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => onChange([{ key: col.key, direction: dir }])}
                          className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                        >
                          <span className="max-w-[140px] truncate">{col.name}</span>
                          <span className="text-[10.5px] font-normal text-muted-foreground">
                            {dir === "desc" ? labels.shortDesc : labels.shortAsc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {sorts.map((sort, index) => {
                const col = columns.find((column) => column.key === sort.key);
                const labels = sortDirectionLabels(col);
                const columnChoices = columns.filter(
                  (c) => c.key === sort.key || !sorts.some((other) => other.key === c.key),
                );
                return (
                  <div
                    key={sort.key}
                    draggable={sorts.length > 1}
                    onDragStart={(e) => {
                      setDragIdx(index);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(index));
                    }}
                    onDragOver={(e) => {
                      if (dragIdx === null || dragIdx === index) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dropIdx !== index) setDropIdx(index);
                    }}
                    onDragLeave={() => { if (dropIdx === index) setDropIdx(null); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIdx ?? Number(e.dataTransfer.getData("text/plain"));
                      if (!Number.isNaN(from) && from !== index) {
                        onChange(reorderSortRules(sorts, from, index));
                      }
                      setDragIdx(null);
                      setDropIdx(null);
                    }}
                    onDragEnd={() => { setDragIdx(null); setDropIdx(null); }}
                    className={cn(
                      "group flex items-center gap-1.5 rounded-lg border bg-background p-1.5 transition-all",
                      dragIdx === index && "opacity-40",
                      dropIdx === index && "border-primary ring-1 ring-primary/30",
                    )}
                  >
                    {sorts.length > 1 ? (
                      <span
                        className="flex cursor-grab items-center text-muted-foreground/60 hover:text-muted-foreground active:cursor-grabbing"
                        title="Drag to reorder priority"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                    <span
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-muted text-[11px] font-semibold tabular-nums text-muted-foreground"
                      title={index === 0 ? "Primary sort" : `Tie-breaker #${index}`}
                    >
                      {index + 1}
                    </span>

                    <Select
                      value={sort.key}
                      onValueChange={(nextKey) => {
                        const nextCol = columns.find((c) => c.key === nextKey);
                        onChange(sorts.map((item, i) => (
                          i === index ? { key: nextKey, direction: defaultSortDirection(nextCol) } : item
                        )));
                      }}
                    >
                      <SelectTrigger aria-label={`Sort column ${index + 1}`} className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1.5 text-xs font-medium shadow-none focus:ring-1">
                        <SelectValue placeholder="Removed column" />
                      </SelectTrigger>
                      <SelectContent>
                        {columnChoices.map((c) => (
                          <SelectItem key={c.id} value={c.key} className="text-xs">{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Segmented direction toggle */}
                    <div
                      role="group"
                      aria-label={`Sort direction for ${col?.name ?? sort.key}`}
                      className="flex shrink-0 items-center rounded-md bg-muted/70 p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => onChange(sorts.map((item, i) => (i === index ? { ...item, direction: "desc" } : item)))}
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-all",
                          sort.direction === "desc"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        title={labels.desc}
                      >
                        <ArrowDown className="h-3 w-3" />
                        <span>{labels.shortDesc}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange(sorts.map((item, i) => (i === index ? { ...item, direction: "asc" } : item)))}
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] font-medium transition-all",
                          sort.direction === "asc"
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        title={labels.asc}
                      >
                        <ArrowUp className="h-3 w-3" />
                        <span>{labels.shortAsc}</span>
                      </button>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label={`Remove sort ${index + 1}`}
                      onClick={() => onChange(sorts.filter((_, i) => i !== index))}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add sort column */}
          <Select value="" onValueChange={addSortForKey} disabled={!available.length || sorts.length >= 5}>
            <SelectTrigger aria-label="Add sort column" className="h-8 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Plus className="h-3.5 w-3.5" />
                <SelectValue placeholder={sorts.length >= 5 ? "Maximum 5 sort rules" : hasSorts ? "Add tie-breaker column…" : "Choose column to sort by…"} />
              </span>
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {available.map((column) => (
                <SelectItem value={column.key} key={column.id} className="text-xs">
                  {column.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Ranking controls footer */}
        {hasSorts && (onShowRanksChange || (onSelectTopN && (totalRows ?? 0) > 0)) && (
          <div className="space-y-2.5 border-t bg-muted/30 px-3.5 py-2.5">
            {onShowRanksChange && (
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <Trophy className="h-3.5 w-3.5 text-amber-500" />
                  Show rank badges (#1, #2, #3…)
                </span>
                <Switch checked={showRanks} onCheckedChange={onShowRanksChange} aria-label="Show rank badges" />
              </label>
            )}
            {onSelectTopN && (totalRows ?? 0) > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Select top ranked</span>
                <div className="flex items-center gap-1">
                  {TOP_RANK_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        onSelectTopN(n);
                        setOpen(false);
                      }}
                      className="h-6 rounded-md border bg-background px-2 text-[11px] font-medium tabular-nums text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary"
                    >
                      Top {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ViewDialog({ mode, active, snapshot, management, onClose, onSelect }: {
  mode: "view" | "rename_view" | "delete_view";
  active?: SavedTableView;
  snapshot: TableViewSettings;
  management: Management;
  onClose: () => void;
  onSelect: (view: SavedTableView | null) => void;
}) {
  const [name, setName] = useState(mode === "rename_view" ? active?.name ?? "" : "");
  const isDelete = mode === "delete_view";
  const busy = management.saveView.isPending || management.deleteView.isPending;
  const error = isDelete ? management.deleteView.error : management.saveView.error;
  const submit = () => {
    if (isDelete) {
      if (!active) return;
      management.deleteView.mutate(active.id, { onSuccess: () => { toast.success("View deleted"); onSelect(null); onClose(); } });
      return;
    }
    const rename = mode === "rename_view" && active;
    management.saveView.mutate({ name, settings: rename ? active.settings : snapshot, ...(rename && { id: active.id }) }, {
      onSuccess: (view) => { toast.success(rename ? "View renamed" : "View saved"); onSelect(view); onClose(); },
    });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-lg">
        <DialogHeader>
          <DialogTitle>{isDelete ? "Delete saved view?" : mode === "rename_view" ? "Rename saved view" : "Save current view"}</DialogTitle>
          <DialogDescription>{isDelete ? `Delete “${active?.name}” from this table’s views.` : "Save the current search, filters, sorts, and visible columns for this workspace."}</DialogDescription>
        </DialogHeader>
        {!isDelete && <Input autoFocus aria-label="View name" placeholder="View name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100}
          onKeyDown={(event) => { if (event.key === "Enter" && name.trim() && !busy) submit(); }} />}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="button" variant={isDelete ? "destructive" : "cta"} onClick={submit} disabled={busy || (!isDelete && !name.trim())}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {isDelete ? "Delete view" : "Save view"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DedupeDialog({ management, columns, onClose }: { management: Management; columns: ListColumn[]; onClose: () => void }) {
  const [id, setId] = useState(management.dedupeRule.data ?? "");
  const [duplicateCount, setDuplicateCount] = useState<number | null>(null);
  const choices = columns.filter((column) => CSV_WRITABLE_TYPES.includes(column.type));
  const pending = management.saveDedupeRule.isPending || management.cleanupDedupe.isPending;
  const canCleanup = !!id && management.dedupeRule.data === id;
  const confirming = duplicateCount !== null && duplicateCount > 0;
  const error = management.cleanupDedupe.error ?? management.saveDedupeRule.error;
  const previewDuplicates = () => management.cleanupDedupe.mutate({ columnId: id }, { onSuccess: setDuplicateCount });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-lg">
        <DialogHeader>
          <DialogTitle>{confirming ? "Delete existing duplicates?" : "Continuous deduplication"}</DialogTitle>
          <DialogDescription>{confirming
            ? `Delete ${nf.format(duplicateCount)} duplicate ${duplicateCount === 1 ? "row" : "rows"} and keep the oldest row for each exact match. This deletion is permanent.`
            : "Skip new rows that repeat an exact value in the selected column. Edits that introduce a duplicate are blocked. Turning on this rule keeps existing rows. Empty values are ignored."}</DialogDescription>
        </DialogHeader>
        {!confirming && <>
          <Select value={id || "__none"} disabled={pending} onValueChange={(value) => {
            setId(value === "__none" ? "" : value); setDuplicateCount(null); management.cleanupDedupe.reset();
          }}>
            <SelectTrigger aria-label="Deduplication column"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Off</SelectItem>
              {choices.map((column) => <SelectItem key={column.id} value={column.id}>{column.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {duplicateCount === 0 && <p role="status" className="text-sm text-muted-foreground">No existing duplicates found.</p>}
        </>}
        {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
        {confirming ? (
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setDuplicateCount(null); management.cleanupDedupe.reset(); }} disabled={pending}>Back</Button>
            <Button type="button" variant="destructive" disabled={pending || !!error} onClick={() => management.cleanupDedupe.mutate({
              columnId: id, expectedCount: duplicateCount,
            }, {
              onSuccess: (deleted) => { toast.success(`${nf.format(deleted)} duplicate ${deleted === 1 ? "row" : "rows"} deleted`); onClose(); },
            })}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />} Delete {nf.format(duplicateCount)} {duplicateCount === 1 ? "row" : "rows"}
            </Button>
          </DialogFooter>
        ) : (
          <DialogFooter>
            {canCleanup && <Button type="button" variant="outline" disabled={pending} onClick={previewDuplicates}>
              {management.cleanupDedupe.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Check existing duplicates
            </Button>}
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="button" variant="cta" disabled={pending} onClick={() => {
              management.saveDedupeRule.mutate(id || null, { onSuccess: () => { toast.success(id ? "Deduplication enabled" : "Deduplication disabled"); onClose(); } });
            }}>{management.saveDedupeRule.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save rule</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function csvCell(value: string, type: ListColumn["type"]): unknown {
  const text = value.trim();
  if (!text) return null;
  if (type === "number" && Number.isFinite(Number(text))) return Number(text);
  if (type === "boolean" && /^(yes|no|true|false|1|0|x|y|n)$/i.test(text)) return /^(yes|true|1|x|y)$/i.test(text);
  return value;
}

function CsvAppendDialog({ management, columns, onClose }: { management: Management; columns: ListColumn[]; onClose: () => void }) {
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, inserted: 0 });
  const reader = useRef<HTMLInputElement>(null);
  const requestId = useRef("");
  const choices = useMemo(() => columns.filter((column) => CSV_WRITABLE_TYPES.includes(column.type)), [columns]);
  const pending = management.importCsv.isPending;
  const canImport = !pending && !parsing && !problem && !!rows.length && mapping.some(Boolean);
  const normalize = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

  const loadFile = (file?: File) => {
    if (!file) return;
    setProblem("");
    setHeaders([]);
    setRows([]);
    setMapping([]);
    setFileName(file.name);
    setProgress({ done: 0, inserted: 0 });
    management.importCsv.reset();
    if (file.size > 25_000_000) { setProblem("Choose a CSV file smaller than 25 MB."); return; }
    setParsing(true);
    Papa.parse<string[]>(file, {
      skipEmptyLines: "greedy",
      complete: (result) => {
        setParsing(false);
        const parseError = result.errors.find((error) => error.code !== "UndetectableDelimiter");
        if (parseError) { setProblem(parseError.message); return; }
        const [names, ...data] = result.data;
        if (!names?.length || !data.length) { setProblem("This file needs a header row and at least one data row."); return; }
        if (data.length > 100_000 || names.length > 250) { setProblem("Use a CSV with up to 100,000 rows and 250 columns."); return; }
        if (data.some((row) => row.length !== names.length)) { setProblem("Every CSV row must have the same number of fields as the header."); return; }
        const used = new Set<string>();
        setMapping(names.map((name) => {
          const key = normalize(name);
          const column = choices.find((item) => key && (item.key === key || normalize(item.name) === key));
          if (!column || used.has(column.key)) return "";
          used.add(column.key);
          return column.key;
        }));
        setHeaders(names);
        setRows(data);
        requestId.current = crypto.randomUUID();
      },
      error: (error) => { setParsing(false); setProblem(error.message); },
    });
  };

  const start = () => {
    const mapped = rows.map((row) => Object.fromEntries(mapping.flatMap((key, index) => {
      const col = choices.find((column) => column.key === key);
      return col ? [[col.key, csvCell(row[index] ?? "", col.type)]] : [];
    })));
    management.importCsv.mutate({
      importId: requestId.current, rows: mapped, resume: progress,
      onProgress: (done, inserted) => setProgress({ done, inserted }),
    }, {
      onSuccess: ({ inserted, skipped }) => {
        toast.success(`${nf.format(inserted)} rows imported${skipped ? ` · ${nf.format(skipped)} duplicates skipped` : ""}`);
        onClose();
      },
    });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden rounded-lg">
        <DialogHeader>
          <DialogTitle>Import CSV into this table</DialogTitle>
          <DialogDescription>Append rows by mapping CSV fields to editable columns.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto pr-1">
          <input type="file" ref={reader} accept=".csv,.tsv,text/csv,text/tab-separated-values" className="hidden"
            onChange={(event) => { loadFile(event.target.files?.[0]); event.target.value = ""; }} />
          <Button type="button" variant="outline" className="max-w-full" onClick={() => reader.current?.click()} disabled={pending || parsing || progress.done > 0}>
            {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4 shrink-0" />}
            <span className="truncate">{fileName || "Choose CSV file"}</span>
          </Button>
          {rows.length > 0 && <p className="text-xs text-muted-foreground">{nf.format(rows.length)} data rows</p>}
          {headers.map((header, index) => (
            <div className="grid items-center gap-1.5 sm:grid-cols-2 sm:gap-2" key={index}>
              <span className="min-w-0 truncate text-sm" title={header}>{header || `Column ${index + 1}`}</span>
              <Select value={mapping[index] || "__skip"} disabled={pending || progress.done > 0} onValueChange={(value) =>
                setMapping((old) => old.map((previous, i) => index === i ? (value === "__skip" ? "" : value) : previous))}>
                <SelectTrigger aria-label={`Destination for ${header || `column ${index + 1}`}`} className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__skip">Skip this field</SelectItem>
                  {choices.filter((choice) => !mapping.some((key, i) => index !== i && key === choice.key))
                    .map((choice) => <SelectItem key={choice.id} value={choice.key}>{choice.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ))}
          {progress.done > 0 && <p className="text-sm tabular-nums">{nf.format(progress.done)} of {nf.format(rows.length)} rows processed</p>}
          {(problem || management.importCsv.error) && <p role="alert" className="text-sm text-destructive">{problem || management.importCsv.error?.message}</p>}
        </div>
        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Close</Button>
          <Button type="button" variant="cta" disabled={!canImport} onClick={start}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {progress.done && !pending ? "Resume import" : "Import rows"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TableManagementDialogs({ mode, management, columns, active, snapshot, onClose, onSelect }: {
  mode: ManagementDialog;
  management: Management;
  columns: ListColumn[];
  active?: SavedTableView;
  snapshot: TableViewSettings;
  onClose: () => void;
  onSelect: (view: SavedTableView | null) => void;
}) {
  if (mode === "dedupe") return <DedupeDialog management={management} columns={columns} onClose={onClose} />;
  if (mode === "csv") return <CsvAppendDialog management={management} columns={columns} onClose={onClose} />;
  return <ViewDialog mode={mode} management={management} active={active} snapshot={snapshot} onClose={onClose} onSelect={onSelect} />;
}
