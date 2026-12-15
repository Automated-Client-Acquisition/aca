import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Papa from "papaparse";
import type { ComponentType } from "react";
import { ChevronRight, Globe, Loader2, Plus, Webhook } from "lucide-react";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import { BuildingGlyph, GridGlyph, type GlyphProps } from "@/components/glyphs/glyphs";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCreateTableFromRows } from "@/hooks/useDataTables";
import { SurfaceCard } from "@/components/surfaces";
import { cn } from "@/lib/utils";
import { HttpImportDialog } from "@/components/data-table/HttpImportDialog";
import { NativeTableSourceDialog, type NativeTableSource } from "@/components/data-table/NativeTableSourceDialog";

const MAX_CSV_ROWS = 100_000;
const nf = new Intl.NumberFormat();

// Same glyph and tone as the table's row on the Tables page. Blank keeps the lucide plus: it is an action, not a kind.
type Option = { id: string; title: string; body: string; glyph: ComponentType<GlyphProps>; tone: GlyphTone; badge?: string };
const FIND: Option[] = [
  { id: "people", title: "Find people", body: "Search professionals by job title, company, industry and location.", glyph: CONCEPTS.people.glyph, tone: CONCEPTS.people.tone, badge: "Free" },
  { id: "companies", title: "Find companies", body: "Search by industry, size, location or what's on their website. Then find people at each.", glyph: BuildingGlyph, tone: "sky", badge: "Free" },
];
const WATCH: Option[] = [
  { id: "agent", title: "From an AI agent", body: "Describe a signal in plain words. An AI agent searches the web for it on a schedule and adds what it finds.", glyph: CONCEPTS.aiAgents.glyph, tone: CONCEPTS.aiAgents.tone, badge: "New" },
  { id: "signal", title: "From a signal", body: "Watch for companies that raise money, hire or change leaders. New ones are added each time it runs.", glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone },
  { id: "library", title: "From the signal library", body: "Funding, hiring, acquisitions and new leaders our engine finds every day. New ones are added every hour.", glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone, badge: "Free" },
];
const OTHER: Option[] = [
  { id: "csv", title: "Import CSV", body: "Upload a spreadsheet. Name, company, domain and email columns are recognised.", glyph: GridGlyph, tone: CONCEPTS.tables.tone },
  { id: "http_import", title: "Import from API", body: "Fetch records from an HTTPS endpoint, including paginated responses.", glyph: Globe, tone: CONCEPTS.tables.tone },
  { id: "salesforce", title: "Import from Salesforce", body: "Load records from a Salesforce query.", glyph: BuildingGlyph, tone: "sky" },
  { id: "google_sheets", title: "Import from Google Sheets", body: "Load a sheet range with the first row as headers.", glyph: GridGlyph, tone: CONCEPTS.tables.tone },
  { id: "snowflake", title: "Import from Snowflake", body: "Read selected columns from a table or view.", glyph: GridGlyph, tone: CONCEPTS.tables.tone },
  { id: "webhook", title: "Monitor webhook", body: "Receive JSON from another app and add it as rows.", glyph: Webhook, tone: CONCEPTS.tables.tone },
  { id: "blank", title: "Blank table", body: "Start empty and add rows or columns yourself.", glyph: Plus, tone: "slate" },
];

/** Clay's "New table" picker: where the rows come from. */
export function NewTableDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const create = useCreateTableFromRows();
  const file = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [httpImportOpen, setHttpImportOpen] = useState(false);
  const [nativeSource, setNativeSource] = useState<NativeTableSource | null>(null);

  const pick = async (id: string) => {
    if (id === "people" || id === "companies" || id === "signal" || id === "library" || id === "agent") { onOpenChange(false); navigate(`/tables/new/${id}`); return; }
    if (id === "csv") { file.current?.click(); return; }
    if (id === "http_import") { setHttpImportOpen(true); return; }
    if (id === "salesforce" || id === "google_sheets" || id === "snowflake") { setNativeSource(id); return; }
    const webhook = id === "webhook";
    try {
      const r = await create.mutateAsync({ name: webhook ? "Webhook table" : "Untitled table", headers: [], rows: [], source: webhook ? "webhook" : undefined });
      onOpenChange(false);
      navigate(`/tables/${r.list_id}${webhook ? "?webhook=setup" : ""}`);
    } catch { /* The mutation shows the error. */ }
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    Papa.parse<Record<string, string>>(f, {
      header: true,
      skipEmptyLines: "greedy",
      complete: async (res) => {
        const headers = (res.meta.fields ?? []).filter((h) => h && h.trim());
        const rows = res.data.slice(0, MAX_CSV_ROWS);
        if (!headers.length || !rows.length) { toast.error("That file has no rows with a header line."); return; }
        if (res.data.length > MAX_CSV_ROWS) toast.message(`Importing the first ${nf.format(MAX_CSV_ROWS)} rows.`);
        setProgress({ done: 0, total: rows.length });
        try {
          const r = await create.mutateAsync({ name: f.name.replace(/\.(csv|tsv|txt)$/i, ""), headers, rows, onProgress: (done) => setProgress({ done, total: rows.length }) });
          toast.success(`Imported ${nf.format(rows.length)} rows`);
          onOpenChange(false);
          navigate(`/tables/${r.list_id}`);
        } finally { setProgress(null); if (file.current) file.current.value = ""; }
      },
      error: (e) => toast.error(`Couldn't read the file: ${e.message}`),
    });
  };

  const busy = create.isPending;
  const Card = ({ o, big }: { o: Option; big?: boolean }) => (
    <button type="button" disabled={busy} onClick={() => pick(o.id)}
      className="group block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-60">
      <SurfaceCard interactive className={cn("flex h-full items-start gap-3 p-4", big && "sm:min-h-[140px] sm:flex-col sm:justify-between")}>
      {big
        ? <GlyphTile glyph={o.glyph} tone={o.tone} size="lg" className="transition duration-300 ease-out group-hover:-rotate-[4deg] group-hover:scale-[1.06]" />
        : <GlyphTile glyph={o.glyph} tone={o.tone} size="sm" variant="soft" className="h-9 w-9 rounded-[11px] [&>svg]:h-5 [&>svg]:w-5" />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium">{o.title}{o.badge && <span className="rounded-full bg-emerald-500/10 px-1.5 py-px text-[10px] font-medium text-emerald-700 dark:text-emerald-400">{o.badge}</span>}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{o.body}</span>
      </span>
      {!big && <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground/40 transition group-hover:translate-x-0.5 group-hover:text-foreground" />}
      </SurfaceCard>
    </button>
  );

  if (open && nativeSource) {
    return <NativeTableSourceDialog source={nativeSource} onBack={() => setNativeSource(null)}
      onClose={() => { setNativeSource(null); onOpenChange(false); }}
      onCreated={(id) => { setNativeSource(null); onOpenChange(false); navigate(`/tables/${id}`); }} />;
  }

  if (open && httpImportOpen) {
    return (
      <HttpImportDialog
        onBack={() => setHttpImportOpen(false)}
        onOpenChange={(next) => {
          setHttpImportOpen(false);
          onOpenChange(next);
        }}
        onCreated={(id) => {
          setHttpImportOpen(false);
          onOpenChange(false);
          navigate(`/tables/${id}`);
        }}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 rounded-lg p-0">
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6">
          <DialogTitle className="text-xl tracking-tight">New table</DialogTitle>
          <DialogDescription>Where should the rows come from?</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-6 pb-6 pt-1">
          {progress ? (
            <div className="rounded-xl border bg-muted/30 p-5 text-sm">
              <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="tabular-nums">Importing {nf.format(progress.done)} of {nf.format(progress.total)} rows…</span>
                <span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">{Math.round((progress.done / Math.max(1, progress.total)) * 100)}%</span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-gradient-to-r from-primary to-cta transition-[width] duration-300" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">{FIND.map((o) => <Card key={o.id} o={o} big />)}</div>
              <div className="space-y-2">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Or watch for new ones</div>
                {WATCH.map((o) => <Card key={o.id} o={o} />)}
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Or bring your own</div>
                {OTHER.map((o) => <Card key={o.id} o={o} />)}
              </div>
            </>
          )}
        </div>
        <input ref={file} type="file" accept=".csv,.tsv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </DialogContent>
    </Dialog>
  );
}
