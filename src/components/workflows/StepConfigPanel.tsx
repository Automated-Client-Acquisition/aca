/* eslint-disable @typescript-eslint/no-explicit-any -- step configs are free-form JSON validated by the workflow engine */
import { providerLabel, providersWith } from "@/lib/data-providers";
import { useRef, useState } from "react";
import { AlertTriangle, Braces, ExternalLink, Loader2, Play, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Link } from "react-router-dom";
import type { AiAgent } from "@/hooks/useAiAgents";
import { replyAgentOf, useSetReplyAgent, type OutreachTarget, type StepTestResult, type WfNode } from "@/hooks/useWorkflows";
import { AgentBuilderSheet } from "@/components/agents/AgentBuilderSheet";
import { ConversationAgentPicker } from "@/components/agents/ConversationAgentPicker";
import type { TaskStatus } from "@/hooks/useAgentEngine";
import { useAgentEngine } from "@/hooks/useAgentEngine";
import { AgentMark, AgentWait } from "@/components/agents/YourAgent";
import { SIGNAL_LABEL, STEP_META, TRIGGER_LABEL } from "@/components/workflows/steps";
import { CommentTriggerSettings } from "@/components/workflows/CommentTriggerSettings";
import { useUnipileAccounts, type UnipileAccount } from "@/hooks/useUnipileAccounts";
import { useEmailMailboxes } from "@/hooks/useEmailMailboxes";

type Vars = Array<{ group: string; label: string; token: string }>;

function AccountOption({ account, prefix }: { account: UnipileAccount; prefix?: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const label = account.display_name || account.username || account.unipile_account_id;
  const initials = label.slice(0, 2).toUpperCase();
  return (
    <span className="flex items-center gap-2 min-w-0">
      {account.avatar_url && !imgFailed ? (
        <img
          src={account.avatar_url}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-border"
        />
      ) : (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground">
          {initials}
        </span>
      )}
      <span className="truncate">{prefix ? `${prefix}${label}` : label}</span>
    </span>
  );
}

/** Input or textarea with an "Insert variable" menu that drops {{tokens}} at the cursor. */
function TemplateField({ value, onChange, vars, multiline, placeholder, label }: { value: string; onChange: (v: string) => void; vars: Vars; multiline?: boolean; placeholder?: string; label?: string }) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const insert = (token: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => { el?.focus(); const p = start + token.length; el?.setSelectionRange(p, p); });
  };
  const groups = [...new Set(vars.map((v) => v.group))];
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        {label && <span className="flex-1 text-xs font-medium text-muted-foreground">{label}</span>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"><Braces className="h-3 w-3" /> Insert variable</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-auto">
            {groups.map((g) => (
              <div key={g}>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{g}</DropdownMenuLabel>
                {vars.filter((v) => v.group === g).map((v) => <DropdownMenuItem key={v.token} onClick={() => insert(v.token)}>{v.label}</DropdownMenuItem>)}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {multiline
        ? <Textarea ref={ref} value={value} onChange={(e) => onChange(e.target.value)} rows={5} placeholder={placeholder} className="font-mono text-xs" />
        : <Input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-8 font-mono text-xs" />}
    </div>
  );
}

const CONTACT_FIELD_LABELS: Record<string, string> = {
  primary_email: "Email", primary_linkedin_url: "LinkedIn URL", first_name: "First name", last_name: "Last name", display_name: "Full name",
  job_title: "Job title", company: "Company", company_website: "Website", primary_phone: "Phone", city: "City", country: "Country",
};
const WATERFALL_INPUTS: Record<string, string> = { full_name: "Full name", first_name: "First name", last_name: "Last name", company_name: "Company", company_domain: "Domain", linkedin_url: "LinkedIn URL" };
const OPS: Record<string, string> = {
  not_empty: "is not empty", is_empty: "is empty", equals: "equals", not_equals: "does not equal", contains: "contains",
  not_contains: "does not contain", is_true: "is true / yes", is_false: "is false / no", gt: "is greater than", lt: "is less than",
};

export type StepTestProps = {
  sampleLabel: string | null;
  onPickSample: () => void;
  onRun: () => void;
  pending: boolean;
  result: StepTestResult | null;
  /** While an AI step test waits on the org's agent. */
  agentStatus?: TaskStatus | null;
};

const WRITE_HINT: Record<string, string> = {
  find_or_create_contact: "creates or finds a contact", update_contact: "changes the contact", add_to_list: "adds to a list", add_to_table: "inserts a row in a table",
  enroll_sequence: "enrolls in a sequence", enroll_campaign: "enrolls in an automation", slack: "posts to Slack", http: "calls a URL", delay: "waits",
  reply_to_comment: "replies on LinkedIn", send_dm: "sends a DM",
  linkedin_visit: "visits a LinkedIn profile", linkedin_like_post: "likes a LinkedIn post", linkedin_comment_post: "comments on a LinkedIn post",
  linkedin_connect: "sends a LinkedIn invite", linkedin_message: "sends a LinkedIn message",
  linkedin_accept_request: "accepts a LinkedIn connection request", linkedin_decline_request: "declines a LinkedIn connection request",
  send_email: "sends an email", instagram_dm: "sends an Instagram DM", whatsapp_message: "sends a WhatsApp message",
};

function StepTest({ node, t }: { node: WfNode; t: StepTestProps }) {
  const r = t.result;
  const write = node.type in WRITE_HINT;
  const ai = node.type === "ai" || node.type === "agent";
  const { data: engine } = useAgentEngine();
  const by = (r?.output as { by?: string } | null | undefined)?.by ?? null;
  return (
    <div className="space-y-2 border-t p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Test this step</span>
        <Button variant="outline" size="sm" className="h-7" onClick={t.sampleLabel ? t.onRun : t.onPickSample} disabled={t.pending}>
          {t.pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3 w-3 fill-current" />} Test
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t.sampleLabel ? <>On <button type="button" className="underline" onClick={t.onPickSample}>{t.sampleLabel}</button>, with earlier steps' test outputs.</> : "Pick a sample record to run this step on."}
        {write && ` This step ${WRITE_HINT[node.type]}, so the test only shows what it would do.`}
        {node.type === "waterfall" && " Enrichment spends credits."}
        {ai && (engine?.engine === "api" ? " Runs on your OpenRouter key." : " Runs on your own agent (Claude Code, Codex or Grok), not on credits.")}
      </p>
      {t.pending && ai && <AgentWait status={t.agentStatus ?? null} />}
      {r && (
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs">
            <span className={r.status === "failed" ? "text-destructive" : r.status === "skipped" ? "text-muted-foreground" : "text-emerald-600"}>{r.preview && r.status !== "failed" ? "Preview" : r.status}</span>
            {r.next && <span className={r.next === "yes" ? "text-emerald-600" : "text-rose-600"}>→ {r.next} branch</span>}
            {by && <span className="flex min-w-0 items-center gap-1 text-muted-foreground"><AgentMark label={by} size={12} /><span className="truncate">{by}</span></span>}
            <span className="ml-auto tabular-nums text-muted-foreground">{(r.ms / 1000).toFixed(1)}s</span>
          </div>
          {r.error && <p className="text-xs text-destructive">{r.error}</p>}
          {r.output != null && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/60 p-2 font-mono text-[11px]">{JSON.stringify(r.output, null, 2)}</pre>}
        </div>
      )}
    </div>
  );
}

/** "Who answers their replies" for a campaign or sequence step: writes the agent onto the campaign/sequence itself. */
function TargetReplyAgent({ kind, target }: { kind: "campaign" | "sequence"; target: OutreachTarget | undefined }) {
  const setAgent = useSetReplyAgent();
  if (!target) return null;
  const cur = replyAgentOf(target);
  return (
    <div className="space-y-1.5 border-t pt-3" id="reply-agent">
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Who answers their replies</span>
      <p className="text-xs text-muted-foreground">Set on the {kind === "campaign" ? "campaign" : "sequence"} "{target.name}", so it applies to everyone in it, not only this workflow.</p>
      <ConversationAgentPicker
        value={cur?.kind === "profile" ? cur.id : cur?.kind === "custom" ? "__custom" : null}
        extra={cur?.kind === "custom" ? { id: "__custom", label: `Custom agent set on the ${kind}`, d: "Configured in its own settings" } : undefined}
        disabled={setAgent.isPending}
        onChange={(id) => { if (id !== "__custom") setAgent.mutate({ kind, target, profileId: id }); }}
      />
    </div>
  );
}

export function StepConfigPanel({ node, onChange, onDelete, onClose, vars, agents, lists, tables, sequences, automations, webhookUrl, test, workflowId, workflowName }: {
  node: WfNode;
  onChange: (patch: Partial<WfNode>) => void;
  onDelete: () => void;
  onClose: () => void;
  vars: Vars;
  agents: AiAgent[];
  lists: Array<{ id: string; name: string }>;
  tables: Array<{ id: string; name: string }>;
  sequences: OutreachTarget[];
  automations: OutreachTarget[];
  webhookUrl: string;
  test?: StepTestProps;
  workflowId: string;
  workflowName: string;
}) {
  const { data: engineInfo } = useAgentEngine();
  const c = node.config ?? {};
  const set = (patch: Record<string, any>) => onChange({ config: { ...c, ...patch } });
  const needsUnipile = [
    "linkedin_visit", "linkedin_like_post", "linkedin_comment_post", "linkedin_if_open_profile", "linkedin_if_connected",
    "linkedin_connect", "linkedin_message", "linkedin_accept_request", "linkedin_decline_request",
    "send_email", "instagram_dm", "whatsapp_message",
  ].includes(node.type) || (node.type === "trigger" && c.trigger_type === "linkedin_connection_request");
  const unipileAccountsQ = useUnipileAccounts();
  const mailboxesQ = useEmailMailboxes();
  const unipileAccounts = needsUnipile
    ? (unipileAccountsQ.data?.accounts ?? []).filter((a) => a.status === "active" || (c.account_id && a.id === c.account_id))
    : [];
  const emailMailboxes = node.type === "send_email" ? (mailboxesQ.data ?? []) : [];
  const meta = STEP_META[node.type];
  const agent = agents.find((a) => a.id === c.agent_id);
  // The research-agent builder opens in a sheet over the editor: new (null id) or editing the picked agent.
  const [builder, setBuilder] = useState<{ id?: string } | null>(null);
  const pickAgent = (a: AiAgent) => onChange({ label: a.name, config: { ...c, agent_id: a.id, input_map: Object.fromEntries((a.inputs ?? []).map((i) => [i.name, c.input_map?.[i.name] ?? ""])) } });

  return (
    <aside className="flex w-[380px] max-w-full shrink-0 flex-col border-l bg-background">
      <div className="flex h-11 items-center gap-2 border-b px-3">
        <span className={`grid h-6 w-6 place-items-center rounded ${meta.tone}`}><meta.icon className="h-3.5 w-3.5" /></span>
        <span className="flex-1 truncate text-sm font-semibold">{meta.label}</span>
        {node.type !== "trigger" && <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" aria-label="Delete step" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /></Button>}
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <div className="flex-1 space-y-4 overflow-auto p-3">
        {node.type !== "trigger" && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Step name</span>
            <Input value={node.label} onChange={(e) => onChange({ label: e.target.value })} className="h-8" />
          </label>
        )}

        {node.type === "trigger" && (
          <>
            <div className="space-y-1.5">
              {Object.entries(TRIGGER_LABEL).map(([k, t]) => (
                <button key={k} type="button" onClick={() => set({ trigger_type: k })}
                  className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${c.trigger_type === k || (!c.trigger_type && k === "manual") ? "border-primary bg-primary/[0.04]" : "hover:bg-muted/50"}`}>
                  <t.icon className="h-4 w-4 text-muted-foreground" /> {t.label}
                </button>
              ))}
            </div>
            {c.trigger_type === "list_member_added" && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">List</span>
                <Select value={c.list_id ?? ""} onValueChange={(list_id) => set({ list_id })}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="Pick a list" /></SelectTrigger>
                  <SelectContent>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
                <span className="block text-xs text-muted-foreground">One run per contact added to the list after you publish. People already on it don't trigger a run.</span>
              </label>
            )}
            {c.trigger_type === "webhook" && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Webhook URL</span>
                <Input readOnly value={webhookUrl} className="h-8 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <span className="block text-xs text-muted-foreground">POST JSON here from your form, CRM or Zapier. Each request starts one run once the workflow is live; the body is available as {"{{trigger.<field>}}"}.</span>
                <TemplateField label="Sample fields (comma separated, for the variable picker)" value={c.sample_fields ?? "email, first_name, last_name, company"} onChange={(sample_fields) => set({ sample_fields })} vars={[]} />
              </div>
            )}
            {c.trigger_type === "signal" && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">Signal types (none ticked = all)</span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(SIGNAL_LABEL).map(([k, l]) => {
                    const on = (c.signal_types ?? []).includes(k);
                    return (
                      <button key={k} type="button" onClick={() => set({ signal_types: on ? c.signal_types.filter((x: string) => x !== k) : [...(c.signal_types ?? []), k] })}
                        className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
                    );
                  })}
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Only signals landing on this list (optional)</span>
                  <Select value={c.list_id ?? "__any"} onValueChange={(v) => set({ list_id: v === "__any" ? null : v })}>
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__any">Any list</SelectItem>
                      {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </label>
                <p className="text-xs text-muted-foreground">One run per person a signal adds (signal auto-add rules, custom signals, or adding from Signals). Later steps can use {"{{signal.title}}"}, {"{{signal.why_it_matters}}"}, {"{{signal.amount}}"} and more.</p>
              </div>
            )}
            {c.trigger_type === "comment_keyword" && (
              <CommentTriggerSettings workflowId={workflowId} workflowName={workflowName} watcherId={c.watcher_id}
                onWatcher={(watcher_id) => set({ trigger_type: "comment_keyword", watcher_id })} />
            )}
            {c.trigger_type === "linkedin_connection_request" && (() => {
              const liAccounts = unipileAccounts.filter((a) => a.provider?.toUpperCase() === "LINKEDIN");
              return (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Watch LinkedIn account</span>
                    <Select value={c.account_id || "__any"} onValueChange={(v) => set({ account_id: v === "__any" ? "" : v })}>
                      <SelectTrigger className="h-8"><SelectValue placeholder="Any connected LinkedIn account" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__any">Any connected LinkedIn account</SelectItem>
                        {liAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}><AccountOption account={a} /></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Checks for new incoming connection requests every 5 minutes once published. Great for adding inbound requests to a table, scoring ICP fit with AI, and automatically accepting or declining.
                  </p>
                </div>
              );
            })()}
            {(c.trigger_type ?? "manual") === "manual" && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Runs automatically whenever a table's <strong>Send to automation</strong> column sends a row here (including new rows on auto-run), or when you press Test / Run manually. Steps can reference any table column as <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{"{{trigger.row.<column>}}"}</code>.
              </p>
            )}
            <div className="flex items-center justify-between rounded-md border px-2.5 py-2">
              <div>
                <span className="block text-xs font-medium">Stop on reply</span>
                <span className="block text-[11px] text-muted-foreground">Stops remaining LinkedIn &amp; email follow-ups if the contact replies on any channel</span>
              </div>
              <Switch checked={c.stop_on_reply !== false} onCheckedChange={(stop_on_reply) => set({ stop_on_reply })} />
            </div>
          </>
        )}

        {node.type === "agent" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Agent</span>
              <Select value={c.agent_id ?? ""} onValueChange={(agent_id) => {
                const a = agents.find((x) => x.id === agent_id);
                if (a) pickAgent(a); else set({ agent_id });
              }}>
                <SelectTrigger className="h-8"><SelectValue placeholder="Pick a saved agent" /></SelectTrigger>
                <SelectContent>{agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
              {!agents.length && <span className="block text-xs text-muted-foreground">No research agents yet.</span>}
            </label>
            <Button variant="outline" size="sm" className="h-7" onClick={() => setBuilder({})}><Plus className="h-3.5 w-3.5" /> New research agent</Button>
            {agent?.inputs.map((i) => (
              <TemplateField key={i.name} label={i.name} value={c.input_map?.[i.name] ?? ""} onChange={(v) => set({ input_map: { ...c.input_map, [i.name]: v } })} vars={vars} placeholder="{{contact.company_website}}" />
            ))}
            {agent && <p className="text-xs text-muted-foreground">Outputs: {agent.outputs.map((o) => o.name).join(", ") || "value"}. <button type="button" className="underline" onClick={() => setBuilder({ id: agent.id })}>Edit agent</button></p>}
            <AgentBuilderSheet open={!!builder} onOpenChange={(o) => !o && setBuilder(null)} agentId={builder?.id}
              onSaved={(a, created) => { if (created || a.id === c.agent_id) pickAgent(a); }} />
          </>
        )}

        {node.type === "ai" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Use case</span>
              <Select value={c.use_case ?? "content"} onValueChange={(use_case) => set({ use_case, model: use_case === "web" ? "anthropic/claude-sonnet-4.5" : c.model })}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="content">Write or answer</SelectItem>
                  <SelectItem value="web">Web research</SelectItem>
                  <SelectItem value="classify">Classify</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <TemplateField label="Prompt" multiline value={c.prompt ?? ""} onChange={(prompt) => set({ prompt })} vars={vars} placeholder="Find what {{contact.company}} sells in one sentence." />
            {c.use_case === "classify" && (
              <TemplateField label="Categories (comma separated)" value={(c.categories ?? []).join(", ")} onChange={(v) => set({ categories: v.split(",").map((x) => x.trim()).filter(Boolean) })} vars={[]} placeholder="Fit, Not a fit" />
            )}
            {engineInfo?.engine === "api" ? (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Model (OpenRouter)</span>
                <Select value={c.model ?? "anthropic/claude-haiku-4.5"} onValueChange={(model) => set({ model })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anthropic/claude-haiku-4.5">Claude Haiku · fast, cheap</SelectItem>
                    <SelectItem value="anthropic/claude-sonnet-4.5">Claude Sonnet · best quality</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            ) : (
              <p className="text-xs text-muted-foreground">Runs on your own agent (Claude Code, Codex or Grok). The run waits for its answer, up to 24 hours.</p>
            )}
          </>
        )}

        {node.type === "waterfall" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Find</span>
              <Select value={c.kind ?? "email"} onValueChange={(kind) => set({ kind, providers: providersWith(kind === "phone" ? "phone" : "email") })}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="email">Work email</SelectItem><SelectItem value="phone">Mobile phone</SelectItem></SelectContent>
              </Select>
              <span className="block text-xs text-muted-foreground">Tries {(c.providers ?? []).map(providerLabel).join(", ")} in order and stops at the first hit.</span>
            </label>
            {Object.entries(WATERFALL_INPUTS).map(([k, l]) => (
              <TemplateField key={k} label={l} value={c.inputs?.[k] ?? ""} onChange={(v) => set({ inputs: { ...c.inputs, [k]: v } })} vars={vars} />
            ))}
            <p className="text-xs text-muted-foreground">
              Besides the {c.kind === "phone" ? "number" : "email"}, later steps can use what the provider returned:
              job title, seniority, location, LinkedIn URL, company, domain, industry and size, as {`{{${node.id}.job_title}}`} and so on.
              Save them with an Update contact step.
            </p>
          </>
        )}

        {node.type === "condition" && (
          <>
            <div className="flex items-center gap-2 text-sm">
              Continue on <b className="text-emerald-600">yes</b> when
              <Select value={c.match ?? "all"} onValueChange={(match) => set({ match })}>
                <SelectTrigger className="h-7 w-20"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">all</SelectItem><SelectItem value="any">any</SelectItem></SelectContent>
              </Select>
              rules pass
            </div>
            {(c.rules ?? []).map((r: any, i: number) => (
              <div key={i} className="space-y-1.5 rounded-md border p-2">
                <div className="flex items-center gap-1">
                  <Select value={r.left ? `{{${String(r.left).replace(/^\{\{|\}\}$/g, "")}}}` : ""} onValueChange={(v) => set({ rules: c.rules.map((x: any, j: number) => (j === i ? { ...x, left: v.replace(/^\{\{|\}\}$/g, "") } : x)) })}>
                    <SelectTrigger className="h-8 flex-1"><SelectValue placeholder="Pick a field" /></SelectTrigger>
                    <SelectContent>
                      {[...new Set(vars.map((v) => v.group))].map((g) => (
                        <SelectGroup key={g}>
                          <SelectLabel className="text-[11px] font-medium text-muted-foreground">{g}</SelectLabel>
                          {vars.filter((v) => v.group === g).map((v) => (
                            <SelectItem key={v.token} value={v.token}>{v.label}</SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove rule" onClick={() => set({ rules: c.rules.filter((_: unknown, j: number) => j !== i) })}><X className="h-3.5 w-3.5" /></Button>
                </div>
                <div className="flex gap-1">
                  <Select value={r.op ?? "not_empty"} onValueChange={(op) => set({ rules: c.rules.map((x: any, j: number) => (j === i ? { ...x, op } : x)) })}>
                    <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(OPS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                  {!["not_empty", "is_empty", "is_true", "is_false"].includes(r.op) && (
                    <Input value={r.value ?? ""} onChange={(e) => set({ rules: c.rules.map((x: any, j: number) => (j === i ? { ...x, value: e.target.value } : x)) })} className="h-8 flex-1" placeholder="Value" />
                  )}
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" className="h-7" onClick={() => set({ rules: [...(c.rules ?? []), { left: "", op: "not_empty", value: "" }] })}><Plus className="h-3.5 w-3.5" /> Add rule</Button>
            <p className="text-xs text-muted-foreground">Connect the <b className="text-emerald-600">yes</b> and <b className="text-rose-600">no</b> handles to the next steps. A branch with nothing connected ends the run.</p>
          </>
        )}

        {node.type === "delay" && (() => {
          const totalMin = Math.max(1, Number(c.minutes) || 60);
          const inferredUnit: "minutes" | "hours" | "days" =
            c.unit === "days" || c.unit === "hours" || c.unit === "minutes"
              ? c.unit
              : totalMin % 1440 === 0
                ? "days"
                : totalMin % 60 === 0
                  ? "hours"
                  : "minutes";
          const factor = inferredUnit === "days" ? 1440 : inferredUnit === "hours" ? 60 : 1;
          const displayVal = Math.max(1, Math.round(totalMin / factor));
          const maxForUnit = inferredUnit === "days" ? 30 : inferredUnit === "hours" ? 720 : 43200;
          const setDuration = (val: number, unit: "minutes" | "hours" | "days") => {
            const mult = unit === "days" ? 1440 : unit === "hours" ? 60 : 1;
            const mins = Math.min(43200, Math.max(1, Math.round(val) * mult));
            set({ minutes: mins, unit });
          };
          return (
            <div className="space-y-2">
              <span className="block text-xs font-medium text-muted-foreground">Wait duration</span>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={maxForUnit}
                  value={displayVal}
                  onChange={(e) => setDuration(Number(e.target.value) || 1, inferredUnit)}
                  className="h-8 w-24"
                />
                <Select value={inferredUnit} onValueChange={(u) => setDuration(displayVal, u as "minutes" | "hours" | "days")}>
                  <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">Minutes</SelectItem>
                    <SelectItem value="hours">Hours</SelectItem>
                    <SelectItem value="days">Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { label: "15m", val: 15, unit: "minutes" },
                  { label: "4h", val: 4, unit: "hours" },
                  { label: "1d", val: 1, unit: "days" },
                  { label: "3d", val: 3, unit: "days" },
                  { label: "7d", val: 7, unit: "days" },
                ] as const).map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setDuration(p.val, p.unit)}
                    className={`rounded-full border px-2.5 py-0.5 text-xs ${
                      displayVal === p.val && inferredUnit === p.unit
                        ? "border-primary bg-primary/10 text-foreground"
                        : "text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="block text-xs text-muted-foreground">Up to 30 days. The run pauses and resumes on its own.</span>
            </div>
          );
        })()}

        {(node.type === "find_or_create_contact" || node.type === "update_contact") && (
          <>
            {node.type === "find_or_create_contact" && <p className="text-xs text-muted-foreground">Matches an existing contact by email, then LinkedIn, or creates one. Later steps use it as {"{{contact.*}}"}.</p>}
            {Object.entries(CONTACT_FIELD_LABELS).filter(([k]) => node.type === "find_or_create_contact" || k !== "display_name").map(([k, l]) => (
              <TemplateField key={k} label={l} value={c.fields?.[k] ?? ""} onChange={(v) => set({ fields: { ...c.fields, [k]: v } })} vars={vars} />
            ))}
            {node.type === "update_contact" && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Custom fields</span>
                {(c.custom_fields ?? []).map((cf: any, i: number) => (
                  <div key={i} className="flex items-start gap-1">
                    <Input value={cf.key} onChange={(e) => set({ custom_fields: c.custom_fields.map((x: any, j: number) => (j === i ? { ...x, key: e.target.value } : x)) })} placeholder="field_key" className="h-8 w-28 font-mono text-xs" />
                    <div className="flex-1"><TemplateField value={cf.value ?? ""} onChange={(v) => set({ custom_fields: c.custom_fields.map((x: any, j: number) => (j === i ? { ...x, value: v } : x)) })} vars={vars} /></div>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove field" onClick={() => set({ custom_fields: c.custom_fields.filter((_: unknown, j: number) => j !== i) })}><X className="h-3.5 w-3.5" /></Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="h-7" onClick={() => set({ custom_fields: [...(c.custom_fields ?? []), { key: "", value: "" }] })}><Plus className="h-3.5 w-3.5" /> Add custom field</Button>
                <p className="text-xs text-muted-foreground">Empty values are skipped, so a step never blanks a field.</p>
              </div>
            )}
          </>
        )}

        {node.type === "add_to_list" && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">List</span>
            <Select value={c.list_id ?? ""} onValueChange={(list_id) => set({ list_id })}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Pick a static list" /></SelectTrigger>
              <SelectContent>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
            <span className="block text-xs text-muted-foreground">Sequences and automations linked to the list pick the contact up, and so do workflows triggered by it.</span>
          </label>
        )}

        {node.type === "enroll_sequence" && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Email sequence</span>
            <Select value={c.sequence_id ?? ""} onValueChange={(sequence_id) => set({ sequence_id })}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Pick a sequence" /></SelectTrigger>
              <SelectContent>
                {sequences.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{s.status !== "active" ? ` · ${s.status}` : ""}</SelectItem>)}
                {!sequences.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No email sequences yet.</div>}
              </SelectContent>
            </Select>
            {(() => {
              const seq = sequences.find((s) => s.id === c.sequence_id);
              if (c.sequence_id && !seq) return <span className="block text-xs text-destructive">That sequence was deleted or archived. Pick another.</span>;
              if (seq && seq.status !== "active") return (
                <span className="flex items-start gap-1.5 rounded-md bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>This sequence is {seq.status}. Launch it before publishing: people who reach this step while it's not active are skipped. <Link to={`/email/sequences/${seq.id}`} className="inline-flex items-center gap-0.5 underline">Open it <ExternalLink className="h-3 w-3" /></Link></span>
                </span>
              );
              return null;
            })()}
            <span className="block text-xs text-muted-foreground">Contacts without an email are skipped. The sequence still applies its exclusions and skips anyone unsubscribed, bounced or already in another sequence. For a sequence fed only by workflows, create one with <Link to="/automations?new=1" className="underline">New automation → Email only → Workflow</Link>.</span>
          </label>
        )}
        {node.type === "enroll_sequence" && <TargetReplyAgent kind="sequence" target={sequences.find((x) => x.id === c.sequence_id)} />}

        {node.type === "company_signals" && (
          <>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Signal types (none ticked = all)</span>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(SIGNAL_LABEL).map(([k, l]) => {
                  const on = (c.signal_types ?? []).includes(k);
                  return (
                    <button key={k} type="button" onClick={() => set({ signal_types: on ? c.signal_types.filter((x: string) => x !== k) : [...(c.signal_types ?? []), k] })}
                      className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
                  );
                })}
              </div>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Look back</span>
              <Select value={String(c.since_days ?? 180)} onValueChange={(v) => set({ since_days: Number(v) })}>
                <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                <SelectContent>{[[30, "30 days"], [90, "3 months"], [180, "6 months"], [365, "1 year"]].map(([d, l]) => <SelectItem key={d} value={String(d)}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <TemplateField label="Company domain" value={c.domain ?? ""} onChange={(domain) => set({ domain })} vars={vars} />
            <TemplateField label="Company name (fallback, exact match)" value={c.company ?? ""} onChange={(company) => set({ company })} vars={vars} />
            <p className="text-xs text-muted-foreground">Looks the company up in the signal library. No credits. Use {"{{<step>.found}}"} in a condition to branch.</p>
          </>
        )}

        {node.type === "company_investors" && (
          <>
            <TemplateField label="Company domain" value={c.domain ?? ""} onChange={(domain) => set({ domain })} vars={vars} />
            <TemplateField label="Company name" value={c.company ?? ""} onChange={(company) => set({ company })} vars={vars} />
            <p className="text-xs text-muted-foreground">Reads the company's funding announcements and lists the VC firms in its rounds, lead first. Uses your Oxylabs account and OpenRouter key; results are cached for 30 days, so a company already looked up costs nothing. Use {"{{<step>.lead_investor}}"} in a "Fund portfolio and team" step next.</p>
          </>
        )}

        {node.type === "vc_portfolio" && (
          <>
            <TemplateField label="Fund name" value={c.fund ?? ""} onChange={(fund) => set({ fund })} vars={vars} placeholder="{{<investors step>.lead_investor}}" />
            <TemplateField label="Fund website (optional)" value={c.website ?? ""} onChange={(website) => set({ website })} vars={vars} placeholder="{{<investors step>.lead_investor_website}}" />
            <p className="text-xs text-muted-foreground">Reads the fund's own portfolio and team pages. Returns its portfolio companies and its people, principals and associates first: they're usually the most open to making an intro. Cached for 30 days per fund.</p>
          </>
        )}

        {node.type === "enroll_campaign" && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Outreach campaign</span>
            <Select value={c.campaign_id ?? ""} onValueChange={(campaign_id) => set({ campaign_id })}>
              <SelectTrigger className="h-8"><SelectValue placeholder="Pick a campaign" /></SelectTrigger>
              <SelectContent>{automations.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} <span className="text-muted-foreground">· {a.status}</span></SelectItem>)}</SelectContent>
            </Select>
            <span className="block text-xs text-muted-foreground">Adds the contact to the campaign's list and enrolls them if it's active, with its usual rules (no one already in another campaign, no repeat from the same sender). The campaign's own steps decide the channels: LinkedIn, email, WhatsApp or Instagram. Contacts with no LinkedIn URL, email, phone or Instagram are skipped.</span>
          </label>
        )}
        {node.type === "enroll_campaign" && <TargetReplyAgent kind="campaign" target={automations.find((x) => x.id === c.campaign_id)} />}

        {node.type === "reply_to_comment" && (
          <>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Reply</span>
              {[
                { v: "point_to_dm", l: "Point them to their DMs", d: "Connected: \"Sent to your DMs\". Not connected: asks them to connect and DM you the keyword." },
                { v: "link", l: "Reply with the link", d: "Posts the resource link under their comment." },
              ].map((o) => (
                <button key={o.v} type="button" onClick={() => set({ mode: o.v })}
                  className={`block w-full rounded-md border px-3 py-2 text-left ${(c.mode ?? "point_to_dm") === o.v ? "border-primary bg-primary/[0.04]" : "hover:bg-muted/50"}`}>
                  <span className="block text-sm">{o.l}</span><span className="block text-xs text-muted-foreground">{o.d}</span>
                </button>
              ))}
            </div>
            {c.mode === "link" && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Link goes to</span>
                <Select value={c.link_type ?? "email_gate"} onValueChange={(link_type) => set({ link_type })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email_gate">A page that asks for their email first</SelectItem>
                    <SelectItem value="direct">Straight to the resource</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            )}
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Resource link</span>
              <Input value={c.link_url ?? ""} onChange={(e) => set({ link_url: e.target.value })} placeholder="https://…" className="h-8 text-xs" />
            </label>
            <p className="text-xs text-muted-foreground">LinkedIn only: Instagram comments are skipped by this step. Each comment gets one reply.</p>
          </>
        )}

        {(node.type === "linkedin_visit" || node.type === "linkedin_like_post" || node.type === "linkedin_comment_post" || node.type === "linkedin_if_open_profile" || node.type === "linkedin_if_connected" || node.type === "linkedin_connect" || node.type === "linkedin_message" || node.type === "linkedin_accept_request" || node.type === "linkedin_decline_request") && (() => {
          const accounts = unipileAccounts.filter((a) => a.provider?.toUpperCase() === "LINKEDIN");
          return (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">LinkedIn account</span>
                <Select value={c.account_id || "__auto"} onValueChange={(v) => set({ account_id: v === "__auto" ? "" : v })}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="First connected LinkedIn account" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto">
                      {accounts[0] ? <AccountOption account={accounts[0]} prefix="Auto · " /> : "Auto (first active LinkedIn account)"}
                    </SelectItem>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}><AccountOption account={a} /></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {accounts.length === 0 && (
                  <p className="text-xs text-amber-600">No LinkedIn account connected. <Link to="/settings?tab=senders" className="underline">Connect one</Link></p>
                )}
              </label>
              {node.type === "linkedin_visit" ? (
                <p className="text-xs text-muted-foreground">
                  Views the contact's LinkedIn profile so your name shows up in their notifications before you connect or message. Chain a <strong>Wait</strong> step (e.g. 24h) after this for a natural warmup sequence.
                </p>
              ) : node.type === "linkedin_like_post" ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Reaction</span>
                      <Select value={c.reaction ?? "like"} onValueChange={(reaction) => set({ reaction })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="like">Like</SelectItem>
                          <SelectItem value="insightful">Insightful</SelectItem>
                          <SelectItem value="celebrate">Celebrate</SelectItem>
                          <SelectItem value="support">Support</SelectItem>
                          <SelectItem value="love">Love</SelectItem>
                          <SelectItem value="funny">Funny</SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Max post age (days)</span>
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={c.max_age_days ?? 30}
                        onChange={(e) => set({ max_age_days: Math.max(1, Number(e.target.value) || 30) })}
                        className="h-8 text-xs"
                      />
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Finds the contact's most recent LinkedIn post and reacts to it (skips cleanly if they haven't posted within the window). Outputs <code className="rounded bg-muted px-1">post_text</code> &amp; <code className="rounded bg-muted px-1">post_id</code> so an AI step can draft a tailored comment next.
                  </p>
                </>
              ) : node.type === "linkedin_comment_post" ? (
                <>
                  <TemplateField
                    label="Comment"
                    value={c.comment ?? ""}
                    onChange={(comment) => set({ comment })}
                    vars={vars}
                    multiline
                    placeholder="Great point on {{contact.company}}, {{contact.first_name}} — or insert an AI step output"
                  />
                  <TemplateField
                    label="Specific post ID (optional — defaults to latest post)"
                    value={c.post_id ?? ""}
                    onChange={(post_id) => set({ post_id })}
                    vars={vars}
                    placeholder="Leave blank for latest post, or use {{like_step.post_id}}"
                  />
                  <p className="text-xs text-muted-foreground">
                    Comments on the contact's latest LinkedIn post (within 30 days) or the specific post ID above. Skips cleanly if they haven't posted recently.
                  </p>
                </>
              ) : node.type === "linkedin_if_open_profile" ? (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Checks live whether the contact has <strong>Open Profile</strong> enabled on LinkedIn.<br />
                  <strong className="text-emerald-600">yes</strong> → send a free InMail via <strong>LinkedIn message</strong> (toggle InMail on) without needing to connect.<br />
                  <strong className="text-rose-600">no</strong> → run your normal profile visit + connection request flow.
                </p>
              ) : node.type === "linkedin_if_connected" ? (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Wait up to (days)</span>
                    <Input
                      type="number"
                      min={0}
                      max={60}
                      value={c.wait_days ?? 7}
                      onChange={(e) => set({ wait_days: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })}
                      className="h-8 text-xs"
                    />
                    <span className="block text-[11px] text-muted-foreground">0 = check immediately. Otherwise checks every 6 hours and moves to <strong>yes</strong> as soon as they accept.</span>
                  </label>
                  {(Number(c.wait_days ?? 7) > 0) && (
                    <div className="flex items-center justify-between rounded-md border px-2.5 py-2">
                      <div>
                        <span className="block text-xs font-medium">Withdraw invite if not accepted</span>
                        <span className="block text-[11px] text-muted-foreground">Cancels the pending request when the time window expires</span>
                      </div>
                      <Switch checked={c.withdraw_on_timeout !== false} onCheckedChange={(withdraw_on_timeout) => set({ withdraw_on_timeout })} />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    <strong className="text-emerald-600">yes</strong> → accepted (send LinkedIn message).<br />
                    <strong className="text-rose-600">no</strong> → not accepted after the window (click the <strong>no</strong> + button → <strong>Route to existing step</strong> to jump into your email or InMail branch).
                  </p>
                </>
              ) : node.type === "linkedin_accept_request" ? (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Accepts the incoming LinkedIn connection request (uses the trigger's request automatically, or matches by the contact's LinkedIn URL). Chain a <strong>Wait</strong> + <strong>LinkedIn message</strong> after this to send a welcome DM.
                </p>
              ) : node.type === "linkedin_decline_request" ? (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Declines the incoming LinkedIn connection request when the sender doesn't match your ICP.
                </p>
              ) : node.type === "linkedin_connect" ? (
                <>
                  <TemplateField
                    label="Connection note (optional, max 300 chars)"
                    value={c.note ?? ""}
                    onChange={(note) => set({ note })}
                    vars={vars}
                    multiline
                    placeholder="Hey {{contact.first_name}}, saw your comment — would love to connect."
                  />
                  <p className="text-xs text-muted-foreground">Sends a LinkedIn connection request to the contact's LinkedIn URL. Skips automatically if the contact has no LinkedIn URL.</p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between rounded-md border px-2.5 py-2">
                    <div>
                      <span className="block text-xs font-medium">Send as InMail (Open Profile)</span>
                      <span className="block text-[11px] text-muted-foreground">Free message without connecting when Open Profile is on</span>
                    </div>
                    <Switch checked={!!c.inmail} onCheckedChange={(inmail) => set({ inmail })} />
                  </div>
                  {c.inmail && (
                    <TemplateField
                      label="InMail subject (optional)"
                      value={c.subject ?? ""}
                      onChange={(subject) => set({ subject })}
                      vars={vars}
                      placeholder="Quick question, {{contact.first_name}}"
                    />
                  )}
                  <TemplateField
                    label="Message"
                    value={c.message ?? ""}
                    onChange={(message) => set({ message })}
                    vars={vars}
                    multiline
                    placeholder="Hey {{contact.first_name}}, saw you commented on {{trigger.row.engaged_with}}'s post..."
                  />
                  <p className="text-xs text-muted-foreground">
                    {c.inmail
                      ? "Sends a LinkedIn InMail (free on Open Profiles). Pair with an If Open Profile check upstream."
                      : "Sends a LinkedIn DM to the contact. Pair with an If LinkedIn connected check after a Wait step."}
                  </p>
                </>
              )}
            </>
          );
        })()}

        {node.type === "add_to_table" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Table</span>
              <Select value={c.table_id ?? ""} onValueChange={(table_id) => set({ table_id })}>
                <SelectTrigger className="h-8"><SelectValue placeholder="Pick a table" /></SelectTrigger>
                <SelectContent>
                  {tables.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {tables.length === 0 && (
                <p className="text-xs text-muted-foreground">No tables yet. Create one under Tables first.</p>
              )}
            </label>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Upserts a row into the selected table with the contact's name, LinkedIn URL, email, headline, company, and invitation note (if triggered by a connection request).
            </p>
          </>
        )}

        {node.type === "send_email" && (() => {
          const unipileEmailAccounts = unipileAccounts.filter((a) => ["GOOGLE", "OUTLOOK", "MAIL", "EMAIL"].includes(a.provider?.toUpperCase() ?? ""));
          return (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">From mailbox</span>
                <Select value={c.sender_id || "__auto"} onValueChange={(v) => set({ sender_id: v === "__auto" ? "" : v })}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="Auto (first active mailbox)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto">Auto (first active mailbox)</SelectItem>
                    {emailMailboxes.map((mb) => (
                      <SelectItem key={`mailbox:${mb.id}`} value={`mailbox:${mb.id}`}>{mb.email_address}</SelectItem>
                    ))}
                    {unipileEmailAccounts.map((a) => (
                      <SelectItem key={`unipile:${a.id}`} value={`unipile:${a.id}`}><AccountOption account={a} /></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {emailMailboxes.length === 0 && unipileEmailAccounts.length === 0 && (
                  <p className="text-xs text-amber-600">No email mailbox connected. <Link to="/settings?tab=email" className="underline">Connect one</Link></p>
                )}
              </label>
              <TemplateField label="Subject" value={c.subject ?? ""} onChange={(subject) => set({ subject })} vars={vars} placeholder="Quick question, {{contact.first_name}}" />
              <TemplateField label="Body" value={c.body ?? ""} onChange={(body) => set({ body })} vars={vars} multiline placeholder="Hi {{contact.first_name}},\n\nSaw your comment on..." />
              <p className="text-xs text-muted-foreground">Sends directly to the contact's Email. Skips automatically if the contact has no email address.</p>
            </>
          );
        })()}

        {node.type === "instagram_dm" && (() => {
          const accounts = unipileAccounts.filter((a) => a.provider?.toUpperCase() === "INSTAGRAM");
          return (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Instagram sender</span>
                <Select value={c.account_id || "__auto"} onValueChange={(v) => set({ account_id: v === "__auto" ? "" : v })}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="Auto (first active Instagram account)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto">
                      {accounts[0] ? <AccountOption account={accounts[0]} prefix="Auto · " /> : "Auto (first active Instagram account)"}
                    </SelectItem>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}><AccountOption account={a} /></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {accounts.length === 0 && (
                  <p className="text-xs text-amber-600">No Instagram account connected. <Link to="/settings?tab=senders" className="underline">Connect one</Link></p>
                )}
              </label>
              <TemplateField label="Instagram DM" value={c.message ?? ""} onChange={(message) => set({ message })} vars={vars} multiline placeholder="Hey {{contact.first_name}}..." />
            </>
          );
        })()}

        {node.type === "whatsapp_message" && (() => {
          const accounts = unipileAccounts.filter((a) => a.provider?.toUpperCase() === "WHATSAPP");
          return (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">WhatsApp sender</span>
                <Select value={c.account_id || "__auto"} onValueChange={(v) => set({ account_id: v === "__auto" ? "" : v })}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="Auto (first active WhatsApp account)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto">
                      {accounts[0] ? <AccountOption account={accounts[0]} prefix="Auto · " /> : "Auto (first active WhatsApp account)"}
                    </SelectItem>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}><AccountOption account={a} /></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {accounts.length === 0 && (
                  <p className="text-xs text-amber-600">No WhatsApp account connected. <Link to="/settings?tab=senders" className="underline">Connect one</Link></p>
                )}
              </label>
              <TemplateField label="WhatsApp message" value={c.message ?? ""} onChange={(message) => set({ message })} vars={vars} multiline placeholder="Hey {{contact.first_name}}..." />
            </>
          );
        })()}

        {node.type === "send_dm" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Message</span>
              <Textarea value={c.message ?? ""} onChange={(e) => set({ message: e.target.value })} rows={5} className="text-sm" />
              <span className="block text-xs text-muted-foreground">Use {"{name}"}, {"{full_name}"}, {"{keyword}"} and {"{link}"}. The link is added at the end if the message has none.</span>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Resource link</span>
              <Input value={c.link_url ?? ""} onChange={(e) => set({ link_url: e.target.value })} placeholder="https://… (or set it on the reply step)" className="h-8 text-xs" />
            </label>
            <label className="flex items-start justify-between gap-3">
              <span><span className="block text-sm">Wait until they connect</span><span className="block text-xs text-muted-foreground">LinkedIn only DMs connections. On: the DM goes out when they accept (up to 7 days). Off: people who aren't connected are skipped.</span></span>
              <Switch checked={!!c.wait_for_connection} onCheckedChange={(wait_for_connection) => set({ wait_for_connection })} />
            </label>
            <div className="space-y-1.5 border-t pt-3" id="reply-agent">
              <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Who answers their replies</span>
              <p className="text-xs text-muted-foreground">Keeps the conversation going in the Inbox and hands over when they ask for a human.</p>
              <ConversationAgentPicker
                value={c.ai_enabled ? (c.agent_profile_id ?? "__default") : null}
                extra={{ id: "__default", label: "Workspace default agent", d: "Whichever agent is marked Default" }}
                onChange={(id) => set(id === null ? { ai_enabled: false, agent_profile_id: null } : { ai_enabled: true, agent_profile_id: id === "__default" ? null : id })}
              />
            </div>
          </>
        )}

        {node.type === "slack" && (
          <>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Slack incoming webhook URL</span>
              <Input value={c.webhook_url ?? ""} onChange={(e) => set({ webhook_url: e.target.value })} placeholder="https://hooks.slack.com/services/..." className="h-8 font-mono text-xs" />
            </label>
            <TemplateField label="Message" multiline value={c.text ?? ""} onChange={(text) => set({ text })} vars={vars} />
          </>
        )}

        {node.type === "http" && (
          <>
            <div className="flex gap-2">
              <Select value={c.method ?? "POST"} onValueChange={(method) => set({ method })}>
                <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                <SelectContent>{["POST", "PUT", "PATCH", "GET"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
              </Select>
              <div className="flex-1"><TemplateField value={c.url ?? ""} onChange={(url) => set({ url })} vars={vars} placeholder="https://..." /></div>
            </div>
            {c.method !== "GET" && <TemplateField label="JSON body" multiline value={c.body ?? ""} onChange={(body) => set({ body })} vars={vars} />}
          </>
        )}

      </div>
      {test && node.type !== "trigger" && <StepTest node={node} t={test} />}
    </aside>
  );
}
