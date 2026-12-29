import { DATA_PROVIDERS, PROVIDER_DOMAINS } from "@/lib/data-providers";
import { passesRunRules, rulesFromConfig } from "@/components/data-table/ColumnRunRules";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertCircle, ArrowDown, ArrowDownUp, ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowUp, AtSign, Bot, Check, ChevronDown, EyeOff, Filter, FunctionSquare, GitMerge, Globe, Hash, Link2, Loader2, Square, Minus, Pencil, Phone, Pin, PinOff, Play, Radar, Repeat, Send,
  Plus, Settings2, Sparkles, Tags, ToggleLeft, Trash2, Trophy, Type, Users, Waves, X, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { nextSignalCheck, signalSchedule } from "@/lib/signal-tables";
import { formatDistanceToNowStrict } from "date-fns";
import { AGENT_DOMAIN, AGENT_LABEL, agentOf } from "@/hooks/useAgentEngine";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { isRowSelected, type ColumnRun, type ListColumn, type ListRow, type Selection } from "@/hooks/useDataTables";
import type { TableSort } from "@/hooks/useTableManagement";
import { sortDirectionLabels } from "@/components/data-table/tableSortUtils";
import { isNativeTableWriteColumn } from "@/components/data-table/NativeTableIntegrationEditor";
import { isHttpRequestColumn, isHttpWriteColumn } from "@/hooks/useTableHttpRequests";
import { CompanyLogo, LinkedInLink, PersonAvatar, SizeBars, cleanDomain, flagOf, formatRange } from "@/components/data-table/visuals";
import { countryName } from "@/components/data-table/search/SearchFilters";

export type RunChoice = { scope: "all" | "empty" | "rows"; rowLimit?: number };
export type ColumnAction = "edit" | "hide" | "delete" | "filter" | "insert" | "new";
export type AddColumnKind = "formula" | "table_lookup" | "table_route" | "http_request" | "automation" | "enrichment" | "ai" | "classify" | "web" | "email" | "phone" | "text" | "number" | "url" | "email_field" | "boolean";
const canRunColumnDirectly = (col: ListColumn) => RUNNABLE.includes(col.type) && !col.config?.outreach_route;
const ADD_W = 150;
export const RUNNABLE: ListColumn["type"][] = ["enrichment", "waterfall", "ai", "agent", "signal", "formula"];

const ROW_H = 36;
const HEAD_H = 40;
const STATS_H = 28;
const NUM_COL_W = 104;
const nf = new Intl.NumberFormat();
const HEAD_BG = "bg-[color-mix(in_srgb,hsl(var(--muted))_55%,hsl(var(--background)))]";

export const TYPE_ICON: Record<ListColumn["type"], typeof Type> = {
  text: Type, number: Hash, url: Link2, email: AtSign, phone: Phone, boolean: ToggleLeft,
  enrichment: Zap, waterfall: Waves, ai: Sparkles, agent: Bot, signal: Radar, formula: FunctionSquare,
};

/** Small provider mark shown in front of an enriched value, like Clay's provider logos. */
const PROVIDERS: Record<string, { label: string; cls: string }> = {
  ...Object.fromEntries(Object.values(DATA_PROVIDERS).map((p) => [p.id, { label: p.badge.letter, cls: p.badge.cls }])),
  signals: { label: "S", cls: "bg-orange-500 text-white" },
};

export function ProviderMark({ provider, type }: { provider?: string; type: ListColumn["type"] }) {
  const agent = agentOf(provider);
  if (agent) return <span title={`Answered by ${provider}`} className="inline-flex shrink-0"><CompanyLogo domain={AGENT_DOMAIN[agent]} name={AGENT_LABEL[agent]} size={16} className="!rounded-[4px] !shadow-none" /></span>;
  if (type === "ai" || type === "agent" || (provider && provider.includes("/"))) {
    return <span title={provider ? `Answered by ${provider}` : "AI"} className="grid h-4 w-4 shrink-0 place-items-center rounded bg-muted text-muted-foreground"><Sparkles className="h-2.5 w-2.5" /></span>;
  }
  const dom = provider ? PROVIDER_DOMAINS[provider.toLowerCase()] : undefined;
  if (dom) return <span title={`Found by ${provider}`} className="inline-flex shrink-0"><CompanyLogo domain={dom} name={provider} size={16} className="!rounded-[4px] !shadow-none" /></span>;
  const p = provider ? PROVIDERS[provider.toLowerCase()] : undefined;
  return (
    <span title={provider ? `Found by ${provider}` : undefined}
      className={cn("grid h-4 w-4 shrink-0 place-items-center rounded text-[9px] font-bold leading-none", p?.cls ?? "bg-muted text-muted-foreground")}>
      {p?.label ?? (provider?.[0]?.toUpperCase() || "•")}
    </span>
  );
}

const isLive = (r?: ColumnRun) => !!r && (r.status === "queued" || r.status === "running");

/** A row is waiting on a live run when the run hasn't reached it yet and it is in the run's scope. */
export function isPending(run: ColumnRun | undefined, row: ListRow, key: string, emptyOnly = false): boolean {
  if (!isLive(run) || !run) return false;
  // On the agent engine the cursor moves when rows are queued, not when they are filled.
  if ((row.cell_meta?.[key] as { status?: string } | undefined)?.status === "queued") return true;
  if (row.id <= run.cursor || row.id > run.max_row_id) return false;
  if (run.row_limit && run.processed >= run.row_limit) return false;
  if (run.scope === "rows") return !!run.row_ids?.includes(row.id);
  if (run.scope === "empty") { const m = row.cell_meta?.[key]; return !m || (!emptyOnly && m.status === "error"); }
  return true;
}

const DOMAIN_KEYS = new Set(["company_url", "domain", "website", "company_domain"]);
const SIZE_KEYS = new Set(["employee_count", "number_of_employees", "employees", "company_size"]);

/** Richer rendering for well-known columns: names, companies, domains, LinkedIn, countries and sizes. */
export function smartCell(key: string, s: string, data?: Record<string, unknown>): ReactNode {
  const d = data ?? {};
  if (key === "full_name" || key === "name") {
    return <span className="flex min-w-0 items-center gap-2"><PersonAvatar name={s} size={22} /><span className="truncate font-medium">{s}</span></span>;
  }
  if (key === "company_name") {
    const dom = String(d.company_url ?? d.domain ?? d.website ?? "");
    return <span className="flex min-w-0 items-center gap-2"><CompanyLogo domain={dom} name={s} size={20} /><span className="truncate font-medium">{s}</span></span>;
  }
  if (DOMAIN_KEYS.has(key)) {
    const dom = cleanDomain(s);
    return (
      <a href={`https://${dom}`} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="flex min-w-0 items-center gap-2 text-foreground/90 hover:underline underline-offset-2">
        <CompanyLogo domain={dom} size={16} /><span className="truncate">{dom}</span>
      </a>
    );
  }
  if (/linkedin/i.test(key) && /linkedin\.com/i.test(s)) return <LinkedInLink url={s} className="text-foreground/80" />;
  if (key === "country_code" || key === "country") {
    const f = flagOf(s);
    return <span className="flex min-w-0 items-center gap-1.5">{f && <span>{f}</span>}<span className="truncate">{s.length === 2 ? countryName(s) : s}</span></span>;
  }
  if (SIZE_KEYS.has(key)) return <span className="flex items-center gap-2 tabular-nums text-foreground/80"><SizeBars value={s} />{formatRange(s)}</span>;
  if (key === "outreach_status" && OUTREACH[s]) {
    return <span className="flex min-w-0 items-center gap-1.5"><span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", OUTREACH[s].dot)} /><span className="truncate">{OUTREACH[s].label}</span></span>;
  }
  if (key === "tags") {
    return <span className="flex min-w-0 items-center gap-1 overflow-hidden">{s.split(/,\s*/).filter(Boolean).map((t) => <span key={t} className="shrink-0 rounded bg-muted px-1.5 py-px text-xs">{t}</span>)}</span>;
  }
  return null;
}

const OUTREACH: Record<string, { label: string; dot: string }> = {
  unreached: { label: "Not contacted", dot: "bg-muted-foreground/40" },
  reached: { label: "Contacted", dot: "bg-sky-500" },
  replied: { label: "Replied", dot: "bg-emerald-500" },
};

const fmt = (v: unknown) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const hrefFor = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);

type Meta = { status?: string; http_status?: number; error?: string; provider?: string; new?: boolean; new_count?: number; list_id?: string; sample?: Array<{ name?: string | null; title?: string | null }> };

/** A Find people cell: how many people were found at this company, their faces, and a link to them in the people table. */
function PeopleCell({ count, meta, rowId, play }: { count: number; meta?: Meta; rowId?: number; play: ReactNode }) {
  const sample = meta?.sample ?? [];
  const href = meta?.list_id && rowId != null ? `/tables/${meta.list_id}?company_row=${rowId}` : undefined;
  const label = `${count} ${count === 1 ? "person" : "people"}`;
  const body = (
    <>
      <span className="flex shrink-0 -space-x-1.5">
        {sample.slice(0, 3).map((p, i) => <PersonAvatar key={i} name={String(p.name ?? "?")} size={20} className="ring-2 ring-background" />)}
      </span>
      <span className="min-w-0 truncate font-medium">{label}</span>
    </>
  );
  return (
    <span className="flex w-full min-w-0 items-center gap-1.5" title={sample.map((p) => [p.name, p.title].filter(Boolean).join(", ")).join("\n")}>
      {href
        ? <a href={href} onClick={(e) => e.stopPropagation()} className="flex min-w-0 flex-1 items-center gap-1.5 hover:underline underline-offset-2">{body}</a>
        : <span className="flex min-w-0 flex-1 items-center gap-1.5">{body}</span>}
      {play}
    </span>
  );
}

/** In a signal column's menu: how often it re-checks and when it runs next. */
function SignalScheduleNote({ col, lastRun }: { col: ListColumn; lastRun?: { created_at: string; scope: string } }) {
  const s = signalSchedule(col.config);
  const next = nextSignalCheck(col.config, lastRun);
  return (
    <div className="px-2 py-1.5 text-xs text-muted-foreground">
      {!s ? "Runs only when you run it. Set a schedule in Edit column."
        : `Re-checks every row ${s.label.toLowerCase()}. Next ${next ? (next.getTime() <= Date.now() ? "within 15 minutes" : `in ${formatDistanceToNowStrict(next)}`) : "within 15 minutes"}.`}
    </div>
  );
}

function Cell({ col, value, meta, pending, active, onRun, onDecideSignalRow, data, rowId }: { col: ListColumn; value: unknown; meta?: Meta; pending?: boolean; active?: boolean; onRun?: () => void; onDecideSignalRow?: (decision: "approve" | "skip") => void; data?: Record<string, unknown>; rowId?: number }): ReactNode {
  const runnable = canRunColumnDirectly(col);
  if (runnable) {
    const play = onRun && (
      <button type="button" aria-label={`Run ${col.name} for this row`} title="Run this cell"
        onClick={(e) => { e.stopPropagation(); onRun(); }}
        className={cn("grid h-5 w-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-primary/10 hover:text-primary",
          active ? "opacity-100" : "opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100")}>
        <Play className="h-3 w-3 fill-current" />
      </button>
    );
    if ((isHttpRequestColumn(col) || col.config.kind === "table_lookup") && (meta?.status === "found" || meta?.status === "error")) {
      const response = value === "" ? '""' : value === null ? "null" : fmt(value);
      return (
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <Dialog>
            <DialogTrigger asChild>
              <button type="button" className={cn("min-w-0 flex-1 truncate text-left hover:underline underline-offset-2", meta.error && "text-destructive")}
                aria-label={`View ${col.name} response`} onClick={(event) => event.stopPropagation()}>
                {meta.error || response || "View response"}
              </button>
            </DialogTrigger>
            <DialogContent className="w-[calc(100%-1rem)] max-w-lg rounded-xl" onKeyDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              <DialogHeader className="min-w-0">
                <DialogTitle className="break-words pr-5">{col.name}</DialogTitle>
                <DialogDescription>Row {rowId}{meta.http_status ? ` · HTTP ${meta.http_status}` : ""}</DialogDescription>
              </DialogHeader>
              {meta.error ? <p className="break-words text-sm text-destructive">{meta.error}</p> : (
                <pre tabIndex={0} aria-label="Response body" className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-3 text-xs">
                  {value !== null && typeof value === "object" ? JSON.stringify(value, null, 2) : response}
                </pre>
              )}
            </DialogContent>
          </Dialog>
          {play}
        </span>
      );
    }
    if (value != null && value !== "" && col.type === "enrichment" && (col.config as { kind?: string })?.kind === "people") {
      return <PeopleCell count={Number(value) || 0} meta={meta} rowId={rowId} play={play} />;
    }
    if (value != null && value !== "") {
      return (
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <ProviderMark provider={meta?.provider} type={col.type} />
          {meta?.new && (
            <span className="shrink-0 rounded-full bg-teal-500/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300"
              title={`${meta.new_count ?? 1} new since the last check`}>New</span>
          )}
          <span className="min-w-0 flex-1 truncate">{fmt(value)}</span>
          {play}
        </span>
      );
    }
    if (pending) return <span className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Queued</span>;
    if (meta?.status === "not_found") return <span className="flex w-full min-w-0 items-center justify-between gap-2 text-muted-foreground/70"><span className="truncate">No result</span>{play}</span>;
    if (meta?.status === "error") return <span className="flex w-full min-w-0 items-center justify-between gap-2 text-destructive" title={meta.error}><span className="flex min-w-0 items-center gap-1.5"><AlertCircle className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{meta.error ?? "Error"}</span></span>{play}</span>;
    // Empty because the row fails the column's "Only run if" rules (Clay's grey "Condition not met").
    const rules = rulesFromConfig(col.config);
    if (rules.length && !passesRunRules(rules, data)) return <span className="flex w-full min-w-0 items-center justify-between gap-2 italic text-muted-foreground" title="This row doesn't pass the column's Only run if rules. It runs once it does."><span className="truncate">Condition not met</span>{play}</span>;
    return <span className="flex w-full justify-end">{play}</span>;
  }
  if (value == null || value === "") return null;
  if (col.type === "boolean") {
    const on = value === true || value === "true" || value === 1 || value === "1";
    return on ? <Check className="h-4 w-4 text-emerald-600" aria-label="Yes" /> : <Minus className="h-4 w-4 text-muted-foreground/50" aria-label="No" />;
  }
  const s = fmt(value);
  if (col.key === "signal_status") {
    const isNeedsReview = s === "Needs review";
    const isIcpFit = s === "ICP fit" || s === "Matched";
    const pillCls = isIcpFit
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : isNeedsReview
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
        : "bg-muted text-muted-foreground";
    return (
      <span className="flex w-full min-w-0 items-center justify-between gap-1">
        <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-none", pillCls)}>
          {s}
        </span>
        {isNeedsReview && onDecideSignalRow && (
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="Approve as ICP fit"
              aria-label="Approve as ICP fit"
              onClick={(e) => { e.stopPropagation(); onDecideSignalRow("approve"); }}
              className="grid h-5 w-5 place-items-center rounded text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Skip"
              aria-label="Skip row"
              onClick={(e) => { e.stopPropagation(); onDecideSignalRow("skip"); }}
              className="grid h-5 w-5 place-items-center rounded text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </span>
    );
  }
  const smart = smartCell(col.key, s, data);
  if (smart) return smart;
  if (col.type === "url") {
    return (
      <a href={hrefFor(s)} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}
        className="flex min-w-0 items-center gap-1.5 hover:underline underline-offset-2">
        <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{s.replace(/^https?:\/\/(www\.)?/i, "")}</span>
      </a>
    );
  }
  if (col.type === "email") return <a href={`mailto:${s}`} onClick={(e) => e.stopPropagation()} className="truncate hover:underline underline-offset-2">{s}</a>;
  return <span className={cn("truncate", col.type === "number" && "tabular-nums")}>{s}</span>;
}

/** The "Run column" choices, shared by the header ▶ and the column menu. */
function RunItems({ col, selectedCount, total, onRun }: { col: ListColumn; selectedCount: number; total: number; onRun: (c: ListColumn, choice: RunChoice) => void }) {
  const [n, setN] = useState("50");
  const http = isHttpRequestColumn(col);
  const scope = http ? "empty" : "all";
  const go = () => { const k = Number(n); if (k > 0) onRun(col, { scope, rowLimit: k }); };
  return (
    <>
      <DropdownMenuItem onClick={() => onRun(col, { scope, rowLimit: 10 })}>{http ? "Run first 10 empty rows" : "Run first 10 rows"}</DropdownMenuItem>
      <div className="flex items-center gap-1.5 px-2 py-1.5 text-sm" onKeyDown={(e) => e.stopPropagation()}>
        <span>Run first</span>
        <input value={n} onChange={(e) => setN(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" aria-label="Number of rows to run"
          onKeyDown={(e) => { if (e.key === "Enter") go(); }}
          className="h-7 w-16 rounded-md border bg-background px-2 text-sm tabular-nums" />
        <span>{http ? "empty rows" : "rows"}</span>
        <button type="button" onClick={go} className="ml-auto rounded-md border px-2 py-0.5 text-xs hover:bg-muted">Run</button>
      </div>
      {selectedCount > 0 && <DropdownMenuItem onClick={() => onRun(col, { scope: "rows" })}>Run {nf.format(selectedCount)} selected rows</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => onRun(col, { scope: "empty" })}>{http ? "Run empty rows" : "Run empty or failed rows"}</DropdownMenuItem>
      {!http && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onRun(col, { scope: "all" })}>Force run all {total ? nf.format(total) : ""} rows</DropdownMenuItem>
        </>
      )}
    </>
  );
}

interface DataGridProps {
  columns: ListColumn[];
  rows: ListRow[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  selection: Selection;
  onSelectionChange: (next: Selection) => void;
  selectedCount: number;
  matchingCount: number | null;
  activeCell: { rowId: number; key: string } | null;
  onActiveCell: (c: { rowId: number; key: string } | null) => void;
  onResize: (col: ListColumn, width: number) => void;
  onRenameColumn?: (col: ListColumn, name: string) => void;
  onPinColumn?: (col: ListColumn, pinned: boolean) => void;
  onReorderColumns?: (orderedIds: string[]) => void;
  onColumnAction?: (col: ListColumn, action: ColumnAction) => void;
  onRunColumn?: (col: ListColumn, choice: RunChoice) => void;
  onStopColumn?: (col: ListColumn) => void;
  stoppingColumnId?: string;
  onRunCell?: (col: ListColumn, row: ListRow) => void;
  onDecideSignalRow?: (rowId: number, decision: "approve" | "skip") => void;
  onRunRow?: (row: ListRow) => void;
  onAddColumn?: (kind: AddColumnKind) => void;
  onEditCell?: (row: ListRow, col: ListColumn, value: string) => void;
  /** Narrows which columns open an editor; by default every text-like column does when onEditCell is set. */
  canEditColumn?: (col: ListColumn) => boolean;
  autoRenameId?: string | null;
  runs?: Record<string, ColumnRun>;
  stats?: Record<string, { run: number; found: number }>;
  totalRows?: number;
  emptyState?: ReactNode;
  sorts?: TableSort[];
  onSortColumn?: (col: ListColumn, direction?: TableSort["direction"], append?: boolean) => void;
  onClearSortColumn?: (col: ListColumn) => void;
  showRanks?: boolean;
}

/**
 * Spreadsheet grid for data tables. Only the rows on screen are in the DOM
 * (react-virtual) and more are fetched as you scroll, so a million-row table
 * behaves like a hundred-row one.
 */
export function DataGrid({
  columns, rows, hasMore, loadingMore, onLoadMore, selection, onSelectionChange, selectedCount, matchingCount,
  activeCell, onActiveCell, onResize, onRenameColumn, onPinColumn, onReorderColumns, onColumnAction, onRunColumn, onStopColumn, stoppingColumnId, onRunCell, onDecideSignalRow, onRunRow, onAddColumn, onEditCell, canEditColumn, autoRenameId, runs, stats, totalRows, emptyState,
  sorts, onSortColumn, onClearSortColumn, showRanks,
}: DataGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const addCellRef = useRef<HTMLDivElement>(null);
  const filterColumnKey = useRef<string | null>(null);
  const [addOff, setAddOff] = useState(false);
  useEffect(() => {
    const root = scrollRef.current, el = addCellRef.current;
    if (!root || !el) { setAddOff(false); return; }
    const io = new IntersectionObserver(([e]) => setAddOff(!e.isIntersecting), { root, threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length > 0, columns.length]);
  const lastClicked = useRef<number | null>(null);
  const isPinned = (c: ListColumn) => (c.config as { pinned?: boolean } | undefined)?.pinned === true;
  const visible = useMemo(() => {
    const shown = columns.filter((c) => !c.hidden);
    return [...shown.filter((c) => isPinned(c)), ...shown.filter((c) => !isPinned(c))];
  }, [columns]);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [dragColId, setDragColId] = useState<string | null>(null);
  const [dropColId, setDropColId] = useState<string | null>(null);
  const widthOf = (c: ListColumn) => widths[c.id] ?? c.width ?? 170;
  const { pinnedLeft, lastPinnedId } = useMemo(() => {
    const map = new Map<string, number>();
    let x = NUM_COL_W;
    let last: string | null = null;
    for (const c of visible) {
      if (!isPinned(c)) break;
      map.set(c.id, x);
      x += widthOf(c);
      last = c.id;
    }
    return { pinnedLeft: map, lastPinnedId: last };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, widths]);
  const reorderColumn = (fromId: string, toId: string) => {
    if (!onReorderColumns || fromId === toId) return;
    const ids = columns.map((c) => c.id);
    const fromIdx = ids.indexOf(fromId);
    const toIdx = ids.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderColumns(next);
  };
  const moveVisibleColumn = (colId: string, dir: -1 | 1) => {
    const idx = visible.findIndex((c) => c.id === colId);
    const target = visible[idx + dir];
    if (!target) return;
    reorderColumn(colId, target.id);
  };
  const totalWidth = NUM_COL_W + visible.reduce((s, c) => s + widthOf(c), 0) + (onAddColumn ? ADD_W : 0);
  const [editing, setEditing] = useState<{ rowId: number; key: string; value: string } | null>(null);
  useEffect(() => {
    const c = autoRenameId ? columns.find((x) => x.id === autoRenameId) : null;
    if (c) setRenaming({ id: c.id, name: c.name });
  }, [autoRenameId, columns]);
  const editable = (c: ListColumn) => !!onEditCell && ["text", "number", "url", "email", "phone", "boolean"].includes(c.type) && (!canEditColumn || canEditColumn(c));
  const startEdit = (r: ListRow, c: ListColumn) => {
    if (!editable(c)) return;
    const v = r.data?.[c.key];
    setEditing({ rowId: r.id, key: c.key, value: v == null ? "" : String(v) });
  };
  const commitEdit = (save: boolean) => {
    if (!editing) return;
    const r = rows.find((x) => x.id === editing.rowId);
    const c = columns.find((x) => x.key === editing.key);
    const before = r?.data?.[editing.key];
    if (save && r && c && editing.value !== (before == null ? "" : String(before))) onEditCell?.(r, c, editing.value);
    setEditing(null);
  };
  const hasRunnable = visible.some(canRunColumnDirectly);
  const hasBulkRunnable = visible.some((col) => canRunColumnDirectly(col) && !isHttpWriteColumn(col) && !isNativeTableWriteColumn(col) && col.config.kind !== "table_route");
  const headerH = HEAD_H + (hasRunnable ? STATS_H : 0);
  const total = totalRows ?? 0;
  const activeSorts = useMemo(() => sorts ?? [], [sorts]);
  const rankingMode = Boolean(showRanks && activeSorts.length > 0);
  const sortIndexByKey = useMemo(() => {
    const map = new Map<string, { index: number; direction: TableSort["direction"] }>();
    activeSorts.forEach((s, i) => map.set(s.key, { index: i, direction: s.direction }));
    return map;
  }, [activeSorts]);

  const virt = useVirtualizer({
    count: rows.length + (hasMore ? 1 : 0),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  });
  const items = virt.getVirtualItems();
  const lastIndex = items.length ? items[items.length - 1].index : -1;
  useEffect(() => {
    if (hasMore && !loadingMore && lastIndex >= rows.length - 1) onLoadMore();
  }, [lastIndex, hasMore, loadingMore, rows.length, onLoadMore]);

  const startResize = (e: React.PointerEvent, col: ListColumn) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX, startW = widthOf(col);
    let w = startW;
    const move = (ev: PointerEvent) => {
      // Pointer coordinates can be fractional, but saved widths are integers.
      const nextWidth = Math.round(startW + ev.clientX - startX);
      w = Math.max(80, Math.min(640, nextWidth));
      setWidths((p) => ({ ...p, [col.id]: w }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (w !== startW) onResize(col, w);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const sel = (r: ListRow, i: number) => isRowSelected(selection, r.id, i);
  const toggle = (id: number, shift: boolean, index: number) => {
    if (selection.mode === "all") {
      const except = new Set(selection.except);
      if (except.has(id)) except.delete(id); else except.add(id);
      onSelectionChange({ ...selection, except });
      return;
    }
    const next = new Set(selection.ids);
    if (shift && lastClicked.current != null) {
      const [a, b] = [Math.min(lastClicked.current, index), Math.max(lastClicked.current, index)];
      for (let i = a; i <= b; i++) next.add(rows[i].id);
    } else if (next.has(id)) next.delete(id);
    else next.add(id);
    lastClicked.current = index;
    onSelectionChange({ mode: "ids", ids: next });
  };
  const [firstN, setFirstN] = useState("100");
  const [selMenu, setSelMenu] = useState(false);
  const headState: boolean | "indeterminate" = selectedCount === 0 ? false
    : (selection.mode === "all" && selection.limit == null && selection.except.size === 0) ? true : "indeterminate";

  const commitRename = () => {
    if (!renaming) return;
    const col = columns.find((c) => c.id === renaming.id);
    const name = renaming.name.trim();
    if (col && name && name !== col.name) onRenameColumn?.(col, name);
    setRenaming(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!activeCell || renaming || editing) return;
    if (e.key === "Enter") { const r = rows.find((x) => x.id === activeCell.rowId); const c = visible.find((x) => x.key === activeCell.key); if (r && c && editable(c)) { e.preventDefault(); startEdit(r, c); } return; }
    const ri = rows.findIndex((r) => r.id === activeCell.rowId);
    const ci = visible.findIndex((c) => c.key === activeCell.key);
    let nr = ri, nc = ci;
    if (e.key === "ArrowDown") nr = Math.min(rows.length - 1, ri + 1);
    else if (e.key === "ArrowUp") nr = Math.max(0, ri - 1);
    else if (e.key === "ArrowRight") nc = Math.min(visible.length - 1, ci + 1);
    else if (e.key === "ArrowLeft") nc = Math.max(0, ci - 1);
    else if (e.key === "Escape") { onActiveCell(null); return; }
    else return;
    e.preventDefault();
    onActiveCell({ rowId: rows[nr].id, key: visible[nc].key });
    virt.scrollToIndex(nr, { align: "auto" });
  };

  // One "Add column" menu: enrichments first (they fill themselves in), then columns you fill in.
  const addMenu = (trigger: ReactNode) => !onAddColumn ? null : (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Enrichments</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onAddColumn("enrichment")}><Zap className="mr-2 h-4 w-4" /> Enrichment…<span className="ml-auto text-xs text-muted-foreground">All</span></DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Waves className="mr-2 h-4 w-4" /> Waterfall</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onClick={() => onAddColumn("email")}>Work email</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAddColumn("phone")}>Mobile phone</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onClick={() => onAddColumn("ai")}><Sparkles className="mr-2 h-4 w-4" /> Use AI</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("web")}><Globe className="mr-2 h-4 w-4" /> Research with AI</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("classify")}><Tags className="mr-2 h-4 w-4" /> Classify with AI</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("formula")}><FunctionSquare className="mr-2 h-4 w-4" /> Formula</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Actions</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onAddColumn("automation")}><Send className="mr-2 h-4 w-4" /> Send to automation</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("http_request")}><Globe className="mr-2 h-4 w-4" /> HTTP Request</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><GitMerge className="mr-2 h-4 w-4" /> Cross-table actions</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem onClick={() => onAddColumn("table_lookup")}>Look up rows in another table</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAddColumn("table_route")}>Send rows to another table</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Fields</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onAddColumn("text")}><Type className="mr-2 h-4 w-4" /> Text</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("number")}><Hash className="mr-2 h-4 w-4" /> Number</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("url")}><Link2 className="mr-2 h-4 w-4" /> URL</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("email_field")}><AtSign className="mr-2 h-4 w-4" /> Email</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAddColumn("boolean")}><ToggleLeft className="mr-2 h-4 w-4" /> Checkbox</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (!rows.length && !hasMore && emptyState) return <div className="grid min-w-0 flex-1 place-items-center overflow-auto px-2 py-4 sm:p-10">{emptyState}</div>;

  return (
    <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto outline-none [overflow-anchor:none]" tabIndex={0} onKeyDown={onKeyDown} role="grid" aria-rowcount={rows.length}>
      <div style={{ width: totalWidth, minWidth: "100%" }} className="text-[13px]">
        {/* Header */}
        <div className="sticky top-0 z-20 bg-background" style={{ height: headerH }}>
          <div className={cn("flex border-b", HEAD_BG)} role="row" style={{ height: HEAD_H }}>
            <div className={cn("sticky left-0 z-30 flex shrink-0 items-center gap-0.5 border-r pl-3 text-xs text-muted-foreground", HEAD_BG)} style={{ width: NUM_COL_W }}>
              <button type="button" aria-label={headState === true ? "Clear selection" : "Select all rows"}
                onClick={() => onSelectionChange(headState ? { mode: "ids", ids: new Set() } : { mode: "all", limit: null, except: new Set() })}
                className="grid h-6 w-6 place-items-center rounded hover:bg-muted">
                <span className={cn("grid h-3.5 w-3.5 place-items-center rounded-[3px] border", headState ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50 bg-background")}>
                  {headState === true ? <Check className="h-2.5 w-2.5" /> : headState === "indeterminate" ? <Minus className="h-2.5 w-2.5" /> : null}
                </span>
              </button>
              <DropdownMenu open={selMenu} onOpenChange={setSelMenu}>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="More selection options" className="grid h-6 w-4 place-items-center rounded hover:bg-muted">
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                  <DropdownMenuItem onClick={() => onSelectionChange({ mode: "all", limit: null, except: new Set() })}>
                    Select all {matchingCount != null ? nf.format(matchingCount) : ""} rows
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onSelectionChange({ mode: "ids", ids: new Set(rows.map((r) => r.id)) })}>
                    Select the {nf.format(rows.length)} loaded rows
                  </DropdownMenuItem>
                  <div className="flex items-center gap-1.5 px-2 py-1.5 text-sm" onKeyDown={(e) => e.stopPropagation()}>
                    <span>First</span>
                    <input value={firstN} onChange={(e) => setFirstN(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" aria-label="How many rows"
                      onKeyDown={(e) => { if (e.key === "Enter") { const n = Number(firstN); if (n > 0) { onSelectionChange({ mode: "all", limit: n, except: new Set() }); setSelMenu(false); } } }}
                      className="h-7 w-20 rounded-md border bg-background px-2 text-sm tabular-nums" />
                    <span>rows</span>
                    <button type="button" className="ml-auto rounded-md border px-2 py-0.5 text-xs hover:bg-muted"
                      onClick={() => { const n = Number(firstN); if (n > 0) { onSelectionChange({ mode: "all", limit: n, except: new Set() }); setSelMenu(false); } }}>Select</button>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={!selectedCount} onClick={() => onSelectionChange({ mode: "ids", ids: new Set() })}>Clear selection</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {rankingMode && (
                <span className="ml-1 inline-flex items-center gap-1 text-[11px] font-semibold tracking-tight text-foreground/80" title="Ranked order">
                  <Trophy className="h-3 w-3 text-amber-500" />
                  Rank
                </span>
              )}
            </div>
            {visible.map((c, colIdx) => {
              const Icon = TYPE_ICON[c.type] ?? Type;
              const runnable = canRunColumnDirectly(c);
              const live = isLive(runs?.[c.id]);
              const left = pinnedLeft.get(c.id);
              const pinned = left !== undefined;
              const isLastPinned = c.id === lastPinnedId;
              const sortInfo = sortIndexByKey.get(c.key);
              const sortLabels = sortDirectionLabels(c);
              return (
                <div
                  key={c.id}
                  role="columnheader"
                  aria-sort={sortInfo ? (sortInfo.direction === "asc" ? "ascending" : "descending") : "none"}
                  draggable={!!onReorderColumns && renaming?.id !== c.id}
                  onDragStart={(e) => {
                    if (!onReorderColumns) return;
                    setDragColId(c.id);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", c.id);
                  }}
                  onDragOver={(e) => {
                    if (!dragColId || dragColId === c.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dropColId !== c.id) setDropColId(c.id);
                  }}
                  onDragLeave={() => { if (dropColId === c.id) setDropColId(null); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragColId || e.dataTransfer.getData("text/plain");
                    if (from && from !== c.id) reorderColumn(from, c.id);
                    setDragColId(null);
                    setDropColId(null);
                  }}
                  onDragEnd={() => { setDragColId(null); setDropColId(null); }}
                  className={cn(
                    "group relative flex shrink-0 items-center border-r transition-colors",
                    pinned && cn("sticky z-20", HEAD_BG),
                    sortInfo && (pinned ? "bg-[color-mix(in_srgb,hsl(var(--primary))_8%,hsl(var(--background)))]" : "bg-primary/[0.06]"),
                    isLastPinned && "shadow-[2px_0_4px_-2px_rgba(0,0,0,0.16)]",
                    dragColId === c.id && "opacity-50",
                    dropColId === c.id && "border-l-2 border-l-primary",
                  )}
                  style={{ width: widthOf(c), ...(pinned ? { left } : {}) }}
                >
                  {renaming?.id === c.id ? (
                    <input autoFocus value={renaming.name} aria-label="Column name"
                      onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                      onBlur={commitRename}
                      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenaming(null); }}
                      className="mx-1.5 h-7 min-w-0 flex-1 rounded border border-primary bg-background px-2 text-[13px] font-medium outline-none" />
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" onDoubleClick={() => onRenameColumn && setRenaming({ id: c.id, name: c.name })}
                          className="flex h-full min-w-0 flex-1 items-center gap-2 px-3 text-left text-[12.5px] font-medium text-foreground/80 hover:bg-muted/70 hover:text-foreground data-[state=open]:bg-muted">
                          <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded", runnable ? "bg-primary/10 text-primary" : "text-muted-foreground")}><Icon className="h-3.5 w-3.5" /></span>
                          <span className={cn("truncate", sortInfo && "text-foreground")}>{c.name}</span>
                          {pinned && <Pin className="h-3 w-3 shrink-0 text-primary/70" aria-label="Pinned" />}
                          {signalSchedule(c.config) && (
                            <span className="ml-auto flex shrink-0 items-center gap-0.5 text-[10.5px] font-normal text-muted-foreground" title={`Re-checks every row: ${signalSchedule(c.config)!.label.toLowerCase()}`}>
                              <Repeat className="h-3 w-3" />{signalSchedule(c.config)!.short}
                            </span>
                          )}
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-60" onCloseAutoFocus={(event) => {
                        if (filterColumnKey.current !== c.key) return;
                        filterColumnKey.current = null;
                        event.preventDefault();
                        onColumnAction?.(c, "filter");
                      }}>
                        {onSortColumn && (
                          <>
                            <DropdownMenuItem onClick={() => onSortColumn(c, "desc")}>
                              <ArrowDown className="mr-2 h-4 w-4" />
                              <span className="flex-1">{sortLabels.menuDesc}</span>
                              {sortInfo?.direction === "desc" && <Check className="h-3.5 w-3.5 text-primary" />}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onSortColumn(c, "asc")}>
                              <ArrowUp className="mr-2 h-4 w-4" />
                              <span className="flex-1">{sortLabels.menuAsc}</span>
                              {sortInfo?.direction === "asc" && <Check className="h-3.5 w-3.5 text-primary" />}
                            </DropdownMenuItem>
                            {!sortInfo && activeSorts.length > 0 && activeSorts.length < 5 && (
                              <DropdownMenuItem onClick={() => onSortColumn(c, undefined, true)}>
                                <ArrowDownUp className="mr-2 h-4 w-4" /> Add as tie-breaker sort
                              </DropdownMenuItem>
                            )}
                            {sortInfo && onClearSortColumn && (
                              <DropdownMenuItem onClick={() => onClearSortColumn(c)}>
                                <X className="mr-2 h-4 w-4" /> Remove sort
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                          </>
                        )}
                        {onRenameColumn && <DropdownMenuItem onClick={() => setRenaming({ id: c.id, name: c.name })}><Pencil className="mr-2 h-4 w-4" /> Rename</DropdownMenuItem>}
                        {onPinColumn && (
                          <DropdownMenuItem onClick={() => onPinColumn(c, !pinned)}>
                            {pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                            {pinned ? "Unpin column" : "Pin column to left"}
                          </DropdownMenuItem>
                        )}
                        {onReorderColumns && (
                          <>
                            <DropdownMenuItem disabled={colIdx === 0} onClick={() => moveVisibleColumn(c.id, -1)}>
                              <ArrowLeft className="mr-2 h-4 w-4" /> Move left
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={colIdx === visible.length - 1} onClick={() => moveVisibleColumn(c.id, 1)}>
                              <ArrowRight className="mr-2 h-4 w-4" /> Move right
                            </DropdownMenuItem>
                          </>
                        )}
                        {runnable && onColumnAction && <DropdownMenuItem onClick={() => onColumnAction(c, "edit")}><Settings2 className="mr-2 h-4 w-4" /> Edit column</DropdownMenuItem>}
                        {onColumnAction && <DropdownMenuItem onClick={() => onColumnAction(c, "insert")}><ArrowLeftToLine className="mr-2 h-4 w-4 rotate-180" /> Add enrichment column</DropdownMenuItem>}
                        {live && onStopColumn && (
                          <DropdownMenuItem disabled={stoppingColumnId === c.id} onSelect={() => onStopColumn(c)}>
                            <Square className="mr-2 h-4 w-4" /> Stop run
                          </DropdownMenuItem>
                        )}
                        {runnable && onRunColumn && (!live || !onStopColumn) && (
                          <DropdownMenuSub>
                            <DropdownMenuSubTrigger><Play className="mr-2 h-4 w-4" /> Run column</DropdownMenuSubTrigger>
                            <DropdownMenuSubContent className="w-64">
                              <RunItems col={c} selectedCount={selectedCount} total={total} onRun={onRunColumn} />
                            </DropdownMenuSubContent>
                          </DropdownMenuSub>
                        )}
                        <DropdownMenuSeparator />
                        {(c.type === "signal" || signalSchedule(c.config)) && <SignalScheduleNote col={c} lastRun={runs?.[c.id]} />}
                        {c.type === "signal" && onColumnAction && <DropdownMenuItem onClick={() => onColumnAction(c, "new")}><Sparkles className="mr-2 h-4 w-4" /> Show new signals</DropdownMenuItem>}
                        {onColumnAction && <DropdownMenuItem onSelect={() => { filterColumnKey.current = c.key; }}><Filter className="mr-2 h-4 w-4" /> Filter on this column</DropdownMenuItem>}
                        {onColumnAction && <DropdownMenuItem onClick={() => onColumnAction(c, "hide")}><EyeOff className="mr-2 h-4 w-4" /> Hide column</DropdownMenuItem>}
                        {onColumnAction && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onColumnAction(c, "delete")}><Trash2 className="mr-2 h-4 w-4" /> Delete column</DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                  {onSortColumn && renaming?.id !== c.id && (
                    sortInfo ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSortColumn(c, sortInfo.direction === "asc" ? "desc" : "asc");
                        }}
                        title={`Sorted ${sortInfo.direction === "desc" ? sortLabels.desc : sortLabels.asc} · Click to flip`}
                        aria-label={`Flip sort direction for ${c.name}`}
                        className="mr-1 inline-flex h-5 shrink-0 items-center gap-0.5 rounded bg-primary/15 px-1.5 text-[10.5px] font-semibold tabular-nums text-primary transition-colors hover:bg-primary/25"
                      >
                        {activeSorts.length > 1 && <span>{sortInfo.index + 1}</span>}
                        {sortInfo.direction === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSortColumn(c, undefined, e.shiftKey);
                        }}
                        title={activeSorts.length > 0 ? `Sort by ${c.name} (Shift+click to add tie-breaker)` : `Sort by ${c.name}`}
                        aria-label={`Sort by ${c.name}`}
                        className="mr-1 grid h-5 w-5 shrink-0 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    )
                  )}
                  {live && onStopColumn && renaming?.id !== c.id && (
                    <button type="button" aria-label={`Stop run for ${c.name}`} title={`Stop run for ${c.name}`}
                      disabled={stoppingColumnId === c.id} onClick={() => onStopColumn(c)}
                      className="mr-1.5 grid h-6 w-6 shrink-0 place-items-center rounded border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
                      {stoppingColumnId === c.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Square className="h-3 w-3" />}
                    </button>
                  )}
                  {runnable && onRunColumn && (!live || !onStopColumn) && renaming?.id !== c.id && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" aria-label={`Run ${c.name}`} title={`Run ${c.name}`}
                          className={cn("mr-1.5 grid h-5 w-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-primary/10 hover:text-primary",
                            live && "text-primary")}>
                          {live ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-64">
                        <RunItems col={c} selectedCount={selectedCount} total={total} onRun={onRunColumn} />
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                  <span onPointerDown={(e) => startResize(e, c)} aria-hidden
                    className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize after:absolute after:inset-y-2.5 after:left-[3px] after:w-0.5 after:rounded after:bg-transparent hover:after:bg-primary" />
                </div>
              );
            })}
            {onAddColumn && (
              <div ref={addCellRef} role="columnheader" className="flex shrink-0 items-center" style={{ width: ADD_W }}>
                {addMenu(
                  <button type="button" className="flex h-full w-full items-center gap-1.5 px-3 text-left font-medium text-foreground/80 hover:bg-muted/60 hover:text-foreground data-[state=open]:bg-muted">
                    <Plus className="h-3.5 w-3.5" /> Add column <ChevronDown className="ml-auto h-3 w-3" />
                  </button>,
                )}
              </div>
            )}
            {/* While "Add column" is scrolled out of view, a "+" pinned to the right edge opens the same menu. */}
            {onAddColumn && addOff && (
              <div className={cn("sticky right-0 z-30 flex shrink-0 items-center border-l shadow-[-8px_0_12px_-10px_rgba(0,0,0,0.35)]", HEAD_BG)} style={{ width: 40, marginLeft: -40 }}>
                {addMenu(
                  <button type="button" aria-label="Add column" title="Add column" className="grid h-full w-full place-items-center text-foreground/80 hover:bg-muted/60 hover:text-foreground data-[state=open]:bg-muted">
                    <Plus className="h-4 w-4" />
                  </button>,
                )}
              </div>
            )}
          </div>
          {hasRunnable && (
            <div className="flex border-b bg-muted/50 text-xs text-muted-foreground" style={{ height: STATS_H }}>
              <div className="sticky left-0 z-30 flex shrink-0 items-center border-r bg-muted/50 pl-4 backdrop-blur" style={{ width: NUM_COL_W }}>%</div>
              {visible.map((c) => {
                const st = stats?.[c.id];
                const run = runs?.[c.id];
                const pct = total && st ? Math.round((st.run / total) * 100) : 0;
                const left = pinnedLeft.get(c.id);
                const pinned = left !== undefined;
                return (
                  <div key={c.id} className={cn(
                    "flex shrink-0 items-center gap-1.5 border-r px-3",
                    pinned && "sticky z-20 bg-muted/90 backdrop-blur",
                    c.id === lastPinnedId && "shadow-[2px_0_4px_-2px_rgba(0,0,0,0.16)]",
                  )} style={{ width: widthOf(c), ...(pinned ? { left } : {}) }}
                    title={RUNNABLE.includes(c.type) && st ? `${nf.format(st.run)} of ${nf.format(total)} rows run · ${nf.format(st.found)} found` : undefined}>
                    {RUNNABLE.includes(c.type) && (isLive(run)
                      ? <><Loader2 className="h-3 w-3 animate-spin text-primary" /><span className="tabular-nums">{nf.format(run!.processed)}{run!.total_estimate ? ` / ${nf.format(run!.total_estimate)}` : ""}</span></>
                      : st && st.run > 0
                        ? <><Check className={cn("h-3 w-3", pct === 100 ? "text-emerald-600" : "text-muted-foreground")} /><span className="tabular-nums">{pct}%</span></>
                        : <span className="text-muted-foreground/70">0%</span>)}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="relative" style={{ height: virt.getTotalSize() }}>
          {items.map((vi) => {
            if (vi.index >= rows.length) {
              return (
                <div key="loader" className="absolute left-0 flex items-center gap-2 px-4 text-muted-foreground" style={{ top: vi.start, height: ROW_H }}>
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading more rows…
                </div>
              );
            }
            const r = rows[vi.index];
            const isSel = sel(r, vi.index);
            const rank = vi.index + 1;
            const rankBadgeCls = rankingMode
              ? rank === 1
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-inset ring-amber-500/35 font-semibold"
                : rank === 2
                  ? "bg-slate-400/15 text-slate-700 dark:text-slate-300 ring-1 ring-inset ring-slate-400/40 font-semibold"
                  : rank === 3
                    ? "bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-1 ring-inset ring-orange-500/35 font-semibold"
                    : "text-muted-foreground font-medium"
              : "";
            const podiumAccent = rankingMode && rank <= 3
              ? rank === 1
                ? "border-l-2 border-l-amber-500"
                : rank === 2
                  ? "border-l-2 border-l-slate-400"
                  : "border-l-2 border-l-orange-400"
              : "";
            return (
              <div key={r.id} role="row" className={cn("group/row absolute left-0 flex border-b", isSel ? "bg-primary/[0.06]" : "bg-background hover:bg-muted/40")}
                style={{ top: vi.start, height: ROW_H, width: totalWidth }}>
                <div className={cn("sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r pl-[16px] text-xs text-muted-foreground tabular-nums", podiumAccent, isSel ? "bg-[color-mix(in_srgb,hsl(var(--primary))_6%,hsl(var(--background)))]" : "bg-background group-hover/row:bg-muted")} style={{ width: NUM_COL_W }}>
                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" aria-label={`Select row ${rank}`} checked={isSel}
                    onChange={(e) => toggle(r.id, (e.nativeEvent as MouseEvent).shiftKey, vi.index)} />
                  <span className="ml-1 flex min-w-0 flex-1 items-center gap-1">
                    {rankingMode && rank <= 3 ? (
                      <span className={cn("inline-flex h-5 min-w-[26px] items-center justify-center rounded-md px-1.5 text-[11px] leading-none", rankBadgeCls)} title={`Rank #${rank}`}>
                        #{rank}
                      </span>
                    ) : rankingMode ? (
                      <span className={cn("text-[11.5px]", rankBadgeCls)} title={`Rank #${rank}`}>#{rank}</span>
                    ) : (
                      rank
                    )}
                    {r.contact_id && <span title="In People" className="inline-flex"><Users className="h-3 w-3 text-emerald-600" aria-label="In People" /></span>}
                  </span>
                  {onRunRow && hasBulkRunnable && (
                    <button type="button" aria-label={`Run every enrichment for row ${vi.index + 1}`} title="Run every enrichment for this row"
                      onClick={(e) => { e.stopPropagation(); onRunRow(r); }}
                      className="mr-1.5 grid h-5 w-5 place-items-center rounded text-muted-foreground opacity-0 hover:bg-primary/10 hover:text-primary focus-visible:opacity-100 group-hover/row:opacity-100">
                      <Play className="h-3 w-3 fill-current" />
                    </button>
                  )}
                </div>
                {visible.map((c) => {
                  const active = activeCell?.rowId === r.id && activeCell.key === c.key;
                  const runnable = canRunColumnDirectly(c);
                  const left = pinnedLeft.get(c.id);
                  const pinned = left !== undefined;
                  return (
                    <div key={c.id} role="gridcell" onClick={() => onActiveCell({ rowId: r.id, key: c.key })} onDoubleClick={() => startEdit(r, c)}
                      className={cn("group/cell flex min-w-0 shrink-0 cursor-default items-center border-r px-3",
                        pinned && (isSel ? "sticky z-10 bg-[color-mix(in_srgb,hsl(var(--primary))_6%,hsl(var(--background)))]" : "sticky z-10 bg-background group-hover/row:bg-muted"),
                        c.id === lastPinnedId && "shadow-[2px_0_4px_-2px_rgba(0,0,0,0.16)]",
                        active && "bg-primary/[0.04] outline outline-2 -outline-offset-2 outline-primary")}
                      style={{ width: widthOf(c), ...(pinned ? { left } : {}) }}>
                      {editing?.rowId === r.id && editing.key === c.key ? (
                        <input autoFocus value={editing.value} aria-label={`Edit ${c.name}`}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                          onBlur={() => commitEdit(true)}
                          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitEdit(true); if (e.key === "Escape") commitEdit(false); }}
                          className="-mx-1.5 h-7 w-[calc(100%+12px)] rounded border border-primary bg-background px-1.5 text-[13px] outline-none" />
                      ) : <Cell col={c} rowId={r.id} data={r.data} value={r.data?.[c.key]} meta={r.cell_meta?.[c.key] as Meta | undefined} pending={runnable && isPending(runs?.[c.id], r, c.key, isHttpRequestColumn(c))} active={active}
                        onRun={runnable && onRunCell ? () => onRunCell(c, r) : undefined}
                        onDecideSignalRow={onDecideSignalRow ? (decision) => onDecideSignalRow(r.id, decision) : undefined} />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
