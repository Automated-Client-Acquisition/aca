import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { AlertCircle, ChevronDown, Loader2, Pause, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import {
  useDeletePackSubscription,
  usePackSubscriptions,
  useTriggerPackRefresh,
  useUpdatePackSubscription,
  type PackSubscription,
} from "@/hooks/useDiscovery";
import { cn } from "@/lib/utils";
import { signalIdsOf, signalName } from "@/lib/signal-tables";

const CADENCE: Record<string, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", custom: "Custom" };

function when(iso: string | null | undefined, future = false) {
  if (!iso) return future ? "not scheduled" : "never";
  const d = new Date(iso);
  if (future && d.getTime() <= Date.now()) return "due now";
  return future ? `in ${formatDistanceToNowStrict(d)}` : `${formatDistanceToNowStrict(d)} ago`;
}

// The setup form is large; load it only when someone edits a signal.
const SignalSetup = lazy(() => import("@/components/signals/SignalSetup"));

function WatcherChip({ sub, onEdit }: { sub: PackSubscription; onEdit: () => void }) {
  const update = useUpdatePackSubscription();
  const refresh = useTriggerPackRefresh();
  const del = useDeletePackSubscription();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const live = sub.status === "active";
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex min-w-0 items-center gap-2 rounded-full border border-border/70 bg-background px-2.5 py-1 text-xs hover:bg-muted data-[state=open]:bg-muted"
        >
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", live ? "bg-emerald-500" : "bg-muted-foreground/40")} />
          <span className="max-w-[14rem] truncate font-medium text-foreground">{signalName(sub)}</span>
          <span className="text-muted-foreground">{CADENCE[sub.refresh_cadence] ?? sub.refresh_cadence}</span>
          <span className="hidden text-muted-foreground md:inline">
            {live ? `next ${when(sub.next_refresh_at, true)}` : "paused"}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="space-y-0.5 font-normal">
          <div className="text-sm font-medium text-foreground">{signalName(sub)}</div>
          <div className="text-xs text-muted-foreground">
            {CADENCE[sub.refresh_cadence] ?? sub.refresh_cadence} · last run {when(sub.last_refreshed_at)}
            {live ? ` · next ${when(sub.next_refresh_at, true)}` : " · paused"}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={refresh.isPending || !live} onClick={() => refresh.mutate(sub.id)}>
          <RefreshCw className="mr-2 h-4 w-4" /> Run now
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={update.isPending}
          onClick={() => update.mutate({ id: sub.id, status: live ? "paused" : "active" })}
        >
          {live ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
          {live ? "Pause" : "Resume"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onEdit}>
          <Pencil className="mr-2 h-4 w-4" /> Edit audience and triggers
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setConfirmDelete(true)}>
          <Trash2 className="mr-2 h-4 w-4" /> Delete signal
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete "{signalName(sub)}"?</AlertDialogTitle>
          <AlertDialogDescription>
            It stops running and adds no more rows. Rows already in this table stay. To stop it for now, pause it instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep signal</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => del.mutate(sub.id)}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

interface ActiveRefreshJob {
  id: string;
  subscription_id: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  contacts_added: number | null;
  errors: unknown;
  apify_runs: unknown;
}

/** Shown on a table that a signal fills: which watchers feed it, live run status, and when they run next. */
export function SignalTableBanner({
  listId,
  sourceConfig,
}: {
  listId?: string;
  sourceConfig: Record<string, unknown>;
}) {
  const qc = useQueryClient();
  const ids = signalIdsOf(sourceConfig);
  const { data: subs, isLoading } = usePackSubscriptions();
  const refresh = useTriggerPackRefresh();
  const [editing, setEditing] = useState<PackSubscription | null>(null);
  const feeding = (subs ?? []).filter((s) => ids.includes(s.id) && s.status !== "cancelled" && s.status !== "deleted");

  // Track active/latest pack_refresh_jobs for all subscriptions feeding this table.
  const jobsQuery = useQuery({
    queryKey: ["signal-table-jobs", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pack_refresh_jobs")
        .select("id, subscription_id, status, started_at, finished_at, contacts_added, errors, apify_runs")
        .in("subscription_id", ids)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as ActiveRefreshJob[];
    },
    refetchInterval: (query) => {
      const list = (query.state.data ?? []) as ActiveRefreshJob[];
      const anyRunning = list.some((j) => j.status === "running" || j.status === "pending");
      return anyRunning || refresh.isPending ? 5_000 : 30_000;
    },
  });

  const jobs = jobsQuery.data ?? [];
  const runningJobs = jobs.filter((j) => j.status === "running" || j.status === "pending");
  const isRunning = runningJobs.length > 0 || refresh.isPending;
  const latestJob = jobs[0] ?? null;
  const latestError = (() => {
    if (!latestJob || isRunning) return null;
    if (Array.isArray(latestJob.errors) && latestJob.errors.length > 0) {
      return String(latestJob.errors[0]);
    }
    return null;
  })();

  // While a scrape is running (and once when it finishes), refresh the table rows automatically.
  const wasRunningRef = useRef(false);
  useEffect(() => {
    if (isRunning) {
      wasRunningRef.current = true;
      const t = setInterval(() => {
        qc.invalidateQueries({ queryKey: ["data-table"] });
        if (listId) qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      }, 8_000);
      return () => clearInterval(t);
    }
    if (wasRunningRef.current) {
      wasRunningRef.current = false;
      qc.invalidateQueries({ queryKey: ["data-table"] });
      if (listId) qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      qc.invalidateQueries({ queryKey: ["pack_subscriptions"] });
    }
  }, [isRunning, listId, qc]);

  if (isLoading || ids.length === 0) return null;
  const activeSubs = feeding.filter((s) => s.status === "active");
  const anyLive = activeSubs.length > 0;
  const neverRan = anyLive && activeSubs.every((s) => !s.last_refreshed_at);

  const runAllNow = () => {
    for (const s of activeSubs) {
      refresh.mutate(s.id, {
        onSettled: () => qc.invalidateQueries({ queryKey: ["signal-table-jobs", ids.join(",")] }),
      });
    }
  };

  const startedAgo = runningJobs[0]?.started_at ? when(runningJobs[0].started_at) : null;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b bg-teal-50/60 px-4 py-2 text-sm dark:bg-teal-950/20">
      {isRunning ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-600 dark:text-teal-400" />
      ) : (
        <GlyphTile glyph={CONCEPTS.signals.glyph} tone={CONCEPTS.signals.tone} size="xs" variant="soft" />
      )}
      <p className="shrink-0 text-foreground/85">
        {feeding.length === 0 ? (
          "The signal that filled this table was deleted. Rows already here stay."
        ) : isRunning ? (
          <>
            <span className="font-medium text-foreground">Scraping now</span>
            {startedAgo && <span className="text-muted-foreground"> · started {startedAgo}</span>}
            <span className="hidden text-muted-foreground sm:inline"> · rows appear automatically</span>
          </>
        ) : latestError ? (
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Last run failed: {latestError}
          </span>
        ) : neverRan ? (
          "Ready to run."
        ) : anyLive ? (
          "New rows arrive each time this signal runs."
        ) : (
          "Paused. Resume to keep adding rows."
        )}
      </p>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {feeding.map((s) => <WatcherChip key={s.id} sub={s} onEdit={() => setEditing(s)} />)}
      </div>
      {anyLive && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          disabled={isRunning}
          onClick={runAllNow}
        >
          {!isRunning && <RefreshCw className="mr-1 h-3.5 w-3.5" />}
          {isRunning ? "Running…" : "Run now"}
        </Button>
      )}
      <Button asChild variant="outline" size="sm" className="h-7 text-xs">
        <Link to="/tables/new/signal"><Plus className="mr-1 h-3.5 w-3.5" />New signal</Link>
      </Button>
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader className="mb-4">
            <SheetTitle>Edit {editing ? signalName(editing) : "signal"}</SheetTitle>
            <SheetDescription>Changes apply from its next run. Rows already in this table stay.</SheetDescription>
          </SheetHeader>
          {editing && (
            <Suspense fallback={<Skeleton className="h-96" />}>
              <SignalSetup key={editing.id} editId={editing.id} embedded onDone={() => setEditing(null)} />
            </Suspense>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
