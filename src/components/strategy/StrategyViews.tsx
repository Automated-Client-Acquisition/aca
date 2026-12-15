import { useMemo, useState } from "react";
import { format, formatDistanceToNowStrict } from "date-fns";
import {
  ArrowRight,
  Clapperboard,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Lightbulb,
  Loader2,
  Megaphone,
  MessageSquareQuote,
  Repeat,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  useBriefToIdea,
  useCreativeBriefs,
  useCreativeLearnings,
  useCreativeTests,
  useGenerate,
  usePromoteConcept,
  useQueueRequest,
  useSetAngleStatus,
  useStrategyBoard,
  useUpdateBriefStatus,
  useUpdateConcept,
  useVoc,
  type Angle,
  type Concept,
  type Brief,
  type PaidRow,
} from "@/hooks/useCreativeStrategy";

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const nice = (s: string) => s.replace(/_/g, " ");

const STATUS_DOT: Record<string, string> = {
  hypothesis: "bg-muted-foreground/40",
  testing: "bg-[hsl(var(--status-purple))]",
  winner: "bg-[hsl(var(--status-success))]",
  loser: "bg-[hsl(var(--status-error))]",
  retired: "bg-muted-foreground/20",
  draft: "bg-muted-foreground/40",
  approved: "bg-amber-500",
  in_production: "bg-sky-500",
  live: "bg-[hsl(var(--status-success))]",
  done: "bg-muted-foreground/30",
  killed: "bg-[hsl(var(--status-error))]",
  running: "bg-[hsl(var(--status-purple))]",
  decided: "bg-[hsl(var(--status-success))]",
  inconclusive: "bg-muted-foreground/40",
  spotted: "bg-muted-foreground/40",
  trial: "bg-[hsl(var(--status-purple))]",
  proven: "bg-[hsl(var(--status-success))]",
  worn_out: "bg-amber-500",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-background px-2 py-0.5 text-[11px] font-medium capitalize text-foreground/80">
      <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[status] ?? "bg-muted-foreground/40")} />
      {nice(status)}
    </span>
  );
}

function Loading() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}
    </div>
  );
}

function ErrorNote({ error }: { error: unknown }) {
  return <p className="text-sm text-destructive">Could not load: {error instanceof Error ? error.message : String(error)}</p>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return <EmptyState concept="strategy" size="compact" title={title} description={body} className="rounded-2xl border border-dashed py-12" />;
}

/** A 0..max bar with an optional baseline tick (organic lift's 1.0 = the account's usual). */
function Meter({ value, max, baseline, good, muted }: { value: number | null; max: number; baseline?: number; good?: boolean; muted?: boolean }) {
  const w = value === null ? 0 : Math.max(3, Math.min(100, (value / max) * 100));
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full", muted ? "bg-muted-foreground/30" : good === undefined ? "bg-foreground/60" : good ? "bg-[hsl(var(--status-success))]" : "bg-[hsl(var(--status-error))]/70")}
        style={{ width: `${w}%` }}
      />
      {baseline !== undefined && <div className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${(baseline / max) * 100}%` }} />}
    </div>
  );
}

function OrganicResult({ o }: { o: Angle["organic"] }) {
  if (!o) return <span className="text-xs text-muted-foreground/70">No posts yet</span>;
  const lift = o.avg_lift === null ? null : Number(o.avg_lift);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground">Organic lift</span>
        <span className={cn("font-semibold tabular-nums", !o.confident && "text-muted-foreground")}>{lift === null ? "–" : `${lift}×`}</span>
      </div>
      <Meter value={lift} max={3} baseline={1} good={lift === null ? undefined : lift >= 1} muted={!o.confident} />
      <div className="text-[11px] text-muted-foreground">{o.posts} post{o.posts === 1 ? "" : "s"}{o.confident ? "" : " · low sample"}</div>
    </div>
  );
}

function PaidResult({ p }: { p: PaidRow | null }) {
  if (!p) return null;
  const hook = p.hook_rate === null ? null : Number(p.hook_rate);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground">Ad hook rate</span>
        <span className={cn("font-semibold tabular-nums", !p.confident && "text-muted-foreground")}>{hook === null ? "–" : `${hook}%`}</span>
      </div>
      <Meter value={hook} max={50} baseline={25} good={hook === null ? undefined : hook >= 25} muted={!p.confident} />
      <div className="text-[11px] text-muted-foreground">
        CPA {p.cpa ?? "–"}{p.currency && p.currency !== "mixed" ? ` ${p.currency}` : ""} · {p.ads} ad{p.ads === 1 ? "" : "s"}{p.confident ? "" : " · low sample"}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Map: each angle as a lane, angle → hooks → briefs → results
// ---------------------------------------------------------------------------

const ANGLE_ORDER = ["winner", "testing", "hypothesis", "loser"];
const ANGLE_FILTERS: Array<[string, string | null]> = [["All", null], ["Winning", "winner"], ["Testing", "testing"], ["Ideas", "hypothesis"], ["Lost", "loser"]];

function Lane({ angle, briefs, onOpenAngle, onOpenBrief }: { angle: Angle; briefs: Brief[]; onOpenAngle: () => void; onOpenBrief: (b: Brief) => void }) {
  return (
    <div className="group px-5 py-4 transition-colors hover:bg-muted/30">
      <div className="flex flex-col gap-4 sm:flex-row">
        <button type="button" onClick={onOpenAngle} className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_DOT[angle.status])} />
            <span className="font-mono">{angle.code}</span>
            <span className="truncate capitalize">{nice(angle.kind)} · {nice(angle.awareness)} aware · {angle.evidence_count} evidence</span>
          </div>
          <p className="mt-1 text-[15px] font-semibold leading-snug underline-offset-4 group-hover:underline group-hover:decoration-muted-foreground/40">
            {angle.status === "winner" && <Crown className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-[hsl(var(--status-success))]" />}
            {angle.name}
          </p>
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{angle.thesis}</p>
          {(angle.concepts ?? []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(angle.concepts ?? []).slice(0, 3).map((c) => (
                <span key={c.id} title={c.creative_format ? `${c.creative_format} episode: ${c.premise}` : c.premise} className={cn("inline-flex max-w-full items-center gap-1.5 rounded-md bg-[hsl(var(--status-purple))]/8 px-2 py-0.5 text-[11px] text-foreground/80", c.status === "briefed" && "bg-muted text-muted-foreground")}>
                  {c.creative_format ? <Repeat className="h-3 w-3 shrink-0 text-[hsl(var(--status-purple))]" /> : <Clapperboard className="h-3 w-3 shrink-0 text-[hsl(var(--status-purple))]" />}
                  <span className="max-w-[220px] truncate">{c.title}</span>
                </span>
              ))}
              {(angle.concepts ?? []).length > 3 && <span className="text-[11px] text-muted-foreground">+{(angle.concepts ?? []).length - 3}</span>}
            </div>
          )}
        </button>
        <div className="w-full shrink-0 space-y-3 sm:w-[200px]">
          <OrganicResult o={angle.organic} />
          <PaidResult p={angle.paid} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-start gap-1.5">
        {angle.hooks.slice(0, 4).map((h) => (
          <span
            key={h.id}
            title={h.text}
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-background px-2 py-1 text-xs",
              h.status === "winner" && "border-[hsl(var(--status-success))]/50 bg-[hsl(var(--status-success))]/5",
              h.status === "loser" && "opacity-60",
            )}
          >
            <span className="font-mono text-[10px] text-muted-foreground">{h.code.split("-").pop()}</span>
            <span className={cn("max-w-[260px] truncate", h.status === "loser" && "line-through")}>{h.text}</span>
            {h.status === "winner" && <Trophy className="h-3 w-3 shrink-0 text-[hsl(var(--status-success))]" />}
          </span>
        ))}
        {angle.hooks.length > 4 && <span className="px-1 py-1 text-[11px] text-muted-foreground">+{angle.hooks.length - 4} hooks</span>}
        {!angle.hooks.length && <span className="py-1 text-xs text-muted-foreground/70">No hooks yet</span>}

        <span className="mx-1 self-center text-muted-foreground/40"><ChevronRight className="h-3.5 w-3.5" /></span>

        {briefs.length ? briefs.slice(0, 6).map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onOpenBrief(b)}
            title={`${b.code} · ${b.channel} · ${nice(b.platform)} · ${nice(b.format)} · ${nice(b.status)}`}
            className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2 py-1 text-[11px] hover:border-foreground/30"
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[b.status])} />
            <span className="font-mono">{b.code}</span>
            {b.channel === "paid" ? <Megaphone className="h-3 w-3 text-muted-foreground" /> : <MessageSquareQuote className="h-3 w-3 text-muted-foreground" />}
          </button>
        )) : <span className="py-1 text-xs text-muted-foreground/70">No briefs yet</span>}
        {briefs.length > 6 && <span className="px-1 py-1 text-[11px] text-muted-foreground">+{briefs.length - 6}</span>}
      </div>
    </div>
  );
}

const PLATFORM_CHOICES: Array<{ value: string; label: string; channel: "organic" | "paid" }> = [
  { value: "linkedin", label: "LinkedIn post", channel: "organic" },
  { value: "instagram", label: "Instagram", channel: "organic" },
  { value: "tiktok", label: "TikTok", channel: "organic" },
  { value: "x", label: "X", channel: "organic" },
  { value: "meta_ads", label: "Meta ad", channel: "paid" },
  { value: "linkedin_ads", label: "LinkedIn ad", channel: "paid" },
  { value: "tiktok_ads", label: "TikTok ad", channel: "paid" },
];

function ConceptCard({ angle, concept, onBrief }: { angle: Angle; concept: Concept; onBrief: (b: Brief) => void }) {
  const gen = useGenerate();
  const update = useUpdateConcept();
  const promote = usePromoteConcept();
  const [open, setOpen] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [mechanic, setMechanic] = useState("");
  const [hook, setHook] = useState<string>(angle.hooks.find((h) => h.status === "winner")?.code ?? angle.hooks[0]?.code ?? "");
  const [platform, setPlatform] = useState<string>(concept.channels.includes("paid") && !concept.channels.includes("organic") ? "meta_ads" : "linkedin");
  const channel = PLATFORM_CHOICES.find((p) => p.value === platform)?.channel ?? "organic";
  return (
    <div className={cn("rounded-xl border p-3", concept.status === "briefed" && "bg-muted/30")}>
      <div className="flex items-start gap-2">
        <Clapperboard className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--status-purple))]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
            <span className="font-mono">{concept.code}</span>
            {concept.creative_format && (
              <span className="inline-flex items-center gap-1 rounded bg-[hsl(var(--status-purple))]/10 px-1.5 font-medium text-[hsl(var(--status-purple))]"><Repeat className="h-3 w-3" />{concept.creative_format} episode</span>
            )}
            {concept.format && <span className="capitalize">{nice(concept.format)}</span>}
            <span>{concept.channels.join(" + ")}</span>
            {concept.status !== "idea" && <StatusBadge status={concept.status} />}
          </div>
          <p className="mt-0.5 font-medium leading-snug">{concept.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{concept.premise}</p>
          {concept.visual && <p className="mt-1.5 text-xs"><span className="font-medium text-foreground/70">First 3 seconds: </span><span className="text-muted-foreground">{concept.visual}</span></p>}
          {concept.why && <p className="mt-1 text-xs italic text-muted-foreground">{concept.why}</p>}
        </div>
      </div>
      {open ? (
        <div className="mt-3 space-y-2 rounded-lg bg-muted/40 p-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={hook} onValueChange={setHook}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Opening hook" /></SelectTrigger>
              <SelectContent>
                {angle.hooks.filter((h) => h.status !== "loser").map((h) => <SelectItem key={h.id} value={h.code} className="text-xs"><span className="font-mono">{h.code.split("-").pop()}</span> {h.text.slice(0, 60)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={platform} onValueChange={setPlatform}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{PLATFORM_CHOICES.map((p) => <SelectItem key={p.value} value={p.value} className="text-xs">{p.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="cta"
              size="sm"
              className="h-7 text-xs"
              disabled={gen.isPending}
              onClick={() => gen.mutate({ mode: "brief", angle: angle.code, concept: concept.code, hook: hook || undefined, channel, platform }, {
                onSuccess: (r) => { setOpen(false); toast.success(`${r.brief?.code} drafted`); if (r.brief) onBrief(r.brief); },
                onError: (e) => toast.error(e.message),
              })}
            >
              {gen.isPending ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Writing the brief…</> : <><Sparkles className="mr-1.5 h-3.5 w-3.5" />Write the brief</>}
            </Button>
          </div>
        </div>
      ) : promoting ? (
        <div className="mt-3 space-y-2 rounded-lg bg-muted/40 p-2.5">
          <p className="text-xs text-muted-foreground">A format is what you could repeat with any message. What is the one rule every episode would follow?</p>
          <Input autoFocus value={mechanic} onChange={(e) => setMechanic(e.target.value)} placeholder="e.g. Fruit contestants fight on a reality show; the loser always made the mistake our buyer makes" className="h-8 text-xs" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPromoting(false)}>Cancel</Button>
            <Button
              variant="cta"
              size="sm"
              className="h-7 text-xs"
              disabled={promote.isPending || mechanic.trim().length < 10}
              onClick={() => promote.mutate({ concept: concept.code, mechanic: mechanic.trim(), kind: "series" }, {
                onSuccess: (r) => { setPromoting(false); toast.success(`${r.formats[0]?.code} created. Apply it to other angles from the Formats tab.`); },
                onError: (e) => toast.error(e.message),
              })}
            >
              {promote.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Repeat className="mr-1.5 h-3.5 w-3.5" />}Make it a format
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setOpen(true)}><Sparkles className="mr-1.5 h-3.5 w-3.5" />Brief it</Button>
          {!concept.creative_format && <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={() => setPromoting(true)}><Repeat className="mr-1.5 h-3.5 w-3.5" />Make it a format</Button>}
          {concept.status === "idea" && <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" disabled={update.isPending} onClick={() => update.mutate({ code: concept.code, status: "retired" }, { onError: (e) => toast.error(e.message) })}>Drop</Button>}
        </div>
      )}
    </div>
  );
}

function AngleSheet({ angle, briefs, onClose, onOpenBrief }: { angle: Angle | null; briefs: Brief[]; onClose: () => void; onOpenBrief: (b: Brief) => void }) {
  const setStatus = useSetAngleStatus();
  const gen = useGenerate();
  const [pending, setPending] = useState<"hooks" | "concepts" | null>(null);
  if (!angle) return null;
  const set = (status: string) => setStatus.mutate({ code: angle.code, status }, { onSuccess: () => toast.success(`${angle.code} marked ${status}`), onError: (e) => toast.error(e.message) });
  const more = (mode: "hooks" | "concepts") => {
    setPending(mode);
    gen.mutate({ mode, angle: angle.code, count: mode === "hooks" ? 5 : 3 }, {
      onSuccess: (r) => toast.success(`${(r.hooks ?? r.concepts ?? []).length} new ${mode}`),
      onError: (e) => toast.error(e.message),
      onSettled: () => setPending(null),
    });
  };
  const MoreButton = ({ mode }: { mode: "hooks" | "concepts" }) => (
    <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={gen.isPending} onClick={() => more(mode)}>
      {pending === mode ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5 text-[hsl(var(--status-purple))]" />}
      {pending === mode ? "Thinking…" : `More ${mode}`}
    </Button>
  );
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="space-y-2 text-left">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{angle.code}</span>
            <StatusBadge status={angle.status} />
            <span className="capitalize">{nice(angle.kind)} · {nice(angle.awareness)} aware · {angle.evidence_count} evidence</span>
          </div>
          <SheetTitle className="text-xl leading-snug">{angle.name}</SheetTitle>
          <p className="text-sm text-muted-foreground">{angle.thesis}</p>
        </SheetHeader>
        <div className="mt-6 space-y-7">
          {(angle.organic || angle.paid) && (
            <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
              <OrganicResult o={angle.organic} />
              {angle.paid ? <PaidResult p={angle.paid} /> : <span className="text-xs text-muted-foreground/70">No ad results yet</span>}
            </div>
          )}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Concepts</h4>
              <MoreButton mode="concepts" />
            </div>
            {(angle.concepts ?? []).length ? (
              <div className="space-y-2">{(angle.concepts ?? []).map((c) => <ConceptCard key={c.id} angle={angle} concept={c} onBrief={onOpenBrief} />)}</div>
            ) : <p className="text-sm text-muted-foreground">No concepts yet. A concept is what the post or ad actually is: who is on screen, what happens, the first 3 seconds.</p>}
          </section>
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Hooks</h4>
              <MoreButton mode="hooks" />
            </div>
            {angle.hooks.length ? (
              <ul className="space-y-1.5">
                {angle.hooks.map((h) => (
                  <li key={h.id} className={cn("flex gap-2 rounded-lg border px-3 py-2 text-sm", h.status === "winner" && "border-[hsl(var(--status-success))]/50 bg-[hsl(var(--status-success))]/5")}>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{h.code.split("-").pop()}</span>
                    <span className={cn("flex-1", h.status === "loser" && "text-muted-foreground line-through")}>{h.text}</span>
                    {h.status === "winner" && <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--status-success))]" />}
                    <span className="shrink-0 text-[11px] capitalize text-muted-foreground">{nice(h.type)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No hooks yet.</p>}
          </section>
          <section>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Briefs</h4>
            {briefs.length ? (
              <div className="divide-y rounded-lg border">
                {briefs.map((b) => (
                  <button key={b.id} type="button" onClick={() => onOpenBrief(b)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/40">
                    <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">{b.code}</span>
                    <span className="min-w-0 flex-1 truncate">{b.hook?.text ?? nice(b.format)}</span>
                    <span className="text-[11px] capitalize text-muted-foreground">{b.channel} · {nice(b.platform)}</span>
                    <StatusBadge status={b.status} />
                  </button>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No briefs yet. Brief a concept above.</p>}
          </section>
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {angle.status !== "winner" && <Button variant="outline" size="sm" disabled={setStatus.isPending} onClick={() => set("winner")}><Crown className="mr-1.5 h-3.5 w-3.5" />Mark winner</Button>}
            {angle.status !== "loser" && <Button variant="outline" size="sm" disabled={setStatus.isPending} onClick={() => set("loser")}>Mark lost</Button>}
            <Button variant="outline" size="sm" className="ml-auto text-muted-foreground hover:text-destructive" disabled={setStatus.isPending} onClick={() => { set("retired"); onClose(); }}>Retire angle</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FirstRun() {
  const queue = useQueueRequest();
  const gen = useGenerate();
  const ask = (input: { instruction?: string; kind?: "mine_voc" }) =>
    queue.mutate(input, { onSuccess: (d) => toast.success(d.already_queued ? "Already waiting for your agent." : "Sent to your agent."), onError: (e) => toast.error(e.message) });
  const steps = [
    { icon: MessageSquareQuote, title: "Customer words", body: "Your agent pulls verbatim pains, objections and phrases from your replies." },
    { icon: Lightbulb, title: "Angles and hooks", body: "It turns them into angles with evidence, and 3 to 5 hooks per angle." },
    { icon: Megaphone, title: "Briefs you approve", body: "One brief per angle and hook, for posts and ads. Nothing goes out without you." },
    { icon: Trophy, title: "What won, and why", body: "Results come back by angle and hook. Each decided test becomes a learning." },
  ];
  return (
    <SurfaceCard className="overflow-hidden">
      <div className="grid sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <div key={s.title} className={cn("p-5", i % 2 === 1 && "sm:border-l", i >= 2 && "border-t xl:border-t-0", i === 2 && "xl:border-l", i === 1 && "border-t sm:border-t-0")}>
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[hsl(var(--status-purple))]/15 to-primary/10">
                <s.icon className="h-4 w-4 text-[hsl(var(--status-purple))]" />
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">0{i + 1}</span>
              {i < steps.length - 1 && <ArrowRight className="ml-auto hidden h-4 w-4 text-muted-foreground/40 xl:block" />}
            </div>
            <p className="mt-3 font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-5 py-3">
        <span className="mr-auto text-sm text-muted-foreground">Angles are built from your customer words, trending posts and past learnings.</span>
        <Button variant="outline" size="sm" disabled={queue.isPending} onClick={() => ask({ kind: "mine_voc" })}>Have my Claude mine our replies</Button>
        <Button
          variant="cta"
          size="sm"
          disabled={gen.isPending}
          onClick={() => gen.mutate({ mode: "angles", count: 3 }, { onSuccess: (r) => toast.success(`${r.angles?.length ?? 0} angles added`), onError: (e) => toast.error(e.message) })}
        >
          {gen.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
          {gen.isPending ? "Writing angles…" : "Generate our first angles"}
        </Button>
      </div>
    </SurfaceCard>
  );
}

export function MapView() {
  const { data, isLoading, error } = useStrategyBoard();
  const { data: briefData } = useCreativeBriefs();
  const [filter, setFilter] = useState<string | null>(null);
  const [openAngle, setOpenAngle] = useState<string | null>(null);
  const [openBrief, setOpenBrief] = useState<Brief | null>(null);

  const briefsByAngle = useMemo(() => {
    const m = new Map<string, Brief[]>();
    for (const b of briefData?.briefs ?? []) if (b.angle?.id && b.status !== "killed") m.set(b.angle.id, [...(m.get(b.angle.id) ?? []), b]);
    return m;
  }, [briefData]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!data) return null;
  if (!data.angles.length) return <FirstRun />;

  const counts = Object.fromEntries(ANGLE_FILTERS.map(([, s]) => [s ?? "all", s ? data.angles.filter((a) => a.status === s).length : data.angles.length]));
  const angles = [...data.angles]
    .filter((a) => !filter || a.status === filter)
    .sort((a, b) => ANGLE_ORDER.indexOf(a.status) - ANGLE_ORDER.indexOf(b.status));
  const current = data.angles.find((a) => a.id === openAngle) ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {ANGLE_FILTERS.map(([label, s]) => (
          <button
            key={label}
            type="button"
            onClick={() => setFilter(s)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              filter === s ? "border-foreground bg-foreground text-background" : "bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {label} <span className="ml-0.5 tabular-nums opacity-70">{counts[s ?? "all"]}</span>
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="divide-y">
          {angles.length ? angles.map((a) => (
            <Lane key={a.id} angle={a} briefs={briefsByAngle.get(a.id) ?? []} onOpenAngle={() => setOpenAngle(a.id)} onOpenBrief={setOpenBrief} />
          )) : <p className="px-4 py-8 text-center text-sm text-muted-foreground">No angles with this status.</p>}
        </div>
      </div>
      <AngleSheet angle={current} briefs={current ? briefsByAngle.get(current.id) ?? [] : []} onClose={() => setOpenAngle(null)} onOpenBrief={setOpenBrief} />
      <BriefDetail brief={openBrief && briefData ? briefData.briefs.find((b) => b.id === openBrief.id) ?? openBrief : null} onClose={() => setOpenBrief(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Voice of customer: a quote wall
// ---------------------------------------------------------------------------

const VOC_KINDS: Array<{ id: string; label: string; accent: string }> = [
  { id: "pain", label: "Pains", accent: "border-l-rose-500" },
  { id: "desire", label: "Desires", accent: "border-l-emerald-500" },
  { id: "objection", label: "Objections", accent: "border-l-amber-500" },
  { id: "trigger", label: "Triggers", accent: "border-l-sky-500" },
  { id: "phrase", label: "Phrases", accent: "border-l-violet-500" },
  { id: "proof", label: "Proof", accent: "border-l-teal-500" },
  { id: "alternative", label: "Alternatives", accent: "border-l-slate-400" },
];
const ACCENT = Object.fromEntries(VOC_KINDS.map((k) => [k.id, k.accent]));

export function VoiceView() {
  const [kind, setKind] = useState<string | undefined>();
  const { data, isLoading, error } = useVoc(kind);
  const { data: board } = useStrategyBoard();
  const counts = board?.voice_of_customer.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {[{ id: undefined as string | undefined, label: "All" }, ...VOC_KINDS].map((k) => (
          <button
            key={k.id ?? "all"}
            type="button"
            onClick={() => setKind(k.id)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              kind === k.id ? "border-foreground bg-foreground text-background" : "bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            {k.label} <span className="ml-0.5 tabular-nums opacity-70">{k.id ? counts[k.id] ?? 0 : total}</span>
          </button>
        ))}
      </div>
      {isLoading ? <Loading /> : error ? <ErrorNote error={error} /> : !data?.snippets.length ? (
        <Empty title="Collect your first customer words" body="Your agent pulls verbatim quotes from inbox replies, or from calls, reviews and surveys you share with it. Every angle should trace back to one." />
      ) : (
        <div className="columns-1 gap-3 md:columns-2 2xl:columns-3">
          {data.snippets.map((s) => (
            <figure key={s.id} className={cn("mb-3 break-inside-avoid rounded-xl border border-l-[3px] bg-card p-4", ACCENT[s.kind])}>
              <blockquote className="text-[15px] leading-relaxed">“{s.quote}”</blockquote>
              <figcaption className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="font-medium capitalize text-foreground/70">{s.kind}</span>
                <span>·</span>
                <span className="capitalize">{nice(s.source)}</span>
                <span className="ml-auto">{formatDistanceToNowStrict(new Date(s.created_at), { addSuffix: true })}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Briefs: a board by status
// ---------------------------------------------------------------------------

export function BriefDetail({ brief, onClose }: { brief: Brief | null; onClose: () => void }) {
  const update = useUpdateBriefStatus();
  const toIdea = useBriefToIdea();
  if (!brief) return null;
  const set = (status: string) =>
    update.mutate({ code: brief.code, status }, { onSuccess: () => toast.success(`${brief.code} ${nice(status)}`), onError: (e) => toast.error(e.message) });
  const facts: Array<[string, string | null]> = [
    ["Audience", brief.audience_note], ["Proof", brief.proof], ["Call to action", brief.cta],
    ["Objective", nice(brief.objective)], ["Destination", brief.destination_url], ["Notes", brief.notes],
  ];
  return (
    <Sheet open={!!brief} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="space-y-2 text-left">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{brief.code}</span>
            <StatusBadge status={brief.status} />
            <span className="capitalize">{brief.channel} · {nice(brief.platform)} · {nice(brief.format)}</span>
          </div>
          <SheetTitle className="text-xl leading-snug">{brief.hook?.text ?? brief.angle?.name ?? "Brief"}</SheetTitle>
          {brief.angle && <p className="text-sm text-muted-foreground"><span className="font-mono text-xs">{brief.angle.code}</span> {brief.angle.name}</p>}
        </SheetHeader>
        <div className="mt-6 space-y-6 text-sm">
          {brief.beats.length > 0 && (
            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Beats</h4>
              <ol className="relative space-y-3 border-l pl-4">
                {brief.beats.map((b, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border bg-background" />
                    <span className="font-mono text-[11px] text-muted-foreground">{b.t ?? `Beat ${i + 1}`}</span>
                    <p>{b.says}</p>
                    {b.shows && <p className="text-xs text-muted-foreground">Shows: {b.shows}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {facts.filter(([, v]) => v).map(([label, v]) => (
              <section key={label} className={cn(label === "Notes" && "sm:col-span-2")}>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h4>
                <p className="break-words">{v}</p>
              </section>
            ))}
          </div>
          {brief.ad_name && (
            <section className="rounded-xl border bg-muted/30 p-3">
              <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Name the ad exactly</h4>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1.5 text-xs">{brief.ad_name}</code>
                <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(brief.ad_name!); toast.success("Ad name copied"); }}>
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copy
                </Button>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">The Meta sync links the ad to this brief, its angle and hook by these codes.</p>
            </section>
          )}
          {brief.assets.length > 0 && <p className="text-xs text-muted-foreground">{brief.assets.length} linked post{brief.assets.length === 1 ? "" : "s"} or ad{brief.assets.length === 1 ? "" : "s"}.</p>}
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {brief.status === "draft" && (
              <Button variant="cta" disabled={update.isPending} onClick={() => set("approved")}><Check className="mr-1 h-4 w-4" /> Approve</Button>
            )}
            {brief.channel === "organic" && !brief.content_idea_id && ["draft", "approved"].includes(brief.status) && (
              <Button
                variant={brief.status === "approved" ? "cta" : "outline"}
                disabled={toIdea.isPending}
                onClick={() => toIdea.mutate({ code: brief.code }, { onSuccess: (r) => toast.success(r.next_step ?? "Idea created"), onError: (e) => toast.error(e.message) })}
              >
                {toIdea.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Lightbulb className="mr-1 h-4 w-4" />} Send to Ideas
              </Button>
            )}
            {!["killed", "done"].includes(brief.status) && (
              <Button variant="outline" className="ml-auto text-muted-foreground hover:text-destructive" disabled={update.isPending} onClick={() => set("killed")}><X className="mr-1 h-4 w-4" /> Kill</Button>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const COLUMNS = [
  { id: "draft", label: "To approve" },
  { id: "approved", label: "Approved" },
  { id: "in_production", label: "In production" },
  { id: "live", label: "Live" },
  { id: "done", label: "Done" },
];

export function BriefsView() {
  const [showKilled, setShowKilled] = useState(false);
  const [open, setOpen] = useState<Brief | null>(null);
  const { data, isLoading, error } = useCreativeBriefs();
  const update = useUpdateBriefStatus();
  const briefs = data?.briefs ?? [];
  const cols = showKilled ? [...COLUMNS, { id: "killed", label: "Killed" }] : COLUMNS;

  if (isLoading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!briefs.length) return <Empty title="Write your first brief" body="A brief is one angle plus one hook, for one post or ad. Your agent writes them as drafts; you approve them here." />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <Switch id="show-killed" checked={showKilled} onCheckedChange={setShowKilled} />
        <label htmlFor="show-killed">Show killed</label>
      </div>
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {cols.map((col) => {
          const items = briefs.filter((b) => b.status === col.id);
          return (
            <div key={col.id} className={cn("flex shrink-0 flex-col rounded-xl bg-muted/40 p-2 transition-[width]", items.length ? "w-[250px]" : "w-[132px]")}>
              <div className="flex items-center gap-2 px-1.5 pb-2 pt-1 text-xs font-semibold">
                <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[col.id])} />
                {col.label}
                <span className="ml-auto tabular-nums text-muted-foreground">{items.length}</span>
              </div>
              <div className="space-y-2">
                {items.map((b) => (
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setOpen(b)}
                    onKeyDown={(e) => e.key === "Enter" && setOpen(b)}
                    className="cursor-pointer rounded-lg border bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      {b.channel === "paid" ? <Megaphone className="h-3 w-3" /> : <MessageSquareQuote className="h-3 w-3" />}
                      <span className="font-mono">{b.code}</span>
                      <span className="truncate capitalize">· {nice(b.platform)} · {nice(b.format)}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-3 text-sm font-medium leading-snug">{b.hook?.text ?? b.angle?.name}</p>
                    {b.angle && <p className="mt-1 truncate text-[11px] text-muted-foreground"><span className="font-mono">{b.angle.code}</span> {b.angle.name}</p>}
                    {b.status === "draft" && (
                      <Button
                        variant="cta"
                        size="sm"
                        className="mt-2.5 h-7 w-full text-xs"
                        disabled={update.isPending}
                        onClick={(e) => { e.stopPropagation(); update.mutate({ code: b.code, status: "approved" }, { onSuccess: () => toast.success(`${b.code} approved`), onError: (err) => toast.error(err.message) }); }}
                      >
                        <Check className="mr-1 h-3.5 w-3.5" />Approve
                      </Button>
                    )}
                  </div>
                ))}
                {!items.length && <p className="px-1.5 py-3 text-center text-[11px] text-muted-foreground/70">Empty</p>}
              </div>
            </div>
          );
        })}
      </div>
      <BriefDetail brief={open ? briefs.find((b) => b.id === open.id) ?? open : null} onClose={() => setOpen(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tests: head to head
// ---------------------------------------------------------------------------

interface TestVariant {
  brief_id: string;
  code: string;
  organic: { posts: number; impressions: number | null; avg_lift: number | null; avg_engagement_rate?: number | null; confident: boolean } | null;
  paid: PaidRow | null;
}

const METRIC: Record<string, { label: string; read: (v: TestVariant) => number | null; lowerWins?: boolean; unit?: string }> = {
  engagement_lift: { label: "lift", read: (v) => v.organic?.avg_lift ?? null, unit: "×" },
  engagement_rate: { label: "engagement rate", read: (v) => v.organic?.avg_engagement_rate ?? null, unit: "%" },
  hook_rate: { label: "hook rate", read: (v) => v.paid?.hook_rate ?? null, unit: "%" },
  hold_rate: { label: "hold rate", read: (v) => v.paid?.hold_rate ?? null, unit: "%" },
  ctr: { label: "CTR", read: (v) => v.paid?.ctr ?? null, unit: "%" },
  cpa: { label: "CPA", read: (v) => v.paid?.cpa ?? null, lowerWins: true },
  roas: { label: "ROAS", read: (v) => v.paid?.roas ?? null, unit: "×" },
};

function sampleShare(t: { channel: string; min_sample?: Record<string, number> }, v: TestVariant): number | null {
  const need = t.min_sample?.impressions_per_variant;
  const have = t.channel === "paid" ? v.paid?.impressions : v.organic?.impressions;
  if (!need) return null;
  return Math.min(100, Math.round(((Number(have) || 0) / need) * 100));
}

export function TestsView() {
  const { data, isLoading, error } = useCreativeTests();
  if (isLoading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!data?.tests.length) return <Empty title="Plan your first test" body="A test pits two or more briefs against each other that differ in one thing: the hook, the angle or the format. Ask your agent to plan one." />;
  return (
    <div className="grid gap-3 xl:grid-cols-2">
      {data.tests.map((t) => {
        const m = METRIC[t.primary_metric] ?? METRIC.engagement_lift;
        const variants = (t.variants ?? []) as TestVariant[];
        const values = variants.map((v) => ({ v, value: m.read(v) === null ? null : Number(m.read(v)) }));
        const known = values.filter((x): x is { v: TestVariant; value: number } => x.value !== null);
        const max = Math.max(1e-9, ...known.map((x) => x.value));
        const min = Math.min(...known.map((x) => x.value));
        const leader = known.length > 1 ? [...known].sort((a, b) => (m.lowerWins ? a.value - b.value : b.value - a.value))[0].v.brief_id : null;
        return (
          <div key={t.id} className="flex flex-col rounded-xl border bg-card p-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="font-mono">{t.code}</span>
                  <span>·</span><span className="capitalize">{nice(t.variable)} test</span>
                  <span>·</span><span className="capitalize">{t.channel}</span>
                  <span>·</span><span>judged on {m.label}</span>
                </div>
                <p className="mt-1 font-semibold leading-snug">{t.hypothesis}</p>
              </div>
              <StatusBadge status={t.status} />
            </div>
            <div className="mt-4 space-y-3">
              {values.map(({ v, value }) => {
                const won = t.winner_brief_id === v.brief_id;
                const leading = !t.winner_brief_id && leader === v.brief_id;
                const sample = sampleShare(t as { channel: string; min_sample?: Record<string, number> }, v);
                const width = value === null ? 0 : Math.max(3, m.lowerWins ? (min / value) * 100 : (value / max) * 100);
                return (
                  <div key={v.brief_id}>
                    <div className="mb-1 flex items-center gap-2 text-sm">
                      <span className="font-mono text-xs">{v.code}</span>
                      {won && <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[hsl(var(--status-success))]"><Trophy className="h-3 w-3" />Winner</span>}
                      {leading && <span className="text-[11px] text-muted-foreground">leading</span>}
                      <span className="ml-auto font-semibold tabular-nums">{value === null ? "–" : `${value}${m.unit ?? ""}`}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full", won ? "bg-[hsl(var(--status-success))]" : leading ? "bg-[hsl(var(--status-purple))]" : "bg-foreground/30")}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                    {sample !== null && t.status === "running" && (
                      <div className="mt-1 text-[11px] text-muted-foreground">{sample >= 100 ? "Enough data to judge" : `${sample}% of the sample needed`}</div>
                    )}
                  </div>
                );
              })}
              {variants.length < 2 && <p className="text-xs text-muted-foreground">Needs at least two briefs to compare.</p>}
            </div>
            {t.decision && <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">{t.decision}</p>}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Learnings: a timeline
// ---------------------------------------------------------------------------

export function LearningsView() {
  const { data, isLoading, error } = useCreativeLearnings();
  if (isLoading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!data?.length) return <Empty title="Decide a test to learn from it" body="Each decided test and weekly review adds what we now believe, with the numbers. Every later session starts from here." />;
  return (
    <ol className="relative ml-2 space-y-5 border-l pl-6">
      {data.map((l) => (
        <li key={l.id} className="relative">
          <span className="absolute -left-[31px] top-1 grid h-4 w-4 place-items-center rounded-full border bg-background">
            <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--status-success))]" />
          </span>
          <div className="text-[11px] text-muted-foreground">
            {format(new Date(l.created_at), "d MMM yyyy")}{l.created_by_label ? ` · ${l.created_by_label}` : ""}
          </div>
          <p className="mt-1 max-w-3xl text-[15px] leading-relaxed">{l.summary}</p>
          {l.tags?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {l.tags.map((t) => <Badge key={t} variant="secondary" className="text-[10px] font-normal">{t}</Badge>)}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
