/**
 * Workspace memory (tasks/aca-agent-layer-spec.md, Part A).
 * Backend mirror: supabase/functions/_shared/workspace-context.ts (keep SECTIONS and LIMITS in sync).
 */
export const SECTIONS = [
  { slug: "business_overview", title: "Business overview", hint: "What the business does, for whom, how it makes money." },
  { slug: "offers", title: "Offers", hint: "What is being sold right now: each offer, its price, its proof, who it is for." },
  { slug: "positioning", title: "Positioning", hint: "Why buyers pick us, what we never claim, competitor claims we answer." },
  { slug: "current_goal", title: "Current goal", hint: "This quarter's target in numbers, and what counts as progress." },
  { slug: "writing_rules", title: "Writing rules", hint: "House rules for every post, email and reply: banned words and patterns, sign-off, CTA rules." },
  { slug: "channels", title: "Channels", hint: "Which accounts post what and how often, sending limits, channels to avoid." },
] as const;

export const LOG_KINDS = ["research", "learning", "decision"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export const LOG_KIND_LABEL: Record<LogKind, string> = {
  research: "Research",
  learning: "Learning",
  decision: "Decision",
};

export const LIMITS = { sectionChars: 6000, competitorNotes: 1000 } as const;

export interface ContextSection {
  id: string;
  slug: string;
  title: string | null;
  content: string;
  is_custom: boolean;
  updated_by_label: string | null;
  updated_at: string;
}

export interface Competitor {
  id: string;
  domain: string;
  name: string | null;
  notes: string | null;
}

export interface LogEntry {
  id: string;
  kind: LogKind;
  summary: string;
  tags: string[];
  refs: Record<string, string>;
  created_by_label: string | null;
  created_at: string;
}

/** "acme.com" from "https://www.Acme.com/pricing"; null when it isn't a domain. */
export function normalizeDomain(input: string): string | null {
  const host = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}
