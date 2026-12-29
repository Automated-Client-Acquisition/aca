import { providersWith } from "@/lib/data-providers";
import type { WfGraph, WfNode } from "@/hooks/useWorkflows";
import type { StartsWhen } from "@/hooks/useAutomations";
import type { CampaignType } from "@/hooks/useCampaigns";
import type { CampaignBuilderState } from "@/hooks/useCampaignBuilder";
import { createEdge, createNode, type SequenceNode, type SequenceEdge, type SequenceNodeType } from "@/lib/sequence-utils";
import { getDefaultDelayStep, getDefaultEmailStep } from "@/lib/email-sequence-utils";
import type { EmailSequenceStep } from "@/types/email";
import type { CampaignEntryRule } from "@/lib/campaign-entry";
import { buildDbrSequence, DBR_DEFAULTS } from "@/lib/dbr-campaign-template";
import { buildPositiveReplySequence, POSITIVE_REPLY_DEFAULTS } from "@/lib/positive-reply-template";

/**
 * Plays a new automation starts from. Each one is built on the engine that runs
 * it best, so people pick a goal and never an engine:
 *   - workflow: signals, inbound, research and routing (hands people to outreach)
 *   - campaign: LinkedIn steps and branches
 *   - sequence: email from the mailbox pool (unsubscribe, bounces, threading)
 * Email in a campaign hands off to a sequence rather than a campaign email step,
 * which has none of the sequence sender's deliverability safeguards.
 */

export type TemplateGroup = "signals" | "inbound" | "lists" | "outreach";

export const TEMPLATE_GROUPS: Array<{ key: TemplateGroup; label: string }> = [
  { key: "signals", label: "Buying signals" },
  { key: "inbound", label: "Inbound leads" },
  { key: "lists", label: "Lists and segments" },
  { key: "outreach", label: "Outreach" },
];

export interface CampaignTemplate {
  campaignType: CampaignType;
  primaryChannel: CampaignBuilderState["primaryChannel"];
  sequenceNodes: SequenceNode[];
  sequenceEdges: SequenceEdge[];
  /** Starts on an event (e.g. a positive reply) instead of on a segment. */
  entryTriggers?: CampaignEntryRule[];
}

type Build =
  | { engine: "workflow"; graph: () => WfGraph }
  | { engine: "campaign"; campaign: () => CampaignTemplate }
  | { engine: "sequence"; steps: () => EmailSequenceStep[] };

export interface AutomationTemplate {
  id: string;
  group: TemplateGroup;
  title: string;
  d: string;
  startsWhen: StartsWhen;
  /** Step types for the card's flow preview (StepChain). */
  preview: string[];
  build: Build;
}

// ---------- Workflow graphs ----------

const SONNET = "anthropic/claude-sonnet-4.5";
const EMAIL_PROVIDERS = providersWith("email");

const n = (id: string, type: WfNode["type"], label: string, config: Record<string, unknown> = {}): WfNode =>
  ({ id, type, label, config, position: { x: 0, y: 0 } });

/** Steps in one line; a step after a condition hangs off its Yes branch. */
function line(...nodes: WfNode[]): WfGraph {
  return {
    nodes: nodes.map((node, i) => ({ ...node, position: { x: 0, y: i * 150 } })),
    edges: nodes.slice(1).map((node, i) => ({
      id: `e${i + 1}`,
      source: nodes[i].id,
      target: node.id,
      ...(nodes[i].type === "condition" ? { sourceHandle: "yes" as const } : {}),
    })),
  };
}

const onSignal = (types: string[]) => n("trigger", "trigger", "Trigger", { trigger_type: "signal", signal_types: types });
const onWebhook = () => n("trigger", "trigger", "Trigger", { trigger_type: "webhook" });
const onComment = () => n("trigger", "trigger", "Trigger", { trigger_type: "comment_keyword" });
const onListJoin = () => n("trigger", "trigger", "Trigger", { trigger_type: "list_member_added" });

const SIGNAL_OPENER =
  "Write one short, specific first line for a cold email to {{contact.first_name}}, {{contact.job_title}} at {{signal.company}}. Reference this news naturally, without congratulating: {{signal.title}}. {{signal.detail}}. Why it matters: {{signal.why_it_matters}}. Max 25 words, no greeting.";
const NEWS_OPENER =
  "Write one short, specific first line for a cold email to {{contact.first_name}}, {{contact.job_title}} at {{contact.company}}. Reference this recent news naturally, without congratulating: {{news.latest_title}}. Max 25 words, no greeting.";
const FIT_PROMPT =
  "Is {{contact.company}} ({{contact.company_website}}) a fit for what we sell? Job title: {{contact.job_title}}. Answer Fit or Not a fit.";

const COMMENTER_FIT_PROMPT =
  "Someone commented on our post to get a free resource. Is this person a fit for what we sell? Headline: {{trigger.row.headline}}. Job title: {{contact.job_title}} at {{contact.company}}. Their comment: {{trigger.row.comment}}. Answer Fit or Not a fit.";

const writeOpener = (prompt: string) => n("opener", "ai", "Write the opener", { use_case: "content", model: SONNET, prompt });
const saveOpener = () => n("save", "update_contact", "Save the opener", { fields: {}, custom_fields: [{ key: "icebreaker", value: "{{opener.value}}" }] });
const startSequence = () => n("seq", "enroll_sequence", "Start an email sequence", {});
const startLinkedIn = () => n("li", "enroll_campaign", "Add to a LinkedIn automation", {});
const findContact = () => n("find", "find_or_create_contact", "Find or create contact", {
  fields: { primary_email: "{{trigger.email}}", first_name: "{{trigger.first_name}}", last_name: "{{trigger.last_name}}", company: "{{trigger.company}}" },
});
const findWorkEmail = () => n("email", "waterfall", "Find a work email", {
  kind: "email",
  providers: EMAIL_PROVIDERS,
  inputs: { full_name: "{{contact.display_name}}", company_name: "{{contact.company}}", company_domain: "{{contact.company_website}}", linkedin_url: "{{contact.primary_linkedin_url}}" },
});
const judgeFit = () => n("fit", "ai", "Judge the fit", { use_case: "classify", prompt: FIT_PROMPT, categories: ["Fit", "Not a fit"] });
const isFit = () => n("check", "condition", "Is a fit?", { match: "all", rules: [{ left: "fit.value", op: "equals", value: "Fit" }] });
const research = () => n("research", "ai", "Research the company", {
  use_case: "web",
  model: SONNET,
  prompt: "Find what {{contact.company}} ({{contact.company_website}}) sells and who to, in one sentence.",
});

// ---------- Campaign sequences ----------

/** Lays nodes out down a column; `col` 1 is the second branch. */
function at(type: SequenceNodeType, id: string, row: number, data: Record<string, unknown> = {}, col = 0): SequenceNode {
  const node = createNode(type, { x: 250 + col * 320, y: 50 + row * 140 }, id);
  return { ...node, data: { ...node.data, ...data } } as SequenceNode;
}
const wait = (id: string, row: number, days: number) => at("delay", id, row, { days, hours: 0, minutes: 0 });

/**
 * Database reactivation: WhatsApp template (optional, added in the builder) then two texts.
 * Replies go to the campaign's AI agent, picked in the builder's settings.
 */
function databaseReactivation(): CampaignTemplate {
  const { nodes, edges } = buildDbrSequence({
    ...DBR_DEFAULTS, whatsappTemplateId: null, whatsappTemplateName: null, aiReplies: true, agentProfileId: null,
  });
  return {
    campaignType: "sms_whatsapp" as CampaignType,
    primaryChannel: "sms" as CampaignTemplate["primaryChannel"],
    sequenceNodes: nodes as unknown as SequenceNode[],
    sequenceEdges: edges as unknown as SequenceEdge[],
  };
}

/** A positive cold email reply moves to text or LinkedIn and the campaign's AI agent carries it. */
function positiveReply(): CampaignTemplate {
  const { nodes, edges, entryTriggers } = buildPositiveReplySequence({
    whatsappTemplateId: null,
    whatsappTemplateName: null,
    text: POSITIVE_REPLY_DEFAULTS.text,
    linkedinMessage: POSITIVE_REPLY_DEFAULTS.linkedinMessage,
    waitMinutes: POSITIVE_REPLY_DEFAULTS.waitMinutes,
    emailFallback: true,
    agentProfileId: null,
  });
  return {
    campaignType: "multi_channel",
    primaryChannel: "sms" as CampaignTemplate["primaryChannel"],
    sequenceNodes: nodes as unknown as SequenceNode[],
    sequenceEdges: edges as unknown as SequenceEdge[],
    entryTriggers,
  };
}

function connectThenMessage(): CampaignTemplate {
  const nodes = [
    at("start", "start", 0),
    at("viewProfile", "view", 1),
    wait("wait-1", 2, 1),
    at("connectionRequest", "connect", 3),
    at("conditionConnection", "accepted", 4, { withinDays: 14 }),
    at("message", "message-1", 5),
    wait("wait-2", 6, 3),
    at("message", "message-2", 7),
    at("end", "end", 8),
    at("end", "end-not-accepted", 5, {}, 1),
  ];
  const edges = [
    createEdge("start", "view"), createEdge("view", "wait-1"), createEdge("wait-1", "connect"), createEdge("connect", "accepted"),
    createEdge("accepted", "message-1", "accepted"), createEdge("message-1", "wait-2"), createEdge("wait-2", "message-2"), createEdge("message-2", "end"),
    createEdge("accepted", "end-not-accepted", "notAccepted"),
  ];
  return { campaignType: "linkedin_only", primaryChannel: "linkedin", sequenceNodes: nodes, sequenceEdges: edges };
}

function linkedInThenEmail(): CampaignTemplate {
  const nodes = [
    at("start", "start", 0),
    at("connectionRequest", "connect", 1),
    at("conditionConnection", "accepted", 2, { withinDays: 14 }),
    at("message", "message-1", 3),
    at("end", "end", 4),
    at("sendToZapMail", "to-sequence", 3, { enrollmentMode: "existing" }, 1),
    at("end", "end-email", 4, {}, 1),
  ];
  const edges = [
    createEdge("start", "connect"), createEdge("connect", "accepted"),
    createEdge("accepted", "message-1", "accepted"), createEdge("message-1", "end"),
    createEdge("accepted", "to-sequence", "notAccepted"), createEdge("to-sequence", "end-email"),
  ];
  return { campaignType: "multi_channel", primaryChannel: "linkedin", sequenceNodes: nodes, sequenceEdges: edges };
}

// ---------- Email sequence steps ----------

const threeTouchEmail = (): EmailSequenceStep[] => [
  getDefaultEmailStep(0),
  getDefaultDelayStep(1, 72),
  getDefaultEmailStep(2),
  getDefaultDelayStep(3, 96),
  getDefaultEmailStep(4),
];

// ---------- The catalog ----------

const workflow = (graph: () => WfGraph): Build => ({ engine: "workflow", graph });

const RAW: Array<Omit<AutomationTemplate, "preview">> = [
  {
    id: "funding", group: "signals", startsWhen: "signal",
    title: "Reach out after a funding round",
    d: "When a company raises, AI writes an opener about the round and they start your email sequence.",
    build: workflow(() => line(onSignal(["funding"]), writeOpener(SIGNAL_OPENER), saveOpener(), startSequence())),
  },
  {
    id: "hiring", group: "signals", startsWhen: "signal",
    title: "Reach companies hiring for sales",
    d: "When a company posts sales or marketing roles, open with the hire and start your email sequence.",
    build: workflow(() => line(onSignal(["growth", "hiring"]), writeOpener(SIGNAL_OPENER), saveOpener(), startSequence())),
  },
  {
    id: "acquisition", group: "signals", startsWhen: "signal",
    title: "Reach out after an acquisition",
    d: "When a company buys or is bought, AI writes an opener and they join your LinkedIn automation.",
    build: workflow(() => line(onSignal(["acquisition"]), writeOpener(SIGNAL_OPENER), saveOpener(), startLinkedIn())),
  },
  {
    id: "lead_magnet", group: "inbound", startsWhen: "inbox",
    title: "Send a lead magnet to commenters",
    d: "Someone comments your keyword on a post. Reply, DM them the resource once connected, then find a work email for the ones who fit your ICP.",
    build: workflow(() => line(onComment(),
      n("reply", "reply_to_comment", "Reply to the comment", { mode: "point_to_dm", link_type: "email_gate", link_url: "" }),
      n("dm", "send_dm", "Send DM", { message: "Hey {name}, thanks for asking! Here’s the resource: {link}\n\nWhat are you trying to improve in client acquisition right now: finding the right buyers, getting replies, or turning replies into calls?", wait_for_connection: true, ai_enabled: true, link_url: "" }),
      n("fit", "ai", "Judge the fit", { use_case: "classify", categories: ["Fit", "Not a fit"], prompt: COMMENTER_FIT_PROMPT }),
      isFit(),
      findWorkEmail(),
      n("save", "update_contact", "Save the email", { fields: { primary_email: "{{email.value}}" }, custom_fields: [] }))),
  },
  {
    id: "inbound_qualify", group: "inbound", startsWhen: "webhook",
    title: "Qualify inbound leads in seconds",
    d: "A form sends a lead. Find their work email, let AI judge the fit, and start good fits on a sequence.",
    build: workflow(() => line(onWebhook(), findContact(), findWorkEmail(), judgeFit(), isFit(), startSequence())),
  },
  {
    id: "inbound_slack", group: "inbound", startsWhen: "webhook",
    title: "Brief sales on Slack about new leads",
    d: "A form sends a lead. AI researches their company and posts a short brief to your Slack channel.",
    build: workflow(() => line(onWebhook(), findContact(), research(), n("slack", "slack", "Post to Slack", {
      webhook_url: "",
      text: "New lead: {{contact.display_name}}, {{contact.job_title}} at {{contact.company}}. {{research.value}}",
    }))),
  },
  {
    id: "list_research", group: "lists", startsWhen: "segment",
    title: "Research everyone who joins a list",
    d: "AI reads each company's website and saves what they sell on the contact.",
    build: workflow(() => line(onListJoin(), research(), n("save", "update_contact", "Save on the contact", {
      fields: {}, custom_fields: [{ key: "what_they_sell", value: "{{research.value}}" }],
    }))),
  },
  {
    id: "list_emails", group: "lists", startsWhen: "segment",
    title: "Find work emails for a list",
    d: "Run an email waterfall on everyone who joins and save the emails it finds.",
    build: workflow(() => line(onListJoin(), findWorkEmail(), n("save", "update_contact", "Save the email", {
      fields: { primary_email: "{{email.value}}" }, custom_fields: [],
    }))),
  },
  {
    id: "list_fit", group: "lists", startsWhen: "segment",
    title: "Score fit with AI before outreach",
    d: "AI judges each new person against what you sell. Good fits start your email sequence.",
    build: workflow(() => line(onListJoin(), judgeFit(), isFit(), startSequence())),
  },
  {
    id: "list_news", group: "lists", startsWhen: "segment",
    title: "Open with their company's latest news",
    d: "Check each company for recent funding, hiring or deals, write an opener about it, then start a sequence.",
    build: workflow(() => line(
      onListJoin(),
      n("news", "company_signals", "Check company news", { signal_types: [], since_days: 90, domain: "{{contact.company_website}}", company: "{{contact.company}}" }),
      n("has-news", "condition", "Any news?", { match: "all", rules: [{ left: "news.found", op: "is_true", value: "" }] }),
      writeOpener(NEWS_OPENER), saveOpener(), startSequence(),
    )),
  },
  {
    id: "positive_reply", group: "inbound", startsWhen: "inbox",
    title: "Move a positive email reply to text",
    d: "When someone replies yes to a cold email, text them or message them on LinkedIn and let your AI agent book the call.",
    build: { engine: "campaign", campaign: positiveReply },
  },
  {
    id: "dbr", group: "lists", startsWhen: "segment",
    title: "Reactivate old leads by text",
    d: "Two short texts, with an optional WhatsApp template first. A reply stops it and your AI agent answers.",
    build: { engine: "campaign", campaign: databaseReactivation },
  },
  {
    id: "li_connect", group: "outreach", startsWhen: "segment",
    title: "Connect on LinkedIn, then follow up",
    d: "View their profile, send a request, then two messages once they accept.",
    build: { engine: "campaign", campaign: connectThenMessage },
  },
  {
    id: "li_then_email", group: "outreach", startsWhen: "segment",
    title: "LinkedIn first, email if they don't accept",
    d: "Send a request. If they accept, message them. If not within 14 days, start your email sequence.",
    build: { engine: "campaign", campaign: linkedInThenEmail },
  },
  {
    id: "cold_email", group: "outreach", startsWhen: "segment",
    title: "Cold email in three touches",
    d: "Three emails over a week from your mailbox pool. Follow-ups reply in the same thread.",
    build: { engine: "sequence", steps: threeTouchEmail },
  },
];

const HIDDEN_IN_PREVIEW = new Set(["trigger", "start", "end"]);

function previewOf(build: Build): string[] {
  if (build.engine === "workflow") return build.graph().nodes.map((x) => x.type).filter((t) => !HIDDEN_IN_PREVIEW.has(t));
  if (build.engine === "campaign") {
    // Every step, top to bottom then left to right, so both branches show.
    return [...build.campaign().sequenceNodes]
      .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
      .map((x) => x.type as string)
      .filter((t) => !HIDDEN_IN_PREVIEW.has(t));
  }
  return build.steps().map((s) => s.type);
}

export const AUTOMATION_TEMPLATES: AutomationTemplate[] = RAW.map((t) => ({ ...t, preview: previewOf(t.build) }));

/** Campaign template by id, for /campaigns/new?template=… */
export function campaignTemplate(id: string | null): (CampaignTemplate & { name: string }) | null {
  const t = AUTOMATION_TEMPLATES.find((x) => x.id === id);
  return t && t.build.engine === "campaign" ? { name: t.title, ...t.build.campaign() } : null;
}
