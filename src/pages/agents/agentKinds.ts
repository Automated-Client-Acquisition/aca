import type { ComponentType } from "react";
import { ChatGlyph, ChecklistGlyph, GlobeGlyph, type GlyphProps } from "@/components/glyphs/glyphs";
import type { GlyphTone } from "@/components/glyphs/GlyphTile";
import type { AgentUseCase } from "@/hooks/useAiAgents";

/** One glyph and tone per agent type, shared by the agents list and the builder's type picker. */
export const AGENT_KIND: Record<AgentUseCase, { label: string; glyph: ComponentType<GlyphProps>; tone: GlyphTone }> = {
  web: { label: "Web research", glyph: GlobeGlyph, tone: "sky" },
  content: { label: "Writing", glyph: ChatGlyph, tone: "violet" },
  classify: { label: "Classify", glyph: ChecklistGlyph, tone: "amber" },
};
