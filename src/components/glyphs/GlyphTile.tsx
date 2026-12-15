import type { ComponentType } from "react";
import { cn } from "@/lib/utils";
import type { GlyphProps } from "@/components/glyphs/glyphs";

/**
 * The tile every ACA glyph sits on, in two levels that share glyphs and tones:
 *   glossy  a saturated gradient tile with a glare, an inner edge and a glow in its own color, white
 *           glyph. For hero moments only: example cards, empty states, onboarding.
 *   soft    a pale tinted tile with a hairline ring, glyph in the tone. For everyday chrome: filter
 *           sections, sidebar and settings rows, where tiles repeat.
 * Class strings are written out in full so Tailwind can see them.
 */
export type GlyphTone = "sky" | "blue" | "violet" | "indigo" | "fuchsia" | "amber" | "emerald" | "teal" | "rose" | "slate";

const GRADIENT: Record<GlyphTone, string> = {
  sky: "from-sky-400 to-indigo-600",
  blue: "from-sky-400 to-blue-600",
  violet: "from-violet-400 to-indigo-600",
  indigo: "from-indigo-400 to-indigo-700",
  fuchsia: "from-fuchsia-400 to-violet-600",
  amber: "from-amber-400 to-orange-500",
  emerald: "from-emerald-400 to-teal-600",
  teal: "from-teal-400 to-cyan-600",
  rose: "from-rose-400 to-red-600",
  slate: "from-slate-400 to-slate-600",
};

const GLOW_LG: Record<GlyphTone, string> = {
  sky: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(79_70_229/0.6)]",
  blue: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(37_99_235/0.6)]",
  violet: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(99_102_241/0.6)]",
  indigo: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(67_56_202/0.6)]",
  fuchsia: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(147_51_234/0.6)]",
  amber: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(249_115_22/0.6)]",
  emerald: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(13_148_136/0.6)]",
  teal: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(8_145_178/0.6)]",
  rose: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(220_38_38/0.6)]",
  slate: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-1px_0_rgb(0_0_0/0.12),inset_0_-6px_10px_-6px_rgb(0_0_0/0.22),0_1px_2px_rgb(0_0_0/0.08),0_8px_18px_-6px_rgb(71_85_105/0.6)]",
};

const GLOW_SM: Record<GlyphTone, string> = {
  sky: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(79_70_229/0.55)]",
  blue: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(37_99_235/0.55)]",
  violet: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(99_102_241/0.55)]",
  indigo: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(67_56_202/0.55)]",
  fuchsia: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(147_51_234/0.55)]",
  amber: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(249_115_22/0.55)]",
  emerald: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(13_148_136/0.55)]",
  teal: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(8_145_178/0.55)]",
  rose: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(220_38_38/0.55)]",
  slate: "shadow-[inset_0_1px_0_rgb(255_255_255/0.45),inset_0_-3px_5px_-3px_rgb(0_0_0/0.22),0_1px_1px_rgb(0_0_0/0.08),0_3px_8px_-3px_rgb(71_85_105/0.55)]",
};

const SOFT: Record<GlyphTone, string> = {
  sky: "from-white to-sky-50 text-sky-600 ring-sky-500/20 dark:from-sky-400/15 dark:to-sky-400/5 dark:text-sky-300 dark:ring-sky-300/20",
  blue: "from-white to-blue-50 text-blue-600 ring-blue-500/20 dark:from-blue-400/15 dark:to-blue-400/5 dark:text-blue-300 dark:ring-blue-300/20",
  violet: "from-white to-violet-50 text-violet-600 ring-violet-500/20 dark:from-violet-400/15 dark:to-violet-400/5 dark:text-violet-300 dark:ring-violet-300/20",
  indigo: "from-white to-indigo-50 text-indigo-600 ring-indigo-500/20 dark:from-indigo-400/15 dark:to-indigo-400/5 dark:text-indigo-300 dark:ring-indigo-300/20",
  fuchsia: "from-white to-fuchsia-50 text-fuchsia-600 ring-fuchsia-500/20 dark:from-fuchsia-400/15 dark:to-fuchsia-400/5 dark:text-fuchsia-300 dark:ring-fuchsia-300/20",
  amber: "from-white to-amber-50 text-amber-600 ring-amber-500/25 dark:from-amber-400/15 dark:to-amber-400/5 dark:text-amber-300 dark:ring-amber-300/20",
  emerald: "from-white to-emerald-50 text-emerald-600 ring-emerald-500/20 dark:from-emerald-400/15 dark:to-emerald-400/5 dark:text-emerald-300 dark:ring-emerald-300/20",
  teal: "from-white to-teal-50 text-teal-600 ring-teal-500/20 dark:from-teal-400/15 dark:to-teal-400/5 dark:text-teal-300 dark:ring-teal-300/20",
  rose: "from-white to-rose-50 text-rose-600 ring-rose-500/20 dark:from-rose-400/15 dark:to-rose-400/5 dark:text-rose-300 dark:ring-rose-300/20",
  slate: "from-white to-slate-50 text-slate-600 ring-slate-500/20 dark:from-slate-400/15 dark:to-slate-400/5 dark:text-slate-300 dark:ring-slate-300/20",
};

/** The tone as a plain glyph color on hover, for glyphs shown without a tile (an idle sidebar item). */
export const TONE_HOVER: Record<GlyphTone, string> = {
  sky: "group-hover/nav:text-sky-600 dark:group-hover/nav:text-sky-300",
  blue: "group-hover/nav:text-blue-600 dark:group-hover/nav:text-blue-300",
  violet: "group-hover/nav:text-violet-600 dark:group-hover/nav:text-violet-300",
  indigo: "group-hover/nav:text-indigo-600 dark:group-hover/nav:text-indigo-300",
  fuchsia: "group-hover/nav:text-fuchsia-600 dark:group-hover/nav:text-fuchsia-300",
  amber: "group-hover/nav:text-amber-600 dark:group-hover/nav:text-amber-300",
  emerald: "group-hover/nav:text-emerald-600 dark:group-hover/nav:text-emerald-300",
  teal: "group-hover/nav:text-teal-600 dark:group-hover/nav:text-teal-300",
  rose: "group-hover/nav:text-rose-600 dark:group-hover/nav:text-rose-300",
  slate: "group-hover/nav:text-slate-700 dark:group-hover/nav:text-slate-200",
};

const SIZE = {
  xs: { tile: "h-[22px] w-[22px] rounded-[7px]", glyph: "h-[14px] w-[14px] drop-shadow-[0_0.5px_0.5px_rgb(0_0_0/0.2)]" },
  sm: { tile: "h-[26px] w-[26px] rounded-[8px]", glyph: "h-4 w-4 drop-shadow-[0_0.5px_0.5px_rgb(0_0_0/0.2)]" },
  lg: { tile: "h-11 w-11 rounded-xl", glyph: "h-[26px] w-[26px] drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.22)]" },
};

export function GlyphTile({ glyph: G, tone, size = "lg", variant = "glossy", className }: {
  glyph: ComponentType<GlyphProps>; tone: GlyphTone; size?: "xs" | "sm" | "lg"; variant?: "glossy" | "soft"; className?: string;
}) {
  if (variant === "soft") {
    return (
      <span className={cn(
        "relative grid shrink-0 place-items-center bg-gradient-to-b ring-1 ring-inset shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_1px_2px_rgb(0_0_0/0.06)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
        SIZE[size].tile, SOFT[tone], className,
      )}>
        <G className={size === "lg" ? "h-6 w-6" : size === "sm" ? "h-[15px] w-[15px]" : "h-[14px] w-[14px]"} />
      </span>
    );
  }
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden bg-gradient-to-b text-white", SIZE[size].tile, GRADIENT[tone], size === "lg" ? GLOW_LG[tone] : GLOW_SM[tone], className)}>
      {/* Glare from the top left, then a faint edge so the tile reads on any background. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(130%_90%_at_25%_-10%,rgb(255_255_255/0.5),rgb(255_255_255/0.08)_55%,transparent_70%)]" />
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/15" />
      <G className={cn("relative", SIZE[size].glyph)} />
    </span>
  );
}
