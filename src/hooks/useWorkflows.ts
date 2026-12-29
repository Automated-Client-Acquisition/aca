/* eslint-disable @typescript-eslint/no-explicit-any -- step configs are free-form JSON validated by the workflow engine */
import { providersWith } from "@/lib/data-providers";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { awaitAgentTask, rowsFromTask, type TaskStatus } from "@/hooks/useAgentEngine";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type StepType =
  | "trigger" | "agent" | "ai" | "waterfall" | "condition" | "find_or_create_contact"
  | "update_contact" | "add_to_list" | "add_to_table" | "enroll_sequence" | "enroll_campaign" | "company_signals" | "company_investors" | "vc_portfolio" | "slack" | "http" | "delay"
  | "reply_to_comment" | "send_dm"
  | "linkedin_visit" | "linkedin_like_post" | "linkedin_comment_post" | "linkedin_if_open_profile" | "linkedin_if_connected" | "linkedin_connect" | "linkedin_message" | "linkedin_accept_request" | "linkedin_decline_request"
  | "send_email" | "instagram_dm" | "whatsapp_message";

export interface WfNode { id: string; type: StepType; label: string; config: Record<string, any>; position: { x: number; y: number } }
export interface WfEdge { id: string; source: string; target: string; sourceHandle?: "yes" | "no" | null }
export interface WfGraph { nodes: WfNode[]; edges: WfEdge[] }

export interface Workflow {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  graph: WfGraph;
  status: "draft" | "live" | "paused";
  live_version: number | null;
  trigger_type: "manual" | "list_member_added" | "webhook" | "signal" | "comment_keyword" | "linkedin_connection_request";
  trigger_list_id: string | null;
  webhook_token: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  version: number | null;
  is_test: boolean;
  trigger_type: string;
  input: Record<string, unknown>;
  status: "queued" | "running" | "waiting" | "done" | "failed" | "cancelled";
  error: string | null;
  steps_done: number;
  resume_at: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface WorkflowRunStep {
  id: number;
  node_id: string;
  node_type: string;
  label: string | null;
  status: "done" | "failed" | "skipped" | "waiting";
  input: unknown;
  output: unknown;
  error: string | null;
  ms: number | null;
  created_at: string;
}

export const newNodeId = () => `n_${Math.random().toString(36).slice(2, 8)}`;

export function starterGraph(kind: "blank" | "inbound" | "list_research" | "signal" = "blank"): WfGraph {
  const t: WfNode = { id: "trigger", type: "trigger", label: "Trigger", config: { trigger_type: kind === "inbound" ? "webhook" : kind === "list_research" ? "list_member_added" : kind === "signal" ? "signal" : "manual" }, position: { x: 0, y: 0 } };
  if (kind === "blank") return { nodes: [t], edges: [] };
  if (kind === "signal") {
    t.config.signal_types = ["funding", "hiring", "executive_hire"];
    const a: WfNode = { id: "opener", type: "ai", label: "Signal opener", config: { use_case: "content", model: "anthropic/claude-sonnet-4.5", prompt: "Write one short, specific first line for a cold email to {{contact.first_name}}, {{contact.job_title}} at {{signal.company}}. Reference this news naturally, without congratulating: {{signal.title}}. {{signal.detail}}. Why it matters: {{signal.why_it_matters}}. Max 25 words, no greeting." }, position: { x: 0, y: 150 } };
    const b: WfNode = { id: "save", type: "update_contact", label: "Save the opener", config: { fields: {}, custom_fields: [{ key: "icebreaker", value: "{{opener.value}}" }] }, position: { x: 0, y: 300 } };
    const c: WfNode = { id: "seq", type: "enroll_sequence", label: "Enroll in sequence", config: {}, position: { x: 0, y: 450 } };
    return { nodes: [t, a, b, c], edges: [{ id: "e1", source: "trigger", target: "opener" }, { id: "e2", source: "opener", target: "save" }, { id: "e3", source: "save", target: "seq" }] };
  }
  if (kind === "inbound") {
    const a: WfNode = { id: "find", type: "find_or_create_contact", label: "Find or create contact", config: { fields: { primary_email: "{{trigger.email}}", first_name: "{{trigger.first_name}}", last_name: "{{trigger.last_name}}", company: "{{trigger.company}}" } }, position: { x: 0, y: 150 } };
    const b: WfNode = { id: "email", type: "waterfall", label: "Work email", config: { kind: "email", providers: providersWith("email"), inputs: { full_name: "{{contact.display_name}}", company_name: "{{contact.company}}", company_domain: "{{contact.company_website}}" } }, position: { x: 0, y: 300 } };
    const c: WfNode = { id: "fit", type: "ai", label: "Qualify", config: { use_case: "classify", prompt: "Is {{contact.company}} ({{contact.company_website}}) a fit for us? Job title: {{contact.job_title}}", categories: ["Fit", "Not a fit"] }, position: { x: 0, y: 450 } };
    const d: WfNode = { id: "check", type: "condition", label: "Is a fit?", config: { match: "all", rules: [{ left: "fit.value", op: "equals", value: "Fit" }] }, position: { x: 0, y: 600 } };
    return { nodes: [t, a, b, c, d], edges: [
      { id: "e1", source: "trigger", target: "find" }, { id: "e2", source: "find", target: "email" },
      { id: "e3", source: "email", target: "fit" }, { id: "e4", source: "fit", target: "check" },
    ] };
  }
  const a: WfNode = { id: "research", type: "ai", label: "What they sell", config: { use_case: "web", prompt: "Find what {{contact.company}} ({{contact.company_website}}) sells, in one sentence.", model: "anthropic/claude-sonnet-4.5" }, position: { x: 0, y: 150 } };
  const b: WfNode = { id: "save", type: "update_contact", label: "Save on the contact", config: { custom_fields: [{ key: "what_they_sell", value: "{{research.value}}" }] }, position: { x: 0, y: 300 } };
  return { nodes: [t, a, b], edges: [{ id: "e1", source: "trigger", target: "research" }, { id: "e2", source: "research", target: "save" }] };
}

async function invoke(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("workflow-runner", { body });
  if (error) throw new Error(error.message || "Request failed");
  if (!data?.success) throw new Error(data?.error || "Request failed");
  return data;
}

export function useWorkflows() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["workflows", currentOrganization?.id],
    queryFn: async (): Promise<Workflow[]> => {
      const { data, error } = await db.from("workflows").select("*").eq("organization_id", currentOrganization!.id).is("archived_at", null).order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!currentOrganization,
  });
}

export function useWorkflow(id: string | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["workflow", currentOrganization?.id, id],
    queryFn: async (): Promise<Workflow | null> => {
      const { data, error } = await db.from("workflows").select("*").eq("id", id).eq("organization_id", currentOrganization!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!currentOrganization && !!id,
  });
}

/** The graph of the live version, to tell whether the draft has unpublished changes. */
export function useLiveGraph(id: string | undefined, version: number | null | undefined) {
  return useQuery({
    queryKey: ["workflow-version", id, version],
    queryFn: async (): Promise<WfGraph | null> => {
      const { data } = await db.from("workflow_versions").select("graph").eq("workflow_id", id).eq("version", version).maybeSingle();
      return data?.graph ?? null;
    },
    enabled: !!id && !!version,
  });
}

export function useCreateWorkflow() {
  const { currentOrganization, user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, graph }: { name: string; graph: WfGraph }): Promise<Workflow> => {
      const { data, error } = await db.from("workflows").insert({ organization_id: currentOrganization!.id, name, graph, created_by: user?.id ?? null }).select("*").single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateWorkflow(id: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Pick<Workflow, "name" | "description" | "graph" | "status">> & { archived_at?: string }) => {
      const { error } = await db.from("workflows").update(patch).eq("id", id).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: (_d, patch) => {
      if (!("graph" in patch) || Object.keys(patch).length > 1) qc.invalidateQueries({ queryKey: ["workflow", currentOrganization?.id, id] });
      qc.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function usePublishWorkflow(id: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (note?: string): Promise<{ version: number }> => invoke({ action: "publish", organization_id: currentOrganization!.id, workflow_id: id, note }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["workflow", currentOrganization?.id, id] }); qc.invalidateQueries({ queryKey: ["workflows"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useStartWorkflowRun(id: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ mode, input }: { mode: "test" | "run"; input: Record<string, unknown> }): Promise<string> =>
      (await invoke({ action: mode, organization_id: currentOrganization!.id, workflow_id: id, input })).run_id,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflow-runs", id] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useWorkflowRuns(id: string | undefined) {
  return useQuery({
    queryKey: ["workflow-runs", id],
    queryFn: async (): Promise<WorkflowRun[]> => {
      const { data, error } = await db.from("workflow_runs")
        .select("id, workflow_id, version, is_test, trigger_type, input, status, error, steps_done, resume_at, created_at, started_at, finished_at")
        .eq("workflow_id", id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!id,
    refetchInterval: (q) => ((q.state.data as WorkflowRun[] | undefined)?.some((r) => ["queued", "running"].includes(r.status)) ? 2000 : 15000),
  });
}

export function useWorkflowRunSteps(runId: string | null, live: boolean) {
  return useQuery({
    queryKey: ["workflow-run-steps", runId],
    queryFn: async (): Promise<WorkflowRunStep[]> => {
      const { data, error } = await db.from("workflow_run_steps").select("id, node_id, node_type, label, status, input, output, error, ms, created_at").eq("run_id", runId).order("id");
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!runId,
    refetchInterval: live ? 1500 : false,
  });
}

export function useCancelWorkflowRun(workflowId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (runId: string) => {
      const { error } = await db.from("workflow_runs").update({ status: "cancelled" }).eq("id", runId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflow-runs", workflowId] }),
  });
}

export interface StepTestResult {
  status: "done" | "skipped" | "failed";
  output?: unknown;
  error?: string;
  next?: "yes" | "no" | null;
  preview?: boolean;
  ms: number;
  used_run: string | null;
}

/** ▶ Test on one step: runs that step of the draft on a sample record (write steps preview only). */
export function useTestWorkflowStep(id: string | undefined) {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (args: { nodeId: string; input: Record<string, unknown>; context: Record<string, unknown>; onStatus?: (s: TaskStatus) => void }): Promise<StepTestResult> => {
      const t0 = Date.now();
      const r = await invoke({ action: "test_step", organization_id: currentOrganization!.id, workflow_id: id, node_id: args.nodeId, input: args.input, context: args.context });
      if (r.status !== "queued") return r as StepTestResult;
      // AI and agent steps run on your agent: wait for it, then show its answer like any step output.
      try {
        const { result, by } = await awaitAgentTask(r.task_id, args.onStatus);
        const row = rowsFromTask(result, by)[0];
        if (!row || row.status === "error") return { status: "failed", error: row?.error ?? "Your agent did not answer.", ms: Date.now() - t0, used_run: r.used_run };
        return {
          status: "done", ms: Date.now() - t0, used_run: r.used_run,
          output: { value: row.value, ...(row.fields ?? {}), found: row.status === "found", sources: row.sources, notes: row.notes, by: row.by },
        };
      } catch (e) {
        return { status: "failed", error: (e as Error).message, ms: Date.now() - t0, used_run: r.used_run };
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** A campaign or sequence a workflow step enrolls into, with who answers its replies. */
export interface OutreachTarget {
  id: string;
  name: string;
  status: string;
  /** The conversation agent (ai_agent_profiles) answering replies; wins over autopilot_config. */
  agent_profile_id?: string | null;
  /** An agent configured inline on the campaign/sequence, used when there is no profile. */
  autopilot_config?: { enabled?: boolean } | null;
}

/** Who answers replies for a campaign or sequence: a saved agent, a custom one set on it, or nobody. */
export function replyAgentOf(t: OutreachTarget | undefined): { kind: "profile"; id: string } | { kind: "custom" } | null {
  if (!t) return null;
  if (t.agent_profile_id) return { kind: "profile", id: t.agent_profile_id };
  if (t.autopilot_config && t.autopilot_config.enabled !== false) return { kind: "custom" };
  return null;
}

/**
 * Set the conversation agent of a campaign (linkedin_campaigns) or sequence (email_sequences), the
 * same columns their own settings write: agent_profile_id, and on "nobody" an inline config turned off.
 */
export function useSetReplyAgent() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, target, profileId }: { kind: "campaign" | "sequence"; target: OutreachTarget; profileId: string | null }) => {
      const patch: Record<string, unknown> = { agent_profile_id: profileId };
      if (!profileId && target.autopilot_config) patch.autopilot_config = { ...target.autopilot_config, enabled: false };
      const { error } = await db.from(kind === "campaign" ? "linkedin_campaigns" : "email_sequences").update(patch)
        .eq("id", target.id).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: [v.kind === "campaign" ? "automation-options" : "workflow-sequence-options"] });
      qc.invalidateQueries({ queryKey: [v.kind === "campaign" ? "linkedin-campaigns" : "email-sequences"] });
      if (v.kind === "campaign") qc.invalidateQueries({ queryKey: ["campaigns"] });
      toast.success(v.profileId ? "Replies will be answered by that agent" : "Replies come to you in the Inbox");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Email sequences a workflow can enroll into: active ones, plus drafts and paused ones (they enroll once launched). */
export function useWorkflowSequenceOptions(enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["workflow-sequence-options", currentOrganization?.id],
    queryFn: async (): Promise<OutreachTarget[]> => {
      const { data, error } = await db.from("email_sequences").select("id, name, status, steps, agent_profile_id, autopilot_config")
        .eq("organization_id", currentOrganization!.id).in("status", ["active", "draft", "paused"]).order("name").limit(500);
      if (error) throw error;
      // Sequences that open with a LinkedIn step can't be enrolled by email; empty drafts can (they get emails before launch).
      return ((data ?? []) as Array<OutreachTarget & { steps: unknown }>)
        .filter((s) => {
          const steps = (Array.isArray(s.steps) ? s.steps : []) as Array<{ type?: string; order?: number }>;
          const first = [...steps].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0];
          return !first || first.type === "email";
        })
        .map(({ id, name, status, agent_profile_id, autopilot_config }) => ({ id, name, status, agent_profile_id, autopilot_config }))
        .sort((a, b) => Number(b.status === "active") - Number(a.status === "active"));
    },
    enabled: enabled && !!currentOrganization,
    staleTime: 30_000,
  });
}

/** LinkedIn automations (linkedin_campaigns) for pickers. */
export function useAutomationOptions(enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["automation-options", currentOrganization?.id],
    queryFn: async (): Promise<OutreachTarget[]> => {
      const { data, error } = await db.from("linkedin_campaigns").select("id, name, status, agent_profile_id, autopilot_config")
        .eq("organization_id", currentOrganization!.id).in("status", ["active", "paused", "draft"]).order("updated_at", { ascending: false }).limit(300);
      if (error) throw error;
      return data ?? [];
    },
    enabled: enabled && !!currentOrganization,
    staleTime: 60_000,
  });
}

/** Small contact search for picking a test record. */
export function useContactSearch(q: string) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["wf-contact-search", currentOrganization?.id, q],
    queryFn: async () => {
      // search_crm_contacts uses the trigram index; a raw .ilike on crm_contacts times out on big orgs.
      const { data: ids } = await db.rpc("search_crm_contacts", { p_org_id: currentOrganization!.id, p_query: q.trim(), p_limit: 8 });
      const list = (ids ?? []).map((r: { contact_id: string }) => r.contact_id);
      if (!list.length) return [];
      const { data } = await db.from("crm_contacts").select("id, display_name, primary_email, company").in("id", list);
      return (data ?? []) as Array<{ id: string; display_name: string | null; primary_email: string | null; company: string | null }>;
    },
    enabled: !!currentOrganization && q.trim().length >= 2,
    staleTime: 30_000,
  });
}

export interface WorkflowRunStats { runs: number; failed: number; lastRunAt: string | null; lastStatus: WorkflowRun["status"] | null }

/** Real (non-test) runs per workflow over the last 7 days, for the list page. */
export function useWorkflowRunStats() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["workflow-run-stats", currentOrganization?.id],
    queryFn: async (): Promise<Record<string, WorkflowRunStats>> => {
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const { data, error } = await db.from("workflow_runs").select("workflow_id, status, created_at")
        .eq("organization_id", currentOrganization!.id).eq("is_test", false).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(5000);
      if (error) throw error;
      const out: Record<string, WorkflowRunStats> = {};
      for (const r of (data ?? []) as Array<{ workflow_id: string; status: WorkflowRun["status"]; created_at: string }>) {
        const s = (out[r.workflow_id] ??= { runs: 0, failed: 0, lastRunAt: r.created_at, lastStatus: r.status });
        s.runs += 1;
        if (r.status === "failed") s.failed += 1;
      }
      return out;
    },
    enabled: !!currentOrganization,
    refetchInterval: 60_000,
  });
}

export function useArchiveWorkflow() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("workflows").update({ archived_at: new Date().toISOString(), status: "paused" })
        .eq("id", id).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["workflows"] }); toast.success("Workflow archived"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export type ResultsRunStep = Pick<WorkflowRunStep, "id" | "node_id" | "node_type" | "status" | "output" | "error"> & { run_id: string };

/**
 * The Results grid: one page of runs (newest first, optionally one status) and every step record of
 * those runs, fetched in one batched query. Refreshes while any visible run is still going.
 */
export function useWorkflowResults(workflowId: string | undefined, { page, pageSize = 50, status }: { page: number; pageSize?: number; status: WorkflowRun["status"] | "all" }) {
  return useQuery({
    queryKey: ["workflow-results", workflowId, page, pageSize, status],
    queryFn: async (): Promise<{ runs: WorkflowRun[]; steps: ResultsRunStep[]; hasMore: boolean }> => {
      let q = db.from("workflow_runs")
        .select("id, workflow_id, version, is_test, trigger_type, input, status, error, steps_done, resume_at, created_at, started_at, finished_at")
        .eq("workflow_id", workflowId).order("created_at", { ascending: false }).range(page * pageSize, page * pageSize + pageSize);
      if (status !== "all") q = q.eq("status", status);
      const { data, error } = await q;
      // PostgREST answers 416 (PGRST103) for a range past the last row: that's an empty page.
      if (error && error.code !== "PGRST103") throw error;
      const all = (error ? [] : data ?? []) as WorkflowRun[];
      const runs = all.slice(0, pageSize);
      if (!runs.length) return { runs, steps: [], hasMore: false };
      const { data: steps, error: e2 } = await db.from("workflow_run_steps")
        .select("id, run_id, node_id, node_type, status, output, error").in("run_id", runs.map((r) => r.id)).order("id");
      if (e2) throw e2;
      return { runs, steps: steps ?? [], hasMore: all.length > pageSize };
    },
    enabled: !!workflowId,
    refetchInterval: (q) => ((q.state.data as { runs: WorkflowRun[] } | undefined)?.runs.some((r) => ["queued", "running", "waiting"].includes(r.status)) ? 4000 : 30000),
  });
}
