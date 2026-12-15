import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, BarChart3, CheckCircle2, Copy, ExternalLink, MessageSquareReply, MoreHorizontal, Pause, Plus, RefreshCw,
  Search, Trash2, Users, X,
} from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { StatTile, SurfaceCard } from "@/components/surfaces";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { DuplicateSequenceDialog } from "@/components/email/DuplicateSequenceDialog";
import { SendingHealthAlert } from "@/components/SendingHealthAlert";
import { LinkedInCampaignsShowcase } from "@/components/showcase/LinkedInCampaignsShowcase";
import { NewAutomationDialog } from "@/components/automations/NewAutomationDialog";
import {
  AutomationStatusBadge, CHANNELS, KIND_LABEL, StartsWhenChips, StepChain,
} from "@/components/automations/automation-meta";
import { automationHref, useAutomations, type Automation, type AutomationKind, type AutomationStatus } from "@/hooks/useAutomations";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { useAuth } from "@/contexts/AuthContext";
import { useDuplicateCampaign, usePauseCampaign } from "@/hooks/useCampaigns";
import { useDeleteEmailSequence, useToggleSequenceStatus } from "@/hooks/useEmailSequences";
import { useArchiveWorkflow } from "@/hooks/useWorkflows";
import { cn } from "@/lib/utils";

const nf = new Intl.NumberFormat();
const PAGE = 50;

type StatusFilter = "all" | AutomationStatus;
type SortKey = "updated" | "in_it" | "replied" | "name";

const STATUS_CHIPS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "live", label: "Live" },
  { value: "paused", label: "Paused" },
  { value: "draft", label: "Draft" },
  { value: "done", label: "Finished" },
];

const pct = (n: number, d: number) => {
  if (!d) return null;
  const p = (n / d) * 100;
  return `${p < 1 ? p.toFixed(2) : p.toFixed(1)}%`;
};

/**
 * Automations: everything that runs per person, in one list. Campaigns, email
 * sequences and workflows keep their own engines and editors; a row opens the
 * editor for its kind. See tasks/automations-unified-build.md.
 */
export default function Automations() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentOrganization } = useAuth();
  const [params, setParams] = useSearchParams();
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const canCampaign = hasFeature("linkedin_campaigns");
  const canEmail = hasFeature("email_campaigns");
  const { data, isLoading, isError, refetch, isFetching } = useAutomations();

  // Filters live in the URL so the old list routes can deep-link here (?kind=sequence).
  // Old list pages carried their own values (?status=active); map or drop them.
  const rawStatus = params.get("status");
  const status: StatusFilter = rawStatus === "active" ? "live" : rawStatus === "completed" ? "done"
    : (["live", "paused", "draft", "done"] as string[]).includes(rawStatus ?? "") ? rawStatus as StatusFilter : "all";
  const rawKind = params.get("kind");
  const kind: AutomationKind | "all" = rawKind === "campaign" || rawKind === "sequence" || rawKind === "workflow" ? rawKind : "all";
  const rawChannel = params.get("channel");
  const channel = rawChannel && (rawChannel === "none" || CHANNELS.some((c) => c.value === rawChannel)) ? rawChannel : "all";
  const needsOnly = params.get("needs") === "1";
  const rawSort = params.get("sort");
  const sort: SortKey = rawSort === "in_it" || rawSort === "replied" || rawSort === "name" ? rawSort : "updated";
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [shown, setShown] = useState(PAGE);
  const [newOpen, setNewOpen] = useState(params.get("new") === "1");

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value == null || value === "" || value === "all") next.delete(key); else next.set(key, value);
    setParams(next, { replace: true });
  };
  useEffect(() => { setShown(PAGE); }, [status, kind, channel, needsOnly, sort, q]);
  // Search writes to the URL after a pause; read back from the URL it would loop.
  useEffect(() => {
    const t = setTimeout(() => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (q.trim()) next.set("q", q.trim()); else next.delete("q");
        return next;
      }, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [q, setParams]);
  // ?new=1 (from a segment's "Build a new automation") opens the dialog once.
  useEffect(() => {
    if (params.get("new") !== "1") return;
    setNewOpen(true);
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [params, setParams]);

  const all = useMemo(() => (data ?? []).filter((a) =>
    a.kind === "workflow" || (a.kind === "campaign" ? canCampaign : canEmail)), [data, canCampaign, canEmail]);

  const health = useMemo(() => ({
    live: all.filter((a) => a.status === "live").length,
    inIt: all.reduce((n, a) => n + a.in_it, 0),
    replies7d: all.reduce((n, a) => n + (a.replied_7d ?? 0), 0),
    needs: all.filter((a) => a.needs).length,
  }), [all]);

  // Counts per status reflect the other filters, so a chip never promises rows that aren't there.
  const base = useMemo(() => {
    const query = q.trim().toLowerCase();
    return all.filter((a) =>
      (kind === "all" || a.kind === kind)
      && (channel === "all" || (channel === "none" ? a.channels.length === 0 : a.channels.includes(channel as never)))
      && (!needsOnly || !!a.needs)
      && (!query || a.name.toLowerCase().includes(query)));
  }, [all, kind, channel, needsOnly, q]);
  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: base.length, live: 0, paused: 0, draft: 0, done: 0 };
    base.forEach((a) => { c[a.status] += 1; });
    return c;
  }, [base]);
  const rows = useMemo(() => base
    .filter((a) => status === "all" || a.status === status)
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "in_it") return b.in_it - a.in_it;
      if (sort === "replied") return (b.replied ?? -1) - (a.replied ?? -1);
      return new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime();
    }), [base, status, sort]);
  const firstRun = !!data && !isLoading && !isError && all.length === 0;
  const clearFilters = () => { setQ(""); setParams(new URLSearchParams(), { replace: true }); };

  // Row actions, kept from the old list pages.
  const pauseCampaign = usePauseCampaign();
  const duplicateCampaign = useDuplicateCampaign();
  const toggleSequence = useToggleSequenceStatus();
  const deleteSequence = useDeleteEmailSequence();
  const archiveWorkflow = useArchiveWorkflow();
  const [dupSequence, setDupSequence] = useState<Automation | null>(null);
  const [toRemove, setToRemove] = useState<Automation | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["automations", currentOrganization?.id] });

  if (!isLoading && !canCampaign && !canEmail && !all.length && showUpgradePrompts) {
    return (
      <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
        <div className="flex-1 p-4 sm:p-8"><LinkedInCampaignsShowcase /></div>
      </AppLayout>
    );
  }

  const strip = [
    { label: "Live", value: health.live, icon: CheckCircle2, tone: "text-emerald-600 dark:text-emerald-400" },
    { label: "In progress", value: health.inIt, icon: Users, tone: "text-sky-600 dark:text-sky-400" },
    { label: "Replies, 7 days", value: health.replies7d, icon: MessageSquareReply, tone: "text-violet-600 dark:text-violet-400" },
    { label: "Needs you", value: health.needs, icon: AlertTriangle, tone: health.needs ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground", needs: true },
  ];

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="mx-auto w-full max-w-[1400px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        <PageHeader
          concept="automations"
          title="Automations"
          description="Everything that runs per person: research, outreach, follow-up."
          actions={
            canEmail ? (
              <Button variant="outline" asChild><Link to="/email/analytics"><BarChart3 className="h-4 w-4" /> Email stats</Link></Button>
            ) : undefined
          }
        />

        {canCampaign && <SendingHealthAlert channel="social" />}
        {canEmail && <SendingHealthAlert channel="email" />}

        {/* Health strip */}
        {!firstRun && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {strip.map((c) => {
            const clickable = c.needs && c.value > 0;
            const tile = (
              <StatTile
                className={cn("h-full", clickable && "transition hover:border-amber-500/40", clickable && needsOnly && "border-amber-500/50 bg-amber-500/[0.06]")}
                label={<span className="inline-flex items-center gap-1.5"><c.icon className={cn("h-3.5 w-3.5 shrink-0", c.tone)} />{c.label}</span>}
                value={isLoading ? <Skeleton className="inline-block h-6 w-10 align-middle" /> : nf.format(c.value)}
              />
            );
            return clickable ? (
              <button key={c.label} type="button" onClick={() => setParam("needs", needsOnly ? null : "1")} aria-pressed={needsOnly}
                className="rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{tile}</button>
            ) : <div key={c.label}>{tile}</div>;
          })}
        </div>}

        {/* List */}
        <SurfaceCard className="overflow-hidden">
          {!firstRun && <div className="flex flex-col gap-2.5 border-b px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Status">
                {STATUS_CHIPS.filter((c) => c.value !== "done" || counts.done > 0).map((c) => (
                  <button key={c.value} type="button" role="tab" aria-selected={status === c.value} onClick={() => setParam("status", c.value)}
                    className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition",
                      status === c.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                    {c.label}<span className={cn("tabular-nums", status === c.value ? "opacity-70" : "opacity-60")}>{counts[c.value]}</span>
                  </button>
                ))}
              </div>
              {needsOnly && (
                <button type="button" onClick={() => setParam("needs", null)}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-500/10 px-2.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  Needs you <X className="h-3 w-3" />
                </button>
              )}
              {rows.length > 0 && (
                <Button variant="outline" size="sm" className="ml-auto h-8" onClick={() => setNewOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> New automation
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[180px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search automations" className="h-8 w-full pl-8 pr-7" aria-label="Search automations" />
                {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
              </label>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                <Select value={kind} onValueChange={(v) => setParam("kind", v)}>
                  <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All types</SelectItem>
                    {canCampaign && <SelectItem value="campaign">{KIND_LABEL.campaign}</SelectItem>}
                    {canEmail && <SelectItem value="sequence">{KIND_LABEL.sequence}</SelectItem>}
                    <SelectItem value="workflow">{KIND_LABEL.workflow}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={channel} onValueChange={(v) => setParam("channel", v)}>
                  <SelectTrigger className="h-8 w-[135px] text-xs" aria-label="Channel"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All channels</SelectItem>
                    {CHANNELS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    <SelectItem value="none">No outreach</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sort} onValueChange={(v) => setParam("sort", v === "updated" ? null : v)}>
                  <SelectTrigger className="h-8 w-[145px] text-xs" aria-label="Sort"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="updated">Recently changed</SelectItem>
                    <SelectItem value="in_it">Most people in it</SelectItem>
                    <SelectItem value="replied">Most replies</SelectItem>
                    <SelectItem value="name">Name</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>}

          {isLoading ? (
            <div className="divide-y">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex gap-4 px-4 py-4"><Skeleton className="h-4 w-1/3" /><span className="flex-1" /><Skeleton className="h-4 w-24" /></div>)}</div>
          ) : isError ? (
            <div className="px-6 py-14 text-center">
              <p className="font-medium">Couldn't load your automations</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} /> Try again
              </Button>
            </div>
          ) : !rows.length ? (
            !firstRun ? (
              <EmptyState
                concept="automations"
                size="compact"
                title="No automations match these filters"
                description="Try a different search or clear the filters to see all your automations."
                actions={<Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
              />
            ) : (
              <EmptyState
                concept="automations"
                title="Build your first automation"
                description="Pick a template for lead research, outreach, or follow-up, then edit the steps to fit how you work."
                actions={<Button variant="outline" onClick={() => setNewOpen(true)}>Browse templates</Button>}
              />
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] table-fixed text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium">
                  <tr>
                    <th className="!pl-4">Name and steps</th>
                    <th className="w-52">Starts when</th>
                    <th className="w-28">Status</th>
                    <th className="w-24 text-right">In it</th>
                    <th className="w-36 text-right">Replied</th>
                    <th className="w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.slice(0, shown).map((a) => {
                    const rate = a.replied != null ? pct(a.replied, a.total) : null;
                    return (
                      <tr key={`${a.kind}-${a.id}`} onClick={() => navigate(automationHref(a))} className="group cursor-pointer hover:bg-muted/40 [&>td]:px-3 [&>td]:py-3">
                        <td className="!pl-4">
                          <div className="min-w-0">
                            <Link to={automationHref(a)} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:underline">{a.name}</Link>
                            <div className="mt-1.5 flex min-w-0 items-center gap-2">
                              <StepChain steps={a.steps} />
                              <span className="truncate text-xs text-muted-foreground/70">{KIND_LABEL[a.kind]}</span>
                            </div>
                            {a.needs && (
                              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {a.needs}
                              </p>
                            )}
                          </div>
                        </td>
                        <td><StartsWhenChips tokens={a.starts_when} /></td>
                        <td><AutomationStatusBadge status={a.status} /></td>
                        <td className={cn("text-right tabular-nums", !a.in_it && "text-muted-foreground/60")}>{nf.format(a.in_it)}</td>
                        <td className="text-right tabular-nums">
                          {a.replied == null ? <span className="text-xs text-muted-foreground/70">no outreach</span> : (
                            <span className={cn(!a.replied && "text-muted-foreground/60")}>
                              {nf.format(a.replied)}{rate && a.replied > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{rate}</span>}
                            </span>
                          )}
                        </td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground opacity-60 group-hover:opacity-100" aria-label={`Options for ${a.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => navigate(automationHref(a))}><ExternalLink className="mr-2 h-4 w-4" /> Open</DropdownMenuItem>
                              {a.kind === "campaign" && a.status === "live" && (
                                <DropdownMenuItem onClick={() => pauseCampaign.mutate(a.id, { onSuccess: refresh })}><Pause className="mr-2 h-4 w-4" /> Pause</DropdownMenuItem>
                              )}
                              {a.kind === "sequence" && a.status === "live" && (
                                <DropdownMenuItem onClick={() => toggleSequence.mutate({ id: a.id, status: "paused" }, { onSuccess: refresh })}><Pause className="mr-2 h-4 w-4" /> Pause</DropdownMenuItem>
                              )}
                              {a.kind === "campaign" && (
                                <DropdownMenuItem disabled={duplicateCampaign.isPending}
                                  onClick={() => duplicateCampaign.mutate(a.id, { onSuccess: (c) => { refresh(); if (c?.id) navigate(`/campaigns/${c.id}`); } })}>
                                  <Copy className="mr-2 h-4 w-4" /> Duplicate
                                </DropdownMenuItem>
                              )}
                              {a.kind === "sequence" && <DropdownMenuItem onClick={() => setDupSequence(a)}><Copy className="mr-2 h-4 w-4" /> Duplicate</DropdownMenuItem>}
                              {a.kind !== "campaign" && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setToRemove(a)}>
                                    <Trash2 className="mr-2 h-4 w-4" /> {a.kind === "workflow" ? "Archive" : "Delete"}
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > shown && (
                <div className="flex items-center justify-center gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
                  Showing {nf.format(shown)} of {nf.format(rows.length)}
                  <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE * 2)}>Show more</Button>
                </div>
              )}
            </div>
          )}
        </SurfaceCard>
      </div>

      <NewAutomationDialog open={newOpen} onOpenChange={setNewOpen} />
      <DuplicateSequenceDialog
        open={!!dupSequence}
        onOpenChange={(o) => { if (!o) { setDupSequence(null); refresh(); } }}
        sequence={dupSequence ? { id: dupSequence.id, name: dupSequence.name, status: dupSequence.raw_status } : null}
        enrollmentTotal={dupSequence?.total}
      />
      <DeleteConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => !o && setToRemove(null)}
        onConfirm={() => {
          const t = toRemove;
          if (!t) return;
          if (t.kind === "workflow") archiveWorkflow.mutate(t.id, { onSuccess: refresh });
          else deleteSequence.mutate(t.id, { onSuccess: refresh });
          setToRemove(null);
        }}
        itemName={toRemove?.name || ""}
        itemType={toRemove?.kind === "workflow" ? "automation" : "email sequence"}
        confirmText={toRemove?.kind === "workflow" ? "Archive" : undefined}
        description={toRemove?.kind === "workflow"
          ? `"${toRemove?.name ?? ""}" stops running and leaves this list. Runs already finished are kept.`
          : undefined}
      />
    </AppLayout>
  );
}
