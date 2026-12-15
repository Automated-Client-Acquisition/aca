/* eslint-disable @typescript-eslint/no-explicit-any -- step configs are free-form JSON validated by the workflow engine */
import { providersWith } from "@/lib/data-providers";
import {
  Bot, Briefcase, Clock, Filter, Landmark, Globe, Linkedin, ListPlus, Mail, MessageCircle, MessageSquare, MessagesSquare, Play, Radar, Send, Sparkles, UserCog, UserPlus, Waves, Webhook, Zap,
} from "lucide-react";
import type { AiAgent } from "@/hooks/useAiAgents";
import type { StepType, WfGraph, WfNode } from "@/hooks/useWorkflows";

export const STEP_META: Record<StepType, { label: string; icon: typeof Bot; tone: string; d: string; group: "AI" | "Data" | "Contacts" | "Outreach" | "Logic" | "Send" }> = {
  trigger: { label: "Trigger", icon: Zap, tone: "bg-amber-500/15 text-amber-600", d: "What starts a run", group: "Logic" },
  agent: { label: "Run AI agent", icon: Bot, tone: "bg-violet-500/15 text-violet-600", d: "One of your saved agents", group: "AI" },
  ai: { label: "Use AI", icon: Sparkles, tone: "bg-violet-500/15 text-violet-600", d: "Write, classify or research the web", group: "AI" },
  waterfall: { label: "Enrichment waterfall", icon: Waves, tone: "bg-sky-500/15 text-sky-600", d: "Find a work email or mobile", group: "Data" },
  company_signals: { label: "Company signals", icon: Radar, tone: "bg-orange-500/15 text-orange-600", d: "Recent funding, hiring, acquisitions", group: "Data" },
  company_investors: { label: "Find investors", icon: Landmark, tone: "bg-orange-500/15 text-orange-600", d: "Which VCs funded the company", group: "Data" },
  vc_portfolio: { label: "Fund portfolio and team", icon: Briefcase, tone: "bg-orange-500/15 text-orange-600", d: "A fund's portfolio and who to ask", group: "Data" },
  condition: { label: "Condition", icon: Filter, tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300", d: "Split into yes / no", group: "Logic" },
  delay: { label: "Wait", icon: Clock, tone: "bg-slate-500/15 text-slate-600 dark:text-slate-300", d: "Pause before the next step", group: "Logic" },
  find_or_create_contact: { label: "Find or create contact", icon: UserPlus, tone: "bg-emerald-500/15 text-emerald-600", d: "Match by email or LinkedIn", group: "Contacts" },
  update_contact: { label: "Update contact", icon: UserCog, tone: "bg-emerald-500/15 text-emerald-600", d: "Write fields back to People", group: "Contacts" },
  add_to_list: { label: "Add to list", icon: ListPlus, tone: "bg-emerald-500/15 text-emerald-600", d: "Put the contact on a list", group: "Contacts" },
  enroll_sequence: { label: "Enroll in sequence", icon: Mail, tone: "bg-rose-500/15 text-rose-600", d: "Start an email sequence", group: "Outreach" },
  reply_to_comment: { label: "Reply to the comment", icon: MessageCircle, tone: "bg-rose-500/15 text-rose-600", d: "Public reply under their comment", group: "Outreach" },
  send_dm: { label: "Send DM", icon: Send, tone: "bg-rose-500/15 text-rose-600", d: "DM the person who commented", group: "Outreach" },
  enroll_campaign: { label: "Add to outreach campaign", icon: Linkedin, tone: "bg-rose-500/15 text-rose-600", d: "LinkedIn, email, WhatsApp or Instagram steps", group: "Outreach" },
  slack: { label: "Send to Slack", icon: MessageSquare, tone: "bg-fuchsia-500/15 text-fuchsia-600", d: "Post a message to a channel", group: "Send" },
  http: { label: "Send webhook", icon: Webhook, tone: "bg-fuchsia-500/15 text-fuchsia-600", d: "POST JSON to any URL", group: "Send" },
};

export const TRIGGER_LABEL: Record<string, { label: string; icon: typeof Bot }> = {
  manual: { label: "Run manually or from a table", icon: Play },
  list_member_added: { label: "When someone joins a list", icon: ListPlus },
  webhook: { label: "When a webhook is received", icon: Globe },
  signal: { label: "When a buying signal fires", icon: Radar },
  comment_keyword: { label: "When someone comments a keyword", icon: MessagesSquare },
};

export const SIGNAL_LABEL: Record<string, string> = {
  funding: "Funding", hiring: "Hiring", acquisition: "Acquisition", growth: "Growth", hiring_demand: "Hiring demand", job_change: "Job change", executive_hire: "Executive hire",
};
const SIGNAL_VARS = ["type", "date", "title", "detail", "why_it_matters", "amount", "investors", "source_url", "company", "company_domain", "company_website", "company_linkedin", "company_industry", "company_employee_range", "company_revenue_range"];

export function defaultConfig(type: StepType): Record<string, any> {
  switch (type) {
    case "ai": return { use_case: "content", prompt: "", model: "anthropic/claude-haiku-4.5", categories: [] };
    case "waterfall": return { kind: "email", providers: providersWith("email"), inputs: { full_name: "{{contact.display_name}}", company_name: "{{contact.company}}", company_domain: "{{contact.company_website}}", linkedin_url: "{{contact.primary_linkedin_url}}" } };
    case "condition": return { match: "all", rules: [{ left: "", op: "not_empty", value: "" }] };
    case "delay": return { minutes: 60 };
    case "find_or_create_contact": return { fields: { primary_email: "{{trigger.email}}" } };
    case "update_contact": return { fields: {}, custom_fields: [] };
    case "slack": return { webhook_url: "", text: "New lead: {{contact.display_name}} at {{contact.company}}" };
    case "http": return { method: "POST", url: "", body: "{\"email\": \"{{contact.primary_email}}\"}" };
    case "agent": return { agent_id: "", input_map: {} };
    case "company_signals": return { signal_types: [], since_days: 180, domain: "{{contact.company_website}}", company: "{{contact.company}}" };
    case "company_investors": return { domain: "{{contact.company_website}}", company: "{{contact.company}}" };
    case "vc_portfolio": return { fund: "", website: "" };
    case "reply_to_comment": return { mode: "point_to_dm", link_type: "email_gate", link_url: "" };
    case "send_dm": return { message: "Hey {name}, here it is: {link}", wait_for_connection: true, ai_enabled: false, link_url: "" };
    default: return {};
  }
}

/** One-line summary under a step's name on the canvas. */
export function summarize(n: WfNode, names: { agent?: (id: string) => string | undefined; list?: (id: string) => string | undefined; seq?: (id: string) => string | undefined; camp?: (id: string) => string | undefined; keywords?: (watcherId: string) => string | undefined }): string {
  const c = n.config ?? {};
  switch (n.type) {
    case "trigger": return c.trigger_type === "list_member_added" ? `List: ${names.list?.(c.list_id) ?? "pick a list"}`
      : c.trigger_type === "comment_keyword" ? (c.watcher_id && names.keywords?.(c.watcher_id) ? `Keywords: ${names.keywords(c.watcher_id)}` : "Set the keywords")
      : c.trigger_type === "signal" ? `Signals: ${(c.signal_types ?? []).length ? c.signal_types.map((t: string) => SIGNAL_LABEL[t] ?? t).join(", ") : "any type"}`
      : TRIGGER_LABEL[c.trigger_type ?? "manual"]?.label ?? "";
    case "company_signals": return (c.signal_types ?? []).length ? c.signal_types.map((t: string) => SIGNAL_LABEL[t] ?? t).join(", ") : "Any signal type";
    case "company_investors": return "From funding news";
    case "vc_portfolio": return c.fund || c.website ? String(c.fund || c.website).slice(0, 40) : "Set the fund";
    case "agent": return names.agent?.(c.agent_id) ?? "Pick an agent";
    case "ai": return c.use_case === "web" ? "Web research" : c.use_case === "classify" ? `Classify: ${(c.categories ?? []).join(", ") || "add categories"}` : (c.prompt || "Write the prompt").slice(0, 60);
    case "waterfall": return c.kind === "phone" ? "Mobile phone" : "Work email";
    case "condition": return `${(c.rules ?? []).length} rule${(c.rules ?? []).length === 1 ? "" : "s"} · ${c.match === "any" ? "any" : "all"} must pass`;
    case "delay": return `${c.minutes ?? 60} min`;
    case "add_to_list": return names.list?.(c.list_id) ?? "Pick a list";
    case "enroll_sequence": return names.seq?.(c.sequence_id) ?? "Pick a sequence";
    case "enroll_campaign": return names.camp?.(c.campaign_id) ?? "Pick an automation";
    case "reply_to_comment": return c.mode === "link" ? "Reply with the link" : "\"Sent to your DMs\" or \"connect and DM me\"";
    case "send_dm": return c.wait_for_connection ? "Once connected" : "Connected only";
    case "slack": return c.webhook_url ? "Slack channel" : "Paste a webhook URL";
    case "http": return c.url ? String(c.url).replace(/^https?:\/\//, "").slice(0, 40) : "Set the URL";
    case "update_contact": return `${Object.keys(c.fields ?? {}).filter((k) => c.fields[k]).length + (c.custom_fields ?? []).length} field(s)`;
    case "find_or_create_contact": return c.fields?.primary_email ? "By email" : c.fields?.primary_linkedin_url ? "By LinkedIn" : "Map an email";
    default: return "";
  }
}

/** Columns of the commenters table row, available as {{trigger.row.<col>}}. */
const COMMENT_VARS = ["full_name", "linkedin_url", "headline", "comment", "keyword", "source", "post_url"];

const CONTACT_VARS = ["display_name", "first_name", "last_name", "job_title", "company", "company_website", "primary_email", "primary_phone", "primary_linkedin_url", "city", "country"];

/** Variables available to a step: contact, trigger, and outputs of every step that can run before it. */
export function variablesFor(graph: WfGraph, nodeId: string, agents: AiAgent[] | undefined, triggerKeys: string[]): Array<{ group: string; label: string; token: string }> {
  const out: Array<{ group: string; label: string; token: string }> = [];
  for (const f of CONTACT_VARS) out.push({ group: "Contact", label: f.replace(/_/g, " "), token: `{{contact.${f}}}` });
  const trig = graph.nodes.find((n) => n.type === "trigger");
  const tt = trig?.config?.trigger_type ?? "manual";
  const keys = tt === "list_member_added" || tt === "signal" ? ["contact_id", "list_id"]
    : tt === "comment_keyword" ? ["contact_id", ...COMMENT_VARS.map((k) => `row.${k}`)]
    : triggerKeys.length ? triggerKeys : ["email", "first_name", "last_name", "company"];
  for (const k of keys) out.push({ group: "Trigger", label: k.replace(/^row\./, "").replace(/_/g, " "), token: `{{trigger.${k}}}` });
  if (tt === "signal") for (const k of SIGNAL_VARS) out.push({ group: "Signal", label: k.replace(/_/g, " "), token: `{{signal.${k}}}` });
  // Upstream steps (anything with a path to this node).
  const parents = new Map<string, string[]>();
  for (const e of graph.edges) parents.set(e.target, [...(parents.get(e.target) ?? []), e.source]);
  const up = new Set<string>();
  const walk = (id: string) => { for (const p of parents.get(id) ?? []) if (!up.has(p)) { up.add(p); walk(p); } };
  walk(nodeId);
  for (const n of graph.nodes) {
    if (!up.has(n.id) || n.type === "trigger") continue;
    const g = n.label || STEP_META[n.type].label;
    const add = (field: string) => out.push({ group: g, label: field, token: `{{${n.id}.${field}}}` });
    if (n.type === "agent") {
      add("value");
      for (const o of agents?.find((a) => a.id === n.config?.agent_id)?.outputs ?? []) add(o.name);
    } else if (n.type === "ai") { add("value"); for (const o of n.config?.outputs ?? []) add(o.name); if (n.config?.use_case === "web") add("sources"); }
    else if (n.type === "waterfall") {
      // The rest of what the winning provider returned (WATERFALL_FIELDS in _shared/table-runners.ts).
      for (const f of ["value", "provider", "job_title", "seniority", "department", "location", "country", "linkedin_url", "company", "company_domain", "company_website", "company_linkedin", "industry", "company_size", "company_revenue", "company_phone", "company_address", "company_description", "company_founded", "company_technologies", "twitter_url", "personal_emails"]) add(f);
      add(n.config?.kind === "phone" ? "other_email" : "other_phone");
    }
    else if (n.type === "condition") add("result");
    else if (n.type === "find_or_create_contact") { add("contact_id"); add("status"); }
    else if (n.type === "http") { add("status"); add("response"); }
    else if (n.type === "enroll_campaign") { add("enrolled"); add("status"); }
    else if (n.type === "reply_to_comment") { add("replied"); add("status"); }
    else if (n.type === "send_dm") { add("sent"); add("status"); }
    else if (n.type === "company_signals") { for (const f of ["found", "count", "latest_type", "latest_title", "latest_date", "latest_amount", "latest_url"]) add(f); }
    else if (n.type === "enroll_sequence") add("enrollment_job_id");
    else if (n.type === "company_investors") { for (const f of ["found", "count", "investor_names", "lead_investor", "lead_investor_website", "latest_round", "latest_amount", "latest_date"]) add(f); }
    else if (n.type === "vc_portfolio") { for (const f of ["found", "fund", "fund_website", "portfolio_count", "partner_count", "portfolio_names", "first_contact_name", "first_contact_title", "first_contact_seniority", "first_contact_linkedin"]) add(f); }
  }
  return out;
}
