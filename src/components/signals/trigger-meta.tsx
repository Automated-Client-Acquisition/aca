import {
  Award,
  Briefcase,
  CircleDollarSign,
  Megaphone,
  TrendingUp,
  Trophy,
  Users,
  Crown,
  Handshake,
  Inbox,
  MessageSquareQuote,
  Radar,
  Sparkles,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type TriggerGroup = "company" | "linkedin";

export interface TriggerMeta {
  icon: LucideIcon;
  /** One-line pitch shown on the picker card. */
  tagline: string;
  group: TriggerGroup;
  /** Short cost / source note shown as a chip. */
  costLabel: string;
  /** Icon tile: tinted background + icon color. */
  tile: string;
  /** Selected-card ring + tint. */
  selected: string;
}

const COMPANY_COST = "Your Apify key";

const META: Record<string, TriggerMeta> = {
  just_funded_saas: {
    icon: CircleDollarSign,
    tagline: "Companies that just raised a round",
    group: "company",
    costLabel: COMPANY_COST,
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    selected: "border-emerald-500/60 bg-emerald-500/[0.04] ring-1 ring-emerald-500/30",
  },
  aggressive_hiring: {
    icon: UserRoundPlus,
    tagline: "Teams opening roles fast",
    group: "company",
    costLabel: COMPANY_COST,
    tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    selected: "border-blue-500/60 bg-blue-500/[0.04] ring-1 ring-blue-500/30",
  },
  new_leadership: {
    icon: Crown,
    tagline: "A new exec just took the seat",
    group: "company",
    costLabel: COMPANY_COST,
    tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    selected: "border-violet-500/60 bg-violet-500/[0.04] ring-1 ring-violet-500/30",
  },
  recent_acquisitions: {
    icon: Handshake,
    tagline: "Companies that bought or got bought",
    group: "company",
    costLabel: COMPANY_COST,
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    selected: "border-amber-500/60 bg-amber-500/[0.04] ring-1 ring-amber-500/30",
  },
  unipile_inbound: {
    icon: Inbox,
    tagline: "New followers, connections and invites",
    group: "linkedin",
    costLabel: "Free, real-time",
    tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    selected: "border-sky-500/60 bg-sky-500/[0.04] ring-1 ring-sky-500/30",
  },
  linkedin_post_engagement: {
    icon: Radar,
    tagline: "Commenters and reactors on competitor posts",
    group: "linkedin",
    costLabel: "~$0.002 per engager",
    tile: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    selected: "border-rose-500/60 bg-rose-500/[0.04] ring-1 ring-rose-500/30",
  },
  linkedin_post_intent: {
    icon: MessageSquareQuote,
    tagline: "People posting about the pain you solve",
    group: "linkedin",
    costLabel: "~$0.005 per post",
    tile: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
    selected: "border-teal-500/60 bg-teal-500/[0.04] ring-1 ring-teal-500/30",
  },
};

const FALLBACK: TriggerMeta = {
  icon: Sparkles,
  tagline: "",
  group: "company",
  costLabel: "",
  tile: "bg-primary/10 text-primary",
  selected: "border-primary ring-1 ring-primary/30",
};

export const TRIGGER_GROUPS: Array<{ key: TriggerGroup; label: string; hint: string }> = [
  { key: "company", label: "Company events", hint: "Something just changed at the account" },
  { key: "linkedin", label: "LinkedIn people", hint: "Each person lands in your table, one row each" },
];

export function triggerMeta(key: string): TriggerMeta {
  return META[key] ?? FALLBACK;
}

const TILE_SIZES = {
  sm: { box: "h-7 w-7 rounded-md", icon: "h-3.5 w-3.5" },
  md: { box: "h-9 w-9 rounded-lg", icon: "h-4 w-4" },
  lg: { box: "h-12 w-12 rounded-xl", icon: "h-6 w-6" },
};

/** Colored icon tile for a trigger (pack) key. */
export function TriggerIcon({
  packKey,
  size = "md",
  className,
}: {
  packKey: string;
  size?: keyof typeof TILE_SIZES;
  className?: string;
}) {
  const meta = triggerMeta(packKey);
  const Icon = meta.icon;
  const s = TILE_SIZES[size];
  return (
    <div className={cn("flex items-center justify-center shrink-0", s.box, meta.tile, className)}>
      <Icon className={s.icon} />
    </div>
  );
}

/**
 * Generic signal_type values (what signal rows carry, e.g. campaign
 * "Buying signal" entry rules). Several packs write a different type than
 * their pack_key (just_funded_saas writes just_funded), so map both.
 */
const SIGNAL_TYPE_TO_PACK: Record<string, string> = {
  funding: "just_funded_saas",
  just_funded: "just_funded_saas",
  hiring: "aggressive_hiring",
  acquisition: "recent_acquisitions",
  executive_hire: "new_leadership",
  post_engagement: "linkedin_post_engagement",
};

const SIGNAL_TYPE_EXTRA: Record<string, Pick<TriggerMeta, "icon" | "tile" | "selected">> = {
  hiring_demand: {
    icon: Users,
    tile: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    selected: "border-indigo-500/60 bg-indigo-500/[0.04] ring-1 ring-indigo-500/30",
  },
  job_change: {
    icon: Briefcase,
    tile: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
    selected: "border-fuchsia-500/60 bg-fuchsia-500/[0.04] ring-1 ring-fuchsia-500/30",
  },
  customer_win: {
    icon: Trophy,
    tile: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400",
    selected: "border-yellow-500/60 bg-yellow-500/[0.04] ring-1 ring-yellow-500/30",
  },
  award: {
    icon: Award,
    tile: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    selected: "border-orange-500/60 bg-orange-500/[0.04] ring-1 ring-orange-500/30",
  },
  growth: {
    icon: TrendingUp,
    tile: "bg-lime-500/10 text-lime-700 dark:text-lime-400",
    selected: "border-lime-500/60 bg-lime-500/[0.04] ring-1 ring-lime-500/30",
  },
  announcement: {
    icon: Megaphone,
    tile: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
    selected: "border-slate-500/60 bg-slate-500/[0.04] ring-1 ring-slate-500/30",
  },
};

/** Icon + colors for a signal_type (falls back to its pack, then default). */
export function signalTypeMeta(type: string): Pick<TriggerMeta, "icon" | "tile" | "selected"> {
  return SIGNAL_TYPE_EXTRA[type] ?? triggerMeta(SIGNAL_TYPE_TO_PACK[type] ?? type);
}
