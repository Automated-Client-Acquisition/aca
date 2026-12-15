import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * The agent work queue (agent_tasks): what is waiting for the org's own agent
 * (Claude Code, Codex…), and who last took work. Written by edge functions only;
 * members read it through RLS.
 */
export interface AgentTask {
  id: string;
  kind: string;
  status: "open" | "claimed" | "done" | "skipped" | "cancelled";
  subject_type: string;
  subject_id: string;
  title: string;
  due_at: string | null;
  priority: number;
  attempts: number;
  source: string;
  claimed_by_label: string | null;
  claimed_at: string | null;
  claim_expires_at: string | null;
  created_at: string;
}

export interface AgentWork {
  tasks: AgentTask[];
  lastClaim: { by: string; at: string } | null;
}

export function useAgentTasks() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["agent-tasks", currentOrganization?.id],
    queryFn: async (): Promise<AgentWork> => {
      const orgId = currentOrganization!.id;
      const [open, last] = await Promise.all([
        supabase
          .from("agent_tasks" as never)
          .select("id, kind, status, subject_type, subject_id, title, due_at, priority, attempts, source, claimed_by_label, claimed_at, claim_expires_at, created_at")
          .eq("organization_id", orgId)
          .in("status", ["open", "claimed"])
          .order("due_at", { ascending: true, nullsFirst: false })
          .limit(200),
        supabase
          .from("agent_tasks" as never)
          .select("claimed_by_label, claimed_at")
          .eq("organization_id", orgId)
          .not("claimed_at", "is", null)
          .order("claimed_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (open.error) throw open.error;
      const lastRow = last.data as { claimed_by_label: string | null; claimed_at: string } | null;
      return {
        tasks: (open.data ?? []) as unknown as AgentTask[],
        lastClaim: lastRow ? { by: lastRow.claimed_by_label ?? "Agent", at: lastRow.claimed_at } : null,
      };
    },
    enabled: !!currentOrganization,
    refetchInterval: 60_000,
  });
}
