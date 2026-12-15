import { useEffect, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isTechnicallyBlockedDomain, mailboxResumeBlocker, mailboxSendingState, sequencePoolIncludesMailbox, type MailboxDomainChecks } from "@/lib/mailbox-recovery";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { MailboxTable } from "@/components/email/MailboxTable";
import { ConnectMailboxDialog } from "@/components/email/ConnectMailboxDialog";
import { MailboxEditSheet } from "@/components/email/MailboxEditSheet";
import { BulkMailboxEditDialog } from "@/components/email/BulkMailboxEditDialog";
import { BulkSignatureDialog } from "@/components/email/BulkSignatureDialog";
import { MailboxBulkActionsBar } from "@/components/email/MailboxBulkActionsBar";
import { MailboxTagFilterPopover } from "@/components/email/MailboxTagFilterPopover";
import { MailboxDomainFilterPopover } from "@/components/email/MailboxDomainFilterPopover";
import { MailboxWorkspaceFilterPopover } from "@/components/email/MailboxWorkspaceFilterPopover";
import { BulkTagDialog } from "@/components/email/BulkTagDialog";
import { BulkSetAvatarDialog } from "@/components/email/BulkSetAvatarDialog";
import { MailboxExportSkippedDialog } from "@/components/email/MailboxExportSkippedDialog";
import { TablePagination } from "@/components/TablePagination";
import { useTablePagination } from "@/hooks/useTablePagination";
import {
  useEmailMailboxes,
  useVerifiedMailboxResume,
  useMailboxSequenceAssignments,
  type MailboxResumeResult,
  useUpdateMailboxStatus,
  useDisconnectMailbox,
  useDeleteMailboxes,
  useBulkRetestConnection,
  useBulkUpdateMailboxes,
  useUpdateMailboxOwner,
  useBulkUpdateMailboxOwner,
  useExportMailboxesForMailflow,
  type MailboxExportSkipped,
} from "@/hooks/useEmailMailboxes";
import { useWatchMailboxAvatarSyncCompletion } from "@/hooks/useM365Mailboxes";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Plus, ExternalLink, Download, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EmailMailbox } from "@/types/email";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import { useEmailSendingDomains } from "@/hooks/useEmailSendingDomains";
import { EmailCampaignsShowcase } from "@/components/showcase/EmailCampaignsShowcase";

type StatusFilter = "all" | "ready" | "warming" | "paused" | "disconnected" | "attention";

function matchesStatusFilter(mailbox: EmailMailbox, filter: StatusFilter, domains: MailboxDomainChecks): boolean {
  const { state } = mailboxSendingState(mailbox, domains);
  if (filter === "all") return true;
  if (filter === "paused") return mailbox.status === "paused";
  if (filter === "disconnected") return state === "reconnect";
  if (filter === "attention") return state !== "ready" && state !== "warming";
  return state === filter;
}
function reasonCounts(reasons: string[]) {
  const counts = new Map<string, number>();
  for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function getMailboxWorkspaceName(mailbox: EmailMailbox): string | undefined {
  const value = mailbox.metadata?.zapmail_workspace_name;
  return typeof value === "string" ? value : undefined;
}

// Mailbox table, health and bulk actions. Lives in Settings > Sending;
// /email/mailboxes redirects here. Detail pages stay at /email/mailboxes/:id.
export function MailboxesSettings() {
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const canUseEmail = hasFeature("email_campaigns");
  const { data: mailboxes, isLoading, isError, refetch } = useEmailMailboxes();
  const hasMailboxes = !!mailboxes?.length;
  const verifiedResume = useVerifiedMailboxResume();
  const sequenceAssignments = useMailboxSequenceAssignments();
  const [sequenceId, setSequenceId] = useState("");
  const sequence = sequenceAssignments.data?.find((item) => item.id === sequenceId);
  const [resumeIds, setResumeIds] = useState<string[]>([]);
  const [resumeResult, setResumeResult] = useState<MailboxResumeResult | null>(null);
  const [resumeError, setResumeError] = useState(false);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("mailbox") ?? "");
  const [provider, setProvider] = useState(() => searchParams.get("provider") ?? "");
  const [showDetails, setShowDetails] = useState(false);
  const updateStatusMutation = useUpdateMailboxStatus();
  const disconnectMutation = useDisconnectMailbox();
  const bulkRetestConnection = useBulkRetestConnection();
  const bulkUpdateMailboxes = useBulkUpdateMailboxes();
  const updateOwnerMutation = useUpdateMailboxOwner();
  const bulkUpdateOwnerMutation = useBulkUpdateMailboxOwner();
  const deleteMailboxes = useDeleteMailboxes();
  const { data: orgMembers } = useOrganizationMembers();
  const [skippedExport, setSkippedExport] = useState<MailboxExportSkipped[]>([]);
  const [skippedDialogOpen, setSkippedDialogOpen] = useState(false);
  const exportMailflow = useExportMailboxesForMailflow({
    onSkipped: (skipped) => {
      setSkippedExport(skipped);
      setSkippedDialogOpen(true);
    },
  });
  const { data: sendingDomains } = useEmailSendingDomains();

  const [connectOpen, setConnectOpen] = useState(false);
  // ?status=disconnected|paused lands here pre-filtered from the
  // sending-health alerts on Automations / Sequences.
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const status = searchParams.get("status");
    return status === "disconnected" || status === "paused" ? status : "all";
  });
  const [disconnectTarget, setDisconnectTarget] = useState<string | null>(null);
  const [editMailbox, setEditMailbox] = useState<EmailMailbox | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkSignatureOpen, setBulkSignatureOpen] = useState(false);
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkSetAvatarOpen, setBulkSetAvatarOpen] = useState(false);
  const [avatarSyncJobId, setAvatarSyncJobId] = useState<string | null>(null);
  const { job: avatarSyncJob } = useWatchMailboxAvatarSyncCompletion(avatarSyncJobId, () => setAvatarSyncJobId(null));
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedWorkspaces, setSelectedWorkspaces] = useState<string[]>([]);
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Derive unique workspace names from mailbox metadata
  const workspaceNames = (() => {
    if (!mailboxes) return [];
    const names = new Set<string>();
    for (const m of mailboxes) {
      const wsName = getMailboxWorkspaceName(m);
      if (wsName) names.add(wsName);
    }
    return Array.from(names).sort();
  })();

  const domainMap = useMemo(() => {
    const map = new Map<string, string>();
    sendingDomains?.forEach((d) => map.set(d.id, d.domain));
    return map;
  }, [sendingDomains]);

  // Carry the explicit domain hold into each mailbox row.
  const domainBlockMap = useMemo(() => {
    const map = new Map<string, { domain: string; pausedAt: string | null; reason: string | null; blocked: boolean }>();
    sendingDomains?.forEach((d) => {
      map.set(d.id, {
        domain: d.domain,
        pausedAt: d.sending_paused_at ?? null,
        reason: d.sending_pause_reason ?? null,
        blocked: isTechnicallyBlockedDomain(d),
      });
    });
    return map;
  }, [sendingDomains]);

  const domainOptions = useMemo(() => {
    if (!mailboxes || !sendingDomains) return [];
    const usedDomainIds = new Set(
      mailboxes.map((m) => m.sending_domain_id).filter(Boolean)
    );
    return sendingDomains
      .filter((d) => usedDomainIds.has(d.id))
      .map((d) => ({ id: d.id, domain: d.domain }))
      .sort((a, b) => a.domain.localeCompare(b.domain));
  }, [mailboxes, sendingDomains]);

  const domainMailboxCounts = useMemo(() => {
    if (!mailboxes) return new Map<string, number>();
    const counts = new Map<string, number>();
    for (const m of mailboxes) {
      if (m.sending_domain_id) {
        counts.set(m.sending_domain_id, (counts.get(m.sending_domain_id) || 0) + 1);
      }
    }
    return counts;
  }, [mailboxes]);

  const workspaceMailboxCounts = useMemo(() => {
    if (!mailboxes) return new Map<string, number>();
    const counts = new Map<string, number>();
    for (const m of mailboxes) {
      const ws = getMailboxWorkspaceName(m);
      if (ws) counts.set(ws, (counts.get(ws) || 0) + 1);
    }
    return counts;
  }, [mailboxes]);

  const providers = [...new Set((mailboxes ?? []).map((m) => m.connection_type))].sort();
  const filtered = useMemo(() => mailboxes?.filter((m) => {
    const term = search.trim().toLowerCase();
    if (term.startsWith("@") && !m.email_address.toLowerCase().endsWith(term)) return false;
    if (term && !term.startsWith("@") && ![m.email_address, m.display_name ?? "", domainMap.get(m.sending_domain_id ?? "") ?? ""]
      .some((value) => value.toLowerCase().includes(term))) return false;
    if (provider && m.connection_type !== provider) return false;
    if (sequenceId && (!sequence || !sequencePoolIncludesMailbox(sequence.settings, m))) return false;
    if (!matchesStatusFilter(m, statusFilter, domainBlockMap)) return false;
    if (selectedTags.length > 0 && (!m.tags || !selectedTags.every((tag) => m.tags.includes(tag)))) return false;
    if (selectedWorkspaces.length > 0 && !selectedWorkspaces.includes(getMailboxWorkspaceName(m) || "")) return false;
    if (selectedDomains.length > 0 && (!m.sending_domain_id || !selectedDomains.includes(m.sending_domain_id))) return false;
    return true;
  }), [mailboxes, selectedDomains, selectedTags, selectedWorkspaces, statusFilter, domainBlockMap, domainMap, search, provider, sequenceId, sequence]);

  const { currentPage, pageSize, setCurrentPage, handlePageSizeChange, resetPage } =
    useTablePagination("email-mailboxes", 50);

  const totalFiltered = filtered?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));

  // Reset to page 1 whenever the underlying filter set shrinks past the current page.
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(1);
  }, [currentPage, totalPages, setCurrentPage]);

  // Reset to page 1 when filters change.
  useEffect(() => {
    resetPage();
  }, [statusFilter, selectedTags, selectedWorkspaces, selectedDomains, resetPage, search, provider, sequenceId]);

  const paginated = useMemo(() => {
    if (!filtered) return [];
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const visibleMailboxIds = useMemo(
    () => new Set((filtered || []).map((m) => m.id)),
    [filtered]
  );

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;

      const next = new Set(
        Array.from(prev).filter((id) => visibleMailboxIds.has(id))
      );

      return next.size === prev.size ? prev : next;
    });
  }, [visibleMailboxIds]);

  const statusFilters = ([
    ["all", "All"], ["attention", "Needs attention"], ["ready", "Available"],
    ["warming", "Warming"], ["paused", "Paused"], ["disconnected", "Connection issues"],
  ] as const).map(([key, label]) => ({
    key, label, count: (mailboxes ?? []).filter((m) => matchesStatusFilter(m, key, domainBlockMap)).length,
  })).filter((item) => item.count || item.key === "all" || item.key === "attention" || item.key === statusFilter);
  const resumeRows = (mailboxes ?? []).filter((mailbox) => resumeIds.includes(mailbox.id));
  const eligibleResumeIds = resumeRows.filter((m) => !mailboxResumeBlocker(m, domainBlockMap)).map((m) => m.id);
  const eligibleResumeSet = new Set(eligibleResumeIds);
  const affectedSequences = resumeIds.length ? (sequenceAssignments.data ?? []).filter((item) => item.status === "active" && resumeRows.some((m) => eligibleResumeSet.has(m.id) && sequencePoolIncludesMailbox(item.settings, m))) : [];
  const reviewReasons = reasonCounts([
    ...resumeRows.flatMap((m) => {
      const reason = mailboxResumeBlocker(m, domainBlockMap);
      return reason ? [reason] : [];
    }),
    ...Array.from({ length: resumeIds.length - resumeRows.length }, () => "Mailbox no longer available"),
  ]);
  const openResume = (ids: string[]) => {
    setResumeError(false);
    setResumeResult(null);
    setResumeIds(ids);
  };
  const submitResume = () => {
    setResumeError(false);
    verifiedResume.mutate(eligibleResumeIds, {
      onSuccess: (result) => {
        setResumeResult({ ...result, unchanged: [...result.unchanged, ...reviewReasons.flatMap(([label, count]) => Array(count).fill(label))] });
        setSelectedIds(new Set());
      },
      onError: () => setResumeError(true),
    });
  };

  const handlePause = (id: string) => {
    updateStatusMutation.mutate({ id, status: "paused" });
  };

  const handleResume = (id: string) => {
    openResume([id]);
  };

  const handleDisconnect = (id: string) => {
    setDisconnectTarget(id);
  };

  const confirmDisconnect = () => {
    if (disconnectTarget) {
      disconnectMutation.mutate(disconnectTarget);
      setDisconnectTarget(null);
    }
  };

  const handleBulkPause = () => {
    updateStatusMutation.mutate(
      { ids: Array.from(selectedIds), status: "paused" },
      { onSuccess: () => setSelectedIds(new Set()) },
    );
  };

  const handleBulkResume = () => openResume(Array.from(selectedIds));

  const handleBulkTestConnection = () => {
    const ids = (mailboxes ?? []).filter((m) => selectedIds.has(m.id) && m.status !== "paused" && !m.metadata?.paused_reason).map((m) => m.id);
    if (ids.length && ids.length === selectedIds.size) bulkRetestConnection.mutate(ids);
  };

  // Warmup is the `warmup_enabled` flag, not the `status` column. The warmup
  // engine (email-warmup-send-tick) only reads warmup_enabled; writing
  // status='warming' produced a badge and no warmup mail, and the status then
  // drifted back to 'ready' on the next connectivity write. Leave status alone —
  // a mailbox warms in the background while it keeps sending campaigns.
  const handleBulkStartWarming = () => {
    bulkUpdateMailboxes.mutate(
      { ids: Array.from(selectedIds), columnUpdates: { warmup_enabled: true } },
      { onSuccess: () => setSelectedIds(new Set()) }
    );
  };

  const handleBulkStopWarming = () => {
    bulkUpdateMailboxes.mutate(
      { ids: Array.from(selectedIds), columnUpdates: { warmup_enabled: false } },
      { onSuccess: () => setSelectedIds(new Set()) }
    );
  };

  const handleBulkAssignOwner = (userId: string | null) => {
    bulkUpdateOwnerMutation.mutate(
      { ids: Array.from(selectedIds), userId },
      { onSuccess: () => setSelectedIds(new Set()) }
    );
  };

  const handleBulkDelete = () => {
    deleteMailboxes.mutate(Array.from(selectedIds), {
      onSuccess: () => {
        setSelectedIds(new Set());
        setBulkDeleteOpen(false);
      },
    });
  };

  if (!canUseEmail && showUpgradePrompts) {
    return <EmailCampaignsShowcase />;
  }

  if (!canUseEmail) {
    return (
      <p className="text-muted-foreground text-center py-12">
        This feature is not available for your organization.
      </p>
    );
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold">Mailboxes</h2>
            <p className="text-muted-foreground">
              Every mailbox your sequences send from, with its health, warmup and limits.
            </p>
          </div>
          {hasMailboxes && <Button variant="outline" className="shrink-0" onClick={() => setConnectOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Connect Mailbox
          </Button>}
        </div>

        {/* Status Filter Pills + Tag Filter */}
        {hasMailboxes && <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusFilters.map((filter) => (
              <button
                key={filter.key}
                aria-pressed={statusFilter === filter.key}
                onClick={() => setStatusFilter(filter.key)}
                className={cn(
                  "px-3 py-1.5 text-xs font-medium rounded-full transition-all flex items-center gap-1.5",
                  statusFilter === filter.key
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                {filter.label}
                <span
                  className={cn(
                    "text-[10px] tabular-nums",
                    statusFilter === filter.key ? "opacity-80" : "opacity-60"
                  )}
                >
                  {filter.count}
                </span>
              </button>
            ))}
          </div>
          <Input className="w-full sm:w-56" aria-label="Search mailboxes" placeholder="Search email, name or domain" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Filter by provider" className="h-9 max-w-full rounded-md border bg-background px-2 text-sm" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">All providers</option>
            {providers.map((value) => <option key={value} value={value}>{value === "m365" ? "Microsoft 365" : value}</option>)}
          </select>
          {!!sequenceAssignments.data?.length && <select aria-label="Filter by sequence pool" className="h-9 max-w-full rounded-md border bg-background px-2 text-sm sm:max-w-56" value={sequenceId} onChange={(e) => setSequenceId(e.target.value)}>
            <option value="">All sequence pools</option>
            {sequenceAssignments.data.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.status}</option>)}
          </select>}
          <Button size="sm" variant="ghost" aria-pressed={showDetails} onClick={() => setShowDetails(!showDetails)}>{showDetails ? "Compact view" : "Show details"}</Button>
          <MailboxTagFilterPopover
            selectedTags={selectedTags}
            onSelectedTagsChange={setSelectedTags}
          />
          <MailboxDomainFilterPopover
            selectedDomainIds={selectedDomains}
            onSelectedDomainsChange={setSelectedDomains}
            domainOptions={domainOptions}
            domainMailboxCounts={domainMailboxCounts}
          />
          {workspaceNames.length > 1 && (
            <MailboxWorkspaceFilterPopover
              selectedWorkspaces={selectedWorkspaces}
              onSelectedWorkspacesChange={setSelectedWorkspaces}
              workspaceOptions={workspaceNames}
              workspaceMailboxCounts={workspaceMailboxCounts}
            />
          )}
        </div>}

        {hasMailboxes && <details className="text-sm text-muted-foreground"><summary className="cursor-pointer">Warmup tools & export</summary><div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-lg border border-amber-500/20 bg-amber-500/5">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Warm up your mailboxes with Mailflow</p>
            <p className="text-xs text-muted-foreground">
              Free for up to 100 mailboxes. Warm up your domains before sending campaigns for better deliverability.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={exportMailflow.isPending || !mailboxes?.length}
              onClick={() =>
                exportMailflow.mutate(
                  selectedIds.size > 0 ? Array.from(selectedIds) : undefined
                )
              }
            >
              {exportMailflow.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {selectedIds.size > 0
                ? `Export ${selectedIds.size} selected`
                : "Export all CSV"}
            </Button>
            <a
              href="https://www.mailflow.io/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button variant="outline" size="sm" className="gap-1.5">
                <ExternalLink className="h-3.5 w-3.5" />
                Mailflow
              </Button>
            </a>
          </div>
        </div></details>}

        {/* Microsoft 365 avatar sync progress */}
        {avatarSyncJob && (avatarSyncJob.status === "pending" || avatarSyncJob.status === "running") && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                Syncing avatars to Microsoft 365...
              </span>
              <span className="font-medium text-blue-400">
                {avatarSyncJob.processed_index}/{avatarSyncJob.total}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-500"
                style={{ width: `${(avatarSyncJob.processed_index / avatarSyncJob.total) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Mailbox Table */}
        {isLoading ? (
          <div className="border rounded-lg">
            <div className="space-y-0">
              {/* Header skeleton */}
              <div className="flex items-center gap-4 px-4 py-3 border-b bg-muted/30">
                {[40, 260, 110, 140, 160, 80, 80, 80, 120, 50].map((w, i) => (
                  <Skeleton key={i} className="h-4" style={{ width: w * 0.4 }} />
                ))}
              </div>
              {/* Row skeletons */}
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-4 border-b last:border-0">
                  <Skeleton className="w-4 h-4 rounded" />
                  <div className="flex items-center gap-3 w-[260px]">
                    <Skeleton className="w-8 h-8 rounded-md" />
                    <div className="space-y-1.5 flex-1">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-2 w-24 rounded-full" />
                  <Skeleton className="h-2 w-28 rounded-full" />
                  <Skeleton className="h-4 w-10 ml-auto" />
                  <Skeleton className="h-4 w-10" />
                  <Skeleton className="h-4 w-10" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-8 w-8 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : filtered && filtered.length > 0 ? (
          <>
            <MailboxTable
              mailboxes={paginated}
              compact={!showDetails}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              onEditSettings={setEditMailbox}
              onPause={handlePause}
              onResume={handleResume}
              onDisconnect={handleDisconnect}
              onReconnect={(id) => bulkRetestConnection.mutate([id])}
              onOwnerChange={(mailboxId, userId) =>
                updateOwnerMutation.mutate({ mailboxId, userId })
              }
              connectionTestStatuses={bulkRetestConnection.testStatuses}
              domainMap={domainMap}
              domainBlockMap={domainBlockMap}
              totalFilteredCount={totalFiltered}
              onSelectAllFiltered={() =>
                setSelectedIds(new Set((filtered || []).map((m) => m.id)))
              }
            />
            <TablePagination
              currentPage={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={totalFiltered}
              onPageChange={setCurrentPage}
              onPageSizeChange={handlePageSizeChange}
            />
          </>
        ) : (
          <div className="rounded-xl border bg-card">
            {isError ? (
              <EmptyState size="compact" concept="settings" title="Couldn't load mailboxes"
                actions={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
              />
            ) : hasMailboxes ? (
              <EmptyState size="compact" concept="inbox" title="No mailboxes match these filters"
                description="Clear the filters to see all your mailboxes."
                actions={<Button variant="outline" onClick={() => {
                  setStatusFilter("all");
                  setSearch("");
                  setProvider("");
                  setSequenceId("");
                  setSelectedTags([]);
                  setSelectedWorkspaces([]);
                  setSelectedDomains([]);
                }}>Clear filters</Button>}
              />
            ) : (
              <EmptyState concept="inbox" title="Connect your first mailbox"
                description="Connect Google, Outlook, or an SMTP mailbox, or import from ZapMail to send email sequences."
                actions={<Button variant="outline" onClick={() => setConnectOpen(true)}>Connect mailbox</Button>}
              />
            )}
          </div>
        )}
      </div>

      <ConnectMailboxDialog open={connectOpen} onOpenChange={setConnectOpen} />

      <DeleteConfirmDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
        onConfirm={confirmDisconnect}
        itemName="this mailbox"
        itemType="mailbox"
      />

      <MailboxEditSheet
        mailbox={editMailbox}
        open={!!editMailbox}
        onOpenChange={(open) => !open && setEditMailbox(null)}
      />

      <BulkMailboxEditDialog
        open={bulkEditOpen}
        onOpenChange={setBulkEditOpen}
        selectedIds={Array.from(selectedIds)}
      />

      <BulkSignatureDialog
        open={bulkSignatureOpen}
        onOpenChange={setBulkSignatureOpen}
        selectedIds={Array.from(selectedIds)}
        selectedEmails={
          mailboxes
            ?.filter((m) => selectedIds.has(m.id))
            .map((m) => m.email_address) || []
        }
        selectedMailboxes={
          mailboxes?.filter((m) => selectedIds.has(m.id)) || []
        }
      />

      <BulkTagDialog
        open={bulkTagOpen}
        onOpenChange={setBulkTagOpen}
        selectedIds={Array.from(selectedIds)}
        selectedEmails={
          mailboxes
            ?.filter((m) => selectedIds.has(m.id))
            .map((m) => m.email_address) || []
        }
      />

      <BulkSetAvatarDialog
        open={bulkSetAvatarOpen}
        onOpenChange={setBulkSetAvatarOpen}
        selectedIds={Array.from(selectedIds)}
        selectedEmails={
          mailboxes
            ?.filter((m) => selectedIds.has(m.id))
            .map((m) => m.email_address) || []
        }
        onJobStarted={setAvatarSyncJobId}
      />

      <Dialog open={resumeIds.length > 0} onOpenChange={(open) => { if (!open && !verifiedResume.isPending) setResumeIds([]); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{resumeResult ? "Resume results" : "Review mailbox resume"}</DialogTitle>
            <DialogDescription>
              {resumeResult ? "Results reflect mailbox checks after updating. Sequence schedules and assignments still apply."
                : "This removes manual mailbox pauses only. Active sequences already using these mailboxes may start sending again. Paused sequences and safety holds stay paused."}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[45vh] overflow-y-auto space-y-3 text-sm" aria-live="polite">
            {resumeResult ? <>
              <p className="font-medium">{resumeResult.available} available after verification</p>
              {reasonCounts(resumeResult.resumedWithLimits).map(([reason, count]) => <p key={reason}>{count} · {reason}</p>)}
              {resumeResult.unchanged.length > 0 && <p className="font-medium">{resumeResult.unchanged.length} left unchanged</p>}
              {reasonCounts(resumeResult.unchanged).map(([reason, count]) => <p key={reason}>{count} · {reason}</p>)}
              {resumeResult.unverified > 0 && <p>{resumeResult.unverified} could not be verified. Refresh before retrying.</p>}
            </> : <>
              <p className="font-medium">{eligibleResumeIds.length} of {resumeIds.length} can have their manual pause lifted</p>
              <ul className="space-y-1 text-muted-foreground" aria-label="Mailboxes selected for resume">
                {resumeRows.slice(0, 5).map((m) => <li key={m.id} className="break-all">{m.email_address}</li>)}
                {resumeRows.length > 5 && <li>And {resumeRows.length - 5} more</li>}
              </ul>
              {affectedSequences.length > 0 && <p><strong>Active pools that could use them:</strong> {affectedSequences.slice(0, 4).map((item) => item.name).join(", ")}{affectedSequences.length > 4 ? ` and ${affectedSequences.length - 4} more` : ""}.</p>}
              {sequenceAssignments.isError && <p>Active sequence assignments could not be checked.</p>}
              {reviewReasons.map(([reason, count]) => <p key={reason}>{count} left unchanged · {reason}</p>)}
              {resumeError && <p role="alert">Resume could not be verified. Close and refresh before retrying.</p>}
            </>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={verifiedResume.isPending} onClick={() => setResumeIds([])}>{resumeResult ? "Done" : "Cancel"}</Button>
            {!resumeResult && <Button disabled={!eligibleResumeIds.length || verifiedResume.isPending || resumeError} onClick={submitResume}>
              {verifiedResume.isPending ? "Resuming and verifying…" : `Resume ${eligibleResumeIds.length}`}
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MailboxBulkActionsBar
        selectedCount={selectedIds.size}
        onClearSelection={() => { setSelectedIds(new Set()); bulkRetestConnection.clearTestStatuses(); }}
        onBulkEdit={() => setBulkEditOpen(true)}
        onBulkSignature={() => setBulkSignatureOpen(true)}
        onBulkTag={() => setBulkTagOpen(true)}
        onBulkSetAvatar={() => setBulkSetAvatarOpen(true)}
        onBulkPause={handleBulkPause}
        onBulkResume={handleBulkResume}
        canResume={(mailboxes ?? []).some((m) => selectedIds.has(m.id) && m.status === "paused")}
        canPause={(mailboxes ?? []).some((m) => selectedIds.has(m.id) && m.status === "ready" && !m.metadata?.paused_reason) && !updateStatusMutation.isPending}
        onBulkStartWarming={handleBulkStartWarming}
        onBulkStopWarming={handleBulkStopWarming}
        onBulkTestConnection={handleBulkTestConnection}
        isTestingConnection={bulkRetestConnection.isPending}
        canTestConnection={(mailboxes ?? []).filter((m) => selectedIds.has(m.id) && m.status !== "paused" && !m.metadata?.paused_reason).length === selectedIds.size}
        onBulkExportMailflow={() => exportMailflow.mutate(Array.from(selectedIds))}
        isExporting={exportMailflow.isPending}
        onBulkDelete={() => setBulkDeleteOpen(true)}
        onBulkAssignOwner={handleBulkAssignOwner}
        members={orgMembers}
      />

      <DeleteConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        onConfirm={handleBulkDelete}
        itemName={`${selectedIds.size} mailbox${selectedIds.size > 1 ? "es" : ""}`}
        itemType="mailbox"
      />

      <MailboxExportSkippedDialog
        open={skippedDialogOpen}
        onOpenChange={setSkippedDialogOpen}
        skipped={skippedExport}
      />
    </>
  );
}
