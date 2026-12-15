import type { ProgressStatus } from "@/hooks/useCampaignProgress";

/** Visual tokens for a lead status pill: tinted pill + colored dot. */
export interface StatusTone {
  label: string;
  pill: string;
  dot: string;
  pulse?: boolean;
}

export const TONES = {
  sky: {
    pill: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  emerald: {
    pill: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  violet: {
    pill: "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500",
  },
  amber: {
    pill: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  orange: {
    pill: "border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-300",
    dot: "bg-orange-500",
  },
  red: {
    pill: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300",
    dot: "bg-red-500",
  },
  muted: {
    pill: "border-border bg-muted/60 text-muted-foreground",
    dot: "bg-muted-foreground/60",
  },
} as const;

export const LEAD_STATUS_TONES: Record<ProgressStatus, StatusTone> = {
  pending: { label: "Pending", ...TONES.amber },
  in_progress: { label: "In progress", ...TONES.sky, pulse: true },
  waiting: { label: "Waiting", ...TONES.sky },
  completed: { label: "Completed", ...TONES.muted },
  failed: { label: "Failed", ...TONES.red },
  replied: { label: "Replied", ...TONES.emerald },
  skipped: { label: "Skipped", ...TONES.muted },
  handed_off: { label: "Handed off", ...TONES.violet },
  pending_review: { label: "Awaiting review", ...TONES.orange, pulse: true },
  sender_disconnected: { label: "Sender disconnected", ...TONES.red },
};

/** Synthetic tone for leads that exited via a dead-end condition branch. */
export const FILTERED_TONE: StatusTone = { label: "Filtered", ...TONES.amber };

const AVATAR_TINTS = [
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
];

/** Stable tint per name so the same lead always gets the same initials color. */
export function avatarTint(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TINTS[Math.abs(hash) % AVATAR_TINTS.length];
}

export function getContactIdentity(contact?: {
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
} | null) {
  const displayName =
    contact?.first_name || contact?.last_name
      ? `${contact?.first_name || ""} ${contact?.last_name || ""}`.trim()
      : contact?.display_name || "Unknown";
  const initials =
    ((contact?.first_name?.[0] || "") + (contact?.last_name?.[0] || "") ||
      contact?.display_name?.[0] ||
      "?").toUpperCase();
  return { displayName, initials };
}

