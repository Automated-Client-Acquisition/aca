import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, Crown, ExternalLink, Loader2, MessageSquareQuote, Search, Sparkles, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  useCancelScrape,
  useCompetitorAds,
  useConfirmScrape,
  usePullQuotes,
  useQuoteScrape,
  useReviews,
  useScrapes,
  type Scrape,
  type ScrapeSource,
} from "@/hooks/useCreativeStrategy";

const SOURCE_LABEL: Record<ScrapeSource, string> = {
  meta_ad_library: "Meta Ad Library",
  trustpilot: "Trustpilot",
  g2: "G2",
  google_maps: "Google reviews",
};
const REVIEW_SOURCES: ScrapeSource[] = ["trustpilot", "g2", "google_maps"];
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `$${Number(n).toFixed(Number(n) < 1 ? 2 : 2)}`);

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="ml-auto flex flex-wrap items-center gap-2">{aside}</div>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Get a quote, then confirm
// ---------------------------------------------------------------------------

function ScrapePanel() {
  const { data } = useScrapes();
  const quote = useQuoteScrape();
  const confirm = useConfirmScrape();
  const cancel = useCancelScrape();
  const [what, setWhat] = useState<"ads" | "reviews">("ads");
  const [who, setWho] = useState<string>("");
  const [platform, setPlatform] = useState<ScrapeSource>("trustpilot");
  const [target, setTarget] = useState("");
  const [max, setMax] = useState(100);
  const [focus, setFocus] = useState<"all" | "complaints" | "praise">("complaints");
  const [pending, setPending] = useState<{ id: string; quote: number; what: string; price: string } | null>(null);

  const competitors = useMemo(() => data?.competitors ?? [], [data?.competitors]);
  const source: ScrapeSource = what === "ads" ? "meta_ad_library" : platform;
  const whoId = what === "ads" && who === "own" ? competitors[0]?.id ?? "" : who;

  useEffect(() => {
    if (!who && competitors.length) setWho(competitors[0].id);
  }, [competitors, who]);

  // Prefill the target remembered from the last run for this competitor and source.
  useEffect(() => {
    const rem = data?.remembered_targets;
    const remembered = whoId === "own" || !whoId ? rem?.own?.[source] : rem?.competitors?.[whoId]?.[source];
    setTarget(remembered ?? "");
    setPending(null);
  }, [whoId, source, data?.remembered_targets]);

  useEffect(() => setMax(what === "ads" ? 100 : source === "g2" ? 100 : 200), [what, source]);

  const ask = () => quote.mutate(
    { source, competitor: whoId && whoId !== "own" ? whoId : undefined, target: target || undefined, max_items: max, focus: what === "reviews" ? focus : undefined },
    { onSuccess: (r) => setPending({ id: r.scrape.id, quote: r.quote_usd, what: r.what, price: r.price }), onError: (e) => toast.error(e.message) },
  );

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="flex rounded-lg border p-0.5">
          {(["ads", "reviews"] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWhat(w)}
              className={cn("rounded-md px-2.5 py-1 text-sm", what === w ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {w === "ads" ? "Competitor ads" : "Reviews"}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">
          {what === "ads" ? "From the Meta Ad Library. Ads that ran 90+ days are ones they kept paying for." : "Verbatim customer words, yours or a competitor's. Their 1-3 star reviews are objections you can flip."}
        </span>
      </div>
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_1fr_1.6fr_110px]">
        <div className="space-y-1.5">
          <Label className="text-xs">Whose</Label>
          <Select value={who} onValueChange={setWho}>
            <SelectTrigger className="h-9"><SelectValue placeholder={competitors.length ? "Choose" : "No competitors yet"} /></SelectTrigger>
            <SelectContent>
              {what === "reviews" && <SelectItem value="own">Us (our own reviews)</SelectItem>}
              {competitors.map((c) => <SelectItem key={c.id} value={c.id}>{c.name ?? c.domain}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{what === "ads" ? "Source" : "Platform"}</Label>
          {what === "ads" ? (
            <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">Meta Ad Library</div>
          ) : (
            <Select value={platform} onValueChange={(v) => setPlatform(v as ScrapeSource)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>{REVIEW_SOURCES.map((s) => <SelectItem key={s} value={s}>{SOURCE_LABEL[s]}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Where</Label>
          <Input
            className="h-9"
            value={target}
            onChange={(e) => { setTarget(e.target.value); setPending(null); }}
            placeholder={data?.sources?.[source]?.target ?? ""}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Up to</Label>
          <Input className="h-9" type="number" min={10} max={2000} value={max} onChange={(e) => { setMax(Number(e.target.value) || 10); setPending(null); }} />
        </div>
      </div>
      {what === "reviews" && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 text-xs">
          <span className="mr-1 text-muted-foreground">Which reviews</span>
          {([["complaints", "1-3 stars"], ["praise", "4-5 stars"], ["all", "All"]] as const).map(([f, l]) => (
            <button key={f} type="button" onClick={() => { setFocus(f); setPending(null); }} className={cn("rounded-full border px-2.5 py-0.5", focus === f ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t bg-muted/30 px-4 py-3">
        {pending ? (
          <>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{pending.what}</p>
              <p className="text-xs text-muted-foreground">{pending.price}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => { cancel.mutate(pending.id); setPending(null); }}>Cancel</Button>
            <Button
              variant="cta"
              size="sm"
              disabled={confirm.isPending}
              onClick={() => confirm.mutate(pending.id, {
                onSuccess: () => { toast.success("Running on Apify. Results land here in a few minutes."); setPending(null); },
                onError: (e) => toast.error(e.message),
              })}
            >
              {confirm.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Run for up to {usd(pending.quote)}
            </Button>
          </>
        ) : (
          <>
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">You see the price first. Nothing runs until you confirm, and the run can't cost more than the quote.</p>
            <Button variant="outline" size="sm" disabled={quote.isPending || (!whoId && what === "ads") || (!target && !whoId)} onClick={ask}>
              {quote.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Search className="mr-1.5 h-3.5 w-3.5" />}Get a quote
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

const STATUS: Record<Scrape["status"], { icon: typeof Clock; className: string; label: string }> = {
  quoted: { icon: Clock, className: "text-muted-foreground", label: "Quoted" },
  running: { icon: Loader2, className: "animate-spin text-[hsl(var(--status-purple))]", label: "Running" },
  succeeded: { icon: CheckCircle2, className: "text-[hsl(var(--status-success))]", label: "Done" },
  failed: { icon: AlertTriangle, className: "text-[hsl(var(--status-error))]", label: "Failed" },
  cancelled: { icon: X, className: "text-muted-foreground", label: "Cancelled" },
  expired: { icon: X, className: "text-muted-foreground", label: "Quote expired" },
};

function RunList() {
  const { data } = useScrapes();
  const runs = (data?.scrapes ?? []).filter((s) => s.status !== "expired" && s.status !== "cancelled").slice(0, 6);
  if (!runs.length) return null;
  return (
    <div className="divide-y rounded-xl border bg-card">
      {runs.map((s) => {
        const S = STATUS[s.status];
        return (
          <div key={s.id} className="flex items-center gap-3 px-4 py-2 text-sm">
            <S.icon className={cn("h-4 w-4 shrink-0", S.className)} />
            <span className="min-w-0 flex-1 truncate">
              {SOURCE_LABEL[s.source]} · {s.whose === "own" ? "us" : s.target_label}
              <span className="text-muted-foreground"> · {s.status === "succeeded" ? `${s.items_ingested} ${s.kind === "competitor_ads" ? "ads" : "reviews"}` : s.error ?? S.label}</span>
            </span>
            <span className="tabular-nums text-xs text-muted-foreground">{s.cost_usd !== null ? `${usd(s.cost_usd)} spent` : `quote ${usd(s.quote_usd)}`}</span>
            <span className="hidden w-24 text-right text-[11px] text-muted-foreground sm:inline">{formatDistanceToNowStrict(new Date(s.finished_at ?? s.created_at), { addSuffix: true })}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Competitor ads
// ---------------------------------------------------------------------------

function AdsWall() {
  const [proven, setProven] = useState(true);
  const { data, isLoading } = useCompetitorAds({ proven });
  const ads = data?.ads ?? [];
  return (
    <Section
      title="Competitor ads"
      aside={data && data.total > 0 && (
        <div className="flex rounded-lg border p-0.5 text-xs">
          {([[true, `Proven ${data.proven}`], [false, `All ${data.total}`]] as const).map(([p, l]) => (
            <button key={String(p)} type="button" onClick={() => setProven(p)} className={cn("rounded-md px-2 py-0.5", proven === p ? "bg-foreground text-background" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
      )}
    >
      {isLoading ? <Skeleton className="h-40 w-full rounded-xl" /> : !ads.length ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {proven && data?.total ? "None of their ads has run 90 days yet. Switch to All." : "No competitor ads yet. Get a quote above for one competitor; 100 ads cost about $0.10."}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {ads.map((a) => (
            <article key={a.id} className={cn("flex flex-col overflow-hidden rounded-xl border bg-card", a.proven && "border-[hsl(var(--status-success))]/40")}>
              <div className="relative aspect-[16/9] bg-muted">
                {a.thumbnail_url && <img src={a.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                <span className={cn("absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium backdrop-blur", a.proven ? "bg-[hsl(var(--status-success))] text-white" : "bg-background/80 text-foreground")}>
                  {a.proven && <Crown className="h-3 w-3" />}
                  {a.days_running === null ? "Run time unknown" : `${a.days_running} days`}{a.is_active ? " · live" : ""}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-3">
                <div className="text-[11px] text-muted-foreground">{a.competitor ?? a.page_name}{a.display_format ? ` · ${a.display_format.toLowerCase()}` : ""}{a.variants && a.variants > 1 ? ` · ${a.variants} versions` : ""}</div>
                {a.title && <p className="mt-1 line-clamp-1 text-sm font-medium">{a.title}</p>}
                <p className="mt-1 line-clamp-4 text-sm text-muted-foreground">{a.body ?? "No copy"}</p>
                {a.link_url && (
                  <a href={a.link_url} target="_blank" rel="noreferrer noopener" className="mt-auto inline-flex items-center gap-1 pt-2 text-[11px] text-muted-foreground hover:text-foreground">
                    {a.cta ?? "Landing page"} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

function Stars({ n }: { n: number | null }) {
  if (n === null) return null;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${n} stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn("h-3 w-3", i <= Math.round(n) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30")} />)}
    </span>
  );
}

function ReviewsList() {
  const [whose, setWhose] = useState<"own" | "competitor" | undefined>();
  const { data, isLoading } = useReviews({ whose });
  const pull = usePullQuotes();
  const reviews = data?.reviews ?? [];
  const unmined = data?.unmined ?? 0;
  return (
    <Section
      title="Reviews"
      aside={
        <>
          <div className="flex rounded-lg border p-0.5 text-xs">
            {([[undefined, "All"], ["competitor", "Competitors"], ["own", "Ours"]] as const).map(([w, l]) => (
              <button key={l} type="button" onClick={() => setWhose(w)} className={cn("rounded-md px-2 py-0.5", whose === w ? "bg-foreground text-background" : "text-muted-foreground")}>{l}</button>
            ))}
          </div>
          <Button
            variant={unmined ? "cta" : "outline"}
            size="sm"
            className="h-8"
            disabled={!unmined || pull.isPending}
            onClick={() => pull.mutate(undefined, {
              onSuccess: (r) => toast.success(`${r.added} new quotes from ${r.read.reviews} reviews and ${r.read.replies} replies${r.rejected_not_verbatim ? ` (${r.rejected_not_verbatim} left out: not word for word)` : ""}`),
              onError: (e) => toast.error(e.message),
            })}
          >
            {pull.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
            {pull.isPending ? "Reading…" : unmined ? `Pull quotes from ${unmined} new` : "All reviews mined"}
          </Button>
        </>
      }
    >
      {isLoading ? <Skeleton className="h-32 w-full rounded-xl" /> : !reviews.length ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No reviews yet. Competitors' 1-3 star reviews on G2 or Trustpilot are the fastest way to real objections; 200 Trustpilot reviews cost about $0.11.
        </p>
      ) : (
        <div className="columns-1 gap-3 md:columns-2 2xl:columns-3">
          {reviews.map((r) => (
            <figure key={r.id} className="mb-3 break-inside-avoid rounded-xl border bg-card p-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <Stars n={r.rating} />
                <span className="font-medium text-foreground/70">{r.whose === "own" ? "Us" : r.subject}</span>
                <span>· {SOURCE_LABEL[r.platform]}</span>
                {r.mined_at && <MessageSquareQuote className="ml-auto h-3.5 w-3.5 text-[hsl(var(--status-purple))]" aria-label="Quotes pulled" />}
              </div>
              {r.title && <p className="mt-1.5 text-sm font-medium">{r.title}</p>}
              <blockquote className="mt-1 line-clamp-6 text-sm text-muted-foreground">{r.body}</blockquote>
              {r.switched_from && <p className="mt-1.5 text-[11px] text-muted-foreground">Switched from {r.switched_from}</p>}
            </figure>
          ))}
        </div>
      )}
    </Section>
  );
}

/** Research: competitor ads and reviews, scraped on demand with a quote first. */
export function ResearchView() {
  const { data } = useScrapes();
  const spend = useMemo(() => data?.spend_usd_shown ?? 0, [data]);
  return (
    <div className="space-y-6">
      <ScrapePanel />
      <RunList />
      {spend > 0 && <p className="-mt-3 text-right text-[11px] text-muted-foreground">{usd(spend)} spent on the runs shown</p>}
      <AdsWall />
      <ReviewsList />
    </div>
  );
}
