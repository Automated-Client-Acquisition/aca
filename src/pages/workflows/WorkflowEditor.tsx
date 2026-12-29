import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, applyNodeChanges,
  type Connection, type Edge as RFEdge, type EdgeChange, type Node as RFNode, type NodeChange, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { formatDistanceToNow } from "date-fns";
import { AlertCircle, ArrowDownToLine, Bot, Check, CheckCircle2, CircleDashed, ClipboardPaste, Clock, Copy, CornerDownRight, GitBranch, History, Loader2, MoreHorizontal, Move, Pause, Play, Plus, Rocket, Search, Trash2, Undo2, Workflow as WorkflowIcon, X, XCircle } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { StepConfigPanel } from "@/components/workflows/StepConfigPanel";
import { WorkflowResults, runPerson } from "@/components/workflows/WorkflowResults";
import { STEP_META, defaultConfig, isBranchingStep, summarize, variablesFor } from "@/components/workflows/steps";
import {
  collectSubtree, copySubgraph, deleteBranch, deleteSingleStep, moveSubgraph, pasteSubgraph,
  readWorkflowClipboard, writeWorkflowClipboard, type WorkflowClipboard,
} from "@/components/workflows/branchOps";
import { useAiAgents } from "@/hooks/useAiAgents";
import { useAgentProfiles } from "@/hooks/useAgentProfiles";
import type { TaskStatus } from "@/hooks/useAgentEngine";
import { ConnectAgent } from "@/components/agents/YourAgent";
import { useLeadLists } from "@/hooks/useLeadLists";
import { useCommenters, useCommentWatcherKeywords } from "@/hooks/useCommentWatcher";
import {
  newNodeId, replyAgentOf, useAutomationOptions, useCancelWorkflowRun, useContactSearch, useLiveGraph, usePublishWorkflow, useStartWorkflowRun,
  useTestWorkflowStep, useUpdateWorkflow, useWorkflow, useWorkflowRuns, useWorkflowRunSteps, useWorkflowSequenceOptions,
  type StepTestResult, type StepType, type WfGraph, type WfNode, type WorkflowRun,
} from "@/hooks/useWorkflows";

const ADDABLE: StepType[] = [
  "agent", "ai", "waterfall", "company_signals", "company_investors", "vc_portfolio",
  "condition", "linkedin_if_open_profile", "linkedin_if_connected", "delay",
  "find_or_create_contact", "update_contact", "add_to_table",
  "linkedin_visit", "linkedin_like_post", "linkedin_comment_post", "linkedin_connect", "linkedin_message", "linkedin_accept_request", "linkedin_decline_request",
  "send_email", "instagram_dm", "whatsapp_message", "enroll_sequence", "enroll_campaign", "reply_to_comment", "send_dm",
  "slack", "http",
];
const GROUPS = ["Outreach", "Logic", "AI", "Data", "Contacts", "Send"] as const;

type StepStatus = "done" | "failed" | "skipped" | "waiting" | "preview" | null;
/** Who answers replies for an outreach step: shown on the node so it's visible on the graph. */
type RepliesChip = { on: boolean; label: string } | null;
type MovingState = { rootId: string; kind: "step" | "branch"; count: number; label: string; ids: Set<string> };
type RouteTarget = { id: string; label: string; type: StepType };
type StepData = {
  node: WfNode; summary: string; selected: boolean; branchSize: number;
  clipboard: WorkflowClipboard | null; moving: MovingState | null;
  routeTargets: RouteTarget[];
  onAdd: (source: string, handle: "yes" | "no" | null, type: StepType) => void;
  onRouteTo: (source: string, handle: "yes" | "no" | null, targetId: string) => void;
  onPaste: (source: string, handle: "yes" | "no" | null) => void;
  onPlaceMove: (source: string, handle: "yes" | "no" | null) => void;
  onCopy: (id: string, kind: "step" | "branch") => void;
  onStartMove: (id: string, kind: "step" | "branch") => void;
  onDelete: (id: string, kind: "step" | "branch") => void;
  onTest: (id: string) => void; testing: boolean; status: StepStatus; replies: RepliesChip; onSelect: (id: string) => void;
};
const STATUS_DOT: Record<Exclude<StepStatus, null>, { cls: string; label: string }> = {
  done: { cls: "bg-emerald-500", label: "Done" }, failed: { cls: "bg-destructive", label: "Failed" }, skipped: { cls: "bg-muted-foreground/60", label: "Skipped" },
  waiting: { cls: "bg-amber-500", label: "Waiting" }, preview: { cls: "bg-sky-500", label: "Preview" },
};

function AddMenu({
  onPick, onPaste, onPlaceMove, onRouteTo, routeTargets, clipboard, moveMode, disabled, label,
}: {
  onPick: (t: StepType) => void;
  onPaste?: () => void;
  onPlaceMove?: () => void;
  onRouteTo?: (targetId: string) => void;
  routeTargets?: RouteTarget[];
  clipboard: WorkflowClipboard | null;
  moveMode: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const [query, setQuery] = useState("");
  if (moveMode) {
    if (disabled) return null;
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onPlaceMove?.(); }}
        className="nodrag flex h-6 items-center gap-1 whitespace-nowrap rounded-full border border-primary bg-primary px-2 text-[11px] font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
        title="Move here"
      >
        <ArrowDownToLine className="h-3 w-3" /> Move here
      </button>
    );
  }
  const q = query.trim().toLowerCase();
  const visibleGroups = GROUPS.map((g) => ({
    g,
    items: ADDABLE.filter((t) => {
      const m = STEP_META[t];
      if (m.group !== g) return false;
      if (!q) return true;
      return m.label.toLowerCase().includes(q) || m.d.toLowerCase().includes(q) || g.toLowerCase().includes(q);
    }),
  })).filter((x) => x.items.length > 0);

  return (
    <DropdownMenu onOpenChange={(open) => { if (!open) setQuery(""); }}>
      <DropdownMenuTrigger asChild>
        <button type="button" className="nodrag grid h-6 w-6 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm hover:border-primary hover:text-primary" aria-label={label ?? "Add a step"} title={label ?? "Add a step"}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" collisionPadding={8} className="w-72 max-h-[min(460px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto p-0">
        <div className="sticky top-0 z-10 border-b bg-popover p-2" onKeyDown={(e) => e.stopPropagation()}>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search steps (e.g. LinkedIn, email, wait)…"
              className="h-7 pl-7 text-xs"
            />
          </div>
        </div>
        <div className="p-1">
          {!q && clipboard && onPaste && (
            <>
              <DropdownMenuItem onClick={onPaste} className="gap-2 bg-primary/[0.04] focus:bg-primary/10">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-primary/15 text-primary">
                  <ClipboardPaste className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    Paste {clipboard.kind === "branch" ? `branch (${clipboard.nodes.length} steps)` : "step"}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{clipboard.rootLabel}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {!q && onRouteTo && routeTargets && routeTargets.length > 0 && (
            <>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-amber-500/15 text-amber-600">
                    <CornerDownRight className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">Route to existing step</span>
                    <span className="block truncate text-xs text-muted-foreground">Jump into another branch</span>
                  </span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-60 max-h-72 overflow-y-auto">
                  {routeTargets.map((rt) => {
                    const m = STEP_META[rt.type];
                    return (
                      <DropdownMenuItem key={rt.id} onClick={() => onRouteTo(rt.id)} className="gap-2">
                        <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded", m.tone)}><m.icon className="h-3 w-3" /></span>
                        <span className="truncate text-sm">{rt.label}</span>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
            </>
          )}
          {visibleGroups.map(({ g, items }, gi) => (
            <div key={g}>
              {gi > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{g}</DropdownMenuLabel>
              {items.map((t) => {
                const m = STEP_META[t];
                return (
                  <DropdownMenuItem key={t} onClick={() => onPick(t)} className="gap-2">
                    <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded", m.tone)}><m.icon className="h-3.5 w-3.5" /></span>
                    <span><span className="block text-sm">{m.label}</span><span className="block text-xs text-muted-foreground">{m.d}</span></span>
                  </DropdownMenuItem>
                );
              })}
            </div>
          ))}
          {visibleGroups.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">No matching steps.</p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const StepNode = memo(({ data }: NodeProps<RFNode<StepData>>) => {
  const {
    node, summary, selected, branchSize, clipboard, moving, routeTargets,
    onAdd, onRouteTo, onPaste, onPlaceMove, onCopy, onStartMove, onDelete, onTest, testing, status, replies, onSelect,
  } = data;
  const m = STEP_META[node.type];
  const isCond = isBranchingStep(node.type);
  const isBeingMoved = !!moving?.ids.has(node.id);
  const hasBranch = branchSize > 1;
  return (
    <div className={cn(
      "w-[260px] rounded-xl border bg-card shadow-sm transition-opacity",
      isBeingMoved
        ? "border-dashed border-primary opacity-60 ring-2 ring-primary/30"
        : selected
          ? "border-primary ring-2 ring-primary/20"
          : "hover:border-foreground/30",
    )}>
      {node.type !== "trigger" && <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-muted-foreground !bg-background" />}
      <div className="flex items-start gap-2.5 p-3">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", m.tone)}><m.icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{m.label}</span>
          <span className="block truncate text-sm font-medium">{node.type === "trigger" ? "Trigger" : node.label}</span>
          <span className="block truncate text-xs text-muted-foreground">{summary}</span>
          {replies && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(node.id); }}
              title={replies.on ? "Who answers their replies: click to change" : "No agent answers their replies: click to pick one"}
              className={cn("nodrag mt-1.5 flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px]",
                replies.on ? "bg-violet-500/10 text-violet-700 hover:bg-violet-500/15 dark:text-violet-300" : "border border-dashed text-muted-foreground hover:border-foreground/40 hover:text-foreground")}>
              {replies.on ? <Bot className="h-3 w-3 shrink-0" /> : <Plus className="h-3 w-3 shrink-0" />}
              <span className="truncate">{replies.on ? `Replies → ${replies.label}` : "Agent answers replies"}</span>
            </button>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          {status && <span className="flex items-center gap-1 text-[10px] text-muted-foreground" title={STATUS_DOT[status].label}><span className={cn("h-2 w-2 rounded-full", STATUS_DOT[status].cls)} />{STATUS_DOT[status].label}</span>}
          {node.type !== "trigger" && (
            <span className="flex items-center gap-1">
              <button type="button" onClick={(e) => { e.stopPropagation(); onTest(node.id); }} disabled={testing}
                className="nodrag flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-60" title="Test this step">
                {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-2.5 w-2.5 fill-current" />} Test
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    className="nodrag grid h-5 w-5 place-items-center rounded border border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground"
                    aria-label="Step actions"
                    title="Copy, move, or delete"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem onClick={() => onCopy(node.id, "step")} className="gap-2">
                    <Copy className="h-3.5 w-3.5" /> Copy step
                  </DropdownMenuItem>
                  {hasBranch && (
                    <DropdownMenuItem onClick={() => onCopy(node.id, "branch")} className="gap-2">
                      <GitBranch className="h-3.5 w-3.5" /> Copy branch ({branchSize} steps)
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onStartMove(node.id, "step")} className="gap-2">
                    <Move className="h-3.5 w-3.5" /> Move step
                  </DropdownMenuItem>
                  {hasBranch && (
                    <DropdownMenuItem onClick={() => onStartMove(node.id, "branch")} className="gap-2">
                      <GitBranch className="h-3.5 w-3.5" /> Move branch ({branchSize} steps)
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onDelete(node.id, "step")} className="gap-2 text-destructive focus:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" /> Delete step
                  </DropdownMenuItem>
                  {hasBranch && (
                    <DropdownMenuItem onClick={() => onDelete(node.id, "branch")} className="gap-2 text-destructive focus:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" /> Delete branch ({branchSize} steps)
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          )}
        </span>
      </div>
      {isCond ? (
        <>
          <div className="grid grid-cols-2 rounded-b-xl border-t bg-muted/20 text-center text-[10px] font-medium">
            <span className="py-1.5 text-emerald-600">yes</span>
            <span className="border-l py-1.5 text-rose-600">no</span>
          </div>
          <Handle id="yes" type="source" position={Position.Bottom} style={{ left: "25%" }} className="!h-2.5 !w-2.5 !border-emerald-600 !bg-emerald-500" />
          <Handle id="no" type="source" position={Position.Bottom} style={{ left: "75%" }} className="!h-2.5 !w-2.5 !border-rose-600 !bg-rose-500" />
          <div className="absolute -bottom-8 left-[25%] -translate-x-1/2">
            <AddMenu
              label="Add a step on yes"
              clipboard={clipboard}
              moveMode={!!moving}
              disabled={isBeingMoved}
              routeTargets={routeTargets}
              onPick={(t) => onAdd(node.id, "yes", t)}
              onRouteTo={(tid) => onRouteTo(node.id, "yes", tid)}
              onPaste={() => onPaste(node.id, "yes")}
              onPlaceMove={() => onPlaceMove(node.id, "yes")}
            />
          </div>
          <div className="absolute -bottom-8 left-[75%] -translate-x-1/2">
            <AddMenu
              label="Add a step on no"
              clipboard={clipboard}
              moveMode={!!moving}
              disabled={isBeingMoved}
              routeTargets={routeTargets}
              onPick={(t) => onAdd(node.id, "no", t)}
              onRouteTo={(tid) => onRouteTo(node.id, "no", tid)}
              onPaste={() => onPaste(node.id, "no")}
              onPlaceMove={() => onPlaceMove(node.id, "no")}
            />
          </div>
        </>
      ) : (
        <>
          <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-muted-foreground !bg-background" />
          <div className="absolute -bottom-8 left-1/2 -translate-x-1/2">
            <AddMenu
              clipboard={clipboard}
              moveMode={!!moving}
              disabled={isBeingMoved}
              routeTargets={routeTargets}
              onPick={(t) => onAdd(node.id, null, t)}
              onRouteTo={(tid) => onRouteTo(node.id, null, tid)}
              onPaste={() => onPaste(node.id, null)}
              onPlaceMove={() => onPlaceMove(node.id, null)}
            />
          </div>
        </>
      )}
    </div>
  );
});
StepNode.displayName = "StepNode";
const NODE_TYPES = { step: StepNode };

const RUN_STATUS: Record<string, { label: string; cls: string; icon: typeof Check }> = {
  queued: { label: "Queued", cls: "text-muted-foreground", icon: CircleDashed },
  running: { label: "Running", cls: "text-primary", icon: Loader2 },
  waiting: { label: "Waiting", cls: "text-amber-600", icon: Clock },
  done: { label: "Done", cls: "text-emerald-600", icon: CheckCircle2 },
  failed: { label: "Failed", cls: "text-destructive", icon: XCircle },
  cancelled: { label: "Cancelled", cls: "text-muted-foreground", icon: X },
};

function Json({ value }: { value: unknown }) {
  if (value == null) return null;
  return <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/60 p-2 font-mono text-[11px]">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>;
}

function RunsView({ workflowId, selected, onSelect }: { workflowId: string; selected: string | null; onSelect: (id: string | null) => void }) {
  const { data: runs, isLoading } = useWorkflowRuns(workflowId);
  const run = runs?.find((r) => r.id === selected) ?? null;
  const live = !!run && ["queued", "running", "waiting"].includes(run.status);
  const { data: steps } = useWorkflowRunSteps(selected, live);
  const onAgent = (steps ?? []).some((s) => s.status === "waiting" && (s.output as { pending?: boolean } | null)?.pending);
  const cancel = useCancelWorkflowRun(workflowId);
  const [filter, setFilter] = useState<"all" | "failed" | "test">("all");
  const shown = (runs ?? []).filter((r) => filter === "all" || (filter === "failed" ? r.status === "failed" : r.is_test));
  const who = (r: WorkflowRun) => runPerson(r).slice(0, 40);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[360px] shrink-0 flex-col border-r">
        <div className="flex gap-1 border-b p-2 text-xs">
          {(["all", "failed", "test"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded px-2 py-1 capitalize", filter === f ? "bg-muted font-medium" : "text-muted-foreground")}>{f === "test" ? "Tests" : f}</button>
          ))}
          <span className="ml-auto self-center text-muted-foreground">{runs?.length ?? 0} runs</span>
        </div>
        <div className="flex-1 overflow-auto">
          {isLoading && <Loader2 className="m-4 h-4 w-4 animate-spin text-muted-foreground" />}
          {!isLoading && !shown.length && <p className="p-6 text-center text-sm text-muted-foreground">No runs yet. Press Test to try the workflow on one contact.</p>}
          {shown.map((r) => {
            const s = RUN_STATUS[r.status];
            return (
              <button key={r.id} type="button" onClick={() => onSelect(r.id)} className={cn("flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm hover:bg-muted/40", selected === r.id && "bg-muted/60")}>
                <s.icon className={cn("h-4 w-4 shrink-0", s.cls, r.status === "running" && "animate-spin")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{who(r)}</span>
                  <span className="block text-xs text-muted-foreground">{r.is_test ? "Test" : `v${r.version}`} · {r.trigger_type.replace(/_/g, " ")} · {r.steps_done} steps</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-auto p-4">
        {!run ? <p className="text-sm text-muted-foreground">Pick a run to see every step: what went in, what came out, and how long it took.</p> : (
          <div className="mx-auto max-w-2xl space-y-3">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold">{who(run)}</h3>
              <span className={cn("text-sm", RUN_STATUS[run.status].cls)}>{RUN_STATUS[run.status].label}</span>
              {run.status === "waiting" && run.resume_at && (onAgent
                ? <span className="text-xs text-muted-foreground">waiting for your agent, gives up {formatDistanceToNow(new Date(run.resume_at), { addSuffix: true })}</span>
                : <span className="text-xs text-muted-foreground">resumes {formatDistanceToNow(new Date(run.resume_at), { addSuffix: true })}</span>)}
              <span className="flex-1" />
              {live && <Button variant="outline" size="sm" className="h-7" onClick={() => cancel.mutate(run.id)}>Cancel run</Button>}
            </div>
            {run.error && <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{run.error}</p>}
            <details className="rounded-md border p-2 text-sm"><summary className="cursor-pointer text-muted-foreground">Trigger input</summary><div className="mt-2"><Json value={run.input} /></div></details>
            {(steps ?? []).map((s) => {
              const m = STEP_META[s.node_type as StepType];
              return (
                <div key={s.id} className="rounded-lg border bg-card p-3 text-sm">
                  <div className="mb-2 flex items-center gap-2">
                    {m && <span className={cn("grid h-6 w-6 place-items-center rounded", m.tone)}><m.icon className="h-3.5 w-3.5" /></span>}
                    <span className="flex-1 font-medium">{s.label}</span>
                    <span className={cn("text-xs", s.status === "failed" ? "text-destructive" : s.status === "skipped" ? "text-muted-foreground" : s.status === "waiting" ? "text-amber-600" : "text-emerald-600")}>{s.status}</span>
                    {s.ms != null && <span className="text-xs tabular-nums text-muted-foreground">{(s.ms / 1000).toFixed(1)}s</span>}
                  </div>
                  {s.error && <p className="mb-2 text-destructive">{s.error}</p>}
                  {s.status === "waiting" && (s.output as { pending?: boolean } | null)?.pending && (
                    <div className="mb-2 space-y-2 rounded-md border bg-muted/30 p-2">
                      <p className="text-xs text-muted-foreground">Queued for your agent. The run carries on as soon as one answers. No agent running? Start one:</p>
                      <ConnectAgent />
                    </div>
                  )}
                  <div className="grid gap-2 md:grid-cols-2">
                    <div><span className="text-xs text-muted-foreground">Input</span><Json value={s.input} /></div>
                    <div><span className="text-xs text-muted-foreground">Output</span><Json value={s.output} /></div>
                  </div>
                </div>
              );
            })}
            {live && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Running…</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function TestDialog({ open, onOpenChange, triggerType, sampleFields, onRun, pending, mode, watcherId }: {
  open: boolean; onOpenChange: (o: boolean) => void; triggerType: string; sampleFields: string[]; watcherId?: string;
  onRun: (input: Record<string, unknown>) => void; pending: boolean; mode: "test" | "run" | "sample";
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<{ id: string; label: string; contactId?: string | null } | null>(null);
  const [jsonText, setJsonText] = useState("");
  const { data: results, isFetching } = useContactSearch(q);
  const sampleKey = sampleFields.join(",");
  useEffect(() => {
    if (open) { setQ(""); setPicked(null); setJsonText(JSON.stringify(Object.fromEntries(sampleKey.split(",").filter(Boolean).map((f) => [f, ""])), null, 2)); }
  }, [open, sampleKey]);
  const isWebhook = triggerType === "webhook";
  const isComment = triggerType === "comment_keyword";
  const { data: commenters, isLoading: loadingCommenters } = useCommenters(watcherId, open && isComment);
  let parsed: Record<string, unknown> | null = null;
  try { parsed = isWebhook ? JSON.parse(jsonText || "{}") : null; } catch { parsed = null; }
  const canRun = isWebhook ? !!parsed : !!picked;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "test" ? "Test the draft" : mode === "sample" ? "Pick a test record" : "Run the live version"}</DialogTitle>
          <DialogDescription>{mode === "test" ? "Runs your current draft once. Steps really run: AI and enrichment spend credits, and contact, list and outreach steps change real data."
            : mode === "sample" ? "Step tests run on this record. Steps that change data only show what they would do." : "Runs the published version once on this input."}</DialogDescription>
        </DialogHeader>
        {isComment ? (
          <div className="space-y-2">
            <span className="text-sm font-medium">Someone who commented</span>
            <div className="max-h-64 overflow-auto rounded-md border">
              {loadingCommenters && <Loader2 className="m-3 h-4 w-4 animate-spin text-muted-foreground" />}
              {!loadingCommenters && !commenters?.length && <p className="p-3 text-sm text-muted-foreground">No comments caught yet. Publish, then comment your keyword on one of the watched posts.</p>}
              {commenters?.map((c) => {
                const label = `${c.commenter_name ?? "Someone"}: "${(c.comment_text ?? "").slice(0, 60)}"`;
                const on = picked?.id === c.id;
                return (
                  <button key={c.id} type="button" onClick={() => setPicked({ id: c.id, label, contactId: c.crm_contact_id })}
                    className={cn("block w-full truncate border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted", on && "bg-primary/[0.06]")}>{label}</button>
                );
              })}
            </div>
          </div>
        ) : isWebhook ? (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Webhook body (JSON)</span>
            <Textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={8} className="font-mono text-xs" />
            {!parsed && <span className="text-xs text-destructive">That's not valid JSON.</span>}
          </label>
        ) : (
          <div className="space-y-2">
            <span className="text-sm font-medium">Contact</span>
            {picked ? (
              <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"><span className="flex-1 truncate">{picked.label}</span><Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setPicked(null)} aria-label="Change contact"><X className="h-3.5 w-3.5" /></Button></div>
            ) : (
              <>
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search People by name or email" className="h-9 pl-8" />
                </label>
                <div className="max-h-56 overflow-auto rounded-md border">
                  {isFetching && <Loader2 className="m-3 h-4 w-4 animate-spin text-muted-foreground" />}
                  {!isFetching && q.trim().length >= 2 && !results?.length && <p className="p-3 text-sm text-muted-foreground">No contacts match.</p>}
                  {results?.map((c) => {
                    const label = `${c.display_name ?? "Unnamed"}${c.company ? ` · ${c.company}` : ""}${c.primary_email ? ` · ${c.primary_email}` : ""}`;
                    return <button key={c.id} type="button" onClick={() => setPicked({ id: c.id, label })} className="block w-full truncate border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted">{label}</button>;
                  })}
                </div>
              </>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" disabled={!canRun || pending} onClick={() => onRun(isWebhook ? parsed! : isComment ? { lead_id: picked!.id, contact_id: picked!.contactId ?? null, contact_label: picked!.label } : { contact_id: picked!.id, contact_label: picked!.label })}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />} {mode === "test" ? "Run test" : mode === "sample" ? "Use this record" : "Run"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Editor() {
  const { id } = useParams<{ id: string }>();
  const { data: wf, isLoading } = useWorkflow(id);
  const { data: liveGraph } = useLiveGraph(id, wf?.live_version);
  const update = useUpdateWorkflow(id);
  const publish = usePublishWorkflow(id);
  const startRun = useStartWorkflowRun(id);
  const { data: agents } = useAiAgents();
  const { leadLists } = useLeadLists();
  const { data: sequences } = useWorkflowSequenceOptions();
  const testStep = useTestWorkflowStep(id);
  const { data: runs } = useWorkflowRuns(id);
  const { data: automations } = useAutomationOptions();
  const { data: watcherKeywords } = useCommentWatcherKeywords();
  const { data: agentProfiles } = useAgentProfiles();

  const [graph, setGraph] = useState<WfGraph | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"graph" | "results" | "runs">("graph");
  const [runSel, setRunSel] = useState<string | null>(null);
  const [testMode, setTestMode] = useState<"test" | "run" | "sample" | null>(null);
  // ▶ Test on a step: a sample record, each step's last test result (fed to later steps), and the step waiting for a sample.
  const [sample, setSample] = useState<{ input: Record<string, unknown>; label: string } | null>(null);
  const [stepResults, setStepResults] = useState<Record<string, StepTestResult>>({});
  const [testingNode, setTestingNode] = useState<string | null>(null);
  const [agentStatus, setAgentStatus] = useState<TaskStatus | null>(null);
  const [pendingStep, setPendingStep] = useState<string | null>(null);
  // "Recent runs": show one run's step results on the graph.
  const [focusRun, setFocusRun] = useState<string | null>(null);
  const focused = runs?.find((r) => r.id === focusRun) ?? null;
  const { data: focusSteps } = useWorkflowRunSteps(focusRun, !!focused && ["queued", "running", "waiting"].includes(focused.status));
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const [saving, setSaving] = useState(false);
  const [clipboard, setClipboard] = useState<WorkflowClipboard | null>(() => readWorkflowClipboard());
  const [moving, setMoving] = useState<MovingState | null>(null);
  const historyRef = useRef<WfGraph[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const shiftHeldRef = useRef(false);

  useEffect(() => { if (wf && !graph) { setGraph(wf.graph); setName(wf.name); } }, [wf, graph]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "aca_workflow_clipboard_v1") setClipboard(readWorkflowClipboard());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const commit = useCallback((next: WfGraph, opts?: { skipHistory?: boolean }) => {
    setGraph((prev) => {
      if (prev && !opts?.skipHistory) {
        historyRef.current = [...historyRef.current.slice(-19), prev];
        setCanUndo(true);
      }
      return next;
    });
    setSaving(true);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => update.mutate({ graph: next }, { onSettled: () => setSaving(false) }), 700);
  }, [update]);

  const undo = useCallback(() => {
    const prev = historyRef.current.pop();
    setCanUndo(historyRef.current.length > 0);
    if (!prev) return;
    setMoving(null);
    commit(prev, { skipHistory: true });
    toast("Undone");
  }, [commit]);

  const staticLists = useMemo(() => (leadLists ?? []).filter((l: { is_smart?: boolean; source_type?: string; status?: string }) => !l.is_smart && l.source_type !== "smart" && l.source_type !== "table" && l.status !== "archived") as Array<{ id: string; name: string }>, [leadLists]);
  const allLists = useMemo(() => (leadLists ?? []).filter((l: { status?: string; source_type?: string }) => l.status !== "archived" && l.source_type !== "table") as Array<{ id: string; name: string }>, [leadLists]);
  const allTables = useMemo(() => (leadLists ?? []).filter((l: { status?: string }) => l.status !== "archived") as Array<{ id: string; name: string }>, [leadLists]);
  const names = useMemo(() => ({
    agent: (x: string) => agents?.find((a) => a.id === x)?.name,
    list: (x: string) => allLists.find((l) => l.id === x)?.name,
    table: (x: string) => allTables.find((t) => t.id === x)?.name,
    seq: (x: string) => sequences?.find((s) => s.id === x)?.name,
    camp: (x: string) => automations?.find((s) => s.id === x)?.name,
    keywords: (x: string) => watcherKeywords?.[x] || undefined,
  }), [agents, allLists, allTables, sequences, automations, watcherKeywords]);

  // The reply agent of each outreach step: the campaign's/sequence's own agent, or the DM step's setting.
  const repliesFor = useCallback((n: WfNode): RepliesChip => {
    const c = n.config ?? {};
    const profileName = (pid: string | null | undefined) => (pid ? agentProfiles?.find((p) => p.id === pid)?.name : agentProfiles?.find((p) => p.is_default)?.name) ?? "Default agent";
    if (n.type === "send_dm") return c.ai_enabled ? { on: true, label: profileName(c.agent_profile_id) } : { on: false, label: "" };
    if (n.type !== "enroll_campaign" && n.type !== "enroll_sequence") return null;
    const target = n.type === "enroll_campaign" ? automations?.find((a) => a.id === c.campaign_id) : sequences?.find((x) => x.id === c.sequence_id);
    if (!target) return null;
    const r = replyAgentOf(target);
    return !r ? { on: false, label: "" } : r.kind === "custom" ? { on: true, label: "Custom agent" } : { on: true, label: agentProfiles?.find((p) => p.id === r.id)?.name ?? "Agent" };
  }, [agentProfiles, automations, sequences]);

  const addStep = useCallback((source: string, handle: "yes" | "no" | null, type: StepType) => {
    if (!graph) return;
    const src = graph.nodes.find((n) => n.id === source)!;
    const nid = newNodeId();
    const dx = handle === "yes" ? -170 : handle === "no" ? 170 : 0;
    const node: WfNode = { id: nid, type, label: STEP_META[type].label, config: defaultConfig(type), position: { x: src.position.x + dx, y: src.position.y + 170 } };
    const outgoing = graph.edges.filter((e) => e.source === source && (handle ? e.sourceHandle === handle : true));
    // Insert between this step and what followed it: push the rest down.
    const below = new Set<string>();
    const walk = (x: string) => { for (const e of graph.edges.filter((ed) => ed.source === x)) if (!below.has(e.target)) { below.add(e.target); walk(e.target); } };
    outgoing.forEach((e) => { below.add(e.target); walk(e.target); });
    const nodes = graph.nodes.map((n) => (below.has(n.id) ? { ...n, position: { ...n.position, y: n.position.y + 170 } } : n));
    const edges = graph.edges.filter((e) => !outgoing.includes(e));
    edges.push({ id: `e_${nid}_in`, source, target: nid, sourceHandle: handle });
    for (const e of outgoing) edges.push({ id: `e_${nid}_${e.target}`, source: nid, target: e.target, sourceHandle: isBranchingStep(type) ? "yes" : null });
    commit({ nodes: [...nodes, node], edges });
    setSelected(nid);
  }, [graph, commit]);

  const runStepTest = useCallback((nodeId: string, smp = sample) => {
    if (!graph) return;
    setSelected(nodeId);
    setFocusRun(null);
    if (!smp) { setPendingStep(nodeId); setTestMode("sample"); return; }
    // The runner tests the saved draft, so flush pending edits first.
    clearTimeout(saveTimer.current);
    setTestingNode(nodeId);
    setAgentStatus(null);
    const context = Object.fromEntries(Object.entries(stepResults).filter(([, r]) => r.status !== "failed" && !r.preview).map(([k, r]) => [k, r.output]));
    update.mutate({ graph }, {
      onSuccess: () => testStep.mutate({ nodeId, input: smp.input, context, onStatus: setAgentStatus }, {
        onSuccess: (r) => setStepResults((m) => ({ ...m, [nodeId]: r })),
        onSettled: () => { setTestingNode(null); setAgentStatus(null); },
      }),
      onError: () => setTestingNode(null),
    });
  }, [graph, sample, stepResults, update, testStep]);

  // The node's reply chip selects the step and brings its "Who answers their replies" section into view.
  const selectAndShowReplies = useCallback((nid: string) => {
    setSelected(nid);
    setTimeout(() => document.getElementById("reply-agent")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  }, []);

  const nodeStatus = useCallback((nid: string): StepStatus => {
    if (focusRun) {
      const st = (focusSteps ?? []).filter((x) => x.node_id === nid).pop();
      return (st?.status as StepStatus) ?? null;
    }
    const r = stepResults[nid];
    return r ? (r.preview && r.status !== "failed" ? "preview" : r.status) : null;
  }, [focusRun, focusSteps, stepResults]);

  const copyStepOrBranch = useCallback((nodeId: string, kind: "step" | "branch") => {
    if (!graph) return;
    const clip = copySubgraph(graph, nodeId, kind);
    if (!clip) return;
    writeWorkflowClipboard(clip);
    setClipboard(clip);
    toast.success(
      clip.kind === "branch"
        ? `Copied branch (${clip.nodes.length} steps) — click any + button to paste`
        : `Copied "${clip.rootLabel}" — click any + button to paste`,
    );
  }, [graph]);

  const pasteAt = useCallback((source: string, handle: "yes" | "no" | null) => {
    if (!graph || !clipboard) return;
    const res = pasteSubgraph(graph, clipboard, source, handle);
    if (!res) return;
    commit(res.graph);
    setSelected(res.rootId);
    toast.success(
      clipboard.kind === "branch"
        ? `Pasted branch (${clipboard.nodes.length} steps)`
        : `Pasted "${clipboard.rootLabel}"`,
    );
  }, [graph, clipboard, commit]);

  const startMove = useCallback((nodeId: string, kind: "step" | "branch") => {
    if (!graph) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node || node.type === "trigger") return;
    const ids = kind === "branch" ? collectSubtree(graph, nodeId) : new Set([nodeId]);
    setMoving({ rootId: nodeId, kind: ids.size > 1 ? "branch" : "step", count: ids.size, label: node.label, ids });
  }, [graph]);

  const placeMove = useCallback((source: string, handle: "yes" | "no" | null) => {
    if (!graph || !moving) return;
    const next = moveSubgraph(graph, moving.rootId, moving.kind, source, handle);
    setMoving(null);
    if (!next) return;
    commit(next);
    setSelected(moving.rootId);
    toast.success(moving.kind === "branch" ? `Moved branch (${moving.count} steps)` : `Moved "${moving.label}"`);
  }, [graph, moving, commit]);

  const deleteStepOrBranch = useCallback((nodeId: string, kind: "step" | "branch") => {
    if (!graph) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node || node.type === "trigger") return;
    const removedIds = kind === "branch" ? collectSubtree(graph, nodeId) : new Set([nodeId]);
    const next = kind === "branch" ? deleteBranch(graph, nodeId) : deleteSingleStep(graph, nodeId);
    if (selected && removedIds.has(selected)) setSelected(null);
    if (moving && removedIds.has(moving.rootId)) setMoving(null);
    commit(next);
    toast(
      kind === "branch" && removedIds.size > 1
        ? `Deleted branch (${removedIds.size} steps)`
        : `Deleted "${node.label}"`,
      { action: { label: "Undo", onClick: undo } },
    );
  }, [graph, selected, moving, commit, undo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftHeldRef.current = true;
      if (e.key === "Escape" && moving) {
        e.preventDefault();
        setMoving(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inInput = !!target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if (inInput || tab !== "graph") return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (k === "c" && selected && graph) {
        const n = graph.nodes.find((x) => x.id === selected);
        if (n && n.type !== "trigger") {
          e.preventDefault();
          copyStepOrBranch(selected, e.shiftKey ? "branch" : "step");
        }
      } else if (k === "v" && clipboard && graph) {
        const anchor = graph.nodes.find((x) => x.id === selected) ?? graph.nodes.find((x) => x.type === "trigger");
        if (!anchor) return;
        e.preventDefault();
        let handle: "yes" | "no" | null = null;
        if (isBranchingStep(anchor.type)) {
          const hasYes = graph.edges.some((ed) => ed.source === anchor.id && ed.sourceHandle === "yes");
          const hasNo = graph.edges.some((ed) => ed.source === anchor.id && ed.sourceHandle === "no");
          handle = hasYes && !hasNo ? "no" : "yes";
        }
        pasteAt(anchor.id, handle);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") shiftHeldRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [tab, moving, selected, graph, clipboard, undo, copyStepOrBranch, pasteAt]);

  const routeToExisting = useCallback((source: string, handle: "yes" | "no" | null, targetId: string) => {
    if (!graph || source === targetId) return;
    const exists = graph.edges.some((e) => e.source === source && e.target === targetId && (e.sourceHandle ?? null) === handle);
    if (exists) { toast("Already connected to that step"); return; }
    // Replace any existing edge on this specific handle so routing is clean
    const filtered = graph.edges.filter((e) => !(e.source === source && (handle ? e.sourceHandle === handle : !e.sourceHandle)));
    filtered.push({ id: `e_${source}_${targetId}_${handle ?? "x"}`, source, target: targetId, sourceHandle: handle });
    commit({ ...graph, edges: filtered });
    const tgt = graph.nodes.find((n) => n.id === targetId);
    toast.success(`Routed to "${tgt?.label ?? "step"}"`);
  }, [graph, commit]);

  const branchSizes = useMemo(() => {
    const map = new Map<string, number>();
    if (!graph) return map;
    for (const n of graph.nodes) {
      if (n.type !== "trigger") map.set(n.id, collectSubtree(graph, n.id).size);
    }
    return map;
  }, [graph]);

  // Valid non-ancestor targets for "Route to existing step" from each node (prevents cycles).
  const routeTargetsByNode = useMemo(() => {
    const map = new Map<string, RouteTarget[]>();
    if (!graph) return map;
    const parents = new Map<string, string[]>();
    for (const e of graph.edges) parents.set(e.target, [...(parents.get(e.target) ?? []), e.source]);
    for (const n of graph.nodes) {
      const blocked = new Set<string>([n.id]);
      const stack = [n.id];
      while (stack.length) {
        const cur = stack.pop()!;
        for (const p of parents.get(cur) ?? []) if (!blocked.has(p)) { blocked.add(p); stack.push(p); }
      }
      const targets: RouteTarget[] = graph.nodes
        .filter((cand) => cand.type !== "trigger" && !blocked.has(cand.id))
        .map((cand) => ({ id: cand.id, label: cand.label || STEP_META[cand.type].label, type: cand.type }));
      map.set(n.id, targets);
    }
    return map;
  }, [graph]);

  const rfNodes: RFNode<StepData>[] = useMemo(() => (graph?.nodes ?? []).map((n) => ({
    id: n.id, type: "step", position: n.position, deletable: n.type !== "trigger",
    data: {
      node: n, summary: summarize(n, names), selected: selected === n.id, branchSize: branchSizes.get(n.id) ?? 1,
      clipboard, moving, routeTargets: routeTargetsByNode.get(n.id) ?? [],
      onAdd: addStep, onRouteTo: routeToExisting, onPaste: pasteAt, onPlaceMove: placeMove,
      onCopy: copyStepOrBranch, onStartMove: startMove, onDelete: deleteStepOrBranch,
      onTest: runStepTest, testing: testingNode === n.id, status: nodeStatus(n.id), replies: repliesFor(n), onSelect: selectAndShowReplies,
    },
  })), [graph, names, selected, branchSizes, clipboard, moving, routeTargetsByNode, addStep, routeToExisting, pasteAt, placeMove, copyStepOrBranch, startMove, deleteStepOrBranch, runStepTest, testingNode, nodeStatus, repliesFor, selectAndShowReplies]);
  const rfEdges: RFEdge[] = useMemo(() => (graph?.edges ?? []).map((e) => ({
    id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? undefined, type: "smoothstep",
    style: { strokeWidth: 1.5, stroke: e.sourceHandle === "yes" ? "#10b981" : e.sourceHandle === "no" ? "#f43f5e" : undefined },
  })), [graph]);

  const onNodesChange = useCallback((changes: NodeChange<RFNode<StepData>>[]) => {
    if (!graph) return;
    const moved = applyNodeChanges(changes, rfNodes);
    const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => (c as { id: string }).id));
    const posChanged = changes.some((c) => c.type === "position" && !(c as { dragging?: boolean }).dragging);
    if (!removed.size && !changes.some((c) => c.type === "position")) return;
    const pos = new Map(moved.map((n) => [n.id, n.position]));
    // Shift+drag moves a node's entire branch along with it.
    if (shiftHeldRef.current && !removed.size) {
      const posChanges = changes.filter((c): c is { type: "position"; id: string; position?: { x: number; y: number } } => c.type === "position" && "position" in c && !!c.position);
      if (posChanges.length === 1) {
        const ch = posChanges[0];
        const prev = graph.nodes.find((n) => n.id === ch.id);
        if (prev && ch.position) {
          const dx = ch.position.x - prev.position.x;
          const dy = ch.position.y - prev.position.y;
          if (dx !== 0 || dy !== 0) {
            const sub = collectSubtree(graph, ch.id);
            sub.delete(ch.id);
            for (const id of sub) {
              const cur = pos.get(id);
              if (cur) pos.set(id, { x: cur.x + dx, y: cur.y + dy });
            }
          }
        }
      }
    }
    let nodes = graph.nodes.filter((n) => !removed.has(n.id)).map((n) => ({ ...n, position: pos.get(n.id) ?? n.position }));
    let edges = graph.edges;
    if (removed.size) {
      // Reconnect a removed step's parent to its children so the chain stays intact.
      for (const r of removed) {
        const ins = edges.filter((e) => e.target === r), outs = edges.filter((e) => e.source === r);
        edges = edges.filter((e) => e.source !== r && e.target !== r);
        if (ins.length === 1) for (const o of outs) edges.push({ id: `e_${ins[0].source}_${o.target}`, source: ins[0].source, target: o.target, sourceHandle: ins[0].sourceHandle });
      }
      if (selected && removed.has(selected)) setSelected(null);
    }
    nodes = nodes.filter(Boolean);
    const next = { nodes, edges };
    if (removed.size || posChanged) commit(next); else setGraph(next);
  }, [graph, rfNodes, commit, selected]);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    if (!graph) return;
    const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => (c as { id: string }).id));
    if (removed.size) commit({ ...graph, edges: graph.edges.filter((e) => !removed.has(e.id)) });
  }, [graph, commit]);

  const onConnect = useCallback((c: Connection) => {
    if (!graph || !c.source || !c.target || c.source === c.target) return;
    const exists = graph.edges.some((e) => e.source === c.source && e.target === c.target && (e.sourceHandle ?? null) === (c.sourceHandle ?? null));
    if (exists) return;
    commit({ ...graph, edges: [...graph.edges, { id: `e_${c.source}_${c.target}_${c.sourceHandle ?? "x"}`, source: c.source, target: c.target, sourceHandle: (c.sourceHandle as "yes" | "no" | null) ?? null }] });
  }, [graph, commit]);

  if (isLoading || !graph || !wf) return <div className="grid h-full place-items-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const sel = graph.nodes.find((n) => n.id === selected) ?? null;
  const trigger = graph.nodes.find((n) => n.type === "trigger");
  const triggerType = trigger?.config?.trigger_type ?? "manual";
  const sampleFields = String(
    trigger?.config?.sample_fields ?? (triggerType === "webhook" ? "email, first_name, last_name, company" : ""),
  ).split(",").map((s) => s.trim()).filter(Boolean);
  const unpublished = !wf.live_version || JSON.stringify(liveGraph ?? null) !== JSON.stringify(graph);
  const webhookUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/workflow-runner?token=${wf.webhook_token}`;

  const updateNode = (patch: Partial<WfNode>) => {
    if (!sel) return;
    commit({ ...graph, nodes: graph.nodes.map((n) => (n.id === sel.id ? { ...n, ...patch } : n)) });
  };
  const deleteNode = () => sel && onNodesChange([{ type: "remove", id: sel.id }]);

  const doPublish = () => {
    clearTimeout(saveTimer.current);
    update.mutate({ graph }, {
      onSuccess: () => publish.mutate(undefined, {
        onSuccess: (r) => toast.success(`Published v${r.version}. ${triggerType === "list_member_added" ? "New list members now start runs." : triggerType === "webhook" ? "The webhook URL now starts runs." : triggerType === "comment_keyword" ? "New comments with your keywords now start runs." : triggerType === "linkedin_connection_request" ? "New incoming LinkedIn connection requests now start runs." : "Use Run, or a table's Send to automation column, to start it."}`),
      }),
    });
  };

  const run = (input: Record<string, unknown>) => {
    const mode = testMode ?? "test";
    if (mode === "sample") {
      const smp = { input, label: String(input.contact_label ?? input.email ?? "Sample record").slice(0, 60) };
      setSample(smp);
      setStepResults({});
      setTestMode(null);
      if (pendingStep) { const n = pendingStep; setPendingStep(null); runStepTest(n, smp); }
      return;
    }
    const go = () => startRun.mutate({ mode, input }, { onSuccess: (runId) => { setTestMode(null); setTab("runs"); setRunSel(runId); } });
    if (mode === "test") { clearTimeout(saveTimer.current); update.mutate({ graph }, { onSuccess: go }); } else go();
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
        <SidebarTrigger className="h-8 w-8 text-muted-foreground" />
        <Link to="/automations" className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><WorkflowIcon className="h-4 w-4" /> Automations</Link>
        <span className="text-muted-foreground/50">/</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== wf.name) update.mutate({ name: name.trim() }); }}
          className="h-8 w-64 border-transparent bg-transparent px-2 text-sm font-medium shadow-none hover:border-input focus-visible:border-input" aria-label="Workflow name" />
        <span className={cn("rounded-full px-2 py-0.5 text-xs", wf.status === "live" ? "bg-emerald-500/10 text-emerald-600" : wf.status === "paused" ? "bg-amber-500/10 text-amber-600" : "bg-muted text-muted-foreground")}>
          {wf.status === "live" ? `Live · v${wf.live_version}` : wf.status === "paused" ? `Paused · v${wf.live_version}` : "Draft"}
        </span>
        {wf.live_version != null && unpublished && <span className="text-xs text-amber-600">Unpublished changes</span>}
        <span className="text-xs text-muted-foreground">{saving ? "Saving…" : "Saved"}</span>
        {canUndo && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={undo} title="Undo (Cmd+Z)">
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </Button>
        )}
        <span className="flex-1" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 text-muted-foreground"><History className="h-3.5 w-3.5" /> Recent runs</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Show a run's steps on the graph</DropdownMenuLabel>
            {(runs ?? []).slice(0, 8).map((r) => {
              const st = RUN_STATUS[r.status];
              const inp = r.input as Record<string, unknown>;
              return (
                <DropdownMenuItem key={r.id} onClick={() => { setFocusRun(r.id); setTab("graph"); }} className="gap-2">
                  <st.icon className={cn("h-3.5 w-3.5 shrink-0", st.cls, r.status === "running" && "animate-spin")} />
                  <span className="min-w-0 flex-1 truncate text-sm">{runPerson({ input: inp })}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{r.is_test ? "Test" : `v${r.version}`} · {formatDistanceToNow(new Date(r.created_at))}</span>
                </DropdownMenuItem>
              );
            })}
            {!runs?.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No runs yet.</div>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setTab("runs")}>See all runs</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="mr-1 flex rounded-md border p-0.5 text-xs">
          {(["graph", "results", "runs"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={cn("rounded px-2.5 py-1 capitalize", tab === t ? "bg-muted font-medium" : "text-muted-foreground")}>{t}</button>
          ))}
        </div>
        {wf.status === "live" && <Button variant="ghost" size="sm" className="h-8" onClick={() => update.mutate({ status: "paused" })}><Pause className="h-3.5 w-3.5" /> Pause</Button>}
        {wf.status === "paused" && <Button variant="ghost" size="sm" className="h-8" onClick={() => update.mutate({ status: "live" })}><Play className="h-3.5 w-3.5" /> Resume</Button>}
        {wf.status === "live" && triggerType === "manual" && <Button variant="outline" size="sm" className="h-8" onClick={() => setTestMode("run")}><Play className="h-3.5 w-3.5" /> Run</Button>}
        <Button variant="outline" size="sm" className="h-8" onClick={() => setTestMode("test")}><Play className="h-3.5 w-3.5" /> Test</Button>
        <Button variant="cta" size="sm" className="h-8" onClick={doPublish} disabled={publish.isPending || (!unpublished && wf.status !== "draft")}>
          {publish.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />} {wf.live_version ? "Publish changes" : "Publish"}
        </Button>
      </div>

      {tab === "graph" ? (
        <div className="flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            {moving && (
              <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-primary/30 bg-background/95 px-3.5 py-1.5 text-xs shadow-md">
                <Move className="h-3.5 w-3.5 text-primary" />
                <span>
                  Moving <strong>{moving.label}</strong>
                  {moving.kind === "branch" ? ` (${moving.count} steps)` : ""} — click any <strong>Move here</strong> slot
                </span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setMoving(null)}>
                  Cancel
                </Button>
              </div>
            )}
            {(focused || sample) && !moving && (
              <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-lg border bg-background/95 px-3 py-1.5 text-xs shadow-sm">
                {focused ? (
                  <>
                    <span className={cn("font-medium", RUN_STATUS[focused.status].cls)}>{RUN_STATUS[focused.status].label}</span>
                    <span className="truncate">{focused.is_test ? "Test run" : `Run on v${focused.version}`} · {runPerson(focused)} · {formatDistanceToNow(new Date(focused.created_at), { addSuffix: true })}</span>
                    <button type="button" className="underline" onClick={() => { setRunSel(focused.id); setTab("runs"); }}>Details</button>
                    <button type="button" aria-label="Stop showing this run" onClick={() => setFocusRun(null)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                  </>
                ) : sample && (
                  <>
                    <span className="text-muted-foreground">Step tests on</span>
                    <button type="button" className="truncate font-medium underline" onClick={() => setTestMode("sample")}>{sample.label}</button>
                    <button type="button" aria-label="Clear the sample record" onClick={() => { setSample(null); setStepResults({}); }} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                  </>
                )}
              </div>
            )}
            <ReactFlow
              nodes={rfNodes} edges={rfEdges} nodeTypes={NODE_TYPES}
              onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
              onNodeClick={(_, n) => setSelected(n.id)} onPaneClick={() => setSelected(null)}
              fitView fitViewOptions={{ padding: 0.25, maxZoom: 1 }} minZoom={0.15} proOptions={{ hideAttribution: true }} colorMode={document.documentElement.classList.contains("dark") ? "dark" : "light"}
              deleteKeyCode={["Backspace", "Delete"]}
            >
              <Background gap={20} size={1} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
          {sel && (
            <StepConfigPanel
              key={sel.id}
              node={sel}
              onChange={updateNode}
              onDelete={deleteNode}
              onClose={() => setSelected(null)}
              vars={variablesFor(graph, sel.id, agents, sampleFields)}
              agents={agents ?? []}
              lists={sel.type === "trigger" ? allLists : staticLists}
              tables={allTables}
              sequences={sequences ?? []}
              automations={automations ?? []}
              webhookUrl={webhookUrl}
              workflowId={wf.id}
              workflowName={wf.name}
              test={{
                sampleLabel: sample?.label ?? null,
                onPickSample: () => { setPendingStep(sel.id); setTestMode("sample"); },
                onRun: () => runStepTest(sel.id),
                pending: testingNode === sel.id,
                result: stepResults[sel.id] ?? null,
                agentStatus: testingNode === sel.id ? agentStatus : null,
              }}
            />
          )}
        </div>
      ) : tab === "results" ? (
        <WorkflowResults workflowId={wf.id} graph={graph} workflowName={wf.name} onOpenRun={(rid) => { setRunSel(rid); setTab("runs"); }} />
      ) : (
        <RunsView workflowId={wf.id} selected={runSel} onSelect={setRunSel} />
      )}

      <TestDialog open={!!testMode} onOpenChange={(o) => { if (!o) { setTestMode(null); setPendingStep(null); } }} triggerType={triggerType} sampleFields={sampleFields} watcherId={trigger?.config?.watcher_id}
        onRun={run} pending={startRun.isPending} mode={testMode ?? "test"} />
    </div>
  );
}

export default function WorkflowEditor() {
  return (
    <AppLayout workspace disableScroll>
      <ReactFlowProvider><Editor /></ReactFlowProvider>
    </AppLayout>
  );
}
