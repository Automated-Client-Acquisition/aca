import { getMailboxStatusInfo, isStillWarming, MIN_POOL_HEALTH_SCORE } from "@/lib/mailbox-status";
import type { EmailMailbox } from "@/types/email";

export function senderBlockReason(mailbox: EmailMailbox, blockedDomains: ReadonlySet<string>) {
  if (mailbox.sending_domain_id && blockedDomains.has(mailbox.sending_domain_id)) return "Domain on hold";
  if (mailbox.status === "warming") return "Warming up";
  if (mailbox.status === "paused") {
    const reason = getMailboxStatusInfo(mailbox).reason;
    return reason && !reason.startsWith("Paused") ? `Paused: ${reason}` : "Paused";
  }
  if (mailbox.status !== "ready" || !mailbox.imap_connected) {
    return getMailboxStatusInfo(mailbox).reason ?? "Not connected";
  }
  if (isStillWarming(mailbox)) return "Warming up";
  if ((mailbox.health_score ?? 0) < MIN_POOL_HEALTH_SCORE) return "Low mailbox health";
  if (!(mailbox.daily_limit > 0)) return "Sending limit is zero";
  return null;
}

export function remainingSenderCapacity(mailbox: Pick<EmailMailbox, "daily_limit" | "daily_sent">) {
  return Math.max(0, (mailbox.daily_limit ?? 0) - (mailbox.daily_sent ?? 0));
}

export function sameSenderSelection(left: ReadonlySet<string>, right: ReadonlySet<string>) {
  return left.size === right.size && [...left].every((id) => right.has(id));
}
