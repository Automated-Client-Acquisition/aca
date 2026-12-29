import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { awaitAgentTask, rowsFromTask, type TaskStatus } from "@/hooks/useAgentEngine";

// Tables added in 20261201120000_data_tables.sql are not in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type IncludeExclude = { include: string[]; exclude: string[] };
export type PeopleFilters = Partial<Record<
  "title" | "company_name" | "company_url" | "city" | "locality" | "bio_li" | "services" |
  "industry_linkedin" | "number_of_employees" | "revenue" | "country_code" |
  "region_code" | "technology" | "press" | "hiring_for",
  IncludeExclude
>> & { has_email?: boolean; has_phone?: boolean };

export interface DataTableSummary {
  id: string;
  name: string;
  description: string | null;
  lead_count: number | null;
  created_at: string;
  updated_at: string;
  source_config: {
    kind?: string; provider?: string; filters?: PeopleFilters | CompanyFilters; prompt?: string | null; total_matches?: number; with_email?: number;
    from_table_id?: string; from_table_name?: string; per_company?: number;
    built_by?: string;
  } | null;
}

export type SearchKind = "people" | "companies";
export type CompanyFilters = Partial<Record<
  "industry" | "number_of_employees" | "revenue" | "country_code" | "city" | "company_name" | "services" | "home_page_text" | "bio_li" |
  "region_code" | "technology" | "press" | "hiring_for",
  IncludeExclude
>>;
export type AnyFilters = PeopleFilters | CompanyFilters;
export interface SearchLookups {
  industries: string[]; sizes: string[]; revenues: string[]; countries: string[];
  /** Press/news types, US region codes, and the most common technologies (search the rest with useTechnologySearch). */
  press: string[]; regions: string[]; technologies: string[];
}

export interface ListColumn {
  id: string;
  list_id: string;
  key: string;
  name: string;
  type: "text" | "number" | "url" | "email" | "phone" | "boolean" | "enrichment" | "waterfall" | "ai" | "agent" | "signal" | "formula";
  config: Record<string, unknown>;
  position: number;
  width: number | null;
  hidden: boolean;
}

export interface ListRow {
  id: number;
  data: Record<string, unknown>;
  cell_meta: Record<string, { status?: string; provider?: string; error?: string }>;
  contact_id: string | null;
  created_at: string;
}

export interface ImportJob {
  id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  total_estimate: number | null;
  max_rows: number;
  rows_fetched: number;
  rows_inserted: number;
  rows_updated?: number;
  rows_skipped: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  source?: string; // <provider>_<kind>, e.g. quickenrich_people, getleads_companies
  state?: { companies_done?: number; companies_total?: number; per_company?: number } | null;
}

export interface SearchPreview {
  name?: string;
  summary?: string;
  credits_used?: number;
  next_cursor?: string | null;
  filters: AnyFilters;
  dropped: string[];
  rows: Record<string, unknown>[];
  total: number | null;
  /** Provider the search ran on (Auto picks the first connected). */
  provider?: string;
  provider_label?: string;
  /** Filters this provider can't apply; a build refuses to run while any are set. */
  unsupported?: string[];
  /** Paid providers return a count only; rows come when a sample is asked for. */
  sample_available?: boolean;
  /** Matches exist but the provider reports no count (BlitzAPI hiring search): total is null. */
  has_matches?: boolean;
}

export interface SearchSource { id: string; label: string; domain: string; billing: string; connected: boolean; free_count: boolean }

export const ROW_PAGE_SIZE = 200;

export function useDataTables() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["data-tables", currentOrganization?.id],
    queryFn: async (): Promise<DataTableSummary[]> => {
      const { data, error } = await db
        .from("lead_lists")
        .select("id, name, description, lead_count, created_at, updated_at, source_config")
        .eq("organization_id", currentOrganization!.id)
        .eq("source_type", "table")
        .neq("status", "archived")
        .order("updated_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!currentOrganization,
  });
}

export function useDataTable(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["data-table", currentOrganization?.id, listId],
    queryFn: async () => {
      const [{ data: list, error: e1 }, { data: columns, error: e2 }] = await Promise.all([
        db.from("lead_lists").select("id, name, description, lead_count, created_at, updated_at, source_config")
          .eq("id", listId).eq("organization_id", currentOrganization!.id).maybeSingle(),
        db.from("list_columns").select("*").eq("list_id", listId).order("position"),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      return { list: list as DataTableSummary | null, columns: (columns ?? []) as ListColumn[] };
    },
    enabled: !!currentOrganization && !!listId,
  });
}

/** Latest import job; polls every 2s while it is running. */
export function useTableImportJob(listId: string | undefined) {
  return useQuery({
    queryKey: ["data-table-import", listId],
    queryFn: async (): Promise<ImportJob | null> => {
      const { data, error } = await db.from("table_import_jobs").select("*")
        .eq("list_id", listId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!listId,
    refetchInterval: (q) => {
      const s = (q.state.data as ImportJob | null | undefined)?.status;
      return s === "queued" || s === "running" ? 2000 : false;
    },
  });
}

/** "new": a signal column found a signal on the row that its previous check had not. */
export type RowFilter = {
  key: string;
  op: "contains" | "not_contains" | "equals" | "not_equals" | "lt" | "lte" | "gt" | "gte" | "empty" | "not_empty" | "boolean" | "new";
  value?: string;
};

/** Keyset-paged rows for the unfiltered, unsorted view. */
export function useTableRows(listId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ["data-table-rows", listId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ListRow[]> => {
      const { data, error } = await db.from("list_rows").select("id, data, cell_meta, contact_id, created_at")
        .eq("list_id", listId).gt("id", pageParam).order("id", { ascending: true }).limit(ROW_PAGE_SIZE);
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last) => (last.length < ROW_PAGE_SIZE ? undefined : last[last.length - 1].id),
    enabled: !!listId,
  });
}

/** Rows a signal column flagged as new on its last check. `refreshKey` changes when that column's run finishes. */
export function useNewSignalCount(listId: string | undefined, columnKey: string | undefined, refreshKey?: string) {
  return useQuery({
    queryKey: ["data-table-new-signals", listId, columnKey, refreshKey],
    queryFn: async (): Promise<number> => {
      const { count, error } = await db.from("list_rows").select("id", { count: "exact", head: true })
        .eq("list_id", listId).eq(`cell_meta->${columnKey}->>new`, "true");
      if (error) return 0;
      return count ?? 0;
    },
    enabled: !!listId && !!columnKey,
  });
}

async function invokeSearch(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("ai-table-search", { body });
  if (error) throw new Error(error.message || "Search failed");
  if (!data?.success) throw new Error(data?.error || "Search failed");
  return data;
}

export function useAiPeopleSearch(kind: SearchKind = "people") {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (args: { prompt?: string; filters?: AnyFilters; mode: "parse" | "preview"; cursor?: string | null; provider?: string; sample?: boolean; includeWebsiteMarkdown?: boolean }): Promise<SearchPreview> =>
      invokeSearch({ organization_id: currentOrganization!.id, kind, action: args.mode, prompt: args.prompt, filters: args.filters, cursor: args.cursor ?? undefined, provider: args.provider, sample: args.sample, include_website_markdown: args.includeWebsiteMarkdown }),
  });
}

/** A table from the rows ticked in the search preview. */
export function useBuildFromSelection(kind: SearchKind = "people") {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { rows: Record<string, unknown>[]; name: string; filters?: AnyFilters; prompt?: string; provider?: string; includeWebsiteMarkdown?: boolean }) => {
      if (args.includeWebsiteMarkdown && new TextEncoder().encode(JSON.stringify(args.rows)).byteLength > 4 * 1024 * 1024) {
        throw new Error("This selection contains too much website Markdown for one request. Select fewer rows or import by filters.");
      }
      return invokeSearch({ organization_id: currentOrganization!.id, kind, action: "build_selected", rows: args.rows, name: args.name, filters: args.filters, prompt: args.prompt, provider: args.provider, include_website_markdown: args.includeWebsiteMarkdown }) as Promise<{ list_id: string; rows: number }>;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Which providers can fill a table for this org (QuickEnrich, GetLeads, BlitzAPI) and which is Auto. */
export function useSearchSources() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["table-search-sources", currentOrganization?.id],
    queryFn: async (): Promise<{ sources: SearchSource[]; auto: string | null }> => invokeSearch({ organization_id: currentOrganization!.id, action: "sources" }),
    enabled: !!currentOrganization,
    staleTime: 60_000,
    retry: false,
  });
}

/** Exact values QuickEnrich accepts for industry, size, revenue and country. */
export function useSearchLookups() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["table-search-lookups", currentOrganization?.id],
    queryFn: async (): Promise<SearchLookups> => invokeSearch({ organization_id: currentOrganization!.id, action: "lookups" }),
    enabled: !!currentOrganization,
    staleTime: 6 * 3600_000,
    retry: false,
  });
}

/** Technology names QuickEnrich accepts, matching what the user typed (there are tens of thousands). */
export function useTechnologySearch(q: string) {
  const { currentOrganization } = useAuth();
  const term = q.trim();
  return useQuery({
    queryKey: ["table-search-technologies", term],
    queryFn: async (): Promise<string[]> =>
      (await invokeSearch({ organization_id: currentOrganization!.id, action: "technologies", q: term })).technologies ?? [],
    enabled: !!currentOrganization && term.length >= 2,
    staleTime: 6 * 3600_000,
    retry: false,
  });
}

/** What a Find people column looks for (list_columns.config with kind 'people'). */
export interface PeopleColumnConfig {
  inputs: { domain?: string; company?: string; country?: string };
  titles: string[]; exclude_titles: string[]; countries: string[]; per_company: number; has_email: boolean;
}
export interface PeoplePreview { companies: number; sampled: number; sample_total: number | null; rows: Record<string, unknown>[] }

/** Who matches at the first 50 companies of a table (a free search), before a Find people column is saved. */
export function usePeoplePreview() {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (a: { listId: string; config: PeopleColumnConfig }): Promise<PeoplePreview> =>
      invokeRun({ organization_id: currentOrganization!.id, action: "people_preview", list_id: a.listId, config: a.config }),
  });
}

/** Create (or reuse) the people table a Find people column writes to, with its company columns and waterfalls. */
export function usePreparePeopleTable() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { listId: string; targetListId?: string | null; name?: string; carry: string[]; email: boolean; phone: boolean }) =>
      invokeRun({
        organization_id: currentOrganization!.id, action: "people_table", list_id: a.listId, target_list_id: a.targetListId ?? null,
        name: a.name, carry: a.carry, email: a.email, phone: a.phone,
      }) as Promise<{ list_id: string; carry: Record<string, string> }>,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useBuildTable(kind: SearchKind = "people") {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { filters: AnyFilters; name: string; prompt?: string; maxRows: number; provider?: string; includeWebsiteMarkdown?: boolean }) =>
      invokeSearch({ organization_id: currentOrganization!.id, kind, action: "build", filters: args.filters, name: args.name, prompt: args.prompt, max_rows: args.maxRows, provider: args.provider, include_website_markdown: args.includeWebsiteMarkdown }) as Promise<{ list_id: string; total: number; max_rows: number }>,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useCancelImport(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await db.from("table_import_jobs").update({ status: "cancelled", finished_at: new Date().toISOString() }).eq("id", jobId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table-import", listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

async function saveColumnNameAndSettings(
  listId: string | undefined,
  organizationId: string,
  columnId: string,
  patch: Partial<Pick<ListColumn, "width" | "hidden" | "position" | "config">> & { name: string },
): Promise<ListColumn> {
  const { data: current, error: readError } = await db.from("list_columns").select("name,config,updated_at")
    .eq("list_id", listId).eq("organization_id", organizationId).eq("id", columnId).single();
  if (readError) throw readError;

  // Keep old display names available to saved AI prompts.
  const aliases = Array.isArray(current.config?.name_aliases) ? current.config.name_aliases : [];
  const previous = patch.name === current.name ? aliases : [...new Set([current.name, ...aliases])];
  const priorConfig = { ...current.config };
  if (patch.config) {
    // The editor omits unchecked options and fields that do not apply to the selected AI mode.
    for (const key of ["run_if", "auto_run", "schedule", "categories"]) delete priorConfig[key];
  }
  const config = { ...priorConfig, ...patch.config, ...(previous.length ? { name_aliases: previous } : {}) };
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(current.updated_at) + 1)).toISOString();
  const { data, error } = await db.from("list_columns").update({ ...patch, config, updated_at: updatedAt })
    .eq("list_id", listId).eq("organization_id", organizationId).eq("id", columnId)
    .eq("updated_at", current.updated_at).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("The column changed during this edit. Reload the table and try again.");
  return data;
}

export function useUpdateColumn(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<ListColumn, "width" | "hidden" | "name" | "position" | "config">> }) => {
      if (patch.name !== undefined) {
        await saveColumnNameAndSettings(listId, currentOrganization!.id, id, { ...patch, name: patch.name });
        return;
      }
      const { error } = await db.from("list_columns").update({ ...patch, updated_at: new Date().toISOString() })
        .eq("list_id", listId).eq("organization_id", currentOrganization!.id).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useReorderColumns(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const now = new Date().toISOString();
      await Promise.all(
        orderedIds.map(async (id, position) => {
          const { error } = await db
            .from("list_columns")
            .update({ position, updated_at: now })
            .eq("list_id", listId)
            .eq("organization_id", currentOrganization!.id)
            .eq("id", id);
          if (error) throw error;
        }),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRenameTable(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { error } = await db.from("lead_lists").update({ name }).eq("id", listId).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] });
      qc.invalidateQueries({ queryKey: ["data-tables"] });
    },
  });
}

export function useDeleteTable() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (listId: string) => {
      // Archive rather than delete: a big table's rows cascade-delete slowly.
      const { error } = await db.from("lead_lists").update({ status: "archived" }).eq("id", listId).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

/** One table fed by the signal watchers just created: past results now, new ones as each run finds them. */
export function useCreateSignalTable() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ subscriptionIds, name }: { subscriptionIds: string[]; name?: string }) => {
      const { data, error } = await db.rpc("create_signal_table", { p_subscription_ids: subscriptionIds, p_name: name ?? null });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables", currentOrganization?.id] }),
    onError: (e: Error) => toast.error(`Signal is on, but the table wasn't created: ${e.message}`),
  });
}

/** Filters of a table that fills itself from the public signal library. */
export interface LibrarySignalFilters {
  types: string[];
  countries: string[];
  employee_bands: string[];
  keywords: string;
}

export function useCreateLibrarySignalTable() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: LibrarySignalFilters & { name: string; sinceDays: number }) => {
      const { data, error } = await db.rpc("create_library_signal_table", {
        p_org_id: currentOrganization!.id,
        p_name: input.name,
        p_types: input.types.length ? input.types : null,
        p_countries: input.countries.length ? input.countries : null,
        p_employee_bands: input.employee_bands.length ? input.employee_bands : null,
        p_keywords: input.keywords.trim() || null,
        p_since_days: input.sinceDays,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables", currentOrganization?.id] }),
    onError: (e: Error) => toast.error(`The table wasn't created: ${e.message}`),
  });
}

export function useUpdateLibrarySignalTable(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<LibrarySignalFilters> & { paused?: boolean }) => {
      const { error } = await db.rpc("update_library_signal_table", { p_table: listId, p_patch: patch });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

/** An AI signal agent table: an agent searches for the signal on a schedule and adds rows. */
export interface SignalAgentSettings {
  prompt: string;
  entity: "companies" | "people";
  schedule: "daily" | "weekly" | "biweekly" | "monthly";
  max_rows: number;
}

export function useCreateSignalAgentTable() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SignalAgentSettings & { name: string }) => {
      const { data, error } = await db.rpc("create_signal_agent_table", {
        p_org_id: currentOrganization!.id, p_name: input.name, p_prompt: input.prompt,
        p_entity: input.entity, p_schedule: input.schedule, p_max_rows: input.max_rows,
      });
      if (error) throw error;
      const tableId = data as string;
      // First run now rather than at the next cron tick.
      await supabase.functions.invoke("table-signal-agent", { body: { action: "run_now", organization_id: currentOrganization!.id, list_id: tableId } }).catch(() => undefined);
      return tableId;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables", currentOrganization?.id] }),
    onError: (e: Error) => toast.error(`The table wasn't created: ${e.message}`),
  });
}

export function useUpdateSignalAgentTable(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<SignalAgentSettings> & { paused?: boolean }) => {
      const { error } = await db.rpc("update_signal_agent_table", { p_table: listId, p_patch: patch });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRunSignalAgent(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("table-signal-agent", { body: { action: "run_now", organization_id: currentOrganization?.id, list_id: listId } });
      if (error) throw new Error(error.message);
      if (!data?.success) throw new Error(data?.error || "Could not start the agent");
      return data as { already_running?: boolean };
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ["data-table"] });
      toast.success(d.already_running ? "The agent is already running" : "The agent is searching. New rows appear here as it finds them.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Rows a signal marked "Needs review" (borderline ICP fit). */
export const NEEDS_REVIEW = "Needs review";

export function useNeedsReviewCount(listId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["data-table-needs-review", listId],
    queryFn: async (): Promise<number> => {
      const { count, error } = await db.from("list_rows").select("id", { count: "exact", head: true })
        .eq("list_id", listId).eq("data->>signal_status", NEEDS_REVIEW);
      if (error) return 0;
      return count ?? 0;
    },
    enabled: !!listId && enabled,
  });
}

/** Approve or skip signal rows that need review. rowIds null: every row that needs review, minus except. */
export function useDecideSignalRows(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rowIds, except, decision }: { rowIds: number[] | null; except?: number[]; decision: "approve" | "skip" }) => {
      const { data, error } = await db.rpc("decide_signal_table_rows", {
        p_list_id: listId, p_row_ids: rowIds, p_except: except?.length ? except : null, p_decision: decision,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (n, vars) => {
      qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      qc.invalidateQueries({ queryKey: ["data-table-count", listId] });
      qc.invalidateQueries({ queryKey: ["data-table-needs-review", listId] });
      toast.success(n === 0
        ? "None of those rows needed review"
        : `${vars.decision === "approve" ? "Approved" : "Skipped"} ${n} ${n === 1 ? "row" : "rows"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ─── Column runs (▶) ────────────────────────────────────────────────────────

export interface ColumnRun {
  id: string;
  column_id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  scope: "all" | "empty" | "rows";
  row_ids: number[] | null;
  row_limit: number | null;
  cursor: number;
  max_row_id: number;
  total_estimate: number | null;
  processed: number;
  found: number;
  not_found: number;
  errors: number;
  credits: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  /** 'agent' when the org's own agent answers the rows (they wait in agent_tasks); 'api' otherwise. */
  engine?: "agent" | "api";
  queued?: number;
  queued_all?: boolean;
}

export interface ProviderInfo { id: string; has_key: boolean; types: Array<"email" | "phone"> }

const isActive = (r: { status: string }) => r.status === "queued" || r.status === "running";

/** Latest run per column. Polls every 1.5s while any run is active. */
export function useColumnRuns(listId: string | undefined) {
  return useQuery({
    queryKey: ["data-table-runs", listId],
    queryFn: async (): Promise<Record<string, ColumnRun>> => {
      const { data, error } = await db.from("list_column_runs").select("*")
        .eq("list_id", listId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const latest: Record<string, ColumnRun> = {};
      // Prefer the largest live run per column (a bulk run over a one-cell run), else the latest.
      for (const r of (data ?? []) as ColumnRun[]) {
        const cur = latest[r.column_id];
        if (!cur) { latest[r.column_id] = r; continue; }
        if (isActive(r) && (!isActive(cur) || (r.total_estimate ?? 0) > (cur.total_estimate ?? 0))) latest[r.column_id] = r;
      }
      return latest;
    },
    enabled: !!listId,
    refetchInterval: (q) => (Object.values((q.state.data as Record<string, ColumnRun>) ?? {}).some(isActive) ? 1500 : false),
  });
}

async function invokeRun(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("table-column-run", { body });
  if (error) {
    const response = error.context;
    const failure = response instanceof Response ? await response.json().catch(() => null) : null;
    throw new Error(typeof failure?.error === "string" ? failure.error : error.message || "Run failed");
  }
  if (!data?.success) throw new Error(data?.error || "Run failed");
  return data;
}

export function useEnrichmentProviders() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["data-table-providers", currentOrganization?.id],
    queryFn: async (): Promise<ProviderInfo[]> => (await invokeRun({ action: "providers", organization_id: currentOrganization!.id })).providers,
    enabled: !!currentOrganization,
    staleTime: 60_000,
  });
}

export function useStartColumnRun(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { columnId: string; scope: "all" | "empty" | "rows"; rowIds?: number[]; rowLimit?: number; filter?: RowFilterSpec | null; exceptIds?: number[] }) =>
      invokeRun({
        action: "start", organization_id: currentOrganization!.id, list_id: listId, column_id: args.columnId, scope: args.scope,
        row_ids: args.rowIds, row_limit: args.rowLimit, filter: args.filter ?? null, except_ids: args.exceptIds,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table-runs", listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useCancelColumnRun(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (columnId: string) => invokeRun({
      action: "stop", organization_id: currentOrganization!.id, list_id: listId, column_id: columnId,
    }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table-runs", listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useSaveColumn(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (col: { id?: string; key?: string; name: string; type: ListColumn["type"]; config: Record<string, unknown>; width?: number }): Promise<ListColumn> => {
      if (col.id) return await saveColumnNameAndSettings(listId, currentOrganization!.id, col.id, { name: col.name, config: col.config });
      const { data: last } = await db.from("list_columns").select("position").eq("list_id", listId).order("position", { ascending: false }).limit(1).maybeSingle();
      const key = col.key && /^[a-z0-9_]+$/.test(col.key) ? col.key : `c_${Math.random().toString(36).slice(2, 10)}`;
      const { data, error } = await db.from("list_columns").insert({
        list_id: listId, organization_id: currentOrganization!.id, key, name: col.name, type: col.type,
        config: col.config, width: col.width ?? 230, position: (last?.position ?? 0) + 1,
      }).select("*").single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteColumn(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("list_columns").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Per runnable column: how many rows were run and how many found a value. */
export function useColumnStats(listId: string | undefined, columns: ListColumn[], runsKey: string) {
  const runnable = columns.filter((c) => ["waterfall", "ai", "enrichment", "agent", "signal", "formula"].includes(c.type));
  return useQuery({
    queryKey: ["data-table-col-stats", listId, runnable.map((c) => c.key).join(","), runsKey],
    queryFn: async (): Promise<Record<string, { run: number; found: number }>> => {
      const out: Record<string, { run: number; found: number }> = {};
      await Promise.all(runnable.map(async (c) => {
        const [ran, hit] = await Promise.all([
          db.from("list_rows").select("id", { count: "exact", head: true }).eq("list_id", listId).not(`cell_meta->${c.key}`, "is", null),
          db.from("list_rows").select("id", { count: "exact", head: true }).eq("list_id", listId).eq(`cell_meta->${c.key}->>status`, "found"),
        ]);
        out[c.id] = { run: ran.count ?? 0, found: hit.count ?? 0 };
      }));
      return out;
    },
    enabled: !!listId && runnable.length > 0,
  });
}


// ─── Bulk selection ─────────────────────────────────────────────────────────

/**
 * Either explicit row ids, or every row matching the current search and
 * filters (optionally only the first `limit`), minus rows unticked by hand.
 */
export type Selection =
  | { mode: "ids"; ids: Set<number> }
  | { mode: "all"; limit: number | null; except: Set<number> };

export const EMPTY_SELECTION: Selection = { mode: "ids", ids: new Set() };
export type RowFilterSpec = { search: string; filters: RowFilter[] };

export function cleanSearch(s: string) {
  return s.replace(/[%,()*]/g, " ").trim();
}

export function selectionCount(sel: Selection, matching: number | null | undefined): number {
  if (sel.mode === "ids") return sel.ids.size;
  const pool = sel.limit != null ? Math.min(sel.limit, matching ?? sel.limit) : matching ?? 0;
  return Math.max(0, pool - sel.except.size);
}

export function isRowSelected(sel: Selection, rowId: number, index: number): boolean {
  if (sel.mode === "ids") return sel.ids.has(rowId);
  if (sel.except.has(rowId)) return false;
  return sel.limit == null || index < sel.limit;
}

/** Deletes the selection in batches of up to 5,000 rows. */
export function useDeleteRows(listId: string | undefined) {
  const qc = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async ({ selection, filter, onProgress }: { selection: Selection; filter: RowFilterSpec; onProgress?: (n: number) => void }) => {
      let deleted = 0;
      if (selection.mode === "ids") {
        const ids = [...selection.ids];
        for (let i = 0; i < ids.length; i += 5000) {
          const { data, error } = await db.rpc("delete_list_rows", { p_list_id: listId, p_ids: ids.slice(i, i + 5000) });
          if (error) throw error;
          deleted += data ?? 0;
          onProgress?.(deleted);
        }
        return deleted;
      }
      const except = [...selection.except];
      for (;;) {
        const room = selection.limit != null ? selection.limit - deleted : 5000;
        if (room <= 0) break;
        const { data, error } = await db.rpc("delete_list_rows", {
          p_list_id: listId, p_filter: filter, p_except: except, p_limit: Math.min(5000, room),
        });
        if (error) throw error;
        if (!data) break;
        deleted += data;
        onProgress?.(deleted);
      }
      return deleted;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      qc.invalidateQueries({ queryKey: ["data-table-count", listId] });
      qc.invalidateQueries({ queryKey: ["data-table", currentOrganization?.id, listId] });
      qc.invalidateQueries({ queryKey: ["data-table-col-stats", listId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export interface AiColumnDraft { name: string; use_case: "content" | "classify" | "web"; prompt: string; categories: string[] }

/** Your agent (or the OpenRouter key, when the org opted in) turns "what should this column do?" into a name, use case and prompt. */
export function useDraftAiColumn(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (args: string | { request: string; onStatus?: (s: TaskStatus) => void }): Promise<AiColumnDraft> => {
      const { request, onStatus } = typeof args === "string" ? { request: args, onStatus: undefined } : args;
      const data = await invokeRun({ action: "draft_ai", organization_id: currentOrganization!.id, list_id: listId, request });
      if (!data.queued) return data.draft;
      const { result } = await awaitAgentTask<{ draft?: { name: string; use_case: AiColumnDraft["use_case"]; instructions: string; categories: string[] } }>(data.task_id, onStatus);
      const d = result?.draft;
      if (!d?.instructions) throw new Error("Your agent finished without a draft.");
      return { name: d.name, use_case: d.use_case, prompt: d.instructions, categories: d.categories ?? [] };
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export interface AiPreviewResult {
  row_id: number; label: string; value: string | null; status: "found" | "not_found" | "error"; error: string | null;
  sources?: string[]; fields?: Record<string, unknown> | null; notes?: string | null; by?: string | null;
}

/** Run an unsaved AI column on a few rows. Nothing is written to the table. */
export function usePreviewAiColumn(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (args: { config: Record<string, unknown>; rowIds?: number[]; onStatus?: (s: TaskStatus) => void }): Promise<AiPreviewResult[]> => {
      const data = await invokeRun({ action: "preview", organization_id: currentOrganization!.id, list_id: listId, config: args.config, row_ids: args.rowIds, limit: 3 });
      if (!data.queued) return data.results;
      const { result, by } = await awaitAgentTask(data.task_id, args.onStatus);
      return rowsFromTask(result, by, data.rows ?? []);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Type into one cell of a plain column. */
export function useSetCell(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rowId, key, value }: { rowId: number; key: string; value: string | number | boolean | null }) => {
      const { error } = await db.rpc("set_list_cell", { p_list_id: listId, p_row_id: rowId, p_key: key, p_value: value === "" ? null : value });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      void qc.invalidateQueries({ queryKey: ["data-table-count", listId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useBulkSetCell(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rowIds, key, value }: { rowIds: number[]; key: string; value: string | number | boolean | null }) => {
      const { data, error } = await db.rpc("set_list_cells_bulk", {
        p_list_id: listId,
        p_row_ids: rowIds,
        p_key: key,
        p_value: value === "" ? null : value,
      });
      if (error) throw error;
      return (data as number) ?? rowIds.length;
    },
    onSuccess: (count) => {
      void qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
      void qc.invalidateQueries({ queryKey: ["data-table-count", listId] });
      void qc.invalidateQueries({ queryKey: ["data-table-needs-review", listId] });
      toast.success(`Updated ${count} ${count === 1 ? "row" : "rows"}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ---------------------------------------------------------------------------
// Table → People bridge (edge fn table-promote)
// ---------------------------------------------------------------------------

export const CONTACT_FIELDS = [
  { key: "primary_email", label: "Email" },
  { key: "primary_linkedin_url", label: "LinkedIn URL" },
  { key: "full_name", label: "Full name" },
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "job_title", label: "Job title" },
  { key: "company", label: "Company" },
  { key: "company_website", label: "Company website" },
  { key: "primary_phone", label: "Phone" },
  { key: "instagram_url", label: "Instagram" },
  { key: "city", label: "City" },
  { key: "state", label: "State / region" },
  { key: "country", label: "Country" },
] as const;
export type ContactFieldKey = (typeof CONTACT_FIELDS)[number]["key"];
export type ContactMapping = Partial<Record<ContactFieldKey, string>>;

/** Best guess of which table column feeds each contact field. A found work email beats the company inbox. */
export function guessContactMapping(columns: ListColumn[]): ContactMapping {
  const by = (re: RegExp) => columns.find((c) => re.test(c.key) || re.test(c.name.toLowerCase().replace(/\s+/g, "_")))?.key;
  const workEmail = columns.find((c) => c.type === "waterfall" && (c.config as { kind?: string })?.kind !== "phone")?.key
    ?? by(/^(work_email|email|personal_email|primary_email)$/);
  const phone = columns.find((c) => c.type === "waterfall" && (c.config as { kind?: string })?.kind === "phone")?.key ?? by(/^(mobile|mobile_phone|phone|primary_phone)$/);
  const out: ContactMapping = {
    primary_email: workEmail,
    primary_linkedin_url: by(/^(employee_linkedin|linkedin|linkedin_url|primary_linkedin_url)$/),
    full_name: by(/^(full_name|name)$/),
    first_name: by(/^first_?name$/),
    last_name: by(/^last_?name$/),
    job_title: by(/^(title|job_title)$/),
    company: by(/^(company_name|company)$/),
    company_website: by(/^(company_url|domain|website|company_website)$/),
    primary_phone: phone,
    instagram_url: by(/^(instagram|instagram_url|instagram_handle)$/),
    city: by(/^city$/),
    state: by(/^(region_code|state|region)$/),
    country: by(/^(country_code|country)$/),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v)) as ContactMapping;
}

export type PromoteSelection = { row_ids: number[] } | { filter: RowFilterSpec; except_ids: number[]; row_limit: number | null };
export function promoteSelection(sel: Selection, filter: RowFilterSpec): PromoteSelection {
  return sel.mode === "ids" ? { row_ids: [...sel.ids] } : { filter, except_ids: [...sel.except], row_limit: sel.limit ?? null };
}

async function invokePromote(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("table-promote", { body });
  if (error) throw new Error(error.message || "Request failed");
  if (!data?.success) throw new Error(data?.error || "Request failed");
  return data;
}

export interface PromotePreview { selected: number; with_email: number; with_linkedin: number; already_in_people: number }

export function usePromotePreview(listId: string | undefined, selection: PromoteSelection | null, mapping: ContactMapping, enabled: boolean) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["table-promote-preview", listId, JSON.stringify(selection), mapping.primary_email, mapping.primary_linkedin_url],
    queryFn: async (): Promise<PromotePreview> =>
      invokePromote({ action: "preview", organization_id: currentOrganization!.id, list_id: listId, selection, mapping }),
    enabled: enabled && !!currentOrganization && !!listId && !!selection,
    staleTime: 30_000,
  });
}

export function useStartPromote(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { selection: PromoteSelection; mapping: ContactMapping; targetListId?: string | null; newListName?: string | null; sequenceId?: string | null; campaignId?: string | null; tableSync?: boolean; onlyUnlinked?: boolean; requireEmail?: boolean }) =>
      invokePromote({
        action: "start", organization_id: currentOrganization!.id, list_id: listId, selection: args.selection, mapping: args.mapping,
        target_list_id: args.targetListId ?? null, new_list_name: args.newListName ?? null, sequence_id: args.sequenceId ?? null, campaign_id: args.campaignId ?? null,
        table_sync: !!args.tableSync, only_unlinked: !!args.onlyUnlinked, require_email: !!args.requireEmail,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["table-promote-job", listId] }); qc.invalidateQueries({ queryKey: ["lead-lists"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export interface PromoteJob {
  id: string; status: "queued" | "running" | "enrolling" | "done" | "failed" | "cancelled";
  processed: number; total_estimate: number | null; created_count: number; existing_count: number; skipped_count: number; invalid_count: number;
  target_list_id: string | null; sequence_id: string | null; enrollment_job_id: string | null; error: string | null; finished_at: string | null;
  campaign_id: string | null; enroll_result: { campaign_status?: string; leads_added?: number; leads_excluded?: number } | null;
}

/** The table's latest promote job; polls while it runs. */
export function usePromoteJob(listId: string | undefined) {
  return useQuery({
    queryKey: ["table-promote-job", listId],
    queryFn: async (): Promise<PromoteJob | null> => {
      const { data } = await db.from("table_promote_jobs")
        .select("id, status, processed, total_estimate, created_count, existing_count, skipped_count, invalid_count, target_list_id, sequence_id, enrollment_job_id, error, finished_at, campaign_id, enroll_result")
        .eq("list_id", listId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      return data ?? null;
    },
    enabled: !!listId,
    refetchInterval: (q) => (["queued", "running", "enrolling"].includes((q.state.data as PromoteJob | null)?.status ?? "") ? 2000 : false),
  });
}

export function useCancelPromote(listId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await db.from("table_promote_jobs").update({ status: "cancelled" }).eq("id", jobId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["table-promote-job", listId] }),
  });
}

/** Column key for a CSV header: snake case, unique within the table. */
function columnKey(header: string, used: Set<string>) {
  const base = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "column";
  let k = base, i = 2;
  while (used.has(k)) k = `${base}_${i++}`;
  used.add(k);
  return k;
}
function guessType(header: string): ListColumn["type"] {
  const h = header.toLowerCase();
  if (/e-?mail/.test(h)) return "email";
  if (/phone|mobile|tel/.test(h)) return "phone";
  if (/url|website|domain|linkedin|site/.test(h)) return "url";
  return "text";
}
const CANONICAL: Record<string, string> = {
  name: "full_name", full_name: "full_name", fullname: "full_name", first_name: "first_name", firstname: "first_name", last_name: "last_name", lastname: "last_name",
  title: "title", job_title: "title", position: "title", company: "company_name", company_name: "company_name", organization: "company_name",
  domain: "company_url", website: "company_url", company_domain: "company_url", company_website: "company_url", email: "email", work_email: "email",
  linkedin: "employee_linkedin", linkedin_url: "employee_linkedin", profile_url: "employee_linkedin", city: "city", country: "country_code",
};

/**
 * Create a table from parsed CSV rows (or an empty one). Known headers map to the
 * same keys search tables use (full_name, company_url…), so every column action
 * works the same on imported tables. Rows are written 500 at a time.
 */
export function useCreateTableFromRows() {
  const { currentOrganization, user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { name: string; headers: string[]; rows: Array<Record<string, string>>; source?: "webhook"; onProgress?: (done: number) => void }) => {
      const org = currentOrganization!.id;
      const { data: list, error } = await db.from("lead_lists").insert({
        organization_id: org, name: args.name.slice(0, 120), source_type: "table", lead_count: 0, created_by: user?.id ?? null,
        source_config: { kind: args.source ?? (args.rows.length ? "csv" : "blank") },
      }).select("id").single();
      if (error) throw error;
      if (args.source === "webhook") return { list_id: list.id as string };
      const used = new Set<string>();
      const headers = args.headers.length ? args.headers : ["Name", "Company", "Domain", "Email"];
      const cols = headers.map((h, i) => {
        const norm = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        const canon = CANONICAL[norm];
        const key = canon && !used.has(canon) ? (used.add(canon), canon) : columnKey(h, used);
        return { header: h, key, row: { list_id: list.id, organization_id: org, key, name: h.trim() || key, type: guessType(h), width: 170, hidden: false, position: i, config: {} } };
      });
      const { error: colErr } = await db.from("list_columns").insert(cols.map((c) => c.row));
      if (colErr) throw colErr;
      for (let i = 0; i < args.rows.length; i += 500) {
        const chunk = args.rows.slice(i, i + 500).map((r) => {
          const data: Record<string, string | null> = {};
          for (const c of cols) { const v = (r[c.header] ?? "").trim(); data[c.key] = v || null; }
          if (!data.full_name && (data.first_name || data.last_name)) data.full_name = [data.first_name, data.last_name].filter(Boolean).join(" ");
          if (data.company_url) data.company_url = data.company_url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
          return { list_id: list.id, organization_id: org, data };
        });
        const { error: rowErr } = await db.from("list_rows").insert(chunk);
        if (rowErr) throw rowErr;
        args.onProgress?.(Math.min(args.rows.length, i + 500));
      }
      return { list_id: list.id as string };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["data-tables"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}
