import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import {
  AlertTriangle, Building2, ChevronDown, ExternalLink, Filter, Globe, List as ListIcon, Loader2, Mail, MailSearch, MoreHorizontal, Pencil,
  BadgeCheck, Building, Download, Search, SlidersHorizontal, Tag, Trash2, Upload, UserMinus, Users, X, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/EmptyState";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { DataGrid } from "@/components/data-table/DataGrid";
import { CompanyLogo, cleanDomain } from "@/components/data-table/visuals";
import { AdvancedFilters } from "@/components/contacts/AdvancedFilters";
import { StartAutomationDialog } from "@/components/automations/StartAutomationDialog";
import { FindEmailsDialog } from "@/components/lead-lists/FindEmailsDialog";
import { VerifyEmailsDialog } from "@/components/lead-lists/VerifyEmailsDialog";
import { AnalyzeCompaniesDialog } from "@/components/lead-lists/AnalyzeCompaniesDialog";
import { SetCustomFieldDialog } from "@/components/contacts/SetCustomFieldDialog";
import { ExportContactsDialog } from "@/components/contacts/ExportContactsDialog";
import { useExportContacts } from "@/hooks/useExportContacts";
import { useVerifyEmails } from "@/hooks/useEmailSequences";
import { SegmentRail, type RailScope } from "@/components/audiences/SegmentRail";
import { SegmentFlow } from "@/components/audiences/SegmentFlow";
import { PersonRecord, personName } from "@/components/audiences/PersonRecord";
import { CompanyRecord, companyPatch } from "@/components/audiences/CompanyRecord";
import { useBulkDeleteContacts, useBulkSetContactCustomField, useUpdateContact } from "@/hooks/crm/useContacts";
import { useUpdateCrmCompany } from "@/hooks/useCrmCompanies";
import {
  audienceViewCriteria, countFilters, useAudienceCompanies, useAudiencePeople, useEverybodyCounts, useSegmentLinks, useSegments, type SegmentLink,
} from "@/hooks/useAudiences";
import { EMPTY_SELECTION, selectionCount, type ListColumn, type ListRow, type Selection } from "@/hooks/useDataTables";
import { useFetchAllFilteredContactIds, type ContactsFilters, type CrmContact } from "@/hooks/crm/useContacts";
import { useFetchSmartListContactIds } from "@/hooks/useSmartListContacts";
import { useCreateSmartList, useDeleteLeadList, useUpdateSmartList, type LeadList } from "@/hooks/useLeadLists";
import {
  buildRpcFilters, useBulkAddLeadListMembers, useBulkRemoveFilteredLeadListMembers, useBulkRemoveLeadListMembers, useFetchAllListMemberIds,
} from "@/hooks/useLeadListMembers";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { criteriaToEnrichment, mergeEnrichmentIntoCriteria, SMARTLIST_HIDDEN_FIELDS } from "@/lib/smart-list-criteria";
import { summarizeSmartSegmentCriteria } from "@/lib/smart-segment-rules";
import type { CrmCompany, CrmCompanyRow } from "@/hooks/useCrmCompanies";
import type { EnrichmentFilters } from "@/types/enrichment-filters";

const nf = new Intl.NumberFormat();
const ago = (iso?: string | null) => (iso ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true }) : null);
const human = (s?: string | null) => (s ? s.replace(/_/g, " ") : null);
/** Past this, a selection is a segment's job: save it, then start an automation on the segment. */
const MAX_PICK = 10_000;

const col = (key: string, name: string, width: number, type: ListColumn["type"] = "text", position = 0): ListColumn =>
  ({ id: key, list_id: "audience", key, name, type, config: {}, position, width, hidden: false });

const PEOPLE_COLUMNS: ListColumn[] = [
  col("full_name", "Name", 220), col("job_title", "Title", 220), col("company_name", "Company", 200),
  col("email", "Email", 230, "email"), col("linkedin_url", "LinkedIn", 160, "url"), col("country", "Location", 150),
  col("outreach_status", "Outreach", 140), col("tags", "Tags", 180), col("lead_score", "Score", 80, "number"),
  col("last_activity", "Last activity", 140), col("source", "Source", 140), col("added", "Added", 130),
].map((c, i) => ({ ...c, position: i }));

const COMPANY_COLUMNS: ListColumn[] = [
  col("company_name", "Company", 240), col("domain", "Domain", 190), col("industry", "Industry", 200),
  col("employee_count", "Size", 130), col("country", "Location", 150), col("contact_count", "People", 90, "number"),
  col("account_stage", "Stage", 130), col("last_signal", "Last signal", 140),
].map((c, i) => ({ ...c, position: i }));

type PickAction = "start" | "emails" | "verify" | "research" | "field" | "export" | "delete";

const PEOPLE_EDITABLE = new Set(["full_name", "job_title", "company_name", "email", "linkedin_url", "country", "tags", "lead_score"]);
const COMPANY_EDITABLE = new Set(["company_name", "domain", "industry", "employee_count", "country"]);

/** Postgres cancelled the query at the role's statement timeout. */
const timedOut = (e: unknown) => {
  const err = e as { code?: string; message?: string } | null;
  return err?.code === "57014" || /statement timeout/i.test(err?.message ?? "");
};

/** What deleting a segment does to each thing connected to it (see the lead_lists foreign keys). */
function deleteEffect(l: SegmentLink): string {
  if (l.role === "feeds") return "stops taking people from it. Anyone it already took keeps going.";
  if (l.kind === "signal_rule") return "stops sending people here. Its rule for this segment is deleted.";
  if (l.kind === "watcher") return "stops adding people here. The watcher is deleted.";
  return "stops adding people to it.";
}

function personRow(c: CrmContact, i: number): ListRow {
  return {
    id: i + 1, contact_id: c.id, created_at: c.created_at, cell_meta: {},
    data: {
      full_name: personName(c), job_title: c.job_title, company_name: c.company, company_url: c.company_website,
      email: c.primary_email, linkedin_url: c.primary_linkedin_url, country: c.country, outreach_status: c.outreach_status,
      tags: (c.tags ?? []).join(", ") || null, lead_score: c.lead_score, last_activity: ago(c.last_activity_at),
      source: human(c.source), added: ago(c.created_at),
    },
  };
}

function companyRow(c: CrmCompanyRow, i: number): ListRow {
  return {
    id: i + 1, contact_id: null, created_at: c.created_at, cell_meta: {},
    data: {
      company_name: c.name, domain: c.domain ?? (c.website_url ? cleanDomain(c.website_url) : null), industry: c.industry,
      employee_count: c.employee_count, country: c.country, contact_count: c.contact_count, account_stage: human(c.account_stage),
      last_signal: ago(c.last_signal_at),
    },
  };
}

export default function Audiences() {
  const { segmentId } = useParams<{ segmentId?: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const companiesView = pathname.startsWith("/audiences/companies");

  const { segments, isLoading: segmentsLoading } = useSegments();
  const linksQ = useSegmentLinks();
  const links = useMemo(() => linksQ.data ?? {}, [linksQ.data]);
  const counts = useEverybodyCounts();
  const segment = segmentId ? segments.find((s) => s.id === segmentId) ?? null : null;
  const live = !!segment?.is_smart;
  const scope: RailScope = companiesView ? "companies" : segmentId ?? "people";

  // Editing who belongs in a live segment: the drawer holds the segment's own filters, and the grid
  // previews the edited segment until you save. Keyed to the segment, so leaving it drops the edit.
  const [editing, setEditing] = useState<{ id: string; filters: EnrichmentFilters } | null>(null);
  const editingNow = editing && segment && live && editing.id === segment.id ? editing : null;
  const draftCriteria = useMemo(
    () => (editingNow && segment ? mergeEnrichmentIntoCriteria(segment.filter_criteria ?? {}, editingNow.filters) : null),
    [editingNow, segment],
  );

  const [searchText, setSearchText] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const search = useDebouncedValue(searchText, 300);
  const [filters, setFilters] = useState<EnrichmentFilters>({});
  const [filterOpen, setFilterOpen] = useState(false);
  // Selection and the open row belong to one view (scope, search, filters). Keyed rather than reset in
  // an effect, so a navigation never renders the old view's row or selection against the new rows.
  const viewKey = `${scope}|${search}|${JSON.stringify(filters)}|${draftCriteria ? JSON.stringify(draftCriteria) : ""}`;
  const [selState, setSelState] = useState<{ key: string; sel: Selection }>({ key: viewKey, sel: EMPTY_SELECTION });
  const selection = selState.key === viewKey ? selState.sel : EMPTY_SELECTION;
  const setSelection = (sel: Selection) => setSelState({ key: viewKey, sel });
  const [activeState, setActiveState] = useState<{ key: string; cell: { rowId: number; key: string } } | null>(null);
  const activeCell = activeState?.key === viewKey ? activeState.cell : null;
  const setActiveCell = (cell: { rowId: number; key: string } | null) => setActiveState(cell ? { key: viewKey, cell } : null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [segmentName, setSegmentName] = useState("");
  const [picked, setPicked] = useState<{ ids: string[]; action: PickAction } | null>(null);
  const { run: runVerify } = useVerifyEmails();
  const exportContacts = useExportContacts();
  const setCustomField = useBulkSetContactCustomField();
  const bulkDelete = useBulkDeleteContacts();
  const donePicked = () => { setPicked(null); setSelection(EMPTY_SELECTION); };
  const [startOnSegment, setStartOnSegment] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [renameTarget, setRenameTarget] = useState<LeadList | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<LeadList | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [version, setVersion] = useState(0);

  // A new scope starts with no search or filters.
  useEffect(() => { setSearchText(""); setFilters({}); }, [scope]);

  const waitingForSegment = !!segmentId && !segment;
  const people = useAudiencePeople(
    draftCriteria ? { kind: "draft", criteria: draftCriteria } : segment ? { kind: "segment", segment } : { kind: "all" },
    search, draftCriteria ? {} : filters, !companiesView && !waitingForSegment, version,
  );
  const companies = useAudienceCompanies(search, companiesView);

  // Edits saved from the grid or a record show at once, without reloading the pages already scrolled through.
  const [personEdits, setPersonEdits] = useState<Record<string, CrmContact>>({});
  const [companyEdits, setCompanyEdits] = useState<Record<string, CrmCompany>>({});
  const peopleList = useMemo(() => people.people.map((p) => (personEdits[p.id] ? { ...p, ...personEdits[p.id] } : p)), [people.people, personEdits]);
  const companyList = useMemo(() => companies.companies.map((c) => (companyEdits[c.id] ? { ...c, ...companyEdits[c.id] } : c)), [companies.companies, companyEdits]);
  const rows = useMemo(() => (companiesView ? companyList.map(companyRow) : peopleList.map(personRow)), [companiesView, companyList, peopleList]);
  const updateContact = useUpdateContact();
  const updateCompany = useUpdateCrmCompany();
  const savedPerson = (c: CrmContact) => setPersonEdits((e) => ({ ...e, [c.id]: c }));
  const savedCompany = (c: CrmCompany) => setCompanyEdits((e) => ({ ...e, [c.id]: c }));
  /** Typing in a grid cell writes the field behind it. Computed columns (activity, source, dates) stay read-only. */
  const editCell = (row: ListRow, column: ListColumn, value: string) => {
    const v = value.trim() === "" ? null : value.trim();
    if (companiesView) {
      const c = companyList[row.id - 1];
      const key = ({ company_name: "name", domain: "domain", industry: "industry", employee_count: "employee_count", country: "country" } as Record<string, string>)[column.key];
      if (!c || !key) return;
      updateCompany.mutate({ id: c.id, patch: companyPatch(key, value.trim()) as never }, { onSuccess: savedCompany });
      return;
    }
    const p = peopleList[row.id - 1];
    if (!p) return;
    let patch: Record<string, unknown>;
    if (column.key === "full_name") {
      const [first, ...rest] = (v ?? "").split(/\s+/);
      patch = { first_name: first || null, last_name: rest.join(" ") || null, display_name: v ?? "" };
    } else if (column.key === "tags") {
      patch = { tags: value.split(",").map((t) => t.trim()).filter(Boolean) };
    } else if (column.key === "lead_score") {
      patch = { lead_score: v == null ? 0 : Number(v) };
    } else {
      const key = ({ job_title: "job_title", company_name: "company", email: "primary_email", linkedin_url: "primary_linkedin_url", country: "country" } as Record<string, string>)[column.key];
      if (!key) return;
      patch = { [key]: v };
    }
    updateContact.mutate({ id: p.id, ...patch } as Parameters<typeof updateContact.mutate>[0], { onSuccess: savedPerson });
  };
  const total = companiesView ? companies.total : people.total;
  const selectedCount = selectionCount(selection, total);
  const nFilters = countFilters(filters);
  const firstAudience = !segmentId && total === 0 && !searchText.trim() && !search.trim() && !nFilters;
  const drawerFilters = editingNow ? editingNow.filters : filters;
  const setDrawerFilters = (f: EnrichmentFilters) => (editingNow ? setEditing({ id: editingNow.id, filters: f }) : setFilters(f));

  const fetchAllIds = useFetchAllFilteredContactIds();
  const fetchSegmentIds = useFetchSmartListContactIds();
  const fetchMemberIds = useFetchAllListMemberIds();
  const createSegment = useCreateSmartList();
  const updateSegment = useUpdateSmartList();
  const deleteSegment = useDeleteLeadList();
  const addMembers = useBulkAddLeadListMembers();
  const removeMembers = useBulkRemoveLeadListMembers();
  const removeMatching = useBulkRemoveFilteredLeadListMembers();
  const fixedSegments = useMemo(() => segments.filter((s) => !s.is_smart && s.id !== segmentId).slice(0, 30), [segments, segmentId]);

  /** The contact ids behind the selection; select-all is resolved on the server's own ordering. */
  const resolveIds = async (): Promise<string[] | null> => {
    if (selection.mode === "ids") {
      return [...selection.ids].map((id) => peopleList[id - 1]?.id).filter(Boolean) as string[];
    }
    if (selectedCount > MAX_PICK) {
      toast.error(`That is ${nf.format(selectedCount)} people. Save them as a segment, then start an automation on the segment.`);
      return null;
    }
    setResolving(true);
    try {
      const limit = selection.limit ?? undefined;
      const term = search.trim() || undefined;
      const ids = segment && live
        ? await fetchSegmentIds.mutateAsync({ listId: segment.id, limit, search: term, sortBy: "last_activity_at", sortDirection: "desc", viewCriteria: nFilters ? mergeEnrichmentIntoCriteria({}, filters) : undefined })
        : segment
          ? await fetchMemberIds.mutateAsync({ listId: segment.id, limit, search: term, enrichmentFilters: nFilters ? filters : undefined })
          : audienceViewCriteria(filters)
            ? await fetchSegmentIds.mutateAsync({ listId: null, limit, search: term, sortBy: "last_activity_at", sortDirection: "desc", viewCriteria: audienceViewCriteria(filters)! })
            : await fetchAllIds.mutateAsync({ ...filters, search: term, sortBy: "last_activity_at", sortDirection: "desc" } as ContactsFilters);
      const skip = new Set([...selection.except].map((id) => peopleList[id - 1]?.id).filter(Boolean));
      return (limit ? ids.slice(0, limit) : ids).filter((id) => !skip.has(id));
    } catch (e) {
      toast.error((e as Error).message || "Could not collect the selected people");
      return null;
    } finally {
      setResolving(false);
    }
  };

  const act = async (action: PickAction) => {
    const ids = await resolveIds();
    if (ids?.length) setPicked({ ids, action });
  };

  const addToSegment = async (listId: string, listName: string) => {
    const ids = await resolveIds();
    if (!ids?.length) return;
    addMembers.mutate({ list_id: listId, contact_ids: ids }, {
      onSuccess: () => { toast.success(`Added ${nf.format(ids.length)} ${ids.length === 1 ? "person" : "people"} to ${listName}`); setSelection(EMPTY_SELECTION); },
      onError: (e: Error) => toast.error(e.message),
    });
  };

  const saveSegment = () => {
    const name = segmentName.trim();
    if (!name) return;
    const view = mergeEnrichmentIntoCriteria({}, filters);
    const filter_criteria = live && segment ? { ...(segment.filter_criteria ?? {}), ...view } : view;
    createSegment.mutate({ name, filter_criteria }, {
      onSuccess: (list) => { setSaveOpen(false); setSegmentName(""); setFilterOpen(false); navigate(`/audiences/s/${list.id}`); },
    });
  };

  const startRename = (s: LeadList) => { setRenameTarget(s); setRenameValue(s.name); };
  const saveRename = () => {
    const name = renameValue.trim();
    if (!renameTarget || !name || name === renameTarget.name) { setRenameTarget(null); return; }
    updateSegment.mutate({ id: renameTarget.id, name }, { onSuccess: () => setRenameTarget(null) });
  };

  const startEdit = (s: LeadList) => {
    if (s.id !== segmentId) navigate(`/audiences/s/${s.id}`);
    setEditing({ id: s.id, filters: criteriaToEnrichment(s.filter_criteria ?? {}) });
    setFilterOpen(true);
  };
  const cancelEdit = () => { setEditing(null); setFilterOpen(false); };
  const saveEdit = () => {
    if (!editingNow || !draftCriteria) return;
    updateSegment.mutate({ id: editingNow.id, filter_criteria: draftCriteria }, { onSuccess: () => { setEditing(null); setFilterOpen(false); } });
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const gone = deleteTarget;
    deleteSegment.mutate(gone.id, {
      onSuccess: () => { setDeleteTarget(null); if (gone.id === segmentId) navigate("/audiences"); },
    });
  };

  /** Take the selected people out of this fixed segment. They stay in the CRM and in other segments. */
  const confirmRemove = async () => {
    if (!segment || live) return;
    const done = () => { setRemoveOpen(false); setSelection(EMPTY_SELECTION); setVersion((v) => v + 1); };
    if (selection.mode === "all" && selection.limit == null && selection.except.size === 0) {
      removeMatching.mutate({ listId: segment.id, filters: buildRpcFilters(search.trim() || undefined, nFilters ? filters : undefined) }, { onSuccess: done });
      return;
    }
    const ids = await resolveIds();
    if (!ids?.length) return;
    removeMembers.mutate({ listId: segment.id, contactIds: ids }, { onSuccess: done });
  };

  const goScope = (s: RailScope) => navigate(s === "people" ? "/audiences" : s === "companies" ? "/audiences/companies" : `/audiences/s/${s}`);
  const activeIndex = activeCell ? activeCell.rowId - 1 : -1;
  const activePerson = !companiesView && activeIndex >= 0 ? peopleList[activeIndex] : null;
  const activeCompany = companiesView && activeIndex >= 0 ? companyList[activeIndex] : null;
  const step = (d: number) => {
    const next = activeIndex + d;
    if (next < 0 || next >= rows.length) return;
    setActiveCell({ rowId: next + 1, key: activeCell?.key ?? "full_name" });
    if (d > 0 && next >= rows.length - 5 && people.hasMore) people.loadMore();
  };

  const title = companiesView ? "All companies" : segment ? segment.name : segmentId ? (segmentsLoading ? "Loading…" : "Segment not found") : "All people";
  const definition = segment
    ? live ? summarizeSmartSegmentCriteria(segment.filter_criteria ?? {}) || "Everyone you know" : segment.description || "People added to it by hand, from an import or from a table."
    : companiesView ? "Every company you know, one record each." : "Everyone you know, one record each. Filter, save it as a segment, then put the segment to work.";
  const noun = companiesView ? (total === 1 ? "company" : "companies") : total === 1 ? "person" : "people";
  const slow = !companiesView && timedOut(people.error);
  const countLabel = total == null ? (slow ? "Too many to count" : "Counting…") : `${nf.format(total)} ${noun}`;
  const canSave = !companiesView && !editingNow && nFilters > 0 && (!segment || live);
  const segmentLinks = segment ? links[segment.id] ?? [] : [];
  const alwaysOn = segmentLinks.filter((l) => l.role === "feeds" && l.always && l.on);
  const removing = removeMembers.isPending || removeMatching.isPending;
  const deleteLinks = deleteTarget ? links[deleteTarget.id] ?? [] : [];
  // Rules the filter panel can't show (source, tags, signals…) ride along untouched when you save an edit.
  const keptRules = editingNow && segment ? summarizeSmartSegmentCriteria(mergeEnrichmentIntoCriteria(segment.filter_criteria ?? {}, {})) : "";

  return (
    <AppLayout workspace disableScroll>
      <div className="flex h-full min-h-0 flex-col bg-background">
        {/* Top bar */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
          <SidebarTrigger className="h-8 w-8 text-muted-foreground" />
          <span className="flex items-center gap-2 px-1 text-[15px] font-semibold tracking-tight">
            <GlyphTile glyph={CONCEPTS.audiences.glyph} tone={CONCEPTS.audiences.tone} size="sm" variant="soft" />
            Audiences
          </span>
          {/* Phone: the rail becomes a picker */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 max-w-[45vw] md:hidden"><span className="truncate">{title}</span><ChevronDown className="h-3.5 w-3.5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-[60vh] w-64 overflow-y-auto">
              <DropdownMenuItem onClick={() => goScope("people")}><Users className="mr-2 h-4 w-4" /> All people</DropdownMenuItem>
              <DropdownMenuItem onClick={() => goScope("companies")}><Building2 className="mr-2 h-4 w-4" /> All companies</DropdownMenuItem>
              {segments.length > 0 && <DropdownMenuSeparator />}
              {segments.map((s) => <DropdownMenuItem key={s.id} onClick={() => goScope(s.id)}>{s.is_smart ? <Filter className="mr-2 h-4 w-4" /> : <ListIcon className="mr-2 h-4 w-4" />}<span className="truncate">{s.name}</span></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="flex-1" />
          {!firstAudience && <>
            <Button asChild variant="outline" size="sm" className="h-8 hidden sm:inline-flex"><Link to="/leads/import"><Upload className="h-3.5 w-3.5" /> Import</Link></Button>
            <Button asChild variant="outline" size="sm" className="h-8"><Link to="/tables/new/people"><Search className="h-3.5 w-3.5" /> Find people</Link></Button>
          </>}
        </div>

        <div className="flex min-h-0 flex-1">
          <SegmentRail className="hidden md:flex" scope={scope} segments={segments} links={links}
            counts={{ people: counts.data?.people ?? null, companies: counts.data?.companies ?? null }}
            onSelect={goScope}
            onNewSegment={() => { goScope("people"); setFilterOpen(true); toast("Pick who belongs in it, then Save as segment."); }}
            onRename={startRename} onEditFilters={startEdit} onDelete={setDeleteTarget} />

          <main className="flex min-w-0 flex-1 flex-col">
            {/* What this is, and for a segment, what fills it and what runs on it */}
            <header className="shrink-0 space-y-2 border-b px-4 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-lg font-semibold tracking-tight">{title}</h1>
                  {segment && (
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", live ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                      {live ? "Live" : "Fixed"}
                    </span>
                  )}
                  {segment && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground" aria-label="Segment actions">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-52">
                        <DropdownMenuItem onClick={() => startRename(segment)}><Pencil className="mr-2 h-4 w-4" /> Rename</DropdownMenuItem>
                        {live && <DropdownMenuItem onClick={() => startEdit(segment)}><SlidersHorizontal className="mr-2 h-4 w-4" /> Edit filters</DropdownMenuItem>}
                        <DropdownMenuItem asChild><Link to={`/leads/lists/${segment.id}`}><ExternalLink className="mr-2 h-4 w-4" /> Open in Lists</Link></DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setDeleteTarget(segment)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete segment</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                <p className="truncate text-sm text-muted-foreground" title={definition}>{draftCriteria ? summarizeSmartSegmentCriteria(draftCriteria) || "Everyone you know" : definition}</p>
              </div>
              {segment && <SegmentFlow segmentId={segment.id} live={live} links={links[segment.id] ?? []} onEditFilters={() => startEdit(segment)} onStart={() => setStartOnSegment(true)} />}
            </header>

            {/* Toolbar */}
            <div className={cn("h-11 shrink-0 items-center gap-1 overflow-x-auto border-b bg-[color-mix(in_srgb,hsl(var(--muted))_25%,hsl(var(--background)))] px-2", firstAudience ? "hidden" : "flex")}>
              <span className="flex h-7 shrink-0 items-center rounded-full bg-muted/70 px-2.5 text-xs font-medium tabular-nums text-muted-foreground"
                title={people.searchCapped ? "Search shows the best 1,000 matches" : undefined}>
                {countLabel}{!companiesView && people.searchCapped ? ", best 1,000 matches" : ""}
              </span>
              <span className="mx-1 h-4 w-px shrink-0 bg-border" />
              {!companiesView && (
                <Button variant="ghost" size="sm" aria-expanded={filterOpen} onClick={() => setFilterOpen((o) => !o)}
                  className={cn("h-8 shrink-0 gap-1.5 px-2", nFilters ? "text-foreground" : "text-muted-foreground", filterOpen && "bg-muted")}>
                  <SlidersHorizontal className="h-4 w-4" /> {editingNow ? "Editing filters" : "Filter"}
                  {!editingNow && nFilters > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{nFilters}</span>}
                </Button>
              )}
              {searchOpen || searchText ? (
                <label className="relative shrink-0">
                  <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
                  <Input autoFocus value={searchText} onChange={(e) => setSearchText(e.target.value)} onBlur={() => setSearchOpen(false)}
                    onKeyDown={(e) => { if (e.key === "Escape") { setSearchText(""); setSearchOpen(false); } }}
                    placeholder={companiesView ? "Search companies" : "Search people"} className="h-8 w-56 pl-8 text-sm" aria-label="Search" />
                </label>
              ) : (
                <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-muted-foreground" aria-label="Search" title="Search" onClick={() => setSearchOpen(true)}>
                  <Search className="h-4 w-4" />
                </Button>
              )}
              {canSave && (
                <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={() => setSaveOpen(true)}>
                  <Filter className="h-3.5 w-3.5" /> Save as segment
                </Button>
              )}
              <span className="flex-1" />
              {selectedCount > 0 && !companiesView && !editingNow && (
                <>
                  <span className="shrink-0 px-2 text-sm tabular-nums text-muted-foreground">
                    <span className="font-medium text-foreground">{nf.format(selectedCount)}</span> selected
                  </span>
                  <Button variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => setSelection(EMPTY_SELECTION)}>Clear</Button>
                  {segment && !live && (
                    <Button variant="outline" size="sm" className="h-8 shrink-0" onClick={() => setRemoveOpen(true)}>
                      <UserMinus className="h-3.5 w-3.5" /> Remove
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="cta" size="sm" className="h-8 shrink-0" disabled={resolving}>
                        {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Actions <ChevronDown className="h-3.5 w-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-64">
                      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{nf.format(selectedCount)} {selectedCount === 1 ? "person" : "people"}</DropdownMenuLabel>
                      <DropdownMenuItem onClick={() => act("start")}><Zap className="mr-2 h-4 w-4" /> Start an automation</DropdownMenuItem>
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger><ListIcon className="mr-2 h-4 w-4" /> Add to a segment</DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="max-h-80 w-64 overflow-y-auto">
                          {fixedSegments.length ? fixedSegments.map((s) => (
                            <DropdownMenuItem key={s.id} onClick={() => addToSegment(s.id, s.name)}><span className="min-w-0 flex-1 truncate">{s.name}</span></DropdownMenuItem>
                          )) : <p className="px-2 py-1.5 text-sm text-muted-foreground">No fixed segments yet.</p>}
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => act("emails")}><MailSearch className="mr-2 h-4 w-4" /> Find emails</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => act("verify")}><BadgeCheck className="mr-2 h-4 w-4" /> Verify emails</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => act("research")}><Building className="mr-2 h-4 w-4" /> Research companies</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => act("field")}><Tag className="mr-2 h-4 w-4" /> Set a field</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => act("export")}><Download className="mr-2 h-4 w-4" /> Export</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => act("delete")} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete people</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>

            {/* Filters, pushed down rather than floating, so you see the count change as you pick */}
            {filterOpen && !companiesView && (
              <div className="max-h-[46vh] shrink-0 overflow-y-auto border-b bg-muted/10 px-4 py-3">
                {editingNow && (
                  <div className="mb-2 space-y-0.5">
                    <p className="text-sm font-medium">Who belongs in {segment?.name}</p>
                    {keptRules && <p className="text-xs text-muted-foreground">Also always: {keptRules}. These stay as they are.</p>}
                  </div>
                )}
                <AdvancedFilters bare filters={drawerFilters} onChange={setDrawerFilters} hiddenFields={SMARTLIST_HIDDEN_FIELDS} />
                {editingNow ? (
                  <div className="mt-3 space-y-2">
                    {alwaysOn.length > 0 && (
                      <p className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-sm text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{alwaysOn.map((l) => l.name).join(", ")} {alwaysOn.length === 1 ? "takes" : "take"} everyone who joins. Anyone these changes let in will start it.</span>
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground">
                        {total == null ? "Counting…" : `${nf.format(total)} ${total === 1 ? "person" : "people"} would be in it`}
                        {segment?.lead_count != null && `, ${nf.format(segment.lead_count)} now`}
                      </span>
                      <span className="flex-1" />
                      <Button variant="outline" size="sm" onClick={cancelEdit}>Cancel</Button>
                      <Button variant="cta" size="sm" onClick={saveEdit} disabled={updateSegment.isPending}>
                        {updateSegment.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save changes
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">{countLabel} match</span>
                    <span className="flex-1" />
                    {nFilters > 0 && <Button variant="ghost" size="sm" onClick={() => setFilters({})}>Clear filters</Button>}
                    {canSave && <Button variant="cta" size="sm" onClick={() => setSaveOpen(true)}><Filter className="h-3.5 w-3.5" /> Save as segment</Button>}
                    <Button variant="outline" size="sm" onClick={() => setFilterOpen(false)}>Done</Button>
                  </div>
                )}
              </div>
            )}

            <div className="flex min-h-0 flex-1">
              <DataGrid
                key={`${viewKey}|${version}`}
                columns={companiesView ? COMPANY_COLUMNS : PEOPLE_COLUMNS}
                rows={rows}
                hasMore={companiesView ? companies.hasMore : people.hasMore}
                loadingMore={companiesView ? companies.loadingMore : people.loadingMore}
                onLoadMore={companiesView ? companies.loadMore : people.loadMore}
                selection={companiesView ? EMPTY_SELECTION : selection}
                onSelectionChange={companiesView ? () => {} : setSelection}
                selectedCount={companiesView ? 0 : selectedCount}
                matchingCount={total}
                activeCell={activeCell}
                onActiveCell={setActiveCell}
                onEditCell={editCell}
                canEditColumn={(c) => (companiesView ? COMPANY_EDITABLE : PEOPLE_EDITABLE).has(c.key)}
                onResize={() => {}}
                totalRows={total ?? undefined}
                emptyState={
                  (companiesView ? companies.isLoading : people.isLoading || waitingForSegment)
                    ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    : slow ? (
                      <div className="max-w-sm space-y-1 text-center text-sm">
                        <p className="font-medium">Too many people to filter at once</p>
                        <p className="text-muted-foreground">
                          Filtering all {counts.data?.people ? nf.format(counts.data.people) : ""} people on this takes longer than the database allows.
                          Open a segment and filter inside it, or add a search to narrow it down.
                        </p>
                      </div>
                    )
                    : companiesView && companies.error ? <span className="text-sm text-destructive">Couldn't load companies.</span>
                    : people.error && !companiesView ? <span className="text-sm text-destructive">{people.error.message}</span>
                    : search || nFilters ? (
                      <EmptyState concept="audiences" size="compact"
                        title={companiesView ? "No companies match" : "No people match"}
                        description="Try a different search or clear the current filters."
                        actions={<Button variant="outline" size="sm" onClick={() => { setSearchText(""); setFilters({}); }}>Clear filters</Button>} />
                    )
                    : segment ? (
                      <EmptyState concept="audiences" size="compact"
                        title={live ? "Nobody matches this segment yet" : "Fill this segment"}
                        description={live ? "People join on their own as soon as they fit its filters." : "Import people, or send them here from a table."}
                        actions={live
                          ? <Button variant="outline" size="sm" onClick={() => startEdit(segment)}>Edit segment filters</Button>
                          : <Button asChild variant="outline" size="sm"><Link to={`/leads/import?listId=${encodeURIComponent(segment.id)}`}>Import people</Link></Button>} />
                    )
                    : (
                      <EmptyState concept="audiences"
                        title={companiesView ? "Find companies to follow" : "Build your first audience"}
                        description={companiesView
                          ? "Search by industry, size, or location to build a table of companies."
                          : "Find people or import a list. Save the people you want to reach as a segment."}
                        actions={companiesView
                          ? <Button asChild variant="outline"><Link to="/tables/new/companies">Find companies</Link></Button>
                          : <>
                            <Button asChild variant="outline"><Link to="/tables/new/people">Find people</Link></Button>
                            <Button asChild variant="ghost"><Link to="/leads/import">Import people</Link></Button>
                          </>} />
                    )
                }
              />
              {activePerson && (
                <PersonRecord key={activePerson.id} contactId={activePerson.id} initial={activePerson}
                  position={`${nf.format(activeIndex + 1)} of ${total != null ? nf.format(total) : "…"}${segment ? ` in ${segment.name}` : ""}`}
                  onPrev={activeIndex > 0 ? () => step(-1) : undefined} onNext={activeIndex < rows.length - 1 ? () => step(1) : undefined}
                  onClose={() => setActiveCell(null)} onSaved={savedPerson}
                  onDeleted={() => { setActiveCell(null); setVersion((v) => v + 1); }} />
              )}
              {activeCompany && <CompanyRecord key={activeCompany.id} companyId={activeCompany.id} initial={activeCompany} onClose={() => setActiveCell(null)} onSaved={savedCompany} />}
            </div>
          </main>
        </div>
      </div>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save as segment</DialogTitle>
            <DialogDescription>
              A live segment: anyone who matches these filters later joins it on their own, and anything you run on it picks them up.
            </DialogDescription>
          </DialogHeader>
          <Input autoFocus value={segmentName} onChange={(e) => setSegmentName(e.target.value)} placeholder="e.g. Founders in France, 11 to 50 people"
            onKeyDown={(e) => { if (e.key === "Enter") saveSegment(); }} aria-label="Segment name" />
          <p className="text-sm text-muted-foreground">{countLabel} match right now.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button variant="cta" onClick={saveSegment} disabled={!segmentName.trim() || createSegment.isPending}>
              {createSegment.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save segment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!renameTarget} onOpenChange={(o) => { if (!o) setRenameTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename segment</DialogTitle>
          </DialogHeader>
          <Input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} aria-label="Segment name"
            onKeyDown={(e) => { if (e.key === "Enter") saveRename(); }} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button variant="cta" onClick={saveRename} disabled={!renameValue.trim() || updateSegment.isPending}>
              {updateSegment.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o && !deleteSegment.isPending) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.lead_count ? `The ${nf.format(deleteTarget.lead_count)} people in it stay in your CRM. ` : "The people in it stay in your CRM. "}
              Only the segment goes, and you can't undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteLinks.length > 0 && (
            <div className="space-y-1.5 text-sm">
              <p className="font-medium">What else changes</p>
              <ul className="space-y-1 text-muted-foreground">
                {deleteLinks.map((l) => (
                  <li key={`${l.role}-${l.kind}-${l.id}`}><span className="font-medium text-foreground">{l.name}</span> {deleteEffect(l)}</li>
                ))}
              </ul>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSegment.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); confirmDelete(); }} disabled={deleteSegment.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteSegment.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Delete segment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeOpen} onOpenChange={(o) => { if (!o && !removing) setRemoveOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {nf.format(selectedCount)} {selectedCount === 1 ? "person" : "people"} from {segment?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They stay in your CRM and in any other segment. Anything already running on them keeps going.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void confirmRemove(); }} disabled={removing || resolving}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {(removing || resolving) && <Loader2 className="h-4 w-4 animate-spin" />} Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {picked?.action === "start" && (
        <StartAutomationDialog contactIds={picked.ids} open onOpenChange={(o) => { if (!o) setPicked(null); }}
          onComplete={() => { setPicked(null); setSelection(EMPTY_SELECTION); }} />
      )}
      {segment && (
        <StartAutomationDialog open={startOnSegment} onOpenChange={setStartOnSegment}
          segment={{ id: segment.id, name: segment.name, lead_count: segment.lead_count, is_smart: segment.is_smart }} />
      )}
      {picked?.action === "emails" && (
        <FindEmailsDialog contactIds={picked.ids} open onOpenChange={(o) => { if (!o) setPicked(null); }}
          onComplete={() => { setPicked(null); setSelection(EMPTY_SELECTION); }} />
      )}
      {picked?.action === "verify" && (
        <VerifyEmailsDialog contactIds={picked.ids} open onOpenChange={(o) => { if (!o) setPicked(null); }}
          onConfirm={(provider) => { runVerify(picked.ids, provider); donePicked(); }} />
      )}
      {picked?.action === "research" && (
        <AnalyzeCompaniesDialog contactIds={picked.ids} open onOpenChange={(o) => { if (!o) setPicked(null); }} onComplete={donePicked} />
      )}
      {picked?.action === "field" && (
        <SetCustomFieldDialog open onOpenChange={(o) => { if (!o) setPicked(null); }} selectedCount={picked.ids.length} isLoading={setCustomField.isPending}
          onSubmit={(fieldKey, value) => setCustomField.mutate({ contactIds: picked.ids, fieldKey, value }, { onSuccess: () => { donePicked(); setVersion((v) => v + 1); } })} />
      )}
      {picked?.action === "export" && (
        <ExportContactsDialog open onOpenChange={(o) => { if (!o) setPicked(null); }} mode="selected" selectedCount={picked.ids.length} isLoading={exportContacts.isPending}
          onSubmit={(d) => exportContacts.mutate({ ...d, contactIds: picked.ids }, { onSuccess: donePicked })} />
      )}
      <AlertDialog open={picked?.action === "delete"} onOpenChange={(o) => { if (!o && !bulkDelete.isPending) setPicked(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {nf.format(picked?.ids.length ?? 0)} {picked?.ids.length === 1 ? "person" : "people"}?</AlertDialogTitle>
            <AlertDialogDescription>They leave every segment and automation, with their activity. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDelete.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={bulkDelete.isPending}
              onClick={() => picked && bulkDelete.mutate(picked.ids, { onSettled: () => { donePicked(); setActiveCell(null); setVersion((v) => v + 1); } })}>
              {bulkDelete.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
