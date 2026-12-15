import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownToLine, ArrowLeft, ArrowRight, Compass, ExternalLink, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useImportSaasDiscover, useSaasDiscover, type SaasDiscoverAd } from "@/hooks/useCreativeStrategy";

const META_LIBRARY = "https://www.facebook.com/ads/library/";
const MAX_PAGES = 10;
const dateFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const displayDate = (value: string | null) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : null;
};

const PLATFORM_LABELS: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  messenger: "Messenger",
  audience_network: "Audience Network",
  threads: "Threads",
  whatsapp: "WhatsApp",
};

function ImportAdsDialog({ onImported }: { onImported: () => void }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const importAds = useImportSaasDiscover();
  const pages = [...new Set(input.split("\n").map((line) => line.trim()).filter(Boolean))];
  const overLimit = pages.length > MAX_PAGES;
  const updateOpen = (next: boolean) => {
    if (importAds.isPending) return;
    setOpen(next);
    if (!next) importAds.reset();
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pages.length || overLimit || importAds.isPending) return;
    importAds.mutate(pages, {
      onSuccess: ({ imported, capped }) => {
        setInput("");
        setOpen(false);
        onImported();
        if (imported === 0) toast.info("Meta returned no EU or UK ads for those Pages.");
        else toast.success(`${imported.toLocaleString()} ${imported === 1 ? "ad" : "ads"} imported`, {
          description: capped ? "This batch reached the import limit. Try fewer Pages per import for more results from each." : undefined,
        });
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={updateOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="shrink-0">
          <ArrowDownToLine className="mr-2 h-4 w-4" aria-hidden="true" />Import SaaS ads
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import SaaS ads</DialogTitle>
          <DialogDescription>Import ads that reached the EU or UK from selected SaaS brands.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="discover-pages">Facebook Page IDs or Ad Library Page links</Label>
            <Textarea
              id="discover-pages"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (importAds.isError) importAds.reset();
              }}
              rows={5}
              maxLength={8192}
              disabled={importAds.isPending}
              aria-describedby="discover-pages-hint"
              aria-invalid={overLimit || importAds.isError ? true : undefined}
            />
            <p id="discover-pages-hint" className="text-sm text-muted-foreground">
              Paste one per line, up to {MAX_PAGES}.{" "}
              <a href={META_LIBRARY} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2">Find a Page in the Meta Ad Library</a>
            </p>
            {overLimit && <p role="alert" className="text-sm text-destructive">Use up to {MAX_PAGES} Pages per import.</p>}
            {importAds.isError && <p role="alert" className="break-words text-sm text-destructive">{importAds.error.message}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={importAds.isPending} onClick={() => updateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="cta" disabled={importAds.isPending || pages.length === 0 || overLimit}>
              {importAds.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {importAds.isPending ? "Importing ads…" : "Import ads"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DiscoverAdCard({ ad }: { ad: SaasDiscoverAd }) {
  const brand = ad.page_name?.trim() || "Advertiser";
  const title = ad.title?.trim();
  const body = ad.body?.trim();
  const started = displayDate(ad.started_at);
  const ended = displayDate(ad.ended_at);
  const platforms = ad.platforms.map((platform) => PLATFORM_LABELS[platform.toLowerCase()] ?? platform.replaceAll("_", " ")).join(", ");

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="flex-1 space-y-3 px-5 py-4">
        <p className="break-words text-sm font-medium text-muted-foreground">{brand}</p>
        <div className="space-y-2">
          {title && <h3 className="line-clamp-2 break-words text-lg font-semibold leading-snug">{title}</h3>}
          {body && body !== title && <p className="line-clamp-5 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">{body}</p>}
          {!title && !body && <p className="text-sm text-muted-foreground">Open the original to view the creative.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t px-5 py-3">
        <div className="space-y-1 text-xs text-muted-foreground">
          {started && <p>{ended ? `${started} – ${ended}` : `Started ${started}`}</p>}
          {platforms && <p>{platforms}</p>}
        </div>
        <a
          href={ad.source_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open original ad by ${brand} in Meta Ad Library`}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          View on Meta <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

export function SaasDiscoverView() {
  const [params, setParams] = useSearchParams();
  const { userRole } = useAuth();
  const canImport = userRole === "owner" || userRole === "admin" || userRole === "super_admin";
  const q = params.get("q")?.trim() ?? "";
  const brand = params.get("brand") ?? "";
  const rawPage = Number(params.get("page") ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const discover = useSaasDiscover({ brand: brand || undefined, q: q || undefined, page });
  const feed = discover.data;
  const filtered = Boolean(q || brand);
  const updateQuery = (key: string, value: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "page") next.delete("page");
      return next;
    });
  };
  const clearFilters = () => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of ["brand", "q", "page"]) next.delete(key);
      return next;
    });
  };
  const importButton = canImport && feed?.configured && <ImportAdsDialog onImported={clearFilters} />;
  const brandChoices = [...(feed?.brands ?? [])].sort((a, b) => (a.page_name ?? a.page_id).localeCompare(b.page_name ?? b.page_id));
  const resultsText = feed ? `${feed.total.toLocaleString()} ${feed.total === 1 ? "ad" : "ads"}` : "";
  const lastImported = displayDate(feed?.last_imported_at ?? null);
  const lastPage = feed ? Math.max(Math.ceil(feed.total / feed.page_size), 1) : 1;

  return (
    <section aria-label="SaaS ad library" className="space-y-4">
      {(Boolean(feed?.total) || filtered) && importButton && <div className="flex justify-end">{importButton}</div>}

      {(Boolean(feed?.total) || filtered) && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 sm:p-4">
          <form className="min-w-[min(100%,16rem)] flex-1 space-y-1.5" onSubmit={(event) => {
            event.preventDefault();
            updateQuery("q", String(new FormData(event.currentTarget).get("q") ?? "").trim());
          }}>
            <Label htmlFor="discover-search">Search ads</Label>
            <div className="flex gap-2">
              <Input id="discover-search" name="q" key={q} defaultValue={q} placeholder="Brand or ad copy" maxLength={100} />
              <Button type="submit" variant="outline"><Search className="mr-2 h-4 w-4" aria-hidden="true" />Search</Button>
            </div>
          </form>
          <div className="min-w-[min(100%,12rem)] flex-1 space-y-1.5 sm:max-w-60">
            <Label htmlFor="discover-brand">Brand</Label>
            <Select value={brand || "all"} onValueChange={(value) => updateQuery("brand", value === "all" ? "" : value)}>
              <SelectTrigger id="discover-brand"><SelectValue placeholder="All brands" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All brands</SelectItem>
                {brand && !brandChoices.some((choice) => choice.page_id === brand) && <SelectItem value={brand}>Page {brand}</SelectItem>}
                {brandChoices.map((choice) => <SelectItem value={choice.page_id} key={choice.page_id}>{choice.page_name || `Page ${choice.page_id}`}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {filtered && <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>}
        </div>
      )}

      {discover.isPending ? (
        <div role="status" aria-label="Loading ads" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => <Skeleton className="h-40 rounded-xl" key={item} />)}
        </div>
      ) : discover.isError ? (
        <div role="alert" className="space-y-3 rounded-xl border bg-card p-5">
          <h3 className="font-semibold">Couldn’t load ads</h3>
          <p className="break-words text-sm text-muted-foreground">{discover.error.message}</p>
          <Button type="button" variant="outline" onClick={() => void discover.refetch()}>Try again</Button>
        </div>
      ) : feed && feed.ads.length > 0 ? (
        <>
          <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
            <p role="status">{resultsText}</p>
            {lastImported && <p>Last import {lastImported}</p>}
          </div>
          <div className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
            {feed.ads.map((ad) => <DiscoverAdCard key={ad.id} ad={ad} />)}
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-5 py-10 text-center sm:py-14">
          <Compass className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-base font-semibold">{filtered ? "No ads match your filters" : "No ads imported yet"}</h3>
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">
            {filtered
              ? "Try a different search or brand."
              : feed?.configured
                ? (canImport ? "Choose Facebook Pages for the SaaS brands you want to explore." : "Ask a workspace admin to import ads from the SaaS brands you follow.")
                : "This workspace needs Meta Ad Library API access before it can import ads."}
          </p>
          {!filtered && importButton}
        </div>
      )}
      {!discover.isError && feed && (lastPage > 1 || page > 1) && (
        <nav aria-label="Ad results pages" className="flex flex-wrap items-center justify-end gap-3">
          <span className="text-sm text-muted-foreground">Page {page} of {lastPage}</span>
          <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => updateQuery("page", page === 2 ? "" : String(page - 1))}>
            <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />Previous
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={page >= lastPage} onClick={() => updateQuery("page", String(page + 1))}>
            Next<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Button>
        </nav>
      )}
    </section>
  );
}
