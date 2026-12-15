import { useId, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Loader2, Plus, Search, X } from "lucide-react";
import { HttpCredentialPicker } from "@/components/data-table/HttpCredentialPicker";
import { HeaderFields } from "@/components/data-table/HttpHeaderFields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTableHttpImport, type HttpImportConfig, type HttpImportMethod, type HttpPaginationMode } from "@/hooks/useTableHttpImport";
import { httpHeaderProblem, requestOrigin, type HttpHeader } from "@/hooks/useTableHttpRequests";

const METHODS: HttpImportMethod[] = ["GET", "POST", "PUT", "PATCH"];
const MAX_ROWS = 50_000;
const PAGE_VALUES = [
  { value: "$page", label: "Page number (starts at 1)" },
  { value: "$pageZeroIndex", label: "Page index (starts at 0)" },
  { value: "$offset", label: "Offset (rows fetched)" },
  { value: "path", label: "Cursor from response" },
] as const;
const PATH = /^[^.\s]+(?:\.[^.\s]+)*$/;
const RESERVED_PATHS = new Set(["__proto__", "prototype", "constructor"]);
const validPath = (path: string) => PATH.test(path) && !path.split(".").some((part) => RESERVED_PATHS.has(part));
const nf = new Intl.NumberFormat();

type PageValue = (typeof PAGE_VALUES)[number]["value"];
type PageParameter = { id: string; key: string; value: PageValue; path: string };

const newParameter = (): PageParameter => ({ id: crypto.randomUUID(), key: "", value: "$page", path: "" });

function PageParameters({ mode, parameters, onChange }: {
  mode: "query" | "body";
  parameters: PageParameter[];
  onChange: (parameters: PageParameter[]) => void;
}) {
  const update = (id: string, patch: Partial<PageParameter>) =>
    onChange(parameters.map((parameter) => parameter.id === id ? { ...parameter, ...patch } : parameter));
  return (
    <div className="space-y-2.5">
      {parameters.map((parameter) => (
        <div key={parameter.id} className="space-y-2.5 rounded-lg border bg-background p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block min-w-0 space-y-1">
              <span className="text-xs font-medium">{mode === "body" ? "Body field path" : "Query parameter"}</span>
              <Input value={parameter.key} onChange={(event) => update(parameter.id, { key: event.target.value })} placeholder={mode === "body" ? "pagination.page" : "page"} className="h-8" spellCheck={false} />
            </label>
            <div className="min-w-0 space-y-1">
              <span id={`${parameter.id}-value`} className="text-xs font-medium">Value source</span>
              <Select value={parameter.value} onValueChange={(value: PageValue) => update(parameter.id, { value })}>
                <SelectTrigger aria-labelledby={`${parameter.id}-value`} className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PAGE_VALUES.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {parameter.value === "path" && (
            <label className="block space-y-1">
              <span className="text-xs font-medium">Cursor field path</span>
              <Input value={parameter.path} onChange={(event) => update(parameter.id, { path: event.target.value })} placeholder="meta.next_cursor" className="h-8" spellCheck={false} />
            </label>
          )}
          {parameters.length > 1 && (
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground" onClick={() => onChange(parameters.filter(({ id }) => id !== parameter.id))}>
              <X className="h-3.5 w-3.5" /> Remove parameter
            </Button>
          )}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1 text-xs" disabled={parameters.length >= 8} onClick={() => onChange([...parameters, newParameter()])}>
        <Plus className="h-3.5 w-3.5" /> Add parameter
      </Button>
    </div>
  );
}

function previewCell(value: unknown): string {
  if (value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

export function ImportPreview({ rows, fields, selected, paginated = true, discoverFields = paginated, onChange }: {
  rows: Record<string, unknown>[];
  fields: string[];
  selected: string[] | null;
  paginated?: boolean;
  discoverFields?: boolean;
  onChange: (fields: string[] | null) => void;
}) {
  if (!rows.length) return <p role="status" className="text-sm text-muted-foreground">The first page returned no records. Check the records path and request.</p>;

  const allFields = selected === null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-xs text-muted-foreground">{paginated && "First page · "}{nf.format(rows.length)} {rows.length === 1 ? "sample row" : "sample rows"}</p>
        {!allFields && (
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => onChange(null)}>
            Include all fields
          </Button>
        )}
      </div>
      {(!allFields || discoverFields) && <p className="text-xs text-muted-foreground">{allFields
        ? "Includes fields discovered on later pages."
        : `${nf.format(selected.length)} of ${nf.format(fields.length)} sample fields selected.`}</p>}
      {fields.length > 0 && (
        <div className="max-w-full overflow-auto rounded-lg border bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" tabIndex={0} role="region" aria-label="Preview fields">
          <table className="min-w-full text-left text-xs" aria-label="API import preview">
            <thead className="bg-muted/50">
              <tr>
                {fields.map((field) => (
                  <th scope="col" key={field} className="min-w-24 max-w-56 border-b border-r px-3 py-2 align-top font-medium last:border-r-0">
                    <div className="flex items-start gap-2">
                      <Checkbox
                        aria-label={`Include ${field}`}
                        checked={allFields || selected.includes(field)}
                        onCheckedChange={(checked) => onChange(checked
                          ? fields.filter((name) => name === field || selected?.includes(name))
                          : (selected ?? fields).filter((name) => name !== field))}
                      />
                      <span className="break-all">{field}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row, index) => (
                <tr key={index}>
                  {fields.map((field) => {
                    const value = previewCell(Object.prototype.hasOwnProperty.call(row, field) ? row[field] : undefined);
                    return <td key={field} className="max-w-56 border-r px-3 py-2 align-top last:border-r-0"><span className="line-clamp-3 break-words whitespace-pre-wrap" title={value}>{value}</span></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function HttpImportDialog({ onOpenChange, onBack, onCreated }: {
  onOpenChange: (open: boolean) => void;
  onBack: () => void;
  onCreated: (tableId: string) => void;
}) {
  const id = useId();
  const previewRegion = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { preview, start } = useTableHttpImport();
  const [name, setName] = useState("API import");
  const [method, setMethod] = useState<HttpImportMethod>("GET");
  const [url, setUrl] = useState("");
  const [credentialId, setCredentialId] = useState("");
  const [headers, setHeaders] = useState<HttpHeader[]>([]);
  const [body, setBody] = useState("");
  const [recordsPath, setRecordsPath] = useState("");
  const [pagination, setPagination] = useState<HttpPaginationMode>("off");
  const [parameters, setParameters] = useState<PageParameter[]>(() => [newParameter()]);
  const [nextPath, setNextPath] = useState("");
  const [continuePath, setContinuePath] = useState("");
  const [totalPagesPath, setTotalPagesPath] = useState("");
  const [maxRows, setMaxRows] = useState("1000");
  const [fields, setFields] = useState<string[] | null>(null);
  const origin = requestOrigin(url);
  const mappedPagination = pagination === "query" || pagination === "body";
  const config: HttpImportConfig = {
    method,
    url: url.trim(),
    body: method !== "GET" ? body.trim() : "",
    headers: headers.map(({ name, value }) => ({ name: name.trim(), value: value.trim() })),
    credential_id: credentialId || null,
    records_path: recordsPath.trim(),
    pagination: {
      mode: pagination,
      ...(mappedPagination && { parameters: parameters.map(({ key, value, path }) => ({ key: key.trim(), value: value === "path" ? path.trim() : value })) }),
      ...(pagination === "next_url" && { next_path: nextPath.trim() }),
      ...(pagination !== "off" && continuePath.trim() && { continue_path: continuePath.trim() }),
      ...(pagination !== "off" && totalPagesPath.trim() && { total_pages_path: totalPagesPath.trim() }),
    },
  };
  const problem = validateRequest(config);
  const key = JSON.stringify(config);
  const isCurrentPreview = preview.variables && JSON.stringify(preview.variables) === key;
  const result = isCurrentPreview ? preview.data : undefined;
  const previewError = isCurrentPreview ? preview.error : null;
  const rowLimit = Number(maxRows);
  const limitIsValid = Number.isInteger(rowLimit) && rowLimit >= 1 && rowLimit <= MAX_ROWS;
  const busy = preview.isPending || start.isPending;
  const canImport = !busy && !problem && !!result?.rows.length && fields?.length !== 0 && !!name.trim() && limitIsValid;

  function changeUrl(value: string) {
    if (origin !== requestOrigin(value)) setCredentialId("");
    setUrl(value);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!start.isPending) onOpenChange(open); }}>
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 rounded-lg p-0 sm:max-h-[calc(100dvh-3rem)]"
        onOpenAutoFocus={(event) => { event.preventDefault(); titleRef.current?.focus(); }}
      >
        <DialogHeader className="shrink-0 border-b px-4 pb-4 pt-5 pr-12 text-left sm:px-6 sm:pr-12">
          <div className="flex items-start gap-2">
            <Button type="button" variant="ghost" size="icon" className="-ml-2 -mt-1 h-8 w-8 shrink-0" aria-label="Back to table sources" onClick={onBack} disabled={busy}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="space-y-1.5">
              <DialogTitle ref={titleRef} tabIndex={-1} className="text-xl outline-none">Import from API</DialogTitle>
              <DialogDescription>Pull records from an HTTPS endpoint into a new table.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <fieldset disabled={busy} className="min-w-0 space-y-5">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <label className="block min-w-0 space-y-1.5">
                <span className="text-sm font-medium">Table name</span>
                <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </label>
              <label className="block min-w-0 space-y-1.5">
                <span className="text-sm font-medium">Maximum rows</span>
                <Input type="number" min={1} max={MAX_ROWS} step={1} value={maxRows} onChange={(event) => setMaxRows(event.target.value)} aria-invalid={!limitIsValid} />
                <span className={`block text-xs ${limitIsValid ? "text-muted-foreground" : "text-destructive"}`}>Up to {nf.format(MAX_ROWS)} per import.</span>
              </label>
            </div>

            <section className="space-y-3 rounded-xl border p-3.5">
              <h3 className="text-sm font-semibold">Request</h3>
              <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-end gap-2">
                <div className="min-w-0 space-y-1.5">
                  <span id={`${id}-method`} className="text-xs font-medium">Method</span>
                  <Select value={method} onValueChange={(value: HttpImportMethod) => {
                    setMethod(value);
                    if (value === "GET" && pagination === "body") setPagination("off");
                  }}>
                    <SelectTrigger aria-labelledby={`${id}-method`}><SelectValue /></SelectTrigger>
                    <SelectContent>{METHODS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <label className="block min-w-0 space-y-1.5">
                  <span className="text-xs font-medium">Endpoint URL</span>
                  <Input value={url} onChange={(event) => changeUrl(event.target.value)} placeholder="https://api.example.com/contacts" inputMode="url" spellCheck={false} autoComplete="off" />
                </label>
              </div>
              {method !== "GET" && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium">JSON body <span className="font-normal text-muted-foreground">(optional)</span></span>
                  <Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder={'{ "limit": 100 }'} className="min-h-20 font-mono text-xs" spellCheck={false} />
                </label>
              )}
              <details className="group rounded-lg border p-2.5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium [&::-webkit-details-marker]:hidden">
                  Request headers{headers.length > 0 ? ` (${headers.length})` : ""}
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2.5 space-y-2">
                  <p className="text-xs text-muted-foreground">Use a saved credential for API keys and tokens.</p>
                  <HeaderFields headers={headers} onChange={setHeaders} disabled={busy} />
                </div>
              </details>
              <HttpCredentialPicker origin={origin} credentialId={credentialId} onChange={setCredentialId} />
            </section>

            <section className="space-y-3 rounded-xl border p-3.5">
              <h3 className="text-sm font-semibold">Pagination</h3>
              <div className="space-y-1.5">
                <span id={`${id}-pagination`} className="text-xs font-medium">How to fetch the next page</span>
                <Select value={pagination} onValueChange={(mode: HttpPaginationMode) => setPagination(mode)}>
                  <SelectTrigger aria-labelledby={`${id}-pagination`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Single page</SelectItem>
                    <SelectItem value="query">Update query parameters</SelectItem>
                    <SelectItem value="body" disabled={method === "GET"}>Update JSON body</SelectItem>
                    <SelectItem value="next_url">Follow a URL in the response</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {mappedPagination && (
                <PageParameters mode={pagination} parameters={parameters} onChange={setParameters} />
              )}
              {pagination === "next_url" && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium">Next URL field path</span>
                  <Input value={nextPath} onChange={(event) => setNextPath(event.target.value)} placeholder="links.next" spellCheck={false} />
                  <span className="block text-xs text-muted-foreground">Next-page links must stay on the same origin.</span>
                </label>
              )}
              {pagination !== "off" && (
                <details className="group rounded-lg border p-2.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium [&::-webkit-details-marker]:hidden">
                    Stop conditions
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    <label className="block min-w-0 space-y-1.5">
                      <span className="text-xs font-medium">Continue while true</span>
                      <Input value={continuePath} onChange={(event) => setContinuePath(event.target.value)} placeholder="has_more" className="h-8" spellCheck={false} />
                    </label>
                    <label className="block min-w-0 space-y-1.5">
                      <span className="text-xs font-medium">Total pages field path</span>
                      <Input value={totalPagesPath} onChange={(event) => setTotalPagesPath(event.target.value)} placeholder="meta.total_pages" className="h-8" spellCheck={false} />
                    </label>
                  </div>
                </details>
              )}
            </section>

            <section className="space-y-3 rounded-xl border p-3.5">
              <h3 className="text-sm font-semibold">Records</h3>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">Records field path <span className="font-normal text-muted-foreground">(optional)</span></span>
                <Input value={recordsPath} onChange={(event) => setRecordsPath(event.target.value)} placeholder="data.results" spellCheck={false} />
                <span className="block text-xs text-muted-foreground">Leave blank if the response is an array.</span>
              </label>
              {method !== "GET" && <p className="text-xs text-muted-foreground">Use an endpoint that lists records. Preview sends one live {method} request, and the import starts again at the first page.</p>}
              <div ref={previewRegion} tabIndex={-1} className="scroll-m-3 outline-none">
                {previewError && <p role="alert" className="break-words text-sm text-destructive">{previewError.message}</p>}
                {result && <ImportPreview {...result} selected={fields} paginated={pagination !== "off"} onChange={setFields} />}
              </div>
            </section>
          </fieldset>
        </div>
        <div className="shrink-0 space-y-2 border-t px-4 py-3 sm:px-6">
          {problem && url.trim() && <p role="alert" className="break-words text-xs text-destructive">{problem}</p>}
          {start.error && <p role="alert" className="break-words text-xs text-destructive">{start.error.message}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" className="gap-1.5" disabled={!!problem || busy} onClick={() => preview.mutate(config, {
              onSuccess: () => {
                setFields(null);
                requestAnimationFrame(() => previewRegion.current?.focus());
              },
              onError: () => requestAnimationFrame(() => previewRegion.current?.focus()),
            })}>
              {preview.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {preview.isPending ? "Loading preview" : "Preview first page"}
            </Button>
            <Button type="button" variant="cta" disabled={!canImport} onClick={() => start.mutate({
              name: name.trim(), config, max_rows: rowLimit, ...(fields && { fields }),
            }, { onSuccess: ({ list_id }) => onCreated(list_id) })}>
              {start.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {start.isPending ? "Starting import" : "Import rows"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function validateRequest(config: HttpImportConfig): string | null {
  if (!requestOrigin(config.url)) return "Enter a full HTTPS URL.";
  if (config.method !== "GET" && config.body) {
    try {
      const body: unknown = JSON.parse(config.body);
      if (config.pagination.mode === "body" && (!body || typeof body !== "object" || Array.isArray(body))) {
        return "Use a JSON object when paginating through the request body.";
      }
    } catch {
      return "Enter valid JSON for the request body.";
    }
  }
  const headerProblem = httpHeaderProblem(config.headers);
  if (headerProblem) return headerProblem;
  if (config.records_path && !validPath(config.records_path)) return "Enter a records field path such as data.results.";
  const { mode, parameters = [], next_path, continue_path, total_pages_path } = config.pagination;
  if (mode === "next_url" && !validPath(next_path ?? "")) return "Enter the response field path for the next URL.";
  if ((mode === "query" || mode === "body") && parameters.some(({ key, value }) => !key || (mode === "body" && !validPath(key)) || !validPath(value))) {
    return "Complete each pagination parameter and cursor field path.";
  }
  if (new Set(parameters.map(({ key }) => key)).size !== parameters.length) return "Use each pagination parameter once.";
  if ([continue_path, total_pages_path].some((path) => path && !validPath(path))) return "Enter dot-separated paths for stop conditions.";
  return null;
}
