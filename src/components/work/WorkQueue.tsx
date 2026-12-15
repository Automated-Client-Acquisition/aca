import { Link } from "react-router-dom";
import { format, formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, Bot, CalendarClock, ChevronRight, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { cn } from "@/lib/utils";
import { useAgentTasks, type AgentTask } from "@/hooks/useAgentTasks";

const KIND_LABELS: Record<string, string> = {
  fill_slot: "Posts to write",
  draft_reply: "Replies to draft",
  personalize_leads: "Leads to personalize",
  write_sequence: "Sequences to write",
  review_campaign: "Campaigns to review",
  mine_voc: "Customer replies to mine",
  review_performance: "Creative reviews",
};

const DAY = 86_400_000;

/** Where the task's subject lives in the app. */
function subjectPath(t: AgentTask): string | null {
  if (t.subject_type === "post_group") return `/calendar?view=week${t.due_at ? `&d=${t.due_at.slice(0, 10)}` : ""}`;
  if (t.subject_type === "conversation") return `/inbox?conversation=${t.subject_id}`;
  if (t.subject_type === "organization") return "/strategy";
  return null;
}

function TaskRow({ task, now }: { task: AgentTask; now: number }) {
  const due = task.due_at ? new Date(task.due_at) : null;
  const overdue = !!due && due.getTime() < now;
  const leased = task.status === "claimed" && task.claim_expires_at && new Date(task.claim_expires_at).getTime() > now;
  const path = subjectPath(task);
  const body = (
    <div
      className={cn(
        "flex items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors",
        overdue ? "border-amber-500/60 bg-amber-50 dark:bg-amber-950/30" : "hover:bg-muted/50",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{task.title || "Untitled task"}</div>
        <div className={cn("text-xs", overdue ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
          {due ? (
            <>
              {overdue ? "Overdue · was due " : "Due "}
              <span title={format(due, "PPpp")}>{formatDistanceToNowStrict(due, { addSuffix: true })}</span>
              {` · ${format(due, "EEE d MMM, HH:mm")}`}
            </>
          ) : (
            "No due time"
          )}
          {task.attempts > 0 && ` · ${task.attempts} lease${task.attempts === 1 ? "" : "s"} expired`}
        </div>
      </div>
      {leased ? (
        <Badge variant="secondary" className="shrink-0 gap-1">
          <Loader2 className="h-3 w-3 animate-spin" />
          {task.claimed_by_label ?? "Agent"}
        </Badge>
      ) : (
        <Badge variant="outline" className="shrink-0">Open</Badge>
      )}
      {path && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </div>
  );
  return path ? <Link to={path} aria-label={`Open ${task.title}`}>{body}</Link> : body;
}

/**
 * The Work section: tasks waiting for the org's own agent, by kind and due time
 * (overdue in amber), each linking to its subject, plus who last took work.
 */
export function WorkQueue() {
  const { data, isLoading, error } = useAgentTasks();
  const now = Date.now();

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (error) return <p className="text-sm text-destructive">Could not load the work queue: {(error as Error).message}</p>;

  const tasks = data?.tasks ?? [];
  const lastClaim = data?.lastClaim ?? null;
  const dueSoon = tasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < now + DAY);
  const quiet = !lastClaim || new Date(lastClaim.at).getTime() < now - DAY;
  const groups = Object.entries(
    tasks.reduce<Record<string, AgentTask[]>>((acc, t) => {
      (acc[t.kind] ??= []).push(t);
      return acc;
    }, {}),
  );

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Bot className="h-4 w-4" />
        {lastClaim ? (
          <span>
            Who's working: <span className="font-medium text-foreground">{lastClaim.by}</span>, last took work{" "}
            {formatDistanceToNowStrict(new Date(lastClaim.at), { addSuffix: true })}
          </span>
        ) : (
          <span>No agent has taken work yet.</span>
        )}
      </p>

      {quiet && dueSoon.length > 0 && (
        <div className="flex gap-3 rounded-md border border-amber-500/60 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-medium">No agent has taken work in the last 24 hours, and {dueSoon.length} task{dueSoon.length === 1 ? " is" : "s are"} due within a day.</div>
            <div className="text-muted-foreground">
              Run <code className="rounded bg-muted px-1">/aca:work</code> in Claude Code, or check that your scheduled routine is running
              (<code className="rounded bg-muted px-1">aca work</code> lists the queue).
            </div>
          </div>
        </div>
      )}

      {tasks.length === 0 ? (
        <SurfaceCard>
          <EmptyState
            concept="work"
            title="Your agent is all caught up"
            description="Autopilots running on slots put their posts here as they open them."
          />
        </SurfaceCard>
      ) : (
        groups.map(([kind, list]) => {
          const overdue = list.filter((t) => t.due_at && new Date(t.due_at).getTime() < now).length;
          return (
            <Card key={kind}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="h-4 w-4" />
                  {KIND_LABELS[kind] ?? kind}
                  <Badge variant="secondary">{list.length}</Badge>
                  {overdue > 0 && (
                    <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
                      {overdue} overdue
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {list.map((t) => (
                  <TaskRow key={t.id} task={t} now={now} />
                ))}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
