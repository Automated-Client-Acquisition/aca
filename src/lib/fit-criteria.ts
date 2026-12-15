import type { ICP } from "@/hooks/useICPs";
import type { Product } from "@/hooks/useProducts";

// Keep icpToCriteriaText/productToCriteriaText in sync with
// supabase/functions/_shared/fit-criteria.ts (MCP builds the same text).

/** Saved "who should this reach" criteria, checked by AI (lead-fit-check). */
export type AiFitValue =
  | { text: string; icp_id?: string | null; product_id?: string | null }
  | undefined;

const join = (xs?: string[] | null) => (xs ?? []).filter(Boolean).join(", ");

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t;
};

/** ["1", "2-10", "11-50", "51-200"] -> "1-200"; falls back to a list when bands leave gaps. */
function bandsToRange(bands: string[]): string {
  const parsed = bands.map((b) => {
    const r = b.match(/(\d+)\s*-\s*(\d+)/);
    if (r) return { min: +r[1], max: +r[2] };
    const p = b.match(/(\d+)\s*\+/);
    if (p) return { min: +p[1], max: Infinity };
    const one = b.match(/^\s*(\d+)\s*$/);
    return one ? { min: +one[1], max: +one[1] } : null;
  });
  if (parsed.some((x) => !x)) return join(bands);
  const sorted = (parsed as { min: number; max: number }[]).sort((a, b) => a.min - b.min);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].min > sorted[i - 1].max + 1) return join(bands);
  const lo = sorted[0].min;
  const hi = sorted[sorted.length - 1].max;
  return hi === Infinity ? `${lo}+` : `${lo}-${hi}`;
}

/** Turns a library ICP into editable plain-language criteria. */
export function icpToCriteriaText(icp: ICP): string {
  const lines: string[] = [];
  const who = join(icp.target_title_keywords);
  const seniority = join(icp.target_seniorities);
  const departments = join(icp.target_departments);
  const people = [seniority, departments, who].filter(Boolean);
  lines.push(
    people.length
      ? `People: ${people.join(" · ")}`
      : `People: decision makers who match "${icp.name}"`,
  );
  if (icp.target_employee_bands?.length)
    lines.push(`Company size: ${bandsToRange(icp.target_employee_bands)} employees`);
  if (icp.target_revenue_bands?.length)
    lines.push(`Revenue: ${join(icp.target_revenue_bands)}`);
  // Not icp.tags: those are labels ("cold-email", "pay-per-meeting"), and the
  // AI would read them as criteria.
  if (icp.target_industries?.length)
    lines.push(`Industries: ${join(icp.target_industries)}`);
  if (icp.target_locations?.length)
    lines.push(`Locations: ${join(icp.target_locations)}`);
  const about = icp.summary || icp.description;
  if (about) lines.push(`About them: ${about.trim()}`);
  if (icp.decision_maker_notes)
    lines.push(`Notes: ${icp.decision_maker_notes.trim()}`);
  return lines.join("\n");
}

/**
 * Turns a library product or service into editable criteria: the ICPs linked
 * to it (if any), plus what it is, so AI judges "would this person buy it".
 */
export function productToCriteriaText(product: Product, linkedIcps: ICP[] = []): string {
  const name = product.name.trim();
  const about = product.description ? clip(product.description, 400) : "";
  const benefits = (product.key_benefits ?? []).filter(Boolean).slice(0, 4);
  if (linkedIcps.length) {
    return [
      ...linkedIcps.slice(0, 2).map(icpToCriteriaText),
      `Likely buyers of ${name}${about ? `: ${about}` : ""}`,
    ].join("\n\n");
  }
  const lines = [`People likely to buy ${name}${about ? `: ${about}` : ""}`];
  if (benefits.length) lines.push(`It helps them: ${benefits.join("; ")}`);
  return lines.join("\n");
}
