import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

/**
 * AI work (agent columns, agent tests, workflow AI steps, "describe it" drafts) runs on the org's own
 * agent: Claude Code, Codex, Grok or Gemini via Antigravity, using its local authentication (tasks/agent-columns-on-your-agent.md).
 * The edge functions queue a task and answer { queued: true, task_id }; the page waits on the task here.
 * Orgs that opted into their OpenRouter key (settings.ai_engine = 'api') get answers straight back.
 */

export type AiEngine = "agent" | "api";
export type AgentKind = "claude" | "codex" | "grok" | "gemini";

export interface AgentRunner {
  label: string;
  agent: AgentKind | null;
  kinds: string[] | null;
  last_seen_at: string;
  last_claim_at: string | null;
}

/** A runner asking for work in the last 2 minutes counts as connected (the CLI polls every 3 to 15 s). */
export const ONLINE_MS = 2 * 60_000;
export const isOnline = (r: Pick<AgentRunner, "last_seen_at">) => Date.now() - new Date(r.last_seen_at).getTime() < ONLINE_MS;

export const AGENT_LABEL: Record<AgentKind, string> = { claude: "Claude Code", codex: "Codex", grok: "Grok", gemini: "Gemini" };
/** For the logo (CompanyLogo by domain). */
export const AGENT_DOMAIN: Record<AgentKind, string> = { claude: "claude.ai", codex: "openai.com", grok: "x.ai", gemini: "gemini.google.com" };
export const watchCommand = (agent: AgentKind = "claude") => `aca work watch --agent ${agent}`;

export function agentOf(label: string | null | undefined): AgentKind | null {
  const l = (label ?? "").toLowerCase();
  return /^gemini(?:\b|[-_])/.test(l) ? "gemini" : /codex/.test(l) ? "codex" : /grok/.test(l) ? "grok" : /claude/.test(l) ? "claude" : null;
}

export function useAgentEngine() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["agent-engine", currentOrganization?.id],
    queryFn: async (): Promise<{ engine: AiEngine; runners: AgentRunner[] }> => {
      const { data, error } = await supabase.functions.invoke("table-column-run", { body: { action: "engine", organization_id: currentOrganization!.id } });
      if (error) throw new Error(error.message);
      if (!data?.success) throw new Error(data?.error || "Could not read the AI engine");
      return { engine: data.engine, runners: (data.runners ?? []).map((r: AgentRunner) => ({ ...r, agent: r.agent ?? agentOf(r.label) })) };
    },
    enabled: !!currentOrganization,
    refetchInterval: 20_000,
  });
}

export function useSetAgentEngine() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (engine: AiEngine) => {
      const { data, error } = await supabase.functions.invoke("table-column-run", { body: { action: "engine", organization_id: currentOrganization!.id, set: engine } });
      if (error || !data?.success) throw new Error(error?.message || data?.error || "Could not change the AI engine");
      return data.engine as AiEngine;
    },
    onSuccess: (engine) => {
      qc.invalidateQueries({ queryKey: ["agent-engine"] });
      toast.success(engine === "agent" ? "AI runs on your own agent" : "AI runs on your OpenRouter key");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export interface TaskStatus {
  phase: "waiting" | "working";
  by: string | null;
  since: number;
}

export class AgentTaskError extends Error {}

/**
 * Wait for a queued task to finish and return its result and who did it. Calls onStatus as it moves from
 * waiting (nobody took it yet) to working (a runner claimed it). Gives up after `timeoutMs`.
 */
export async function awaitAgentTask<T = unknown>(taskId: string, onStatus?: (s: TaskStatus) => void, timeoutMs = 20 * 60_000): Promise<{ result: T; by: string | null }> {
  const since = Date.now();
  let last = "";
  while (Date.now() - since < timeoutMs) {
    const { data, error } = await supabase
      .from("agent_tasks" as never)
      .select("status, claimed_by_label, result")
      .eq("id", taskId)
      .maybeSingle();
    if (error) throw new AgentTaskError(error.message);
    const t = data as { status: string; claimed_by_label: string | null; result: Record<string, unknown> | null } | null;
    if (!t) throw new AgentTaskError("The task is gone.");
    if (t.status === "done") return { result: (t.result ?? {}) as T, by: t.claimed_by_label };
    if (t.status === "skipped" || t.status === "cancelled") {
      throw new AgentTaskError(`Your agent ${t.status === "skipped" ? "skipped it" : "did not do it"}${t.result?.reason ? `: ${t.result.reason}` : "."}`);
    }
    const phase = t.status === "claimed" ? "working" : "waiting";
    const key = `${phase}:${t.claimed_by_label ?? ""}`;
    if (key !== last) { last = key; onStatus?.({ phase, by: t.claimed_by_label, since }); }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new AgentTaskError("Your agent has not answered yet. It will still fill in when it does.");
}

/** One row of a research_rows result, as the test and preview panels show it. */
export interface AgentRowResult {
  row_id: number;
  label: string;
  value: string | null;
  fields: Record<string, unknown> | null;
  status: "found" | "not_found" | "error";
  error: string | null;
  sources: string[];
  notes: string | null;
  by: string | null;
  ms: number | null;
}

export function rowsFromTask(result: unknown, by: string | null, fallback: Array<{ row_id: number; label: string }> = []): AgentRowResult[] {
  const rows = ((result as { rows?: unknown[] } | null)?.rows ?? []) as Array<Record<string, unknown>>;
  const byId = new Map(rows.map((r) => [Number(r.row_id), r]));
  const order = fallback.length ? fallback : rows.map((r) => ({ row_id: Number(r.row_id), label: String(r.label ?? `Row ${r.row_id}`) }));
  return order.map(({ row_id, label }) => {
    const r = byId.get(row_id);
    if (!r) return { row_id, label, value: null, fields: null, status: "error", error: "Your agent did not return this row.", sources: [], notes: null, by, ms: null };
    return {
      row_id, label: String(r.label ?? label),
      value: r.value == null ? null : String(r.value),
      fields: (r.fields as Record<string, unknown> | null) ?? null,
      status: (r.status as AgentRowResult["status"]) ?? "not_found",
      error: (r.error as string | null) ?? null,
      sources: Array.isArray(r.sources) ? (r.sources as string[]) : [],
      notes: (r.notes as string | null) ?? null,
      by, ms: null,
    };
  });
}
