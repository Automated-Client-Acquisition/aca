import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CONCEPTS, type Concept } from "@/components/glyphs/concepts";
import { GlyphTile } from "@/components/glyphs/GlyphTile";

/**
 * The app's shared surfaces. One card, one stat tile, one section header, so every page reads as
 * the same product. See them together on /stylesheet.
 */

/** A card: hairline border, a soft contact shadow, and a lift on hover when it is clickable. */
export function SurfaceCard({ interactive, className, ...props }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/70 bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04),0_2px_8px_-4px_rgb(0_0_0/0.06)] dark:shadow-none",
        interactive && "cursor-pointer transition duration-200 ease-out hover:-translate-y-0.5 hover:border-border hover:shadow-[0_1px_2px_rgb(0_0_0/0.04),0_14px_30px_-14px_rgb(0_0_0/0.22)]",
        className,
      )}
      {...props}
    />
  );
}

/** A section's title row: a small soft glyph tile, the title, a line under it and its actions. */
export function SectionHeader({ concept, title, description, actions, className }: {
  concept?: Concept; title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string;
}) {
  const c = concept ? CONCEPTS[concept] : null;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {c && <GlyphTile glyph={c.glyph} tone={c.tone} size="sm" variant="soft" className="mt-px" />}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A number that matters, with its label and, when known, how it moved. */
export function StatTile({ label, value, delta, deltaTone, hint, className }: {
  label: ReactNode;
  value: ReactNode;
  /** e.g. "+12%" or "-3 today". */
  delta?: ReactNode;
  deltaTone?: "up" | "down" | "flat";
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <SurfaceCard className={cn("px-4 py-3.5", className)}>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-[26px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{value}</span>
        {delta != null && (
          <span className={cn(
            "rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
            deltaTone === "down" ? "bg-red-500/10 text-red-600 dark:text-red-400"
              : deltaTone === "flat" ? "bg-muted text-muted-foreground"
              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
          )}>{delta}</span>
        )}
      </div>
      {hint && <div className="mt-1.5 text-[11px] text-muted-foreground">{hint}</div>}
    </SurfaceCard>
  );
}
