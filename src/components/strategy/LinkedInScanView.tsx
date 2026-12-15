import { useState, type FormEvent } from "react";
import { ChevronDown, ExternalLink, Loader2, Play, Radar, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useLinkedInFindingThumbnails, useLinkedInScan, useUpdateLinkedInScan, type LinkedInFindingThumbnail, type LinkedInScanFinding, type LinkedInScanSettings } from "@/hooks/useCreativeStrategy";

const MAX_WATCHLIST = 5;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function displayTime(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : null;
}

function linkedInPostUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && /^(?:[a-z]{2,3}\.|www\.)?linkedin\.com$/.test(url.hostname) && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

function linkedInEmbedUrl(source: string | null) {
  if (!source) return null;
  const path = new URL(source).pathname;
  const feed = /^\/feed\/update\/(urn:li:(?:activity|share|ugcPost):\d{10,22})\/?$/.exec(path);
  const activity = /^\/posts\/[^/]*-activity-(\d{10,22})(?:[-/]|$)/.exec(path);
  const urn = feed?.[1] ?? (activity ? `urn:li:activity:${activity[1]}` : null);
  return urn ? `https://www.linkedin.com/embed/feed/update/${urn}?collapsed=1` : null;
}

function ScanSettingsDialog({ settings }: { settings: LinkedInScanSettings }) {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [input, setInput] = useState(settings.urls.join("\n"));
  const update = useUpdateLinkedInScan();
  const urls = [...new Set(input.split("\n").map((line) => line.trim()).filter(Boolean))];
  const overLimit = urls.length > MAX_WATCHLIST;

  function changeOpen(next: boolean) {
    if (update.isPending) return;
    if (next) {
      setEnabled(settings.enabled);
      setInput(settings.urls.join("\n"));
      update.reset();
    }
    setOpen(next);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (overLimit || update.isPending) return;
    update.mutate({ action: "configure", enabled, urls }, {
      onSuccess: () => {
        setOpen(false);
        toast.success("LinkedIn scan settings saved");
      },
    });
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Settings2 className="mr-2 h-4 w-4" aria-hidden="true" />
          {settings.enabled ? "Scan settings" : "Set up daily scan"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>LinkedIn scan settings</DialogTitle>
          <DialogDescription>Review new results from your posts as they sync and check your watchlist daily.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={save}>
          <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
            <Label htmlFor="linkedin-scan-enabled">Automatic checks</Label>
            <Switch id="linkedin-scan-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={update.isPending} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="linkedin-scan-urls">Public watchlist</Label>
            <Textarea
              id="linkedin-scan-urls"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (update.isError) update.reset();
              }}
              rows={5}
              maxLength={8192}
              aria-describedby="linkedin-scan-urls-hint"
              aria-invalid={overLimit || undefined}
              disabled={update.isPending}
              placeholder="https://www.linkedin.com/company/…"
            />
            <p id="linkedin-scan-urls-hint" className="text-sm text-muted-foreground">
              Paste up to {MAX_WATCHLIST} LinkedIn company or profile links, one per line. Public checks use your workspace’s Apify credits. Leave blank to skip new public checks.
            </p>
            {overLimit && <p role="alert" className="text-sm text-destructive">Use up to {MAX_WATCHLIST} links.</p>}
            {update.isError && <p role="alert" className="break-words text-sm text-destructive">{update.error.message}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={update.isPending} onClick={() => changeOpen(false)}>Cancel</Button>
            <Button type="submit" variant="cta" disabled={overLimit || update.isPending}>{update.isPending ? "Saving…" : "Save settings"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FindingRow({ finding, thumbnail, previewing, onPreview }: {
  finding: LinkedInScanFinding;
  thumbnail?: LinkedInFindingThumbnail | null;
  previewing: boolean;
  onPreview: () => void;
}) {
  const [unavailableImage, setUnavailableImage] = useState<string>();
  const detectedAt = displayTime(finding.detected_at);
  const url = linkedInPostUrl(finding.url);
  const embed = linkedInEmbedUrl(url);
  const showPreview = previewing && !!embed;
  const media = thumbnail && thumbnail.url !== unavailableImage ? thumbnail : null;
  return (
    <li className="space-y-4 px-4 py-4 sm:px-5">
      <div className={media ? "grid items-start gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[auto_1fr]" : "space-y-2"}>
        {media && (
          <button type="button" onClick={onPreview} aria-expanded={showPreview} aria-label={`Preview LinkedIn ${media.kind}: ${finding.title}`}
            className="relative aspect-square w-full cursor-pointer overflow-hidden rounded-lg border bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:aspect-[4/3]">
            <img className="h-full w-full object-contain" src={media.url} alt={media.alt || ""} loading="lazy" decoding="async"
              referrerPolicy="no-referrer" onError={() => setUnavailableImage(media.url)} />
            {media.kind === "video" && (
              <span className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
                <span className="rounded-full bg-black/70 p-3 text-white"><Play className="h-5 w-5 fill-current" /></span>
              </span>
            )}
          </button>
        )}
        <div className="min-w-0 space-y-2 lg:col-start-2 lg:row-start-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium">{finding.kind === "own" ? "Your post" : "LinkedIn research"}</span>
            {detectedAt && <time dateTime={finding.detected_at}>{detectedAt}</time>}
          </div>
          <h3 className="break-words text-base font-semibold leading-snug">{finding.title}</h3>
        </div>
        <div className="min-w-0 space-y-2 lg:col-start-2 lg:row-start-2">
          <p className="break-words text-sm leading-6 text-muted-foreground">{finding.reason}</p>
          <p className="break-words text-sm leading-6"><span className="font-medium">Next move</span><span className="ml-2">{finding.action}</span></p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {embed && (!media || showPreview) && (
              <Button type="button" variant="outline" size="sm" aria-expanded={showPreview} onClick={onPreview}>
                {showPreview ? "Hide preview" : "Preview post"}
                <ChevronDown className={showPreview ? "ml-1.5 h-4 w-4 rotate-180" : "ml-1.5 h-4 w-4"} aria-hidden="true" />
              </Button>
            )}
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open LinkedIn post: ${finding.title}`}
                className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                View post <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
      {showPreview && (
        <iframe
          className="block h-[32rem] w-full max-w-[32rem] min-w-0 rounded-lg border bg-white sm:h-[36rem]"
          src={embed}
          title={`LinkedIn preview for ${finding.title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          allowFullScreen
        />
      )}
    </li>
  );
}

export function LinkedInScanView() {
  const { currentOrganization, userRole } = useAuth();
  const scan = useLinkedInScan();
  const update = useUpdateLinkedInScan();
  const thumbnails = useLinkedInFindingThumbnails(scan.data?.findings);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const canManage = userRole === "owner" || userRole === "admin" || userRole === "super_admin";

  if (scan.isPending) return <Skeleton className="h-48 w-full rounded-xl" />;
  if (!scan.data) return (
    <div role="alert" className="space-y-3 rounded-xl border bg-card p-5">
      <p className="text-sm font-medium">LinkedIn findings could not be loaded.</p>
      <Button type="button" variant="outline" onClick={() => void scan.refetch()}>Try again</Button>
    </div>
  );

  const { settings, findings } = scan.data;
  const setUpInEmptyState = canManage && !settings.enabled && findings.length === 0;
  const working = settings.running || settings.queued || update.isPending;
  const lastRun = displayTime(settings.last_run_at);
  const nextRun = displayTime(settings.next_run_at);
  const schedule = working
    ? settings.running ? "Scan running" : "Scan queued"
    : settings.enabled ? "Daily scan on" : "Daily scan off";
  const run = () => update.mutate({ action: "run" }, {
    onSuccess: () => toast.success("LinkedIn scan queued"),
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <h2 className="font-semibold">LinkedIn scan</h2>
            </div>
            <p role="status" className="text-sm text-muted-foreground">
              {schedule}{lastRun && ` · Last checked ${lastRun}`}{settings.enabled && nextRun && !working && ` · Next daily check ${nextRun}`}
            </p>
            {settings.urls.length > 0 && <p className="text-sm text-muted-foreground">{settings.urls.length} {settings.urls.length === 1 ? "watchlist account" : "watchlist accounts"}</p>}
          </div>
          {canManage && !setUpInEmptyState && (
            <div className="flex flex-wrap items-center gap-2">
              {settings.enabled && (
                <Button type="button" variant="outline" disabled={!!working} onClick={run}>
                  {working && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Run now
                </Button>
              )}
              <ScanSettingsDialog key={currentOrganization?.id} settings={settings} />
            </div>
          )}
        </div>
        {settings.last_error && <p role="status" className="mt-3 break-words border-t pt-3 text-sm text-muted-foreground">{settings.last_error}</p>}
      </div>

      <section aria-labelledby="linkedin-findings" className="space-y-3">
        <h2 id="linkedin-findings" className="font-semibold">Actionable findings</h2>
        {findings.length > 0 ? (
          <ul className="divide-y rounded-xl border bg-card">
            {findings.map((finding) => (
              <FindingRow key={finding.id} finding={finding} thumbnail={thumbnails[finding.id]} previewing={finding.id === previewId}
                onPreview={() => setPreviewId(finding.id === previewId ? null : finding.id)} />
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border bg-card px-4 py-6 sm:px-5">
            <h3 className="text-sm font-medium">{lastRun ? "No findings yet" : "No results yet"}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {working ? "Findings will appear here when the scan finishes." : settings.enabled
                ? "Results from your posts and watchlist will appear here when there’s something worth acting on."
                : canManage ? "Turn on the daily scan to get recommendations from your posts and watchlist."
                  : "A workspace admin can turn on the daily LinkedIn scan."}
            </p>
            {setUpInEmptyState && (
              <div className="mt-4"><ScanSettingsDialog key={currentOrganization?.id} settings={settings} /></div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
