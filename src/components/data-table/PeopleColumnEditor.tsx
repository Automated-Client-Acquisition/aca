import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Mail, Phone, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CompanyLogo, PersonAvatar } from "@/components/data-table/visuals";
import { useDataTables, usePeoplePreview, type ListColumn, type PeopleColumnConfig, type PeoplePreview } from "@/hooks/useDataTables";

/**
 * "Find people at company" as an enrichment column (Clay's Find People at These Companies, kept
 * in the table): the company cell counts the people found, and the people land as rows of a
 * linked people table, each pointing back to its company row.
 */
export type PeopleDraft = {
  type: "people"; name: string;
  inputs: { domain?: string; company?: string; country?: string };
  titles: string[]; excludeTitles: string[]; countries: string[]; perCompany: number; hasEmail: boolean;
  /** "new" or the id of an existing people table. */
  target: string; tableName: string;
  carry: string[]; email: boolean; phone: boolean; autoRun: boolean;
};

export const PEOPLE_PRESETS: Array<{ label: string; titles: string[] }> = [
  { label: "Founders & CEOs", titles: ["Founder", "Co-Founder", "CEO", "Managing Director", "Owner"] },
  { label: "Sales leaders", titles: ["Head of Sales", "VP Sales", "Sales Director", "Chief Revenue Officer"] },
  { label: "Marketing leaders", titles: ["Head of Marketing", "Marketing Director", "CMO", "VP Marketing"] },
  { label: "HR & People", titles: ["HR Director", "Head of People", "Chief People Officer", "Talent Acquisition"] },
  { label: "Tech leaders", titles: ["CTO", "Head of Engineering", "VP Engineering", "IT Director"] },
  { label: "Finance", titles: ["CFO", "Finance Director", "Head of Finance"] },
];

const DOMAIN_RE = /^(company_url|domain|website|company_website|company_domain)$/i;
const NAME_RE = /^(company_name|company|name)$/i;
const COUNTRY_RE = /^(country_code|country|hq_country)$/i;
const guess = (columns: ListColumn[], re: RegExp) =>
  (columns.find((c) => re.test(c.key)) ?? columns.find((c) => re.test(c.name.replace(/\s+/g, "_"))))?.key;

/** A company table: has a company domain or name and no person name. */
export const isCompanyTable = (columns: ListColumn[]) =>
  !columns.some((c) => c.key === "full_name") && !!(guess(columns, DOMAIN_RE) || guess(columns, NAME_RE));

export const peopleDraft = (columns: ListColumn[], tableName: string): PeopleDraft => ({
  type: "people", name: "People",
  inputs: { domain: guess(columns, DOMAIN_RE), company: guess(columns, NAME_RE) },
  titles: PEOPLE_PRESETS[0].titles, excludeTitles: [], countries: [], perCompany: 3, hasEmail: false,
  target: "new", tableName: `People at ${tableName}`, carry: [], email: true, phone: false, autoRun: true,
});

export function peopleFromColumn(col: ListColumn): PeopleDraft {
  const c = col.config as Partial<PeopleColumnConfig> & { target_list_id?: string; carry?: Record<string, string>; auto_run?: boolean };
  return {
    type: "people", name: col.name, inputs: c.inputs ?? {},
    titles: c.titles ?? [], excludeTitles: c.exclude_titles ?? [], countries: c.countries ?? [], perCompany: c.per_company ?? 3, hasEmail: !!c.has_email,
    target: c.target_list_id ?? "new", tableName: "", carry: Object.keys(c.carry ?? {}), email: false, phone: false, autoRun: c.auto_run !== false,
  };
}

export const peopleConfig = (d: PeopleDraft): PeopleColumnConfig => ({
  inputs: d.inputs, titles: d.titles, exclude_titles: d.excludeTitles, countries: d.inputs.country ? [] : d.countries,
  per_company: d.perCompany, has_email: d.hasEmail,
});

export function peopleProblems(d: PeopleDraft): string[] {
  const out: string[] = [];
  if (!d.inputs.domain && !d.inputs.company) out.push("Map the company domain (or company name) column.");
  if (!d.titles.length) out.push("Add at least one job title to look for.");
  return out;
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b bg-[color-mix(in_srgb,hsl(var(--muted))_40%,hsl(var(--card)))] px-3 py-2"><h4 className="flex-1 text-[13px] font-semibold">{title}</h4>{right}</div>
      <div className="space-y-3 p-3">{children}</div>
    </section>
  );
}

function Tags({ values, onChange, placeholder, label, tone = "primary" }: { values: string[]; onChange: (v: string[]) => void; placeholder: string; label: string; tone?: "primary" | "muted" }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const vals = raw.split(",").map((s) => s.trim()).filter((s) => s && !values.includes(s));
    if (vals.length) onChange([...values, ...vals]);
    setText("");
  };
  return (
    <div className="flex min-h-[38px] flex-wrap gap-1 rounded-lg border bg-background p-1.5 shadow-sm focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
      {values.map((t) => (
        <span key={t} className={cn("inline-flex items-center gap-1 rounded-md border py-0.5 pl-2 pr-0.5 text-xs", tone === "primary" ? "border-primary/20 bg-primary/5" : "bg-muted/60")}>{t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(values.filter((x) => x !== t))} className="grid h-4 w-4 place-items-center rounded hover:bg-background"><X className="h-3 w-3" /></button>
        </span>
      ))}
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() && add(text)} aria-label={label}
        onKeyDown={(e) => { if ((e.key === "Enter" || e.key === ",") && text.trim()) { e.preventDefault(); add(text); } if (e.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1)); }}
        placeholder={values.length ? "Add" : placeholder} className="min-w-[90px] flex-1 bg-transparent px-1 text-sm outline-none focus-visible:ring-0" />
    </div>
  );
}

const nf = new Intl.NumberFormat();

export function PeopleColumnEditor({ draft, setDraft, columns, listId, editing }: {
  draft: PeopleDraft; setDraft: (d: PeopleDraft) => void; columns: ListColumn[]; listId: string | undefined; editing: boolean;
}) {
  const { data: tables } = useDataTables();
  const peopleTables = (tables ?? []).filter((t) => t.id !== listId && t.source_config?.kind === "people");
  const previewM = usePeoplePreview();
  const [preview, setPreview] = useState<PeoplePreview | null>(null);
  const seq = useRef(0);

  const config = peopleConfig(draft);
  const key = JSON.stringify(config);
  useEffect(() => {
    if (!listId || !config.titles.length || (!config.inputs.domain && !config.inputs.company)) { setPreview(null); return; }
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try { const r = await previewM.mutateAsync({ listId, config }); if (id === seq.current) setPreview(r); }
      catch { if (id === seq.current) setPreview(null); }
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, listId]);

  const togglePreset = (p: { titles: string[] }) => {
    const on = p.titles.every((t) => draft.titles.includes(t));
    setDraft({ ...draft, titles: on ? draft.titles.filter((t) => !p.titles.includes(t)) : [...draft.titles, ...p.titles.filter((t) => !draft.titles.includes(t))] });
  };
  const carryable = columns.filter((c) => !["company_url", "company_name"].includes(c.key) && !c.hidden);
  const input = (k: keyof PeopleDraft["inputs"], label: string, none = "Not mapped") => (
    <div key={k} className="grid grid-cols-[130px_1fr] items-center gap-2">
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">{draft.inputs[k] ? <Check className="h-3 w-3 text-emerald-600" /> : <span className="w-3" />}{label}</span>
      <Select value={draft.inputs[k] || "__none"} onValueChange={(v) => setDraft({ ...draft, inputs: { ...draft.inputs, [k]: v === "__none" ? undefined : v } })}>
        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none">{none}</SelectItem>
          {columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Column name</span>
        <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
      </label>

      <Section title="Company">
        {input("domain", "Company domain")}
        {input("company", "Company name")}
        <p className="text-xs text-muted-foreground">The domain finds the right company. The name is used on rows without one.</p>
      </Section>

      <Section title="Who to look for">
        <div className="flex flex-wrap gap-1.5">
          {PEOPLE_PRESETS.map((p) => {
            const on = p.titles.every((t) => draft.titles.includes(t));
            return <button key={p.label} type="button" onClick={() => togglePreset(p)} className={cn("rounded-full border px-2.5 py-1 text-xs shadow-sm transition", on ? "border-primary/50 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground")}>{p.label}</button>;
          })}
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Job titles ({draft.titles.length})</div>
          <Tags values={draft.titles} onChange={(titles) => setDraft({ ...draft, titles })} placeholder="e.g. Head of Sales" label="Add a job title" />
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Leave out titles with</div>
          <Tags values={draft.excludeTitles} onChange={(excludeTitles) => setDraft({ ...draft, excludeTitles })} placeholder="e.g. Assistant, Intern" label="Add a title to leave out" tone="muted" />
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Country</div>
          {input("country", "Company's country", "Any country (or list below)")}
          {!draft.inputs.country && (
            <div className="mt-2"><Tags values={draft.countries} onChange={(countries) => setDraft({ ...draft, countries: countries.map((c) => c.toUpperCase()) })} placeholder="Any. Or country codes: US, GB, FR" label="Add a country code" tone="muted" /></div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-sm">
            Up to
            <Input type="number" min={1} max={25} value={draft.perCompany} onChange={(e) => setDraft({ ...draft, perCompany: Math.min(25, Math.max(1, Number(e.target.value) || 1)) })} className="h-8 w-16 tabular-nums" />
            per company
          </label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={draft.hasEmail} onCheckedChange={(hasEmail) => setDraft({ ...draft, hasEmail })} /> Only with an email</label>
        </div>
      </Section>

      <Section title="Preview" right={previewM.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}>
        {preview ? (
          <div className={cn("transition-opacity", previewM.isPending && "opacity-50")}>
            <div className="text-sm"><span className="text-lg font-semibold tabular-nums">{nf.format(preview.sample_total ?? preview.rows.length)}</span> <span className="text-muted-foreground">matching people at the first {nf.format(preview.sampled)} of {nf.format(preview.companies)} companies</span></div>
            <ul className="mt-2 space-y-1.5">
              {preview.rows.slice(0, 4).map((r, i) => (
                <li key={i} className="flex min-w-0 items-center gap-2 text-xs">
                  <PersonAvatar name={String(r.full_name ?? "?")} size={24} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{String(r.full_name ?? "")}</span><span className="block truncate text-muted-foreground">{String(r.title ?? "")}</span></span>
                  <CompanyLogo domain={String(r.company_url ?? "")} name={String(r.company_name ?? "")} size={16} />
                </li>
              ))}
            </ul>
          </div>
        ) : <p className="text-xs text-muted-foreground">{previewM.isPending ? "Searching…" : "Map the company and add a job title to see who matches. Searching is free."}</p>}
      </Section>

      <Section title="Where people go">
        {editing && draft.target !== "new" ? (
          <p className="text-sm text-muted-foreground">Into <a href={`/tables/${draft.target}`} className="font-medium text-foreground underline-offset-2 hover:underline">{peopleTables.find((t) => t.id === draft.target)?.name ?? "its people table"}</a>, one row per person, linked to the company row.</p>
        ) : (
          <>
            <Select value={draft.target} onValueChange={(target) => setDraft({ ...draft, target })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="new">A new people table</SelectItem>
                {peopleTables.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {draft.target === "new" && <Input value={draft.tableName} onChange={(e) => setDraft({ ...draft, tableName: e.target.value })} className="h-8" aria-label="New table name" />}
            <p className="text-xs text-muted-foreground">One row per person, linked to its company row. This column shows how many were found.</p>
          </>
        )}
      </Section>

      {carryable.length > 0 && (
        <Section title="Bring along">
          <p className="-mt-1 text-xs text-muted-foreground">Company columns to copy onto each person. Company name and domain always come along.</p>
          <div className="flex flex-wrap gap-1.5">
            {carryable.map((c) => {
              const on = draft.carry.includes(c.key);
              return <button key={c.key} type="button" onClick={() => setDraft({ ...draft, carry: on ? draft.carry.filter((k) => k !== c.key) : [...draft.carry, c.key] })}
                className={cn("rounded-full border px-2.5 py-1 text-xs transition", on ? "border-primary/50 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:text-foreground")}>{c.name}</button>;
            })}
          </div>
        </Section>
      )}

      <Section title="Then, in the people table">
        <label className="flex items-center gap-2 text-sm"><Switch checked={draft.email} onCheckedChange={(email) => setDraft({ ...draft, email })} /><Mail className="h-3.5 w-3.5 text-muted-foreground" /> Find work email (waterfall)</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={draft.phone} onCheckedChange={(phone) => setDraft({ ...draft, phone })} /><Phone className="h-3.5 w-3.5 text-muted-foreground" /> Find mobile phone (waterfall)</label>
        <p className="text-xs text-muted-foreground">{editing ? "Adds the column if the people table doesn't have one yet. " : ""}Mapped for you, and runs on each person as they arrive. Uses your providers' credits.</p>
      </Section>

      <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm shadow-sm">
        <span><span className="font-medium">Run on new companies</span><span className="block text-xs text-muted-foreground">Finds people for rows added to this table later, within 5 minutes.</span></span>
        <Switch checked={draft.autoRun} onCheckedChange={(autoRun) => setDraft({ ...draft, autoRun })} aria-label="Run on new companies" />
      </label>
    </>
  );
}
