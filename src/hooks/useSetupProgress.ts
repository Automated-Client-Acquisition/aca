import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface EmailCapacity {
  /** Inboxes that can send or will once warmed: not paused, burned or disconnected. */
  inboxes: number;
  /** Distinct sending domains among those inboxes. */
  domains: number;
  /** Sum of their daily limits. */
  sendsPerDay: number;
}

/**
 * Email sending capacity for the setup walkthrough. Pages through
 * email_mailboxes because PostgREST stops at 1000 rows and a workspace on
 * the 30-domain floor already has about 1,500 inboxes.
 */
export function useEmailCapacity() {
  const { currentOrganization } = useAuth();

  return useQuery({
    queryKey: ["setup-email-capacity", currentOrganization?.id],
    queryFn: async (): Promise<EmailCapacity> => {
      if (!currentOrganization) return { inboxes: 0, domains: 0, sendsPerDay: 0 };
      const PAGE = 1000;
      const rows: Array<{ email_address: string | null; daily_limit: number | null }> = [];
      for (let page = 0; page < 50; page++) {
        const { data, error } = await supabase
          .from("email_mailboxes")
          .select("email_address, daily_limit")
          .eq("organization_id", currentOrganization.id)
          .in("status", ["warming", "ready"])
          .order("id")
          .range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) throw error;
        rows.push(...((data || []) as typeof rows));
        if (!data || data.length < PAGE) break;
      }
      const domains = new Set(
        rows.map((r) => (r.email_address || "").split("@")[1]?.toLowerCase()).filter(Boolean),
      );
      return {
        inboxes: rows.length,
        domains: domains.size,
        sendsPerDay: rows.reduce((sum, r) => sum + (r.daily_limit || 0), 0),
      };
    },
    enabled: !!currentOrganization,
    refetchOnWindowFocus: true,
  });
}

export interface ClaudeConnection {
  /** The Claude app or Claude Code connected through the MCP connector. */
  mcp: boolean;
  /** Claude Code driving the aca CLI with a token it has used. */
  cli: boolean;
}

/**
 * Whether this workspace runs ACA from Claude, on the customer's own Claude
 * subscription: the MCP connector or the aca CLI. The AI work happens there,
 * so this is what the workspace needs instead of its own AI key.
 */
export function useClaudeConnection() {
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  return useQuery({
    queryKey: ["claude-connection", orgId],
    queryFn: async (): Promise<ClaudeConnection> => {
      const { data, error } = await supabase.rpc("get_claude_connection" as never, { p_organization_id: orgId } as never);
      if (error) throw error;
      const row = data as { mcp_last_used_at: string | null; cli_last_used_at: string | null } | null;
      return { mcp: !!row?.mcp_last_used_at, cli: !!row?.cli_last_used_at };
    },
    enabled: !!orgId,
    // They connect in another window (Claude, a terminal), so check again on return.
    refetchOnWindowFocus: true,
  });
}
