import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, ImagePlus, Loader2, Megaphone, RefreshCw, Rocket, Send, Sparkles, Trash2, TrendingUp, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { hubPath } from "@/components/hub/hubs";
import { cn } from "@/lib/utils";
import { useAutopilots } from "@/hooks/useAutopilots";
import { usePublishingAccounts } from "@/hooks/useScheduler";
import { ConceptLearningPanel, ConceptSources, ProductionHandoff } from "@/components/strategy/ConceptWorkflow";
import {
  useConceptVisual, useConcepts, useCreativeConcept, useGenerate, useLaunchConcept, useUpdateConcept, useWinners,
  type ConceptChange, type ConceptRow, type LaunchResult, type Winner, type WinnerSource,
} from "@/hooks/useCreativeStrategy";

const nice = (s: string | null | undefined) => (s ?? "").replace(/_/g, " ");
const platformName = (platform: string) => ({
  linkedin: "LinkedIn", facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube",
  meta_ads: "Meta Ads", linkedin_ads: "LinkedIn Ads", google_ads: "Google Ads", tiktok_ads: "TikTok Ads", youtube_ads: "YouTube Ads",
})[platform.toLowerCase()] ?? nice(platform);
const isPaid = (c: ConceptRow) => !!c.platform?.endsWith("_ads") || c.channels.includes("paid") && !c.channels.includes("organic");
const hasHandoff = (c: ConceptRow) => c.status === "launched" || !!c.launched_at || !!c.post_group_id || c.status === "briefed" && !!c.content_idea_id;

function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: NoInfer<T>) => void; options: Array<[NoInfer<T>, string, number?]> }) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-0.5">
      {options.map(([id, label, n]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          aria-label={n ? `${label} (${n})` : undefined}
          onClick={() => onChange(id)}
          className={cn("rounded-md px-2.5 py-1 text-[13px] transition-colors", value === id ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {label}{n ? <span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">{n}</span> : null}
        </button>
      ))}
    </div>
  );
}

function ChannelTag({ c }: { c: ConceptRow }) {
  const paid = isPaid(c);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium backdrop-blur", paid ? "bg-[hsl(var(--status-warning))]/90 text-black" : "bg-background/90 text-foreground")}>
      {paid ? <Megaphone className="h-3 w-3" /> : <Send className="h-3 w-3" />}
      {paid ? "Paid ad" : "Organic post"}{c.platform ? ` · ${platformName(c.platform)}` : ""}
    </span>
  );
}

function Lift({ c }: { c: ConceptRow }) {
  const r = c.result;
  if (!r || r.avg_lift === null) return <span className="text-xs text-muted-foreground">{
    c.measurement_state === "unavailable" ? "Performance data unavailable"
      : c.measurement_state === "measured" ? "Metrics available · baseline pending"
      : c.measurement_state === "unmeasured" || r?.published ? "Published · metrics pending"
      : c.measurement_state === "external" || isPaid(c) ? "Ad pack prepared · review external results"
      : c.measurement_state === "awaiting_publication" || c.content_idea_id || c.post_group_id ? "Awaiting publication"
      : "Ready for production"
  }</span>;
  const good = r.avg_lift >= 1.2, bad = r.avg_lift < 0.8;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium tabular-nums", good ? "text-[hsl(var(--status-success))]" : bad ? "text-[hsl(var(--status-danger))]" : "text-muted-foreground")}>
      <TrendingUp className="h-3.5 w-3.5" />{r.avg_lift.toFixed(1)}× usual engagement rate
    </span>
  );
}

/** The concept's image, or what the image will be, with the button that makes it. */
function Visual({ c, className, onMake, making }: { c: ConceptRow; className?: string; onMake?: () => void; making: boolean }) {
  const busy = making || c.visual_status === "generating";
  if (c.visual_url) {
    return (
      <div className={cn("relative overflow-hidden bg-muted", className)}>
        <img src={c.visual_url} alt={c.visual ?? c.title} loading="lazy" className="h-full w-full object-contain" />
        {busy && <div className="absolute inset-0 grid place-items-center bg-background/70"><Loader2 className="h-5 w-5 animate-spin" /></div>}
      </div>
    );
  }
  return (
    <div className={cn("relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-muted via-muted/60 to-background gap-3 p-4", className)}>
      <p className="line-clamp-6 text-[13px] italic leading-relaxed text-muted-foreground">{c.visual ?? "Create an image from the saved visual direction."}</p>
      {c.visual_status === "failed" && c.visual_error && <p className="line-clamp-2 text-[11px] text-[hsl(var(--status-danger))]">{c.visual_error}</p>}
      {onMake && (
        <Button
          variant="outline"
          size="sm"
          className="self-start bg-background"
          disabled={busy}
          onClick={(e) => { e.stopPropagation(); onMake(); }}
        >
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="mr-1.5 h-3.5 w-3.5" />}
          {busy ? "Making the visual" : "Create visual"}
        </Button>
      )}
    </div>
  );
}

function useMakeVisual() {
  const visual = useConceptVisual();
  const [making, setMaking] = useState<string | null>(null);
  const make = (code: string, direction?: string) => {
    setMaking(code);
    visual.mutate({ code, direction }, {
      onSuccess: () => toast.success(`${code}: visual ready`),
      onError: (e) => toast.error(e.message),
      onSettled: () => setMaking(null),
    });
  };
  return { making, make };
}

function ConceptCard({ c, onOpen, onMake, making }: { c: ConceptRow; onOpen: () => void; onMake: () => void; making: boolean }) {
  const launched = hasHandoff(c);
  return (
    <SurfaceCard className="flex flex-col overflow-hidden">
      {c.visual_url && <Visual c={c} className="aspect-video" making={making} />}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ChannelTag c={c} />
          {!launched && c.status === "approved" && <span className="text-xs text-muted-foreground">Approved</span>}
        </div>
        <div className="space-y-1">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug">{c.title}</h3>
          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{c.hook ?? c.premise}</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          {launched ? <Lift c={c} /> : c.learning ? <span className="text-xs text-muted-foreground">Learning recorded</span> : !c.visual_url && (c.visual || c.visual_prompt) ? (
            <Button variant="ghost" size="sm" disabled={making} onClick={onMake}>
              {making ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="mr-1.5 h-3.5 w-3.5" />}
              {making ? "Creating visual…" : "Create visual"}
            </Button>
          ) : <span />}
          <Button variant="outline" size="sm" onClick={onOpen} aria-label={`${launched ? "View" : "Open draft"} ${c.title}`}>
            {launched ? "View concept" : "Open draft"}
          </Button>
        </div>
      </div>
    </SurfaceCard>
  );
}

function CopyRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border bg-background px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{value}</p>
      </div>
      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Copy ${label}`} onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied")).catch(() => toast.error("Clipboard unavailable"))}>
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function DraftCopy({ concept, editable }: { concept: ConceptRow; editable: boolean }) {
  const [draft, setDraft] = useState<{ hook: string; body: string; cta: string } | null>(null);
  const update = useUpdateConcept();
  const copyLabel = isPaid(concept) ? "Ad copy" : "Post copy";

  if (!draft) return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Draft copy</h3>
        {editable && <Button variant="outline" size="sm" onClick={() => {
          update.reset();
          setDraft({ hook: concept.hook ?? "", body: concept.body ?? concept.premise, cta: concept.cta ?? "" });
        }}>Edit copy</Button>}
      </div>
      <CopyRow label="Hook" value={concept.hook} />
      <CopyRow label={copyLabel} value={concept.body ?? concept.premise} />
      <CopyRow label="Call to action" value={concept.cta} />
    </div>
  );

  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const { hook, body, cta } = draft;
      update.mutate({ code: concept.code, hook: hook.trim(), body: body.trim(), cta: cta.trim() }, {
        onSuccess: () => { setDraft(null); toast.success("Copy saved"); },
      });
    }}>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Hook</span>
        <Input value={draft.hook} maxLength={400} onChange={(event) => setDraft({ ...draft, hook: event.target.value })} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>{copyLabel}</span>
        <Textarea value={draft.body} maxLength={5000} required rows={5} onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Call to action</span>
        <Input value={draft.cta} maxLength={300} onChange={(event) => setDraft({ ...draft, cta: event.target.value })} />
      </label>
      {update.error && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="cta" disabled={update.isPending || !draft.body.trim()}>{update.isPending ? "Saving…" : "Save copy"}</Button>
        <Button type="button" variant="outline" disabled={update.isPending} onClick={() => setDraft(null)}>Cancel</Button>
      </div>
    </form>
  );
}

/** Where an organic concept goes: a draft on chosen accounts, or into a posting plan. */
function LaunchPanel({ c, onDone }: { c: ConceptRow; onDone: (r: LaunchResult) => void }) {
  const paid = isPaid(c);
  const launch = useLaunchConcept();
  const { offered, isLoading } = usePublishingAccounts();
  const { data: plans } = useAutopilots();
  const [route, setRoute] = useState<"accounts" | "plan">("accounts");
  const [picked, setPicked] = useState<string[]>([]);
  const [plan, setPlan] = useState<string>("");
  const run = (body: { accounts?: string[]; autopilot_id?: string }) =>
    launch.mutate({ code: c.code, ...body }, { onSuccess: (r) => { toast.success(r.note); onDone(r); } });

  if (paid) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Prepare the ad name, headline, text and available visual for your media buyer.</p>
        <Button variant="cta" disabled={launch.isPending} onClick={() => run({})}>
          {launch.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Rocket className="mr-1.5 h-4 w-4" />}Get the ad pack
        </Button>
        {launch.error && <p role="alert" className="text-sm text-destructive">{launch.error.message}</p>}
      </div>
    );
  }
  const usable = offered.filter((a) => a.isActive && a.isValid);
  return (
    <div className="space-y-3">
      <Chips value={route} onChange={setRoute} options={[["accounts", "Calendar draft"], ["plan", "Posting plan or Ideas"]]} />
      {route === "accounts" ? (
        <>
          <p className="text-[13px] text-muted-foreground">Choose accounts to create a Calendar draft with the copy and any available visual. Schedule it from the Calendar when ready.</p>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-1.5">
            {isLoading ? <Skeleton className="h-9 w-full" /> : usable.length ? usable.map((a) => (
              <label key={a.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60">
                <Checkbox checked={picked.includes(a.id)} onCheckedChange={(v) => setPicked((p) => (v ? [...p, a.id] : p.filter((x) => x !== a.id)))} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="shrink-0 text-[11px] capitalize text-muted-foreground">{nice(a.platform)}</span>
              </label>
            )) : <div className="space-y-1 px-2 py-1.5 text-sm text-muted-foreground">
              <p>No publishing accounts available.</p>
              <Link to="/settings?tab=integrations" className="font-medium text-foreground underline underline-offset-2">Manage integrations</Link>
            </div>}
          </div>
          <Button variant="cta" disabled={!picked.length || launch.isPending} onClick={() => run({ accounts: picked })}>
            {launch.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Rocket className="mr-1.5 h-4 w-4" />}
            Create the draft{picked.length > 1 ? ` on ${picked.length} accounts` : ""}
          </Button>
        </>
      ) : (
        <>
          <p className="text-[13px] text-muted-foreground">Becomes an idea in the plan's pool. The plan's blueprint writes and designs the post on its next run.</p>
          <Select value={plan} onValueChange={setPlan}>
            <SelectTrigger><SelectValue placeholder="Choose a posting plan" /></SelectTrigger>
            <SelectContent>
              {(plans ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-2">
            <Button variant="cta" disabled={!plan || launch.isPending} onClick={() => run({ autopilot_id: plan })}>
              {launch.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Rocket className="mr-1.5 h-4 w-4" />}Add to the plan
            </Button>
            <Button variant="outline" disabled={launch.isPending} onClick={() => run({})}>Save to Ideas</Button>
          </div>
        </>
      )}
      {launch.error && <p role="alert" className="text-sm text-destructive">{launch.error.message}</p>}
    </div>
  );
}

function ConceptSheet({ c, showResults, onClose, onMake, making }: { c: ConceptRow | null; showResults: boolean; onClose: () => void; onMake: (code: string, direction?: string) => void; making: boolean }) {
  const [direction, setDirection] = useState("");
  const [panel, setPanel] = useState<"preview" | "handoff">(showResults ? "handoff" : "preview");
  const [pack, setPack] = useState<LaunchResult["ad_pack"] | null>(null);
  const update = useUpdateConcept();
  if (!c) return null;
  const launched = hasHandoff(c);
  const strategy = c.strategy;
  const strategyFields = [
    ["Objective", strategy?.objective],
    ["Audience", strategy?.audience],
    ["Insight", strategy?.insight],
    ["Hypothesis", strategy?.hypothesis ?? c.why],
    ["Success metric", strategy?.success_metric],
  ].filter((field): field is [string, string] => !!field[1]);
  return (
    <Sheet open onOpenChange={(o) => { if (!o) { setPack(null); setDirection(""); onClose(); } }}>
      <SheetContent className="w-full overflow-y-auto p-4 sm:max-w-xl sm:p-6">
        <SheetHeader className="pr-6 text-left">
          <div className="flex items-center gap-2"><ChannelTag c={c} /><span className="font-mono text-xs text-muted-foreground">{c.code}</span></div>
          <SheetTitle className="text-xl leading-snug">{c.title}</SheetTitle>
          <SheetDescription>
            {formatDistanceToNowStrict(new Date(c.created_at), { addSuffix: true })}
            {c.format ? ` · ${nice(c.format)}` : ""}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-6">
          <Chips value={panel} onChange={setPanel} options={[["preview", "Draft preview"], ["handoff", launched ? "Results" : "Use this concept"]]} />
          <div className="space-y-5" hidden={panel !== "preview"}>
            <DraftCopy concept={c} editable={!launched} />

            {(c.visual || c.visual_url || c.visual_prompt) && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Visual</h3>
                <Visual c={c} className={cn("rounded-xl", c.visual_url ? "[&>img]:h-auto [&>img]:max-h-[55dvh]" : "min-h-28")} onMake={c.visual || c.visual_prompt ? () => onMake(c.code) : undefined} making={making} />
                {c.visual && c.visual_url && <p className="text-[13px] italic text-muted-foreground">{c.visual}</p>}
                {c.visual_url && (
                  <div className="flex gap-2">
                    <Input value={direction} onChange={(e) => setDirection(e.target.value)} aria-label="Image revision instructions" placeholder="What should change?" />
                    <Button variant="outline" disabled={making} onClick={() => onMake(c.code, direction.trim() || undefined)}>
                      {making ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1.5 h-4 w-4" />}Redo
                    </Button>
                  </div>
                )}
              </section>
            )}

            {(strategyFields.length > 0 || c.inspired_by.length > 0 || !!strategy?.evidence?.length) && (
              <details className="group rounded-xl border p-4 text-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                  Why this idea? <ChevronDown className="h-4 w-4 text-muted-foreground group-open:rotate-180" />
                </summary>
                <dl className="mt-3 space-y-2.5">
                  {strategyFields.map(([label, value]) => (
                    <div key={label}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="text-muted-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
                {!!(strategy?.evidence?.length || c.inspired_by.length) && (
                  <div className="mt-3">
                    <p className="font-medium">Sources</p>
                    <ConceptSources evidence={strategy?.evidence?.length ? strategy.evidence : c.inspired_by} />
                  </div>
                )}
              </details>
            )}
          </div>

          <div className="space-y-5" hidden={panel !== "handoff"}>
            <section className="space-y-3">
              {pack ? (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium"><Check className="h-4 w-4 text-[hsl(var(--status-success))]" />Ad pack ready</p>
                  <CopyRow label="Ad name" value={pack.ad_name} />
                  <CopyRow label="Headline" value={pack.headline} />
                  <CopyRow label="Primary text" value={pack.primary_text} />
                  <CopyRow label="Call to action" value={pack.cta} />
                  {pack.visual_url && <Button variant="outline" size="sm" asChild><a href={pack.visual_url} target="_blank" rel="noreferrer"><ExternalLink className="mr-1.5 h-3.5 w-3.5" />Open the visual</a></Button>}
                </div>
              ) : launched ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Performance</h3>
                  <Lift c={c} />
                  {!!c.result?.published && (
                    <p className="text-sm text-muted-foreground">
                      {c.result.published.toLocaleString()} published
                      {c.result.impressions > 0 && ` · ${c.result.impressions.toLocaleString()} impressions or views`}
                      {typeof c.result.engagement_rate === "number" && ` · ${c.result.engagement_rate.toFixed(2)}% engagement rate`}
                    </p>
                  )}
                  {c.post_group_id && <div><Button variant="outline" size="sm" asChild><Link to={hubPath("calendar")}><ArrowUpRight className="mr-1.5 h-3.5 w-3.5" />Open the Calendar</Link></Button></div>}
                  {isPaid(c) && <LaunchPanel c={c} onDone={(result) => setPack(result.ad_pack ?? null)} />}
                </div>
              ) : (
                <>
                  <h3 className="text-sm font-semibold">{isPaid(c) ? "Prepare an ad pack" : "Choose where this draft goes"}</h3>
                  <LaunchPanel c={c} onDone={(r) => {
                    if (r.ad_pack) setPack(r.ad_pack);
                  }} />
                  <div className="space-y-2 rounded-lg border p-3">
                    <p className="text-sm text-muted-foreground">{isPaid(c) ? "Approve this concept for an agent to use." : "An agent needs your approval to create a Calendar draft from this concept."}</p>
                    {c.status === "approved" ? (
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium"><Check className="h-4 w-4" />Approved for agent use</span>
                    ) : (
                      <Button variant="outline" size="sm" disabled={update.isPending} onClick={() => update.mutate({ code: c.code, status: "approved" }, {
                        onSuccess: () => toast.success("Concept approved for agent use"),
                      })}>Approve for agent use</Button>
                    )}
                    {update.error && <p role="alert" className="text-sm text-destructive">{update.error.message}</p>}
                  </div>
                </>
              )}
            </section>
            <ProductionHandoff concept={c} />
            <ConceptLearningPanel concept={c} />
            {!launched && (
              <details className="group border-t pt-4 text-sm">
                <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-muted-foreground">
                  More actions <ChevronDown className="h-4 w-4 group-open:rotate-180" />
                </summary>
                <Button
                  variant="destructive"
                  size="sm"
                  className="mt-3"
                  disabled={update.isPending}
                  onClick={() => update.mutate({ code: c.code, status: "retired" }, { onSuccess: () => { toast.success(`${c.code} dropped`); onClose(); }, onError: (e) => toast.error(e.message) })}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />Drop this concept
                </Button>
              </details>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function NewConcepts({ defaultChannel = "organic", reference, onMade, trigger }: {
  defaultChannel?: "organic" | "paid";
  reference?: Winner;
  onMade?: () => void;
  trigger?: React.ReactNode;
}) {
  const generate = useGenerate();
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<"both" | "organic" | "paid">(defaultChannel);
  const [count, setCount] = useState<"3" | "4" | "6">("3");
  const [change, setChange] = useState<ConceptChange>("hook");
  const [audience, setAudience] = useState("");
  const [objective, setObjective] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [successMetric, setSuccessMetric] = useState("");
  const [format, setFormat] = useState("");
  const [focus, setFocus] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const run = (event: React.FormEvent) => {
    event.preventDefault();
    generate.mutate({
      mode: "concepts",
      channel,
      count: Number(count),
      audience: audience.trim() || undefined,
      objective: objective.trim() || undefined,
      hypothesis: hypothesis.trim() || undefined,
      success_metric: successMetric.trim() || undefined,
      format: format || undefined,
      focus: focus.trim() || undefined,
      ...(reference ? { from: { type: reference.type, id: reference.id }, change } : {}),
    }, {
      onSuccess: (result) => {
        const created = result.concepts?.length ?? 0;
        if (!created) {
          toast.error("No concepts were created. Add more context and try again.");
          return;
        }
        if (result.warnings?.length) {
          toast.warning(`${created} new concept${created === 1 ? "" : "s"} saved`, { description: result.warnings.join(" ") });
        } else {
          toast.success(`${created} new concept${created === 1 ? "" : "s"}`);
        }
        setOpen(false);
        setObjective("");
        setAudience("");
        setHypothesis("");
        setSuccessMetric("");
        setFormat("");
        setFocus("");
        onMade?.();
      },
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) { setChannel(defaultChannel); setShowOptions(false); }
      if (!generate.isPending) { generate.reset(); setOpen(next); }
    }}>
      <DialogTrigger asChild>
        {trigger ?? <Button variant="outline"><Sparkles className="mr-1.5 h-4 w-4" />Create concepts</Button>}
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-xl sm:max-w-xl">
        <DialogHeader className="text-left">
          <DialogTitle>{reference ? "Create from this example" : "Create concepts"}</DialogTitle>
          <DialogDescription>{reference ? reference.title : "Get draft ideas with copy and, where relevant, a visual direction. Each uses your saved brand context."}</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-col gap-3" onSubmit={run}>
          <div className="-mx-1 min-h-0 space-y-4 overflow-y-auto p-1">
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">What are you making?</legend>
              <Chips value={channel} onChange={setChannel} options={[["organic", "Organic posts"], ["paid", "Paid ads"], ["both", "Both"]]} />
            </fieldset>
            {reference && (
              <div className="space-y-1.5">
                <p id="change-label" className="text-sm font-medium">What should change?</p>
                <Select value={change} onValueChange={(value) => setChange(value as ConceptChange)}>
                  <SelectTrigger aria-labelledby="change-label"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CHANGES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <label className="block space-y-1.5 text-sm font-medium">
              <span>What should it be about? <span className="font-normal text-muted-foreground">(optional)</span></span>
              <Textarea value={focus} maxLength={2000} onChange={(event) => setFocus(event.target.value)} rows={3} placeholder="e.g. Show agency owners how to diagnose a stalled outreach campaign." />
            </label>
            <div className="space-y-3 border-t pt-3">
              <Button type="button" variant="ghost" size="sm" className="-ml-2" aria-expanded={showOptions} onClick={() => setShowOptions(!showOptions)}>
                More options <ChevronDown className={cn("ml-1 h-4 w-4", showOptions && "rotate-180")} />
              </Button>
              {showOptions && (
                <div className="space-y-3">
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">Number of concepts</legend>
                    <Chips value={count} onChange={setCount} options={[["3", "3"], ["4", "4"], ["6", "6"]]} />
                  </fieldset>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1.5 text-sm font-medium">
                      <span>Goal</span>
                      <Input value={objective} maxLength={300} onChange={(event) => setObjective(event.target.value)} placeholder="e.g. Build trust with agency owners" />
                    </label>
                    <label className="block space-y-1.5 text-sm font-medium">
                      <span>Audience</span>
                      <Input value={audience} maxLength={300} onChange={(event) => setAudience(event.target.value)} placeholder="e.g. Small agency owners" />
                    </label>
                    <label className="block space-y-1.5 text-sm font-medium">
                      <span>Success metric</span>
                      <Input value={successMetric} maxLength={150} onChange={(event) => setSuccessMetric(event.target.value)} placeholder={channel === "paid" ? "e.g. Cost per qualified lead" : "e.g. Qualified comments"} />
                    </label>
                    <div className="space-y-1.5">
                      <p id="format-label" className="text-sm font-medium">Preferred format</p>
                      <Select value={format || "any"} onValueChange={(value) => setFormat(value === "any" ? "" : value)}>
                        <SelectTrigger aria-labelledby="format-label"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Suggest a format</SelectItem>
                          <SelectItem value="text_post">Text</SelectItem>
                          <SelectItem value="image">Single image</SelectItem>
                          <SelectItem value="carousel">Carousel</SelectItem>
                          <SelectItem value="short_video">Short video</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Hypothesis</span>
                    <Input value={hypothesis} maxLength={400} onChange={(event) => setHypothesis(event.target.value)} placeholder="e.g. A concrete example will prompt better replies" />
                  </label>
                </div>
              )}
            </div>
          </div>
          {generate.error && <p role="alert" className="shrink-0 text-sm text-destructive">{generate.error.message}</p>}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t pt-3">
            <Button type="button" variant="outline" disabled={generate.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="cta" disabled={generate.isPending}>
              {generate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
              {generate.isPending ? "Developing concepts…" : "Generate concepts"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Stage = "review" | "results" | "all";

export function ConceptsView() {
  const { data, isLoading, error, refetch } = useConcepts();
  const [params, setParams] = useSearchParams();
  const [channel, setChannel] = useState<"all" | "organic" | "paid">("all");
  const stageParam = params.get("stage");
  const stage = stageParam === "results" || stageParam === "all" ? stageParam : "review";
  const openCode = params.get("concept");
  const { making, make } = useMakeVisual();

  const setStage = (next: Stage) => setParams((previous) => {
    const updated = new URLSearchParams(previous);
    if (next === "review") updated.delete("stage");
    else updated.set("stage", next);
    return updated;
  }, { replace: true });
  const setOpenCode = (code: string | null) => setParams((previous) => {
    const updated = new URLSearchParams(previous);
    if (code) updated.set("concept", code);
    else updated.delete("concept");
    return updated;
  }, { replace: true });

  const all = data?.concepts ?? [];
  const inChannel = all.filter((c) => channel === "all" || (channel === "paid" ? isPaid(c) : !isPaid(c)));
  const review = inChannel.filter((c) => !hasHandoff(c));
  const results = inChannel.filter((c) => hasHandoff(c) || !!c.learning);
  const shown = stage === "review" ? review : stage === "results" ? results : inChannel;
  const visible = all.find((c) => c.code === openCode?.toUpperCase() || c.id === openCode);
  const missingConcept = useCreativeConcept(openCode && !isLoading && !visible ? openCode : undefined);
  const open = visible ?? missingConcept.data ?? null;
  const firstRun = !isLoading && !error && all.length === 0;
  const defaultChannel = channel === "paid" ? "paid" : "organic";
  const onConceptsCreated = () => { setChannel("all"); setStage("review"); };

  return (
    <div className="space-y-4">
      {!firstRun && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{stage === "results" ? "Concept results" : stage === "all" ? "All concepts" : "Draft concepts"}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {!!all.length && (
              <Select value={channel} onValueChange={(value: typeof channel) => setChannel(value)}>
                <SelectTrigger aria-label="Filter by creative type" className="h-9 w-auto min-w-32 gap-2">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Posts and ads</SelectItem>
                  <SelectItem value="organic">Organic posts</SelectItem>
                  <SelectItem value="paid">Paid ads</SelectItem>
                </SelectContent>
              </Select>
            )}
            {stage !== "results" && <NewConcepts defaultChannel={defaultChannel} onMade={onConceptsCreated} />}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[280px] rounded-2xl" />)}</div>
      ) : error ? (
        <SurfaceCard className="space-y-3 p-6 text-sm" role="alert">
          <p>Couldn’t load concepts. <span className="text-muted-foreground">{error.message}</span></p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
        </SurfaceCard>
      ) : shown.length ? (
        <div className="grid items-start gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {shown.map((c) => <ConceptCard key={c.id} c={c} onOpen={() => setOpenCode(c.code)} onMake={() => make(c.code)} making={making === c.code} />)}
        </div>
      ) : (
        <SurfaceCard>
          <EmptyState
            concept="strategy"
            size={firstRun ? "default" : "compact"}
            title={stage === "results" ? "No concept results yet" : firstRun ? "Create your first concepts" : channel !== "all" ? "No concepts match this filter" : "No draft concepts"}
            description={stage === "results" ? "Concepts appear here after you send them for production or record what you learned." : firstRun ? "Start with a topic or use your brand kit to draft organic posts or paid ads." : undefined}
            actions={stage === "results" && channel === "all" ? (
              <Button variant="outline" asChild><Link to={hubPath("strategy")}>View concepts</Link></Button>
            ) : firstRun ? (
              <NewConcepts defaultChannel={defaultChannel} onMade={onConceptsCreated} />
            ) : channel !== "all" ? (
              <Button variant="outline" onClick={() => setChannel("all")}>Clear filter</Button>
            ) : (
              <Button variant="outline" onClick={() => setStage("all")}>View all concepts</Button>
            )}
          />
        </SurfaceCard>
      )}

      {openCode && !open && !isLoading && !missingConcept.isFetching && !error && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <p>Concept {openCode} is unavailable in this workspace.</p>
          <Button variant="ghost" size="sm" onClick={() => setOpenCode(null)}>Dismiss</Button>
        </div>
      )}
      <ConceptSheet key={open?.id} c={open} showResults={stage === "results"} onClose={() => setOpenCode(null)} onMake={make} making={!!open && making === open.code} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Winners: what is already working, as the raw material for new concepts
// ---------------------------------------------------------------------------

const SOURCE_LABEL: Record<WinnerSource, string> = { own_post: "Our posts", own_ad: "Our ads", competitor_ad: "Competitor ads", trending: "Trending" };
const CHANGES: Array<[ConceptChange, string]> = [
  ["hook", "Hook"],
  ["angle", "Angle"],
  ["visual", "Visual"],
  ["format", "Format"],
  ["audience", "Audience"],
];

function WinnerCard({ w, onMade }: { w: Winner; onMade: () => void }) {
  return (
    <SurfaceCard className="flex flex-col overflow-hidden">
      <div className="relative aspect-[4/3] bg-muted">
        {w.thumbnail_url
          ? <img src={w.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          : <p className="line-clamp-6 p-4 text-[13px] leading-relaxed text-muted-foreground">{w.text ?? w.title}</p>}
        <span className="absolute left-2.5 top-2.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium backdrop-blur">{SOURCE_LABEL[w.source]}{w.platform ? ` · ${nice(w.platform)}` : ""}</span>
        <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-xs font-semibold text-background"><TrendingUp className="h-3.5 w-3.5" />{w.metric}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{w.title}</p>
        {w.detail && <p className="line-clamp-3 text-[13px] text-muted-foreground">{w.detail}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="text-[11px] text-muted-foreground">
            {w.concepts ? `${w.concepts} concept${w.concepts === 1 ? "" : "s"} made` : "Not used yet"}
            {w.url && <a href={w.url} target="_blank" rel="noreferrer" className="ml-2 underline underline-offset-2 hover:text-foreground">Open</a>}
          </span>
          <NewConcepts
            reference={w}
            defaultChannel={w.source === "own_ad" || w.source === "competitor_ad" ? "paid" : "organic"}
            onMade={onMade}
            trigger={<Button variant="cta" size="sm"><Wand2 className="mr-1.5 h-3.5 w-3.5" />Use reference</Button>}
          />
        </div>
      </div>
    </SurfaceCard>
  );
}

export function WinnersView() {
  const [source, setSource] = useState<WinnerSource | "all">("all");
  const { data, isLoading, error, refetch } = useWinners();
  const navigate = useNavigate();
  const counts = data?.counts;
  const shown = (data?.winners ?? []).filter((w) => source === "all" || w.source === source);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chips
          value={source}
          onChange={setSource}
          options={[["all", "Everything"], ...(Object.keys(SOURCE_LABEL) as WinnerSource[]).map((s): [WinnerSource, string, number?] => [s, SOURCE_LABEL[s], counts?.[s]])]}
        />
      </div>
      {(data?.notes ?? []).map((n) => <p key={n} className="rounded-lg bg-[hsl(var(--status-warning))]/10 px-3 py-2 text-[13px]">{n}</p>)}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[340px] rounded-2xl" />)}</div>
      ) : error ? (
        <SurfaceCard className="space-y-3 p-6 text-sm" role="alert">
          <p>Couldn’t load references. <span className="text-muted-foreground">{error.message}</span></p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
        </SurfaceCard>
      ) : shown.length ? (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {shown.map((w) => <WinnerCard key={`${w.type}:${w.id}`} w={w} onMade={() => navigate(hubPath("strategy"))} />)}
        </div>
      ) : (
        <SurfaceCard>
          <EmptyState
            concept="strategy"
            size="compact"
            title="No references in this view yet"
            description="Use research to find audience signals. Measured posts, ads and trending content appear here as data becomes available."
            actions={<Button variant="outline" asChild><Link to={hubPath("strategy", "research")}>Open research</Link></Button>}
          />
        </SurfaceCard>
      )}
    </div>
  );
}
