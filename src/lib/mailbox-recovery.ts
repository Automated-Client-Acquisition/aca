import type { EmailMailbox, EmailSendingDomain, MailboxSelectionConfig } from "@/types/email";
import { describePauseReason, isStillWarming, MIN_POOL_HEALTH_SCORE } from "@/lib/mailbox-status";

export type MailboxDomainChecks = ReadonlyMap<string, { pausedAt: string | null; blocked?: boolean }>;
export type SendingState = "ready" | "warming" | "paused" | "reconnect" | "domain" | "limit" | "review";
export function mailboxSendingState(mailbox: EmailMailbox, domains: MailboxDomainChecks): { state: SendingState; label: string; detail: string } {
  const reason = typeof mailbox.metadata?.paused_reason === "string" ? mailbox.metadata.paused_reason : null;
  const domain = mailbox.sending_domain_id ? domains.get(mailbox.sending_domain_id) : undefined;
  if (domain?.pausedAt || domain?.blocked || (mailbox.status === "paused" && (reason === "domain_paused" || reason === "domain_not_sendable"))) {
    return { state: "domain", label: "Domain on hold", detail: "Review Domains & servers" };
  }
  if (mailbox.status === "paused") {
    return { state: "paused", label: "Paused", detail: describePauseReason(reason) };
  }
  if (mailbox.status === "disconnected" || (mailbox.status === "ready" && !mailbox.imap_connected)) {
    return { state: "reconnect", label: "Connection issue", detail: "Run a connection check" };
  }
  if (mailbox.status === "warming" || (mailbox.status === "ready" && isStillWarming(mailbox))) {
    return { state: "warming", label: "Warming", detail: "Not available to automatic pools yet" };
  }
  if (mailbox.status !== "ready") {
    return { state: "review", label: "Needs review", detail: mailbox.status === "burned" ? "Mailbox health hold" : "Check mailbox settings" };
  }
  if (mailbox.sending_domain_id && !domain) {
    return { state: "review", label: "Needs review", detail: "Domain status could not be verified" };
  }
  if (!(mailbox.daily_limit > 0) || mailbox.daily_sent >= mailbox.daily_limit) {
    return { state: "limit", label: "At limit", detail: mailbox.daily_limit > 0 ? "Daily capacity used" : "No daily capacity configured" };
  }
  return { state: "ready", label: "Available", detail: mailbox.health_score < MIN_POOL_HEALTH_SCORE ? "Below the health floor for automatic pools" : "Mailbox checks passed" };
}

/** Resume only explicit operator holds. Never use Resume to override a safety hold. */
export function mailboxResumeBlocker(mailbox: EmailMailbox, domains: MailboxDomainChecks): string | null {
  if (mailbox.status !== "paused") return "Not paused";
  if (mailbox.metadata?.paused_reason !== "manual") {
    const reason = mailbox.metadata?.paused_reason;
    return describePauseReason(typeof reason === "string" ? reason : null);
  }
  if (mailbox.sending_domain_id) {
    const domain = domains.get(mailbox.sending_domain_id);
    if (!domain) return "Domain status could not be verified";
    if (domain.pausedAt) return "Domain sending paused";
    if (domain.blocked) return "Domain is not sendable";
  }
  if (!mailbox.imap_connected) return "Connection check needed";
  return null;
}

/** Display mirror of is_sending_domain_technically_unusable; writes check the actual DB view. */
export function isTechnicallyBlockedDomain(domain: EmailSendingDomain): boolean {
  return !!domain.replaced_by_id ||
    /^UNUSABLE/i.test(domain.last_550_reason ?? "") ||
    String(domain.metadata?.unusable) === "true" ||
    ["unusable", "replaced", "retired"].includes(String(domain.metadata?.operational_status ?? ""));
}

export type SequenceSenders = { mailbox_ids?: string[] | null; mailbox_selection?: MailboxSelectionConfig | null };

/** Assignment, not readiness. An automatic pool still selects its actual senders at dispatch. */
export function sequencePoolIncludesMailbox(settings: SequenceSenders | null, mailbox: Pick<EmailMailbox, "id" | "tags">): boolean {
  const config = settings?.mailbox_selection;
  if (config?.mode !== "auto") {
    const ids = settings?.mailbox_ids;
    return !ids?.length || ids.includes(mailbox.id);
  }
  const tags = config.tags ?? [];
  if (!tags.length) return true;
  const applied = mailbox.tags ?? [];
  return config.tag_match === "all" ? tags.every((tag) => applied.includes(tag)) : tags.some((tag) => applied.includes(tag));
}
