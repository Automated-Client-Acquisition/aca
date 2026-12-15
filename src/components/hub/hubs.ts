import { createContext, useContext } from "react";
import {
  CalendarDays,
  CalendarClock,
  Compass,
  Lightbulb,
  Linkedin,
  ListTodo,
  Package,
  PlaySquare,
  Route,
  Bookmark,
  Sparkles,
  Telescope,
  Trophy,
  type LucideIcon,
} from "lucide-react";

/**
 * Content is two screens (tasks/content-nav-plan.md):
 *   Strategy  what we say and why (the brand kit included)
 *   Calendar  what goes out, when, how it is made (runs) and how it did
 * Claude runs blueprints, so they have no screen of their own: a posting plan
 * opens its blueprint, and the unlisted /blueprints page still lists them.
 * Each view is a path segment (/calendar/runs) so the page's own ?tab= / ?view=
 * params pass through untouched. The first view of each hub is its bare path.
 */
export type HubId = "strategy" | "calendar";

export interface HubView {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const HUBS: Record<HubId, { label: string; views: HubView[] }> = {
  strategy: {
    label: "Strategy",
    views: [
      { id: "concepts", label: "Concepts", icon: Sparkles },
      { id: "linkedin", label: "LinkedIn", icon: Linkedin },
      { id: "discover", label: "Discover", icon: Compass },
      { id: "research", label: "Research", icon: Telescope },
      { id: "winners", label: "References", icon: Trophy },
      { id: "playbook", label: "Playbook", icon: Route },
      { id: "ideas", label: "Ideas", icon: Lightbulb },
      { id: "brand-kit", label: "Brand kit", icon: Package },
    ],
  },
  calendar: {
    label: "Calendar",
    views: [
      { id: "schedule", label: "Calendar", icon: CalendarDays },
      { id: "runs", label: "Runs", icon: PlaySquare },
      { id: "saved", label: "Saved", icon: Bookmark },
      { id: "plans", label: "Posting plans", icon: CalendarClock },
      { id: "queue", label: "Agent queue", icon: ListTodo },
    ],
  },
};

/** Where a view lives: the hub's first view is its bare path. */
export function hubPath(hub: HubId, view?: string, search = ""): string {
  const first = HUBS[hub].views[0].id;
  const base = !view || view === first ? `/${hub}` : `/${hub}/${view}`;
  return search ? `${base}${search.startsWith("?") ? search : `?${search}`}` : base;
}

/** The landing page after sign-in, invitations, password reset and 404s. */
export const APP_HOME = "/calendar";

export interface HubContextValue {
  hub: HubId;
  view: string;
  /** The page draws the switcher itself (Strategy, to show its counts). */
  manual?: boolean;
}

export const HubContext = createContext<HubContextValue | null>(null);
export const useHub = () => useContext(HubContext);
