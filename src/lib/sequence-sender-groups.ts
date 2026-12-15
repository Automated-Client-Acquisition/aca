import type { EmailMailbox, MailboxSelectionConfig } from "@/types/email";
import { remainingSenderCapacity, senderBlockReason } from "./sequence-senders";

export type SenderPreference = {
  mailbox_ids: readonly string[];
  mailbox_selection?: MailboxSelectionConfig;
};

export function matchesSenderRule(mailbox: Pick<EmailMailbox, "id" | "tags">, settings: SenderPreference) {
  const rule = settings.mailbox_selection;
  if (rule?.mode !== "auto") return !settings.mailbox_ids.length || settings.mailbox_ids.includes(mailbox.id);
  const tags = rule.tags?.filter(Boolean) ?? [];
  if (!tags.length) return true;
  return rule.tag_match === "all"
    ? tags.every((tag) => mailbox.tags?.includes(tag))
    : tags.some((tag) => mailbox.tags?.includes(tag));
}

export function isRetiredSender(mailbox: Pick<EmailMailbox, "sending_domain_id">, retiredDomains: ReadonlySet<string>) {
  return !!mailbox.sending_domain_id && retiredDomains.has(mailbox.sending_domain_id);
}

/** Mirror pool membership and sizing; existing threads use the rule, not this sized subset. */
export function summarizeSenderPreference(
  mailboxes: EmailMailbox[], blockedDomains: ReadonlySet<string>,
  settings: SenderPreference, dailyLimit: number | null, retiredDomains: ReadonlySet<string> = new Set(),
) {
  const matched = mailboxes.filter((mailbox) => matchesSenderRule(mailbox, settings));
  const retired = matched.filter((mailbox) => isRetiredSender(mailbox, retiredDomains)).length;
  const current = matched.filter((mailbox) => !isRetiredSender(mailbox, retiredDomains));
  const eligible = current.filter((mailbox) => !senderBlockReason(mailbox, blockedDomains));
  const target = settings.mailbox_selection?.mode === "auto" ? settings.mailbox_selection.daily_target : null;
  let allocated = eligible;
  if (target && target > 0) {
    allocated = [];
    let capacity = 0;
    const ranked = [...eligible].sort((a, b) =>
      (b.health_score ?? 0) - (a.health_score ?? 0) ||
      ((b.daily_limit ?? 0) - (b.daily_sent ?? 0)) - ((a.daily_limit ?? 0) - (a.daily_sent ?? 0)) ||
      (a.last_send_at ?? "").localeCompare(b.last_send_at ?? "") ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const mailbox of ranked) {
      if (capacity >= target) break;
      allocated.push(mailbox);
      capacity += mailbox.daily_limit;
    }
  }
  const ceiling = allocated.reduce((sum, mailbox) => sum + mailbox.daily_limit, 0);
  const selectedCount = settings.mailbox_selection?.mode !== "auto" && settings.mailbox_ids.length
    ? new Set(settings.mailbox_ids).size : matched.length;
  const paused = current.filter((mailbox) => mailbox.status === "paused").length;
  return {
    selectedCount, ready: eligible.length, allocated: allocated.length, paused, retired,
    otherUnavailable: Math.max(0, selectedCount - eligible.length - paused - retired),
    ceiling: Math.min(ceiling, dailyLimit ?? Infinity),
    sharedRemaining: allocated.reduce((sum, mailbox) => sum + remainingSenderCapacity(mailbox), 0),
  };
}

export function removedSenderCount(
  mailboxes: EmailMailbox[], previous: SenderPreference, proposed: SenderPreference,
) {
  const removed = new Set(mailboxes.filter((mailbox) =>
    matchesSenderRule(mailbox, previous) && !matchesSenderRule(mailbox, proposed)).map((mailbox) => mailbox.id));
  // Also surface deleted inboxes from fixed configurations.
  if (previous.mailbox_selection?.mode !== "auto" && proposed.mailbox_selection?.mode !== "auto" && proposed.mailbox_ids.length) {
    const next = new Set(proposed.mailbox_ids);
    for (const id of previous.mailbox_ids) if (!next.has(id)) removed.add(id);
  }
  return removed.size;
}

export function parseSenderDailyLimit(value: string) {
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647 ? parsed : undefined;
}
