import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { ListColumn } from "@/hooks/useDataTables";

export const HTTP_REQUEST_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export const HTTP_HEADER_LIMIT = 8;
const RESERVED_HEADER = /^(?:host|content-(?:length|type)|accept-encoding|connection|transfer-encoding|trailer|upgrade|expect|idempotency-key|forwarded|x-forwarded-.*|proxy-.*)$/i;
const SECRET_HEADER = /^(?:authorization|cookie)$|(?:api[-_]?key|token|secret|password)/i;
export type HttpHeader = { name: string; value: string };
export type HttpResponseOutput = { key: string; name: string; path: string };
export type HttpMethod = typeof HTTP_REQUEST_METHODS[number];
export const isHttpRequestColumn = (col: ListColumn) => col.type === "enrichment" && col.config?.kind === "http_request";
export const isHttpWriteColumn = (col: ListColumn) => isHttpRequestColumn(col) && col.config?.method !== "GET";

export type HttpRequestDraft = {
  type: "http_request";
  name: string;
  method: HttpMethod;
  url: string;
  body: string;
  headers: HttpHeader[];
  responsePath: string;
  responseOutputs: HttpResponseOutput[];
  credentialId: string;
};

export function httpRequestDraft(column?: ListColumn): HttpRequestDraft {
  const config = column?.config as {
    method?: HttpMethod; url?: string; body?: string; headers?: HttpHeader[]; response_path?: string;
    response_outputs?: HttpResponseOutput[]; credential_id?: string;
  } | undefined;
  return {
    type: "http_request",
    name: column?.name ?? "HTTP Request",
    method: HTTP_REQUEST_METHODS.find((method) => method === config?.method) ?? "GET",
    url: config?.url ?? "",
    body: config?.body ?? "",
    headers: Array.isArray(config?.headers) ? config.headers : [],
    responsePath: config?.response_path ?? "",
    responseOutputs: Array.isArray(config?.response_outputs) ? config.response_outputs : [],
    credentialId: config?.credential_id ?? "",
  };
}

export function httpRequestConfig(draft: HttpRequestDraft) {
  return {
    kind: "http_request",
    method: draft.method,
    url: draft.url.trim(),
    body: draft.method === "GET" ? "" : draft.body.trim(),
    headers: draft.headers.map(({ name, value }) => ({ name: name.trim(), value: value.trim() })),
    response_path: draft.responsePath.trim(),
    response_outputs: draft.responseOutputs.map(({ key, name, path }) => ({ key, name: name.trim(), path: path.trim() })),
    credential_id: draft.credentialId || null,
  };
}

export function requestOrigin(url: string): string {
  const raw = url.trim();
  const authority = /^https:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || !/^[a-z0-9.-]+(?::443)?$/i.test(authority) || raw.includes("\\")) return "";
  try {
    const endpoint = new URL(raw);
    if (!endpoint.hostname.includes(".") || /^[0-9.]+$/.test(endpoint.hostname) || raw.includes("#")) return "";
    return endpoint.origin;
  } catch {
    return "";
  }
}

export function httpRequestProblem(draft: HttpRequestDraft, columns: ListColumn[]): string | null {
  if (!requestOrigin(draft.url)) return "Enter a full HTTPS URL with a fixed domain.";
  if (draft.method !== "GET" && draft.body.trim()) {
    try {
      JSON.parse(draft.body);
    } catch {
      return "Enter valid JSON for the request body. Put column references inside JSON strings.";
    }
  }
  const headerProblem = httpHeaderProblem(draft.headers);
  if (headerProblem) return headerProblem;
  const input = [draft.url, draft.method === "GET" ? "" : draft.body, ...draft.headers.map(({ value }) => value)].join("\n");
  for (const match of input.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
    if (!columns.some((column) => column.key === match[1])) return `Column reference "${match[1]}" wasn’t found.`;
  }
  if (draft.responsePath.trim() && !/^[^\s.]+(?:\.[^\s.]+)*$/.test(draft.responsePath.trim())) {
    return "Enter a response field path like data.email or contacts.0.name.";
  }
  if (draft.responseOutputs.some(({ name, path }) => !name.trim() || !/^[^\s.]+(?:\.[^\s.]+)*$/.test(path.trim()) || path.trim().length > 256)) {
    return "Enter a column name and valid response path for each mapped field.";
  }
  return null;
}

export function httpHeaderProblem(headers: HttpHeader[], secret = false): string | null {
  const names = headers.map(({ name }) => name.trim().toLowerCase());
  if (names.some((name) => !/^[a-z][a-z0-9_-]{0,79}$/.test(name) || RESERVED_HEADER.test(name))) {
    return "Enter a supported name for each header.";
  }
  if (new Set(names).size !== names.length) return "Use each header name once.";
  if (!secret && names.some((name) => SECRET_HEADER.test(name))) return "Save authentication headers in an encrypted credential.";
  if (headers.some(({ value }) => !/^[\x20-\x7e]{1,2048}$/.test(value.trim()))) return "Enter a header value of up to 2,048 characters.";
  if (headers.length > HTTP_HEADER_LIMIT) return "Enter up to eight headers.";
  return null;
}

export type HttpCredential = { id: string; name: string; origin: string; header_names: string[]; kind?: "headers" | "jwt" };
export type JwtCredentialConfig = {
  token_url: string;
  body: string;
  body_type: "json" | "form";
  headers: HttpHeader[];
  token_path: string;
  expires_in_path: string;
  header_name: string;
  token_type: string;
};
type SaveCredential = { name: string; origin: string } & (
  { kind: "headers"; headers: HttpHeader[] } | { kind: "jwt"; jwt: JwtCredentialConfig }
);
type CredentialList = { credentials: HttpCredential[]; can_manage: boolean };
export type HttpPreview = { row_id: number; value: unknown; outputs?: Record<string, unknown>; status: string; error: string | null; http_status: number | null };

export async function invokeHttpAction<T>(organizationId: string | undefined, body: Record<string, unknown>): Promise<T> {
  if (!organizationId) throw new Error("Choose a workspace first.");
  const { data, error } = await supabase.functions.invoke("table-column-run", {
    body: { ...body, organization_id: organizationId },
  });
  if (error) {
    const response = error.context as Response | undefined;
    const details = response?.json ? await response.json().catch(() => null) : null;
    throw new Error(details?.error || error.message);
  }
  if (!data?.success) throw new Error(data?.error || "The HTTP action could not be completed.");
  return data;
}

export function useTableHttpRequests() {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const queryClient = useQueryClient();
  const queryKey = ["table-http-credentials", organizationId];
  const credentials = useQuery({
    queryKey,
    queryFn: () => invokeHttpAction<CredentialList>(organizationId, { action: "http_credentials" }),
    enabled: !!organizationId,
  });
  const save = useMutation({
    gcTime: 0,
    mutationFn: async (credential: SaveCredential) =>
      (await invokeHttpAction<{ credential: HttpCredential }>(organizationId, {
        action: "http_save_credential", ...credential,
      })).credential,
    onSuccess: (credential) => {
      queryClient.setQueryData<CredentialList>(queryKey, (current) => ({
        can_manage: true,
        credentials: [...(current?.credentials ?? []).filter((item) => item.id !== credential.id), credential],
      }));
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => invokeHttpAction(organizationId, {
      action: "http_delete_credential", credential_id: id,
    }),
    onSuccess: (_, id) => {
      queryClient.setQueryData<CredentialList>(queryKey, (current) => ({
        can_manage: true,
        credentials: (current?.credentials ?? []).filter((item) => item.id !== id),
      }));
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const preview = useMutation({
    mutationFn: async ({ listId, config }: { listId: string; config: Record<string, unknown> }) =>
      (await invokeHttpAction<{ result: HttpPreview }>(organizationId, {
        action: "http_preview", list_id: listId, config,
      })).result,
  });
  return { credentials, save, remove, preview };
}
