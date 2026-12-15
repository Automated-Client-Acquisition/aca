import { useMemo, useState } from "react";
import { Filter, List as ListIcon, MoreHorizontal, Pencil, Plus, Radar, Search, SlidersHorizontal, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { BuildingGlyph } from "@/components/glyphs/glyphs";
import { CONCEPTS } from "@/components/glyphs/concepts";
import type { LeadList } from "@/hooks/useLeadLists";
import type { SegmentLink } from "@/hooks/useAudiences";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

export type RailScope = "people" | "companies" | string;
type Kind = "all" | "live" | "fixed";

function Row({ active, icon, label, count, runs, onClick, title, menu }: {
  active: boolean; icon: React.ReactNode; label: string; count?: number | null; runs?: boolean; onClick: () => void; title?: string;
  /** Items for the row's own menu; the menu button takes the count's place on hover. */
  menu?: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className={cn("group relative flex h-8 items-center rounded-md transition-colors", active ? "bg-primary/[0.08]" : "hover:bg-muted/70")}>
      <button type="button" onClick={onClick} title={title ?? label} aria-current={active ? "page" : undefined}
        className={cn("flex h-full min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active ? "font-medium text-foreground" : "text-foreground/80 group-hover:text-foreground")}>
        <span className={cn("grid h-[22px] w-[22px] shrink-0 place-items-center", active ? "text-primary" : "text-muted-foreground")}>{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {runs && <Zap className="h-3 w-3 shrink-0 fill-current text-amber-500" aria-label="Something runs on it" />}
        {count != null && (
          <span className={cn("shrink-0 text-xs tabular-nums text-muted-foreground", menu && (menuOpen ? "invisible" : "group-focus-within:invisible group-hover:invisible"))}>
            {compact.format(count)}
          </span>
        )}
      </button>
      {menu && (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`${label} actions`}
              className={cn("absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground hover:bg-background hover:text-foreground",
                menuOpen ? "opacity-100" : "opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100")}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="right" className="w-48">{menu}</DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Everyone, then the segments: your own, then the ones signals fill. */
export function SegmentRail({ scope, segments, links, counts, onSelect, onNewSegment, onRename, onEditFilters, onDelete, className }: {
  scope: RailScope;
  segments: LeadList[];
  links: Record<string, SegmentLink[]>;
  counts: { people: number | null; companies: number | null };
  onSelect: (scope: RailScope) => void;
  onNewSegment: () => void;
  onRename: (segment: LeadList) => void;
  onEditFilters: (segment: LeadList) => void;
  onDelete: (segment: LeadList) => void;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");

  const { mine, fromSignals } = useMemo(() => {
    const term = q.trim().toLowerCase();
    const shown = segments.filter((s) =>
      (kind === "all" || (kind === "live") === !!s.is_smart) && (!term || s.name.toLowerCase().includes(term)));
    const bySignal = (s: LeadList) => (links[s.id] ?? []).some((l) => l.role === "fed_by" && l.kind === "signal");
    return { mine: shown.filter((s) => !bySignal(s)), fromSignals: shown.filter(bySignal) };
  }, [segments, links, q, kind]);

  const row = (s: LeadList) => (
    <Row key={s.id} active={scope === s.id} onClick={() => onSelect(s.id)} label={s.name} count={s.lead_count}
      title={`${s.name}: ${s.is_smart ? "live segment, updates as people match" : "fixed segment, people added to it"}`}
      icon={s.is_smart ? <Filter className="h-3.5 w-3.5" /> : <ListIcon className="h-3.5 w-3.5" />}
      runs={(links[s.id] ?? []).some((l) => l.role === "feeds" && l.on)}
      menu={<>
        <DropdownMenuItem onClick={() => onRename(s)}><Pencil className="mr-2 h-4 w-4" /> Rename</DropdownMenuItem>
        {s.is_smart && <DropdownMenuItem onClick={() => onEditFilters(s)}><SlidersHorizontal className="mr-2 h-4 w-4" /> Edit filters</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onDelete(s)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
      </>} />
  );

  return (
    <aside className={cn("flex w-64 shrink-0 flex-col border-r bg-[color-mix(in_srgb,hsl(var(--muted))_22%,hsl(var(--background)))]", className)}>
      <nav className="space-y-0.5 p-2" aria-label="Everyone">
        <Row active={scope === "people"} onClick={() => onSelect("people")} label="All people" count={counts.people} icon={<GlyphTile glyph={CONCEPTS.people.glyph} tone={CONCEPTS.people.tone} size="xs" variant="soft" />} />
        <Row active={scope === "companies"} onClick={() => onSelect("companies")} label="All companies" count={counts.companies} icon={<GlyphTile glyph={BuildingGlyph} tone="sky" size="xs" variant="soft" />} />
      </nav>

      <div className="flex items-center gap-1 px-3 pb-1 pt-2">
        <h2 className="flex-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Segments</h2>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={onNewSegment} aria-label="New segment" title="New segment">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-2 px-2 pb-2">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a segment" aria-label="Find a segment"
            className="h-8 w-full rounded-md border bg-background pl-7 pr-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <div className="grid grid-cols-3 rounded-md bg-muted/70 p-0.5 text-xs" role="tablist" aria-label="Segment type">
          {(["all", "live", "fixed"] as Kind[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn("h-6 rounded capitalize", kind === k ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-3">
        {mine.length > 0 && <div className="space-y-0.5">{mine.map(row)}</div>}
        {fromSignals.length > 0 && (
          <div className="space-y-0.5">
            <h3 className="flex items-center gap-1.5 px-2 pb-1 pt-1 text-xs font-medium text-muted-foreground"><Radar className="h-3 w-3" /> Filled by signals</h3>
            {fromSignals.map(row)}
          </div>
        )}
        {!mine.length && !fromSignals.length && (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">
            {q || kind !== "all" ? "No segment matches." : "No segments yet."}
          </p>
        )}
      </div>
    </aside>
  );
}
