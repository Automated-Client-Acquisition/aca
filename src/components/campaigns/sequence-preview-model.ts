import {
  ArrowRightLeft,
  Bot,
  Brain,
  Calendar,
  Clock,
  CornerDownLeft,
  Eye,
  FileText,
  Flag,
  GitBranch,
  Heart,
  Instagram,
  Linkedin,
  ListPlus,
  Mail,
  MailCheck,
  MailPlus,
  MessageCircle,
  MessageSquare,
  MessageSquareReply,
  MessageSquareText,
  PhoneCall,
  Play,
  Search,
  Send,
  Sparkles,
  Split,
  Target,
  ThumbsUp,
  UserCheck,
  UserPlus,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  NODE_TYPE_CONFIGS,
  getNodeSourceHandles,
  type SequenceNode,
  type SequenceEdge,
  type SequenceNodeType,
} from "@/lib/sequence-utils";

export const NODE_ICONS: Record<string, LucideIcon> = {
  ArrowRightLeft,
  Bot,
  Brain,
  Calendar,
  Clock,
  CornerDownLeft,
  Eye,
  FileText,
  Flag,
  GitBranch,
  Heart,
  Instagram,
  Linkedin,
  ListPlus,
  Mail,
  MailCheck,
  MailPlus,
  MessageCircle,
  MessageSquare,
  MessageSquareReply,
  MessageSquareText,
  PhoneCall,
  Play,
  Search,
  Send,
  Sparkles,
  Split,
  Target,
  ThumbsUp,
  UserCheck,
  UserPlus,
  Zap,
};

export function nodeIcon(node: SequenceNode): LucideIcon {
  const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
  return NODE_ICONS[config?.icon] || GitBranch;
}

const BRANCH_LABELS: Record<string, string> = {
  accepted: "Connected",
  notAccepted: "Not connected",
  replied: "Replied",
  noReply: "No reply",
  available: "Available",
  notAvailable: "Unavailable",
  hasWhatsapp: "On WhatsApp",
  noWhatsapp: "No WhatsApp",
  opened: "Opened",
  notOpened: "Not opened",
  clicked: "Clicked",
  notClicked: "Not clicked",
  enriched: "Email found",
  notEnriched: "No email",
  analyzed: "Analyzed",
  notAnalyzed: "Not analyzed",
  clean: "Valid email",
  risky: "Risky email",
  failed: "Invalid email",
  pass: "Fits ICP",
  fail: "Not a fit",
  open: "Open profile",
  notOpen: "Regular profile",
  closed: "Regular profile",
  interested: "Interested",
  meeting_booked: "Meeting booked",
  not_interested: "Not interested",
  out_of_office: "Out of office",
  auto_reply: "Auto reply",
  neutral: "Neutral",
  no_reply: "No reply",
  linkedin: "LinkedIn",
  email: "Email",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  whatsapp_business: "WhatsApp Business",
  telegram: "Telegram",
  sms: "SMS",
  none: "No channel",
  default: "Continue",
};

export function branchLabel(handle?: string | null) {
  if (!handle) return "Continue";
  return (
    BRANCH_LABELS[handle] ||
    handle.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ")
  );
}

const POSITIVE_BRANCHES = new Set([
  "accepted",
  "replied",
  "available",
  "hasWhatsapp",
  "opened",
  "clicked",
  "enriched",
  "analyzed",
  "clean",
  "pass",
  "open",
  "interested",
  "meeting_booked",
]);
const NEGATIVE_BRANCHES = new Set([
  "notAccepted",
  "noReply",
  "notAvailable",
  "noWhatsapp",
  "notOpened",
  "notClicked",
  "notEnriched",
  "notAnalyzed",
  "failed",
  "fail",
  "not_interested",
  "no_reply",
  "none",
]);

/** Dot color for an outcome route: green for the "yes" path, rose for "no". */
export function branchTone(handle: string) {
  if (POSITIVE_BRANCHES.has(handle)) return "bg-emerald-500";
  if (NEGATIVE_BRANCHES.has(handle)) return "bg-rose-500";
  if (handle === "risky") return "bg-amber-500";
  return "bg-violet-500";
}

export function nodeLabel(node: SequenceNode) {
  const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
  return (
    node.data?.customLabel || node.data?.label || config?.label || "Custom step"
  );
}

const CHANNEL_NAMES: Record<string, string> = {
  linkedin: "LinkedIn",
  email: "Email",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  telegram: "Telegram",
  sms: "SMS",
  messenger: "Messenger",
  twitter: "X",
};

const CATEGORY_NAMES: Record<string, string> = {
  action: "Action",
  control: "Control",
  condition: "Condition",
  terminal: "Step",
};

export function channelName(channel?: string) {
  return (channel && CHANNEL_NAMES[channel]) || channel || "";
}

/** The pill text under a step: its channel, or its category for channel-agnostic steps. */
export function nodeChannelLabel(node: SequenceNode) {
  const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
  if (!config) return "Step";
  if (config.channel === "any") return CATEGORY_NAMES[config.category] || "Step";
  return channelName(config.channel);
}

export interface StepTone {
  tile: string;
  accent: string;
  chip: string;
  dot: string;
}

const TONES = {
  sky: {
    tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    accent: "from-sky-500/70 to-blue-500/70",
    chip: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  blue: {
    tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    accent: "from-blue-500/70 to-indigo-500/70",
    chip: "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  violet: {
    tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    accent: "from-violet-500/70 to-fuchsia-500/70",
    chip: "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500",
  },
  amber: {
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    accent: "from-amber-500/70 to-orange-500/70",
    chip: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  emerald: {
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    accent: "from-emerald-500/70 to-green-500/70",
    chip: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  rose: {
    tile: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    accent: "from-rose-500/70 to-pink-500/70",
    chip: "border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  teal: {
    tile: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
    accent: "from-teal-500/70 to-cyan-500/70",
    chip: "border-teal-500/20 bg-teal-500/10 text-teal-700 dark:text-teal-300",
    dot: "bg-teal-500",
  },
  cyan: {
    tile: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    accent: "from-cyan-500/70 to-sky-500/70",
    chip: "border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    dot: "bg-cyan-500",
  },
  indigo: {
    tile: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    accent: "from-indigo-500/70 to-violet-500/70",
    chip: "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    dot: "bg-indigo-500",
  },
  slate: {
    tile: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
    accent: "from-slate-400/70 to-slate-500/70",
    chip: "border-slate-500/20 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    dot: "bg-slate-500",
  },
} satisfies Record<string, StepTone>;

const TYPE_TONES: Partial<Record<SequenceNodeType, keyof typeof TONES>> = {
  connectionRequest: "sky",
  message: "blue",
  inmail: "violet",
  viewProfile: "blue",
  follow: "blue",
  likePost: "blue",
  warmupEngagement: "blue",
  email: "amber",
  generateEmails: "amber",
  sendToZapMail: "amber",
  findEmail: "amber",
  verifyEmail: "amber",
  whatsappMessage: "emerald",
  whatsappTemplate: "emerald",
  instagramDm: "rose",
  instagramFollow: "rose",
  instagramLikePost: "rose",
  smsMessage: "teal",
  telegramMessage: "cyan",
  handoffToAgent: "indigo",
  analyzeContact: "indigo",
  scheduleMeeting: "emerald",
  delay: "slate",
  goTo: "slate",
  switchChannel: "slate",
};

const CHANNEL_TONES: Record<string, keyof typeof TONES> = {
  linkedin: "blue",
  email: "amber",
  whatsapp: "emerald",
  instagram: "rose",
  sms: "teal",
  telegram: "cyan",
};

export function stepTone(node: SequenceNode): StepTone {
  const type = node.type as SequenceNodeType;
  const config = NODE_TYPE_CONFIGS[type];
  if (TYPE_TONES[type]) return TONES[TYPE_TONES[type]!];
  if (config?.category === "condition") return TONES.violet;
  if (config?.channel && CHANNEL_TONES[config.channel])
    return TONES[CHANNEL_TONES[config.channel]];
  return TONES.slate;
}

export function channelTone(channel: string): StepTone {
  return TONES[CHANNEL_TONES[channel] || "slate"];
}

/** Total delay a step adds before the next one, in minutes. */
export function delayMinutes(node: SequenceNode) {
  if (node.type !== "delay") return 0;
  const data = (node.data ?? {}) as {
    days?: number;
    hours?: number;
    minutes?: number;
  };
  return (
    (Number(data.days) || 0) * 1440 +
    (Number(data.hours) || 0) * 60 +
    (Number(data.minutes) || 0)
  );
}

/**
 * Earliest time (minutes after entry) a contact can reach each step, following
 * the routing edges from the start and adding each wait step's delay.
 */
export function computeArrivalMinutes(
  nodes: SequenceNode[],
  edges: SequenceEdge[],
): Map<string, number> {
  const arrival = new Map<string, number>();
  const start = nodes.find((node) => node.type === "start");
  if (!start) return arrival;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  arrival.set(start.id, 0);
  const queue = [start.id];
  while (queue.length) {
    const id = queue.shift()!;
    const node = byId.get(id);
    if (!node) continue;
    const leave = (arrival.get(id) ?? 0) + delayMinutes(node);
    for (const edge of edges) {
      if (edge.source !== id || !byId.has(edge.target)) continue;
      const known = arrival.get(edge.target);
      if (known === undefined || leave < known) {
        arrival.set(edge.target, leave);
        queue.push(edge.target);
      }
    }
  }
  return arrival;
}

export function dayNumber(minutes: number) {
  return Math.floor(minutes / 1440) + 1;
}

export function stepContent(node: SequenceNode): {
  summary: string;
  content?: string;
  subject?: string;
  isPrompt?: boolean;
  variantCount?: number;
  missingConfiguration?: boolean;
} {
  const data = (node.data ?? {}) as {
    days?: number;
    hours?: number;
    minutes?: number;
    minScore?: number;
    threshold?: number;
    messageMode?: string;
    emailMode?: string;
    sequenceMode?: string;
    prompt?: string;
    emailPrompt?: string;
    message?: string;
    body?: string;
    emailBody?: string;
    commentTemplates?: string[];
    bodyTemplate?: string;
    subject?: string;
    emailSubject?: string;
    targetChannel?: string;
    sequenceName?: string;
    existingSequenceName?: string;
    listName?: string;
    targetNodeId?: string;
    emailCount?: number;
    scoreType?: string;
    promptVariations?: string[];
    messageVariations?: (string | { subject?: string; message?: string })[];
    bodyVariations?: string[];
    subjectVariations?: string[];
  };
  const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
  if (!node.data && config?.category !== "terminal")
    return {
      summary: "Step configuration is missing. Open the editor to review it.",
      missingConfiguration: true,
    };
  if (node.type === "delay") {
    const parts = [
      data.days && `${data.days} day${data.days === 1 ? "" : "s"}`,
      data.hours && `${data.hours} hour${data.hours === 1 ? "" : "s"}`,
      data.minutes && `${data.minutes} minute${data.minutes === 1 ? "" : "s"}`,
    ].filter(Boolean);
    return {
      summary: parts.length
        ? `Wait ${parts.join(", ")}`
        : "Continue without a delay",
    };
  }
  const isPrompt =
    node.type === "generateEmails" ||
    data.messageMode === "prompt" ||
    data.emailMode === "prompt" ||
    data.sequenceMode === "prompt";
  const baseContent = isPrompt
    ? data.prompt || data.emailPrompt
    : data.message ||
      data.body ||
      data.emailBody ||
      data.commentTemplates?.[0] ||
      data.bodyTemplate;
  const variants = (
    isPrompt
      ? data.promptVariations || []
      : [...(data.messageVariations || []), ...(data.bodyVariations || [])]
  ).filter((variant) =>
    typeof variant === "string" ? !!variant.trim() : !!variant?.message?.trim(),
  );
  const firstVariant = variants[0];
  const content = baseContent?.trim()
    ? baseContent
    : typeof firstVariant === "string"
      ? firstVariant
      : firstVariant?.message;
  const subject =
    data.subject ||
    data.emailSubject ||
    data.subjectVariations?.find((variation) => !!variation?.trim()) ||
    (typeof firstVariant === "object" ? firstVariant?.subject : undefined);
  const variantCount = (baseContent?.trim() ? 1 : 0) + variants.length;
  if (content)
    return {
      summary: isPrompt
        ? "Personalized with AI"
        : String(content)
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim(),
      content: String(content),
      subject,
      isPrompt,
      variantCount,
    };
  if (node.type === "conditionIcpScore")
    return {
      summary: `Minimum ${data.scoreType === "dm" ? "decision-maker" : "ICP"} score: ${data.minScore ?? data.threshold ?? 0}`,
    };
  if (node.type === "switchChannel")
    return {
      summary: `Continue on ${data.targetChannel || "the selected channel"}`,
    };
  if (data.sequenceName) return { summary: data.sequenceName };
  if (data.existingSequenceName)
    return { summary: `Enroll in ${data.existingSequenceName}` };
  if (data.listName) return { summary: `Add to ${data.listName}` };
  if (node.type === "goTo")
    return {
      summary: data.targetNodeId
        ? "Jump to the configured target step"
        : "No jump target configured",
    };
  return {
    summary: config?.description || "Open the editor to configure this step",
  };
}

/** Message HTML to readable plain text, keeping paragraph breaks. */
export function plainMessage(content: string) {
  return content
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function isBranching(node: SequenceNode) {
  return getNodeSourceHandles(node).length > 1;
}

export function effectivePreviewEdges(
  nodes: SequenceNode[],
  edges: SequenceEdge[],
): SequenceEdge[] {
  const jumps = new Set(
    nodes.filter((node) => node.type === "goTo").map((node) => node.id),
  );
  // Go To execution follows targetNodeId, even when its stored visual edge is
  // missing or stale. Keep ordinary edges and draw only the effective jump.
  const effective = edges.filter((edge) => !jumps.has(edge.source));
  for (const node of nodes.filter((step) => step.type === "goTo")) {
    const targetId = (node.data as { targetNodeId?: string } | null)
      ?.targetNodeId;
    if (!targetId || !nodes.some((target) => target.id === targetId)) continue;
    const savedEdge = edges.find(
      (edge) => edge.source === node.id && edge.target === targetId,
    );
    effective.push(
      savedEdge || {
        id: `preview-jump-${node.id}-${targetId}`,
        source: node.id,
        target: targetId,
        sourceHandle: "default",
        label: "Jump to step",
      },
    );
  }
  return effective;
}
