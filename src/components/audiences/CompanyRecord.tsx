import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import { Globe, Linkedin, Loader2, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CompanyLogo, PersonAvatar, cleanDomain, flagOf } from "@/components/data-table/visuals";
import { LinkedDealsCard } from "@/components/deals/LinkedDealsCard";
import { RecordFields, fieldCount, type FieldDef } from "@/components/audiences/RecordFields";
import { useCompanyContacts, useCrmCompany, useUpdateCrmCompany, type CrmCompany } from "@/hooks/useCrmCompanies";

const ago = (iso?: string | null) => (iso ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true }) : null);
const human = (s?: string | null) => (s ? s.replace(/_/g, " ") : null);

const STAGES = [
  { value: "prospect", label: "Prospect" }, { value: "active", label: "Active" }, { value: "customer", label: "Customer" }, { value: "lost", label: "Lost" },
];

type Editable = "name" | "domain" | "website_url" | "linkedin_url" | "industry" | "employee_count" | "country" | "city" | "description" | "account_stage" | "notes";
const CORE: Array<{ key: Editable; label: string; type?: FieldDef["type"] }> = [
  { key: "name", label: "Name" }, { key: "domain", label: "Domain", type: "url" }, { key: "website_url", label: "Website", type: "url" },
  { key: "linkedin_url", label: "LinkedIn", type: "url" }, { key: "industry", label: "Industry" }, { key: "employee_count", label: "Employees", type: "number" },
  { key: "city", label: "City" }, { key: "country", label: "Country" }, { key: "account_stage", label: "Stage", type: "select" },
  { key: "description", label: "Description", type: "long" }, { key: "notes", label: "Notes", type: "long" },
];

/** Turn what was typed into a crm_companies patch. */
export function companyPatch(key: string, raw: string): Partial<CrmCompany> {
  const v = raw === "" ? null : raw;
  if (key === "tags") return { tags: raw.split(",").map((t) => t.trim()).filter(Boolean) };
  if (key === "employee_count") return { employee_count: v == null ? null : Math.max(0, Math.round(Number(v))) || null };
  if (key === "domain") return { domain: v ? cleanDomain(v) : null };
  if (key === "name") return { name: raw || "Unnamed company" };
  return { [key]: v } as Partial<CrmCompany>;
}

/** A company, editable in place: its fields, the people you have there, and its deals. */
export function CompanyRecord({ companyId, initial, variant = "panel", onClose, onSaved }: {
  companyId: string; initial?: CrmCompany | null; variant?: "panel" | "page"; onClose?: () => void; onSaved?: (c: CrmCompany) => void;
}) {
  const q = useCrmCompany(companyId);
  const company = q.data ?? initial ?? null;
  const people = useCompanyContacts(companyId);
  const update = useUpdateCrmCompany();
  const [tab, setTab] = useState<"overview" | "fields">("overview");

  const save = async (key: string, raw: string) => {
    if (!company) return;
    const saved = await update.mutateAsync({ id: company.id, patch: companyPatch(key, raw) as never }).catch(() => null);
    if (saved) onSaved?.(saved);
  };

  const fields = useMemo<FieldDef[]>(() => {
    if (!company) return [];
    const out: FieldDef[] = CORE.map((f) => ({
      key: f.key, label: f.label, type: f.type, value: company[f.key] as string | number | null,
      options: f.key === "account_stage" ? STAGES : undefined,
      source: f.key !== "account_stage" && f.key !== "notes" && company.enrichment_source && company.enrichment_updated_at ? human(company.enrichment_source) : null,
    }));
    out.push({ key: "tags", label: "Tags", value: (company.tags ?? []).join(", ") });
    for (const [k, v] of Object.entries(company.enrichment_data ?? {})) {
      if (v == null || typeof v === "object" || String(v).length > 300) continue;
      out.push({ key: `enr:${k}`, label: human(k) ?? k, value: String(v), readOnly: true, source: human(company.enrichment_source) ?? "Enrichment" });
    }
    return out;
  }, [company]);

  if (!company) {
    return (
      <aside className={cn("flex shrink-0 flex-col items-center justify-center border-l bg-background text-sm text-muted-foreground", variant === "panel" ? "w-[480px]" : "flex-1")}>
        {q.isError || (q.isSuccess && !q.data) ? "This company could not be loaded." : <Loader2 className="h-5 w-5 animate-spin" />}
      </aside>
    );
  }

  const domain = company.domain ?? (company.website_url ? cleanDomain(company.website_url) : "");
  const place = [company.city, company.country].filter(Boolean).join(", ");
  const facts = [company.industry, company.employee_count ? `${company.employee_count.toLocaleString()} employees` : null, place ? `${flagOf(company.country) ? `${flagOf(company.country)} ` : ""}${place}` : null].filter(Boolean);

  return (
    <aside className={cn("flex min-h-0 shrink-0 flex-col bg-background", variant === "panel" ? "w-[480px] border-l" : "w-full")} aria-label={`${company.name} record`}>
      {variant === "panel" && (
        <div className="flex h-11 shrink-0 items-center justify-end gap-1 border-b px-2">
          <Button asChild variant="ghost" size="sm" className="h-8 text-muted-foreground"><Link to={`/audiences/c/${company.id}`}><Maximize2 className="h-3.5 w-3.5" /> Open full page</Link></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="Close record"><X className="h-4 w-4" /></Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("space-y-3 px-5 pb-3 pt-5", variant === "page" && "mx-auto max-w-3xl")}>
          <div className="flex items-start gap-3.5">
            <CompanyLogo domain={domain} name={company.name} size={56} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold leading-tight">{company.name}</h1>
              {facts.length > 0 && <p className="mt-0.5 text-sm capitalize text-muted-foreground">{facts.join(" · ")}</p>}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {domain && <a href={`https://${domain}`} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 hover:underline"><Globe className="h-3 w-3" />{domain}</a>}
                {company.linkedin_url && <a href={company.linkedin_url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 hover:underline"><Linkedin className="h-3 w-3" />LinkedIn</a>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full border px-2 py-0.5 capitalize">Stage: {company.account_stage}</span>
            {company.last_signal_at && <span className="rounded-full border px-2 py-0.5">Last signal {ago(company.last_signal_at)}</span>}
            {(company.tags ?? []).slice(0, 4).map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5">{t}</span>)}
          </div>
        </div>

        <div className={cn("sticky top-0 z-10 flex gap-5 border-b bg-background px-5 text-sm", variant === "page" && "justify-center")}>
          {([["overview", "Overview"], ["fields", `Fields ${fieldCount(fields)}`]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={cn("-mb-px border-b-2 py-2", tab === k ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</button>
          ))}
        </div>

        <div className={cn("space-y-5 px-5 py-4", variant === "page" && "mx-auto max-w-3xl")}>
          {tab === "fields" ? <RecordFields fields={fields} onSave={save} saving={update.isPending} /> : (
            <>
              {company.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{company.description}</p>}
              <section className="space-y-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">People{people.data?.length ? ` (${people.data.length})` : ""}</h3>
                {people.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : people.data?.length ? (
                  <ul className="divide-y rounded-lg border">
                    {people.data.map((p) => {
                      const n = p.display_name || [p.first_name, p.last_name].filter(Boolean).join(" ") || p.primary_email || "Unnamed";
                      return (
                        <li key={p.id}>
                          <Link to={`/audiences/p/${p.id}`} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50">
                            <PersonAvatar name={n} size={24} />
                            <span className="min-w-0 flex-1 truncate"><span className="font-medium">{n}</span>{p.job_title && <span className="text-muted-foreground"> · {p.job_title}</span>}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{ago(p.last_activity_at)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">Nobody from this company in your audience yet.</p>}
              </section>
              <LinkedDealsCard company={{ id: company.id, name: company.name, domain: company.domain }} />
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
