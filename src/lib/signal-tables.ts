import { findPackInCatalog, type PackSubscription } from "@/hooks/useDiscovery";

/** A watcher's name, or its trigger's label when it has none. */
export function signalName(sub: Pick<PackSubscription, "name" | "pack_key">) {
  return sub.name?.trim() || findPackInCatalog(sub.pack_key)?.label || sub.pack_key.replace(/_/g, " ");
}

/** Ids of the watchers feeding a signal table, from either shape of its source_config. */
export function signalIdsOf(cfg: Record<string, unknown> | null | undefined): string[] {
  if (!cfg || cfg.kind !== "signal") return [];
  const many = Array.isArray(cfg.signal_subscription_ids) ? (cfg.signal_subscription_ids as string[]) : [];
  const one = typeof cfg.signal_subscription_id === "string" ? [cfg.signal_subscription_id] : [];
  return Array.from(new Set([...many, ...one]));
}

/** How often a signal column re-checks every row. Same choices as Clay's signal frequency. */
export const SIGNAL_SCHEDULES = [
  { id: "off", label: "Only when I run it", short: "", days: 0 },
  { id: "hourly", label: "Hourly", short: "Hourly", days: 1 / 24 },
  { id: "daily", label: "Daily", short: "Daily", days: 1 },
  { id: "weekly", label: "Weekly", short: "Weekly", days: 7 },
  { id: "biweekly", label: "Every 2 weeks", short: "2 weeks", days: 14 },
  { id: "monthly", label: "Monthly", short: "Monthly", days: 30 },
  { id: "quarterly", label: "Every 3 months", short: "Quarterly", days: 91 },
] as const;
export type SignalScheduleId = (typeof SIGNAL_SCHEDULES)[number]["id"];

export function signalSchedule(config: unknown) {
  const id = (config as { schedule?: string } | null | undefined)?.schedule;
  return SIGNAL_SCHEDULES.find((s) => s.id === id && s.days > 0) ?? null;
}

/** When the next scheduled check is due, from the column's last column-wide run. Null when it has never run. */
export function nextSignalCheck(config: unknown, lastRun: { created_at: string; scope: string } | null | undefined): Date | null {
  const s = signalSchedule(config);
  if (!s || !lastRun || lastRun.scope === "rows") return null;
  return new Date(new Date(lastRun.created_at).getTime() + s.days * 86400_000);
}
