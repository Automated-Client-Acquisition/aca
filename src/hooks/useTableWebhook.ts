import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type WebhookStatus = {
  enabled: boolean;
  last_received_at: string | null;
  url: string;
};
type WebhookAction = "enable" | "rotate" | "disable";

async function manageWebhook(action: "status" | WebhookAction, organizationId: string, listId: string) {
  const { data, error } = await supabase.functions.invoke<WebhookStatus & { secret?: string }>("table-webhook", {
    body: { action, organization_id: organizationId, list_id: listId },
  });
  if (error || !data) {
    const response = error?.context;
    const failure = response instanceof Response ? await response.json().catch(() => null) : null;
    throw new Error(typeof failure?.error === "string" ? failure.error : "Couldn't load the table webhook.");
  }
  return data;
}

export function useTableWebhook(listId: string | undefined) {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["data-table-webhook", organizationId, listId],
    queryFn: () => manageWebhook("status", organizationId!, listId!),
    enabled: !!organizationId && !!listId,
    refetchInterval: (query) => query.state.data?.enabled ? 5000 : false,
    retry: false,
  });
  const receivedAt = status.data?.last_received_at;

  useEffect(() => {
    if (!receivedAt || !listId || !organizationId) return;
    void queryClient.invalidateQueries({ queryKey: ["data-table", organizationId, listId] });
    void queryClient.invalidateQueries({ queryKey: ["data-table-rows", listId] });
    void queryClient.invalidateQueries({ queryKey: ["data-table-count", listId] });
    void queryClient.invalidateQueries({ queryKey: ["data-tables", organizationId] });
  }, [receivedAt, queryClient, listId, organizationId]);

  return status;
}

export function useManageTableWebhook(listId: string) {
  const { currentOrganization } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["data-table-webhook", currentOrganization?.id, listId];
  return useMutation({
    mutationFn: (action: WebhookAction) => manageWebhook(action, currentOrganization!.id, listId),
    gcTime: 0,
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: ({ enabled, last_received_at, url }) => {
      queryClient.setQueryData<WebhookStatus>(queryKey, {
        enabled, last_received_at, url,
      });
    },
  });
}
