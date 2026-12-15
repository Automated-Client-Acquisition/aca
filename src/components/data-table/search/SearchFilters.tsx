import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Check, ChevronDown, ChevronsUpDown, Loader2, Minus, Plus, X } from "lucide-react";
import { BriefcaseGlyph, BuildingGlyph, EnvelopeGlyph, GlobeGlyph, PinGlyph, RadarGlyph, type GlyphProps } from "@/components/glyphs/glyphs";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useTechnologySearch, type IncludeExclude, type SearchKind, type SearchLookups } from "@/hooks/useDataTables";
import { searchFilterNote } from "@/lib/data-providers";

export type FilterField = {
  key: string;
  label: string;
  /** remote: searched on the server as you type (technology has too many values to list). */
  kind: "tags" | "lookup" | "chips" | "remote";
  lookup?: keyof SearchLookups;
  placeholder?: string;
  suggestions?: string[];
};
export type FilterGroup = { title: string; fields: FilterField[] };

/** Tech stack, hiring and news filters, the same for people and companies. */
const SIGNAL_GROUP: FilterGroup = { title: "Signals", fields: [
  { key: "technology", label: "Uses technology", kind: "remote", lookup: "technologies" },
  { key: "hiring_for", label: "Hiring for", kind: "tags", placeholder: "Job posted in the last 3 months", suggestions: ["Account Executive", "SDR", "Marketing Manager", "Software Engineer"] },
  { key: "press", label: "In the news", kind: "lookup", lookup: "press" },
] };

const REGION_FIELD: FilterField = { key: "region_code", label: "US state", kind: "lookup", lookup: "regions" };

export const PEOPLE_GROUPS: FilterGroup[] = [
  { title: "Job", fields: [
    { key: "title", label: "Job title", kind: "tags", placeholder: "Head of Sales, Founder…", suggestions: ["Founder", "CEO", "Head of Sales", "VP Sales", "Marketing Director", "Head of Growth", "CTO", "HR Director"] },
  ] },
  { title: "Company", fields: [
    { key: "industry_linkedin", label: "Industry", kind: "lookup", lookup: "industries" },
    { key: "number_of_employees", label: "Employees", kind: "chips", lookup: "sizes" },
    { key: "revenue", label: "Revenue", kind: "lookup", lookup: "revenues" },
    { key: "company_name", label: "Company name", kind: "tags", placeholder: "Acme, Globex…" },
    { key: "company_url", label: "Domain", kind: "tags", placeholder: "acme.com" },
    { key: "bio_li", label: "LinkedIn description", kind: "tags", placeholder: "Keywords, e.g. SaaS" },
    { key: "services", label: "Services", kind: "tags", placeholder: "What the company sells" },
  ] },
  SIGNAL_GROUP,
  { title: "Location", fields: [
    { key: "country_code", label: "Country", kind: "lookup", lookup: "countries" },
    REGION_FIELD,
    { key: "city", label: "City", kind: "tags", placeholder: "London, Berlin…" },
  ] },
];

export const COMPANY_GROUPS: FilterGroup[] = [
  { title: "Company", fields: [
    { key: "industry", label: "Industry", kind: "lookup", lookup: "industries" },
    { key: "number_of_employees", label: "Employees", kind: "chips", lookup: "sizes" },
    { key: "revenue", label: "Revenue", kind: "lookup", lookup: "revenues" },
    { key: "company_name", label: "Company name", kind: "tags", placeholder: "Acme, Globex…" },
  ] },
  { title: "What they do", fields: [
    { key: "services", label: "Services", kind: "tags", placeholder: "Payroll, SEO, Cloud migration…" },
    { key: "home_page_text", label: "Website mentions", kind: "tags", placeholder: "Words on their homepage" },
    { key: "bio_li", label: "LinkedIn description", kind: "tags", placeholder: "Keywords, e.g. B2B" },
  ] },
  SIGNAL_GROUP,
  { title: "Location", fields: [
    { key: "country_code", label: "Country", kind: "lookup", lookup: "countries" },
    REGION_FIELD,
    { key: "city", label: "City", kind: "tags", placeholder: "London, Berlin…" },
  ] },
];

export const groupsFor = (kind: SearchKind) => (kind === "companies" ? COMPANY_GROUPS : PEOPLE_GROUPS);

const regionNames = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; } })();
export const countryName = (code: string) => { try { return regionNames?.of(code.toUpperCase()) ?? code; } catch { return code; } };
const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
export const displayValue = (key: string, v: string) =>
  key === "country_code" ? countryName(v) : key === "region_code" ? (US_STATES[v.toUpperCase()] ?? v) : v;

type Filters = Record<string, unknown>;
const EMPTY: IncludeExclude = { include: [], exclude: [] };
export const getIE = (f: Filters, key: string): IncludeExclude => (f[key] as IncludeExclude | undefined) ?? EMPTY;

export function setIE(f: Filters, key: string, next: IncludeExclude): Filters {
  const out = { ...f };
  if (!next.include.length && !next.exclude.length) delete out[key];
  else out[key] = next;
  return out;
}

export function countActive(f: Filters, fields: FilterField[]) {
  return fields.reduce((n, x) => { const ie = getIE(f, x.key); return n + ie.include.length + ie.exclude.length; }, 0);
}

/** One value chip. Click the sign to flip include/exclude. */
function ValueChip({ label, excluded, onFlip, onRemove }: { label: string; excluded: boolean; onFlip: () => void; onRemove: () => void }) {
  return (
    <span className={cn("group inline-flex max-w-full items-center gap-1 rounded-md border py-0.5 pl-1 pr-0.5 text-xs",
      excluded ? "border-destructive/30 bg-destructive/5 text-destructive" : "border-primary/25 bg-primary/5 text-foreground")}>
      <button type="button" onClick={onFlip} title={excluded ? "Excluded. Click to include." : "Included. Click to exclude."}
        className={cn("grid h-4 w-4 shrink-0 place-items-center rounded", excluded ? "bg-destructive/15" : "bg-primary/15 text-primary")}>
        {excluded ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
      </button>
      <span className={cn("truncate", excluded && "line-through decoration-destructive/40")}>{label}</span>
      <button type="button" aria-label={`Remove ${label}`} onClick={onRemove} className="grid h-4 w-4 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-3 w-3" /></button>
    </span>
  );
}

function Chips({ field, ie, onChange }: { field: FilterField; ie: IncludeExclude; onChange: (n: IncludeExclude) => void }) {
  const all = [...ie.include.map((v) => ({ v, ex: false })), ...ie.exclude.map((v) => ({ v, ex: true }))];
  if (!all.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {all.map(({ v, ex }) => (
        <ValueChip key={`${ex}-${v}`} label={displayValue(field.key, v)} excluded={ex}
          onRemove={() => onChange({ include: ie.include.filter((x) => x !== v), exclude: ie.exclude.filter((x) => x !== v) })}
          onFlip={() => onChange(ex
            ? { include: [...ie.include, v], exclude: ie.exclude.filter((x) => x !== v) }
            : { include: ie.include.filter((x) => x !== v), exclude: [...ie.exclude, v] })} />
      ))}
    </div>
  );
}

function TagField({ field, ie, onChange }: { field: FilterField; ie: IncludeExclude; onChange: (n: IncludeExclude) => void }) {
  const [text, setText] = useState("");
  const has = (v: string) => ie.include.includes(v) || ie.exclude.includes(v);
  const add = (raw: string) => {
    const vals = raw.split(",").map((s) => s.trim()).filter((s) => s && !has(s));
    if (vals.length) onChange({ ...ie, include: [...ie.include, ...vals] });
    setText("");
  };
  const unused = (field.suggestions ?? []).filter((s) => !has(s));
  return (
    <div>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={field.placeholder}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === ",") && text.trim()) { e.preventDefault(); add(text); }
          if (e.key === "Backspace" && !text && ie.include.length) onChange({ ...ie, include: ie.include.slice(0, -1) });
        }}
        onBlur={() => text.trim() && add(text)}
        className="h-9 w-full rounded-lg border bg-background px-3 text-sm shadow-sm outline-none transition placeholder:text-muted-foreground/60 focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
        aria-label={field.label} />
      <Chips field={field} ie={ie} onChange={onChange} />
      {!ie.include.length && !ie.exclude.length && unused.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {unused.slice(0, 6).map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] text-muted-foreground transition hover:border-primary/40 hover:bg-background hover:text-foreground">+ {s}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function LookupField({ field, ie, options, onChange }: { field: FilterField; ie: IncludeExclude; options: string[]; onChange: (n: IncludeExclude) => void }) {
  const [open, setOpen] = useState(false);
  const picked = new Set([...ie.include, ...ie.exclude]);
  const n = picked.size;
  return (
    <div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="flex h-9 w-full items-center justify-between rounded-lg border bg-background px-3 text-left text-sm text-muted-foreground shadow-sm transition hover:border-primary/40 data-[state=open]:border-primary/50 data-[state=open]:ring-2 data-[state=open]:ring-primary/10">
            <span className="truncate">{n ? `${n} selected` : `Any ${field.label.toLowerCase()}`}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
          <Command>
            <CommandInput placeholder={`Search ${field.label.toLowerCase()}`} />
            <CommandList className="max-h-72">
              <CommandEmpty>{options.length ? "No match." : "Loading…"}</CommandEmpty>
              <CommandGroup>
                {options.map((o) => {
                  const on = picked.has(o);
                  return (
                    <CommandItem key={o} value={`${displayValue(field.key, o)} ${o}`}
                      onSelect={() => onChange(on
                        ? { include: ie.include.filter((x) => x !== o), exclude: ie.exclude.filter((x) => x !== o) }
                        : { ...ie, include: [...ie.include, o] })}>
                      <span className={cn("mr-2 grid h-4 w-4 place-items-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30")}>{on && <Check className="h-3 w-3" />}</span>
                      <span className="truncate">{displayValue(field.key, o)}</span>
                      {field.key === "country_code" && <span className="ml-auto pl-2 text-xs text-muted-foreground">{o}</span>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Chips field={field} ie={ie} onChange={onChange} />
    </div>
  );
}

/** Like LookupField, but the options come from a server search (technology has tens of thousands of names). */
function RemoteLookupField({ field, ie, initial, onChange }: { field: FilterField; ie: IncludeExclude; initial: string[]; onChange: (n: IncludeExclude) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(text), 250); return () => clearTimeout(t); }, [text]);
  const { data: found, isFetching } = useTechnologySearch(term);
  const options = term.trim().length >= 2 ? (found ?? []) : initial;
  const picked = new Set([...ie.include, ...ie.exclude]);
  const toggle = (o: string) => onChange(picked.has(o)
    ? { include: ie.include.filter((x) => x !== o), exclude: ie.exclude.filter((x) => x !== o) }
    : { ...ie, include: [...ie.include, o] });
  return (
    <div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="flex h-9 w-full items-center justify-between rounded-lg border bg-background px-3 text-left text-sm text-muted-foreground shadow-sm transition hover:border-primary/40 data-[state=open]:border-primary/50 data-[state=open]:ring-2 data-[state=open]:ring-primary/10">
            <span className="truncate">{picked.size ? `${picked.size} selected` : "HubSpot, Shopify, Salesforce…"}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search technologies" value={text} onValueChange={setText} />
            <CommandList className="max-h-72">
              <CommandEmpty>{isFetching ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />Searching…</span> : "No technology by that name."}</CommandEmpty>
              <CommandGroup>
                {options.map((o) => {
                  const on = picked.has(o);
                  return (
                    <CommandItem key={o} value={o} onSelect={() => toggle(o)}>
                      <span className={cn("mr-2 grid h-4 w-4 place-items-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30")}>{on && <Check className="h-3 w-3" />}</span>
                      <span className="truncate">{o}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Chips field={field} ie={ie} onChange={onChange} />
    </div>
  );
}

function ChipToggleField({ ie, options, onChange }: { ie: IncludeExclude; options: string[]; onChange: (n: IncludeExclude) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = ie.include.includes(o);
        return (
          <button key={o} type="button" onClick={() => onChange({ ...ie, include: on ? ie.include.filter((x) => x !== o) : [...ie.include, o] })}
            className={cn("rounded-full border px-2.5 py-1 text-xs tabular-nums shadow-sm transition", on ? "border-primary/50 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground")}>
            {o.replace(/\s+/g, "")}
          </button>
        );
      })}
    </div>
  );
}

const SECTION_ICON: Record<string, { glyph: ComponentType<GlyphProps>; tone: GlyphTone }> = {
  Job: { glyph: BriefcaseGlyph, tone: "blue" },
  Company: { glyph: BuildingGlyph, tone: "violet" },
  "What they do": { glyph: GlobeGlyph, tone: "amber" },
  Signals: { glyph: RadarGlyph, tone: "teal" },
  Location: { glyph: PinGlyph, tone: "rose" },
  "Contact data": { glyph: EnvelopeGlyph, tone: "emerald" },
};

function SectionIcon({ title, active }: { title: string; active: boolean }) {
  const s = SECTION_ICON[title] ?? SECTION_ICON.Company;
  return (
    <span className="relative shrink-0">
      <GlyphTile glyph={s.glyph} tone={s.tone} size="sm" variant="soft" />
      {active && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />}
    </span>
  );
}

function Section({ group, kind, provider, filters, lookups, onChange, defaultOpen }: {
  group: FilterGroup; kind: SearchKind; provider?: string | null; filters: Filters; lookups: SearchLookups | undefined; onChange: (f: Filters) => void; defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const active = countActive(filters, group.fields);
  return (
    <section className="border-b border-border/70 last:border-b-0">
      <button type="button" onClick={() => setOpen((o) => !o)} className="group flex w-full items-center gap-2.5 px-4 py-3 text-left">
        <SectionIcon title={group.title} active={active > 0} />
        <span className="text-[13px] font-semibold">{group.title}</span>
        {active > 0 && <span className="rounded-full bg-primary/10 px-1.5 text-[11px] font-medium tabular-nums text-primary">{active}</span>}
        <ChevronDown className={cn("ml-auto h-4 w-4 text-muted-foreground/70 transition-transform group-hover:text-foreground", !open && "-rotate-90")} />
      </button>
      {open && (
        <div className="space-y-4 px-4 pb-5 pl-[52px]">
          {group.fields.map((field) => {
            const ie = getIE(filters, field.key);
            const set = (n: IncludeExclude) => onChange(setIE(filters, field.key, n));
            const options = field.lookup ? (lookups?.[field.lookup] ?? []) : [];
            const note = searchFilterNote(provider, kind, field.key);
            return (
              <div key={field.key}>
                <div className="mb-1.5 text-xs font-medium text-foreground/70">{field.label}</div>
                {note && <p className="-mt-1 mb-1.5 text-[11px] leading-snug text-amber-600 dark:text-amber-400">{note}</p>}
                {field.kind === "tags" && <TagField field={field} ie={ie} onChange={set} />}
                {field.kind === "lookup" && <LookupField field={field} ie={ie} options={options} onChange={set} />}
                {field.kind === "chips" && <ChipToggleField ie={ie} options={options} onChange={set} />}
                {field.kind === "remote" && <RemoteLookupField field={field} ie={ie} initial={options} onChange={set} />}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SearchFilters({ kind, provider, filters, lookups, onChange }: {
  /** The provider the search runs on; fields it can't fully apply get a note. */
  kind: SearchKind; provider?: string | null; filters: Filters; lookups: SearchLookups | undefined; onChange: (f: Filters) => void;
}) {
  const groups = useMemo(() => groupsFor(kind), [kind]);
  return (
    <div>
      {groups.map((g, i) => <Section key={`${kind}-${g.title}`} group={g} kind={kind} provider={provider} filters={filters} lookups={lookups} onChange={onChange} defaultOpen={i < 2 || countActive(filters, g.fields) > 0} />)}
      {kind === "people" && (
        <section className="space-y-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5"><SectionIcon title="Contact data" active={filters.has_email === true || filters.has_phone === true} /><span className="text-[13px] font-semibold">Contact data</span></div>
          {(["has_email", "has_phone"] as const).map((k) => (
            <label key={k} className="flex items-center justify-between pl-[30px] text-sm">
              <span className="text-muted-foreground">{k === "has_email" ? "Has a work email" : "Has a phone number"}</span>
              <Switch checked={filters[k] === true} onCheckedChange={(v) => { const f = { ...filters }; if (v) f[k] = true; else delete f[k]; onChange(f); }} />
            </label>
          ))}
        </section>
      )}
    </div>
  );
}
