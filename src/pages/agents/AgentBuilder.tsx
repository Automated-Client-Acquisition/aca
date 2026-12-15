import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ChevronRight, ExternalLink, Loader2, Play, Plus, Trash2, Wand2, X } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Card, PromptBox } from "@/components/data-table/EnrichmentPanel";
import { useDataTable, useDataTables, type ListColumn } from "@/hooks/useDataTables";
import {
  AGENT_MODELS, EMPTY_AGENT, guessInputMap, useAgentUsage, useAiAgent, useArchiveAgent, useDraftAgent, useSaveAgent, useTestAgent,
  type AgentDraft, type AgentTestResult, type AgentUseCase, type AiAgent,
} from "@/hooks/useAiAgents";
import { useAgentEngine, type TaskStatus } from "@/hooks/useAgentEngine";
import { AgentMark, AgentWait, RunsOnYourAgent } from "@/components/agents/YourAgent";
import { EmptyState } from "@/components/EmptyState";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { AGENT_KIND } from "@/pages/agents/agentKinds";

const USE_CASES: Array<{ id: AgentUseCase; label: string; d: string }> = [
  { id: "web", label: "Web research", d: "Searches the web for each row" },
  { id: "content", label: "Write or answer", d: "Uses only the inputs, no search" },
  { id: "classify", label: "Classify", d: "Picks one of your categories" },
];

/** Fake columns so the "/" picker can offer the agent's own inputs. */
const asColumns = (names: string[]) => names.map((n) => ({ id: n, key: n, name: n, type: "text" }) as unknown as ListColumn);

/** The parts of a good agent prompt (Clay's "a prompt is a contract"); the drafter writes them, the checklist shows what is missing. */
const CONTRACT: Array<{ part: string; hint: string }> = [
  { part: "Context", hint: "what each row gives you, with the inputs" },
  { part: "Goal", hint: "one sentence on what to find" },
  { part: "Where to look", hint: "the sources to check, in order" },
  { part: "Steps", hint: "numbered steps" },
  { part: "Check", hint: "how to confirm it is the right company or person" },
  { part: "Return", hint: "each output field and what goes in it" },
  { part: "If not found", hint: "when to return nothing instead of guessing" },
];
const hasPart = (text: string, part: string) => new RegExp(`^\\s*${part.replace(/ /g, "\\s+")}\\s*:`, "im").test(text);

function ContractChecklist({ text, onAdd }: { text: string; onAdd: (part: string) => void }) {
  const parts = CONTRACT.map((c) => ({ ...c, ok: hasPart(text, c.part) }));
  const done = parts.filter((p) => p.ok).length;
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">A good agent prompt reads like a contract. {done === parts.length ? "All seven parts are there." : `${done} of ${parts.length} parts. Click one to add it.`}</p>
      <div className="flex flex-wrap gap-1.5">
        {parts.map((p) => (
          <button key={p.part} type="button" title={p.hint} disabled={p.ok} onClick={() => onAdd(p.part)}
            className={cn("flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs", p.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "border-dashed text-muted-foreground hover:border-foreground/40 hover:text-foreground")}>
            {p.ok ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}{p.part}
          </button>
        ))}
      </div>
    </div>
  );
}

function ResultCard({ r, outputs }: { r: AgentTestResult; outputs: string[] }) {
  const [open, setOpen] = useState(false);
  const why = !!(r.notes || r.sources.length);
  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs", r.status === "error" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>
          {r.status === "found" ? "Returned" : r.status === "error" ? "Error" : "No result"}
        </span>
        {r.ms != null && <span className="text-xs tabular-nums text-muted-foreground">{(r.ms / 1000).toFixed(1)}s</span>}
      </div>
      {r.status === "error" && <p className="text-destructive">{r.error}</p>}
      {r.fields ? (
        <dl className="space-y-1">
          {outputs.map((o) => (
            <div key={o} className="grid grid-cols-[110px_1fr] gap-2">
              <dt className="truncate text-xs text-muted-foreground">{o}</dt>
              <dd className="break-words">{r.fields?.[o] == null ? <span className="text-muted-foreground/60">empty</span> : String(r.fields[o])}</dd>
            </div>
          ))}
        </dl>
      ) : r.status === "found" ? <p className="break-words">{r.value}</p> : null}
      {(why || r.by) && (
        <div className="mt-2 border-t pt-1.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {why && (
              <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-0.5 hover:text-foreground">
                <ChevronRight className={cn("h-3 w-3 transition-transform", open && "rotate-90")} /> Notes and sources
              </button>
            )}
            <span className="flex-1" />
            {r.by && <span className="flex min-w-0 items-center gap-1"><AgentMark label={r.by} size={12} /><span className="truncate">{r.by}</span></span>}
          </div>
          {open && (
            <div className="mt-1.5 space-y-1.5">
              {r.notes && <p className="whitespace-pre-wrap text-xs">{r.notes}</p>}
              {!!r.sources.length && (
                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                  {r.sources.slice(0, 6).map((u) => (
                    <a key={u} href={u} target="_blank" rel="noreferrer noopener" className="max-w-[220px] truncate text-xs text-muted-foreground underline-offset-2 hover:underline">{u.replace(/^https?:\/\/(www\.)?/, "")}</a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Agent builder (Clay's Claygent Builder): describe it → your agent drafts it → tweak the contract,
 * inputs and outputs → test on real rows → save. It runs on the org's own agent (Claude Code, Codex
 * or Grok on its subscription) unless the org opted into its OpenRouter key.
 * Tables that use the agent read it live, so saving changes them all.
 *
 * The panel is reusable: the /ai-agents/:id page hosts it, and so does AgentBuilderSheet, which opens
 * it over a workflow step or a table column so building an agent never leaves the screen.
 */
export function AgentBuilderPanel({ agentId, initialRequest = "", onSaved, onArchived, onClose }: {
  agentId?: string;
  initialRequest?: string;
  /** Called after every save, with the saved agent and whether it was just created. */
  onSaved?: (agent: AiAgent, created: boolean) => void;
  onArchived?: () => void;
  /** Set when the panel is embedded (a sheet): shows a close button instead of the page breadcrumb. */
  onClose?: () => void;
}) {
  // A panel that creates an agent keeps editing it afterwards (a sheet doesn't navigate).
  const [createdId, setCreatedId] = useState<string | undefined>(undefined);
  useEffect(() => { setCreatedId(undefined); }, [agentId]);
  const id = agentId ?? createdId;
  const embedded = !!onClose;
  const isNew = !id;
  const { data: saved, isLoading } = useAiAgent(id);
  const { data: usage } = useAgentUsage();
  const save = useSaveAgent();
  const archive = useArchiveAgent();
  const draftAgent = useDraftAgent();
  const test = useTestAgent();
  const { data: tables } = useDataTables();
  const { data: engineInfo } = useAgentEngine();
  const onApi = engineInfo?.engine === "api";

  const [draft, setDraft] = useState<AgentDraft>(EMPTY_AGENT);
  const [dirty, setDirty] = useState(false);
  const [request, setRequest] = useState(initialRequest);
  const [catInput, setCatInput] = useState("");
  const [testTable, setTestTable] = useState<string>("");
  const [inputMap, setInputMap] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"table" | "typed">("table");
  const [typed, setTyped] = useState<Array<Record<string, string>>>([{}]);
  const [results, setResults] = useState<AgentTestResult[] | null>(null);
  const [testLimit, setTestLimit] = useState(3);
  const [draftStatus, setDraftStatus] = useState<TaskStatus | null>(null);
  const [testStatus, setTestStatus] = useState<TaskStatus | null>(null);
  const { data: tableData } = useDataTable(testTable || undefined);
  const tableColumns = useMemo(() => tableData?.columns ?? [], [tableData?.columns]);

  useEffect(() => { if (saved) { setDraft(saved); setDirty(false); } }, [saved]);
  useEffect(() => { if (!testTable && tables?.length) setTestTable(tables[0].id); }, [tables, testTable]);
  useEffect(() => { setInputMap(guessInputMap(draft.inputs, tableColumns)); }, [tableColumns, draft.inputs]);

  const set = (patch: Partial<AgentDraft>) => { setDraft((d) => ({ ...d, ...patch })); setDirty(true); };
  const inputNames = draft.inputs.map((i) => i.name).filter(Boolean);
  const outputNames = draft.outputs.map((o) => o.name).filter(Boolean);
  const where = (id && usage?.[id]) || [];

  const problems: string[] = [];
  if (!draft.instructions.trim()) problems.push("Write the instructions.");
  if (!inputNames.length) problems.push("Add at least one input.");
  else if (!inputNames.some((n) => draft.instructions.toLowerCase().includes(`{{${n.toLowerCase()}}}`))) problems.push("Reference an input in the instructions with /.");
  if (draft.use_case === "classify" && draft.categories.length < 2) problems.push("Add at least two categories.");
  if (draft.use_case !== "classify" && !outputNames.length) problems.push("Add at least one output field.");

  // Once there are instructions, the box changes the agent instead of starting over.
  const refining = !!draft.instructions.trim();
  const generate = () => {
    if (!request.trim()) return;
    setDraftStatus(null);
    const current = refining ? { name: draft.name, description: draft.description, use_case: draft.use_case, instructions: draft.instructions, inputs: draft.inputs, outputs: draft.outputs, categories: draft.categories } : null;
    draftAgent.mutate({ request, listId: testTable || null, current, onStatus: setDraftStatus }, {
      onSuccess: (d) => {
        setDraft((cur) => ({ ...cur, ...d, model: d.use_case === "web" && !refining ? AGENT_MODELS[0].id : cur.model }));
        setDirty(true); setResults(null);
        if (refining) setRequest("");
      },
      onSettled: () => setDraftStatus(null),
    });
  };

  const addPart = (part: string) => set({ instructions: `${draft.instructions.replace(/\s*$/, "")}${draft.instructions.trim() ? "\n" : ""}${part}: ` });

  const runTest = () => {
    setResults(null);
    setTestStatus(null);
    const opts = { onSuccess: setResults, onSettled: () => setTestStatus(null) };
    if (mode === "typed") test.mutate({ agent: draft, inputsList: typed.filter((t) => Object.values(t).some((v) => v?.trim())), onStatus: setTestStatus }, opts);
    else test.mutate({ agent: draft, listId: testTable, inputMap, limit: testLimit, onStatus: setTestStatus }, opts);
  };
  const returned = results?.filter((r) => r.status === "found").length ?? 0;

  const doSave = () => save.mutate({ id, draft }, {
    onSuccess: (a) => {
      setDirty(false);
      toast.success(isNew ? (embedded ? `Saved "${a.name}"` : "Agent saved. Add it to a table from Add column → Enrichment… → Your agents.") : where.length ? `Saved. ${where.length} ${where.length === 1 ? "column uses" : "columns use"} this agent and will run the new version.` : "Saved");
      if (isNew) setCreatedId(a.id);
      onSaved?.(a, isNew);
    },
  });

  return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
          {embedded ? (
            <span className="flex shrink-0 items-center gap-2 px-2 py-1 text-sm text-muted-foreground"><GlyphTile glyph={CONCEPTS.aiAgents.glyph} tone={CONCEPTS.aiAgents.tone} size="xs" variant="soft" /><span className="hidden sm:inline">Research agent</span></span>
          ) : (
            <>
              <SidebarTrigger className="h-8 w-8 text-muted-foreground" />
              <Link to="/ai-agents" aria-label="Agents" className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"><GlyphTile glyph={CONCEPTS.aiAgents.glyph} tone={CONCEPTS.aiAgents.tone} size="xs" variant="soft" /><span className="hidden sm:inline">Agents</span></Link>
            </>
          )}
          <span className="text-muted-foreground/50">/</span>
          <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} className="h-8 min-w-0 max-w-72 flex-1 border-transparent bg-transparent px-2 text-sm font-medium shadow-none hover:border-input focus-visible:border-input" aria-label="Agent name" />
          {!isNew && saved && <span className="text-xs text-muted-foreground">v{saved.version}</span>}
          <span className="hidden flex-1 sm:block" />
          {!isNew && !embedded && <Button variant="ghost" size="sm" className="h-8 text-destructive" aria-label="Archive agent" onClick={() => archive.mutate(id!, { onSuccess: () => onArchived?.() })}><Trash2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Archive</span></Button>}
          <Button variant="cta" size="sm" className="h-8" onClick={doSave} disabled={save.isPending || problems.length > 0 || (!dirty && !isNew)}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {isNew ? "Save agent" : dirty ? "Save changes" : "Saved"}
          </Button>
          {embedded && <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button>}
        </div>

        {isLoading ? <div className="grid flex-1 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
          <div className="min-h-0 flex-1 overflow-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:overflow-hidden">
            {/* Configure */}
            <div className="space-y-4 p-4 lg:min-h-0 lg:overflow-auto lg:border-r">
              <Card title={refining ? "Change it" : "Describe it"}>
                <p className="-mt-1 text-sm text-muted-foreground">
                  {refining ? (
                    <>Describe what to change. <strong className="font-medium text-foreground">Apply change</strong> rewrites the draft. Review it, then click <strong className="font-medium text-foreground">{isNew ? "Save agent" : "Save changes"}</strong> to keep the update.</>
                  ) : "Say what it should find. Your agent writes the inputs, instructions and output fields; you edit from there."}
                </p>
                <PromptBox value={request} onChange={setRequest} columns={asColumns(tableColumns.map((c) => c.name))} rows={refining ? 2 : 3} onSubmit={generate} label={refining ? "What should change?" : "What should the agent find?"}
                  placeholder={refining ? "E.g. Also return the CEO's name, and skip companies with fewer than 10 people" : "E.g. Find the company's pricing page and whether they show prices publicly, with the cheapest plan"} />
                <Button variant="outline" size="sm" onClick={generate} disabled={!request.trim() || draftAgent.isPending}>
                  {draftAgent.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} {refining ? "Apply change" : "Generate agent"}
                </Button>
                {draftAgent.isPending && <AgentWait status={draftStatus} working="is drafting it" />}
              </Card>

              <div className="grid gap-3 sm:grid-cols-3">
                {USE_CASES.map((u) => {
                  const k = AGENT_KIND[u.id];
                  const on = draft.use_case === u.id;
                  return (
                    <button key={u.id} type="button" onClick={() => set({ use_case: u.id })} aria-pressed={on}
                      className={cn("flex items-start gap-2.5 rounded-xl border p-3 text-left transition", on ? "border-primary bg-primary/[0.04] shadow-[0_0_0_3px_hsl(var(--primary)/0.08)]" : "border-border/70 bg-card hover:border-border hover:bg-muted/40")}>
                      <GlyphTile glyph={k.glyph} tone={k.tone} size="sm" variant="soft" className={cn("transition", !on && "opacity-80 saturate-50")} />
                      <span><span className="block text-sm font-medium">{u.label}</span><span className="block text-xs text-muted-foreground">{u.d}</span></span>
                    </button>
                  );
                })}
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Description</span>
                <Input value={draft.description ?? ""} onChange={(e) => set({ description: e.target.value })} placeholder="What it finds, in one line" className="h-9" />
              </label>

              <Card title="Inputs" right={<Button variant="ghost" size="sm" className="h-7" onClick={() => set({ inputs: [...draft.inputs, { name: "" }] })}><Plus className="h-3.5 w-3.5" /> Add</Button>}>
                <p className="-mt-1 text-xs text-muted-foreground">What each row gives the agent. When you add it to a table, each input is mapped to a column.</p>
                {draft.inputs.map((inp, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input value={inp.name} onChange={(e) => set({ inputs: draft.inputs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Company domain" className="h-8 w-44" aria-label="Input name" />
                    <Input value={inp.description ?? ""} onChange={(e) => set({ inputs: draft.inputs.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} placeholder="Description (optional)" className="h-8 flex-1" aria-label="Input description" />
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove input" onClick={() => set({ inputs: draft.inputs.filter((_, j) => j !== i) })}><X className="h-3.5 w-3.5" /></Button>
                  </div>
                ))}
              </Card>

              <Card title="Instructions">
                <PromptBox value={draft.instructions} onChange={(instructions) => set({ instructions })} columns={asColumns(inputNames)} rows={11} reference="input" label="Agent instructions"
                  placeholder={"Context: each row gives you /Company domain.\nGoal: find the pricing page and the cheapest plan.\nWhere to look: the company's own site first, then search.\nSteps:\n1. Open the domain and find the pricing page.\nCheck: the page belongs to the same company.\nReturn: the URL and the cheapest plan's monthly price.\nIf not found: return nothing, never guess."} />
                <ContractChecklist text={draft.instructions} onAdd={addPart} />
              </Card>

              {draft.use_case === "classify" ? (
                <Card title="Categories">
                  <div className="flex flex-wrap gap-1.5">
                    {draft.categories.map((c) => (
                      <span key={c} className="flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-sm">
                        {c}<button type="button" aria-label={`Remove ${c}`} className="rounded-full p-0.5 hover:bg-background" onClick={() => set({ categories: draft.categories.filter((x) => x !== c) })}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = catInput.trim(); if (v && !draft.categories.includes(v)) set({ categories: [...draft.categories, v] }); setCatInput(""); }}>
                    <Input value={catInput} onChange={(e) => setCatInput(e.target.value)} placeholder="Add a category" className="h-8" />
                    <Button type="submit" variant="outline" size="sm" className="h-8"><Plus className="h-3.5 w-3.5" /> Add</Button>
                  </form>
                </Card>
              ) : (
                <Card title="Outputs" right={<Button variant="ghost" size="sm" className="h-7" onClick={() => set({ outputs: [...draft.outputs, { name: "", type: "text" }] })}><Plus className="h-3.5 w-3.5" /> Add field</Button>}>
                  <p className="-mt-1 text-xs text-muted-foreground">Each field becomes its own column in the table. The first one shows in the agent's column.</p>
                  {draft.outputs.map((o, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input value={o.name} onChange={(e) => set({ outputs: draft.outputs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} placeholder="Field name" className="h-8 w-40" aria-label="Output name" />
                      <Select value={o.type ?? "text"} onValueChange={(type) => set({ outputs: draft.outputs.map((x, j) => (j === i ? { ...x, type: type as "text" } : x)) })}>
                        <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                        <SelectContent>{["text", "url", "email", "number", "boolean"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                      </Select>
                      <Input value={o.description ?? ""} onChange={(e) => set({ outputs: draft.outputs.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} placeholder="What goes in it" className="h-8 flex-1" aria-label="Output description" />
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove field" onClick={() => set({ outputs: draft.outputs.filter((_, j) => j !== i) })}><X className="h-3.5 w-3.5" /></Button>
                    </div>
                  ))}
                </Card>
              )}

              {onApi && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Model (OpenRouter)</span>
                    <Select value={draft.model} onValueChange={(model) => set({ model })}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>{AGENT_MODELS.map((m) => <SelectItem key={m.id} value={m.id}>{m.label} <span className="text-muted-foreground">· {m.hint}</span></SelectItem>)}</SelectContent>
                    </Select>
                  </label>
                  {draft.use_case === "web" && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-muted-foreground">Search results to read</span>
                      <Select value={String(draft.max_results)} onValueChange={(v) => set({ max_results: Number(v) })}>
                        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>{[3, 5, 8, 10].map((n) => <SelectItem key={n} value={String(n)}>{n} results</SelectItem>)}</SelectContent>
                      </Select>
                    </label>
                  )}
                </div>
              )}
              {problems.length > 0 && <div className="space-y-0.5">{problems.map((p) => <p key={p} className="text-sm text-amber-600 dark:text-amber-500">{p}</p>)}</div>}

              {where.length > 0 && (
                <Card title={`Used in ${where.length} ${where.length === 1 ? "column" : "columns"}`}>
                  {where.map((w) => (
                    <Link key={`${w.list_id}-${w.column_name}`} to={`/tables/${w.list_id}`} className="flex items-center gap-2 text-sm hover:underline">
                      <span className="truncate">{w.list_name}</span><span className="text-muted-foreground">· {w.column_name}</span><ExternalLink className="h-3 w-3 text-muted-foreground" />
                    </Link>
                  ))}
                </Card>
              )}
            </div>

            {/* Test */}
            <div className="border-t lg:min-h-0 lg:overflow-auto lg:border-t-0">
              <div className="space-y-3 border-b p-4">
                <RunsOnYourAgent />
                <div className="space-y-2 border-t pt-3">
                  <h3 className="font-semibold">Preview agent output</h3>
                  <p className="text-xs text-muted-foreground">Try your current instructions before running the column. This preview leaves table cells unchanged.</p>
                  <div className="inline-flex max-w-full flex-wrap rounded-md border p-0.5 text-xs" role="group" aria-label="Preview input source">
                    {(["table", "typed"] as const).map((m) => (
                      <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setResults(null); }} className={cn("rounded px-2 py-1", mode === m ? "bg-muted font-medium" : "text-muted-foreground")}>{m === "table" ? "Use table rows" : "Enter sample values"}</button>
                    ))}
                  </div>
                </div>
                {mode === "table" ? (
                  <>
                    <div className="flex gap-2">
                      <Select value={testTable} onValueChange={(v) => { setTestTable(v); setResults(null); }}>
                        <SelectTrigger className="h-8 min-w-0 flex-1" aria-label="Source table"><SelectValue placeholder="Choose a source table" /></SelectTrigger>
                        <SelectContent>{(tables ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                      </Select>
                      <Select value={String(testLimit)} onValueChange={(v) => setTestLimit(Number(v))}>
                        <SelectTrigger className="h-8 w-[92px]" aria-label="Maximum rows to preview"><SelectValue /></SelectTrigger>
                        <SelectContent>{[3, 5, 10].map((n) => <SelectItem key={n} value={String(n)}>{n} rows</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    {inputNames.length > 0 && (
                      <fieldset className="min-w-0 space-y-2 rounded-md border px-2.5 pb-2.5">
                        <legend className="px-1 text-xs font-medium">Match agent inputs to table columns</legend>
                        <p className="text-xs text-muted-foreground">Choose the column that supplies each input. A blank input can lead to an unclear answer.</p>
                        {inputNames.map((n) => (
                          <div key={n} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-2">
                            <span className="break-words text-sm text-muted-foreground">{n}</span>
                            <Select value={inputMap[n] || "__none"} onValueChange={(v) => setInputMap((m) => ({ ...m, [n]: v === "__none" ? "" : v }))}>
                              <SelectTrigger className="h-8 min-w-0" aria-label={`Source column for ${n}`}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none">Leave blank</SelectItem>
                                {tableColumns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        ))}
                      </fieldset>
                    )}
                  </>
                ) : (
                  <div className="space-y-2">
                    {typed.map((t, i) => (
                      <div key={i} className="space-y-1 rounded-md border p-2">
                        {inputNames.map((n) => (
                          <label key={n} className="block space-y-1">
                            <span className="text-xs text-muted-foreground">{n}</span>
                            <Input value={t[n] ?? ""} className="h-8" onChange={(e) => setTyped((all) => all.map((x, j) => (j === i ? { ...x, [n]: e.target.value } : x)))} />
                          </label>
                        ))}
                      </div>
                    ))}
                    {typed.length < 10 && <Button variant="ghost" size="sm" className="h-7" onClick={() => setTyped((a) => [...a, {}])}><Plus className="h-3.5 w-3.5" /> Another test case</Button>}
                  </div>
                )}
                <Button variant="outline" className="w-full" onClick={runTest} disabled={test.isPending || problems.length > 0 || (mode === "table" ? !tableData : !typed.some((t) => inputNames.some((n) => t[n]?.trim())))}>
                  {test.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  {test.isPending ? (testStatus?.phase === "waiting" ? "Preview queued…" : testStatus?.phase === "working" || onApi ? "Running preview…" : "Starting preview…") : mode === "table" ? `Run preview on up to ${testLimit} rows` : "Run preview with sample values"}
                </Button>
              </div>
              <div className="space-y-2 p-4">
                {test.isPending && !onApi && <AgentWait status={testStatus} working="is researching" />}
                {!results && !test.isPending && (
                  <EmptyState concept="aiAgents" size="compact" title="Preview results" description="Returned values, notes and any sources will appear here." />
                )}
                {results && results.length > 0 && (
                  <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{returned} of {results.length} rows</span> returned a value. Review the answers and supporting notes below.</p>
                )}
                {results?.map((r) => <ResultCard key={r.row_id} r={r} outputs={draft.use_case === "classify" ? [] : outputNames} />)}
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

export default function AgentBuilder() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isNew = !id || id === "new";
  return (
    <AppLayout workspace disableScroll>
      <AgentBuilderPanel
        agentId={isNew ? undefined : id}
        initialRequest={params.get("q") ?? ""}
        onSaved={(a, created) => { if (created) navigate(`/ai-agents/${a.id}`, { replace: true }); }}
        onArchived={() => navigate("/ai-agents")}
      />
    </AppLayout>
  );
}
