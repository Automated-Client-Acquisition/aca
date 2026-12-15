import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { InventoryMailbox } from "@/lib/domain-sending-inventory";

export function useDomainInventoryMailboxes() {
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  return useQuery({
    queryKey: ["email-mailboxes", orgId, "domain-inventory"],
    enabled: !!orgId,
    staleTime: 15_000,
    queryFn: async (): Promise<InventoryMailbox[]> => {
      if (!orgId) return [];
      const pageSize = 1000;
      const fields = "id,email_address,connection_type,status,sending_domain_id,imap_connected,daily_limit,daily_sent,warmup_enabled,warmup_day,health_score";
      const all: InventoryMailbox[] = [];
      let after: string | null = null;
      // Keyset paging stays deterministic even while other mailboxes are imported.
      for (let page = 0; page < 50; page++) {
        let q = supabase.from("email_mailboxes").select(fields).eq("organization_id", orgId).order("id").limit(pageSize);
        if (after) q = q.gt("id", after);
        const { data, error } = await q;
        if (error) throw error;
        all.push(...data as unknown as InventoryMailbox[]);
        if (data.length < pageSize) return all;
        after = data[data.length - 1].id;
      }
      throw new Error("Too many mailbox records to load the complete inventory");
    },
  });
}
