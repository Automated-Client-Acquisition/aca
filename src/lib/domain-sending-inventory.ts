import type { EmailMailbox, EmailSendingDomain } from "@/types/email";
import { domainProviderLabel, domainSendingState } from "@/lib/domain-observations";
import { isStillWarming } from "@/lib/mailbox-status";

export type InventoryMailbox = Pick<EmailMailbox,
  "email_address" | "connection_type" | "sending_domain_id" | "imap_connected" |
  "daily_limit" | "daily_sent" | "warmup_enabled" | "warmup_day" | "health_score"> & { status: EmailMailbox["status"] | "archived" | "pending" };

export type SendingSetup = {
  key: string;
  host: string;
  domain: EmailSendingDomain | null;
  connectionType: EmailMailbox["connection_type"] | null;
  provider: string;
  total: number;
  ready: number;
  paused: number;
  archived: number;
  needsAttention: number;
};

export type DomainInventoryHost = {
  host: string;
  parent: string | null;
  setups: SendingSetup[];
};

const providerLabels: Partial<Record<EmailMailbox["connection_type"], string>> = {
  smtp: "SMTP",
  m365: "Microsoft 365",
  google_oauth: "Google Workspace",
  outlook_oauth: "Outlook",
  postal: "Own server",
  acs: "Azure",
  zapmail: "Zapmail",
};
const normalize = (host: string) => host.trim().toLowerCase().replace(/\.$/, "");
const hostOf = (address: string) => normalize(address.slice(address.lastIndexOf("@") + 1));
const validHost = (host: string) => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(host);

export function sendingBlockReason(domain: EmailSendingDomain): string | null {
  const sending = domainSendingState(domain);
  if (sending === "paused") return "Domain sending hold";
  if (sending !== "unavailable") return null;
  if (domain.replaced_by_id) return "Marked as replaced";
  if (/^UNUSABLE:.*(?:different|another).*tenant/i.test(domain.last_550_reason ?? "")) return "Microsoft tenant conflict";
  if (["retired", "replaced"].includes(String(domain.metadata?.operational_status))) return "Retired setup";
  return "Infrastructure unavailable";
}

/** Group only by known sender hostnames, not DNS guesses. A parent's rule never
 * becomes a child's rule: gating follows the mailbox's explicit domain link. */
export function buildDomainInventory(domains: EmailSendingDomain[], mailboxes: InventoryMailbox[]): DomainInventoryHost[] {
  const byId = new Map(domains.map((d) => [d.id, d]));
  const hosts = new Map<string, SendingSetup[]>();
  const setupByKey = new Map<string, SendingSetup>();
  function add(host: string, domain: EmailSendingDomain | null, connectionType: SendingSetup["connectionType"]) {
    const key = domain ? `domain:${domain.id}:${host}` : `mailbox:${connectionType}:${host}`;
    const existing = setupByKey.get(key);
    if (existing) return existing;
    const provider = domain
      ? String(domain.infra_type) === "postshiba" ? "Existing server" : domainProviderLabel(domain)
      : connectionType ? providerLabels[connectionType] ?? "Mailbox connection" : "Mailbox connection";
    const setup: SendingSetup = { key, host, domain, connectionType, provider, total: 0, ready: 0, paused: 0, archived: 0, needsAttention: 0 };
    setupByKey.set(key, setup);
    const list = hosts.get(host) ?? [];
    list.push(setup);
    hosts.set(host, list);
    return setup;
  }

  for (const domain of domains) {
    const host = normalize(domain.domain);
    if (validHost(host)) add(host, domain, null);
  }
  for (const mailbox of mailboxes) {
    if (!mailbox.email_address.includes("@")) continue;
    const host = hostOf(mailbox.email_address);
    if (!validHost(host)) continue;
    const linked = mailbox.sending_domain_id ? byId.get(mailbox.sending_domain_id) : null;
    // Unlinked archived rows alone don't create legacy host entries. Archived
    // mailboxes on a domain record are still included under that setup.
    if (!linked && mailbox.status === "archived") continue;
    const setup = add(host, linked ?? null, linked ? null : mailbox.connection_type);
    setup.total++;
    if (mailbox.status === "archived") setup.archived++;
    else if (mailbox.status === "paused") setup.paused++;
    else if ((!mailbox.sending_domain_id || (linked && domainSendingState(linked) === "allowed")) &&
      mailbox.status === "ready" && mailbox.imap_connected && mailbox.daily_limit > 0 &&
      mailbox.daily_sent < mailbox.daily_limit && !isStillWarming(mailbox)) setup.ready++;
    else setup.needsAttention++;
  }
  return [...hosts.entries()].map(([host, setups]) => {
    const labels = host.split(".");
    const suffixes = labels.slice(1, -1).map((_, i) => labels.slice(i + 1).join("."));
    return { host, parent: suffixes.find((name) => hosts.has(name)) ?? null, setups };
  });
}

/** Retirement is display-only, and never hides a setup that can send again. */
export function isRetiredInventorySetup(setup: Pick<SendingSetup, "domain">): boolean {
  if (setup.domain?.metadata?.inventory_retired !== true) return false;
  const sending = domainSendingState(setup.domain);
  return sending === "paused" || sending === "unavailable";
}
