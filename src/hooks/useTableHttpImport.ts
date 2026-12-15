import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { invokeHttpAction, type HttpHeader } from "@/hooks/useTableHttpRequests";

export type HttpImportMethod = "GET" | "POST" | "PUT" | "PATCH";
export type HttpPaginationMode = "off" | "query" | "body" | "next_url";

export type HttpImportConfig = {
  method: HttpImportMethod;
  url: string;
  body: string;
  headers: HttpHeader[];
  credential_id: string | null;
  records_path: string;
  record_layout?: "header_row" | "snowflake";
  pagination: {
    mode: HttpPaginationMode;
    parameters?: { key: string; value: string }[];
    next_path?: string;
    continue_path?: string;
    total_pages_path?: string;
  };
};

type Preview = { rows: Record<string, unknown>[]; fields: string[] };
type ImportOptions = { name: string; config: HttpImportConfig; max_rows: number; fields?: string[] };

export function useTableHttpImport() {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const queryClient = useQueryClient();
  const preview = useMutation({
    mutationFn: (config: HttpImportConfig) =>
      invokeHttpAction<Preview>(organizationId, { action: "http_import_preview", config }),
  });
  const start = useMutation({
    mutationFn: (options: ImportOptions) =>
      invokeHttpAction<{ list_id: string; job_id: string }>(organizationId, {
        action: "http_import_start", ...options,
      }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["data-tables", organizationId] }); },
  });
  return { preview, start };
}
