import { useMemo, useState } from "react";
import { Drama, LayoutTemplate, ListVideo, Loader2, MoreHorizontal, Repeat, Sparkles, TrendingDown, TrendingUp, Users, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/strategy/StrategyViews";
import {
  useCreativeFormats,
  useGenerate,
  useStrategyBoard,
  useUpdateFormat,
  type CreativeFormat,
  type FormatKind,
  type FormatStatus,
} from "@/hooks/useCreativeStrategy";

const KIND: Record<FormatKind, { label: string; icon: typeof Drama; hint: string }> = {
  character: { label: "Recurring cast", icon: Drama, hint: "The same characters every episode" },
  series: { label: "Series", icon: ListVideo, hint: "Named, with episodes" },
  template: { label: "Template", icon: LayoutTemplate, hint: "A fixed structure" },
  trend: { label: "Trend mechanic", icon: Zap, hint: "A mechanic borrowed while it works" },
};

const nice = (s: string) => s.replace(/_/g, " ");

/** Lift per episode as small bars, with the 1.0 line (the account's usual). */
function EpisodeBars({ episodes }: { episodes: Array<{ brief: string; lift: number }> }) {
  const max = Math.max(2, ...episodes.map((e) => e.lift));
  return (
    <div className="relative flex h-10 items-end gap-1" aria-label="Lift per episode">
      <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/40" style={{ bottom: `${(1 / max) * 100}%` }} />
      {episodes.slice(-12).map((e) => (
        <span
          key={e.brief}
          title={`${e.brief}: ${e.lift}x the account's usual`}
          className={cn("w-2.5 rounded-sm", e.lift >= 1.5 ? "bg-[hsl(var(--status-success))]" : e.lift >= 1 ? "bg-[hsl(var(--status-purple))]/60" : "bg-muted-foreground/30")}
          style={{ height: `${Math.max(6, (e.lift / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

function TrendNote({ trend }: { trend: "rising" | "steady" | "falling" | "worn" | null }) {
  if (!trend) return null;
  const map = {
    rising: { icon: TrendingUp, text: "Rising", cls: "text-[hsl(var(--status-success))]" },
    steady: { icon: Repeat, text: "Steady", cls: "text-muted-foreground" },
    falling: { icon: TrendingDown, text: "Falling", cls: "text-amber-600 dark:text-amber-400" },
    worn: { icon: TrendingDown, text: "Wearing out", cls: "text-[hsl(var(--status-error))]" },
  } as const;
  const m = map[trend];
  return <span className={cn("inline-flex items-center gap-1 text-xs font-medium", m.cls)}><m.icon className="h-3.5 w-3.5" />{m.text}</span>;
}

function Scoreboard({ f }: { f: CreativeFormat }) {
  const s = f.scoreboard;
  if (!s?.organic && !s?.paid) {
    return (
      <p className="text-xs text-muted-foreground">
        {s?.concepts ? `${s.concepts} episode${s.concepts === 1 ? "" : "s"} on ${s.angles} angle${s.angles === 1 ? "" : "s"}, no results yet.` : "No episodes yet. Apply it to 2-3 angles to test it."}
      </p>
    );
  }
  return (
    <div className="grid grid-cols-[auto_1fr] items-end gap-x-4 gap-y-2">
      {s.organic && (
        <>
          <div>
            <div className="text-xl font-semibold tabular-nums">{s.organic.hit_rate}%</div>
            <div className="text-[11px] text-muted-foreground">hit rate · {s.organic.hits}/{s.organic.briefs_with_results}</div>
          </div>
          <div className="min-w-0">
            <EpisodeBars episodes={s.organic.episodes} />
            <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{s.organic.avg_lift}x avg on {s.angles} angle{s.angles === 1 ? "" : "s"}</span>
              <TrendNote trend={s.organic.trend} />
            </div>
          </div>
        </>
      )}
      {s.paid && (
        <p className="col-span-2 text-xs text-muted-foreground">
          Paid: {s.paid.spend.toLocaleString()} {s.paid.currency ?? ""} on {s.paid.ads} ad{s.paid.ads === 1 ? "" : "s"}{s.paid.hook_rate !== null ? ` · ${s.paid.hook_rate}% hook rate` : ""}
        </p>
      )}
    </div>
  );
}

function evidenceLine(f: CreativeFormat) {
  const n = (t: string) => f.evidence.filter((e) => e.type === t).length;
  const parts = [
    n("research_content") && `${n("research_content")} outlier post${n("research_content") === 1 ? "" : "s"}`,
    n("competitor_ad") && `${n("competitor_ad")} competitor ad${n("competitor_ad") === 1 ? "" : "s"}`,
    n("concept") && "our own winner",
    n("url") && `${n("url")} link${n("url") === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return parts.length ? `Seen working in ${parts.join(", ")}` : null;
}

function ApplyButton({ f }: { f: CreativeFormat }) {
  const { data: board } = useStrategyBoard();
  const gen = useGenerate();
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const angles = (board?.angles ?? []).filter((a) => a.status !== "loser" && a.status !== "retired");
  const has = new Set(angles.filter((a) => (a.concepts ?? []).some((c) => c.creative_format === f.code)).map((a) => a.code));
  const run = () => gen.mutate({ mode: "apply", creative_format: f.code, angles: picked.length ? picked : undefined }, {
    onSuccess: (r) => { setOpen(false); setPicked([]); toast.success(`${(r.concepts ?? []).length} new ${f.code} episode${(r.concepts ?? []).length === 1 ? "" : "s"} on the Map`); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="cta" size="sm" className="h-8 text-xs" disabled={!angles.length || gen.isPending}>
          {gen.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
          {gen.isPending ? "Writing episodes…" : "Apply to angles"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <p className="text-sm font-medium">One {f.code} episode per angle</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Leave all unticked to let the strategist pick up to 3 angles without an episode yet.</p>
        <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
          {angles.map((a) => (
            <label key={a.id} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted/60">
              <Checkbox
                className="mt-0.5"
                checked={picked.includes(a.code)}
                disabled={!picked.includes(a.code) && picked.length >= 5}
                onCheckedChange={(v) => setPicked((p) => (v ? [...p, a.code] : p.filter((x) => x !== a.code)))}
              />
              <span className="min-w-0">
                <span className="font-mono text-[11px] text-muted-foreground">{a.code}</span> {a.name}
                {has.has(a.code) && <span className="ml-1 text-[11px] text-muted-foreground">(has one)</span>}
              </span>
            </label>
          ))}
        </div>
        <Button variant="cta" size="sm" className="mt-3 w-full" disabled={gen.isPending} onClick={run}>
          {gen.isPending ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Writing…</> : picked.length ? `Write ${picked.length} episode${picked.length === 1 ? "" : "s"}` : "Let the strategist pick"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

const STATUS_ACTIONS: Array<{ to: FormatStatus; label: string }> = [
  { to: "trial", label: "Back to trial" },
  { to: "proven", label: "Mark proven" },
  { to: "worn_out", label: "Mark worn out" },
];

function FormatCard({ f }: { f: CreativeFormat }) {
  const { data: board } = useStrategyBoard();
  const update = useUpdateFormat();
  const [expanded, setExpanded] = useState(false);
  const K = KIND[f.kind] ?? KIND.template;
  const episodes = useMemo(
    () => (board?.angles ?? []).flatMap((a) => (a.concepts ?? []).filter((c) => c.creative_format === f.code).map((c) => ({ ...c, angle: a }))),
    [board, f.code],
  );
  const setStatus = (status: FormatStatus) => update.mutate({ code: f.code, status }, {
    onSuccess: () => toast.success(`${f.code} is ${nice(status)}`),
    onError: (e) => toast.error(e.message),
  });
  const worn = f.scoreboard?.organic?.trend === "worn" && f.status !== "worn_out";
  const ev = evidenceLine(f);

  return (
    <article className={cn("flex flex-col rounded-xl border bg-card p-4", f.status === "worn_out" && "opacity-75")}>
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[hsl(var(--status-purple))]/10" title={K.hint}>
          <K.icon className="h-[18px] w-[18px] text-[hsl(var(--status-purple))]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span className="font-mono">{f.code}</span>
            <span>{K.label}</span>
            {f.medium && <span className="capitalize">{nice(f.medium)}</span>}
            <StatusBadge status={f.status} />
          </div>
          <h3 className="mt-0.5 text-[15px] font-semibold leading-snug">{f.name}</h3>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`${f.code} actions`}><MoreHorizontal className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {STATUS_ACTIONS.filter((a) => a.to !== f.status).map((a) => <DropdownMenuItem key={a.to} onClick={() => setStatus(a.to)}>{a.label}</DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onClick={() => setStatus("retired")}>Retire</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="mt-3 text-sm leading-relaxed">{f.mechanic}</p>
      {f.example && <p className="mt-2 text-xs"><span className="font-medium text-foreground/70">For us: </span><span className="text-muted-foreground">{f.example}</span></p>}

      {(f.cast.length > 0 || f.blueprint) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {f.cast.map((c) => <span key={c.id} className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[11px]"><Users className="h-3 w-3 text-muted-foreground" />{c.name ?? "Character"}</span>)}
          {f.blueprint && <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[11px]"><LayoutTemplate className="h-3 w-3 text-muted-foreground" />{f.blueprint.name ?? "Blueprint"}</span>}
        </div>
      )}

      {worn && (
        <p className="mt-3 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs text-amber-700 dark:text-amber-300">
          The last episodes did worse ({f.scoreboard?.organic?.recent}x vs {f.scoreboard?.organic?.earlier}x before). Change the twist or retire it.
        </p>
      )}

      <div className="mt-4 border-t pt-3"><Scoreboard f={f} /></div>

      {expanded && (
        <div className="mt-3 space-y-2 border-t pt-3">
          {f.rules && <p className="whitespace-pre-line text-xs text-muted-foreground"><span className="font-medium text-foreground/70">Rules: </span>{f.rules}</p>}
          {ev && <p className="text-xs text-muted-foreground">{ev}.</p>}
          {episodes.length > 0 && (
            <ul className="space-y-1.5">
              {episodes.map((e) => (
                <li key={e.id} className="text-xs">
                  <span className="font-mono text-muted-foreground">{e.code}</span> <span className="font-medium">{e.title}</span>
                  <span className="text-muted-foreground"> · {e.angle.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {f.status !== "retired" && <ApplyButton f={f} />}
        <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={() => setExpanded((x) => !x)}>
          {expanded ? "Less" : `Rules and episodes${episodes.length ? ` (${episodes.length})` : ""}`}
        </Button>
      </div>
    </article>
  );
}

function SpotBar() {
  const gen = useGenerate();
  const [focus, setFocus] = useState("");
  const spot = () => gen.mutate({ mode: "formats", focus: focus.trim() || undefined }, {
    onSuccess: (r) => {
      toast.success(`${(r.formats ?? []).length} format${(r.formats ?? []).length === 1 ? "" : "s"} spotted${r.dropped_without_proof ? `, ${r.dropped_without_proof} left out for lack of proof` : ""}`);
      setFocus("");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
      <Input
        value={focus}
        onChange={(e) => setFocus(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !gen.isPending) spot(); }}
        placeholder="Optional focus: “character formats for TikTok”, “formats for paid UGC”…"
        className="h-9 flex-1 border-0 bg-muted/50 shadow-none focus-visible:ring-1"
      />
      <Button variant="cta" className="h-9 shrink-0" disabled={gen.isPending} onClick={spot}>
        {gen.isPending ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />Looking for patterns…</> : <><Sparkles className="mr-1.5 h-4 w-4" />Spot formats</>}
      </Button>
    </div>
  );
}

const ORDER: FormatStatus[] = ["proven", "trial", "spotted", "worn_out", "retired"];

/** Formats: reusable vehicles (a recurring cast, a series, a template, a trend mechanic). */
export function FormatsView() {
  const { data, isLoading, error } = useCreativeFormats();
  const formats = [...(data?.formats ?? [])].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <div className="space-y-4">
      <SpotBar />
      <p className="px-1 text-xs text-muted-foreground">
        A format is a vehicle you can run again with any message: a recurring cast, a named series, a template, a trend mechanic. It only counts when it worked for two or more unrelated creators, in a competitor ad paid for 90+ days, or in one of your own winners.
      </p>
      {isLoading ? (
        <div className="grid gap-3 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-64 rounded-xl" />)}</div>
      ) : error ? (
        <p className="text-sm text-destructive">Could not load: {error instanceof Error ? error.message : String(error)}</p>
      ) : !formats.length ? (
        <EmptyState
          concept="strategy"
          size="compact"
          className="rounded-2xl border border-dashed py-12"
          title="Spot your first format"
          description="Spot them in the outlier posts you track and your competitors' long-running ads, or turn one of your winning concepts into a format from the Map (Make it a format)."
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{formats.map((f) => <FormatCard key={f.id} f={f} />)}</div>
      )}
    </div>
  );
}
