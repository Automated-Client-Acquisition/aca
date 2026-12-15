import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { format, formatDistanceStrict, formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  ChevronRight,
  Clock,
  Download,
  Globe2,
  Layers,
  MailCheck,
  MapPin,
  Radar,
  ScrollText,
  StopCircle,
  Target,
  UserSearch,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ThroughputGauge } from "./ThroughputGauge";
import { EnrichedLeadsTable } from "./EnrichedLeadsTable";
import { DiscoveredCompaniesTable } from "./DiscoveredCompaniesTable";
import {
  useListBuildingJob,
  useStopListBuildingJob,
  useListBuildingLeads,
  useExportListBuildingLeads,
  useDiscoveredCompanies,
  useListBuildingJobLogs,
  type FitLabel,
  type ListBuildingJob,
  type ListBuildingJobLog,
} from "@/hooks/useListBuilding";
import { useLeadLists } from "@/hooks/useLeadLists";
import { findPackInCatalog, useLibraryIcps } from "@/hooks/useDiscovery";
import { TriggerIcon } from "@/components/signals/trigger-meta";

const FIT_LABELS: FitLabel[] = ["Strong", "Good", "Weak", "Disqualify"];

const FIT_DOT: Record<FitLabel, string> = {
  Strong: "bg-emerald-500",
  Good: "bg-amber-500",
  Weak: "bg-slate-400",
  Disqualify: "bg-red-500",
};

const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps",
  google_search: "Google Search",
  directory: "Directories",
  linkedin: "LinkedIn",
  common_crawl: "Common Crawl",
};

type StatusKey = ListBuildingJob["status"] | string;

const STATUS_STYLE: Record<string, { label: string; pill: string; dot: string; pulse?: boolean }> = {
  running: { label: "Running", pill: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30", dot: "bg-emerald-500", pulse: true },
  pending: { label: "Queued", pill: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30", dot: "bg-sky-500", pulse: true },
  completed: { label: "Completed", pill: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30", dot: "bg-emerald-500" },
  failed: { label: "Failed", pill: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30", dot: "bg-red-500" },
  cancelled: { label: "Stopped", pill: "bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground/50" },
  stopped: { label: "Stopped", pill: "bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground/50" },
};

function statusStyle(status: StatusKey) {
  return STATUS_STYLE[status] ?? { label: String(status), pill: "bg-muted text-muted-foreground border-border", dot: "bg-muted-foreground/50" };
}

/** Turn the raw worker error into a sentence a person can act on. */
function explainFailure(job: ListBuildingJob, logs: ListBuildingJobLog[]): { title: string; detail: string | null } {
  const raw = (job.error_message ?? "").trim();
  const emptySource = logs.find((l) => /yielded 0 records|0 companies|no companies/i.test(l.message));
  if (/zombie|no heartbeat/i.test(raw)) {
    return {
      title: "This run stopped responding and was closed automatically",
      detail: emptySource
        ? "The source returned no companies, then no worker picked the job up again for 30 minutes."
        : "No worker reported progress for 30 minutes, so the job was closed. Starting a new run usually fixes it.",
    };
  }
  if (/cancel/i.test(raw)) return { title: "This run was stopped", detail: null };
  if (/deadline|timeout|timed out/i.test(raw)) {
    return { title: "The company search timed out", detail: "The scraper took too long to answer. Try again with fewer sources or a narrower niche." };
  }
  return { title: "This run failed", detail: raw || null };
}

function humanSource(source: string, job: ListBuildingJob): string {
  if (source.startsWith("pack:")) {
    const packKey = (job.metadata?.pack_key as string | undefined) ?? (job.query as Record<string, unknown>).pack_key as string | undefined;
    return packKey ? findPackInCatalog(packKey)?.label ?? "Signal source" : "Signal source";
  }
  return SOURCE_LABELS[source] ?? source;
}

interface JobDetailProps {
  jobId: string;
}

export function JobDetail({ jobId }: JobDetailProps) {
  const { data: job, isLoading } = useListBuildingJob(jobId);
  const stopJob = useStopListBuildingJob();
  const [fitFilter, setFitFilter] = useState<FitLabel | null>(null);
  const live = job?.status === "running" || job?.status === "pending";
  const { data: leadsData, isLoading: leadsLoading } = useListBuildingLeads(jobId, { fit_label: fitFilter });
  const { data: companies = [], isLoading: companiesLoading } = useDiscoveredCompanies(jobId);
  const { data: logs = [] } = useListBuildingJobLogs(jobId, live);
  const { data: icps = [] } = useLibraryIcps();
  const [exportOpen, setExportOpen] = useState(false);

  if (isLoading) return <JobDetailSkeleton />;

  if (!job) {
    return (
      <EmptyState icon={Radar} title="Job not found" body="It may have been deleted, or it belongs to another workspace.">
        <Button variant="outline" asChild>
          <Link to="/list-building"><ArrowLeft className="h-4 w-4 mr-2" /> Back to list building</Link>
        </Button>
      </EmptyState>
    );
  }

  const meta = (job.metadata ?? {}) as Record<string, unknown>;
  const packKey = (meta.pack_key as string | undefined) ?? null;
  const isSignalRun = !!meta.pack_subscription_id;
  const status = statusStyle(job.status);
  const icp = icps.find((i) => i.id === job.icp_id) ?? null;
  const minScore = typeof meta.min_icp_score === "number" ? meta.min_icp_score : null;
  const sources = (job.query.sources ?? []).map((s) => humanSource(s, job));
  const started = job.started_at ? new Date(job.started_at) : null;
  const ended = job.completed_at ? new Date(job.completed_at) : null;
  const failed = job.status === "failed" || job.status === "cancelled";

  return (
    <div className="space-y-6">
      <Link
        to="/list-building"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition"
      >
        <ArrowLeft className="h-4 w-4" /> List building
      </Link>

      {/* Hero */}
      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <div className="p-6 flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              {packKey ? (
                <TriggerIcon packKey={packKey} size="lg" />
              ) : (
                <div className="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Radar className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 space-y-2">
                <h1 className="text-2xl font-semibold tracking-tight leading-tight break-words">{job.name}</h1>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", status.pill)}>
                    <span className="relative flex h-1.5 w-1.5">
                      {status.pulse && <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-75", status.dot)} />}
                      <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", status.dot)} />
                    </span>
                    {status.label}
                  </span>
                  <span className="text-muted-foreground">
                    {isSignalRun ? "Signal run" : "List-building job"} · created {formatDistanceToNow(new Date(job.created_at), { addSuffix: true })}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {live && (
                <Button variant="outline" onClick={() => stopJob.mutate(job.id)} disabled={stopJob.isPending}>
                  <StopCircle className="h-4 w-4 mr-2" /> Stop
                </Button>
              )}
              <Button variant="cta" onClick={() => setExportOpen(true)} disabled={(leadsData?.count ?? 0) === 0 && !live}>
                <Download className="h-4 w-4 mr-2" /> Export leads
              </Button>
            </div>
          </div>

          {/* Facts */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border-t divide-x divide-y lg:divide-y-0 [&>*:nth-child(2)]:border-r-0 lg:[&>*:nth-child(2)]:border-r">
            <Fact icon={Layers} label="Source" value={sources.join(", ") || "Not recorded"} />
            <Fact
              icon={job.query.niche ? Building2 : MapPin}
              label={job.query.niche ? "Niche" : "Geography"}
              value={[job.query.niche, job.query.geo].filter(Boolean).join(" · ") || "Any"}
            />
            <Fact
              icon={Target}
              label="ICP filter"
              value={icp ? `${icp.name}${minScore != null ? ` · ${minScore}+` : ""}` : job.icp_id ? "Custom ICP" : "None"}
            />
            <Fact
              icon={Clock}
              label={ended ? "Ran for" : started ? "Running for" : "Started"}
              value={
                started
                  ? formatDistanceStrict(ended ?? new Date(), started)
                  : "Not started"
              }
              hint={started ? format(started, "MMM d, yyyy · HH:mm") : undefined}
            />
          </div>

          {/* Progress */}
          <div className="h-1 w-full bg-muted">
            <div
              className={cn("h-full transition-all", failed ? "bg-red-500/70" : job.status === "completed" ? "bg-emerald-500" : "bg-primary")}
              style={{ width: `${Math.max(0, Math.min(100, job.progress))}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {failed && <FailureBanner job={job} logs={logs} />}

      <Funnel job={job} />

      {job.status === "running" && <ThroughputGauge jobId={job.id} enabled />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2 min-w-0">
          {/* Leads */}
          <Section
            icon={MailCheck}
            title="Leads"
            count={leadsData?.count ?? 0}
            actions={
              <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
                {([null, ...FIT_LABELS] as Array<FitLabel | null>).map((label) => (
                  <button
                    key={label ?? "all"}
                    type="button"
                    onClick={() => setFitFilter(label)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition",
                      fitFilter === label ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label && <span className={cn("h-1.5 w-1.5 rounded-full", FIT_DOT[label])} />}
                    {label ?? "All"}
                  </button>
                ))}
              </div>
            }
          >
            {!leadsLoading && (leadsData?.rows?.length ?? 0) === 0 ? (
              <EmptyState
                icon={MailCheck}
                title={fitFilter ? `No ${fitFilter.toLowerCase()} leads` : "No leads yet"}
                body={
                  live
                    ? "Leads appear here as soon as a decision-maker's email is verified."
                    : "Leads are decision-makers with a verified email. This run didn't get that far."
                }
                compact
              />
            ) : (
              <EnrichedLeadsTable leads={leadsData?.rows ?? []} isLoading={leadsLoading} />
            )}
          </Section>

          {/* Companies */}
          <Section
            icon={Building2}
            title="Companies found"
            count={Math.max(companies.length, job.total_companies)}
            note={
              companies.length < job.total_companies
                ? companies.length >= 200
                  ? `Showing the latest 200 of ${job.total_companies.toLocaleString()}.`
                  : `${companies.length.toLocaleString()} of ${job.total_companies.toLocaleString()} are stored with this job.`
                : null
            }
          >
            {!companiesLoading && companies.length === 0 ? (
              <EmptyState
                icon={Globe2}
                title="No companies yet"
                body={live ? "Discovery is running. Companies show up here as they're found." : "Discovery didn't return any companies for this run."}
                compact
              />
            ) : (
              <DiscoveredCompaniesTable companies={companies} isLoading={companiesLoading} />
            )}
          </Section>
        </div>

        <ActivityCard logs={logs} live={live} />
      </div>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} jobId={job.id} defaultListId={job.target_list_id} />
    </div>
  );
}

function Fact({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) {
  return (
    <div className="px-6 py-4 min-w-0" title={hint}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1 text-sm font-medium truncate">{value}</div>
    </div>
  );
}

function FailureBanner({ job, logs }: { job: ListBuildingJob; logs: ListBuildingJobLog[] }) {
  const { title, detail } = explainFailure(job, logs);
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/[0.06] p-4">
      <div className="h-9 w-9 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
        <AlertTriangle className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="font-medium text-sm">{title}</p>
        {detail && <p className="text-sm text-muted-foreground mt-0.5">{detail}</p>}
      </div>
    </div>
  );
}

const FUNNEL: Array<{ key: keyof ListBuildingJob; label: string; hint: string; icon: LucideIcon; tile: string }> = [
  { key: "total_companies", label: "Companies", hint: "Found by discovery", icon: Building2, tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  { key: "found_dms", label: "Decision-makers", hint: "Matched your filter", icon: UserSearch, tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  { key: "verified_emails", label: "Verified emails", hint: "Deliverable addresses", icon: MailCheck, tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  { key: "strong_leads", label: "Strong leads", hint: "Best ICP fit", icon: Users, tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
];

function Funnel({ job }: { job: ListBuildingJob }) {
  const values = FUNNEL.map((s) => Number(job[s.key] ?? 0));
  const reached = values.reduce((acc, v, i) => (v > 0 ? i : acc), -1);
  const live = job.status === "running" || job.status === "pending";
  const failed = job.status === "failed" || job.status === "cancelled";
  // The stage the job is working on (or stopped at): the one after the last
  // stage that produced anything.
  const frontier = job.status === "completed" ? -1 : Math.min(reached + 1, FUNNEL.length - 1);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {FUNNEL.map((stage, i) => {
        const Icon = stage.icon;
        const value = values[i];
        const prev = i > 0 ? values[i - 1] : null;
        const rate = prev && prev > 0 ? Math.round((value / prev) * 100) : null;
        const isFrontier = i === frontier;
        return (
          <div key={stage.key} className="relative">
            <Card
              className={cn(
                "h-full transition",
                isFrontier && live && "ring-1 ring-primary/40 border-primary/40",
                isFrontier && failed && "ring-1 ring-red-500/30 border-red-500/40",
                i > frontier && frontier !== -1 && "opacity-60",
              )}
            >
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className={cn("h-8 w-8 rounded-lg flex items-center justify-center", stage.tile)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  {isFrontier && live && (
                    <span className="text-[11px] font-medium text-primary">In progress</span>
                  )}
                  {isFrontier && failed && (
                    <span className="text-[11px] font-medium text-red-600 dark:text-red-400">Stopped here</span>
                  )}
                  {!isFrontier && rate != null && (
                    <span className="text-[11px] font-medium text-muted-foreground">{rate}% of previous</span>
                  )}
                </div>
                <div>
                  <div className="text-3xl font-semibold tabular-nums tracking-tight">{value.toLocaleString()}</div>
                  <div className="text-sm font-medium mt-0.5">{stage.label}</div>
                  <div className="text-xs text-muted-foreground">{stage.hint}</div>
                </div>
              </CardContent>
            </Card>
            {i < FUNNEL.length - 1 && (
              <div className="hidden lg:flex absolute -right-[13px] top-1/2 -translate-y-1/2 z-10 h-6 w-6 items-center justify-center rounded-full border bg-background text-muted-foreground">
                <ChevronRight className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  count,
  note,
  actions,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count: number;
  note?: string | null;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <h2 className="font-semibold">{title}</h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {count.toLocaleString()}
          </span>
        </div>
        {actions}
        {note && <p className="basis-full -mt-1 text-xs text-muted-foreground">{note}</p>}
      </div>
      <div className="px-5 pb-5">{children}</div>
    </Card>
  );
}

function EmptyState({
  icon: Icon,
  title,
  body,
  compact,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center rounded-xl border border-dashed", compact ? "py-10 px-6" : "py-20 px-6")}>
      <div className="h-11 w-11 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

const LEVEL_DOT: Record<string, string> = {
  info: "bg-sky-500",
  warn: "bg-amber-500",
  error: "bg-red-500",
};

const STAGE_LABEL: Record<string, string> = {
  discovery: "Discovery",
  dm: "Decision-makers",
  pattern: "Email patterns",
  smtp: "Verification",
  icp: "ICP",
  enrich: "Enrichment",
};

/**
 * Worker log lines are written for engineers. Translate the common ones,
 * hide pure debug lines (return null), and pass the rest through.
 */
function humanizeLog(message: string): { text: string; level?: ListBuildingJobLog["level"] } | null {
  const m = message.trim();
  if (/^(apify account:|harvest input:)/i.test(m)) return null;
  let match = m.match(/yielded (\d+) records/i);
  if (match) {
    const n = Number(match[1]);
    return n === 0
      ? { text: "The source returned no companies for this run.", level: "warn" }
      : { text: `The source returned ${n.toLocaleString()} companies.` };
  }
  match = m.match(/claimed=(\d+) dms=(\d+)/i);
  if (match) {
    return { text: `Looked for decision-makers at ${match[1]} companies, found ${match[2]}.`, level: Number(match[2]) === 0 ? "warn" : undefined };
  }
  if (/full-permission-actor-not-approved/i.test(m)) {
    return { text: "Apify blocked the people search: approve the actor's permissions in your Apify console.", level: "error" };
  }
  match = m.match(/^Discovered (\d+) companies/i);
  if (match) return { text: `Found ${Number(match[1]).toLocaleString()} companies.` };
  match = m.match(/^skipped (.+?): ICP (\S+) < (\d+)/i);
  if (match) return { text: `Skipped ${match[1]}: ICP score ${match[2]} is below ${match[3]}.` };
  match = m.match(/^ICP (\d+) >= (\d+): (.+)$/i);
  if (match) return { text: `${match[3]} passed the ICP filter (${match[1]}).` };
  return { text: m };
}

function ActivityCard({ logs, live }: { logs: ListBuildingJobLog[]; live: boolean }) {
  const grouped = useMemo(
    () =>
      logs
        .map((log) => {
          const h = humanizeLog(log.message);
          return h ? { ...log, message: h.text, level: h.level ?? log.level } : null;
        })
        .filter((l): l is ListBuildingJobLog => l !== null)
        .slice(0, 20),
    [logs],
  );
  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <div className="flex items-center gap-2 px-5 pt-5 pb-4">
        <ScrollText className="h-4 w-4 text-muted-foreground" />
        <h2 className="font-semibold">Activity</h2>
        {live && <span className="ml-auto text-[11px] text-muted-foreground">Live</span>}
      </div>
      <div className="px-5 pb-5">
        {grouped.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity recorded for this run.</p>
        ) : (
          <ol className="relative space-y-4 before:absolute before:left-[3px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-border">
            {grouped.map((log) => (
              <li key={log.id} className="relative pl-5">
                <span className={cn("absolute left-0 top-1.5 h-[7px] w-[7px] rounded-full ring-2 ring-background", LEVEL_DOT[log.level] ?? "bg-muted-foreground")} />
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium">{STAGE_LABEL[log.stage] ?? log.stage}</span>
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap" title={format(new Date(log.created_at), "PPpp")}>
                    {formatDistanceToNow(new Date(log.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 break-words line-clamp-3" title={log.message}>{log.message}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  );
}

function JobDetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

function ExportDialog({
  open,
  onOpenChange,
  jobId,
  defaultListId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  jobId: string;
  defaultListId: string | null;
}) {
  const { leadLists } = useLeadLists();
  const exportLeads = useExportListBuildingLeads();
  const [selectedLabels, setSelectedLabels] = useState<FitLabel[]>([
    "Strong",
    "Good",
  ]);
  const [targetList, setTargetList] = useState<string | null>(defaultListId);

  const toggleLabel = (label: FitLabel) => {
    setSelectedLabels((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const handleExport = () => {
    if (!targetList || selectedLabels.length === 0) return;
    exportLeads.mutate(
      { job_id: jobId, fit_labels: selectedLabels, target_list_id: targetList },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export leads</DialogTitle>
          <DialogDescription>
            Pick fit labels and a destination lead list.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Fit labels</Label>
            <div className="grid grid-cols-2 gap-2">
              {FIT_LABELS.map((label) => (
                <div key={label} className="flex items-center gap-2">
                  <Checkbox
                    id={`fit-${label}`}
                    checked={selectedLabels.includes(label)}
                    onCheckedChange={() => toggleLabel(label)}
                  />
                  <Label
                    htmlFor={`fit-${label}`}
                    className="cursor-pointer font-normal"
                  >
                    {label}
                  </Label>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Target lead list</Label>
            <Select
              value={targetList ?? ""}
              onValueChange={(v) => setTargetList(v || null)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a lead list" />
              </SelectTrigger>
              <SelectContent>
                {leadLists.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="cta"
            onClick={handleExport}
            disabled={
              !targetList ||
              selectedLabels.length === 0 ||
              exportLeads.isPending
            }
          >
            {exportLeads.isPending ? "Exporting..." : "Export"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
