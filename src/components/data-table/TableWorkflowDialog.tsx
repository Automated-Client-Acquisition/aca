import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Plus, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { FormulaColumnEditor } from "@/components/data-table/FormulaColumnEditor";
import { InsertColumnMenu } from "@/components/data-table/HttpHeaderFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { type ListColumn, useDataTable } from "@/hooks/useDataTables";
import { httpRequestDraft, httpRequestProblem, invokeHttpAction, isHttpRequestColumn, requestOrigin } from "@/hooks/useTableHttpRequests";
import { supabase } from "@/integrations/supabase/client";

export type TableWorkflowMode = "functions" | "templates" | "sandbox" | "versions";

type WorkflowColumn = ListColumn & { updated_at: string };
type Preset = { id: string; name: string; definition: string | unknown[] };
type Version = { id: string; name: string; created_at: string };
type Preview = { result: { status: string; value: unknown; error: string | null; http_status?: number } };
type SandboxDraft =
  | { kind: "formula"; column: WorkflowColumn; expression: string }
  | { kind: "http"; column: WorkflowColumn; url: string; responsePath: string };
type WorkflowAction = "save_function" | "use_function" | "save_template" | "create_from_template" | "save_version" | "restore_version" | "publish_sandbox" | "publish_http_sandbox";

// These workspace tables are newer than the generated Supabase schema.
const workflowDb = supabase as unknown as {
  rpc(name: "table_workflow_action", args: Record<string, unknown>): PromiseLike<{
    data: { id: string; columns_updated?: number; refresh_queued?: boolean } | null;
    error: { message: string } | null;
  }>;
  from(table: "table_workflow_presets" | "table_configuration_versions"): {
    select(columns: string): WorkflowQuery;
  };
};
type WorkflowQuery = {
  eq(column: string, value: string | undefined): WorkflowQuery;
  order(column: string, options?: { ascending: boolean }): WorkflowQuery;
  limit(rows: number): PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
};

const titles: Record<TableWorkflowMode, string> = {
  functions: "Reusable Functions",
  templates: "Table templates",
  sandbox: "Column sandbox",
  versions: "Configuration versions",
};
const description: Record<TableWorkflowMode, string> = {
  functions: "Build a series of formula steps once, then apply it to any table in this workspace.",
  templates: "Share a table’s columns and formulas with your workspace. Other actions become text columns.",
  sandbox: "Try a formula or HTTP GET edit on one row before publishing it to the column.",
  versions: "Save and restore settings for existing columns, including formulas, schedules, and layout.",
};

const dateText = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const errorText = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";
// Match quoted text in the same pass so reference-looking text inside quotes stays literal.
const expressionTokens = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{\{\s*([^{}]+?)\s*\}\}/g;
const isStep = (key: string) => /^__step_[1-8]$/.test(key);
const references = (expression: string) => [...new Set(
  Array.from(expression.matchAll(expressionTokens), (match) => match[1]).filter((key) => key && !isStep(key)),
)];

export function TableWorkflowDialog({ mode, listId, onClose }: {
  mode: TableWorkflowMode; listId: string; onClose: () => void;
}) {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const client = useQueryClient();
  const navigate = useNavigate();
  const { data: table } = useDataTable(listId);
  const columns = (table?.columns ?? []) as WorkflowColumn[];
  const presetsKey = ["table-workflow-presets", organizationId, mode];
  const versionsKey = ["table-configuration-versions", organizationId, listId];
  const presets = useQuery({
    queryKey: presetsKey,
    enabled: !!organizationId && (mode === "functions" || mode === "templates"),
    queryFn: async () => {
      const { data, error } = await workflowDb.from("table_workflow_presets").select("id,name,definition")
        .eq("organization_id", organizationId).eq("kind", mode === "functions" ? "function" : "template")
        .order("name").limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Preset[];
    },
  });
  const versions = useQuery({
    queryKey: versionsKey,
    enabled: !!organizationId && mode === "versions",
    queryFn: async () => {
      const { data, error } = await workflowDb.from("table_configuration_versions").select("id,name,created_at")
        .eq("organization_id", organizationId).eq("list_id", listId).order("created_at", { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Version[];
    },
  });

  const [name, setName] = useState("");
  const [steps, setSteps] = useState<string[]>(["", ""]);
  const [presetId, setPresetId] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [restoreVersion, setRestoreVersion] = useState<Version | null>(null);
  const [draft, setDraft] = useState<SandboxDraft | null>(null);
  const selectedPreset = presets.data?.find((preset) => preset.id === presetId);
  const functionDefinition = typeof selectedPreset?.definition === "string" ? selectedPreset.definition : "";
  const inputs = references(functionDefinition);
  const targetKey = (key: string) => mapping[key] || columns.find((column) => column.key === key)?.key;
  const mappedExpression = functionDefinition.replace(expressionTokens, (token, key: string | undefined) => {
    const mapped = key && !isStep(key) && targetKey(key);
    return mapped ? `{{${mapped}}}` : token;
  });
  const functionExpression = `STEPS\n${steps.map((step) => step.trim()).join("\n")}`;

  function validateFormula(expression: string, key?: string, validateOnly = true) {
    return invokeHttpAction<Preview>(organizationId, {
      action: "preview_table_column", list_id: listId, column_type: "formula", column_key: key,
      config: { expression }, validate_only: validateOnly,
    });
  }

  const httpProblem = draft?.kind === "http"
    ? requestOrigin(draft.url) !== requestOrigin(String(draft.column.config.url ?? ""))
      ? "Keep the original HTTPS endpoint host and port."
      : httpRequestProblem({ ...httpRequestDraft(draft.column), url: draft.url, responsePath: draft.responsePath }, columns)
    : null;
  const preview = useMutation({
    mutationFn: async (candidate: SandboxDraft) => {
      if (candidate.kind === "formula") return validateFormula(candidate.expression.trim(), candidate.column.key, false);
      if (httpProblem) throw new Error(httpProblem);
      return invokeHttpAction<Preview>(organizationId, {
        action: "http_preview", list_id: listId,
        config: { ...candidate.column.config, url: candidate.url.trim(), response_path: candidate.responsePath.trim() },
      });
    },
  });
  const action = useMutation({
    mutationFn: async ({ type, args }: { type: WorkflowAction; args: Record<string, unknown> }) => {
      if (typeof args.expression === "string") {
        await validateFormula(args.expression, type === "publish_sandbox" ? draft?.column.key : undefined);
      }
      const { data, error } = await workflowDb.rpc("table_workflow_action", {
        p_organization_id: organizationId, p_list_id: listId, p_action: type, p_args: args,
      });
      if (error || !data) throw new Error(error?.message ?? "The request could not be completed.");
      return { type, ...data };
    },
    onSuccess: ({ type, id, columns_updated, refresh_queued }) => {
      void client.invalidateQueries({ queryKey: presetsKey });
      void client.invalidateQueries({ queryKey: versionsKey });
      void client.invalidateQueries({ queryKey: ["data-table", organizationId, listId] });
      void client.invalidateQueries({ queryKey: ["data-tables", organizationId] });
      if (type === "create_from_template") {
        onClose();
        navigate(`/tables/${id}`);
      } else if (type === "use_function" || type === "publish_sandbox" || type === "publish_http_sandbox") {
        if (refresh_queued) void client.invalidateQueries({ queryKey: ["data-table-runs", listId] });
        if (type === "use_function") toast.success("Function column added");
        if (type === "publish_http_sandbox") toast.success("HTTP GET settings published");
        if (type === "publish_sandbox") toast.success(refresh_queued ? "Formula published and refresh queued" : "Formula published");
        onClose();
      } else {
        setName("");
        setRestoreVersion(null);
        toast.success(type === "restore_version" ? `Restored settings on ${columns_updated ?? 0} columns` : "Saved");
      }
    },
  });

  const busy = action.isPending || preview.isPending;
  const namedAction = (type: WorkflowAction) => action.mutate({ type, args: { name: name.trim() } });
  const applyFunction = () => action.mutate({ type: "use_function", args: { preset_id: presetId, expression: mappedExpression } });
  const choosePreset = (id: string) => { setPresetId(id); setMapping({}); action.reset(); };
  const error = action.error ?? preview.error ?? (mode === "versions" ? versions.error : presets.error);
  const sandboxColumns = columns.filter((column) => column.type === "formula" ||
    (isHttpRequestColumn(column) && column.config.method === "GET"));
  const previewResult = preview.data?.result;
  const publishHttp = draft?.kind === "http" && !httpProblem && preview.variables === draft && previewResult &&
    !previewResult.error && previewResult.status !== "error" &&
    (draft.url.trim() !== draft.column.config.url || draft.responsePath.trim() !== (draft.column.config.response_path ?? ""));
  function changeDraft(next: SandboxDraft) {
    setDraft(next);
    preview.reset();
    action.reset();
  }
  const changeStep = (index: number, value: string) => setSteps((current) => current.map((step, i) => i === index ? value : step));

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !action.isPending) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col overflow-y-auto rounded-lg p-4 sm:max-w-lg sm:p-6">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>{titles[mode]}</DialogTitle>
          <DialogDescription>{description[mode]}</DialogDescription>
        </DialogHeader>

        {(mode === "functions" || mode === "templates") && (
          <section aria-label={mode === "functions" ? "Saved Functions" : "Saved templates"} className="space-y-3 rounded-lg border p-3">
            <Label htmlFor="workflow-preset">{mode === "functions" ? "Saved Function" : "Saved template"}</Label>
            {presets.isPending ? <p className="text-sm text-muted-foreground">Loading library…</p> : (presets.data?.length ?? 0) > 0 ? (
              <>
                <Select value={presetId} onValueChange={choosePreset} disabled={busy}>
                  <SelectTrigger id="workflow-preset"><SelectValue placeholder="Choose an item" /></SelectTrigger>
                  <SelectContent>
                    {presets.data?.map((preset) => <SelectItem key={preset.id} value={preset.id}>{preset.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {mode === "functions" && selectedPreset && (
                  <div className="space-y-2">
                    {inputs.map((key, index) => (
                      <div key={key} className="grid min-w-0 items-center gap-1 sm:grid-cols-2 sm:gap-3">
                        <Label htmlFor={`workflow-input-${index}`} className="break-all font-mono text-xs">{key}</Label>
                        <Select value={targetKey(key) ?? ""} onValueChange={(value) => setMapping({ ...mapping, [key]: value })} disabled={busy}>
                          <SelectTrigger id={`workflow-input-${index}`}><SelectValue placeholder="Choose a column" /></SelectTrigger>
                          <SelectContent>{columns.filter((column) => !isStep(column.key)).map((column) => <SelectItem key={column.id} value={column.key}>{column.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    ))}
                    <Button variant="cta" type="button" disabled={busy || inputs.some((key) => !targetKey(key))} onClick={applyFunction}>Add Function column</Button>
                  </div>
                )}
                {mode === "templates" && selectedPreset && (
                  <Button variant="cta" type="button" disabled={busy} onClick={() => action.mutate({ type: "create_from_template", args: { preset_id: presetId } })}>Create table</Button>
                )}
              </>
            ) : <p className="text-sm text-muted-foreground">No saved {mode === "functions" ? "Functions" : "templates"} in this workspace yet.</p>}
          </section>
        )}

        {mode !== "sandbox" && (
          <section className="space-y-3 rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="workflow-name">{mode === "functions" ? "New Function name" : mode === "templates" ? "New template name" : "Version name"}</Label>
              <Input id="workflow-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} disabled={busy} />
            </div>
            {mode === "functions" && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">Each step takes one formula. Use {"{{__step_1}}"} to use the first step’s result in a later step.</p>
                {steps.map((step, index) => (
                  <div key={index} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`workflow-step-${index}`}>Step {index + 1}</Label>
                      <div className="flex gap-1">
                        <InsertColumnMenu columns={columns} onSelect={(column) => changeStep(index, step + `{{${column.key}}}`)} />
                        {steps.length > 2 && <Button variant="ghost" type="button" size="icon" className="h-7 w-7" aria-label={`Remove step ${index + 1}`} disabled={busy} onClick={() => setSteps(steps.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>}
                      </div>
                    </div>
                    <Textarea id={`workflow-step-${index}`} className="min-h-12 font-mono text-xs" maxLength={2048} rows={1} value={step} onChange={(event) => changeStep(index, event.target.value.replace(/\r?\n/g, " "))} disabled={busy} />
                  </div>
                ))}
                {functionExpression.length > 2048 && <p role="alert" className="text-xs text-destructive">Use up to 2,048 characters across all steps.</p>}
                <Button variant="outline" type="button" size="sm" disabled={steps.length >= 8 || busy} onClick={() => setSteps([...steps, ""])}><Plus className="mr-1 h-4 w-4" /> Add step</Button>
              </div>
            )}
            <Button variant="cta" type="button" disabled={busy || !name.trim() || (mode === "functions" && (steps.some((step) => !step.trim()) || functionExpression.length > 2048))}
              onClick={() => mode === "functions"
                ? action.mutate({ type: "save_function", args: { name: name.trim(), expression: functionExpression } })
                : namedAction(mode === "templates" ? "save_template" : "save_version")}>
              {mode === "functions" ? "Save Function" : mode === "templates" ? "Save template" : "Save version"}
            </Button>
          </section>
        )}

        {mode === "versions" && (
          <section aria-label="Saved versions" className="space-y-3 rounded-lg border p-3">
            <h3 className="text-sm font-medium">Saved versions</h3>
            {versions.isPending ? <p className="text-sm text-muted-foreground">Loading versions…</p> : (versions.data?.length ?? 0) > 0 ? (
              <ul className="divide-y">
                {versions.data?.map((version) => (
                  <li key={version.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm">{version.name}</p>
                      <p className="text-xs text-muted-foreground">{dateText(version.created_at)}</p>
                    </div>
                    <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => setRestoreVersion(version)}>Restore</Button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No versions saved yet.</p>}
            {restoreVersion && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm">Restore “{restoreVersion.name}”? ACA saves the current configuration first. Deleted columns and row values stay as they are.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" type="button" disabled={busy} onClick={() => setRestoreVersion(null)}>Cancel</Button>
                  <Button variant="cta" type="button" disabled={busy}
                    onClick={() => action.mutate({ type: "restore_version", args: { version_id: restoreVersion.id } })}>Restore version</Button>
                </div>
              </div>
            )}
          </section>
        )}

        {mode === "sandbox" && (
          <section aria-label="Column draft" className="space-y-3">
            {sandboxColumns.length ? (
              <>
                <Label htmlFor="sandbox-column">Column</Label>
                <Select value={draft?.column.id ?? ""} onValueChange={(id) => {
                  const column = sandboxColumns.find((candidate) => candidate.id === id);
                  if (!column) return;
                  if (column.type === "formula") changeDraft({ kind: "formula", column, expression: String(column.config.expression ?? "") });
                  else {
                    const request = httpRequestDraft(column);
                    changeDraft({ kind: "http", column, url: request.url, responsePath: request.responsePath });
                  }
                }} disabled={busy}>
                  <SelectTrigger id="sandbox-column"><SelectValue placeholder="Choose a column" /></SelectTrigger>
                  <SelectContent>{sandboxColumns.map((column) => <SelectItem key={column.id} value={column.id}>{column.name}</SelectItem>)}</SelectContent>
                </Select>
                {draft && (
                  <>
                    {draft.kind === "formula" ? (
                      <FormulaColumnEditor expression={draft.expression} columns={columns.filter((column) => column.id !== draft.column.id)}
                        onChange={(expression) => changeDraft({ ...draft, expression })} />
                    ) : (
                      <div className="space-y-3 rounded-lg border p-3">
                        <p className="text-sm font-medium">HTTP GET</p>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="sandbox-http-url">Endpoint URL</Label>
                            <InsertColumnMenu columns={columns.filter((column) => column.id !== draft.column.id)}
                              onSelect={(column) => changeDraft({ ...draft, url: draft.url + `{{${column.key}}}` })} />
                          </div>
                          <Input id="sandbox-http-url" value={draft.url} onChange={(event) => changeDraft({ ...draft, url: event.target.value })} maxLength={4096} spellCheck={false} autoComplete="off" disabled={busy} />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="sandbox-http-path">Response field path</Label>
                          <Input id="sandbox-http-path" value={draft.responsePath} onChange={(event) => changeDraft({ ...draft, responsePath: event.target.value })} maxLength={256} placeholder="data.email" spellCheck={false} disabled={busy} />
                          <p className="text-xs text-muted-foreground">Leave blank to use the full response.</p>
                        </div>
                        <p className="text-xs text-muted-foreground">Edit the URL path and query on the existing host. Preview sends one GET request with the saved credential and headers.</p>
                        {httpProblem && <p role="alert" className="text-xs text-destructive">{httpProblem}</p>}
                      </div>
                    )}
                    {previewResult && (
                      <div role="status" className="rounded-lg bg-muted p-3 text-xs">
                        {previewResult.http_status && <p className="mb-1 font-medium">HTTP {previewResult.http_status}</p>}
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words">{previewResult.error ?? (previewResult.value == null ? "No result" : JSON.stringify(previewResult.value, null, 2))}</pre>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">{draft.kind === "formula"
                      ? "Publishing saves a configuration version and queues a refresh of the formula."
                      : "Preview the current draft to enable publishing. ACA saves a configuration version and keeps the existing response mappings."}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline"
                        disabled={busy || (draft.kind === "formula" ? !draft.expression.trim() : !!httpProblem)}
                        onClick={() => preview.mutate(draft)}>
                        <FlaskConical className="mr-1 h-4 w-4" /> Preview first row
                      </Button>
                      <Button type="button" variant="cta"
                        disabled={busy || (draft.kind === "formula"
                          ? !draft.expression.trim() || draft.expression.trim() === draft.column.config.expression
                          : !publishHttp)}
                        onClick={() => action.mutate({
                          type: draft.kind === "formula" ? "publish_sandbox" : "publish_http_sandbox",
                          args: {
                            column_id: draft.column.id, expected_updated_at: draft.column.updated_at,
                            ...(draft.kind === "formula" ? { expression: draft.expression.trim() }
                              : { url: draft.url.trim(), response_path: draft.responsePath.trim() }),
                          },
                        })}>{draft.kind === "formula" ? "Publish formula" : "Publish HTTP settings"}</Button>
                    </div>
                  </>
                )}
              </>
            ) : <p className="text-sm text-muted-foreground">Add a Formula or HTTP GET column to try an edit here.</p>}
          </section>
        )}

        {error && <p role="alert" className="break-words text-sm text-destructive">{errorText(error)}</p>}
      </DialogContent>
    </Dialog>
  );
}
