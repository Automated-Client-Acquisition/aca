import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/** What a data provider says is left on the org's key (see supabase/functions/_shared/data-providers/credits.ts). */
export interface ProviderBalance {
  provider: string;
  supported: boolean;
  remaining: number | null;
  unlimited: boolean;
  unit: "credits" | "records" | "tokens" | "lookups";
  /** Set when remaining counts a rolling window rather than a balance, e.g. "5h". */
  period?: string | null;
  used?: number | null;
  limit?: number | null;
  resets_at?: string | null;
  window?: { label: string; remaining: number | null; limit: number | null; resets_at: string | null } | null;
  plan?: string | null;
  error?: string;
}

/**
 * Live balance of every connected data provider (QuickEnrich, GetLeads, BlitzAPI, Prospeo, MoltSets,
 * Hunter; Apollo reports none). Reads are free on every provider; refreshed every 5 minutes.
 */
export function useDataProviderCredits(enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["data-provider-credits", currentOrganization?.id],
    queryFn: async (): Promise<Record<string, ProviderBalance>> => {
      const { data, error } = await supabase.functions.invoke("data-provider-credits", {
        body: { organization_id: currentOrganization!.id },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error ?? "Could not read provider credits");
      return Object.fromEntries((data.balances as ProviderBalance[]).map((b) => [b.provider, b]));
    },
    enabled: enabled && !!currentOrganization,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}
