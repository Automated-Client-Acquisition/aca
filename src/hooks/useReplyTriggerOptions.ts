import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface ReplyTriggerOption {
  id: string;
  name: string;
  detail?: string;
}

export interface ReplyTriggerOptions {
  sequences: ReplyTriggerOption[];
  mailboxes: ReplyTriggerOption[];
  automations: ReplyTriggerOption[];
}

/**
 * Light pickers for the "Positive reply" automation trigger: email sequences
 * (with their email count), mailboxes and LinkedIn automations. Ids and names
 * only; useEmailSequences / useEmailMailboxes load far more than a picker needs.
 */
export function useReplyTriggerOptions(enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["reply-trigger-options", currentOrganization?.id],
    queryFn: async (): Promise<ReplyTriggerOptions> => {
      if (!currentOrganization) return { sequences: [], mailboxes: [], automations: [] };
      const orgId = currentOrganization.id;

      const [sequences, automations] = await Promise.all([
        supabase
          .from("email_sequences")
          .select("id, name, status, steps")
          .eq("organization_id", orgId)
          .neq("status", "archived")
          .order("name", { ascending: true }),
        supabase
          .from("linkedin_campaigns")
          .select("id, name, status")
          .eq("organization_id", orgId)
          .order("name", { ascending: true }),
      ]);
      if (sequences.error) throw sequences.error;
      if (automations.error) throw automations.error;

      // Orgs run thousands of mailboxes; PostgREST returns at most 1000 rows per page.
      const mailboxes: { id: string; email_address: string }[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data, error } = await supabase
          .from("email_mailboxes")
          .select("id, email_address")
          .eq("organization_id", orgId)
          .order("email_address", { ascending: true })
          .range(from, from + 999);
        if (error) throw error;
        mailboxes.push(...(data || []));
        if (!data || data.length < 1000) break;
      }

      return {
        sequences: (sequences.data || []).map((s) => {
          const steps = Array.isArray(s.steps) ? s.steps : [];
          const emails = steps.filter((step: { type?: string }) => step && typeof step === "object" && step.type === "email").length;
          return { id: s.id, name: s.name, detail: `${emails} email${emails === 1 ? "" : "s"} · ${s.status}` };
        }),
        mailboxes: mailboxes.map((m) => ({ id: m.id, name: m.email_address })),
        automations: (automations.data || []).map((c) => ({ id: c.id, name: c.name, detail: c.status })),
      };
    },
    enabled: enabled && !!currentOrganization,
    staleTime: 60_000,
  });
}
