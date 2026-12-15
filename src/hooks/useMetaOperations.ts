import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { callCreativeApi } from "@/hooks/useCreativeStrategy";

export type MetaOperation = "campaigns" | "leads" | "comments";
type Resource = "meta-operations" | "meta-campaigns" | "meta-leads" | "meta-comments";
export type MetaStatus = Record<MetaOperation, { available: boolean; connected: boolean }>;

export function useMetaQuery<T>(resource: Resource, params: Record<string, string | undefined> = {}, enabled = true) {
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  return useQuery({
    queryKey: ["meta-operations", orgId, resource, params],
    queryFn: () => callCreativeApi<T>("GET", { resource, ...params }),
    enabled: !!orgId && enabled,
    retry: false,
  });
}

export function useMetaOperations(enabled: boolean) {
  return useMetaQuery<MetaStatus>("meta-operations", {}, enabled);
}

export function useMetaAction(resource: Resource) {
  const { currentOrganization } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ action, id, body }: { action: string; id?: string; body: Record<string, unknown> }) =>
      callCreativeApi("POST", { resource, action, id }, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ["meta-operations", currentOrganization?.id] }),
    onError: (error) => toast.error(error.message),
  });
}
