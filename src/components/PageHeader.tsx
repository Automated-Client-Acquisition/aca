import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CONCEPTS, type Concept } from "@/components/glyphs/concepts";
import { GlyphTile } from "@/components/glyphs/GlyphTile";

interface PageHeaderProps {
  /** The page's concept: its glyph and tone, the same as in the sidebar (src/components/glyphs/concepts.ts). */
  concept?: Concept;
  /** Legacy: a lucide icon on the brand gradient. Pages move to `concept`; this goes once none use it. */
  icon?: ElementType;
  title: ReactNode;
  description?: ReactNode;
  /** Badges shown on the title line, e.g. a count. */
  meta?: ReactNode;
  /** The page's buttons. */
  actions?: ReactNode;
  className?: string;
}

/**
 * The header every app page opens with: the page's glyph, title, description and actions.
 *
 * The title block claims at least 24rem before the actions get a seat beside
 * it. When both don't fit, the actions drop below as one row instead of being
 * squeezed into a narrow column where the buttons stack on top of each other.
 * Beside the title they sit centred on the icon.
 */
export function PageHeader({ concept, icon: Icon, title, description, meta, actions, className }: PageHeaderProps) {
  const c = concept ? CONCEPTS[concept] : null;
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-8 gap-y-4", className)}>
      <div className="flex min-w-0 grow basis-96 items-start gap-4">
        {c ? (
          <GlyphTile glyph={c.glyph} tone={c.tone} size="lg" variant="soft" className="mt-0.5" />
        ) : Icon ? (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-aca shadow-lg">
            <Icon className="h-7 w-7 text-white" />
          </div>
        ) : null}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className={cn("text-foreground", c ? "text-[26px] font-semibold leading-tight tracking-tight" : "text-3xl font-bold")}>{title}</h1>
            {meta}
          </div>
          {description && <p className={cn("text-muted-foreground", c ? "mt-1 text-[15px] leading-relaxed" : "mt-1")}>{description}</p>}
        </div>
      </div>
      {actions && <div className={cn("flex max-w-full flex-wrap items-center gap-2", c ? "sm:min-h-12" : "sm:min-h-14")}>{actions}</div>}
    </div>
  );
}
