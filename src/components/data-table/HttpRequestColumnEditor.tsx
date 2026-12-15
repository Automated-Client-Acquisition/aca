import { useId, useRef, type RefObject } from "react";
import { ChevronDown, Loader2, Play, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeaderFields, InsertColumnMenu } from "@/components/data-table/HttpHeaderFields";
import { HttpCredentialPicker } from "@/components/data-table/HttpCredentialPicker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cleanRules, type RunRule } from "@/components/data-table/ColumnRunRules";
import type { ListColumn } from "@/hooks/useDataTables";
import { HTTP_REQUEST_METHODS, httpRequestConfig, httpRequestProblem, requestOrigin, useTableHttpRequests, type HttpMethod, type HttpRequestDraft, type HttpResponseOutput } from "@/hooks/useTableHttpRequests";

export function HttpRequestColumnEditor({ listId, draft, columns, totalRows, rules, onChange }: {
  listId: string;
  draft: HttpRequestDraft;
  columns: ListColumn[];
  totalRows: number;
  rules: RunRule[];
  onChange: (draft: HttpRequestDraft) => void;
}) {
  const id = useId();
  const urlInput = useRef<HTMLInputElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const origin = requestOrigin(draft.url);
  const { credentials, preview } = useTableHttpRequests();
  const selected = credentials.data?.credentials.some((item) => item.origin === origin && item.id === draft.credentialId);
  const filters = cleanRules(rules);
  const previewConfig = { ...httpRequestConfig(draft), ...(filters.length ? { run_if: { filters } } : {}) };
  const previewKey = JSON.stringify(previewConfig);
  const result = preview.variables && JSON.stringify(preview.variables.config) === previewKey ? preview.data : undefined;
  const previewError = preview.variables && JSON.stringify(preview.variables.config) === previewKey ? preview.error : null;
  const updateOutput = (key: string, patch: Partial<HttpResponseOutput>) => onChange({
    ...draft, responseOutputs: draft.responseOutputs.map((field) => field.key === key ? { ...field, ...patch } : field),
  });

  function insertColumn(field: "url" | "body", column: ListColumn, ref: RefObject<HTMLInputElement | HTMLTextAreaElement>) {
    const current = draft[field];
    const start = ref.current?.selectionStart ?? current.length;
    const end = ref.current?.selectionEnd ?? start;
    const token = `{{${column.key}}}`;
    onChange({ ...draft, [field]: current.slice(0, start) + token + current.slice(end) });
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Column name</span>
        <Input value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} className="h-9" />
      </label>
      <div className="space-y-3 rounded-xl border p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium">Request</h4>
          <InsertColumnMenu columns={columns} onSelect={(column) => insertColumn("url", column, urlInput)} />
        </div>
        <div className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)] items-end gap-2">
          <div className="space-y-1.5">
            <label id={`${id}-method`} className="text-xs font-medium text-muted-foreground">Method</label>
            <Select value={draft.method} onValueChange={(method: HttpMethod) => onChange({ ...draft, method })}>
              <SelectTrigger aria-labelledby={`${id}-method`} className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {HTTP_REQUEST_METHODS.map((method) => <SelectItem key={method} value={method}>{method}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="block min-w-0 space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Endpoint URL</span>
            <Input ref={urlInput} value={draft.url} onChange={(event) => onChange({ ...draft, url: event.target.value })} placeholder="https://api.example.com/contacts" className="h-9" autoComplete="off" spellCheck={false} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Add query parameters to the URL. You can insert columns in the path or query.</p>
        {draft.method !== "GET" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`${id}-body`} className="text-xs font-medium text-muted-foreground">JSON body <span className="font-normal">(optional)</span></label>
              <InsertColumnMenu columns={columns} onSelect={(column) => insertColumn("body", column, bodyInput)} />
            </div>
            <Textarea id={`${id}-body`} ref={bodyInput} value={draft.body} onChange={(event) => onChange({ ...draft, body: event.target.value })} placeholder={'{ "email": "{{email}}" }'} className="min-h-24 font-mono text-xs" spellCheck={false} />
          </div>
        )}
      </div>
      <details className="group rounded-xl border p-3 shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <span>Request headers{draft.headers.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground">({draft.headers.length})</span>}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2.5 space-y-2.5">
          <p className="text-xs text-muted-foreground">These values are visible in the column settings. Use encrypted credentials for API keys and other secrets.</p>
          <HeaderFields headers={draft.headers} onChange={(headers) => onChange({ ...draft, headers })} columns={columns} />
        </div>
      </details>
      <HttpCredentialPicker origin={origin} credentialId={draft.credentialId} onChange={(credentialId) => onChange({ ...draft, credentialId })} />
      <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
        <h4 className="text-sm font-medium">Response</h4>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Response field path <span className="font-normal">(optional)</span></span>
          <Input value={draft.responsePath} onChange={(event) => onChange({ ...draft, responsePath: event.target.value })} placeholder="data.email" className="h-9" spellCheck={false} />
        </label>
        <p className="text-xs text-muted-foreground">Leave blank to save the full response.</p>
        {draft.responseOutputs.length > 0 && (
          <div className="space-y-2 border-t pt-2.5">
            <p className="text-xs text-muted-foreground">Map paths from the full response to additional columns. Missing fields are left blank.</p>
            {draft.responseOutputs.map((field, index) => (
              <div key={field.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] gap-1.5 rounded-lg border p-2">
                <div className="min-w-0 space-y-1.5">
                  <Input aria-label={`Output ${index + 1} column name`} placeholder="Column name" value={field.name}
                    maxLength={120} className="h-8" onChange={(event) => updateOutput(field.key, { name: event.target.value })} />
                  <Input aria-label={`Output ${index + 1} response path`} placeholder="data.email" value={field.path}
                    maxLength={256} spellCheck={false} className="h-8 font-mono text-xs" onChange={(event) => updateOutput(field.key, { path: event.target.value })} />
                </div>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Remove output ${index + 1}`}
                  onClick={() => onChange({ ...draft, responseOutputs: draft.responseOutputs.filter((item) => item.key !== field.key) })}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
        {draft.responseOutputs.length < 12 && <Button type="button" variant="outline" size="sm" onClick={() =>
          onChange({ ...draft, responseOutputs: [...draft.responseOutputs, { key: `out_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`, name: "", path: "" }] })
        }><Plus className="h-3.5 w-3.5" /> Map response field</Button>}
      </div>
      <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
        <h4 className="text-sm font-medium">Preview</h4>
        {draft.method === "GET" ? (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={!totalRows || preview.isPending || !!httpRequestProblem(draft, columns) || (!!draft.credentialId && !selected)} onClick={() => preview.mutate({ listId, config: previewConfig })}>
            {preview.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} {filters.length ? "Test first matching row" : "Test first row"}
          </Button>
        ) : <p className="text-xs text-muted-foreground">Running this action sends a live {draft.method} request for each matching row.</p>}
        {previewError && <p role="alert" className="text-xs text-destructive">{previewError.message}</p>}
        {result && (
          <div role="status" className="space-y-1.5 rounded-lg bg-muted/50 p-2.5">
            <p className="text-xs font-medium">Test result{result.http_status ? ` · HTTP ${result.http_status}` : ""}</p>
            {result.error ? <p className="break-words text-xs text-destructive">{result.error}</p> : (
              <>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs">{typeof result.value === "string" ? result.value : JSON.stringify(result.value, null, 2)}</pre>
                {result.outputs && <dl className="space-y-1 border-t pt-2 text-xs">
                  {draft.responseOutputs.map(({ key, name }) => (
                    <div className="grid min-w-0 grid-cols-2 gap-2" key={key}>
                      <dt className="break-words font-medium">{name}</dt>
                      <dd className="break-all font-mono">{JSON.stringify(result.outputs?.[key] ?? null)}</dd>
                    </div>
                  ))}
                </dl>}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
