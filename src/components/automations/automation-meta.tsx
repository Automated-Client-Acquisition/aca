import {
  AtSign, Bot, Briefcase, Building2, CalendarDays, Clock, CornerDownRight, Eye, FileText, Flame, Forward, GitBranch, Globe, Hand, Hash,
  Instagram, Landmark, Linkedin, ListPlus, Mail, MailCheck, MessageCircle, MessageSquare, Pencil, Radar, Search, Send, Shuffle,
  Smartphone, Sparkles, Split, ThumbsUp, UserCheck, UserPlus, Webhook, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Automation, AutomationChannel, AutomationKind, AutomationStatus, StartsWhen } from "@/hooks/useAutomations";

type IconT = typeof Mail;

// Step tones: outreach steps take their channel's color, data steps amber,
// logic and waits stay neutral. Same scheme as the builder mockup.
const T = {
  linkedin: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  email: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  whatsapp: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  instagram: "border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300",
  sms: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
  telegram: "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  data: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  logic: "bg-background text-muted-foreground",
};

const STEP: Record<string, { icon: IconT; tone: string; label: string }> = {
  // Campaign builder (src/lib/sequence-utils.ts)
  connectionRequest: { icon: UserPlus, tone: T.linkedin, label: "LinkedIn connect" },
  message: { icon: MessageSquare, tone: T.linkedin, label: "LinkedIn message" },
  inmail: { icon: Mail, tone: T.linkedin, label: "InMail" },
  viewProfile: { icon: Eye, tone: T.linkedin, label: "View profile" },
  follow: { icon: UserCheck, tone: T.linkedin, label: "Follow" },
  likePost: { icon: ThumbsUp, tone: T.linkedin, label: "Like a post" },
  warmupEngagement: { icon: Flame, tone: T.linkedin, label: "Warm up" },
  email: { icon: Mail, tone: T.email, label: "Email" },
  sendToSmartlead: { icon: Forward, tone: T.email, label: "Send to Smartlead" },
  sendToInstantly: { icon: Forward, tone: T.email, label: "Send to Instantly" },
  sendToPlusVibe: { icon: Forward, tone: T.email, label: "Send to PlusVibe" },
  sendToLeadConnector: { icon: Forward, tone: T.email, label: "Send to LeadConnector" },
  // Legacy internal name: this step enrolls the person in an email sequence.
  sendToZapMail: { icon: Mail, tone: T.email, label: "Start a sequence" },
  whatsappMessage: { icon: MessageCircle, tone: T.whatsapp, label: "WhatsApp message" },
  whatsappTemplate: { icon: MessageCircle, tone: T.whatsapp, label: "WhatsApp template" },
  whatsappCheckNumber: { icon: MessageCircle, tone: T.whatsapp, label: "Check WhatsApp" },
  instagramDm: { icon: Instagram, tone: T.instagram, label: "Instagram DM" },
  instagramFollow: { icon: Instagram, tone: T.instagram, label: "Instagram follow" },
  instagramLikePost: { icon: Instagram, tone: T.instagram, label: "Instagram like" },
  smsMessage: { icon: Smartphone, tone: T.sms, label: "SMS" },
  telegramMessage: { icon: Send, tone: T.telegram, label: "Telegram" },
  findEmail: { icon: AtSign, tone: T.data, label: "Find email" },
  verifyEmail: { icon: MailCheck, tone: T.data, label: "Verify email" },
  analyzeContact: { icon: Search, tone: T.data, label: "Research" },
  generateEmails: { icon: Sparkles, tone: T.data, label: "Write emails" },
  addToList: { icon: ListPlus, tone: T.data, label: "Add to segment" },
  createNotionPage: { icon: FileText, tone: T.data, label: "Notion page" },
  scheduleMeeting: { icon: CalendarDays, tone: T.logic, label: "Book a meeting" },
  handoffToAgent: { icon: Bot, tone: T.logic, label: "Hand to agent" },
  delay: { icon: Clock, tone: T.logic, label: "Wait" },
  switchChannel: { icon: Shuffle, tone: T.logic, label: "Switch channel" },
  routeByChannel: { icon: Shuffle, tone: T.logic, label: "Route by channel" },
  goTo: { icon: CornerDownRight, tone: T.logic, label: "Go to" },
  // Email sequences
  ab_test: { icon: Split, tone: T.email, label: "A/B test" },
  // Workflows
  ai: { icon: Sparkles, tone: T.data, label: "AI step" },
  agent: { icon: Bot, tone: T.data, label: "Research with agent" },
  waterfall: { icon: AtSign, tone: T.data, label: "Find and verify email" },
  update_contact: { icon: Pencil, tone: T.data, label: "Update contact" },
  find_or_create_contact: { icon: UserPlus, tone: T.data, label: "Find or create contact" },
  add_to_list: { icon: ListPlus, tone: T.data, label: "Add to segment" },
  company_signals: { icon: Building2, tone: T.data, label: "Company signals" },
  company_investors: { icon: Landmark, tone: T.data, label: "Find investors" },
  vc_portfolio: { icon: Briefcase, tone: T.data, label: "Fund portfolio and team" },
  enroll_sequence: { icon: Mail, tone: T.email, label: "Start a sequence" },
  enroll_campaign: { icon: Zap, tone: T.linkedin, label: "Start an automation" },
  slack: { icon: Hash, tone: T.logic, label: "Slack" },
  http: { icon: Globe, tone: T.logic, label: "Webhook call" },
  condition: { icon: GitBranch, tone: T.logic, label: "Branch" },
  reply_to_comment: { icon: MessageCircle, tone: T.linkedin, label: "Reply to the comment" },
  send_dm: { icon: Send, tone: T.linkedin, label: "Send DM" },
};

function stepMeta(type: string) {
  if (STEP[type]) return STEP[type];
  if (type.startsWith("condition")) return { icon: GitBranch, tone: T.logic, label: "Branch" };
  return { icon: Zap, tone: T.logic, label: type };
}

export function StepChain({ steps, max = 6, size = "sm" }: { steps: string[]; max?: number; size?: "sm" | "md" }) {
  if (!steps.length) return <span className="text-xs text-muted-foreground/60">No steps yet</span>;
  const shown = steps.slice(0, max);
  const md = size === "md";
  return (
    <span className="flex items-center gap-1">
      {shown.map((type, i) => {
        const m = stepMeta(type);
        return (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className={cn("h-px bg-border", md ? "w-2.5" : "w-2")} />}
            <span title={m.label} className={cn("grid place-items-center border", md ? "h-7 w-7 rounded-md" : "h-5 w-5 rounded", m.tone)}>
              <m.icon className={md ? "h-3.5 w-3.5" : "h-3 w-3"} />
            </span>
          </span>
        );
      })}
      {steps.length > max && <span className="ml-1 text-xs text-muted-foreground">+{steps.length - max}</span>}
    </span>
  );
}

export const STARTS_WHEN: Record<StartsWhen, { label: string; icon: IconT; tone: string }> = {
  segment: { label: "Joins a segment", icon: ListPlus, tone: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  signal: { label: "Buying signal", icon: Radar, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  inbox: { label: "Message or comment", icon: MessageSquare, tone: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  webhook: { label: "Form or webhook", icon: Webhook, tone: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  hand: { label: "Added by hand", icon: Hand, tone: "bg-muted text-muted-foreground" },
};

export function StartsWhenChips({ tokens }: { tokens: StartsWhen[] }) {
  const first = STARTS_WHEN[tokens[0]] ?? STARTS_WHEN.hand;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className={cn("inline-flex min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium", first.tone)}>
        <first.icon className="h-3 w-3 shrink-0" /><span className="truncate">{first.label}</span>
      </span>
      {tokens.length > 1 && (
        <span className="shrink-0 text-xs text-muted-foreground" title={tokens.slice(1).map((t) => STARTS_WHEN[t]?.label ?? t).join(", ")}>
          +{tokens.length - 1}
        </span>
      )}
    </span>
  );
}

const STATUS: Record<AutomationStatus, { label: string; tone: string; dot: string }> = {
  live: { label: "Live", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  paused: { label: "Paused", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  draft: { label: "Draft", tone: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/50" },
  done: { label: "Finished", tone: "bg-sky-500/10 text-sky-700 dark:text-sky-400", dot: "bg-sky-500" },
};

export function AutomationStatusBadge({ status }: { status: AutomationStatus }) {
  const s = STATUS[status] ?? STATUS.draft;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />{s.label}
    </span>
  );
}

export const CHANNELS: Array<{ value: AutomationChannel; label: string; icon: IconT }> = [
  { value: "linkedin", label: "LinkedIn", icon: Linkedin },
  { value: "email", label: "Email", icon: Mail },
  { value: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { value: "instagram", label: "Instagram", icon: Instagram },
  { value: "sms", label: "SMS", icon: Smartphone },
  { value: "telegram", label: "Telegram", icon: Send },
];

export const KIND_LABEL: Record<AutomationKind, string> = {
  campaign: "Outreach",
  sequence: "Email sequence",
  workflow: "Research and enrich",
};

/** Which channels an automation reaches people on, for the picker's subtitle. */
export function channelSummary(a: Pick<Automation, "kind" | "channels">) {
  if (a.kind === "workflow") return "No outreach";
  const names = CHANNELS.filter((c) => a.channels.includes(c.value)).map((c) => c.label);
  return names.length ? names.join(", ") : "No outreach steps yet";
}
