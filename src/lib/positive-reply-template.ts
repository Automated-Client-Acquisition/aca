import { createEntryRule, type CampaignEntryRule } from "@/lib/campaign-entry";
import type { RouteChannel } from "@/lib/sequence-utils";

/**
 * "Positive reply → text + AI": someone answers a cold email positively, we move the
 * conversation to their phone (or LinkedIn) and the AI agent carries it from there.
 *
 *   trigger: Positive reply (email)
 *   start → wait → Route by Channel
 *     WhatsApp Business → approved template → hand off (whatsapp) → end
 *     SMS               → text              → hand off (sms)      → end
 *     WhatsApp (Unipile)→ message           → hand off (whatsapp) → end
 *     LinkedIn          → message           → hand off (linkedin) → end
 *     none              → hand off (email): the agent answers the email thread → end
 *
 * Route by Channel skips channels the campaign has no sender on, so unused branches
 * cost nothing. Each hand-off links the email thread, so the agent knows what they
 * said yes to. The phone usually comes from their email signature.
 */

export interface PositiveReplyTemplateOptions {
  /** Approved WhatsApp Business template; without one the WhatsApp Business branch is left out */
  whatsappTemplateId?: string | null;
  whatsappTemplateName?: string | null;
  /** Used for SMS and for WhatsApp through a linked phone */
  text: string;
  /** null leaves the LinkedIn branch out */
  linkedinMessage: string | null;
  /** Wait before the first message, in minutes */
  waitMinutes: number;
  /** When no channel reaches them, the agent answers the email thread instead */
  emailFallback: boolean;
  agentProfileId?: string | null;
}

export const POSITIVE_REPLY_DEFAULTS = {
  text: "Hi {{first_name}}, thanks for getting back to me on email. Is it easier to sort out a time here? What day suits you for a quick call?",
  linkedinMessage:
    "Hi {{first_name}}, thanks for your reply to my email. Happy to carry on here if that's easier. What day suits you for a quick call?",
  waitMinutes: 15,
} as const;

interface TemplateNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

interface TemplateEdge {
  id: string;
  type: "sequenceEdge";
  source: string;
  target: string;
  sourceHandle: string;
}

export function buildPositiveReplySequence(opts: PositiveReplyTemplateOptions): {
  nodes: TemplateNode[];
  edges: TemplateEdge[];
  entryTriggers: CampaignEntryRule[];
} {
  const nodes: TemplateNode[] = [];
  const edges: TemplateEdge[] = [];
  const link = (source: string, target: string, sourceHandle = "default") =>
    edges.push({ id: `edge-${source}-${target}-${sourceHandle}`, type: "sequenceEdge", source, target, sourceHandle });
  const handoff = (id: string, channel: string, x: number, y: number) =>
    nodes.push({
      id,
      type: "handoffToAgent",
      position: { x, y },
      // Continue (to end) and skip quietly when the send before it was skipped
      data: { agentProfileId: opts.agentProfileId ?? null, exitAfterHandoff: false, channel, continueOnFailure: true },
    });

  type Branch = { channel: RouteChannel | "none"; send?: { type: string; data: Record<string, unknown> }; handoffChannel: string };
  const branches: Branch[] = [];
  if (opts.whatsappTemplateId) {
    branches.push({
      channel: "whatsapp_business",
      send: {
        type: "whatsappTemplate",
        data: { templateId: opts.whatsappTemplateId, templateName: opts.whatsappTemplateName ?? undefined, continueOnFailure: true },
      },
      handoffChannel: "whatsapp",
    });
  }
  branches.push({
    channel: "sms",
    send: { type: "smsMessage", data: { message: opts.text, messageVariations: [], continueOnFailure: true } },
    handoffChannel: "sms",
  });
  branches.push({
    channel: "whatsapp",
    send: { type: "whatsappMessage", data: { message: opts.text, messageVariations: [], continueOnFailure: true } },
    handoffChannel: "whatsapp",
  });
  if (opts.linkedinMessage) {
    branches.push({
      channel: "linkedin",
      send: { type: "message", data: { message: opts.linkedinMessage, messageVariations: [], continueOnFailure: true } },
      handoffChannel: "linkedin",
    });
  }
  if (opts.emailFallback) branches.push({ channel: "none", handoffChannel: "email" });

  const width = 320;
  const left = 450 - ((branches.length - 1) * width) / 2;
  nodes.push({ id: "start", type: "start", position: { x: 450, y: 0 }, data: {} });
  nodes.push({
    id: "pr-wait",
    type: "delay",
    position: { x: 450, y: 160 },
    data: { days: 0, hours: Math.floor(opts.waitMinutes / 60), minutes: opts.waitMinutes % 60 },
  });
  nodes.push({
    id: "pr-route",
    type: "routeByChannel",
    position: { x: 450, y: 320 },
    data: {
      channels: branches.filter((b) => b.channel !== "none").map((b) => b.channel),
      requireSender: true,
      verifyOnUnipile: false,
      entryChannelFirst: false,
    },
  });
  link("start", "pr-wait");
  link("pr-wait", "pr-route");

  branches.forEach((b, i) => {
    const x = left + i * width;
    const key = b.channel.replace("_", "-");
    const handoffId = `pr-ai-${key}`;
    const endId = `pr-end-${key}`;
    if (b.send) {
      const sendId = `pr-send-${key}`;
      nodes.push({ id: sendId, type: b.send.type, position: { x, y: 480 }, data: b.send.data });
      link("pr-route", sendId, b.channel);
      handoff(handoffId, b.handoffChannel, x, 640);
      link(sendId, handoffId);
    } else {
      handoff(handoffId, b.handoffChannel, x, 480);
      link("pr-route", handoffId, "none");
    }
    nodes.push({ id: endId, type: "end", position: { x, y: b.send ? 800 : 640 }, data: {} });
    link(handoffId, endId);
  });
  if (!opts.emailFallback) {
    nodes.push({ id: "pr-end-none", type: "end", position: { x: left + branches.length * width, y: 480 }, data: {} });
    link("pr-route", "pr-end-none", "none");
  }

  return { nodes, edges, entryTriggers: [createEntryRule("reply_intent")] };
}
