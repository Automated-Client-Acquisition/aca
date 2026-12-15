import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  usePaginatedCampaignProgress,
  useUpdateCampaignLeadStatus,
  useRemoveCampaignLead,
  useBulkRemoveCampaignLeads,
  useBulkUpdateCampaignLeadStatus,
} from "@/hooks/useCampaignProgress";
import type { ProgressStatus, CampaignLeadFilter, CampaignProgressStats, SortField, SortDir } from "@/hooks/useCampaignProgress";
import { useLeadListMembers } from "@/hooks/useLeadListMembers";
import { useLeadLists } from "@/hooks/useLeadLists";
import type { SequenceNode, SequenceEdge } from "@/lib/sequence-utils";
import { TablePagination } from "@/components/TablePagination";
import {
  Search,
  MoreHorizontal,
  Trash2,
  Users,
  X,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Clock,
  Loader2,
  SkipForward,
  RotateCcw,
  RefreshCw,
  Unplug,
  ExternalLink,
  UserCheck,
  UserPlus,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isFilteredOut } from "@/lib/sequence-utils";
import { formatDistanceToNow } from "date-fns";
import { CampaignLeadDetailSheet } from "@/components/campaigns/CampaignLeadDetailSheet";
import type { CampaignLeadProgress } from "@/hooks/useCampaignProgress";
import { LeadsEmptyState, MetaChip, SegmentedViews, StatusPill } from "@/components/campaigns/campaign-lead-ui";
import { FILTERED_TONE, LEAD_STATUS_TONES, avatarTint, getContactIdentity } from "@/components/campaigns/campaign-lead-tones";

interface CampaignLeadTableProps {
  campaignId: string;
  leadListId?: string | null;
  leadListName?: string | null;
  leadListIds?: string[];
  totalEnrolled?: number;
  stats?: CampaignProgressStats;
  statusFilter?: CampaignLeadFilter;
  onStatusFilterChange?: (filter: CampaignLeadFilter) => void;
  sequenceNodes?: SequenceNode[];
  sequenceEdges?: SequenceEdge[];
  /** When true, the campaign is actively processing — poll for live updates. */
  isActive?: boolean;
}

// Friendly, present-tense labels for what a lead is doing on each node type.
const NODE_ACTIVITY_LABELS: Record<string, string> = {
  analyzeContact: "Analyzing contact",
  generateEmails: "Generating emails",
  connectionRequest: "Sending connection",
  message: "Sending message",
  inmail: "Sending InMail",
  email: "Sending email",
  whatsappMessage: "Sending WhatsApp",
  instagramDm: "Sending Instagram DM",
};

const COLUMNS = [
  { key: "lead", label: "Lead", defaultWidth: 240, minWidth: 140 },
  { key: "status", label: "Status", defaultWidth: 140, minWidth: 90 },
  { key: "sender", label: "Sender", defaultWidth: 160, minWidth: 100 },
  { key: "nextAction", label: "Next action", defaultWidth: 150, minWidth: 100 },
] as const;

export function CampaignLeadTable({ campaignId, leadListId, leadListName, leadListIds, totalEnrolled,
  stats, statusFilter: controlledStatusFilter, onStatusFilterChange, sequenceNodes, sequenceEdges,
  isActive }: CampaignLeadTableProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const updateStatusMutation = useUpdateCampaignLeadStatus();
  const removeMutation = useRemoveCampaignLead();
  const bulkRemoveMutation = useBulkRemoveCampaignLeads();
  const bulkUpdateStatusMutation = useBulkUpdateCampaignLeadStatus();

  const [selectedLead, setSelectedLead] = useState<CampaignLeadProgress | null>(null);
  const [detailSheetOpen, setDetailSheetOpen] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [localStatusFilter, setLocalStatusFilter] = useState<CampaignLeadFilter>("all");
  const statusFilter = controlledStatusFilter ?? localStatusFilter;
  const sourceIds = leadListIds?.length ? leadListIds : leadListId ? [leadListId] : [];
  const [previewListId, setPreviewListId] = useState(leadListId || sourceIds[0] || "");
  const selectedSourceId = sourceIds.includes(previewListId) ? previewListId : sourceIds[0];
  const [unfilteredTotal, setUnfilteredTotal] = useState<number | null>(null);
  // Audience mode is independent of the current search/filter result.
  const enrolledTotal = totalEnrolled ?? stats?.total ?? unfilteredTotal;
  const showListFallback = enrolledTotal === 0 && sourceIds.length > 0;
  const { leadLists } = useLeadLists(showListFallback);
  const selectedSourceName = leadLists.find(list => list.id === selectedSourceId)?.name
    || (selectedSourceId === leadListId ? leadListName : null) || "Source list";
  const [sortBy, setSortBy] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);

  const handleSortByNextAction = () => {
    if (sortBy === "next_action_at") {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy("next_action_at");
      setSortDir("asc");
    }
    setPage(1);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Primary: campaign progress rows
  const { data: result, isLoading, isFetching, isPlaceholderData, isError, refetch } = usePaginatedCampaignProgress(campaignId, {
    page,
    pageSize,
    search: debouncedSearch || undefined,
    status: statusFilter === "all" ? undefined : statusFilter,
    sortBy,
    sortDir,
  }, { live: isActive, enabled: !showListFallback });

  // Map node id -> node type so we can label what an in-progress lead is doing.
  const nodeTypeById = useMemo(() => {
    const map: Record<string, string> = {};
    (sequenceNodes || []).forEach((n) => {
      if (n?.id) map[n.id] = n.type;
    });
    return map;
  }, [sequenceNodes]);

  const getActivityLabel = (lead: CampaignLeadProgress): string | null => {
    if (lead.status !== "in_progress" || !lead.current_node_id) return null;
    const nodeType = nodeTypeById[lead.current_node_id];
    return (nodeType && NODE_ACTIVITY_LABELS[nodeType]) || "Processing";
  };

  useEffect(() => {
    if (!isPlaceholderData && result && statusFilter === "all" && !debouncedSearch) {
      setUnfilteredTotal(result.total);
    }
  }, [result, statusFilter, debouncedSearch, isPlaceholderData]);

  const { data: listResult, isLoading: listLoading, isFetching: listFetching,
    isError: listError, refetch: refetchList } = useLeadListMembers(
    showListFallback ? selectedSourceId : null,
    { page, pageSize, search: search || undefined },
  );

  const leads = useMemo(() => result?.data || [], [result?.data]);
  const totalItems = result?.total ?? 0;
  const totalPages = result?.totalPages ?? 0;

  // Fallback list data
  const listMembers = listResult?.data || [];
  const listTotalItems = listResult?.total ?? 0;
  const listTotalPages = listResult?.totalPages ?? 0;

  // Column resize
  const [columnWidths, setColumnWidths] = useState<number[]>(
    () => COLUMNS.map((c) => c.defaultWidth),
  );
  const resizeRef = useRef<{ colIdx: number; startX: number; startWidth: number } | null>(null);

  const handleResizeStart = useCallback(
    (colIdx: number, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      resizeRef.current = { colIdx, startX: e.clientX, startWidth: columnWidths[colIdx] };

      const onMouseMove = (ev: MouseEvent) => {
        if (!resizeRef.current) return;
        const diff = ev.clientX - resizeRef.current.startX;
        const newWidth = Math.max(
          COLUMNS[resizeRef.current.colIdx].minWidth,
          resizeRef.current.startWidth + diff,
        );
        setColumnWidths((prev) => {
          const next = [...prev];
          next[resizeRef.current!.colIdx] = newWidth;
          return next;
        });
      };

      const onMouseUp = () => {
        resizeRef.current = null;
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [columnWidths],
  );

  // Selection
  const pageIds = useMemo(() => new Set(leads.map((l) => l.id)), [leads]);
  const allPageSelected = pageIds.size > 0 && [...pageIds].every((id) => selectedIds.has(id));
  const somePageSelected = [...pageIds].some((id) => selectedIds.has(id));

  useEffect(() => {
    setSelectedIds(previous => new Set([...previous].filter(id => pageIds.has(id))));
  }, [pageIds]);

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        pageIds.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        pageIds.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());
  const setStatusFilter = (filter: CampaignLeadFilter) => {
    setLocalStatusFilter(filter);
    onStatusFilterChange?.(filter);
    setPage(1);
    clearSelection();
  };

  useEffect(() => {
    setSelectedIds(new Set());
  }, [campaignId, page, pageSize, search, statusFilter, sortBy, sortDir, selectedSourceId]);

  useEffect(() => {
    setPage(1);
    setSearch("");
    setDebouncedSearch("");
    setLocalStatusFilter("all");
    setUnfilteredTotal(null);
    setPreviewListId("");
    setSelectedLead(null);
    setDetailSheetOpen(false);
  }, [campaignId]);

  const selectedLeads = leads.filter(lead => selectedIds.has(lead.id));
  const skippableIds = selectedLeads.filter(lead => ["pending", "waiting", "in_progress"].includes(lead.status)).map(lead => lead.id);
  const resettableIds = selectedLeads.filter(lead => ["failed", "skipped", "completed", "sender_disconnected"].includes(lead.status)).map(lead => lead.id);
  const reassignableIds = selectedLeads.filter(lead => lead.status === "sender_disconnected").map(lead => lead.id);
  const isMutating = bulkRemoveMutation.isPending || bulkUpdateStatusMutation.isPending
    || updateStatusMutation.isPending || removeMutation.isPending;
  const isRefreshing = showListFallback ? listFetching : isFetching;
  const bodyLoading = showListFallback ? listLoading : isLoading;
  const bodyError = showListFallback ? listError : isError;
  const visibleTotal = showListFallback ? listTotalItems : totalItems;
  const retry = () => {
    if (!showListFallback) return refetch();
    queryClient.refetchQueries({ queryKey: ["lead-list-members-count", selectedSourceId], type: "active" });
    return refetchList();
  };
  const hasFilters = !!search || statusFilter !== "all";
  const clearFilters = () => { setSearch(""); setStatusFilter("all"); setPage(1); };
  const views: Array<{ filter: CampaignLeadFilter; label: string; count?: number }> = [
    { filter: "all", label: "All leads", count: stats?.total ?? totalEnrolled },
    { filter: "in_sequence", label: "In sequence", count: stats ? stats.pending + stats.inProgress + stats.waiting : undefined },
    { filter: "replied", label: "Replied", count: stats?.replied },
    { filter: "failed", label: "Failed", count: stats?.failed },
    { filter: "filtered", label: "Filtered", count: stats?.filteredOut },
  ];

  const handleBulkRemove = () => {
    if (selectedLeads.length === 0) return;
    bulkRemoveMutation.mutate(
      { ids: selectedLeads.map(lead => lead.id), campaignId },
      { onSuccess: () => { clearSelection(); setRemoveDialogOpen(false); } },
    );
  };

  const handleBulkSkip = () => {
    const applicable = skippableIds;
    if (applicable.length === 0) return;
    bulkUpdateStatusMutation.mutate(
      { ids: applicable, campaignId, status: "skipped" },
      { onSuccess: clearSelection },
    );
  };

  const handleBulkReset = () => {
    const applicable = resettableIds;
    if (applicable.length === 0) return;
    bulkUpdateStatusMutation.mutate(
      { ids: applicable, campaignId, status: "pending" },
      { onSuccess: clearSelection },
    );
  };

  const handleBulkReassign = () => {
    const applicable = reassignableIds;
    if (applicable.length === 0) return;
    bulkUpdateStatusMutation.mutate(
      { ids: applicable, campaignId, status: "pending" },
      { onSuccess: clearSelection },
    );
  };

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    clearSelection();
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setPage(1);
    clearSelection();
  };

  const openLead = (lead: CampaignLeadProgress) => {
    setSelectedLead(lead);
    setDetailSheetOpen(true);
  };

  const renderNextAction = (lead: CampaignLeadProgress) => {
    const activity = getActivityLabel(lead);
    if (activity) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-300">
          <Loader2 className="h-3 w-3 flex-shrink-0 animate-spin" />
          <span className="truncate">{activity}…</span>
        </span>
      );
    }
    if (["pending", "waiting", "in_progress"].includes(lead.status) && lead.connection_sent_at && !lead.connection_accepted_at) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <UserPlus className="h-3 w-3 flex-shrink-0" />
          <span className="truncate">Awaiting connection</span>
        </span>
      );
    }
    // Terminal states have no upcoming action.
    const TERMINAL = ["completed", "failed", "replied", "skipped", "handed_off", "pending_review", "sender_disconnected"];
    if (TERMINAL.includes(lead.status)) {
      return <span className="text-xs text-muted-foreground/60">No next step</span>;
    }
    if (lead.next_action_at) {
      const due = new Date(lead.next_action_at);
      // Past due time just means the lead is queued for the next processing
      // pass, not late, so surface it as queued instead of "16 minutes ago".
      const label = due.getTime() > Date.now() ? formatDistanceToNow(due, { addSuffix: true }) : "Processing soon";
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3 w-3 flex-shrink-0" />
          <span className="truncate">{label}</span>
        </span>
      );
    }
    return <span className="text-xs text-muted-foreground/60">Not scheduled</span>;
  };

  const renderStatus = (lead: CampaignLeadProgress, filtered: boolean) => {
    const tone = filtered ? FILTERED_TONE : LEAD_STATUS_TONES[lead.status] || LEAD_STATUS_TONES.pending;
    return (
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1">
          <StatusPill tone={tone} />
          {lead.connection_sent_at && (lead.connection_accepted_at ? (
            <MetaChip icon={UserCheck} tone="violet">Connected</MetaChip>
          ) : (
            <MetaChip icon={UserPlus} tone="amber">Invited</MetaChip>
          ))}
        </div>
        {lead.error_message && (
          <p
            className={cn("truncate text-[11px]", filtered ? "text-amber-700 dark:text-amber-300" : "text-red-600 dark:text-red-400")}
            title={lead.error_message}
          >
            {lead.error_message}
          </p>
        )}
      </div>
    );
  };

  const renderSender = (lead: CampaignLeadProgress) => {
    const name = lead.sender_account?.display_name;
    if (!name) return <span className="text-xs text-muted-foreground/60">Not assigned</span>;
    const disconnected = lead.sender_account && lead.sender_account.status !== "active";
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold", avatarTint(name))}>
          {getContactIdentity({ display_name: name }).initials}
        </span>
        <div className="min-w-0">
          <span className="block truncate text-xs text-foreground/80">{name}</span>
          {disconnected && (
            <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-red-600 dark:text-red-400">
              <Unplug className="h-3 w-3" />
              Disconnected
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderRowMenu = (lead: CampaignLeadProgress, displayName: string) => {
    const contact = lead.contact;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" aria-label={`Actions for ${displayName}`} disabled={isRefreshing || isMutating}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {contact?.linkedin_url && (
            <DropdownMenuItem onClick={() => window.open(contact.linkedin_url, "_blank")}>
              <ExternalLink className="h-4 w-4 mr-2" />
              Open LinkedIn
            </DropdownMenuItem>
          )}
          {contact?.id && (
            <DropdownMenuItem onClick={() => setTimeout(() => navigate(`/audiences/p/${contact.id}`), 0)}>
              <Users className="h-4 w-4 mr-2" />
              View contact
            </DropdownMenuItem>
          )}
          {["pending", "waiting", "in_progress"].includes(lead.status) && (
            <DropdownMenuItem
              onClick={() => setTimeout(() => updateStatusMutation.mutate({ id: lead.id, campaignId, status: "skipped" }), 0)}
            >
              <SkipForward className="h-4 w-4 mr-2" />
              Skip
            </DropdownMenuItem>
          )}
          {["failed", "skipped", "completed"].includes(lead.status) && (
            <DropdownMenuItem
              onClick={() => setTimeout(() => updateStatusMutation.mutate({ id: lead.id, campaignId, status: "pending" }), 0)}
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Reset to pending
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setTimeout(() => removeMutation.mutate({ id: lead.id, campaignId }), 0)}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const renderIdentity = (
    contact: { avatar_url?: string | null; job_title?: string | null; company?: string | null } | null | undefined,
    displayName: string,
    initials: string,
    onOpen: () => void,
  ) => (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar className="h-9 w-9 shrink-0 ring-1 ring-border">
        <AvatarImage src={contact?.avatar_url || undefined} alt="" referrerPolicy="no-referrer" />
        <AvatarFallback className={cn("text-xs font-semibold", avatarTint(displayName))}>{initials}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <button type="button" className="block max-w-full truncate rounded-sm text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(event) => { event.stopPropagation(); onOpen(); }}>
          {displayName}
        </button>
        {(contact?.job_title || contact?.company) && (
          <p className="truncate text-xs text-muted-foreground">
            {contact?.job_title}
            {contact?.job_title && contact?.company && <span className="px-1 text-muted-foreground/50">at</span>}
            {contact?.company && <span className="text-foreground/70">{contact.company}</span>}
          </p>
        )}
      </div>
    </div>
  );

  const pagination = (items: number, pages: number) => items > 0 && (
    <div className="border-t">
      <TablePagination
        currentPage={page}
        totalPages={Math.max(1, pages)}
        responsive
        pageSize={pageSize}
        totalItems={items}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
      />
    </div>
  );

  const thClass = "h-10 px-4 text-left align-middle text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm" aria-busy={isRefreshing}>
      <div className="space-y-4 border-b px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-semibold">{showListFallback ? "Audience preview" : "Campaign leads"}</h2>
                {enrolledTotal !== null && !showListFallback && (
                  <span className="rounded-full border bg-muted/60 px-2 py-px text-[11px] font-medium tabular-nums text-muted-foreground">
                    {enrolledTotal.toLocaleString()}
                  </span>
                )}
                {isRefreshing && <Loader2 aria-label="Updating leads" className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {showListFallback ? "Contacts that will enter when the campaign starts" : isActive ? "Live progress for every enrolled contact" : "Every contact enrolled in this campaign"}
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search campaign leads" placeholder="Search name, company or email"
                value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                className="h-9 bg-background pl-9 pr-8" />
              {search && <Button variant="ghost" size="icon" aria-label="Clear search"
                className="absolute right-0.5 top-0.5 h-8 w-8" onClick={() => setSearch("")}>
                <X className="h-3.5 w-3.5" />
              </Button>}
            </div>
            {!showListFallback && <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as CampaignLeadFilter)}>
              <SelectTrigger aria-label="Filter leads by status" className="h-9 w-full bg-background sm:w-[165px]">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="in_sequence">In sequence</SelectItem>
                <SelectItem value="filtered">Filtered out</SelectItem>
                {(Object.keys(LEAD_STATUS_TONES) as ProgressStatus[]).map(status => (
                  <SelectItem key={status} value={status}>{LEAD_STATUS_TONES[status].label}</SelectItem>
                ))}
                <SelectItem value="sequence_changed">Sequence changed</SelectItem>
              </SelectContent>
            </Select>}
          </div>
        </div>
        {showListFallback ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2.5">
            <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
              Previewing {sourceIds.length > 1 ? "one source list" : "the source list"}. These contacts are not enrolled yet; exclusions apply when the campaign starts.
            </p>
            {sourceIds.length > 1 ? (
              <Select value={selectedSourceId} onValueChange={(value) => { setPreviewListId(value); setPage(1); }}>
                <SelectTrigger aria-label="Preview source list" className="h-8 w-full max-w-[260px] bg-background text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{sourceIds.map((sourceId, index) => <SelectItem key={sourceId} value={sourceId}>
                  {leadLists.find(list => list.id === sourceId)?.name || (sourceId === leadListId ? leadListName : null) || `Source list ${index + 1}`}
                </SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <span className="max-w-full truncate rounded-full border bg-background px-2.5 py-0.5 text-[11px] font-medium">{selectedSourceName}</span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 max-w-full">
              <SegmentedViews views={views} value={statusFilter} onChange={setStatusFilter} />
            </div>
            {!bodyLoading && !bodyError && !isRefreshing && hasFilters && (
              <span className="text-xs text-muted-foreground">{visibleTotal.toLocaleString()} matching</span>
            )}
          </div>
        )}
      </div>

      {/* Bulk actions bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-sky-500/5 px-4 py-2.5 sm:px-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium tabular-nums text-sky-700 dark:text-sky-300">
            {selectedIds.size} selected
          </span>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={clearSelection}>
            <X className="mr-1 h-3.5 w-3.5" />
            Clear
          </Button>
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="cta" size="sm" className="h-8">
                  Actions
                  <ChevronDown className="ml-1 h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem disabled={skippableIds.length === 0 || isMutating || isRefreshing} onClick={() => setTimeout(handleBulkSkip, 0)}>
                  <SkipForward className="h-4 w-4 mr-2" />
                  Skip {skippableIds.length} lead{skippableIds.length === 1 ? "" : "s"}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={resettableIds.length === 0 || isMutating || isRefreshing} onClick={() => setTimeout(handleBulkReset, 0)}>
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset {resettableIds.length} to pending
                </DropdownMenuItem>
                <DropdownMenuItem disabled={reassignableIds.length === 0 || isMutating || isRefreshing} onClick={() => setTimeout(handleBulkReassign, 0)}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Reassign {reassignableIds.length} sender{reassignableIds.length === 1 ? "" : "s"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setTimeout(() => setRemoveDialogOpen(true), 0)}
                  disabled={selectedLeads.length === 0 || isMutating || isRefreshing}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Remove selected
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}

      {bodyError ? (
        <LeadsEmptyState
          role="alert"
          icon={AlertCircle}
          tone="red"
          title={`Couldn't load ${showListFallback ? "the audience preview" : "campaign leads"}`}
          body="Try again to refresh this view."
          action={<Button variant="outline" size="sm" onClick={retry}>Try again</Button>}
        />
      ) : bodyLoading ? (
        <div className="divide-y" aria-label="Loading campaign leads">
          {[1, 2, 3, 4, 5].map(row => (
            <div key={row} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
              <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-40 max-w-full" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
              <Skeleton className="hidden h-5 w-20 rounded-full sm:block" />
              <Skeleton className="hidden h-3.5 w-24 md:block" />
            </div>
          ))}
        </div>
      ) : showListFallback ? (
        listMembers.length === 0 ? (
          <LeadsEmptyState
            icon={search ? Search : Users}
            title={search ? "No matching contacts" : "This source list is empty"}
            body={search ? `No contacts match "${search}".` : "Add contacts to the source list and they will show up here."}
            action={search ? <Button variant="outline" size="sm" onClick={clearFilters}>Clear search</Button> : undefined}
          />
        ) : (
          <div>
            <ul className="divide-y">
              {listMembers.map((member) => {
                const c = member.contact;
                const { displayName, initials } = getContactIdentity(c);
                const open = () => c?.id && navigate(`/audiences/p/${c.id}`);
                return (
                  <li
                    key={member.id}
                    className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                    onClick={open}
                  >
                    <div className="min-w-0 flex-1 basis-56">{renderIdentity(c, displayName, initials, open)}</div>
                    <span className="min-w-0 max-w-full basis-48 truncate pl-12 text-xs text-muted-foreground sm:pl-0">{c?.primary_email || "No email"}</span>
                    <StatusPill tone={{ label: "Not enrolled", ...LEAD_STATUS_TONES.completed }} className="ml-12 sm:ml-0" />
                  </li>
                );
              })}
            </ul>
            {pagination(listTotalItems, listTotalPages)}
          </div>
        )
      ) : totalItems === 0 && !hasFilters ? (
        <LeadsEmptyState
          icon={Users}
          tone="sky"
          title="No leads enrolled yet"
          body={isActive ? "Leads will appear here as the campaign prepares its audience or receives contacts from a connected list workflow." : "Choose a source list or route a list workflow to this campaign to build your audience."}
          action={<Button variant="cta" size="sm" onClick={() => navigate(`/campaigns/${campaignId}/edit`)}>Manage lead sources</Button>}
        />
      ) : leads.length === 0 ? (
        <LeadsEmptyState
          icon={Search}
          title="No leads match these filters"
          body="Try a different view or clear the search to see everyone."
          action={<Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <div>
          {/* Mobile: stacked cards */}
          <div className="md:hidden">
            <div className="flex items-center gap-3 border-b bg-muted/30 px-4 py-2">
              <Checkbox
                checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                onCheckedChange={toggleSelectAll}
                aria-label="Select this page"
                disabled={isRefreshing || isMutating}
              />
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Select page</span>
              <button type="button" onClick={handleSortByNextAction}
                className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground">
                Next action
                {sortBy === "next_action_at" ? (sortDir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />) : <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />}
              </button>
            </div>
            <ul className="divide-y">
              {leads.map((lead) => {
                const filtered = lead.status === "completed" && isFilteredOut(lead.error_message);
                const isSelected = selectedIds.has(lead.id);
                const { displayName, initials } = getContactIdentity(lead.contact);
                return (
                  <li
                    key={lead.id}
                    className={cn("flex cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-muted/40", isSelected && "bg-sky-500/5")}
                    onClick={() => openLead(lead)}
                  >
                    <div className="pt-2.5" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(lead.id)}
                        aria-label={`Select ${displayName}`}
                        disabled={isRefreshing || isMutating}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      {renderIdentity(lead.contact, displayName, initials, () => openLead(lead))}
                      <div className="pl-12">{renderStatus(lead, filtered)}</div>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-12">
                        {renderNextAction(lead)}
                        <div className="min-w-0 max-w-[60%]">{renderSender(lead)}</div>
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>{renderRowMenu(lead, displayName)}</div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Desktop: resizable table */}
          <div className="hidden overflow-x-auto md:block">
            <table
              className="w-full caption-bottom text-sm"
              style={{
                tableLayout: "fixed",
                minWidth: `${columnWidths.reduce((s, w) => s + w, 0) + 44 + 52}px`,
              }}
            >
              <thead className="sticky top-0 z-10 bg-muted/40 backdrop-blur">
                <tr className="border-b">
                  <th className={thClass} style={{ width: 44 }}>
                    <Checkbox
                      checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                      onCheckedChange={toggleSelectAll}
                      aria-label="Select this page"
                      disabled={isRefreshing || isMutating}
                    />
                  </th>
                  {COLUMNS.map((col, colIdx) => (
                    <th key={col.key} className={cn(thClass, "relative select-none")} style={{ width: columnWidths[colIdx] }}>
                      {col.key === "nextAction" ? (
                        <button className="inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-foreground" onClick={handleSortByNextAction}>
                          {col.label}
                          {sortBy === "next_action_at" ? (
                            sortDir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                      <div
                        className="absolute right-0 top-2 h-6 w-1.5 cursor-col-resize rounded-full transition-colors hover:bg-primary/30 active:bg-primary/50"
                        onMouseDown={(e) => handleResizeStart(colIdx, e)}
                      />
                    </th>
                  ))}
                  <th className={thClass} style={{ width: 52 }} />
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {leads.map((lead) => {
                  const filtered = lead.status === "completed" && isFilteredOut(lead.error_message);
                  const isSelected = selectedIds.has(lead.id);
                  const { displayName, initials } = getContactIdentity(lead.contact);
                  return (
                    <tr
                      key={lead.id}
                      className={cn(
                        "group cursor-pointer border-b transition-colors hover:bg-muted/40",
                        isSelected && "bg-sky-500/5 hover:bg-sky-500/10",
                      )}
                      onClick={() => openLead(lead)}
                    >
                      <td className="px-4 py-3 align-middle" style={{ width: 44 }} onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelect(lead.id)}
                          aria-label={`Select ${displayName}`}
                          disabled={isRefreshing || isMutating}
                        />
                      </td>
                      <td className="overflow-hidden px-4 py-3 align-middle" style={{ width: columnWidths[0] }}>
                        {renderIdentity(lead.contact, displayName, initials, () => openLead(lead))}
                      </td>
                      <td className="overflow-hidden px-4 py-3 align-middle" style={{ width: columnWidths[1] }}>
                        {renderStatus(lead, filtered)}
                      </td>
                      <td className="overflow-hidden px-4 py-3 align-middle" style={{ width: columnWidths[2] }}>
                        {renderSender(lead)}
                      </td>
                      <td className="overflow-hidden px-4 py-3 align-middle" style={{ width: columnWidths[3] }}>
                        {renderNextAction(lead)}
                      </td>
                      <td className="px-2 py-3 text-right align-middle" style={{ width: 52 }} onClick={(e) => e.stopPropagation()}>
                        <div className="opacity-60 transition-opacity group-hover:opacity-100">{renderRowMenu(lead, displayName)}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pagination(totalItems, totalPages)}
        </div>
      )}

      {/* Remove confirmation dialog */}
      <AlertDialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {selectedIds.size} lead{selectedIds.size !== 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the selected leads from this campaign. Any pending actions
              will not be executed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleBulkRemove}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={bulkRemoveMutation.isPending}
            >
              {bulkRemoveMutation.isPending ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Lead detail sheet */}
      <CampaignLeadDetailSheet
        open={detailSheetOpen}
        onOpenChange={setDetailSheetOpen}
        lead={selectedLead}
        campaignId={campaignId}
        sequenceNodes={sequenceNodes || []}
        sequenceEdges={sequenceEdges || []}
      />
    </div>
  );
}
