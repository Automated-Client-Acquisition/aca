import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * The creative strategist (tasks/creative-strategist-spec.md) through /v1/creative
 * (the api-creative edge function), the same operations the MCP and the CLI use.
 * The app and agents use the same concepts, production briefs and learnings.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- API payloads are typed per view below
type Json = Record<string, any>;

async function call<T = Json>(method: "GET" | "POST" | "PATCH" | "DELETE", params: Record<string, string | undefined>, body?: unknown): Promise<T> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "") as [string, string][]).toString();
  const { data, error } = await supabase.functions.invoke(`api-creative?${qs}`, {
    // No custom headers: the REST CORS list doesn't allow them, and a session caller is labeled "ACA app".
    method,
    ...(body !== undefined ? { body } : {}),
  });
  if (error) {
    let message = error.message;
    try {
      const res = (error as { context?: Response }).context;
      const parsed = res ? await res.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  if (data && data.success === false) throw new Error(data.error ?? "Request failed");
  return (data?.data ?? data) as T;
}

export { call as callCreativeApi };

export interface Angle {
  id: string;
  code: string;
  name: string;
  thesis: string;
  kind: string;
  awareness: string;
  status: string;
  channels: string[];
  evidence_count: number;
  hooks: Array<{ id: string; code: string; text: string; type: string; status: string }>;
  concepts: Concept[];
  live_briefs: string[];
  organic: { posts: number; avg_lift: number | null; best_lift: number | null; confident: boolean } | null;
  paid: PaidRow | null;
}

export interface Concept {
  id: string;
  code: string;
  title: string;
  format: string | null;
  /** The reusable format this concept is an episode of (F-001), if any. */
  creative_format?: string | null;
  channels: string[];
  premise: string;
  visual: string | null;
  why: string | null;
  status: "idea" | "approved" | "launched" | "briefed" | "retired";
}

export type ConceptChange = "new" | "hook" | "angle" | "visual" | "format" | "audience";
export type WinnerType = "post" | "research_content" | "competitor_ad" | "ad" | "concept";

export type ConceptEvidence = { type: string; id: string; title?: string; note?: string; url?: string };

export interface ConceptStrategy {
  audience?: string | null;
  objective?: string | null;
  insight?: string | null;
  hypothesis?: string | null;
  success_metric?: string | null;
  production_notes?: string | null;
  evidence?: ConceptEvidence[];
}

export interface ConceptLearning {
  observation: string;
  next_step: string;
  recorded_at: string;
}

export interface ProductionBrief extends ConceptStrategy {
  title: string;
  premise?: string;
  channel: string;
  platform: string | null;
  format: string | null;
  hook: string | null;
  copy: string | null;
  visual_direction: string | null;
  visual_url: string | null;
  cta: string | null;
}

/** A concept as the Concepts view shows it: one launchable post or ad, with its visual and result. */
export interface ConceptRow extends Concept {
  platform: string | null;
  hook: string | null;
  body: string | null;
  cta: string | null;
  visual_prompt: string | null;
  visual_url: string | null;
  visual_status: "none" | "generating" | "ready" | "failed";
  visual_error: string | null;
  inspired_by: Array<{ type: WinnerType; id: string; title?: string; note?: string }>;
  change: ConceptChange | null;
  content_idea_id: string | null;
  post_group_id: string | null;
  launched_at: string | null;
  created_by_label: string | null;
  created_at: string;
  angle: { code: string; name: string } | null;
  strategy?: ConceptStrategy;
  learning?: ConceptLearning | null;
  measurement_state?: "not_handed_off" | "awaiting_publication" | "unmeasured" | "measured" | "external" | "unavailable";
  /** How its posts did; avg_lift is against the account's usual (1.0). */
  result: { posts: number; published: number; impressions: number; engagements?: number; engagement_rate?: number | null; avg_lift: number | null; best_lift: number | null } | null;
}

export type WinnerSource = "own_post" | "own_ad" | "competitor_ad" | "trending";

export interface Winner {
  type: WinnerType;
  id: string;
  source: WinnerSource;
  platform: string | null;
  title: string;
  text: string | null;
  thumbnail_url: string | null;
  url: string | null;
  metric: string;
  score: number;
  detail: string | null;
  published_at: string | null;
  /** Concepts already made from it. */
  concepts: number;
}

export interface WinnersResponse {
  winners: Winner[];
  counts: Record<WinnerSource, number>;
  notes: string[];
}

export interface LaunchResult {
  concept: ConceptRow;
  already?: boolean;
  note: string;
  post_id?: string;
  scheduled?: boolean;
  idea_id?: string;
  autopilot_pool?: string | null;
  ad_pack?: { ad_name: string; headline: string | null; primary_text: string; cta: string | null; visual_url: string | null; platform: string | null };
}

/** One group of paid (Meta Ads) results; rates are percentages. */
export interface PaidRow {
  group_key?: string;
  label?: string | null;
  ads: number;
  impressions: number;
  spend: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpc?: number | null;
  cpa: number | null;
  roas: number | null;
  conversions: number;
  event: string;
  currency: string | null;
  confident: boolean;
  brief_codes?: string[];
}

export interface AdAccount {
  id: string;
  external_id: string;
  name: string | null;
  currency: string | null;
  account_status: number | null;
  enabled: boolean;
  last_synced_at: string | null;
  sync_error: string | null;
}

export interface AdConnectionStatus {
  connected: boolean;
  connection: {
    auth_method: "token" | "oauth";
    status: "pending" | "active" | "expired" | "error";
    app_id: string | null;
    user: string | null;
    token_expires_at: string | null;
    last_synced_at: string | null;
    last_error: string | null;
  } | null;
  accounts: AdAccount[];
  ads_seen: number;
  managed_oauth_available?: boolean;
  oauth_redirect_uri: string;
  setup: { token: string; oauth: string };
}

export interface AdRow {
  ad_id: string;
  name: string | null;
  status: string | null;
  campaign: string | null;
  ad_set: string | null;
  thumbnail_url: string | null;
  brief: string | null;
  impressions: number;
  spend: number;
  hook_rate: number | null;
  ctr: number | null;
}

export interface StrategyBoard {
  icps: Array<{ id: string; name: string }>;
  products: Array<{ id: string; name: string }>;
  voice_of_customer: { counts: Record<string, number>; top: Record<string, Array<{ id: string; quote: string; source: string }>> };
  angles: Angle[];
  formats?: Array<{ id: string; code: string; name: string; kind: FormatKind; mechanic: string; medium: string | null; status: FormatStatus; concepts: number }>;
  running_tests: Json[];
  recent_learnings: Array<{ id: string; summary: string; tags: string[]; created_at: string }>;
  counts: { voc: number; angles: number; briefs_by_status: Record<string, number>; concepts_by_status?: Record<string, number>; open_tests: number };
  next_steps: string[];
}

export interface Brief {
  id: string;
  code: string;
  channel: "organic" | "paid";
  platform: string;
  format: string;
  objective: string;
  status: string;
  audience_note: string | null;
  beats: Array<{ t?: string; says?: string; shows?: string }>;
  proof: string | null;
  cta: string | null;
  destination_url: string | null;
  notes: string | null;
  content_idea_id: string | null;
  created_by_label: string | null;
  updated_at: string;
  angle: { id: string; code: string; name: string; thesis: string; kind: string; awareness: string } | null;
  hook: { id: string; code: string; text: string; hook_type: string; modality: string } | null;
  assets: Json[];
  ad_name?: string;
}

const useOrgKey = () => useAuth().currentOrganization?.id;

export interface LinkedInScanSettings {
  enabled: boolean;
  urls: string[];
  last_run_at: string | null;
  last_error: string | null;
  next_run_at: string | null;
  queued?: boolean;
  running?: boolean;
}

export interface LinkedInScanFinding {
  id: string;
  kind: "own" | "watchlist";
  title: string;
  url: string | null;
  reason: string;
  action: string;
  detected_at: string;
}

export interface LinkedInFindingThumbnail {
  url: string;
  kind: "image" | "video" | "document";
  alt: string | null;
}

export function useLinkedInFindingThumbnails(findings: LinkedInScanFinding[] = []) {
  const org = useOrgKey();
  const ids = findings.filter((finding) => finding.url).map((finding) => finding.id);
  const batchSize = 10;
  return useQueries({
    queries: Array.from({ length: Math.ceil(ids.length / batchSize) }, (_, index) => {
      const batch = ids.slice(index * batchSize, (index + 1) * batchSize).sort().join(",");
      return {
        queryKey: ["creative-linkedin-thumbnails", org, batch],
        queryFn: () => call<{ thumbnails: Record<string, LinkedInFindingThumbnail | null> }>("GET", { resource: "linkedin-scan-thumbnails", ids: batch }),
        enabled: !!org,
        staleTime: 30 * 60_000,
        retry: false,
      };
    }),
    combine: (results) => Object.assign({}, ...results.map((result) => result.data?.thumbnails)) as Record<string, LinkedInFindingThumbnail | null>,
  });
}

export function useLinkedInScan() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-linkedin-scan", org],
    queryFn: () => call<{ settings: LinkedInScanSettings; findings: LinkedInScanFinding[] }>("GET", { resource: "linkedin-scan" }),
    enabled: !!org,
    refetchInterval: (query) => query.state.data?.settings.queued || query.state.data?.settings.running ? 5_000 : 60_000,
  });
}

export function useUpdateLinkedInScan() {
  const org = useOrgKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { action: "configure"; enabled: boolean; urls: string[] } | { action: "run" }) =>
      call<unknown>("POST", { resource: "linkedin-scan" }, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["creative-linkedin-scan", org] }),
  });
}

export interface SaasDiscoverAd {
  id: string;
  ad_archive_id: string;
  page_id: string;
  page_name: string | null;
  body: string | null;
  title: string | null;
  started_at: string | null;
  ended_at: string | null;
  platforms: string[];
  source_url: string;
}

interface SaasDiscoverResponse {
  configured: boolean;
  ads: SaasDiscoverAd[];
  brands: Array<{ page_id: string; page_name: string | null }>;
  total: number;
  page: number;
  page_size: number;
  last_imported_at: string | null;
}

export function useSaasDiscover({ brand, q, page }: { brand?: string; q?: string; page: number }) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-discover", org, brand, q, page],
    queryFn: () => call<SaasDiscoverResponse>("GET", { resource: "discover", brand, q, page: String(page) }),
    enabled: !!org,
  });
}

export function useImportSaasDiscover() {
  const org = useOrgKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pageIds: string[]) => call<{ imported: number; capped: boolean }>("POST", { resource: "discover" }, { page_ids: pageIds }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["creative-discover", org] }),
  });
}

export function useStrategyBoard() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-board", org],
    queryFn: () => call<StrategyBoard>("GET", { resource: "board" }),
    enabled: !!org,
  });
}

export function useCreativeBriefs(status?: string) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-briefs", org, status ?? "all"],
    queryFn: () => call<{ total: number; briefs: Brief[] }>("GET", { resource: "briefs", status, limit: "200" }),
    enabled: !!org,
  });
}

export function useVoc(kind?: string) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-voc", org, kind ?? "all"],
    queryFn: () => call<{ total: number; snippets: Json[] }>("GET", { resource: "voc", kind, limit: "300" }),
    enabled: !!org,
  });
}

export function useCreativeTests() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-tests", org],
    queryFn: () => call<{ tests: Json[] }>("GET", { resource: "tests" }),
    enabled: !!org,
  });
}

export function useCreativeLearnings() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-learnings", org],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workspace_log" as never)
        .select("id, summary, tags, created_by_label, created_at")
        .eq("organization_id", org!)
        .eq("kind", "learning")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{ id: string; summary: string; tags: string[]; created_by_label: string | null; created_at: string }>;
    },
    enabled: !!org,
  });
}

function useInvalidateCreative() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["creative-board", "creative-briefs", "creative-tests", "creative-voc", "creative-learnings"]) qc.invalidateQueries({ queryKey: [k] });
  };
}

export function useUpdateBriefStatus() {
  const invalidate = useInvalidateCreative();
  return useMutation({
    mutationFn: ({ code, status }: { code: string; status: string }) => call("PATCH", { resource: "briefs", id: code }, { status }),
    onSuccess: invalidate,
  });
}

export function useBriefToIdea() {
  const invalidate = useInvalidateCreative();
  return useMutation({
    mutationFn: ({ code, autopilotId }: { code: string; autopilotId?: string }) =>
      call<{ idea_id: string; next_step?: string }>("POST", { resource: "briefs", id: code, action: "to-idea" }, { autopilot_id: autopilotId }),
    onSuccess: invalidate,
  });
}

export function useSetAngleStatus() {
  const invalidate = useInvalidateCreative();
  return useMutation({
    mutationFn: ({ code, status }: { code: string; status: string }) => call("POST", { resource: "angles" }, { angles: [{ code, status }] }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Paid: Meta Ads (read-only)
// ---------------------------------------------------------------------------

export function useAdConnection() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-ad-connection", org],
    queryFn: () => call<AdConnectionStatus>("GET", { resource: "ad-connection" }),
    enabled: !!org,
  });
}

export function usePaidPerformance(groupBy: string, days = 30) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-paid", org, groupBy, days],
    queryFn: () => call<{ rows: PaidRow[]; note?: string; how_to_read: string }>("GET", { resource: "performance", channel: "paid", group_by: groupBy, days: String(days) }),
    enabled: !!org,
  });
}

export function useAds(unlinked: boolean) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-ads", org, unlinked],
    queryFn: () => call<{ ads: AdRow[]; unlinked: number }>("GET", { resource: "ads", unlinked: unlinked ? "true" : undefined, limit: "200" }),
    enabled: !!org,
  });
}

function useInvalidatePaid() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["creative-ad-connection", "creative-paid", "creative-ads", "creative-board", "creative-briefs", "creative-tests"]) qc.invalidateQueries({ queryKey: [k] });
  };
}

export function useConnectMetaToken() {
  const invalidate = useInvalidatePaid();
  return useMutation({
    mutationFn: (input: { token: string; ad_account_ids?: string[] }) => call<AdConnectionStatus>("POST", { resource: "ad-connection" }, { method: "token", ...input }),
    onSuccess: invalidate,
  });
}

export function useStartMetaOAuth() {
  return useMutation({
    mutationFn: () =>
      call<{ url: string }>("POST", { resource: "ad-connection" }, { method: "managed_oauth" }),
  });
}

export function useSetAdAccounts() {
  const invalidate = useInvalidatePaid();
  return useMutation({
    mutationFn: (input: { enabled?: string[]; disabled?: string[]; refresh?: boolean }) => call<AdConnectionStatus>("POST", { resource: "ad-accounts" }, input),
    onSuccess: invalidate,
  });
}

export function useSyncAds() {
  const invalidate = useInvalidatePaid();
  return useMutation({
    mutationFn: () => call<{ synced: Array<{ account: string; ads?: number; days?: number; newly_linked?: number; error?: string }>; note?: string }>("POST", { resource: "ads-sync" }, {}),
    onSuccess: invalidate,
  });
}

export function useDisconnectAds() {
  const invalidate = useInvalidatePaid();
  return useMutation({
    mutationFn: () => call("DELETE", { resource: "ad-connection" }, {}),
    onSuccess: invalidate,
  });
}

export function useLinkAd() {
  const invalidate = useInvalidatePaid();
  return useMutation({
    mutationFn: ({ adId, brief }: { adId: string; brief: string }) => call("POST", { resource: "ads", id: adId, action: "link" }, { brief }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// Requests: work queued for the org's own agent
// ---------------------------------------------------------------------------

export interface StrategyRequest {
  id: string;
  kind: "strategy_request" | "mine_voc" | "review_performance";
  status: "open" | "claimed" | "done" | "skipped" | "cancelled" | "failed";
  title: string;
  instruction: string | null;
  summary: string | null;
  next: string | null;
  by: string | null;
  created_at: string;
  completed_at: string | null;
}

export function useStrategyRequests() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-requests", org],
    queryFn: () => call<{ requests: StrategyRequest[] }>("GET", { resource: "requests", limit: "8" }),
    enabled: !!org,
    // Pick up the agent's progress while the page is open.
    refetchInterval: (q) => ((q.state.data as { requests: StrategyRequest[] } | undefined)?.requests.some((r) => r.status === "open" || r.status === "claimed") ? 20_000 : false),
  });
}

export function useQueueRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { instruction?: string; kind?: StrategyRequest["kind"] }) =>
      call<{ task_id?: string; queued?: boolean; already_queued?: boolean }>("POST", { resource: "requests" }, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["creative-requests"] }),
  });
}

// ---------------------------------------------------------------------------
// Generation in ACA (the strategist's ideas) and concepts
// ---------------------------------------------------------------------------

export type GenerateInput =
  | { mode: "angles"; count?: number; focus?: string }
  | { mode: "hooks" | "concepts"; angle: string; count?: number; focus?: string }
  /** Standalone concepts: the strategist's own, or built on one winner with one thing changed. */
  | { mode: "concepts"; angle?: undefined; channel?: "organic" | "paid" | "both"; count?: number; focus?: string; audience?: string; objective?: string; hypothesis?: string; success_metric?: string; format?: string; from?: { type: WinnerType; id: string }; change?: ConceptChange }
  | { mode: "brief"; angle: string; concept: string; hook?: string; channel?: string; platform?: string }
  | { mode: "formats"; count?: number; focus?: string }
  | { mode: "apply"; creative_format: string; angles?: string[] };

export interface GenerateResult {
  mode: GenerateInput["mode"];
  summary?: string | null;
  warnings?: string[];
  angles?: Array<{ code: string; name: string; hooks: number; concepts: number }>;
  dropped_without_evidence?: number;
  formats?: Array<{ code: string; name: string; kind: FormatKind; status: FormatStatus }>;
  dropped_without_proof?: number;
  creative_format?: string;
  hooks?: Array<{ code: string }>;
  concepts?: Array<{ code: string }>;
  brief?: Brief;
  next_step?: string;
}

export function useGenerate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: GenerateInput) => call<GenerateResult>("POST", { resource: "generate" }, input),
    onSuccess: () => {
      for (const k of ["creative-board", "creative-briefs", "creative-formats", "creative-concepts", "creative-winners"]) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

// ---------------------------------------------------------------------------
// Concepts: the launchable unit, and the winners they can build on
// ---------------------------------------------------------------------------

const normalizeConcept = (concept: ConceptRow) => ({
  ...concept,
  channels: concept.channels ?? [],
  inspired_by: concept.inspired_by ?? [],
  visual_status: concept.visual_status ?? "none",
});

export function useConcepts() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-concepts", org],
    queryFn: () => call<{ concepts: ConceptRow[] }>("GET", { resource: "concepts", status: "idea,approved,launched,briefed" }),
    select: (d) => ({ concepts: (d.concepts ?? []).map(normalizeConcept) }),
    enabled: !!org,
  });
}

export function useCreativeConcept(code?: string) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-concepts", org, "detail", code],
    queryFn: () => call<{ concepts: ConceptRow[] }>("GET", { resource: "concepts", concept: code, status: "idea,approved,launched,briefed" }),
    select: (data) => {
      const row = data.concepts?.find((concept) => concept.code === code?.toUpperCase() || concept.id === code);
      return row ? normalizeConcept(row) : null;
    },
    enabled: !!org && !!code,
    retry: false,
  });
}

export function useConceptHandoff(code?: string) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-concepts", org, "handoff", code],
    queryFn: () => call<{ brief: ProductionBrief; concept: ConceptRow }>("GET", { resource: "concepts", id: code, action: "handoff" }),
    enabled: !!org && !!code,
  });
}

export function useRecordConceptLearning() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, observation, next_step }: { code: string; observation: string; next_step: string }) =>
      call("POST", { resource: "concepts", id: code, action: "learning" }, { observation, next_step }),
    onSuccess: () => {
      for (const key of ["creative-concepts", "creative-board", "creative-learnings"]) qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export function useWinners(source?: WinnerSource) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-winners", org, source ?? "all"],
    queryFn: () => call<WinnersResponse>("GET", { resource: "winners", source, limit: "45" }),
    enabled: !!org,
    staleTime: 5 * 60_000,
  });
}

const conceptKeys = ["creative-concepts", "creative-board", "creative-winners"];

/** Make (or remake, with a direction) a concept's image. Takes up to a minute. */
export function useConceptVisual() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, direction }: { code: string; direction?: string }) =>
      call<{ concept: ConceptRow }>("POST", { resource: "concepts", id: code, action: "visual" }, { direction }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["creative-concepts"] }),
  });
}

/** Send a concept out: a draft on accounts, an idea in a posting plan, or an ad pack. */
export function useLaunchConcept() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...body }: { code: string; accounts?: string[]; autopilot_id?: string }) =>
      call<LaunchResult>("POST", { resource: "concepts", id: code, action: "launch" }, body),
    onSuccess: () => {
      for (const k of conceptKeys) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

// ---------------------------------------------------------------------------
// Formats: reusable vehicles above concepts (F-001)
// ---------------------------------------------------------------------------

export type FormatKind = "character" | "series" | "template" | "trend";
export type FormatStatus = "spotted" | "trial" | "proven" | "worn_out" | "retired";

export interface FormatScoreboard {
  angles: number;
  concepts: number;
  briefs: number;
  organic: {
    briefs_with_results: number; posts: number; hits: number; hit_rate: number; avg_lift: number;
    episodes: Array<{ brief: string; lift: number }>;
    trend: "rising" | "steady" | "falling" | "worn" | null; recent: number | null; earlier: number | null;
  } | null;
  paid: { ads: number; impressions: number; spend: number; hook_rate: number | null; currency: string | null } | null;
}

export interface CreativeFormat {
  id: string;
  code: string;
  name: string;
  kind: FormatKind;
  mechanic: string;
  rules: string | null;
  example: string | null;
  medium: string | null;
  channels: string[];
  evidence: Array<{ type: string; id?: string; url?: string; note?: string }>;
  status: FormatStatus;
  created_by_label: string | null;
  created_at: string;
  cast: Array<{ id: string; name: string | null }>;
  blueprint: { id: string; name: string | null } | null;
  scoreboard: FormatScoreboard | null;
}

export function useCreativeFormats() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-formats", org],
    queryFn: () => call<{ formats: CreativeFormat[] }>("GET", { resource: "formats" }),
    enabled: !!org,
  });
}

export function useUpdateFormat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...patch }: { code: string; status?: FormatStatus }) => call("POST", { resource: "formats" }, { formats: [{ code, ...patch }] }),
    onSuccess: () => {
      for (const k of ["creative-board", "creative-formats"]) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

/** Promote one of our concepts to a reusable format (it becomes episode 1). */
export function usePromoteConcept() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { concept: string; mechanic: string; kind: FormatKind; name?: string }) =>
      call<{ formats: CreativeFormat[] }>("POST", { resource: "formats" }, { formats: [{ from_concept: input.concept, mechanic: input.mechanic, kind: input.kind, name: input.name }] }),
    onSuccess: () => {
      for (const k of ["creative-board", "creative-formats"]) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

export function useUpdateConcept() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...patch }: { code: string; status?: Concept["status"]; hook?: string; body?: string; cta?: string; visual?: string }) => call("POST", { resource: "concepts" }, { concepts: [{ code, ...patch }] }),
    onSuccess: () => {
      for (const k of conceptKeys) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

// ---------------------------------------------------------------------------
// Research: competitor ads and reviews (Apify, quoted first, capped at the quote)
// ---------------------------------------------------------------------------

export type ScrapeSource = "meta_ad_library" | "trustpilot" | "g2" | "google_maps";

export interface Scrape {
  id: string;
  kind: "competitor_ads" | "reviews";
  source: ScrapeSource;
  target: string;
  target_label: string | null;
  whose: "own" | "competitor";
  max_items: number;
  quote_usd: number;
  status: "quoted" | "running" | "succeeded" | "failed" | "cancelled" | "expired";
  items_ingested: number;
  cost_usd: number | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface ScrapesResponse {
  scrapes: Scrape[];
  spend_usd_shown: number;
  competitors: Array<{ id: string; name: string | null; domain: string }>;
  remembered_targets: { own?: Partial<Record<ScrapeSource, string>>; competitors?: Record<string, Partial<Record<ScrapeSource, string>>> };
  sources: Record<ScrapeSource, { label: string; kind: string; target: string; per_item_usd: number; default_max: number }>;
}

export interface CompetitorAd {
  id: string;
  competitor: string | null;
  page_name: string | null;
  body: string | null;
  title: string | null;
  cta: string | null;
  link_url: string | null;
  display_format: string | null;
  thumbnail_url: string | null;
  platforms: string[];
  variants: number | null;
  started_at: string | null;
  is_active: boolean | null;
  days_running: number | null;
  proven: boolean;
}

export interface Review {
  id: string;
  platform: "trustpilot" | "g2" | "google_maps";
  whose: "own" | "competitor";
  subject: string | null;
  rating: number | null;
  title: string | null;
  body: string;
  switched_from: string | null;
  url: string | null;
  published_at: string | null;
  mined_at: string | null;
}

export function useScrapes() {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-scrapes", org],
    queryFn: () => call<ScrapesResponse>("GET", { resource: "scrapes", limit: "20" }),
    enabled: !!org,
    refetchInterval: (q) => ((q.state.data as ScrapesResponse | undefined)?.scrapes.some((s) => s.status === "running") ? 15_000 : false),
  });
}

export function useCompetitorAds(opts: { proven?: boolean; competitor?: string } = {}) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-competitor-ads", org, opts.proven ?? false, opts.competitor ?? "all"],
    queryFn: () => call<{ ads: CompetitorAd[]; proven: number; total: number }>("GET", { resource: "competitor-ads", proven: opts.proven ? "true" : undefined, competitor: opts.competitor, limit: "120" }),
    enabled: !!org,
  });
}

export function useReviews(opts: { whose?: "own" | "competitor" } = {}) {
  const org = useOrgKey();
  return useQuery({
    queryKey: ["creative-reviews", org, opts.whose ?? "all"],
    queryFn: () => call<{ reviews: Review[]; unmined: number }>("GET", { resource: "reviews", whose: opts.whose, limit: "150" }),
    enabled: !!org,
  });
}

function useInvalidateResearch() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["creative-scrapes", "creative-competitor-ads", "creative-reviews", "creative-voc", "creative-board"]) qc.invalidateQueries({ queryKey: [k] });
  };
}

export function useQuoteScrape() {
  const invalidate = useInvalidateResearch();
  return useMutation({
    mutationFn: (input: { source: ScrapeSource; competitor?: string; target?: string; max_items?: number; focus?: "all" | "complaints" | "praise" }) =>
      call<{ scrape: Scrape; quote_usd: number; what: string; price: string }>("POST", { resource: "scrapes" }, input),
    onSuccess: invalidate,
  });
}

export function useConfirmScrape() {
  const invalidate = useInvalidateResearch();
  return useMutation({
    mutationFn: (id: string) => call<{ scrape: Scrape }>("POST", { resource: "scrapes", id, action: "confirm" }, {}),
    onSuccess: invalidate,
  });
}

export function useCancelScrape() {
  const invalidate = useInvalidateResearch();
  return useMutation({
    mutationFn: (id: string) => call("POST", { resource: "scrapes", id, action: "cancel" }, {}),
    onSuccess: invalidate,
  });
}

export function usePullQuotes() {
  const invalidate = useInvalidateResearch();
  return useMutation({
    mutationFn: () => call<{ added: number; read: { reviews: number; replies: number }; rejected_not_verbatim?: number }>("POST", { resource: "generate" }, { mode: "voc" }),
    onSuccess: invalidate,
  });
}
