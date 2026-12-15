import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { awaitAgentTask, rowsFromTask, type AgentRowResult, type TaskStatus } from "@/hooks/useAgentEngine";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type AgentUseCase = "web" | "content" | "classify";
export interface AgentInput { name: string; description?: string }
export interface AgentOutput { name: string; type?: "text" | "url" | "number" | "boolean" | "email"; description?: string }

export interface AiAgent {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  use_case: AgentUseCase;
  instructions: string;
  inputs: AgentInput[];
  outputs: AgentOutput[];
  categories: string[];
  model: string;
  max_results: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export type AgentDraft = Pick<AiAgent, "name" | "description" | "use_case" | "instructions" | "inputs" | "outputs" | "categories" | "model" | "max_results">;

export const AGENT_MODELS = [
  { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet", hint: "best for research" },
  { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku", hint: "fast, cheap" },
];

export const EMPTY_AGENT: AgentDraft = {
  name: "New agent", description: "", use_case: "web", instructions: "", inputs: [{ name: "Company domain" }],
  outputs: [{ name: "Answer", type: "text" }], categories: [], model: AGENT_MODELS[0].id, max_results: 5,
};

async function invokeRun(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("table-column-run", { body });
  if (error) throw new Error(error.message || "Request failed");
  if (!data?.success) throw new Error(data?.error || "Request failed");
  return data;
}

export function useAiAgents() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["ai-agents", currentOrganization?.id],
    queryFn: async (): Promise<AiAgent[]> => {
      const { data, error } = await db.from("ai_agents").select("*")
        .eq("organization_id", currentOrganization!.id).is("archived_at", null).order("updated_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!currentOrganization,
  });
}

export function useAiAgent(id: string | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["ai-agent", currentOrganization?.id, id],
    queryFn: async (): Promise<AiAgent | null> => {
      const { data, error } = await db.from("ai_agents").select("*").eq("id", id).eq("organization_id", currentOrganization!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!currentOrganization && !!id && id !== "new",
  });
}

/** Where each agent runs: { agentId: [{ list_id, list_name, column_name }] } */
export function useAgentUsage() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["ai-agent-usage", currentOrganization?.id],
    queryFn: async (): Promise<Record<string, Array<{ list_id: string; list_name: string; column_name: string }>>> => {
      const { data, error } = await db.from("list_columns").select("name, list_id, config, lead_lists(name, status)")
        .eq("organization_id", currentOrganization!.id).eq("type", "ai").not("config->>agent_id", "is", null);
      if (error) throw error;
      const out: Record<string, Array<{ list_id: string; list_name: string; column_name: string }>> = {};
      for (const c of data ?? []) {
        if (c.lead_lists?.status === "archived") continue;
        const id = c.config?.agent_id;
        (out[id] ??= []).push({ list_id: c.list_id, list_name: c.lead_lists?.name ?? "Table", column_name: c.name });
      }
      return out;
    },
    enabled: !!currentOrganization,
  });
}

export function useSaveAgent() {
  const { currentOrganization, user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, draft }: { id?: string; draft: AgentDraft }): Promise<AiAgent> => {
      const row = {
        name: draft.name.trim() || "Untitled agent", description: draft.description || null, use_case: draft.use_case,
        instructions: draft.instructions, inputs: draft.inputs.filter((i) => i.name.trim()), outputs: draft.outputs.filter((o) => o.name.trim()),
        categories: draft.categories, model: draft.model, max_results: draft.max_results,
      };
      const q = id
        ? db.from("ai_agents").update(row).eq("id", id).eq("organization_id", currentOrganization!.id)
        : db.from("ai_agents").insert({ ...row, organization_id: currentOrganization!.id, created_by: user?.id ?? null });
      const { data, error } = await q.select("*").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ["ai-agents"] });
      qc.setQueryData(["ai-agent", currentOrganization?.id, a.id], a);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useArchiveAgent() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("ai_agents").update({ archived_at: new Date().toISOString() }).eq("id", id).eq("organization_id", currentOrganization!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-agents"] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

type DraftOut = Omit<AgentDraft, "model" | "max_results">;

/**
 * Your agent turns "what should this agent find?" (or "change it so…" with `current`) into a full agent draft.
 * On the agent engine it is a draft_agent task; the mutation stays pending until a runner answers.
 */
export function useDraftAgent() {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async ({ request, listId, current, onStatus }: { request: string; listId?: string | null; current?: Partial<AgentDraft> | null; onStatus?: (s: TaskStatus) => void }): Promise<DraftOut> => {
      const data = await invokeRun({ action: "draft_agent", organization_id: currentOrganization!.id, request, list_id: listId ?? null, current: current ?? null });
      if (!data.queued) return data.draft;
      const { result } = await awaitAgentTask<{ draft?: DraftOut }>(data.task_id, onStatus);
      if (!result?.draft) throw new Error("Your agent finished without a draft.");
      return result.draft;
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export type AgentTestResult = AgentRowResult;

/** Run an agent (saved or not) on table rows or typed inputs. Nothing is written. */
export function useTestAgent() {
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async (args: {
      agent: AgentDraft; listId?: string | null; inputMap?: Record<string, string>; rowIds?: number[]; limit?: number;
      inputsList?: Array<Record<string, string>>; onStatus?: (s: TaskStatus) => void;
    }): Promise<AgentTestResult[]> => {
      const data = await invokeRun({
        action: "agent_test", organization_id: currentOrganization!.id, agent: args.agent, list_id: args.listId ?? null,
        input_map: args.inputMap ?? {}, row_ids: args.rowIds, limit: args.limit ?? 3, inputs_list: args.inputsList,
      });
      if (!data.queued) return (data.results ?? []).map((r: AgentTestResult) => ({ notes: null, by: "OpenRouter", ...r }));
      const { result, by } = await awaitAgentTask(data.task_id, args.onStatus);
      return rowsFromTask(result, by, data.rows ?? []);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Guess which table column feeds each agent input, by name. */
export function guessInputMap(inputs: AgentInput[], columns: Array<{ key: string; name: string }>): Record<string, string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const alias: Record<string, string[]> = {
    companydomain: ["domain", "companyurl", "website", "companywebsite"], domain: ["companyurl", "website"],
    company: ["companyname"], companyname: ["company"], person: ["fullname", "name"], fullname: ["name"], name: ["fullname"],
    jobtitle: ["title"], title: ["jobtitle"], linkedinurl: ["employeelinkedin", "linkedin"], linkedin: ["employeelinkedin", "linkedinurl"],
  };
  const out: Record<string, string> = {};
  for (const i of inputs) {
    const n = norm(i.name);
    const hit = columns.find((c) => norm(c.name) === n || norm(c.key) === n)
      ?? columns.find((c) => (alias[n] ?? []).some((a) => norm(c.name) === a || norm(c.key) === a));
    if (hit) out[i.name] = hit.key;
  }
  return out;
}
