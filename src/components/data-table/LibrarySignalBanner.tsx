import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { Pause, Pencil, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { EMPTY_LIBRARY_FILTERS, LibrarySignalFields, describeLibraryFilters } from "@/components/signals/LibrarySignalFields";
import { useUpdateLibrarySignalTable, type LibrarySignalFilters } from "@/hooks/useDataTables";

function filtersOf(cfg: Record<string, unknown>): LibrarySignalFilters {
  const arr = (k: string) => (Array.isArray(cfg[k]) ? (cfg[k] as string[]) : []);
  return { types: arr("types"), countries: arr("countries"), employee_bands: arr("employee_bands"), keywords: typeof cfg.keywords === "string" ? cfg.keywords : "" };
}

/** Shown on a table that fills itself from the public signal library: what it pulls, pause, edit. */
export function LibrarySignalBanner({ listId, sourceConfig }: { listId: string; sourceConfig: Record<string, unknown> }) {
  const update = useUpdateLibrarySignalTable(listId);
  const paused = sourceConfig.paused === true;
  const synced = typeof sourceConfig.synced_through === "string" ? sourceConfig.synced_through : null;
  const [editing, setEditing] = useState<LibrarySignalFilters | null>(null);

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b bg-teal-50/60 px-4 py-2 text-sm dark:bg-teal-950/20">
      <GlyphTile glyph={CONCEPTS.signals.glyph} tone={CONCEPTS.signals.tone} size="xs" variant="soft" />
      <p className="min-w-0 flex-1 truncate text-foreground/80">
        <span className="font-medium text-foreground">Signal library:</span> {describeLibraryFilters(filtersOf(sourceConfig))}
        <span className="text-muted-foreground">
          {" · "}{paused ? "paused" : `checked hourly${synced ? `, last ${formatDistanceToNowStrict(new Date(synced))} ago` : ""}`}
        </span>
      </p>
      <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={update.isPending} onClick={() => update.mutate({ paused: !paused })}>
        {paused ? <Play className="mr-1 h-3.5 w-3.5" /> : <Pause className="mr-1 h-3.5 w-3.5" />}
        {paused ? "Resume" : "Pause"}
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setEditing(filtersOf(sourceConfig))}>
        <Pencil className="mr-1 h-3.5 w-3.5" />Edit filters
      </Button>
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader className="mb-4">
            <SheetTitle>Edit what this table pulls</SheetTitle>
            <SheetDescription>New filters apply to signals published from now on. Rows already here stay.</SheetDescription>
          </SheetHeader>
          <LibrarySignalFields value={editing ?? EMPTY_LIBRARY_FILTERS} onChange={setEditing} />
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="cta" disabled={update.isPending} onClick={() => editing && update.mutate(editing, { onSuccess: () => setEditing(null) })}>
              Save
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
