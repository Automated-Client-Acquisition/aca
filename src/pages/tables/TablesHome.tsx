import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatDistanceToNowStrict, format } from "date-fns";
import { ArrowDown, ArrowRight, ArrowUp, ExternalLink, Globe, List, MoreHorizontal, Plus, Search, Sparkles, Trash2, Webhook, X } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { NewTableDialog } from "@/components/data-table/NewTableDialog";
import { useDataTables, useDeleteTable, type DataTableSummary } from "@/hooks/useDataTables";
import { useLeadLists } from "@/hooks/useLeadLists";
import { cn } from "@/lib/utils";
import { CompanyLogo, PersonAvatar } from "@/components/data-table/visuals";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { SectionHeader, SurfaceCard } from "@/components/surfaces";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { BuildingGlyph, GridGlyph } from "@/components/glyphs/glyphs";
import { CONCEPTS } from "@/components/glyphs/concepts";

const nf = new Intl.NumberFormat();
type SortKey = "updated" | "created" | "name" | "rows";
const ago = (d: string) => formatDistanceToNowStrict(new Date(d), { addSuffix: true });

const PEOPLE = { glyph: CONCEPTS.people.glyph, tone: CONCEPTS.people.tone };
const COMPANIES = { glyph: BuildingGlyph, tone: "sky" as const };

/** Glyph, tone and one-line origin for a table, from how it was made. */
function origin(t: DataTableSummary) {
  const c = t.source_config ?? {};
  if (c.kind === "companies") return { ...COMPANIES, label: c.prompt ? String(c.prompt) : "Company search", ai: !!c.prompt };
  if (c.from_table_id) return { ...PEOPLE, label: `People at ${c.from_table_name ?? "a company table"}`, ai: false };
  if (c.kind === "people") return { ...PEOPLE, label: c.prompt ? String(c.prompt) : "People search", ai: !!c.prompt };
  if (c.kind === "signal") return { glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone, label: "Live signal", ai: false };
  if (c.kind === "comments") return { glyph: CONCEPTS.leadMagnets.glyph, tone: CONCEPTS.leadMagnets.tone, label: "Live: keyword comments on your posts", ai: false };
  if (c.kind === "signal_agent") return { glyph: CONCEPTS.aiAgents.glyph, tone: CONCEPTS.aiAgents.tone, label: c.prompt ? String(c.prompt) : "AI signal agent", ai: true };
  if (c.kind === "signal_library") return { glyph: CONCEPTS.signals.glyph, tone: CONCEPTS.signals.tone, label: "Signal library", ai: false };
  if (c.kind === "csv") return { glyph: GridGlyph, tone: CONCEPTS.tables.tone, label: "Imported CSV", ai: false };
  if (c.kind === "http_import") return { glyph: Globe, tone: CONCEPTS.tables.tone, label: "API import", ai: false };
  if (c.kind === "webhook") return { glyph: Webhook, tone: CONCEPTS.tables.tone, label: "Webhook", ai: false };
  return { glyph: GridGlyph, tone: "slate" as const, label: "Table", ai: false };
}

/** A starter card: the link is the hit area, the surface inside carries the look. */
const SOURCE_LINK = "group block rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const SOURCE_CARD = "relative flex h-full flex-col justify-between gap-5 overflow-hidden p-5";
const SAMPLE_PEOPLE = ["Ava Turner", "Liam Chen", "Sofia Rossi", "Noah Patel"];
const SAMPLE_DOMAINS = ["stripe.com", "hubspot.com", "notion.so", "shopify.com"];

function SourceText({ title, body }: { title: string; body: string }) {
  return (
    <span className="relative block">
      <span className="flex items-center gap-1.5 font-semibold">{title}<ArrowRight className="h-3.5 w-3.5 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" /></span>
      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{body}</span>
    </span>
  );
}

export default function TablesHome() {
  const navigate = useNavigate();
  const { data: tables, isPending, isError, isFetching, refetch } = useDataTables();
  const { leadLists } = useLeadLists();
  const del = useDeleteTable();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "updated", desc: true });
  const [archive, setArchive] = useState<{ id: string; name: string } | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  // Lists a table feeds (sequence sources made with "Use a table"), by table id.
  const linked = useMemo(() => {
    const m = new Map<string, Array<{ id: string; name: string }>>();
    for (const l of (leadLists ?? []) as Array<{ id: string; name: string; status?: string; source_config?: { kind?: string; table_id?: string } | null }>) {
      const tid = l.source_config?.kind === "table_sync" ? l.source_config.table_id : undefined;
      if (tid && l.status !== "archived") m.set(tid, [...(m.get(tid) ?? []), { id: l.id, name: l.name }]);
    }
    return m;
  }, [leadLists]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const dir = sort.desc ? -1 : 1;
    return (tables ?? [])
      .filter((t) => !query || t.name.toLowerCase().includes(query) || String(t.source_config?.prompt ?? "").toLowerCase().includes(query))
      .sort((a, b) => {
        if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
        if (sort.key === "rows") return ((a.lead_count ?? 0) - (b.lead_count ?? 0)) * dir;
        const k = sort.key === "created" ? "created_at" : "updated_at";
        return (new Date(a[k]).getTime() - new Date(b[k]).getTime()) * dir;
      });
  }, [tables, q, sort]);
  const totalRows = (tables ?? []).reduce((t, x) => t + (x.lead_count ?? 0), 0);
  const hasTables = !!tables?.length;

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cn("px-3 py-2 font-medium", className)}>
      <button type="button" onClick={() => setSort((s) => ({ key: k, desc: s.key === k ? !s.desc : k !== "name" }))}
        className={cn("inline-flex items-center gap-1 hover:text-foreground", sort.key === k && "text-foreground")}>
        {children}
        {sort.key === k && (sort.desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
      </button>
    </th>
  );

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-5 sm:px-6 lg:px-8">
        <PageHeader
          concept="tables"
          title="Tables"
          description={hasTables ? <span className="tabular-nums">{tables.length} tables · {nf.format(totalRows)} rows</span> : undefined}
        />

        <Link to="/gtm" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"><div><strong>Engineer your GTM campaigns</strong><p className="text-sm text-muted-foreground">Configure parallel acquisition motions with one measurable objective.</p></div><ArrowRight size={18}/></Link>
        {hasTables && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Link to="/tables/new/people" className={SOURCE_LINK}>
            <SurfaceCard interactive className={SOURCE_CARD}>
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-indigo-500/15 blur-2xl transition group-hover:bg-indigo-500/25" />
            <span className="relative flex -space-x-2">
              {SAMPLE_PEOPLE.map((n) => <PersonAvatar key={n} name={n} size={30} className="ring-2 ring-card" />)}
              <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-indigo-500/10 text-indigo-700 ring-2 ring-card dark:text-indigo-300"><Search className="h-3.5 w-3.5" /></span>
            </span>
            <SourceText title="Find people" body="Search by title, company and location. Free to preview." />
            </SurfaceCard>
          </Link>
          <Link to="/tables/new/companies" className={SOURCE_LINK}>
            <SurfaceCard interactive className={SOURCE_CARD}>
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-sky-500/15 blur-2xl transition group-hover:bg-sky-500/25" />
            <span className="relative flex gap-1.5">
              {SAMPLE_DOMAINS.map((d) => <CompanyLogo key={d} domain={d} size={30} />)}
            </span>
            <SourceText title="Find companies" body="By industry, size, revenue and what's on their website." />
            </SurfaceCard>
          </Link>
          <button type="button" onClick={() => setNewOpen(true)} className={SOURCE_LINK}>
            <SurfaceCard interactive className={SOURCE_CARD}>
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-500/15 blur-2xl transition group-hover:bg-emerald-500/25" />
            <span aria-hidden className="relative flex h-[30px] w-[92px] flex-col justify-center gap-[3px] rounded-md border bg-background px-1.5 shadow-sm">
              {[0, 1, 2].map((i) => <span key={i} className="flex gap-[3px]"><span className="h-[4px] w-5 rounded-sm bg-emerald-500/50" /><span className="h-[4px] flex-1 rounded-sm bg-muted-foreground/15" /><span className="h-[4px] w-4 rounded-sm bg-muted-foreground/15" /></span>)}
            </span>
            <SourceText title="Import CSV" body="Bring your own list. Columns are matched for you." />
            </SurfaceCard>
          </button>
          <button type="button" onClick={() => setNewOpen(true)} className="group relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl border border-dashed border-border/80 p-5 text-left transition duration-200 ease-out hover:-translate-y-0.5 hover:border-border hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
            <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-muted text-muted-foreground transition group-hover:bg-primary/10 group-hover:text-primary"><Plus className="h-4 w-4" /></span>
            <SourceText title="Blank table" body="Start empty and add columns, rows and enrichments." />
          </button>
        </section>}

        <SurfaceCard className="overflow-hidden">
          {hasTables && <SectionHeader
            concept="tables"
            title="All tables"
            className="items-center border-b px-4 py-3"
            actions={
              <label className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tables" className="h-8 w-56 pl-8 pr-7" aria-label="Search tables" />
                {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
              </label>
            }
          />}

          {isPending ? (
            <div className="divide-y">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="flex gap-4 px-4 py-3"><Skeleton className="h-4 w-1/3" /><span className="flex-1" /><Skeleton className="h-4 w-20" /></div>)}</div>
          ) : isError && !tables ? (
            <EmptyState
              concept="tables"
              size="compact"
              title="Couldn't load tables"
              actions={<Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>Try again</Button>}
            />
          ) : !rows.length ? (
            hasTables ? (
              <EmptyState
                concept="tables"
                size="compact"
                title="No tables match your search"
                description="Try a different table name or search term."
                actions={<Button variant="outline" size="sm" onClick={() => setQ("")}>Clear search</Button>}
              />
            ) : (
              <EmptyState
                concept="tables"
                title="Build your first table"
                description="Find people or companies, import from a CSV or API, or connect a webhook."
                actions={<Button variant="outline" onClick={() => setNewOpen(true)}>Choose a starting point</Button>}
              />
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] table-fixed text-sm">
                <thead className="bg-[color-mix(in_srgb,hsl(var(--muted))_55%,hsl(var(--background)))] text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr className="[&>th]:whitespace-nowrap">
                    <Th k="name" className="!pl-4">Name</Th>
                    <Th k="rows" className="w-28 text-right [&>button]:ml-auto [&>button]:flex">Rows</Th>
                    <th className="w-56 px-3 py-2 font-medium">Feeds</th>
                    <Th k="created" className="w-32">Created</Th>
                    <Th k="updated" className="w-32">Last edited</Th>
                    <th className="w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((t) => {
                    const feeds = linked.get(t.id) ?? [];
                    const o = origin(t);
                    return (
                      <tr key={t.id} onClick={() => navigate(`/tables/${t.id}`)} className="group cursor-pointer transition-colors hover:bg-muted/40 [&>td]:px-3 [&>td]:py-3">
                        <td className="!pl-4">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <GlyphTile glyph={o.glyph} tone={o.tone} size="sm" variant="soft" className="h-9 w-9 rounded-[11px] [&>svg]:h-5 [&>svg]:w-5" />
                            <div className="min-w-0">
                              <Link to={`/tables/${t.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:underline">{t.name}</Link>
                              <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                                {o.ai && <Sparkles className="h-3 w-3 shrink-0" />}<span className="truncate" title={o.label}>{o.label}</span>
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="text-right"><span className="rounded-full bg-muted/70 px-2 py-0.5 text-xs font-medium tabular-nums">{nf.format(t.lead_count ?? 0)}</span></td>
                        <td>
                          {feeds.length ? (
                            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={feeds.map((f) => f.name).join(", ")}>
                              <List className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{feeds[0].name}</span>{feeds.length > 1 && <span>+{feeds.length - 1}</span>}
                            </span>
                          ) : <span className="text-xs text-muted-foreground/50">–</span>}
                        </td>
                        <td className="text-xs text-muted-foreground" title={format(new Date(t.created_at), "PPpp")}>{format(new Date(t.created_at), "d MMM yyyy")}</td>
                        <td className="text-xs text-muted-foreground" title={format(new Date(t.updated_at), "PPpp")}>{ago(t.updated_at)}</td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground opacity-60 group-hover:opacity-100" aria-label={`Options for ${t.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => navigate(`/tables/${t.id}`)}><ExternalLink className="mr-2 h-4 w-4" /> Open</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setArchive({ id: t.id, name: t.name })}><Trash2 className="mr-2 h-4 w-4" /> Archive</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SurfaceCard>
      </div>

      <NewTableDialog open={newOpen} onOpenChange={setNewOpen} />
      <DeleteConfirmDialog
        open={!!archive}
        onOpenChange={(o) => !o && setArchive(null)}
        onConfirm={() => { if (archive) { del.mutate(archive.id); setArchive(null); } }}
        itemName={archive?.name || ""}
        itemType="table"
        description={`"${archive?.name ?? ""}" is archived and leaves this list. Contacts and lists already made from it stay.`}
      />
    </AppLayout>
  );
}
