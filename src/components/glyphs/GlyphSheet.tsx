import { CONCEPTS, type Concept } from "@/components/glyphs/concepts";
import { GlyphTile } from "@/components/glyphs/GlyphTile";

/** Every concept glyph at each level and size, for the design reference page. */
export function GlyphSheet() {
  const keys = Object.keys(CONCEPTS) as Concept[];
  return (
    <section className="space-y-4">
      <div>
        <h2 className="mb-1 text-2xl font-semibold">Glyphs</h2>
        <p className="text-muted-foreground">
          One glyph and tone per concept (<code className="text-xs">src/components/glyphs/concepts.ts</code>). Soft tiles for
          everyday chrome, glossy tiles for hero moments only.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {keys.map((k) => {
          const c = CONCEPTS[k];
          return (
            <div key={k} className="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-3">
              <GlyphTile glyph={c.glyph} tone={c.tone} size="sm" variant="soft" />
              <GlyphTile glyph={c.glyph} tone={c.tone} size="lg" variant="soft" />
              <GlyphTile glyph={c.glyph} tone={c.tone} size="lg" />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{c.label}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{k}</div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
