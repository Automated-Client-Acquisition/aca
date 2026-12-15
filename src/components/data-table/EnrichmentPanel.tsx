import { useId, useMemo, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowUp, AtSign, Check, ChevronDown, FunctionSquare, GitMerge, Pencil, Landmark, Layers, Loader2, Phone, Play, Plug, Plus, Sparkles, Search, Tags, Wand2, X,
} from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { EmptyState } from "@/components/EmptyState";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import { EnvelopeGlyph, GlobeGlyph, type GlyphProps } from "@/components/glyphs/glyphs";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SIGNAL_SCHEDULES, signalSchedule, type SignalScheduleId } from "@/lib/signal-tables";
import { CompanyLogo } from "@/components/data-table/visuals";
import { PeopleColumnEditor, isCompanyTable, peopleConfig, peopleDraft, peopleFromColumn, peopleProblems, type PeopleDraft } from "@/components/data-table/PeopleColumnEditor";
import { PROVIDER_DOMAINS, PROVIDER_LABELS, providersWith } from "@/lib/data-providers";
import { ProviderCredits } from "@/components/data-providers/ProviderCredits";
import {
  guessContactMapping, useDraftAiColumn, useEnrichmentProviders, usePreparePeopleTable, usePreviewAiColumn, type AiPreviewResult, type ContactMapping, type ListColumn,
} from "@/hooks/useDataTables";
import { guessInputMap, useAiAgents, useSaveAgent, type AiAgent } from "@/hooks/useAiAgents";
import { useAgentEngine, type TaskStatus } from "@/hooks/useAgentEngine";
import { AgentMark, AgentWait } from "@/components/agents/YourAgent";
import { toast } from "sonner";
import { AgentBuilderSheet } from "@/components/agents/AgentBuilderSheet";
import { HttpRequestColumnEditor } from "@/components/data-table/HttpRequestColumnEditor";
import { httpRequestConfig, httpRequestDraft, httpRequestProblem, invokeHttpAction, type HttpRequestDraft } from "@/hooks/useTableHttpRequests";
import { FormulaColumnEditor } from "@/components/data-table/FormulaColumnEditor";
import {
  isNativeTableWriteAction, NATIVE_TABLE_ACTIONS, NativeTableIntegrationEditor, nativeIntegrationConfig,
  nativeIntegrationProblem, newNativeTableIntegration, readNativeTableIntegration,
  type NativeIntegrationDraft, type NativeTableAction,
} from "@/components/data-table/NativeTableIntegrationEditor";
import {
  CustomTableWaterfallEditor, customTableWaterfallConfig, customTableWaterfallProblem, readCustomTableWaterfall,
  type CustomTableWaterfallDraft,
} from "@/components/data-table/CustomTableWaterfallEditor";
import { WaterfallPresetPicker } from "@/components/data-table/WaterfallPresetPicker";
import { CrossTableColumnEditor } from "@/components/data-table/CrossTableColumnEditor";
import { crossTableColumnProblem, newCrossTableColumnConfig, readCrossTableColumnConfig, type CrossTableColumnConfig } from "@/components/data-table/crossTableColumnConfig";
import { TABLE_REFRESH_SCHEDULES } from "@/lib/table-refresh";
import { useAuth } from "@/contexts/AuthContext";
import { AutomationColumnEditor, RunRulesCard, cleanRules, rulesFromConfig, type AutomationDraft, type RunRule } from "@/components/data-table/ColumnRunRules";

/**
 * Each kind of enrichment on a soft tile. Glyphs where the set has one; AI, Classify and Phone have
 * none yet, so a lucide line icon stands in on the same tile until they are drawn.
 */
type Mark = { glyph: ComponentType<GlyphProps>; tone: GlyphTone };
const MARK = {
  enrichment: { glyph: CONCEPTS.enrichment.glyph, tone: CONCEPTS.enrichment.tone },
  ai: { glyph: Sparkles, tone: "violet" },
  web: { glyph: GlobeGlyph, tone: "sky" },
  classify: { glyph: Tags, tone: "amber" },
  signal: { glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone },
  email: { glyph: EnvelopeGlyph, tone: "emerald" },
  phone: { glyph: Phone, tone: "emerald" },
  agent: { glyph: CONCEPTS.aiAgents.glyph, tone: CONCEPTS.aiAgents.tone },
  investors: { glyph: Landmark, tone: "amber" },
  people: { glyph: CONCEPTS.people.glyph, tone: CONCEPTS.people.tone },
  http: { glyph: GlobeGlyph, tone: "sky" },
  native: { glyph: Plug, tone: "sky" },
  waterfall: { glyph: Layers, tone: "emerald" },
  formula: { glyph: FunctionSquare, tone: "violet" },
  crossTable: { glyph: GitMerge, tone: "sky" },
  automation: { glyph: CONCEPTS.automations.glyph, tone: CONCEPTS.automations.tone },
} satisfies Record<string, Mark>;
const MarkTile = ({ mark, className }: { mark: Mark; className?: string }) => (
  <GlyphTile glyph={mark.glyph} tone={mark.tone} size="sm" variant="soft" className={className} />
);
const GROUP_ORDER = ["People", "Your agents", "AI", "Contact data", "Transform", "Actions", "Integrations", "Signals", "Single provider"];
const PROVIDER_DOMAIN = PROVIDER_DOMAINS;
const PROVIDER_LABEL = PROVIDER_LABELS;
/** Every provider that can do it, from the shared registry (keys are checked per provider). */
const DEFAULT_ORDER: Record<"email" | "phone", string[]> = { email: providersWith("email"), phone: providersWith("phone") };
const listNames = (ids: string[]) => ids.map((id) => PROVIDER_LABELS[id] ?? id).join(", ").replace(/, ([^,]*)$/, " and $1");
const INPUTS: Array<{ key: string; label: string; guess: RegExp }> = [
  { key: "first_name", label: "First name", guess: /^first_?name$/i },
  { key: "last_name", label: "Last name", guess: /^last_?name$/i },
  { key: "full_name", label: "Full name", guess: /^(full_?name|name)$/i },
  { key: "company_domain", label: "Company domain", guess: /^(company_url|domain|website|company_domain)$/i },
  { key: "company_name", label: "Company name", guess: /^(company_name|company)$/i },
  { key: "linkedin_url", label: "LinkedIn URL", guess: /^(employee_linkedin|linkedin_url|linkedin)$/i },
];
const MODELS = [
  { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku", hint: "fast, cheap" },
  { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet", hint: "best quality" },
];
const nf = new Intl.NumberFormat();

type Waterfall = { type: "waterfall"; name: string; kind: "email" | "phone"; providers: Array<{ id: string; on: boolean }>; inputs: Record<string, string>; autoRun?: boolean; fields: string[] };
/**
 * What else a waterfall keeps from the provider that found the email or phone. Every field is kept
 * on the cell; the ones picked also get their own column. Keep in step with WATERFALL_FIELDS in
 * supabase/functions/_shared/table-runners.ts.
 */
const WATERFALL_FIELDS: Array<{ name: string; type: ListColumn["type"]; only?: "email" | "phone" }> = [
  { name: "Job title", type: "text" }, { name: "Seniority", type: "text" }, { name: "Department", type: "text" },
  { name: "Location", type: "text" }, { name: "Country", type: "text" }, { name: "LinkedIn URL", type: "url" },
  { name: "Company", type: "text" }, { name: "Company domain", type: "text" }, { name: "Company website", type: "url" },
  { name: "Company LinkedIn", type: "url" }, { name: "Industry", type: "text" }, { name: "Company size", type: "text" },
  { name: "Company revenue", type: "text" }, { name: "Company phone", type: "text" }, { name: "Company address", type: "text" }, { name: "Company description", type: "text" }, { name: "Founded", type: "text" }, { name: "Technologies", type: "text" },
  { name: "Twitter", type: "url" }, { name: "Personal emails", type: "text" }, { name: "Email", type: "text", only: "phone" }, { name: "Phone", type: "text", only: "email" },
];
type Ai = { type: "ai"; name: string; useCase: "content" | "classify" | "web"; prompt: string; model: string; categories: string[]; schedule?: SignalScheduleId };
type Agent = { type: "agent"; name: string; agentId: string; inputMap: Record<string, string>; split: boolean; schedule?: SignalScheduleId };
type Signal = { type: "signal"; name: string; types: string[]; sinceDays: number; inputs: { domain?: string; company?: string }; schedule: SignalScheduleId };
type Investors = { type: "investors"; name: string; inputs: { domain?: string; company?: string }; whoToAsk: boolean };
type FormulaDraft = { type: "formula"; name: string; expression: string };
type CrossTableDraft = { type: "cross_table"; name: string; config: CrossTableColumnConfig };
type Draft = Waterfall | Ai | Agent | Signal | Investors | PeopleDraft | AutomationDraft | HttpRequestDraft | FormulaDraft | CrossTableDraft | NativeIntegrationDraft | CustomTableWaterfallDraft;
const formulaDraft = (): FormulaDraft => ({ type: "formula", name: "Formula", expression: "" });
const crossTableName = (kind: CrossTableColumnConfig["kind"]) => kind === "table_lookup" ? "Look up rows in another table" : "Send rows to another table";
const crossTableDraft = (kind: CrossTableColumnConfig["kind"]): CrossTableDraft =>
  ({ type: "cross_table", name: crossTableName(kind), config: newCrossTableColumnConfig(kind) });
/** What a "Find investors" column fills: the cell gets the investor names, these get their own columns. */
const INVESTOR_FIELDS: Array<{ name: string; type: ListColumn["type"]; contact?: true }> = [
  { name: "Lead investor", type: "text" }, { name: "Round", type: "text" }, { name: "Amount", type: "text" }, { name: "Announced", type: "text" },
  { name: "Lead investor website", type: "url" }, { name: "Who to ask", type: "text", contact: true }, { name: "Their title", type: "text", contact: true },
  { name: "Their LinkedIn", type: "url", contact: true },
];
const investorsDraft = (columns: ListColumn[]): Investors => ({
  type: "investors", name: "Investors", whoToAsk: true,
  inputs: {
    domain: columns.find((c) => /^(company_url|domain|website|company_website|company_domain)$/i.test(c.key))?.key,
    company: columns.find((c) => /^(company_name|company)$/i.test(c.key))?.key,
  },
});
const SIGNAL_TYPES: Record<string, string> = {
  funding: "Funding", hiring: "Hiring", acquisition: "Acquisition", growth: "Growth", hiring_demand: "Hiring demand", job_change: "Job change", executive_hire: "Executive hire",
};
const signalDraft = (columns: ListColumn[]): Signal => ({
  type: "signal", name: "Buying signals", types: [], sinceDays: 180, schedule: "weekly",
  inputs: {
    domain: columns.find((c) => /^(company_url|domain|website|company_website|company_domain)$/i.test(c.key))?.key,
    company: columns.find((c) => /^(company_name|company)$/i.test(c.key))?.key,
  },
});
export type PanelStart = "automation" | "formula" | "table_lookup" | "table_route" | "http_request" | "catalog" | "ai" | "classify" | "web" | "email" | "phone" | "people";

export interface SavedColumnRequest {
  id?: string;
  name: string;
  type: ListColumn["type"];
  config: Record<string, unknown>;
  run: null | { scope: "all" | "empty"; rowLimit?: number };
  /** Columns to create first (one per agent output field). */
  children?: Array<{ key: string; name: string; type: ListColumn["type"] }>;
}
const newKey = () => `c_${Math.random().toString(36).slice(2, 10)}`;

function guessInputs(columns: ListColumn[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of INPUTS) {
    const hit = columns.find((c) => i.guess.test(c.key)) ?? columns.find((c) => i.guess.test(c.name.replace(/\s+/g, "_")));
    if (hit) out[i.key] = hit.key;
  }
  return out;
}

function waterfall(kind: "email" | "phone", columns: ListColumn[], only?: string): Waterfall {
  const name = kind === "email" ? "Work email" : "Mobile phone";
  return {
    type: "waterfall", kind, name: only ? `${name} (${PROVIDER_LABEL[only]})` : name,
    providers: DEFAULT_ORDER[kind].map((id) => ({ id, on: !only || id === only })), inputs: guessInputs(columns), fields: [],
  };
}
const ai = (useCase: Ai["useCase"]): Ai => ({ type: "ai", name: useCase === "classify" ? "Category" : useCase === "web" ? "Research" : "AI column", useCase, prompt: "", model: useCase === "web" ? MODELS[1].id : MODELS[0].id, categories: [] });

function fromColumn(col: ListColumn, columns: ListColumn[]): Draft {
  const ic = col.config as { kind?: string; inputs?: { domain?: string; company?: string }; who_to_ask?: boolean };
  if (col.type === "formula") return { type: "formula", name: col.name, expression: String(col.config.expression ?? "") };
  if (col.type === "enrichment" && (ic.kind === "table_lookup" || ic.kind === "table_route")) {
    return { type: "cross_table", name: col.name, config: readCrossTableColumnConfig(ic.kind, col.config) };
  }
  if (col.type === "enrichment" && ic.kind === "http_request") return httpRequestDraft(col);
  if (col.type === "enrichment" && ic.kind === "native_integration") return readNativeTableIntegration(col);
  if (col.type === "enrichment" && ic.kind === "custom_waterfall") return readCustomTableWaterfall(col);
  if (col.type === "enrichment" && ic.kind === "people") return peopleFromColumn(col);
  if (col.type === "enrichment" && ic.kind === "automation") {
    const ac = col.config as { workflow_id?: string; mapping?: ContactMapping };
    return { type: "automation", name: col.name, workflowId: ac.workflow_id ?? "", mapping: ac.mapping ?? guessContactMapping(columns) };
  }
  if (col.type === "enrichment" && ic.kind === "investors") {
    return { type: "investors", name: col.name, inputs: ic.inputs ?? {}, whoToAsk: ic.who_to_ask !== false };
  }
  if (col.type === "signal") {
    const sc = col.config as { types?: string[]; since_days?: number; inputs?: { domain?: string; company?: string } };
    return { type: "signal", name: col.name, types: sc.types ?? [], sinceDays: sc.since_days ?? 180, inputs: sc.inputs ?? {}, schedule: signalSchedule(col.config)?.id ?? "off" };
  }
  const agentCfg = col.config as { agent_id?: string; input_map?: Record<string, string>; output_columns?: Record<string, string> };
  if (col.type === "ai" && agentCfg.agent_id) {
    return { type: "agent", name: col.name, agentId: agentCfg.agent_id, inputMap: agentCfg.input_map ?? {}, split: !!agentCfg.output_columns && Object.keys(agentCfg.output_columns).length > 0, schedule: signalSchedule(col.config)?.id ?? "off" };
  }
  const cfg = col.config as { prompt?: string; model?: string; kind?: string; providers?: string[]; inputs?: Record<string, string>; use_case?: string; categories?: string[]; auto_run?: boolean; output_columns?: Record<string, string> };
  if (col.type === "ai") {
    return { type: "ai", name: col.name, useCase: cfg.use_case === "classify" || cfg.use_case === "web" ? cfg.use_case : "content", prompt: cfg.prompt ?? "", model: cfg.model ?? MODELS[0].id, categories: cfg.categories ?? [], schedule: signalSchedule(col.config)?.id ?? "off" };
  }
  const kind = cfg.kind === "phone" ? "phone" : "email";
  const chosen: string[] = cfg.providers ?? DEFAULT_ORDER[kind];
  const rest = DEFAULT_ORDER[kind].filter((p) => !chosen.includes(p));
  return { type: "waterfall", name: col.name, kind, providers: [...chosen.map((id) => ({ id, on: true })), ...rest.map((id) => ({ id, on: false }))], inputs: cfg.inputs ?? guessInputs(columns), autoRun: cfg.auto_run === true, fields: Object.keys(cfg.output_columns ?? {}) };
}

/** Textarea with a picker for inserting {{name}} references. */
export function PromptBox({ value, onChange, columns, placeholder, rows = 6, onSubmit, reference = "column", label }: {
  value: string; onChange: (v: string) => void; columns: ListColumn[]; placeholder: string; rows?: number; onSubmit?: () => void;
  reference?: "column" | "input"; label?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const choicesId = useId();
  const [picker, setPicker] = useState<{ start: number; end: number; query: string } | null>(null);
  const matches = picker ? columns.filter((c) => c.name.toLowerCase().includes(picker.query.toLowerCase())).slice(0, 8) : [];
  const detect = (v: string, caret: number) => {
    const m = columns.length && v.slice(0, caret).match(/(^|\s)\/([\p{L}\p{M}\p{N}_ -]{0,40})$/u);
    setPicker(m ? { start: caret - m[2].length - 1, end: caret, query: m[2] } : null);
  };
  const pick = (c: ListColumn) => {
    if (!picker) return;
    const token = `{{${c.name}}}`;
    onChange(value.slice(0, picker.start) + token + value.slice(picker.end));
    setPicker(null);
    requestAnimationFrame(() => {
      const caret = picker.start + token.length;
      ref.current?.focus();
      ref.current?.setSelectionRange(caret, caret);
    });
  };
  return (
    <div className="rounded-md border bg-background focus-within:ring-1 focus-within:ring-ring"
      onKeyDown={(e) => {
        if (e.key === "Escape" && picker) { e.preventDefault(); e.stopPropagation(); setPicker(null); ref.current?.focus(); }
      }}>
      <Textarea ref={ref} value={value} rows={rows} placeholder={placeholder} aria-label={label}
        className="resize-none border-0 shadow-none focus-visible:ring-0"
        onChange={(e) => { onChange(e.target.value); detect(e.target.value, e.target.selectionStart); }}
        onClick={(e) => { if (picker) detect(e.currentTarget.value, e.currentTarget.selectionStart); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && onSubmit) {
            e.preventDefault();
            setPicker(null);
            onSubmit();
            return;
          }
          if (picker && matches.length && (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey))) { e.preventDefault(); pick(matches[0]); }
        }} />
      {columns.length > 0 && (
        <div className="border-t px-1.5 py-1">
          <Button type="button" variant="ghost" size="sm" className="h-8 gap-2 px-2 text-xs" aria-expanded={!!picker} aria-controls={picker ? choicesId : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const textarea = ref.current;
              if (!textarea) return;
              setPicker(picker ? null : { start: textarea.selectionStart, end: textarea.selectionEnd, query: "" });
            }}>
            Insert {reference} <kbd aria-hidden="true" className="rounded border bg-muted px-1 font-mono">/</kbd>
          </Button>
        </div>
      )}
      {picker && columns.length > 0 && (
        <div id={choicesId} className="max-h-48 overflow-auto rounded-b-md border-t bg-popover p-1">
          {matches.length ? matches.map((c, i) => (
            <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}
              className={cn("flex min-h-8 w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted", i === 0 && "bg-muted/60")}>{c.name}</button>
          )) : <p className="px-2 py-1.5 text-xs text-muted-foreground">No matching {reference}s.</p>}
        </div>
      )}
    </div>
  );
}

export function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b bg-[color-mix(in_srgb,hsl(var(--muted))_40%,hsl(var(--card)))] px-3 py-2"><h4 className="flex-1 text-[13px] font-semibold">{title}</h4>{right}</div>
      <div className="space-y-3 p-3">{children}</div>
    </section>
  );
}

/**
 * Right-hand panel to add or edit a column, modelled on Clay's: a searchable
 * catalog, then an editor. AI columns can be written from a plain-English
 * request (Generate) and tried on a few rows before saving.
 */
export function EnrichmentPanel({ listId, tableName = "this table", columns, editing, start = "catalog", initialWorkflowId, totalRows, saving, onClose, onSave, onDelete }: {
  listId: string | undefined;
  tableName?: string;
  columns: ListColumn[];
  editing: ListColumn | null;
  start?: PanelStart;
  initialWorkflowId?: string;
  totalRows: number;
  saving: boolean;
  onClose: () => void;
  onSave: (req: SavedColumnRequest) => void;
  onDelete?: (col: ListColumn) => void;
}) {
  const { data: providers, isLoading: provLoading } = useEnrichmentProviders();
  const hasKey = (id: string) => providers?.find((p) => p.id === id)?.has_key ?? false;
  const dataColumns = useMemo(() => columns.filter((c) => c.id !== editing?.id), [columns, editing]);
  const initial = (): Draft | null => {
    if (editing) return fromColumn(editing, columns);
    if (start === "ai" || start === "classify" || start === "web") return ai(start === "ai" ? "content" : start);
    if (start === "email" || start === "phone") return waterfall(start, columns);
    if (start === "people") return peopleDraft(columns, tableName);
    if (start === "automation") return { type: "automation", name: "Run workflow", workflowId: initialWorkflowId ?? "", mapping: guessContactMapping(columns) };
    if (start === "http_request") return httpRequestDraft();
    if (start === "formula") return formulaDraft();
    if (start === "table_lookup" || start === "table_route") return crossTableDraft(start);
    return null;
  };
  const [draft, setDraft] = useState<Draft | null>(initial);
  // Clay-style run rules and auto-run, kept beside the draft so every column type gets them.
  const [rules, setRules] = useState<RunRule[]>(() => rulesFromConfig(editing?.config));
  const [autoRunAny, setAutoRunAny] = useState<boolean>(() => (editing?.config as { auto_run?: boolean } | undefined)?.auto_run === true);
  const [schedule, setSchedule] = useState(() => TABLE_REFRESH_SCHEDULES.find(([id]) => id === editing?.config.schedule)?.[0] ?? "off");
  const [rerunKeys, setRerunKeys] = useState<string[]>(() => Array.isArray(editing?.config.rerun_keys)
    ? editing.config.rerun_keys.filter((key): key is string => typeof key === "string")
    : []);
  const { currentOrganization } = useAuth();
  const previewColumn = useMutation({
    mutationFn: (args: { column_type: "formula" | "enrichment"; config: Record<string, unknown>; validate_only?: boolean }) =>
      invokeHttpAction<{ result?: { value: unknown; error: string | null } }>(currentOrganization?.id, {
        action: "preview_table_column", list_id: listId, column_key: editing?.key, ...args,
      }),
  });
  const routing = draft?.type === "cross_table" && draft.config.kind === "table_route";
  const formula = draft?.type === "formula";
  const canSchedule = draft?.type === "waterfall" || draft?.type === "investors" || formula ||
    (draft?.type === "cross_table" && !routing) || (draft?.type === "http_request" && draft.method === "GET");
  const canWatchInputs = !formula && (canSchedule || draft?.type === "signal" || draft?.type === "ai" || draft?.type === "agent");
  // Buying signals use their own schedule. The new-row job does not run signal columns.
  const showAutoRun = !!draft && !formula && !routing && draft.type !== "waterfall" && draft.type !== "people" && draft.type !== "signal" && draft.type !== "http_request" && draft.type !== "native_integration" && draft.type !== "custom_waterfall";
  const emit = (req: SavedColumnRequest) => {
    const runIf = formula ? [] : cleanRules(rules);
    const { run_if: _drop, ...rest } = req.config as Record<string, unknown>;
    const keys = canWatchInputs ? rerunKeys.filter((key) => dataColumns.some((c) => c.key === key)) : [];
    onSave({ ...req, config: {
      ...rest, ...(runIf.length ? { run_if: { filters: runIf } } : {}),
      ...(showAutoRun && autoRunAny ? { auto_run: true } : {}),
      ...(canSchedule && schedule !== "off" ? { schedule } : {}),
      ...(keys.length ? { rerun_keys: keys } : {}),
    } });
  };
  const [aiTab, setAiTab] = useState<"generate" | "configure">(editing || start === "classify" || start === "web" ? "configure" : "generate");
  const [request, setRequest] = useState("");
  const [query, setQuery] = useState("");
  const [catInput, setCatInput] = useState("");
  const [preview, setPreview] = useState<AiPreviewResult[] | null>(null);
  const draftAi = useDraftAiColumn(listId);
  const { data: agents } = useAiAgents();
  const [builderAgentId, setBuilderAgentId] = useState<string | null>(null);
  const agentEditTrigger = useRef<HTMLButtonElement | null>(null);
  const saveAgent = useSaveAgent();
  const agent: AiAgent | undefined = draft?.type === "agent" ? agents?.find((a) => a.id === draft.agentId) : undefined;
  const startAgent = (a: AiAgent) => setDraft({ type: "agent", name: a.name, agentId: a.id, inputMap: guessInputMap(a.inputs, dataColumns), split: a.outputs.length > 1 });
  const previewAi = usePreviewAiColumn(listId);
  const preparePeople = usePreparePeopleTable();
  const { data: engineInfo } = useAgentEngine();
  const onApi = engineInfo?.engine === "api";
  const [draftStatus, setDraftStatus] = useState<TaskStatus | null>(null);
  const [previewStatus, setPreviewStatus] = useState<TaskStatus | null>(null);

  const aiConfig = (d: Ai) => ({ use_case: d.useCase, prompt: d.prompt, model: d.model, ...(d.useCase === "classify" ? { categories: d.categories } : {}), ...(d.schedule && d.schedule !== "off" ? { schedule: d.schedule } : {}) });

  const runPreview = (d: Ai) => {
    setPreview(null); setPreviewStatus(null);
    if (d.useCase === "classify" && d.categories.length < 2) return;
    previewAi.mutate({ config: aiConfig(d), onStatus: setPreviewStatus }, { onSuccess: setPreview, onSettled: () => setPreviewStatus(null) });
  };

  const generate = () => {
    if (!request.trim()) return;
    setDraftStatus(null);
    draftAi.mutate({ request, onStatus: setDraftStatus }, {
      onSettled: () => setDraftStatus(null),
      onSuccess: (g) => {
        const next: Ai = { type: "ai", name: g.name, useCase: g.use_case, prompt: g.prompt, model: draft?.type === "ai" ? draft.model : MODELS[0].id, categories: g.categories };
        setDraft(next);
        setAiTab("configure");
        runPreview(next);
      },
    });
  };

  const move = (i: number, d: -1 | 1) => {
    if (draft?.type !== "waterfall") return;
    const p = [...draft.providers];
    const j = i + d;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]];
    setDraft({ ...draft, providers: p });
  };

  const problems: string[] = [];
  if (draft?.type === "waterfall") {
    const on = draft.providers.filter((p) => p.on);
    if (!on.length) problems.push("Turn on at least one provider.");
    else if (providers && !on.some((p) => hasKey(p.id))) problems.push("None of the chosen providers has an API key. Add one in Settings > Integrations.");
    const hasName = draft.inputs.full_name || (draft.inputs.first_name && draft.inputs.last_name);
    if (!draft.inputs.linkedin_url && !(hasName && (draft.inputs.company_domain || draft.inputs.company_name))) problems.push("Map a name and a company domain (or a LinkedIn URL).");
  }
  if ((draft?.type === "signal" || draft?.type === "investors") && !draft.inputs.domain && !draft.inputs.company) problems.push("Map the company domain (or company name) column.");
  if (draft?.type === "native_integration" || draft?.type === "custom_waterfall") {
    const problem = draft.type === "native_integration"
      ? nativeIntegrationProblem(draft, dataColumns)
      : customTableWaterfallProblem(draft, dataColumns);
    if (problem) problems.push(problem);
  }
  if (draft?.type === "people") problems.push(...peopleProblems(draft));
  if (draft?.type === "cross_table") {
    const problem = crossTableColumnProblem(draft.config, listId ?? "");
    if (problem) problems.push(problem);
  }
  if (draft?.type === "http_request" && draft.url.trim()) {
    const problem = httpRequestProblem(draft, dataColumns);
    if (problem) problems.push(problem);
  }
  if (draft?.type === "automation") {
    if (!draft.workflowId) problems.push("Pick the automation to send rows to.");
    if (!draft.mapping.primary_email && !draft.mapping.primary_linkedin_url) problems.push("Map an email or LinkedIn URL column so each row can become a contact.");
  }
  if (draft?.type === "agent") {
    if (agents && !agent) problems.push("This agent was archived. Pick another one.");
    else if (agent && !agent.inputs.some((i) => draft.inputMap[i.name])) problems.push("Map at least one input to a column.");
  }
  if (draft?.type === "ai") {
    if (!draft.prompt.trim()) problems.push(aiTab === "generate" ? "Describe the column and press Generate, or write the prompt in Configure." : "Write the prompt.");
    else if (!/\{\{[^}]+\}\}/.test(draft.prompt)) problems.push("Reference at least one column with / so each row gets its own answer.");
    if (draft.useCase === "classify" && draft.categories.length < 2) problems.push("Add at least two categories.");
  }

  const save = (run: SavedColumnRequest["run"]) => {
    if (!draft || problems.length) return;
    if (draft.type === "formula") {
      const config = { expression: draft.expression.trim() };
      if (!config.expression) return;
      previewColumn.mutate({ column_type: "formula", config, validate_only: true }, {
        onSuccess: () => emit({ id: editing?.id, name: draft.name.trim() || "Formula", type: "formula", config, run }),
      });
      return;
    }
    if (draft.type === "cross_table") {
      const req: SavedColumnRequest = {
        id: editing?.id, name: draft.name.trim() || crossTableName(draft.config.kind),
        type: "enrichment", config: { ...draft.config }, run,
      };
      if (draft.config.kind === "table_route") emit(req);
      else previewColumn.mutate({ column_type: "enrichment", config: req.config, validate_only: true }, { onSuccess: () => emit(req) });
      return;
    }
    if (draft.type === "http_request") {
      if (httpRequestProblem(draft, dataColumns)) return;
      emit({ id: editing?.id, name: draft.name.trim() || "HTTP Request", type: "enrichment", config: httpRequestConfig(draft), run });
      return;
    }
    if (draft.type === "native_integration" || draft.type === "custom_waterfall") {
      const config = draft.type === "native_integration" ? nativeIntegrationConfig(draft) : customTableWaterfallConfig(draft);
      const req: SavedColumnRequest = { id: editing?.id, name: draft.name.trim() || title, type: "enrichment", config, run };
      previewColumn.mutate({ column_type: "enrichment", config, validate_only: true }, { onSuccess: () => emit(req) });
      return;
    }
    if (draft.type === "automation") {
      emit({ id: editing?.id, name: draft.name.trim() || "Send to automation", type: "enrichment", config: { kind: "automation", workflow_id: draft.workflowId, mapping: draft.mapping }, run });
      return;
    }
    if (draft.type === "signal") {
      emit({ id: editing?.id, name: draft.name.trim() || "Buying signals", type: "signal", config: { types: draft.types, since_days: draft.sinceDays, inputs: draft.inputs, schedule: draft.schedule }, run });
      return;
    }
    if (draft.type === "people") {
      // The people table (and its company columns and waterfalls) is made first, then the column points at it.
      if (!listId) return;
      const d = draft;
      preparePeople.mutate({ listId, targetListId: d.target === "new" ? null : d.target, name: d.tableName, carry: d.carry, email: d.email, phone: d.phone }, {
        onSuccess: (t) => {
          if (d.target === "new" && !editing) toast.success("People table created", { action: { label: "Open", onClick: () => window.open(`/tables/${t.list_id}`, "_self") } });
          emit({ id: editing?.id, name: d.name.trim() || "People", type: "enrichment", config: { kind: "people", ...peopleConfig(d), target_list_id: t.list_id, carry: t.carry, auto_run: d.autoRun }, run });
        },
      });
      return;
    }
    if (draft.type === "investors") {
      // Each field gets its own column (kept when the column is edited); the cell holds the investor names.
      const prev = (editing?.config as { output_columns?: Record<string, string> } | undefined)?.output_columns ?? {};
      const children: NonNullable<SavedColumnRequest["children"]> = [];
      const outputColumns: Record<string, string> = {};
      for (const f of INVESTOR_FIELDS) {
        if (f.contact && !draft.whoToAsk) continue;
        const existing = prev[f.name] && columns.some((c) => c.key === prev[f.name]) ? prev[f.name] : null;
        const key = existing ?? newKey();
        outputColumns[f.name] = key;
        if (!existing) children.push({ key, name: f.name, type: f.type });
      }
      emit({ id: editing?.id, name: draft.name.trim() || "Investors", type: "enrichment", config: { kind: "investors", inputs: draft.inputs, who_to_ask: draft.whoToAsk, output_columns: outputColumns }, run, children });
      return;
    }
    if (draft.type === "agent") {
      const prev = (editing?.config as { output_columns?: Record<string, string> } | undefined)?.output_columns ?? {};
      const children: NonNullable<SavedColumnRequest["children"]> = [];
      const outputColumns: Record<string, string> = {};
      if (draft.split && agent) {
        for (const o of agent.outputs) {
          const existing = prev[o.name] && columns.some((c) => c.key === prev[o.name]) ? prev[o.name] : null;
          const key = existing ?? newKey();
          outputColumns[o.name] = key;
          if (!existing) children.push({ key, name: o.name, type: o.type === "url" ? "url" : o.type === "number" ? "number" : o.type === "boolean" ? "boolean" : "text" });
        }
      }
      emit({ id: editing?.id, name: draft.name.trim() || agent?.name || "Agent", type: "ai", config: { agent_id: draft.agentId, input_map: draft.inputMap, output_columns: outputColumns, ...(draft.schedule && draft.schedule !== "off" ? { schedule: draft.schedule } : {}) }, run, children });
      return;
    }
    // Picked waterfall fields get their own column (kept when the column is edited).
    const children: NonNullable<SavedColumnRequest["children"]> = [];
    const outputColumns: Record<string, string> = {};
    if (draft.type === "waterfall") {
      const prev = (editing?.config as { output_columns?: Record<string, string> } | undefined)?.output_columns ?? {};
      for (const f of WATERFALL_FIELDS) {
        if (!draft.fields.includes(f.name) || (f.only && f.only !== draft.kind)) continue;
        const existing = prev[f.name] && columns.some((c) => c.key === prev[f.name]) ? prev[f.name] : null;
        const key = existing ?? newKey();
        outputColumns[f.name] = key;
        if (!existing) children.push({ key, name: f.name, type: f.type });
      }
    }
    const config = draft.type === "waterfall"
      ? { kind: draft.kind, providers: draft.providers.filter((p) => p.on).map((p) => p.id), inputs: draft.inputs, ...(draft.autoRun ? { auto_run: true } : {}),
          ...(Object.keys(outputColumns).length ? { output_columns: outputColumns } : {}),
          ...((editing?.config as { auto_run_from_start?: boolean } | undefined)?.auto_run_from_start ? { auto_run_from_start: true } : {}) }
      : aiConfig(draft);
    emit({ id: editing?.id, name: draft.name.trim() || "Untitled column", type: draft.type, config, run, ...(children.length ? { children } : {}) });
  };

  /** Turn this AI column into a reusable agent (Clay's "Create Claygent"). */
  const saveAsAgent = () => {
    if (draft?.type !== "ai") return;
    const names = [...new Set([...draft.prompt.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]))];
    saveAgent.mutate({ draft: {
      name: draft.name, description: "", use_case: draft.useCase, instructions: draft.prompt, inputs: names.map((n) => ({ name: n })),
      outputs: draft.useCase === "classify" ? [] : [{ name: draft.name, type: "text" }], categories: draft.categories, model: draft.model, max_results: 5,
    } }, { onSuccess: (a) => toast.success(`Saved "${a.name}" as an agent`, { action: { label: "Open", onClick: () => setBuilderAgentId(a.id) } }) });
  };

  const catalog = useMemo(() => {
    const aiCost = onApi ? "1 call / row" : "Your subscription";
    const webCost = onApi ? "1 search + call / row" : "Your subscription";
    const items = [
      ...(isCompanyTable(columns) ? [{ id: "people", group: "People", mark: MARK.people as Mark, title: "Find people at company", tags: ["QuickEnrich · GetLeads", "Titles · Country"], cost: "free", d: "Decision makers at each company, by job title. They land in a linked people table with work email ready to run.", go: () => setDraft(peopleDraft(columns, tableName)) }] : []),
      { id: "ai", group: "AI", mark: MARK.ai as Mark, title: "Use AI", tags: ["AI"], cost: aiCost, d: "Write or answer from each row’s inputs.", go: () => { setDraft(ai("content")); setAiTab("generate"); } },
      { id: "web", group: "AI", mark: MARK.web as Mark, title: "Research with AI", tags: ["AI", "Web search"], cost: webCost, d: "Look up current facts for each row and keep the source links.", go: () => { setDraft(ai("web")); setAiTab("configure"); } },
      { id: "classify", group: "AI", mark: MARK.classify as Mark, title: "Classify with AI", tags: ["AI"], cost: aiCost, d: "Sort each row into the categories you set.", go: () => { setDraft(ai("classify")); setAiTab("configure"); } },
      { id: "investors", group: "Signals", mark: MARK.investors as Mark, title: "Find investors", tags: ["Oxylabs", "VC referrals"], cost: "Oxylabs + 1-2 calls / row", d: "Which VCs funded each company (lead, round, amount, date), and who at the lead fund to ask for an intro. Read from funding news and the fund's own site.", go: () => setDraft(investorsDraft(columns)) },
      { id: "signals", group: "Signals", mark: MARK.signal as Mark, title: "Buying signals", tags: ["Signals", "Funding · Hiring · M&A"], cost: "free", d: "Recent funding, hiring, acquisitions and exec hires for each company, from the signal library.", go: () => setDraft(signalDraft(columns)) },
      { id: "automation", group: "Actions", mark: MARK.automation as Mark, title: "Send to automation", tags: ["Action", "Outreach · Sequences"], cost: "free", d: "Each row becomes a contact and starts one of your Automations: an outreach campaign (LinkedIn, email, WhatsApp, Instagram), an email sequence, or both. Add a rule to send only good fits.", go: () => setDraft({ type: "automation", name: "Send to automation", workflowId: "", mapping: guessContactMapping(columns) }) },
      { id: "http", group: "Actions", mark: MARK.http as Mark, title: "HTTP Request", tags: ["Action", "Custom API"], cost: "1 request / row", d: "Call an external API with values from each row and save the response in your table.", go: () => setDraft(httpRequestDraft()) },
      ...Object.entries(NATIVE_TABLE_ACTIONS).map(([id, action]) => ({
        id, group: "Integrations", mark: MARK.native as Mark, title: action.title, tags: [action.provider],
        cost: "", d: action.description, go: () => setDraft(newNativeTableIntegration(id as NativeTableAction)),
      })),
      { id: "custom-waterfall", group: "Contact data", mark: MARK.waterfall as Mark, title: "Custom waterfall", tags: ["Fallback", "Lookup"], cost: "", d: "Try saved lookups in order and keep the first result.", go: () => setDraft(readCustomTableWaterfall()) },
      { id: "formula", group: "Transform", mark: MARK.formula as Mark, title: "Formula", tags: ["Calculate", "Transform"], cost: "free", d: "Calculate or transform row values and update the result when referenced cells change.", go: () => setDraft(formulaDraft()) },
      { id: "lookup", group: "Transform", mark: MARK.crossTable as Mark, title: crossTableName("table_lookup"), tags: ["Match", "Lookup"], cost: "free", d: "Match a value against another table and return a field, rows, or a count.", go: () => setDraft(crossTableDraft("table_lookup")) },
      { id: "route", group: "Actions", mark: MARK.crossTable as Mark, title: crossTableName("table_route"), tags: ["Copy", "Upsert"], cost: "free", d: "Copy or update rows in another table, or expand an array into separate rows.", go: () => setDraft(crossTableDraft("table_route")) },
      { id: "email", group: "Contact data", mark: MARK.email as Mark, stack: DEFAULT_ORDER.email, title: "Work email", tags: ["Waterfall", `+${DEFAULT_ORDER.email.length} providers`], cost: "provider credits", d: `Tries ${listNames(DEFAULT_ORDER.email)} in order, stops at the first email.`, go: () => setDraft(waterfall("email", columns)) },
      { id: "phone", group: "Contact data", mark: MARK.phone as Mark, stack: DEFAULT_ORDER.phone, title: "Mobile phone", tags: ["Waterfall", `+${DEFAULT_ORDER.phone.length} providers`], cost: "provider credits", d: `Tries ${listNames(DEFAULT_ORDER.phone)} in order, stops at the first number.`, go: () => setDraft(waterfall("phone", columns)) },
      ...DEFAULT_ORDER.email.map((p) => ({ id: `email-${p}`, group: "Single provider", mark: { glyph: AtSign, tone: "slate" } as Mark, title: "Find work email", tags: ["Enrichment", PROVIDER_LABEL[p]], cost: "provider credits", d: "", provider: p, go: () => setDraft(waterfall("email", columns, p)) })),
      ...DEFAULT_ORDER.phone.map((p) => ({ id: `phone-${p}`, group: "Single provider", mark: { glyph: Phone, tone: "slate" } as Mark, title: "Find mobile phone", tags: ["Enrichment", PROVIDER_LABEL[p]], cost: "provider credits", d: "", provider: p, go: () => setDraft(waterfall("phone", columns, p)) })),
    ];
    const agentItems = (agents ?? []).map((a) => ({
      id: `agent-${a.id}`, group: "Your agents", mark: MARK.agent as Mark, title: a.name, tags: ["Your agent", a.use_case === "web" ? "Web search" : a.use_case === "classify" ? "Classify" : "AI"],
      cost: a.use_case === "web" ? webCost : aiCost, d: a.description ?? "", go: () => startAgent(a), editAgentId: a.id,
    }));
    const all = [...agentItems, ...items];
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => `${i.title} ${i.tags.join(" ")} ${i.d}`.toLowerCase().includes(q)) : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, columns, agents, onApi]);

  const title = editing ? editing.name : !draft ? "Add enrichment" : draft.type === "formula" ? "Formula" : draft.type === "cross_table" ? crossTableName(draft.config.kind) : draft.type === "http_request" ? "HTTP Request" : draft.type === "automation" ? "Run workflow" : draft.type === "signal" ? "Buying signals" : draft.type === "investors" ? "Find investors" : draft.type === "people" ? "Find people at company" : draft.type === "agent" ? (agent?.name ?? "Agent") : draft.type === "ai" ? (draft.useCase === "classify" ? "Classify with AI" : draft.useCase === "web" ? "Research with AI" : "Use AI") : draft.type === "native_integration" ? NATIVE_TABLE_ACTIONS[draft.action].title : draft.type === "custom_waterfall" ? "Custom waterfall" : draft.providers.filter((p) => p.on).length === 1 ? `Find ${draft.kind === "email" ? "work email" : "mobile phone"}` : `${draft.kind === "email" ? "Work email" : "Mobile phone"} waterfall`;
  const saveDisabled = saving || preparePeople.isPending || previewColumn.isPending || problems.length > 0 ||
    (draft?.type === "http_request" && !draft.url.trim()) || (draft?.type === "formula" && !draft.expression.trim());
  const manualSave = draft?.type === "http_request" || draft?.type === "native_integration" || draft?.type === "custom_waterfall" || routing;
  const integrationPreviewConfig = draft?.type === "native_integration" && !isNativeTableWriteAction(draft.action)
    ? nativeIntegrationConfig(draft)
    : draft?.type === "custom_waterfall" ? customTableWaterfallConfig(draft) : null;
  const previewSpec = draft?.type === "formula"
    ? { column_type: "formula" as const, config: { expression: draft.expression.trim() } }
    : draft?.type === "cross_table" && draft.config.kind === "table_lookup"
      ? { column_type: "enrichment" as const, config: { ...draft.config, run_if: { filters: cleanRules(rules) } } }
      : integrationPreviewConfig
        ? { column_type: "enrichment" as const, config: { ...integrationPreviewConfig, run_if: { filters: cleanRules(rules) } } }
        : null;
  const currentPreview = !!previewSpec && !!previewColumn.variables &&
    JSON.stringify(previewColumn.variables) === JSON.stringify(previewSpec);
  const configured = draft?.type === "waterfall" ? draft.providers.filter((p) => p.on && hasKey(p.id)).length : 0;

  return (
    <aside data-table-column-editor className="flex w-[420px] max-w-full shrink-0 flex-col border-l bg-background duration-200 animate-in fade-in slide-in-from-right-4">
      <div className="flex h-12 items-center gap-1.5 border-b px-2">
        {draft && !editing && <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Back to the catalog" onClick={() => { setDraft(null); setPreview(null); }}><ArrowLeft className="h-4 w-4" /></Button>}
        {(() => {
          const mark: Mark = draft?.type === "formula" ? MARK.formula : draft?.type === "cross_table" ? MARK.crossTable : draft?.type === "http_request" ? MARK.http : draft?.type === "native_integration" ? MARK.native : draft?.type === "custom_waterfall" ? MARK.waterfall : draft?.type === "automation" ? MARK.automation : draft?.type === "signal" ? MARK.signal : draft?.type === "investors" ? MARK.investors : draft?.type === "people" ? MARK.people : draft?.type === "agent" ? MARK.agent
            : draft?.type === "ai" ? (draft.useCase === "web" ? MARK.web : draft.useCase === "classify" ? MARK.classify : MARK.ai)
            : draft ? (draft.kind === "phone" ? MARK.phone : MARK.email) : MARK.enrichment;
          return <MarkTile mark={mark} className="ml-1 h-7 w-7" />;
        })()}
        <h3 className="flex-1 truncate pl-1 text-[15px] font-semibold tracking-tight">{title}</h3>
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>

      {!draft && (
        <>
          <div className="border-b p-2.5">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search enrichments and providers" className="h-10 rounded-xl bg-muted/40 pl-9 shadow-none focus-visible:bg-background" aria-label="Search enrichments" />
            </label>
          </div>
          <div className="flex-1 space-y-4 overflow-auto px-2 py-3">
            {GROUP_ORDER.map((g) => {
              const items = catalog.filter((c) => c.group === g);
              if (!items.length) return null;
              return (
                <section key={g}>
                  <h4 className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g}</h4>
                  <div className="space-y-0.5">
                    {items.map((c) => {
                      const prov = "provider" in c ? (c.provider as string) : undefined;
                      const noKey = prov && providers && !hasKey(prov);
                      const stack = "stack" in c ? (c.stack as string[]) : undefined;
                      const editAgentId = "editAgentId" in c ? c.editAgentId : undefined;
                      const cost = c.cost && <span className={cn("shrink-0 rounded-full px-2 py-px text-[10.5px] font-medium", c.cost === "free" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{c.cost === "free" ? "Free" : c.cost}</span>;
                      return (
                        <div key={c.id} className="relative">
                          <button type="button" onClick={c.go} className="group flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-muted/70 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                            {prov
                              ? <CompanyLogo domain={PROVIDER_DOMAIN[prov]} name={PROVIDER_LABEL[prov]} size={32} className="rounded-lg" />
                              : <MarkTile mark={c.mark} className="h-8 w-8 rounded-[9px]" />}
                            <span className="min-w-0 flex-1">
                              <span className={cn("flex items-center gap-2", editAgentId && "min-h-5 pr-24")}>
                                <span className={cn("text-sm font-medium", editAgentId ? "[overflow-wrap:anywhere]" : "truncate")}>{c.title}</span>
                                {!editAgentId && cost && <span className="ml-auto flex shrink-0">{cost}</span>}
                              </span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                {stack && <span className="flex -space-x-1">{stack.map((p) => <CompanyLogo key={p} domain={PROVIDER_DOMAIN[p]} name={PROVIDER_LABEL[p]} size={16} className="rounded-full ring-1 ring-background" />)}</span>}
                                {c.tags.filter((t) => !(stack && t.startsWith("+"))).map((t, i) => <span key={t}>{i > 0 && "· "}{t}</span>)}
                                {editAgentId && cost}
                                {noKey && <span className="rounded-full bg-destructive/10 px-1.5 text-[10.5px] font-medium text-destructive">No key</span>}
                              </span>
                              {c.d && <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground/90">{c.d}</span>}
                            </span>
                          </button>
                          {editAgentId && (
                            <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1 h-8 gap-1.5 px-2 text-xs" aria-label={`Edit agent ${c.title}`} onClick={(event) => {
                              agentEditTrigger.current = event.currentTarget;
                              setBuilderAgentId(editAgentId);
                            }}>
                              <Pencil className="h-3.5 w-3.5" /> Edit agent
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {!catalog.length && (
              <EmptyState concept="enrichment" size="compact" title="Search by what you need"
                description={<>Nothing matches “{query}”. Try email, phone, funding or AI.</>}
                actions={<Button variant="outline" size="sm" onClick={() => setQuery("")}>Clear search</Button>} />
            )}
          </div>
        </>
      )}

      {draft?.type === "ai" && (
        <div className="grid grid-cols-2 gap-1 border-b p-2">
          {(["generate", "configure"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setAiTab(t)}
              className={cn("rounded-md py-1.5 text-sm font-medium capitalize", aiTab === t ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>{t}</button>
          ))}
        </div>
      )}

      {draft && (
        <>
          <div className="flex-1 space-y-3 overflow-auto p-3">
            {draft.type === "ai" && aiTab === "generate" && (
              <div className="space-y-2">
                <h4 className="font-semibold">What should this column do?</h4>
                <p className="text-sm text-muted-foreground">Describe it in plain words. {onApi ? "Claude" : "Your agent"} names the column, writes the prompt and tries it on 3 rows so you can check it before saving.</p>
                <PromptBox value={request} onChange={setRequest} columns={dataColumns} rows={5} onSubmit={generate}
                  placeholder="E.g. From /Job title, tell me if they're C-level, VP, Director, Manager or IC" />
                <Button variant="cta" className="w-full" onClick={generate} disabled={!request.trim() || draftAi.isPending}>
                  {draftAi.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Generate
                </Button>
                {draftAi.isPending && !onApi && <AgentWait status={draftStatus} working="is writing it" />}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {["Find what the company sells", "Classify their seniority", "Find the company's latest funding round", "Write a one-line opener for this person"].map((s) => (
                    <button key={s} type="button" onClick={() => setRequest(s)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">{s}</button>
                  ))}
                </div>
              </div>
            )}

            {draft.type === "ai" && aiTab === "configure" && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Column name</span>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
                </label>
                <div className={cn("grid gap-2", onApi && "grid-cols-2")}>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Use case</span>
                    <Select value={draft.useCase} onValueChange={(v) => setDraft({ ...draft, useCase: v as Ai["useCase"] })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="content">Write or answer</SelectItem>
                        <SelectItem value="web">Web research</SelectItem>
                        <SelectItem value="classify">Classify</SelectItem>
                      </SelectContent>
                    </Select>
                  </label>
                  {onApi && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-muted-foreground">Model</span>
                      <Select value={draft.model} onValueChange={(model) => setDraft({ ...draft, model })}>
                        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>{MODELS.map((m) => <SelectItem key={m.id} value={m.id}>{m.label} <span className="text-muted-foreground">· {m.hint}</span></SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  )}
                </div>
                <Card title="Prompt">
                  <PromptBox value={draft.prompt} onChange={(prompt) => setDraft({ ...draft, prompt })} columns={dataColumns}
                    placeholder={draft.useCase === "classify" ? "Based on /Job title, what is this person's seniority?" : draft.useCase === "web" ? "Find what /Company (/Domain) sells, in one short sentence." : "Write a one-sentence opener for /Full name at /Company that mentions what they sell."} />
                </Card>
                {draft.useCase === "classify" && (
                  <Card title="Categories">
                    <div className="flex flex-wrap gap-1.5">
                      {draft.categories.map((c) => (
                        <span key={c} className="flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-sm">
                          {c}
                          <button type="button" aria-label={`Remove ${c}`} className="rounded-full p-0.5 hover:bg-background" onClick={() => setDraft({ ...draft, categories: draft.categories.filter((x) => x !== c) })}><X className="h-3 w-3" /></button>
                        </span>
                      ))}
                    </div>
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = catInput.trim(); if (v && v.toLowerCase() !== "n/a" && !draft.categories.some((category) => category.toLowerCase() === v.toLowerCase())) setDraft({ ...draft, categories: [...draft.categories, v] }); setCatInput(""); }}>
                      <Input value={catInput} onChange={(e) => setCatInput(e.target.value)} placeholder="Add a category" className="h-8" aria-label="New category" />
                      <Button type="submit" variant="outline" size="sm" className="h-8"><Plus className="h-3.5 w-3.5" /> Add</Button>
                    </form>
                    <p className="text-xs text-muted-foreground">Rows that fit none of them come back as “No result”.</p>
                  </Card>
                )}
                <Card title="Preview" right={
                  <Button variant="outline" size="sm" className="h-7" onClick={() => runPreview(draft)} disabled={previewAi.isPending || !draft.prompt.trim() || (draft.useCase === "classify" && draft.categories.length < 2)}>
                    {previewAi.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3 fill-current" />} Try on 3 rows
                  </Button>}>
                  {!preview && !previewAi.isPending && <p className="text-sm text-muted-foreground">See what the column returns on the first 3 rows before you save. Nothing is written to the table.</p>}
                  {previewAi.isPending && (onApi
                    ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {draft.useCase === "web" ? "Searching the web for 3 rows. This takes up to a minute…" : "Running on 3 rows…"}</p>
                    : <AgentWait status={previewStatus} working={draft.useCase === "web" ? "is researching 3 rows" : "is on 3 rows"} />)}
                  {preview?.map((r) => (
                    <div key={r.row_id} className="rounded-md bg-muted/40 px-2.5 py-2 text-sm">
                      <div className="text-xs text-muted-foreground">{r.label}</div>
                      <div className={cn(r.status === "error" && "text-destructive", r.status === "not_found" && "text-muted-foreground")}>
                        {r.status === "found" ? r.value : r.status === "not_found" ? "No result" : r.error ?? "Error"}
                      </div>
                      {r.notes && <p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}
                      {(!!r.sources?.length || r.by) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {(r.sources ?? []).slice(0, 3).map((u) => (
                            <a key={u} href={u} target="_blank" rel="noreferrer noopener" className="max-w-[180px] truncate text-xs text-muted-foreground underline-offset-2 hover:underline">{u.replace(/^https?:\/\/(www\.)?/, "")}</a>
                          ))}
                          {r.by && <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground" title={`Answered by ${r.by}`}><AgentMark label={r.by} size={12} /></span>}
                        </div>
                      )}
                    </div>
                  ))}
                </Card>
              </>
            )}

            {draft.type === "people" && <PeopleColumnEditor draft={draft} setDraft={setDraft} columns={dataColumns} listId={listId} editing={!!editing} />}

            {draft.type === "investors" && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Column name</span>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
                </label>
                <Card title="Inputs">
                  {([["domain", "Company domain"], ["company", "Company name"]] as const).map(([k, l]) => (
                    <div key={k} className="grid grid-cols-[150px_1fr] items-center gap-2">
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{draft.inputs[k] ? <Check className="h-3 w-3 text-emerald-600" /> : <span className="w-3" />}{l}</span>
                      <Select value={draft.inputs[k] || "__none"} onValueChange={(v) => setDraft({ ...draft, inputs: { ...draft.inputs, [k]: v === "__none" ? undefined : v } })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none">Not mapped</SelectItem>
                          {dataColumns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">Map both when you can: the domain finds the right company, the name finds its funding news.</p>
                </Card>
                <Card title="Outputs" right={<span className="flex items-center gap-2 text-xs text-muted-foreground">Who to ask <Switch checked={draft.whoToAsk} onCheckedChange={(v) => setDraft({ ...draft, whoToAsk: v })} aria-label="Also find who to ask at the lead investor" /></span>}>
                  <p className="-mt-1 text-xs text-muted-foreground">This column lists the investors. Each of these gets its own column:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {INVESTOR_FIELDS.filter((f) => !f.contact || draft.whoToAsk).map((f) => <span key={f.name} className="rounded-full border px-2.5 py-1 text-xs">{f.name}</span>)}
                  </div>
                  {draft.whoToAsk && <p className="text-xs text-muted-foreground">Who to ask: a principal or associate at the lead investor first, then partners, read from the fund's team page.</p>}
                </Card>
                <p className="text-xs text-muted-foreground">Needs an Oxylabs API key and your OpenRouter key in Settings &gt; Integrations. Companies and funds looked up in the last 30 days are reused at no cost.</p>
              </>
            )}

            {draft.type === "http_request" && <HttpRequestColumnEditor listId={listId} draft={draft} columns={dataColumns} totalRows={totalRows} rules={rules} onChange={setDraft} />}
            {(draft.type === "formula" || draft.type === "cross_table" || draft.type === "native_integration" || draft.type === "custom_waterfall") && (
              <>
                {(draft.type === "formula" || draft.type === "cross_table") && (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Column name</span>
                    <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                  </label>
                )}
                {draft.type === "formula"
                  ? <FormulaColumnEditor expression={draft.expression} columns={dataColumns} onChange={(expression) => { setDraft({ ...draft, expression }); previewColumn.reset(); }} />
                  : draft.type === "cross_table"
                    ? <CrossTableColumnEditor listId={listId ?? ""} config={draft.config} columns={dataColumns} onChange={(config) => { setDraft({ ...draft, config }); previewColumn.reset(); }} />
                    : draft.type === "native_integration"
                      ? <NativeTableIntegrationEditor draft={draft} columns={dataColumns} onChange={(next) => { setDraft(next); previewColumn.reset(); }} />
                      : <CustomTableWaterfallEditor draft={draft} columns={dataColumns} onChange={(next) => { setDraft(next); previewColumn.reset(); }} />}
                {previewSpec && (
                  <Card title="Preview">
                    <Button type="button" size="sm" variant="outline" disabled={!totalRows || saveDisabled} onClick={() => previewColumn.mutate(previewSpec)}>
                      {previewColumn.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Test first matching row
                    </Button>
                    {currentPreview && previewColumn.data?.result && (
                      <pre role="status" className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-2 text-xs">
                        {previewColumn.data.result.error ?? JSON.stringify(previewColumn.data.result.value, null, 2)}
                      </pre>
                    )}
                  </Card>
                )}
                {(currentPreview || previewColumn.variables?.validate_only) && previewColumn.error && (
                  <p role="alert" className="text-xs text-destructive">{previewColumn.error.message}</p>
                )}
              </>
            )}

            {draft.type === "automation" && <AutomationColumnEditor draft={draft} onChange={setDraft} columns={dataColumns} />}

            {draft.type === "signal" && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Column name</span>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
                </label>
                <Card title="Signal types">
                  <p className="-mt-1 text-xs text-muted-foreground">None ticked = every type.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(SIGNAL_TYPES).map(([k, l]) => {
                      const on = draft.types.includes(k);
                      return (
                        <button key={k} type="button" onClick={() => setDraft({ ...draft, types: on ? draft.types.filter((x) => x !== k) : [...draft.types, k] })}
                          className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted")}>{l}</button>
                      );
                    })}
                  </div>
                </Card>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Look back</span>
                  <Select value={String(draft.sinceDays)} onValueChange={(v) => setDraft({ ...draft, sinceDays: Number(v) })}>
                    <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>{[[30, "30 days"], [90, "3 months"], [180, "6 months"], [365, "1 year"], [730, "2 years"]].map(([d, l]) => <SelectItem key={d} value={String(d)}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                </label>
                <Card title="Match companies by">
                  {([["domain", "Company domain"], ["company", "Company name (exact)"]] as const).map(([k, l]) => (
                    <div key={k} className="grid grid-cols-[150px_1fr] items-center gap-2">
                      <span className="text-sm text-muted-foreground">{l}</span>
                      <Select value={draft.inputs[k] || "__none"} onValueChange={(v) => setDraft({ ...draft, inputs: { ...draft.inputs, [k]: v === "__none" ? undefined : v } })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none">Not mapped</SelectItem>
                          {dataColumns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">The domain is tried first. Names only match exactly, so a similarly named company is never credited with someone else's news.</p>
                </Card>
                <Card title="Re-check">
                  <div className="flex flex-wrap gap-1.5">
                    {SIGNAL_SCHEDULES.map((o) => {
                      const on = draft.schedule === o.id;
                      return (
                        <button key={o.id} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, schedule: o.id })}
                          className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted")}>{o.label}</button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {draft.schedule === "off"
                      ? "Runs only when you press run."
                      : <>Checks all {totalRows ? nf.format(totalRows) : ""} rows {SIGNAL_SCHEDULES.find((o) => o.id === draft.schedule)?.label.toLowerCase()}, including rows added later. Rows with a signal they didn't have last time get a <span className="rounded-full bg-teal-500/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">New</span> tag you can filter on.</>}
                    {" "}Free: no credits per check.
                  </p>
                </Card>
              </>
            )}

            {draft.type === "agent" && (
              <>
                {agent ? (
                  <Card title="Agent" right={<button type="button" onClick={() => setBuilderAgentId(agent.id)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Edit agent <Pencil className="h-3 w-3" /></button>}>
                    <p className="-mt-1 text-sm text-muted-foreground">{agent.description || "Saved agent"} · v{agent.version}</p>
                    <p className="text-xs text-muted-foreground">Edits to the agent apply here automatically.</p>
                    {agent.outputs.length > 0 && (
                      <div className="flex flex-wrap gap-1">{agent.outputs.map((o) => <span key={o.name} className="rounded-full border px-2 py-0.5 text-xs">{o.name}</span>)}</div>
                    )}
                  </Card>
                ) : <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Column name</span>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
                </label>
                {agent && (
                  <Card title="Inputs">
                    <p className="-mt-1 text-xs text-muted-foreground">Which column feeds each input of the agent.</p>
                    {agent.inputs.map((i) => (
                      <div key={i.name} className="grid grid-cols-[120px_1fr] items-center gap-2">
                        <span className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">{draft.inputMap[i.name] ? <Check className="h-3 w-3 shrink-0 text-emerald-600" /> : <span className="w-3" />}{i.name}</span>
                        <Select value={draft.inputMap[i.name] || "__none"} onValueChange={(v) => setDraft({ ...draft, inputMap: { ...draft.inputMap, [i.name]: v === "__none" ? "" : v } })}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none">Not mapped</SelectItem>
                            {dataColumns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </Card>
                )}
                {agent && agent.outputs.length > 1 && (
                  <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <span><span className="block text-sm font-medium">Add each output as its own column</span><span className="block text-xs text-muted-foreground">{agent.outputs.map((o) => o.name).join(", ")}</span></span>
                    <Switch checked={draft.split} onCheckedChange={(split) => setDraft({ ...draft, split })} aria-label="Add each output as its own column" />
                  </label>
                )}
              </>
            )}

            {draft.type === "waterfall" && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Column name</span>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
                </label>
                <Card title="Providers" right={<span className="text-xs text-muted-foreground">{configured}/{draft.providers.length} ready</span>}>
                  <WaterfallPresetPicker key={draft.kind} kind={draft.kind} currentProviders={draft.providers.filter((provider) => provider.on).map((provider) => provider.id)}
                    onApply={(order) => setDraft({
                      ...draft,
                      providers: [
                        ...order.map((id) => ({ id, on: true })),
                        ...draft.providers.filter((provider) => !order.includes(provider.id)).map((provider) => ({ ...provider, on: false })),
                      ],
                    })} />
                  <p className="-mt-1 text-xs text-muted-foreground">Tried top to bottom. The first one that finds a {draft.kind === "email" ? "work email" : "mobile number"} wins and the rest are skipped.</p>
                  {provLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  {draft.providers.map((p, i) => (
                    <div key={p.id} className={cn("relative flex items-center gap-2.5 rounded-lg border bg-background px-2.5 py-2 shadow-sm transition", !p.on && "opacity-50")}>
                      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                      <CompanyLogo domain={PROVIDER_DOMAIN[p.id]} name={PROVIDER_LABEL[p.id] ?? p.id} size={22} className="rounded-md" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium">{PROVIDER_LABEL[p.id] ?? p.id}</span>
                        {providers && hasKey(p.id) && <ProviderCredits provider={p.id} variant="text" />}
                      </span>
                      {providers && !hasKey(p.id) && <span className="rounded-full bg-destructive/10 px-1.5 py-px text-[10.5px] font-medium text-destructive">No key</span>}
                      <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Move ${p.id} up`} onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Move ${p.id} down`} onClick={() => move(i, 1)} disabled={i === draft.providers.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
                      <Switch checked={p.on} aria-label={`Use ${p.id}`} onCheckedChange={(on) => setDraft({ ...draft, providers: draft.providers.map((x) => (x.id === p.id ? { ...x, on } : x)) })} />
                    </div>
                  ))}
                </Card>
                <Card title="Column mapping">
                  <p className="-mt-1 text-xs text-muted-foreground">Which columns the providers read. A name plus a company domain, or a LinkedIn URL, is enough.</p>
                  {INPUTS.map((i) => (
                    <div key={i.key} className="grid grid-cols-[120px_1fr] items-center gap-2">
                      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{draft.inputs[i.key] ? <Check className="h-3 w-3 text-emerald-600" /> : <span className="w-3" />}{i.label}</span>
                      <Select value={draft.inputs[i.key] || "__none"} onValueChange={(v) => setDraft({ ...draft, inputs: { ...draft.inputs, [i.key]: v === "__none" ? "" : v } })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none">None</SelectItem>
                          {dataColumns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </Card>
                <Card title="Also fill columns">
                  <p className="-mt-1 text-xs text-muted-foreground">Providers return more than the {draft.kind === "email" ? "email" : "number"}. Everything is kept on the cell; pick what should also get its own column.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {WATERFALL_FIELDS.filter((f) => !f.only || f.only === draft.kind).map((f) => {
                      const on = draft.fields.includes(f.name);
                      return (
                        <button key={f.name} type="button" aria-pressed={on}
                          onClick={() => setDraft({ ...draft, fields: on ? draft.fields.filter((x) => x !== f.name) : [...draft.fields, f.name] })}
                          className={cn("rounded-full border px-2.5 py-1 text-xs transition", on ? "border-primary bg-primary/[0.06] text-foreground" : "text-muted-foreground hover:bg-muted/50")}>
                          {on && <Check className="mr-1 inline h-3 w-3" />}{f.name}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">Filled from the provider that found the {draft.kind === "email" ? "email" : "number"}, when it has them.</p>
                </Card>
                <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm shadow-sm">
                  <span><span className="font-medium">Run on new rows</span><span className="block text-xs text-muted-foreground">Fills rows added to this table later, within 5 minutes.</span></span>
                  <Switch checked={!!draft.autoRun} onCheckedChange={(autoRun) => setDraft({ ...draft, autoRun })} aria-label="Run on new rows" />
                </label>
              </>
            )}
            {(draft.type === "agent" || (draft.type === "ai" && aiTab === "configure")) && (
              <Card title="Re-check">
                <div className="flex flex-wrap gap-1.5">
                  {SIGNAL_SCHEDULES.filter((o) => o.id !== "daily").map((o) => {
                    const on = (draft.schedule ?? "off") === o.id;
                    return (
                      <button key={o.id} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, schedule: o.id })}
                        className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted")}>{o.label}</button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  {(draft.schedule ?? "off") === "off"
                    ? "Runs only when you press run, or on new rows when auto-run is on."
                    : <>Re-asks every row {SIGNAL_SCHEDULES.find((o) => o.id === draft.schedule)?.label.toLowerCase()}, including rows added later. Rows whose answer changed get a <span className="rounded-full bg-teal-500/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">New</span> tag you can filter on. Each check costs a run of every row{totalRows ? ` (${nf.format(totalRows)} now)` : ""}.</>}
                </p>
              </Card>
            )}
            {canSchedule && <Card title="Schedule">
              <Select value={schedule} onValueChange={(value: typeof schedule) => setSchedule(value)}>
                <SelectTrigger aria-label="Column schedule"><SelectValue /></SelectTrigger>
                <SelectContent>{TABLE_REFRESH_SCHEDULES.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
              </Select>
              {schedule !== "off" && <p className="text-xs text-muted-foreground">Runs on all matching rows at the selected interval.</p>}
            </Card>}
            {canWatchInputs && !(draft.type === "ai" && aiTab === "generate") && dataColumns.length > 0 && (
              <details className="rounded-xl border p-3 shadow-sm" open={rerunKeys.length ? true : undefined}>
                <summary className="cursor-pointer text-sm font-medium">Run when inputs change{rerunKeys.length > 0 ? ` (${rerunKeys.length})` : ""}</summary>
                <p className="my-2 text-xs text-muted-foreground">Select the columns whose changes should rerun this action for that row.</p>
                <div className="max-h-44 space-y-1 overflow-y-auto">
                  {dataColumns.map((column) => (
                    <label className="flex items-center gap-2 text-sm" key={column.id}>
                      <input type="checkbox" className="accent-primary" checked={rerunKeys.includes(column.key)}
                        onChange={(event) => setRerunKeys((keys) => event.target.checked ? [...keys, column.key] : keys.filter((key) => key !== column.key))} />
                      <span className="truncate">{column.name}</span>
                    </label>
                  ))}
                </div>
              </details>
            )}
            {!formula && !(draft.type === "ai" && aiTab === "generate") && (
              <RunRulesCard rules={rules} onChange={setRules} columns={dataColumns}
                {...(showAutoRun ? { autoRun: autoRunAny, onAutoRun: setAutoRunAny } : {})} />
            )}
            {problems.length > 0 && !(draft.type === "ai" && aiTab === "generate") && problems.map((p) => <p key={p} className="text-sm text-amber-600 dark:text-amber-500">{p}</p>)}
          </div>

          <div className="flex items-center gap-2 border-t p-2.5">
            {editing && onDelete && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => onDelete(editing)}>Delete</Button>}
            {draft.type === "ai" && editing && <Button variant="ghost" size="sm" onClick={saveAsAgent} disabled={saveAgent.isPending || problems.length > 0} title="Reuse this column's prompt in other tables">Save as agent</Button>}
            <span className="flex-1 text-xs text-muted-foreground">{draft.type === "formula" ? "Recalculates when referenced cells change" : draft.type === "cross_table" ? (routing ? "Writes to the destination table when run" : "Reads records from the selected table") : draft.type === "http_request" ? "1 request per matching row" : draft.type === "native_integration" ? (isNativeTableWriteAction(draft.action) ? "Writes to the connected account when run" : "Looks up a value for each matching row") : draft.type === "custom_waterfall" ? "Stops at the first result" : draft.type === "automation" ? "Free: starts one automation run per row" : draft.type === "waterfall" ? "Each provider charges its own credits per lookup" : draft.type === "signal" ? "Free: a lookup in the signal library" : draft.type === "investors" ? "Oxylabs pages + 1-2 model calls / row" : draft.type === "people" ? "Searching is free. Email and phone use provider credits" : !onApi ? "Runs on your own agent, no credits" : draft.type === "agent" ? (agent?.use_case === "web" ? "~1 web search + 1 call / row" : "~1 model call / row") : draft.useCase === "web" ? "~1 web search + 1 call / row" : "~1 model call / row"}</span>
            <div className="flex">
              <Button variant="cta" size="sm" className={cn(!formula && "rounded-r-none")} disabled={saveDisabled} onClick={() => save(manualSave ? null : { scope: "all", ...(formula ? {} : { rowLimit: 10 }) })}>
                {(saving || preparePeople.isPending) && <Loader2 className="h-4 w-4 animate-spin" />} {manualSave || formula ? "Save" : "Save and run 10 rows"}
              </Button>
              {!formula && <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="cta" size="sm" className="rounded-l-none border-l border-black/10 px-2" disabled={saveDisabled} aria-label="More save options"><ChevronDown className="h-4 w-4" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {manualSave ? (
                    <>
                      <DropdownMenuItem disabled={!totalRows} onClick={() => save({ scope: "empty", rowLimit: 1 })}>Save and run 1 empty row</DropdownMenuItem>
                      <DropdownMenuItem disabled={!totalRows} onClick={() => save({ scope: "empty" })}>Save and run empty rows</DropdownMenuItem>
                    </>
                  ) : (
                    <>
                      <DropdownMenuItem onClick={() => save({ scope: "all", rowLimit: 10 })}>Save and run first 10 rows</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => save({ scope: "empty" })}>Save and run all {totalRows ? nf.format(totalRows) : ""} empty rows</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => save(null)}>Save and don't run</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>}
            </div>
          </div>
        </>
      )}
      {/* The research-agent builder opens over the table, so editing an agent never leaves it. */}
      <AgentBuilderSheet open={!!builderAgentId} onOpenChange={(o) => { if (!o) setBuilderAgentId(null); }} agentId={builderAgentId ?? undefined}
        onCloseAutoFocus={(event) => {
          const trigger = agentEditTrigger.current;
          agentEditTrigger.current = null;
          if (trigger?.isConnected) {
            event.preventDefault();
            trigger.focus();
          }
        }} />
    </aside>
  );
}
