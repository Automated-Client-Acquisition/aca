import type { EmailSendingDomain } from "@/types/email";
import { isTechnicallyBlockedDomain } from "@/lib/mailbox-recovery";

export type ReputationSignal = "review" | "watch" | "recovering" | "stable" | "unknown";

export const REPUTATION_SIGNALS: Record<ReputationSignal, { label: string; description: string }> = {
  review: { label: "Signals to review", description: "Some reputation signals deserve a closer look. Review the provider and sample before deciding whether to pause." },
  watch: { label: "Watching", description: "Monitoring has noticed a change in delivery or placement. Check the evidence for the affected providers." },
  recovering: { label: "Recovery checks", description: "Some tests had positive results. Transport acceptance alone doesn’t show that inbox placement improved." },
  stable: { label: "Stable in checks", description: "The available observations are stable. This does not guarantee inbox placement." },
  unknown: { label: "No observations yet", description: "There isn’t enough monitoring data to assess reputation. This is not a sending hold." },
};

export function domainReputationSignal(domain: EmailSendingDomain): ReputationSignal {
  switch (domain.health_status) {
    case "burned": return "review";
    case "degrading": return "watch";
    case "recovering": return "recovering";
    case "healthy": return "stable";
    case "unknown": return "unknown";
    default:
      if (domain.domain_health === "burned") return "review";
      if (domain.domain_health === "warning" || domain.domain_health === "resting") return "watch";
      if (domain.domain_health === "healthy") return "stable";
      return "unknown";
  }
}

export function domainSendingState(domain: EmailSendingDomain, current?: {
  pausedAt?: string | null;
  technicallyUnusable?: boolean;
}) {
  if (current?.technicallyUnusable || isTechnicallyBlockedDomain(domain)) return "unavailable";
  const pausedAt = current ? current.pausedAt : domain.sending_paused_at;
  return pausedAt === undefined ? "unknown" : pausedAt ? "paused" : "allowed";
}

export const DOMAIN_SENDING_LABELS = {
  unavailable: "Unavailable for sending",
  paused: "Sending paused",
  allowed: "Sending allowed",
  unknown: "Sending status unknown",
} as const;

export function domainLastObservation(domain: EmailSendingDomain): Date | null {
  const values = [domain.last_probe_at, domain.last_550_at]
    .flatMap((value) => value ? [Date.parse(value)] : [])
    .filter(Number.isFinite);
  return values.length ? new Date(Math.max(...values)) : null;
}

export function domainProviderLabel(domain: EmailSendingDomain): string {
  const provider: string = domain.infra_type;
  if (provider === "m365") return "Microsoft 365";
  if (provider === "byo") return "Own server";
  if (provider === "acs") return "Azure";
  if (provider === "postal") return "Postal";
  if (provider === "postshiba") return "PostShiba";
  return provider || "Other infrastructure";
}
