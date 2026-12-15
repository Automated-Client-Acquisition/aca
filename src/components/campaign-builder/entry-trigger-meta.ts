import {
  ListPlus,
  MessageCircle,
  MessageSquare,
  Radio,
  Reply,
  Search,
  UserPlus,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import type { CampaignEntryType } from "@/lib/campaign-entry";

/** Icon + colors per campaign entry trigger type, shared by every trigger surface. */
export const ENTRY_META: Record<
  CampaignEntryType,
  { icon: LucideIcon; tile: string; accent: string; glow: string }
> = {
  signal: {
    icon: Radio,
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    accent: "from-amber-500/70 to-orange-500/70",
    glow: "bg-amber-500/[0.04]",
  },
  connection_request: {
    icon: UserPlus,
    tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    accent: "from-sky-500/70 to-blue-500/70",
    glow: "bg-sky-500/[0.04]",
  },
  message_received: {
    icon: MessageSquare,
    tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    accent: "from-violet-500/70 to-purple-500/70",
    glow: "bg-violet-500/[0.04]",
  },
  post_comment: {
    icon: MessageCircle,
    tile: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    accent: "from-rose-500/70 to-pink-500/70",
    glow: "bg-rose-500/[0.04]",
  },
  keyword_match: {
    icon: Search,
    tile: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
    accent: "from-teal-500/70 to-emerald-500/70",
    glow: "bg-teal-500/[0.04]",
  },
  list_member_added: {
    icon: ListPlus,
    tile: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    accent: "from-indigo-500/70 to-blue-500/70",
    glow: "bg-indigo-500/[0.04]",
  },
  reply_intent: {
    icon: Reply,
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    accent: "from-emerald-500/70 to-green-500/70",
    glow: "bg-emerald-500/[0.04]",
  },
  integration_event: {
    icon: Webhook,
    tile: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
    accent: "from-slate-500/70 to-zinc-500/70",
    glow: "bg-slate-500/[0.04]",
  },
};
