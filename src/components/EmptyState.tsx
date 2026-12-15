import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CONCEPTS, type Concept } from "@/components/glyphs/concepts";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import type { GlyphProps } from "@/components/glyphs/glyphs";

const HALO: Record<GlyphTone, string> = {
  sky: "text-sky-500", blue: "text-blue-500", violet: "text-violet-500", indigo: "text-indigo-500", fuchsia: "text-fuchsia-500",
  amber: "text-amber-500", emerald: "text-emerald-500", teal: "text-teal-500", rose: "text-rose-500", slate: "text-slate-500",
};

interface EmptyStateProps {
  /** The concept this space belongs to; or pass glyph and tone for something that isn't one. */
  concept?: Concept;
  glyph?: ComponentType<GlyphProps>;
  tone?: GlyphTone;
  /** Names the space as an invitation: "Start your first table", not "Nothing here yet". */
  title: ReactNode;
  /** One line on what goes here. Ends with a period. */
  description?: ReactNode;
  /** The actions that help the user fill the space or recover from a filter. */
  actions?: ReactNode;
  /** compact for empty panels and tabs inside a page; default for a whole page. */
  size?: "default" | "compact";
  className?: string;
}

/**
 * What a space shows before it has anything in it: a glossy glyph tile with a soft halo in its own
 * color, a headline, one line and the action that fills it. One of the few places glossy tiles go.
 */
export function EmptyState({ concept, glyph, tone, title, description, actions, size = "default", className }: EmptyStateProps) {
  const c = concept ? CONCEPTS[concept] : null;
  const G = c?.glyph ?? glyph;
  const t = c?.tone ?? tone ?? "slate";
  const compact = size === "compact";
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "px-4 py-8" : "px-6 py-16", className)}>
      {G && (
        <div className="relative mb-5 grid place-items-center">
          <span aria-hidden className={cn("pointer-events-none absolute h-28 w-28 rounded-full bg-[radial-gradient(closest-side,currentColor,transparent)] opacity-[0.16] blur-md", HALO[t])} />
          <GlyphTile glyph={G} tone={t} size="lg" className={compact ? "" : "scale-[1.18]"} />
        </div>
      )}
      <h3 className={cn("text-balance font-semibold tracking-tight text-foreground", compact ? "text-[15px]" : "text-lg")}>{title}</h3>
      {description && (
        <p className={cn("mt-1.5 max-w-sm text-balance leading-relaxed text-muted-foreground", compact ? "text-xs" : "text-sm")}>{description}</p>
      )}
      {actions && <div className={cn("flex flex-wrap items-center justify-center gap-2", compact ? "mt-4" : "mt-6")}>{actions}</div>}
    </div>
  );
}
