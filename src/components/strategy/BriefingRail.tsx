import { useMemo } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, Lightbulb, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useAdConnection,
  useCreativeFormats,
  useAds,
  useCreativeBriefs,
  useCreativeTests,
  usePaidPerformance,
  useQueueRequest,
  useReviews,
  useStrategyBoard,
  useStrategyRequests,
  type StrategyRequest,
} from "@/hooks/useCreativeStrategy";

export type StrategyViewId = "map" | "formats" | "briefs" | "ideas" | "research" | "voice" | "results";

interface Item {
  key: string;
  tone: "danger" | "warning" | "info" | "success";
  title: string;
  body?: string;
  action?: { label: string; run: () => void };
}

const TONE = {
  danger: { icon: AlertTriangle, className: "text-[hsl(var(--status-error))]" },
  warning: { icon: Lightbulb, className: "text-amber-600 dark:text-amber-400" },
  info: { icon: Sparkles, className: "text-[hsl(var(--status-purple))]" },
  success: { icon: CheckCircle2, className: "text-[hsl(var(--status-success))]" },
};

function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg border bg-background px-3 py-2">
      <div className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}{sub && <span className="ml-1 text-muted-foreground/70">· {sub}</span>}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

const REQUEST_ICON: Record<string, { icon: typeof Clock; className: string; label: string }> = {
  open: { icon: Clock, className: "text-muted-foreground", label: "Waiting for your agent" },
  claimed: { icon: Loader2, className: "animate-spin text-[hsl(var(--status-purple))]", label: "Working" },
  done: { icon: CheckCircle2, className: "text-[hsl(var(--status-success))]", label: "Done" },
  skipped: { icon: AlertTriangle, className: "text-muted-foreground", label: "Skipped" },
  cancelled: { icon: AlertTriangle, className: "text-muted-foreground", label: "Cancelled" },
};

function RequestRow({ r }: { r: StrategyRequest }) {
  const s = REQUEST_ICON[r.status] ?? REQUEST_ICON.open;
  const Icon = s.icon;
  const what = r.kind === "mine_voc" ? "Mine new replies" : r.kind === "review_performance" ? "Weekly review" : r.instruction ?? r.title;
  return (
    <li className="flex gap-2.5 py-2">
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", s.className)} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm">{what}</p>
        {r.summary && <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{r.summary}</p>}
        <p className="mt-0.5 text-[11px] text-muted-foreground/80">
          {s.label}{r.by && r.status !== "open" ? ` · ${r.by}` : ""} · {formatDistanceToNowStrict(new Date(r.completed_at ?? r.created_at), { addSuffix: true })}
        </p>
      </div>
    </li>
  );
}

/** Right rail: the numbers, what needs the user, and what the agent is doing. */
export function BriefingRail({ onOpenView, onOpenMeta }: { onOpenView: (v: StrategyViewId) => void; onOpenMeta: () => void }) {
  const { data: board } = useStrategyBoard();
  const { data: briefs } = useCreativeBriefs();
  const { data: tests } = useCreativeTests();
  const { data: conn } = useAdConnection();
  const { data: requests } = useStrategyRequests();
  const connected = !!conn?.connected;
  const { data: unlinked } = useAds(true);
  const { data: paid } = usePaidPerformance("angle", 30);
  const queue = useQueueRequest();
  const { data: reviews } = useReviews();
  const { data: fmts } = useCreativeFormats();

  const ask = (input: { instruction?: string; kind?: StrategyRequest["kind"] }) =>
    queue.mutate(input, { onSuccess: (d) => toast.success(d.already_queued ? "Already waiting for your agent." : "Sent to your agent."), onError: (e) => toast.error(e.message) });

  const all = briefs?.briefs ?? [];
  const drafts = all.filter((b) => b.status === "draft");
  const approvedPaid = all.filter((b) => b.status === "approved" && b.channel === "paid");
  const live = all.filter((b) => b.status === "live" || b.status === "in_production");
  const angles = board?.angles ?? [];
  const winners = angles.filter((a) => a.status === "winner").length;
  const testing = angles.filter((a) => a.status === "testing").length;
  const runningTests = (tests?.tests ?? []).filter((t) => t.status === "running");
  const readyTests = runningTests.filter((t) => {
    const v = (t.variants ?? []) as Array<{ organic: { confident: boolean } | null; paid: { confident: boolean } | null }>;
    return v.length >= 2 && v.every((x) => (t.channel === "paid" ? x.paid?.confident : x.organic?.confident));
  });
  const paidRows = paid?.rows ?? [];
  const spend = paidRows.reduce((n, r) => n + Number(r.spend ?? 0), 0);
  const currency = paidRows.find((r) => r.currency && r.currency !== "mixed")?.currency ?? "";
  const bestHook = paidRows.filter((r) => r.confident && r.hook_rate !== null).sort((a, b) => (b.hook_rate ?? 0) - (a.hook_rate ?? 0))[0];

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const c = conn?.connection;
    if (c && c.status !== "active" && c.status !== "pending") {
      out.push({ key: "meta", tone: "danger", title: "Meta Ads needs reconnecting", body: c.last_error ?? "Ad results stopped syncing.", action: { label: "Fix connection", run: onOpenMeta } });
    }
    if (drafts.length) {
      out.push({ key: "drafts", tone: "warning", title: `${drafts.length} brief${drafts.length === 1 ? "" : "s"} to approve`, body: "Nothing gets made until you approve it.", action: { label: "Review drafts", run: () => onOpenView("briefs") } });
    }
    if (readyTests.length) {
      out.push({ key: "tests", tone: "success", title: `${readyTests.length} test${readyTests.length === 1 ? "" : "s"} ready to decide`, body: readyTests.map((t) => t.code).join(", "), action: { label: "Ask agent to decide", run: () => ask({ kind: "review_performance" }) } });
    }
    if (approvedPaid.length) {
      out.push({ key: "paid", tone: "info", title: `${approvedPaid.length} paid brief${approvedPaid.length === 1 ? "" : "s"} to hand to your ad team`, body: "Each ad must carry its brief's ad name so results come back.", action: { label: "Open briefs", run: () => onOpenView("briefs") } });
    }
    if (connected && unlinked?.unlinked) {
      out.push({ key: "unlinked", tone: "warning", title: `${unlinked.unlinked} ad${unlinked.unlinked === 1 ? "" : "s"} without a brief`, body: "Their results can't count toward an angle until they're linked.", action: { label: "Link ads", run: onOpenMeta } });
    }
    if (!connected && all.some((b) => b.channel === "paid")) {
      out.push({ key: "connect", tone: "info", title: "Connect Meta Ads", body: "See hook rate, hold rate and CPA for your paid briefs.", action: { label: "Connect", run: onOpenMeta } });
    }
    if (board && !board.counts.voc) {
      out.push({ key: "voc", tone: "info", title: "No customer words yet", body: "Angles start from what buyers actually say.", action: { label: "Mine replies", run: () => ask({ kind: "mine_voc" }) } });
    }
    if (reviews?.unmined) {
      out.push({ key: "reviews", tone: "info", title: `${reviews.unmined} review${reviews.unmined === 1 ? "" : "s"} to pull quotes from`, body: "Turn them into customer words your angles can cite.", action: { label: "Open research", run: () => onOpenView("research") } });
    }
    const formats = fmts?.formats ?? [];
    const worn = formats.filter((f) => f.status !== "worn_out" && f.status !== "retired" && f.scoreboard?.organic?.trend === "worn");
    if (worn.length) {
      out.push({ key: "worn", tone: "warning", title: `${worn.map((f) => f.code).join(", ")} ${worn.length === 1 ? "is" : "are"} wearing out`, body: "The last episodes did worse than the first ones. Change the twist or retire it.", action: { label: "Open formats", run: () => onOpenView("formats") } });
    }
    const ready = formats.filter((f) => f.status === "trial" && (f.scoreboard?.organic?.hits ?? 0) >= 2 && (f.scoreboard?.angles ?? 0) >= 2);
    if (ready.length) {
      out.push({ key: "proven", tone: "success", title: `${ready.map((f) => f.code).join(", ")} hit on 2+ angles`, body: "Worth marking proven and running more episodes.", action: { label: "Open formats", run: () => onOpenView("formats") } });
    }
    if (fmts && !formats.length && angles.length >= 2) {
      out.push({ key: "noformats", tone: "info", title: "No reusable formats yet", body: "Find a vehicle you can run with any message: a recurring cast, a series, a template.", action: { label: "Spot formats", run: () => onOpenView("formats") } });
    }
    const untested = formats.filter((f) => f.status === "spotted" && !(f.scoreboard?.concepts));
    if (untested.length) {
      out.push({ key: "spotted", tone: "info", title: `${untested.length} format${untested.length === 1 ? "" : "s"} spotted, not tried`, body: untested.map((f) => f.name).slice(0, 3).join(" · "), action: { label: "Apply one", run: () => onOpenView("formats") } });
    }
    const unbriefed = angles.filter((a) => a.status !== "loser" && (a.concepts ?? []).length > 0 && !all.some((b) => b.angle?.id === a.id && b.status !== "killed"));
    if (unbriefed.length) {
      out.push({ key: "brief", tone: "info", title: `${unbriefed.length} angle${unbriefed.length === 1 ? "" : "s"} ready to brief`, body: `${unbriefed.map((a) => a.code).join(", ")}: open one and brief a concept.`, action: { label: "Open the map", run: () => onOpenView("map") } });
    }
    for (const [i, step] of (board?.next_steps ?? []).entries()) {
      if (out.length >= 6) break;
      // Covered above, or written for agents (tool names like create_briefs).
      if (/customer words|Approved organic|Meta ad account|ad_name|no brief|no concepts|formats|\b[a-z]+_[a-z_]+\b/i.test(step)) continue;
      out.push({ key: `next-${i}`, tone: "info", title: step.split(":")[0], body: step.includes(":") ? step.slice(step.indexOf(":") + 1).trim() : undefined, action: { label: "Hand to agent", run: () => ask({ instruction: step }) } });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed when the data changes
  }, [conn, drafts.length, readyTests.length, approvedPaid.length, connected, unlinked?.unlinked, board, all, reviews?.unmined, fmts]);

  return (
    <div className="flex flex-col gap-5 rounded-xl border bg-card p-4">
      <Section title="Strategy">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Customer quotes" value={board?.counts.voc ?? 0} />
          <Stat label="Angles" value={angles.length} sub={winners ? `${winners} won` : testing ? `${testing} testing` : undefined} />
          <Stat label="Live briefs" value={live.length} tone={live.length ? "text-[hsl(var(--status-success))]" : undefined} />
          <Stat label="Running tests" value={runningTests.length} tone={runningTests.length ? "text-[hsl(var(--status-purple))]" : undefined} />
        </div>
      </Section>

      {connected && paidRows.length > 0 && (
        <Section title="Paid · last 30 days">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Spend on briefs" value={spend.toLocaleString(undefined, { maximumFractionDigits: 0 })} sub={currency || undefined} />
            <Stat label="Best hook rate" value={bestHook ? `${bestHook.hook_rate}%` : "–"} sub={bestHook?.group_key} />
          </div>
        </Section>
      )}

      <Section title="Strategist briefing">
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-[hsl(var(--status-success))]" />Nothing needs you right now.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((it) => {
              const T = TONE[it.tone];
              return (
                <li key={it.key} className="flex gap-2.5">
                  <T.icon className={cn("mt-0.5 h-4 w-4 shrink-0", T.className)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug">{it.title}</p>
                    {it.body && <p className="mt-0.5 text-xs text-muted-foreground">{it.body}</p>}
                    {it.action && (
                      <Button variant="outline" size="sm" className="mt-2 h-7 text-xs" disabled={queue.isPending} onClick={it.action.run}>{it.action.label}</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Your agent">
        {!requests?.requests.length ? (
          <p className="text-xs text-muted-foreground">Requests you send from the bar above wait here until your Claude picks them up from its work queue.</p>
        ) : (
          <ul className="-my-2 divide-y">{requests.requests.slice(0, 5).map((r) => <RequestRow key={r.id} r={r} />)}</ul>
        )}
      </Section>
    </div>
  );
}
