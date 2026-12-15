import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, ChevronDown, Copy, Globe, Loader2, Mail, Phone, Play, Users, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ColumnRun, ListColumn, ListRow } from "@/hooks/useDataTables";
import { RUNNABLE, ProviderMark, TYPE_ICON, isPending, smartCell } from "@/components/data-table/DataGrid";
import { isHttpRequestColumn } from "@/hooks/useTableHttpRequests";
import { CompanyLogo, LinkedInLink, PersonAvatar, cleanDomain, flagOf } from "@/components/data-table/visuals";
import { countryName } from "@/components/data-table/search/SearchFilters";

const str = (v: unknown) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
type Meta = { status?: string; provider?: string; error?: string; http_status?: number; steps?: Array<{ provider: string; outcome: string; reason?: string | null }>; sources?: string[]; notes?: string; engine?: string; fields?: Record<string, unknown>; raw?: unknown };

const STATUS: Record<string, { label: string; cls: string }> = {
  found: { label: "Found", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  not_found: { label: "No result", cls: "bg-muted text-muted-foreground" },
  error: { label: "Error", cls: "bg-destructive/10 text-destructive" },
  queued: { label: "Queued", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  idle: { label: "Not run", cls: "bg-muted/70 text-muted-foreground" },
};
const OUTCOME_DOT: Record<string, string> = { found: "bg-emerald-500", not_found: "bg-muted-foreground/40", error: "bg-destructive", skipped: "bg-muted-foreground/20" };

function CopyButton({ value, alwaysVisible = false }: { value: string; alwaysVisible?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label="Copy value" title="Copy"
      onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); }, () => toast.error("Couldn't copy")); }}
      className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground", !alwaysVisible && "opacity-0 focus-visible:opacity-100 group-hover/field:opacity-100")}>
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

/**
 * Record view for one table row: who or what it is, every enrichment with its
 * status and provider trail, then the plain fields. Empty fields fold away.
 */
export function RowDetails({ row, columns, activeKey, runs, onSelectKey, onRunCell, onClose }: {
  row: ListRow;
  columns: ListColumn[];
  activeKey?: string;
  runs?: Record<string, ColumnRun>;
  onSelectKey: (key: string) => void;
  onRunCell: (c: ListColumn) => void;
  onClose: () => void;
}) {
  const d = useMemo(() => row.data ?? {}, [row.data]);
  const [showEmpty, setShowEmpty] = useState(false);
  const activeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [activeKey, row.id]);

  const isPerson = !!d.full_name;
  const name = str(d.full_name) || str(d.company_name) || str(d.name) || `Row ${row.id}`;
  const domain = str(d.company_url ?? d.domain ?? d.website);
  const subtitle = isPerson ? [str(d.title), str(d.company_name)].filter(Boolean).join(" · ") : [str(d.industry), str(d.employee_count) && `${str(d.employee_count).replace(/\s+/g, "")} staff`].filter(Boolean).join(" · ");
  const cc = str(d.country_code);
  const location = [str(d.city), cc ? countryName(cc) : str(d.country)].filter(Boolean).join(", ");
  const linkedin = str(d.employee_linkedin || d.linkedin_url || d.company_linkedin);
  // Prefer a person's work email over a generic company inbox.
  const emails = Object.entries(d).filter(([k, v]) => /email/i.test(k) && typeof v === "string" && v.includes("@")) as Array<[string, string]>;
  const email = (emails.find(([k]) => /work|personal|verified/i.test(k)) ?? emails.find(([k]) => k === "email") ?? emails.find(([, v]) => !/^(info|hello|contact|sales|admin|office|enquiries)@/i.test(v)) ?? emails[0])?.[1];
  const phone = Object.entries(d).find(([k, v]) => /phone/i.test(k) && typeof v === "string" && /\d{6,}/.test(v.replace(/\D/g, "")))?.[1] as string | undefined;

  const { enrich, filled, empty } = useMemo(() => {
    const enrich: ListColumn[] = [], filled: ListColumn[] = [], empty: ListColumn[] = [];
    for (const c of columns) {
      if (RUNNABLE.includes(c.type)) enrich.push(c);
      else if (d[c.key] == null || d[c.key] === "") empty.push(c);
      else filled.push(c);
    }
    return { enrich, filled, empty };
  }, [columns, d]);

  const Field = ({ c }: { c: ListColumn }) => {
    const v = d[c.key];
    const s = str(v);
    const Icon = TYPE_ICON[c.type];
    const on = activeKey === c.key;
    const markdown = c.key === "website_markdown" && !!s;
    return (
      <div ref={on ? activeRef : undefined} onClick={() => onSelectKey(c.key)}
        className={cn("group/field relative grid cursor-pointer items-start rounded-lg px-2.5 py-2 transition-colors",
          markdown ? "grid-cols-[1fr_auto] gap-x-3 gap-y-1" : "grid-cols-[112px_1fr_auto] gap-3",
          on ? "bg-primary/[0.06] shadow-[inset_2px_0_0_hsl(var(--primary))]" : "hover:bg-muted/50")}>
        <span className="flex min-w-0 items-center gap-1.5 pt-px text-xs text-muted-foreground"><Icon className="h-3 w-3 shrink-0 opacity-70" /><span className="truncate" title={c.name}>{c.name}</span></span>
        <div className={cn("min-w-0 break-words text-[13px]", markdown && "col-span-2 row-start-2")}>
          {s ? (markdown
            ? <pre tabIndex={0} aria-label="Website Markdown source" className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/50 p-2 text-xs">{s}</pre>
            : smartCell(c.key, s, d) ?? (c.type === "url" || /^https?:\/\//.test(s)
            ? <a href={/^https?:\/\//i.test(s) ? s : `https://${s}`} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="break-all text-foreground underline-offset-2 hover:underline">{s.replace(/^https?:\/\/(www\.)?/i, "")}</a>
            : <span className={cn(c.type === "number" && "tabular-nums")}>{s}</span>))
            : <span className="text-muted-foreground/50">Empty</span>}
        </div>
        {s ? <CopyButton value={s} alwaysVisible={markdown} /> : <span className="w-6" />}
      </div>
    );
  };

  return (
    <aside className="hidden w-[380px] shrink-0 flex-col border-l bg-background duration-200 animate-in fade-in slide-in-from-right-4 lg:flex">
      {/* Identity */}
      <div className="relative shrink-0 overflow-hidden border-b">
        <div aria-hidden className="absolute inset-x-0 top-0 h-20 bg-gradient-to-br from-primary/[0.12] via-cta/[0.14] to-transparent" />
        <div className="relative px-5 pb-4 pt-5">
          <Button variant="ghost" size="icon" className="absolute right-2.5 top-2.5 h-7 w-7 rounded-full bg-background/60 backdrop-blur hover:bg-background" aria-label="Close details" onClick={onClose}><X className="h-4 w-4" /></Button>
          {isPerson
            ? <PersonAvatar name={name} size={52} className="ring-4 ring-background" />
            : <CompanyLogo domain={domain} name={name} size={52} className="ring-4 ring-background" />}
          <h2 className="mt-3 text-lg font-semibold leading-tight tracking-tight">{name}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
          {location && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">{flagOf(cc) && <span>{flagOf(cc)}</span>}{location}</p>}
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {linkedin && <span className="rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm"><LinkedInLink url={linkedin} label="LinkedIn" className="text-foreground" /></span>}
            {domain && (
              <a href={`https://${cleanDomain(domain)}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm hover:bg-muted">
                <Globe className="h-3.5 w-3.5 text-muted-foreground" />{cleanDomain(domain)}
              </a>
            )}
            {email && <a href={`mailto:${email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm hover:bg-muted"><Mail className="h-3.5 w-3.5 text-muted-foreground" /><span className="truncate">{email}</span></a>}
            {phone && <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm hover:bg-muted"><Phone className="h-3.5 w-3.5 text-muted-foreground" />{phone}</a>}
            {row.contact_id && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><Users className="h-3.5 w-3.5" /> In People</span>}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {enrich.length > 0 && (
          <section>
            <h3 className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Enrichments</h3>
            <div className="space-y-2">
              {enrich.map((c) => {
                const meta = (row.cell_meta?.[c.key] ?? {}) as Meta;
                const v = d[c.key];
                const http = isHttpRequestColumn(c);
                const has = http ? meta.status === "found" : v != null && v !== "";
                const value = http && (v == null || v === "" || typeof v === "object") ? JSON.stringify(v ?? null, null, 2) : str(v);
                const pending = isPending(runs?.[c.id], row, c.key, http);
                const st = pending ? "queued" : has ? "found" : meta.status === "not_found" ? "not_found" : meta.status === "error" ? "error" : "idle";
                const Icon = TYPE_ICON[c.type];
                const on = activeKey === c.key;
                return (
                  <div key={c.id} ref={on ? activeRef : undefined} onClick={() => onSelectKey(c.key)}
                    className={cn("group/field cursor-pointer rounded-xl border bg-card p-3 shadow-sm transition", on ? "border-primary/40 ring-2 ring-primary/10" : "hover:border-primary/25")}>
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><Icon className="h-3.5 w-3.5" /></span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
                      <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS[st].cls)}>
                        {st === "queued" && <Loader2 className="h-3 w-3 animate-spin" />}{st === "error" && <AlertCircle className="h-3 w-3" />}{http && meta.http_status && !pending ? `HTTP ${meta.http_status}` : STATUS[st].label}
                      </span>
                      <button type="button" aria-label={`Run ${c.name} for this row`} title="Run for this row" disabled={pending}
                        onClick={(e) => { e.stopPropagation(); onRunCell(c); }}
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-primary/10 hover:text-primary disabled:opacity-40">
                        <Play className="h-3 w-3 fill-current" />
                      </button>
                    </div>
                    {has && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-[13px]">
                        <span className="pt-0.5"><ProviderMark provider={meta.provider} type={c.type} /></span>
                        <span className={cn("min-w-0 flex-1 whitespace-pre-wrap break-words", http && "max-h-48 overflow-auto font-mono text-xs")}>{value}</span>
                        <CopyButton value={value} />
                      </div>
                    )}
                    {meta.error && <p className="mt-2 text-xs text-destructive">{meta.error}</p>}
                    {meta.notes && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground"><span className="font-medium text-foreground">{meta.provider ?? "Your agent"}:</span> {meta.notes}</p>}
                    {Array.isArray(meta.steps) && meta.steps.length > 0 && (
                      <ol className="mt-2.5 flex flex-wrap items-center gap-1">
                        {meta.steps.map((step, i) => (
                          <li key={i} className="flex items-center gap-1">
                            {i > 0 && <span className="h-px w-2 bg-border" />}
                            <span title={step.reason ?? undefined} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2 py-0.5 text-[11px] capitalize text-muted-foreground">
                              <span className={cn("h-1.5 w-1.5 rounded-full", OUTCOME_DOT[step.outcome] ?? "bg-muted-foreground/30")} />{step.provider}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {c.type === "waterfall" && meta.fields && Object.keys(meta.fields).length > 0 && (
                      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border px-2.5 py-2 text-xs">
                        {Object.entries(meta.fields).filter(([, fv]) => fv != null && fv !== "").map(([k, fv]) => (
                          <div key={k} className="contents">
                            <dt className="text-muted-foreground">{k}</dt>
                            <dd className="min-w-0 truncate" title={str(fv)}>{str(fv)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {c.type === "waterfall" && meta.raw != null && (
                      <details className="mt-2 text-xs" onClick={(e) => e.stopPropagation()}>
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Full {meta.provider ?? "provider"} response</summary>
                        <pre className="mt-1.5 max-h-64 overflow-auto rounded-lg bg-muted/40 p-2 text-[11px] leading-snug">{JSON.stringify(meta.raw, null, 2)}</pre>
                      </details>
                    )}
                    {Array.isArray(meta.sources) && meta.sources.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {[...new Set(meta.sources)].slice(0, 4).map((u) => (
                          <a key={u} href={u} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}
                            className="inline-flex max-w-full items-center gap-1 rounded-full border bg-background py-0.5 pl-1 pr-2 text-[11px] text-muted-foreground hover:text-foreground">
                            <CompanyLogo domain={u} size={14} /><span className="truncate">{cleanDomain(u)}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Fields</h3>
          <div className="space-y-px">
            {filled.map((c) => <Field key={c.id} c={c} />)}
          </div>
          {empty.length > 0 && (
            <>
              <button type="button" onClick={() => setShowEmpty((x) => !x)} className="mt-1 flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground">
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !showEmpty && "-rotate-90")} />
                {showEmpty ? "Hide" : "Show"} {empty.length} empty {empty.length === 1 ? "field" : "fields"}
              </button>
              {(showEmpty || empty.some((c) => c.key === activeKey)) && <div className="space-y-px">{empty.map((c) => <Field key={c.id} c={c} />)}</div>}
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
