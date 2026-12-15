import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, ArrowUp, Building2, ChevronRight, Filter, Loader2, Mail, Phone, RotateCcw, Sparkles, Table2, Users, X,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { SearchFilters, countryName, displayValue, groupsFor, countActive, getIE, setIE } from "@/components/data-table/search/SearchFilters";
import { FinderResultDetails } from "@/components/data-table/search/FinderResultDetails";
import { AppWindowGlyph, BadgeGlyph, FounderGlyph, GrowthGlyph, LedgerGlyph, StoreGlyph, type GlyphProps } from "@/components/glyphs/glyphs";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import { CompanyLogo, LinkedInLink, PersonAvatar, SizeBars, flagOf, formatRange } from "@/components/data-table/visuals";
import { useAiPeopleSearch, useBuildFromSelection, useBuildTable, useSearchLookups, useSearchSources, type AnyFilters, type SearchKind, type SearchPreview } from "@/hooks/useDataTables";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { balanceText } from "@/components/data-providers/ProviderCredits";
import { useDataProviderCredits } from "@/hooks/useDataProviderCredits";

const nf = new Intl.NumberFormat();
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const str = (v: unknown) => (v == null ? "" : String(v));
/** Stable id for a preview row, so a selection survives "Load more". */
const rowKey = (r: Record<string, unknown>, i: number) => str(r.emp_id) || str(r.employee_linkedin) || str(r.company_url) || `${str(r.full_name ?? r.company_name)}-${i}`;

type SelectProps = {
  selected: Set<string>;
  onToggle: (key: string, index: number, shift: boolean) => void;
  onToggleAll: () => void;
};

function HeadCheck({ rows, selected, onToggleAll }: { rows: Record<string, unknown>[] } & Pick<SelectProps, "selected" | "onToggleAll">) {
  const n = rows.filter((r, i) => selected.has(rowKey(r, i))).length;
  return <Checkbox checked={n > 0 && n === rows.length ? true : n > 0 ? "indeterminate" : false} onCheckedChange={onToggleAll} aria-label="Select all shown" />;
}
function RowCheck({ k, i, selected, onToggle }: { k: string; i: number } & Pick<SelectProps, "selected" | "onToggle">) {
  return (
    <td className="!pr-0" onClick={(e) => { e.stopPropagation(); onToggle(k, i, e.shiftKey); }}>
      <Checkbox checked={selected.has(k)} aria-label="Select row" className="pointer-events-none" />
    </td>
  );
}

type IconT = typeof Users;
const STARTERS: Record<SearchKind, Array<{ title: string; prompt: string; icon: ComponentType<GlyphProps>; tone: GlyphTone }>> = {
  people: [
    { title: "Sales leaders at UK fintechs", prompt: "Heads of sales at UK fintechs with 50 to 500 staff", icon: GrowthGlyph, tone: "blue" },
    { title: "Agency founders in the US", prompt: "Founders of US marketing agencies under 20 people", icon: FounderGlyph, tone: "violet" },
    { title: "HR in DACH manufacturing", prompt: "HR directors at manufacturing companies in Germany, Austria and Switzerland", icon: BadgeGlyph, tone: "amber" },
  ],
  companies: [
    { title: "UK accounting firms", prompt: "Accounting firms in the UK with 20 to 250 staff", icon: LedgerGlyph, tone: "emerald" },
    { title: "Shopify agencies", prompt: "Agencies whose website mentions Shopify, in the US and Canada", icon: StoreGlyph, tone: "fuchsia" },
    { title: "SaaS in France", prompt: "B2B software companies in France with 100 to 1000 employees", icon: AppWindowGlyph, tone: "sky" },
  ],
};

const STEPS = [
  { n: 1, title: "Describe or filter", body: "AI turns a sentence into filters you can edit." },
  { n: 2, title: "Preview for free", body: "See the total and real rows. Tick the ones you want." },
  { n: 3, title: "Build a table", body: "Then add emails, phones and AI columns." },
];

const hasSearchFilters = (filters: AnyFilters, quickenrich: boolean) => Object.entries(filters).some(([key, value]) => {
  if (key === "has_email" || key === "has_phone") return quickenrich && value === true;
  const dimension = value as { include?: string[]; exclude?: string[] };
  return !!(dimension?.include?.length || (quickenrich && dimension?.exclude?.length));
});
const locationOf = (r: Record<string, unknown>) => {
  const cc = str(r.country_code);
  return { flag: flagOf(cc), text: [str(r.city), cc ? countryName(cc) : ""].filter(Boolean).join(", ") };
};
const Dash = () => <span className="text-muted-foreground/40">–</span>;

function ContactDot({ on, icon: Icon, label }: { on: boolean; icon: IconT; label: string }) {
  return (
    <span title={on ? `${label} available` : `No ${label.toLowerCase()}`}
      className={cn("grid h-6 w-6 place-items-center rounded-full ring-1 ring-inset transition",
        on ? "bg-emerald-500/10 text-emerald-600 ring-emerald-500/25 dark:text-emerald-400" : "bg-muted/60 text-muted-foreground/40 ring-transparent")}>
      <Icon className="h-3 w-3" />
    </span>
  );
}

const TH = "sticky top-0 z-10 border-b bg-[color-mix(in_srgb,hsl(var(--muted))_55%,hsl(var(--background)))] px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground";
const rowCls = (on: boolean) => cn("group cursor-pointer select-none transition-colors [&>td]:px-4 [&>td]:py-3",
  on ? "bg-primary/[0.045] shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-primary/[0.07]" : "hover:bg-muted/40");

function PeopleRows({ rows, selected, onToggle, onToggleAll }: { rows: Record<string, unknown>[] } & SelectProps) {
  return (
    <table className="w-full min-w-[880px] table-fixed border-separate border-spacing-0 text-sm [&_td]:border-b [&_td]:border-border/60">
      <thead>
        <tr>
          <th className={cn(TH, "w-11 !pr-0")}><HeadCheck rows={rows} selected={selected} onToggleAll={onToggleAll} /></th>
          <th className={cn(TH, "w-[27%]")}>Name</th><th className={cn(TH, "w-[23%]")}>Job title</th><th className={cn(TH, "w-[25%]")}>Company</th>
          <th className={cn(TH, "w-[12%]")}>Size</th><th className={cn(TH, "w-[96px]")}>Contact</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const nm = str(r.full_name) || "Unknown";
          const loc = locationOf(r);
          const k = rowKey(r, i);
          const li = str(r.employee_linkedin);
          return (
            <tr key={k} onClick={(e) => { if (e.currentTarget.contains(e.target as Node)) onToggle(k, i, e.shiftKey); }} className={rowCls(selected.has(k))}>
              <RowCheck k={k} i={i} selected={selected} onToggle={onToggle} />
              <td>
                <span className="flex min-w-0 items-center gap-3">
                  <PersonAvatar name={nm} size={34} />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-medium">{nm}</span>{li && <LinkedInLink url={li} label="" />}</span>
                    {loc.text && <span className="block truncate text-xs text-muted-foreground">{loc.flag && <span className="mr-1">{loc.flag}</span>}{loc.text}</span>}
                  </span>
                  <FinderResultDetails row={r} name={nm} kind="person" />
                </span>
              </td>
              <td><span className="line-clamp-2 text-[13px] leading-snug" title={str(r.title)}>{str(r.title) || <Dash />}</span></td>
              <td>
                <span className="flex min-w-0 items-center gap-2.5">
                  <CompanyLogo domain={str(r.company_url)} name={str(r.company_name)} size={28} />
                  <span className="min-w-0"><span className="block truncate font-medium">{str(r.company_name) || <Dash />}</span><span className="block truncate text-xs text-muted-foreground">{str(r.company_url)}</span></span>
                </span>
              </td>
              <td>{r.employee_count ? <span className="flex items-center gap-2 tabular-nums text-muted-foreground"><SizeBars value={r.employee_count} />{formatRange(r.employee_count)}</span> : <Dash />}</td>
              <td><span className="flex gap-1.5"><ContactDot on={!!r.has_email} icon={Mail} label="Email" /><ContactDot on={!!r.has_phone} icon={Phone} label="Phone" /></span></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CompanyRows({ rows, selected, onToggle, onToggleAll }: { rows: Record<string, unknown>[] } & SelectProps) {
  return (
    <table className="w-full min-w-[880px] table-fixed border-separate border-spacing-0 text-sm [&_td]:border-b [&_td]:border-border/60">
      <thead>
        <tr>
          <th className={cn(TH, "w-11 !pr-0")}><HeadCheck rows={rows} selected={selected} onToggleAll={onToggleAll} /></th>
          <th className={cn(TH, "w-[30%]")}>Company</th><th className={cn(TH, "w-[22%]")}>Industry</th><th className={cn(TH, "w-[13%]")}>Size</th>
          <th className={cn(TH, "w-[14%]")}>Revenue</th><th className={cn(TH, "w-[21%]")}>Location</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const nm = str(r.company_name) || str(r.company_url) || "Unknown";
          const loc = locationOf(r);
          const k = rowKey(r, i);
          const li = str(r.company_linkedin);
          return (
            <tr key={k} onClick={(e) => { if (e.currentTarget.contains(e.target as Node)) onToggle(k, i, e.shiftKey); }} className={rowCls(selected.has(k))}>
              <RowCheck k={k} i={i} selected={selected} onToggle={onToggle} />
              <td>
                <span className="flex min-w-0 items-center gap-3">
                  <CompanyLogo domain={str(r.company_url)} name={nm} size={34} />
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-medium">{nm}</span>{li && <LinkedInLink url={li} label="" />}</span>
                    <span className="block truncate text-xs text-muted-foreground">{str(r.company_url)}</span>
                  </span>
                  <FinderResultDetails row={r} name={nm} kind="company" />
                </span>
              </td>
              <td>{str(r.industry) ? <span className="inline-flex max-w-full rounded-md bg-muted px-2 py-0.5 text-xs" title={str(r.industry)}><span className="truncate">{str(r.industry)}</span></span> : <Dash />}</td>
              <td>{r.employee_count ? <span className="flex items-center gap-2 tabular-nums text-muted-foreground"><SizeBars value={r.employee_count} />{formatRange(r.employee_count)}</span> : <Dash />}</td>
              <td className="truncate tabular-nums text-muted-foreground">{str(r.revenue) || <Dash />}</td>
              <td className="truncate text-muted-foreground">{loc.text ? <>{loc.flag && <span className="mr-1.5">{loc.flag}</span>}{loc.text}</> : <Dash />}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const CHIP_LIMIT = 7;

/** Every chosen filter value as a removable chip, labelled by its field. */
function ActiveChips({ kind, filters, onChange }: { kind: SearchKind; filters: AnyFilters; onChange: (f: AnyFilters) => void }) {
  const [all, setAll] = useState(false);
  const f = filters as Record<string, unknown>;
  const chips: Array<{ key: string; field: string; value: string; ex: boolean }> = [];
  for (const g of groupsFor(kind)) for (const fl of g.fields) {
    const ie = getIE(f, fl.key);
    ie.include.forEach((v) => chips.push({ key: fl.key, field: fl.label, value: v, ex: false }));
    ie.exclude.forEach((v) => chips.push({ key: fl.key, field: fl.label, value: v, ex: true }));
  }
  const flags = (["has_email", "has_phone"] as const).filter((k) => f[k] === true);
  if (!chips.length && !flags.length) return null;
  const remove = (key: string, value: string) => {
    const ie = getIE(f, key);
    onChange(setIE(f, key, { include: ie.include.filter((x) => x !== value), exclude: ie.exclude.filter((x) => x !== value) }) as AnyFilters);
  };
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <Filter className="mr-0.5 h-3.5 w-3.5 text-muted-foreground/60" />
      {(all ? chips : chips.slice(0, CHIP_LIMIT)).map((c) => (
        <span key={`${c.key}-${c.ex}-${c.value}`} className={cn("inline-flex max-w-[260px] items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-xs shadow-sm",
          c.ex ? "border-destructive/25 bg-destructive/5" : "bg-card")}>
          <span className="shrink-0 text-muted-foreground">{c.field}{c.ex ? " is not" : ""}</span>
          <span className={cn("truncate font-medium", c.ex && "text-destructive")}>{displayValue(c.key, c.value)}</span>
          <button type="button" aria-label={`Remove ${c.value}`} onClick={() => remove(c.key, c.value)} className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-3 w-3" /></button>
        </span>
      ))}
      {chips.length > CHIP_LIMIT && (
        <button type="button" onClick={() => setAll((x) => !x)} className="rounded-full px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/[0.07]">
          {all ? "Show less" : `+${chips.length - CHIP_LIMIT} more`}
        </button>
      )}
      {flags.map((k) => (
        <span key={k} className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pl-2.5 pr-1 text-xs font-medium shadow-sm">
          {k === "has_email" ? "Has email" : "Has phone"}
          <button type="button" aria-label="Remove" onClick={() => { const n = { ...f }; delete n[k]; onChange(n as AnyFilters); }} className="grid h-4 w-4 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-3 w-3" /></button>
        </span>
      ))}
    </div>
  );
}

function PromptBox({ value, onChange, onSubmit, loading, placeholder, size = "sm" }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; loading: boolean; placeholder: string; size?: "sm" | "lg";
}) {
  const lg = size === "lg";
  return (
    <div className={cn("rounded-2xl bg-gradient-to-br from-primary/60 via-cta/70 to-primary/30 p-px", lg ? "shadow-[0_20px_60px_-20px_hsl(var(--primary)/0.35)]" : "shadow-sm")}>
      <div className={cn("rounded-[15px] bg-background", lg ? "p-3" : "p-2")}>
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} autoFocus={lg}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSubmit(); } }}
          placeholder={placeholder}
          className={cn("w-full resize-none bg-transparent px-1.5 outline-none focus-visible:ring-0 placeholder:text-muted-foreground/60", lg ? "text-base leading-relaxed" : "text-sm")} aria-label={placeholder} />
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/[0.07] px-2 py-0.5 text-[11px] font-medium text-primary"><Sparkles className="h-3 w-3" /> AI fills the filters</span>
          <span className="flex-1" />
          {lg && <span className="hidden text-[11px] text-muted-foreground sm:inline">Press Enter</span>}
          <Button size="sm" variant="cta" className={cn("rounded-xl", lg ? "h-9 px-4" : "h-7 w-7 p-0")} onClick={onSubmit} disabled={loading || !value.trim()} aria-label="Search with AI">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : lg ? <>Search <ArrowRight className="h-4 w-4" /></> : <ArrowUp className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Clay-style search: filters on the left, a live preview on the right, and a
 * build bar that imports every match into a new table. Searching is free.
 */
export default function TableFind() {
  const { kind: kindParam } = useParams();
  const kind: SearchKind = kindParam === "companies" ? "companies" : "people";
  const noun = kind === "companies" ? "companies" : "people";
  const navigate = useNavigate();
  const { data: lookups, error: lookupError } = useSearchLookups();
  const search = useAiPeopleSearch(kind);
  const build = useBuildTable(kind);
  const buildSel = useBuildFromSelection(kind);
  const more = useAiPeopleSearch(kind);
  const { data: sourceData } = useSearchSources();
  // "auto" = the first connected of QuickEnrich, GetLeads, BlitzAPI (decided server-side).
  const [provider, setProvider] = useState<string>("auto");
  const sources = sourceData?.sources ?? [];
  const effective = provider === "auto" ? sourceData?.auto ?? null : provider;
  const supportsExclusionsAndAvailability = effective === "quickenrich";
  const canIncludeWebsiteMarkdown = kind === "companies" && effective === "quickenrich";
  const [websiteMarkdown, setWebsiteMarkdown] = useState(false);
  const includeWebsiteMarkdown = canIncludeWebsiteMarkdown && websiteMarkdown;
  const effectiveLabel = sources.find((s) => s.id === effective)?.label ?? "QuickEnrich";
  const paid = effective != null && effective !== "quickenrich";
  const { data: credits } = useDataProviderCredits();
  const effectiveSource = sources.find((s) => s.id === effective);
  const costShort = paid ? "1 credit / row" : kind === "people" ? "Free search" : "1 credit / company";
  const costLong = paid ? `${effectiveLabel} bills 1 credit per row imported` : kind === "people" ? "QuickEnrich people search and import are free" : "QuickEnrich bills 1 credit per company";
  const balanceLow = (id?: string | null) => {
    const b = id ? credits?.[id] : undefined;
    if (!b || b.unlimited || b.remaining == null) return false;
    return b.limit ? b.remaining / b.limit < 0.1 : b.remaining < 50;
  };

  const [filters, setFilters] = useState<AnyFilters>({});
  const [result, setResult] = useState<SearchPreview | null>(null);
  const [prompt, setPrompt] = useState("");
  const [firstPrompt, setFirstPrompt] = useState("");
  const [name, setName] = useState("");
  const [maxRows, setMaxRows] = useState("");
  const [maxTouched, setMaxTouched] = useState(false);
  const seq = useRef(0);
  // Rows loaded past the first page, the next cursor, and the ticked rows (key → row).
  const [extra, setExtra] = useState<Record<string, unknown>[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, Record<string, unknown>>>(new Map());
  const lastIndex = useRef<number | null>(null);
  const skipNextPreview = useRef(false);

  // Reset when switching between people and companies.
  useEffect(() => { setFilters({}); setResult(null); setPrompt(""); setFirstPrompt(""); setName(""); setMaxRows(""); setMaxTouched(false); }, [kind]);

  const applyResult = (r: SearchPreview) => {
    setResult(r);
    setExtra([]);
    setCursor(r.next_cursor ?? null);
    setSelected(new Map());
    lastIndex.current = null;
    if (r.total != null && !maxTouched) setMaxRows(String(Math.min(r.total, 10000)));
    else if (r.total == null && r.has_matches && !maxTouched) setMaxRows("100");
    if (r.dropped?.length) toast.message(`Left out values QuickEnrich doesn't know: ${r.dropped.join(", ")}`);
  };

  // Live preview: re-run 500ms after the filters stop changing. Only the latest answer is shown.
  const filterKey = JSON.stringify(filters);
  const canSearch = hasSearchFilters(filters, supportsExclusionsAndAvailability);
  useEffect(() => {
    if (skipNextPreview.current) { skipNextPreview.current = false; return; }
    const id = ++seq.current;
    setResult(null);
    setExtra([]);
    setCursor(null);
    setSelected(new Map());
    lastIndex.current = null;
    if (!canSearch) return;
    const t = setTimeout(async () => {
      try {
        const r = await search.mutateAsync({ mode: "preview", filters, provider, includeWebsiteMarkdown });
        if (id === seq.current) applyResult(r);
      } catch (e) { if (id === seq.current) toast.error((e as Error).message); }
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, provider, effective, canSearch, includeWebsiteMarkdown]);

  // Paid providers preview a count only; a sample of rows is fetched (and billed) on request.
  const loadSample = async () => {
    const id = ++seq.current;
    try {
      const r = await search.mutateAsync({ mode: "preview", filters, provider, sample: true, includeWebsiteMarkdown });
      if (id === seq.current) applyResult(r);
    } catch (e) { toast.error((e as Error).message); }
  };

  const ask = async (text = prompt) => {
    const t = text.trim();
    if (!t) return;
    const refining = canSearch;
    const id = ++seq.current;
    try {
      const r = await search.mutateAsync({ mode: "parse", prompt: t, filters: refining ? filters : undefined, provider, includeWebsiteMarkdown });
      if (id !== seq.current) return;
      skipNextPreview.current = JSON.stringify(r.filters) !== filterKey;
      setFilters(r.filters);
      applyResult(r);
      if (!refining) { setFirstPrompt(t); if (r.name) setName(r.name); }
      setPrompt("");
    } catch (e) { toast.error((e as Error).message); }
  };

  const rows = useMemo(() => [...(result?.rows ?? []), ...extra], [result, extra]);
  const selectedKeys = useMemo(() => new Set(selected.keys()), [selected]);

  const toggle = useCallback((key: string, index: number, shift: boolean) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (shift && lastIndex.current != null) {
        // Shift-click selects (or clears) the whole range, like a file list.
        const [a, b] = [Math.min(lastIndex.current, index), Math.max(lastIndex.current, index)];
        const on = !prev.has(key);
        for (let i = a; i <= b; i++) { const k = rowKey(rows[i], i); if (on) next.set(k, rows[i]); else next.delete(k); }
      } else if (next.has(key)) next.delete(key);
      else next.set(key, rows[index]);
      lastIndex.current = index;
      return next;
    });
  }, [rows]);

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      const all = rows.every((r, i) => prev.has(rowKey(r, i)));
      const next = new Map(prev);
      rows.forEach((r, i) => { const k = rowKey(r, i); if (all) next.delete(k); else next.set(k, r); });
      return next;
    });
  }, [rows]);

  const loadMore = async () => {
    if (!cursor) return;
    const id = seq.current;
    try {
      const r = await more.mutateAsync({ mode: "preview", filters, cursor, provider, includeWebsiteMarkdown });
      if (id !== seq.current) return;
      setExtra((x) => [...x, ...r.rows]);
      setCursor(r.next_cursor ?? null);
    } catch (e) { toast.error((e as Error).message); }
  };

  const buildSelected = async () => {
    const picked = [...selected.values()];
    const r = await buildSel.mutateAsync({ rows: picked, filters, provider: result?.provider, prompt: firstPrompt || undefined, includeWebsiteMarkdown, name: name.trim() || firstPrompt.slice(0, 80) || (kind === "companies" ? "Selected companies" : "Selected people") }).catch(() => null);
    if (!r) return;
    toast.success(`Table made with ${nf.format(r.rows)} ${noun}`);
    navigate(`/tables/${r.list_id}`);
  };

  const reset = () => { seq.current++; setExtra([]); setCursor(null); setSelected(new Map()); setFilters({}); setResult(null); setPrompt(""); setFirstPrompt(""); setName(""); setMaxRows(""); setMaxTouched(false); };

  const doBuild = async () => {
    if (!result?.total && !result?.has_matches) return;
    // With no count from the provider, the number typed (default 100) is the cap.
    const ceiling = result.total ?? 10000;
    const n = Math.max(1, Math.min(ceiling, Math.floor(Number(maxRows) || Math.min(ceiling, 100))));
    const r = await build.mutateAsync({ filters, provider, includeWebsiteMarkdown, name: name.trim() || firstPrompt.slice(0, 80) || (kind === "companies" ? "Company search" : "People search"), prompt: firstPrompt || undefined, maxRows: n });
    toast.success(`Importing ${nf.format(r.max_rows)} ${noun} in the background`);
    navigate(`/tables/${r.list_id}`);
  };

  const activeCount = useMemo(() => groupsFor(kind).reduce((n, g) => n + countActive(filters as Record<string, unknown>, g.fields), 0) + (("has_email" in filters) ? 1 : 0) + (("has_phone" in filters) ? 1 : 0), [filters, kind]);
  const loading = search.isPending;
  const total = result?.total ?? null;
  const empty = !result && !loading;
  // Share of the loaded preview rows with contact data, as a quick quality read.
  const coverage = useMemo(() => {
    if (kind !== "people" || !rows.length) return null;
    const pct = (k: string) => Math.round((rows.filter((r) => !!r[k]).length / rows.length) * 100);
    return { email: pct("has_email"), phone: pct("has_phone") };
  }, [rows, kind]);
  const panelBg = "bg-[color-mix(in_srgb,hsl(var(--muted))_35%,hsl(var(--background)))]";

  return (
    <AppLayout workspace disableScroll hideActivationChecklist>
      <div className="flex h-full min-h-0 flex-col bg-background">
        {/* Breadcrumb + kind switch */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
          <SidebarTrigger className="h-8 w-8 text-muted-foreground" />
          <Link to="/tables" className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Tables</Link>
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50" />
          <span className="whitespace-nowrap text-sm font-medium">Find {noun}</span>
          <div className="ml-3 hidden rounded-lg border bg-muted/60 p-0.5 sm:flex">
            {(["people", "companies"] as const).map((k) => (
              <button key={k} type="button" onClick={() => navigate(`/tables/new/${k}`)}
                className={cn("flex items-center gap-1.5 rounded-md px-3 py-1 text-xs transition", kind === k ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {k === "people" ? <Users className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}{k === "people" ? "People" : "Companies"}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger className="mr-1 h-8 w-auto gap-2 whitespace-nowrap rounded-lg px-2.5 text-xs shadow-sm" aria-label="Search with" title={costLong}>
              {effectiveSource && <CompanyLogo domain={effectiveSource.domain} name={effectiveSource.label} size={16} className="rounded" />}
              <span className="font-medium text-foreground">{provider === "auto" ? `Auto · ${effectiveLabel}` : effectiveLabel}</span>
              {balanceText(effective ? credits?.[effective] : undefined) && (
                <>
                  <span className="h-3.5 w-px bg-border" />
                  <span className={cn("tabular-nums", balanceLow(effective) ? "font-medium text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>
                    {balanceText(credits?.[effective!])}
                  </span>
                </>
              )}
              <span className="hidden h-3.5 w-px bg-border lg:block" />
              <span className={cn("hidden items-center gap-1.5 lg:inline-flex", paid || kind === "companies" ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400")}>
                <span className={cn("h-1.5 w-1.5 rounded-full", paid || kind === "companies" ? "bg-amber-500" : "bg-emerald-500")} />
                {costShort}
              </span>
            </SelectTrigger>
            <SelectContent align="end" className="w-[300px]">
              <SelectItem value="auto" className="py-2">
                <span className="flex flex-col">
                  <span className="font-medium">Auto{sourceData?.auto ? ` · ${sources.find((s) => s.id === sourceData.auto)?.label ?? sourceData.auto}` : ""}</span>
                  <span className="text-[11px] text-muted-foreground">First connected of QuickEnrich, GetLeads, BlitzAPI</span>
                </span>
              </SelectItem>
              {sources.map((s) => {
                const left = s.connected ? balanceText(credits?.[s.id]) : null;
                return (
                  <SelectItem key={s.id} value={s.id} disabled={!s.connected} className="py-2">
                    <span className="flex items-start gap-2.5">
                      <CompanyLogo domain={s.domain} name={s.label} size={18} className="mt-0.5 rounded" />
                      <span className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-2">
                          <span className="font-medium">{s.label}</span>
                          {!s.connected ? <span className="text-[11px] text-muted-foreground">No key</span>
                            : left && <span className={cn("text-[11px] tabular-nums", balanceLow(s.id) ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400")}>{left}</span>}
                        </span>
                        <span className="text-[11px] leading-snug text-muted-foreground">{s.billing}</span>
                      </span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Filters */}
          <aside className={cn("flex max-h-[42%] w-full shrink-0 flex-col border-b md:max-h-none md:w-[320px] md:border-b-0 md:border-r", panelBg)}>
            {!empty && (
              <div className="border-b p-3">
                <PromptBox value={prompt} onChange={setPrompt} onSubmit={() => ask()} loading={loading}
                  placeholder={canSearch ? "Refine: only VPs, add Ireland…" : `Describe the ${noun} you want`} />
              </div>
            )}
            <div className="flex items-center gap-2 px-4 pb-1 pt-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Filters</span>
              {activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold tabular-nums text-primary-foreground">{activeCount}</span>}
              {activeCount > 0 && <button type="button" onClick={reset} className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw className="h-3 w-3" /> Clear all</button>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {lookupError ? <p className="px-4 py-3 text-sm text-destructive">{(lookupError as Error).message}</p> : null}
              {canIncludeWebsiteMarkdown && (
                <label className="flex items-start gap-2.5 border-b border-border/70 px-4 py-3 text-sm">
                  <Checkbox checked={websiteMarkdown} onCheckedChange={(checked) => setWebsiteMarkdown(checked === true)} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block font-medium">Include website Markdown</span>
                    <span className="block text-xs text-muted-foreground">Save the full homepage text in the company table when available.</span>
                  </span>
                </label>
              )}
              <SearchFilters kind={kind} provider={effective} filters={filters as Record<string, unknown>} lookups={lookups} onChange={(f) => setFilters(f as AnyFilters)} />
            </div>
          </aside>

          {/* Results */}
          <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {empty ? (
              <div className="relative flex-1 overflow-auto">
                <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(hsl(var(--foreground)/0.08)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)]" />
                <div aria-hidden className="pointer-events-none absolute left-1/2 top-[-140px] h-[380px] w-[760px] -translate-x-1/2 rounded-full bg-gradient-to-r from-primary/15 via-cta/25 to-primary/10 blur-3xl" />
                <div className="relative mx-auto w-full max-w-[720px] px-6 pb-12 pt-14 sm:pt-20">
                  <div className="text-center">
                    <span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
                      {kind === "people" ? <Users className="h-3.5 w-3.5 text-primary" /> : <Building2 className="h-3.5 w-3.5 text-primary" />}
                      {kind === "people" ? "People search" : "Company search"} <span className="text-muted-foreground/40">·</span> {paid ? `live count on ${effectiveLabel}, 1 credit per row imported` : kind === "people" ? "live preview, no credits" : "1 credit per company returned"}
                    </span>
                    <h1 className="mt-5 text-balance text-3xl font-semibold tracking-tight sm:text-[40px] sm:leading-[1.1]">
                      {kind === "people" ? "Find the people " : "Find the companies "}
                      <span className="bg-gradient-to-r from-primary to-[hsl(25_90%_55%)] bg-clip-text text-transparent">{kind === "people" ? "you want to reach" : "you want to sell to"}</span>
                    </h1>
                    <p className="mx-auto mt-3 max-w-md text-balance text-[15px] text-muted-foreground">
                      {kind === "people" ? "Describe who you're after, or use the filters. You see the total and real rows before anything is imported." : "Search by industry, size, location or what's on their website. Then find the right people at each one."}
                    </p>
                  </div>

                  <div className="mt-8">
                    <PromptBox size="lg" value={prompt} onChange={setPrompt} onSubmit={() => ask()} loading={loading}
                      placeholder={kind === "people" ? "e.g. Heads of sales at UK fintechs with 50 to 500 staff" : "e.g. Accounting firms in the UK with 20 to 250 staff"} />
                  </div>

                  <div className="mt-8">
                    <div className="mb-2.5 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground/80">Or start from an example</div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {STARTERS[kind].map((s) => (
                        <button key={s.title} type="button" onClick={() => { setPrompt(s.prompt); ask(s.prompt); }}
                          className="group flex flex-col rounded-xl border bg-card/90 p-4 text-left shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg">
                          <GlyphTile glyph={s.icon} tone={s.tone} className="mb-3.5 transition duration-300 ease-out group-hover:-rotate-[4deg] group-hover:scale-[1.06]" />
                          <span className="text-sm font-semibold">{s.title}</span>
                          <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{s.prompt}</span>
                          <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary opacity-0 transition group-hover:opacity-100">Run this search <ArrowRight className="h-3 w-3" /></span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <ol className="mt-10 grid gap-4 border-t pt-8 sm:grid-cols-3">
                    {STEPS.map((s) => (
                      <li key={s.n} className="flex gap-3">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border bg-background text-xs font-semibold tabular-nums text-muted-foreground shadow-sm">{s.n}</span>
                        <span><span className="block text-sm font-medium">{s.title}</span><span className="block text-xs leading-relaxed text-muted-foreground">{s.body}</span></span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : (
              <>
                <div className="shrink-0 border-b px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex items-baseline gap-2">
                      {total == null && loading ? <Skeleton className="h-8 w-40" /> : (
                        <span className="text-[30px] font-semibold leading-none tabular-nums tracking-tight">{total != null ? nf.format(total) : "–"}</span>
                      )}
                      <span className="text-sm text-muted-foreground">{noun} match</span>
                    </div>
                    {coverage && (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs text-muted-foreground" title="Share of the rows shown that have an email">
                          <Mail className="h-3 w-3" /><span className="font-medium tabular-nums text-foreground">{coverage.email}%</span> email
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs text-muted-foreground" title="Share of the rows shown that have a phone">
                          <Phone className="h-3 w-3" /><span className="font-medium tabular-nums text-foreground">{coverage.phone}%</span> phone
                        </span>
                      </div>
                    )}
                    {loading && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Updating</span>}
                    {result?.provider_label && <span className="text-xs text-muted-foreground">on {result.provider_label}</span>}
                  </div>
                  {!!result?.unsupported?.length && (
                    <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/[0.06] px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-300">
                      {result.provider_label ?? "This provider"} can't apply: {result.unsupported.join(", ")}. The count ignores them, so remove them or search with another provider before building.
                    </p>
                  )}
                  <ActiveChips kind={kind} filters={filters} onChange={setFilters} />
                </div>

                <div className={cn("min-h-0 flex-1 overflow-auto transition-opacity", loading && "opacity-60", selected.size > 0 && "pb-24")}>
                  {result && rows.length > 0 ? (
                    <>
                      {kind === "people"
                        ? <PeopleRows rows={rows} selected={selectedKeys} onToggle={toggle} onToggleAll={toggleAll} />
                        : <CompanyRows rows={rows} selected={selectedKeys} onToggle={toggle} onToggleAll={toggleAll} />}
                      <div className="flex flex-col items-center gap-2 py-5">
                        <span className="text-xs text-muted-foreground">Showing <span className="font-medium tabular-nums text-foreground">{nf.format(rows.length)}</span>{total != null && <> of <span className="tabular-nums">{nf.format(total)}</span></>}</span>
                        {cursor && (
                          <Button variant="outline" size="sm" className="rounded-full px-4 shadow-sm" onClick={loadMore} disabled={more.isPending}>
                            {more.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} {paid ? "Show 10 more (about 10 credits)" : includeWebsiteMarkdown ? "Show 10 more" : "Show 50 more"}
                          </Button>
                        )}
                      </div>
                    </>
                  ) : result?.sample_available && ((result.total ?? 0) > 0 || result.has_matches) && !loading ? (
                    <div className="grid h-full place-items-center p-8 text-center">
                      <div className="max-w-sm">
                        <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-muted text-muted-foreground"><Users className="h-5 w-5" /></span>
                        <p className="font-medium">{result.total != null ? `${nf.format(result.total)} ${noun} on ${result.provider_label}` : `${result.provider_label} has matches`}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {result.total != null
                            ? `${result.provider_label} bills every row it returns, so the preview shows the count. Look at a sample before importing.`
                            : `${result.provider_label} doesn't say how many for this search, and bills every row it returns. Look at a sample, then set how many to import.`}
                        </p>
                        <Button variant="outline" size="sm" className="mt-4 rounded-full px-4" onClick={loadSample} disabled={search.isPending}>Show 10 sample rows (about 10 credits)</Button>
                      </div>
                    </div>
                  ) : result && !loading ? (
                    <div className="grid h-full place-items-center p-8 text-center">
                      <div>
                        <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-muted text-muted-foreground"><Filter className="h-5 w-5" /></span>
                        <p className="font-medium">No {noun} match</p>
                        <p className="mt-1 text-sm text-muted-foreground">Remove a filter or loosen one.</p>
                      </div>
                    </div>
                  ) : (
                    <div>{Array.from({ length: 9 }).map((_, i) => <div key={i} className="flex items-center gap-3 border-b border-border/60 px-4 py-3.5"><Skeleton className="h-4 w-4 rounded" /><Skeleton className="h-8 w-8 rounded-full" /><Skeleton className="h-4 w-1/5" /><Skeleton className="h-4 w-1/6" /><Skeleton className="h-7 w-7 rounded-md" /><Skeleton className="h-4 w-1/6" /><Skeleton className="ml-auto h-6 w-14 rounded-full" /></div>)}</div>
                  )}
                </div>

                {/* Build bar: import every match */}
                <div className={cn("flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-2 md:flex-nowrap md:gap-3 md:px-5 md:py-3", panelBg)}>
                  <span className="hidden min-w-0 truncate text-xs text-muted-foreground 2xl:inline">
                    Tick rows to build from a selection, or import every match. <kbd className="ml-1 rounded border bg-background px-1.5 py-px font-sans text-[10px] font-medium shadow-sm">Shift</kbd> + click selects a range.
                  </span>
                  <span className="hidden truncate text-xs text-muted-foreground lg:inline 2xl:hidden">Tick rows to build from a selection</span>
                  <span className="hidden flex-1 md:block" />
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Table name"
                    className="h-9 w-full min-w-0 shrink rounded-lg border bg-background px-3 text-sm shadow-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary/50 focus:ring-2 focus:ring-primary/10 focus-visible:ring-0 md:w-56" aria-label="Table name" />
                  <div className="flex h-9 shrink-0 items-center gap-2 rounded-lg border bg-background pl-3 pr-1 text-sm shadow-sm">
                    <span className="text-muted-foreground">Import</span>
                    <input value={maxRows} onChange={(e) => { setMaxTouched(true); setMaxRows(e.target.value.replace(/[^\d]/g, "")); }}
                      className="h-7 w-20 rounded-md bg-muted/60 px-2 text-right font-medium tabular-nums outline-none focus:bg-muted focus-visible:ring-0" inputMode="numeric" aria-label={`How many ${noun} to import`} />
                    {total != null && <span className="pr-2 tabular-nums text-muted-foreground">of {compact.format(total)}</span>}
                  </div>
                  <Button variant="cta" className="h-9 shrink-0 rounded-lg" onClick={doBuild} disabled={build.isPending || !(total || result?.has_matches) || loading || !!result?.unsupported?.length}>
                    {build.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Table2 className="h-4 w-4" />} Build table
                  </Button>
                </div>

                {/* Selection dock */}
                {selected.size > 0 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-[100px] z-30 flex justify-center px-4 md:bottom-[76px]">
                    <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900 p-1.5 pl-2 text-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.5)] duration-200 animate-in fade-in slide-in-from-bottom-3 dark:bg-zinc-800 md:flex-nowrap">
                      <span className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-sm">
                        <span className="grid h-5 min-w-5 place-items-center rounded-md bg-cta px-1 text-[11px] font-bold tabular-nums text-cta-foreground">{nf.format(selected.size)}</span>
                        selected
                      </span>
                      <button type="button" onClick={() => setSelected(new Map())} className="rounded-lg px-2.5 py-1.5 text-sm text-white/60 transition hover:bg-white/10 hover:text-white">Clear</button>
                      <span className="mx-0.5 h-6 w-px bg-white/15" />
                      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Table name"
                        className="h-9 w-48 rounded-xl border border-white/10 bg-white/[0.06] px-3 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/30 focus-visible:ring-0" aria-label="Table name for the selection" />
                      <Button variant="cta" className="h-9 rounded-xl" onClick={buildSelected} disabled={buildSel.isPending}>
                        {buildSel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Table2 className="h-4 w-4" />} Build table from {nf.format(selected.size)}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </AppLayout>
  );
}
