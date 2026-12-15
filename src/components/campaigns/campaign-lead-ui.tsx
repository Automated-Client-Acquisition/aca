import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { TONES, type StatusTone } from "@/components/campaigns/campaign-lead-tones";
import { cn } from "@/lib/utils";

export function StatusPill({ tone, className }: { tone: StatusTone; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone.pill,
        className,
      )}
    >
      <span className="relative flex h-1.5 w-1.5 shrink-0">
        {tone.pulse && (
          <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", tone.dot)} />
        )}
        <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", tone.dot)} />
      </span>
      <span className="truncate">{tone.label}</span>
    </span>
  );
}

/** Small secondary chip (connection state, sender health). */
export function MetaChip({
  icon: Icon,
  tone,
  children,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-medium",
        TONES[tone].pill,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {children}
    </span>
  );
}

export function SegmentedViews<T extends string>({
  views,
  value,
  onChange,
}: {
  views: Array<{ filter: T; label: string; count?: number }>;
  value: T;
  onChange: (filter: T) => void;
}) {
  return (
    <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group" aria-label="Lead views">
        {views.map((view) => {
          const active = value === view.filter;
          return (
            <button
              key={view.filter}
              type="button"
              onClick={() => onChange(view.filter)}
              aria-pressed={active}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {view.label}
              {view.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums",
                    active ? "bg-muted text-foreground" : "bg-muted/70 text-muted-foreground",
                  )}
                >
                  {view.count.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function LeadsEmptyState({
  icon: Icon,
  tone = "muted",
  title,
  body,
  action,
  role,
}: {
  icon: LucideIcon;
  tone?: "muted" | "sky" | "red";
  title: string;
  body: string;
  action?: ReactNode;
  role?: string;
}) {
  const iconTone = {
    muted: "bg-muted text-muted-foreground",
    sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    red: "bg-red-500/10 text-red-600 dark:text-red-400",
  }[tone];
  return (
    <div className="p-4 sm:p-5" role={role}>
      <div className="flex flex-col items-center rounded-xl border border-dashed px-5 py-12 text-center">
        <div className={cn("mb-3 flex h-11 w-11 items-center justify-center rounded-full", iconTone)}>
          <Icon className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{body}</p>
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

/** Stat tile matching sibling tabs: icon tile + big number + label + optional detail. */
export function LeadStatTile({
  icon: Icon,
  color,
  label,
  value,
  detail,
}: {
  icon: LucideIcon;
  color: "sky" | "emerald" | "violet" | "amber";
  label: string;
  value: string;
  detail?: string;
}) {
  const tile = {
    sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  }[color];
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4">
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", tile)}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <div className="text-xl font-semibold tabular-nums leading-tight tracking-tight">{value}</div>
        <div className="truncate text-xs text-muted-foreground">{label}</div>
        {detail && <div className="mt-0.5 truncate text-[11px] text-muted-foreground/80" title={detail}>{detail}</div>}
      </div>
    </div>
  );
}
