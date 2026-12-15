import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { STEP_META } from "@/components/workflows/steps";
import { useWorkflowResults, type ResultsRunStep, type WfGraph, type WfNode, type WorkflowRun } from "@/hooks/useWorkflows";

const PAGE = 50;

const RUN_LABEL: Record<WorkflowRun["status"], { label: string; cls: string }> = {
  queued: { label: "Queued", cls: "text-muted-foreground" },
  running: { label: "Running", cls: "text-primary" },
  waiting: { label: "Waiting", cls: "text-amber-600" },
  done: { label: "Done", cls: "text-emerald-600" },
  failed: { label: "Failed", cls: "text-destructive" },
  cancelled: { label: "Cancelled", cls: "text-muted-foreground" },
};

type Cell = { text: string; tone: "ok" | "muted" | "skip" | "wait" | "fail" | "run" };

/** The steps in the order a run meets them: breadth-first from the trigger, then any stray ones by position. */
function orderedSteps(graph: WfGraph): WfNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out: WfNode[] = [];
  const seen = new Set<string>();
  const trigger = graph.nodes.find((n) => n.type === "trigger");
  const queue = trigger ? [trigger.id] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = byId.get(id);
    if (n && n.type !== "trigger") out.push(n);
    const next = graph.edges.filter((e) => e.source === id).map((e) => e.target);
    next.sort((a, b) => (byId.get(a)?.position.x ?? 0) - (byId.get(b)?.position.x ?? 0));
    queue.push(...next);
  }
  for (const n of [...graph.nodes].sort((a, b) => a.position.y - b.position.y)) if (!seen.has(n.id) && n.type !== "trigger") out.push(n);
  return out;
}

/** Ancestors of every node, to tell "a condition upstream sent the run the other way" from "not reached". */
function ancestors(graph: WfGraph): Map<string, Set<string>> {
  const parents = new Map<string, string[]>();
  for (const e of graph.edges) parents.set(e.target, [...(parents.get(e.target) ?? []), e.source]);
  const memo = new Map<string, Set<string>>();
  const walk = (id: string, stack = new Set<string>()): Set<string> => {
    if (memo.has(id)) return memo.get(id)!;
    const out = new Set<string>();
    if (stack.has(id)) return out;
    stack.add(id);
    for (const p of parents.get(id) ?? []) { out.add(p); for (const a of walk(p, stack)) out.add(a); }
    memo.set(id, out);
    return out;
  };
  for (const n of graph.nodes) walk(n.id);
  return memo;
}

const short = (v: unknown, max = 80): string => {
  if (v == null || v === "") return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string" || typeof v === "number") return String(v).replace(/\s+/g, " ").slice(0, max);
  if (Array.isArray(v)) return v.map((x) => short(x, 30)).filter(Boolean).join(", ").slice(0, max);
  return JSON.stringify(v).slice(0, max);
};

/** One step's result, in a few words. */
function summarizeOutput(node: WfNode | undefined, out: Record<string, unknown> | null): string {
  if (!out) return "Done";
  if (node?.type === "condition") return out.result ? "Yes" : "No";
  if (node?.type === "enroll_campaign" || node?.type === "enroll_sequence") return out.enrolled === false ? short(out.reason) || "Not enrolled" : "Enrolled";
  if (node?.type === "send_dm") return out.sent ? "DM sent" : short(out.detail ?? out.status) || "Not sent";
  if (node?.type === "reply_to_comment") return out.replied ? "Replied" : short(out.detail ?? out.status) || "No reply";
  if (node?.type === "waterfall") return short(out.value) || "Not found";
  if (node?.type === "find_or_create_contact") return short(out.status) || "Matched";
  if ("value" in out) return short(out.value) || "Empty";
  if ("found" in out && out.found === false) return "Not found";
  return short(out.reason ?? out.status ?? out.detail) || "Done";
}

function cellFor(run: WorkflowRun, node: WfNode, rec: ResultsRunStep | undefined, conditionRan: boolean, firstUnreached: boolean): Cell {
  if (rec) {
    const out = (rec.output && typeof rec.output === "object" ? rec.output : null) as Record<string, unknown> | null;
    if (rec.status === "failed") return { text: rec.error || "Failed", tone: "fail" };
    if (rec.status === "waiting") return { text: out?.pending ? "Waiting for your agent" : "Waiting", tone: "wait" };
    if (rec.status === "skipped") return { text: short(out?.reason) || "Skipped", tone: "skip" };
    return { text: summarizeOutput(node, out), tone: "ok" };
  }
  if (["queued", "running"].includes(run.status)) return firstUnreached ? { text: "Running…", tone: "run" } : { text: "–", tone: "muted" };
  if (run.status === "waiting") return { text: "–", tone: "muted" };
  // Finished without reaching this step: a condition upstream sent the run the other way.
  if (run.status === "done" && conditionRan) return { text: "Condition not met", tone: "skip" };
  return { text: "–", tone: "muted" };
}

const TONE: Record<Cell["tone"], string> = {
  ok: "text-foreground",
  muted: "text-muted-foreground/60",
  skip: "italic text-muted-foreground",
  wait: "text-amber-600",
  fail: "text-destructive",
  run: "text-primary",
};

/** Who a run is for, in words: shared with the Runs list. */
export const runPerson = (r: Pick<WorkflowRun, "input">) => {
  const i = (r.input ?? {}) as Record<string, unknown>;
  // Table and comment triggers carry the person in input.row; contact triggers at the top level.
  const row = (i.row ?? {}) as Record<string, unknown>;
  const name = (o: Record<string, unknown>) => o.contact_label ?? o.full_name ?? o.name
    ?? ([o.first_name, o.last_name].filter(Boolean).join(" ") || undefined) ?? o.email ?? o.company_name ?? o.company;
  return String(name(i) ?? name(row) ?? i.contact_id ?? "").slice(0, 60) || "No input";
};

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * Results: the Clay-style grid of a workflow. One row per run (who entered, status), one column per
 * step, each cell that step's result for that run. Skipped and untaken-branch steps read
 * "Condition not met" in grey italic, like a table's run rules.
 */
export function WorkflowResults({ workflowId, graph, workflowName, onOpenRun }: {
  workflowId: string;
  graph: WfGraph;
  workflowName: string;
  onOpenRun: (runId: string) => void;
}) {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<WorkflowRun["status"] | "all">("all");
  const { data, isLoading, isFetching } = useWorkflowResults(workflowId, { page, pageSize: PAGE, status });
  const steps = useMemo(() => orderedSteps(graph), [graph]);
  const anc = useMemo(() => ancestors(graph), [graph]);
  const conditionIds = useMemo(() => new Set(graph.nodes.filter((n) => n.type === "condition").map((n) => n.id)), [graph]);

  const rows = useMemo(() => {
    const byRun = new Map<string, Map<string, ResultsRunStep>>();
    for (const s of data?.steps ?? []) {
      const m = byRun.get(s.run_id) ?? new Map<string, ResultsRunStep>();
      m.set(s.node_id, s); // ordered by id: the latest record of a step wins
      byRun.set(s.run_id, m);
    }
    return (data?.runs ?? []).map((run) => {
      const recs = byRun.get(run.id) ?? new Map<string, ResultsRunStep>();
      let firstUnreached = true;
      const cells = steps.map((n) => {
        const rec = recs.get(n.id);
        const conditionRan = [...(anc.get(n.id) ?? [])].some((a) => conditionIds.has(a) && recs.has(a));
        const c = cellFor(run, n, rec, conditionRan, !rec && firstUnreached);
        if (!rec) firstUnreached = false;
        return c;
      });
      return { run, cells };
    });
  }, [data, steps, anc, conditionIds]);

  const exportCsv = () => {
    const head = ["Person", "Status", "Started", ...steps.map((n) => n.label || STEP_META[n.type].label)];
    const lines = [head, ...rows.map(({ run, cells }) => [runPerson(run), RUN_LABEL[run.status].label, run.created_at, ...cells.map((c) => c.text)])];
    const blob = new Blob([lines.map((l) => l.map((x) => csvCell(String(x))).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${workflowName.replace(/[^\w-]+/g, "-").toLowerCase() || "workflow"}-results.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Select value={status} onValueChange={(v) => { setStatus(v as typeof status); setPage(0); }}>
          <SelectTrigger className="h-8 w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All runs</SelectItem>
            {(Object.keys(RUN_LABEL) as WorkflowRun["status"][]).map((k) => <SelectItem key={k} value={k}>{RUN_LABEL[k].label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-8" onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> Export CSV</Button>
        <span className="text-xs text-muted-foreground">One row per person who entered. One column per step.</span>
        {isFetching && !isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        <span className="flex-1" />
        <span className="text-xs tabular-nums text-muted-foreground">{rows.length ? `${page * PAGE + 1}–${page * PAGE + rows.length}` : "0"} runs</span>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Newer runs" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Older runs" disabled={!data?.hasMore} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {isLoading ? <Loader2 className="m-6 h-4 w-4 animate-spin text-muted-foreground" />
          : !rows.length ? <p className="p-8 text-center text-sm text-muted-foreground">{status === "all" ? "No runs yet. Press Test to try the workflow on one contact, or send rows from a table." : "No runs with that status."}</p>
          : (
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-muted/60 text-left text-xs text-muted-foreground backdrop-blur">
                <tr className="[&>th]:whitespace-nowrap [&>th]:border-b [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                  <th className="sticky left-0 z-10 min-w-[220px] bg-muted/80 backdrop-blur">Person</th>
                  <th className="min-w-[90px]">Status</th>
                  {steps.map((n) => {
                    const m = STEP_META[n.type];
                    return (
                      <th key={n.id} className="min-w-[180px] max-w-[260px]">
                        <span className="flex items-center gap-1.5"><span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded", m.tone)}><m.icon className="h-3 w-3" /></span><span className="truncate">{n.label || m.label}</span></span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ run, cells }) => (
                  <tr key={run.id} className="group [&>td]:border-b [&>td]:px-3 [&>td]:py-2 hover:bg-muted/30">
                    <td className="sticky left-0 bg-background group-hover:bg-muted/30">
                      <button type="button" onClick={() => onOpenRun(run.id)} className="block max-w-[260px] truncate text-left font-medium hover:underline" title="Open this run's details">{runPerson(run)}</button>
                      <span className="block text-xs text-muted-foreground">{run.is_test ? "Test" : `v${run.version}`} · {formatDistanceToNow(new Date(run.created_at), { addSuffix: true })}</span>
                    </td>
                    <td className={cn("whitespace-nowrap text-xs", RUN_LABEL[run.status].cls)}>{RUN_LABEL[run.status].label}</td>
                    {cells.map((c, i) => (
                      <td key={steps[i].id} className={cn("max-w-[260px] truncate text-[13px]", TONE[c.tone])} title={c.text}>{c.text}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </div>
  );
}
