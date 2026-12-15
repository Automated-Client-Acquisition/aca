import type { ComponentType } from "react";
import {
  AutopilotGlyph, BookGlyph, BookmarkGlyph, BotGlyph, BuildingGlyph, CalendarGlyph, ChartGlyph, ChatGlyph, ChecklistGlyph,
  CloudGlyph, CoinsGlyph, DatabaseGlyph, FlowGlyph, FunnelGlyph, GearGlyph, GridGlyph, LayersGlyph, ListGlyph, MagnetGlyph,
  PeopleGlyph, RadarGlyph, SequenceGlyph, ShieldGlyph, TargetGlyph, TerminalGlyph, type GlyphProps,
} from "@/components/glyphs/glyphs";
import type { GlyphTone } from "@/components/glyphs/GlyphTile";

/**
 * One glyph and one tone per concept, used everywhere the concept appears: the sidebar, the page
 * header, its empty state. Pick from here rather than pairing a glyph and a tone by hand.
 */
export const CONCEPTS = {
  strategy: { label: "Strategy", glyph: TargetGlyph, tone: "amber" },
  calendar: { label: "Calendar", glyph: CalendarGlyph, tone: "sky" },
  automations: { label: "Automations", glyph: FlowGlyph, tone: "violet" },
  leadMagnets: { label: "Lead magnets", glyph: MagnetGlyph, tone: "rose" },
  inbox: { label: "Inbox", glyph: ChatGlyph, tone: "blue" },
  audiences: { label: "Audiences", glyph: PeopleGlyph, tone: "indigo" },
  tables: { label: "Tables", glyph: GridGlyph, tone: "emerald" },
  aiAgents: { label: "Agents", glyph: BotGlyph, tone: "fuchsia" },
  deals: { label: "Deals", glyph: CoinsGlyph, tone: "amber" },
  signals: { label: "Signals", glyph: RadarGlyph, tone: "teal" },
  settings: { label: "Settings", glyph: GearGlyph, tone: "slate" },
  prompts: { label: "Prompt library", glyph: BookGlyph, tone: "violet" },
  leadLists: { label: "Lead lists", glyph: ListGlyph, tone: "indigo" },
  rules: { label: "Automation rules", glyph: ShieldGlyph, tone: "teal" },
  blueprints: { label: "Blueprints", glyph: LayersGlyph, tone: "violet" },
  work: { label: "Work", glyph: ChecklistGlyph, tone: "blue" },
  enrichment: { label: "Enrichment queue", glyph: DatabaseGlyph, tone: "emerald" },
  analytics: { label: "Analytics", glyph: ChartGlyph, tone: "blue" },
  autopilots: { label: "Autopilots", glyph: AutopilotGlyph, tone: "fuchsia" },
  sequences: { label: "Sequences", glyph: SequenceGlyph, tone: "violet" },
  people: { label: "People", glyph: PeopleGlyph, tone: "indigo" },
  tenants: { label: "Microsoft 365 tenants", glyph: CloudGlyph, tone: "sky" },
  skills: { label: "Skills", glyph: TerminalGlyph, tone: "slate" },
  saved: { label: "Saved content", glyph: BookmarkGlyph, tone: "rose" },
  clients: { label: "Clients", glyph: BuildingGlyph, tone: "violet" },
  listBuilding: { label: "List building", glyph: FunnelGlyph, tone: "teal" },
  pipelineReport: { label: "Pipeline report", glyph: ChartGlyph, tone: "amber" },
  admin: { label: "Admin", glyph: ShieldGlyph, tone: "rose" },
} satisfies Record<string, { label: string; glyph: ComponentType<GlyphProps>; tone: GlyphTone }>;

export type Concept = keyof typeof CONCEPTS;
