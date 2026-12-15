import { Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Old signal links (/signals/:id, /signals/:id/edit, /discovery/:id) open the table that signal
 * fills. Signals have no page of their own any more.
 */
export default function SignalRedirect() {
  const { subscriptionId } = useParams<{ subscriptionId: string }>();
  const { data: tableId, isLoading } = useQuery({
    queryKey: ["signal-table-for", subscriptionId],
    enabled: !!subscriptionId,
    queryFn: async (): Promise<string | null> => {
      const base = () => supabase.from("lead_lists").select("id").eq("source_type", "table").eq("source_config->>kind", "signal");
      const single = await base().eq("source_config->>signal_subscription_id", subscriptionId!).limit(1);
      if (single.data?.[0]) return single.data[0].id;
      const multi = await base().contains("source_config", { signal_subscription_ids: [subscriptionId] }).limit(1);
      return multi.data?.[0]?.id ?? null;
    },
  });
  if (subscriptionId && isLoading) return <div style={{ minHeight: "100vh" }} />;
  return <Navigate to={tableId ? `/tables/${tableId}` : "/tables"} replace />;
}
