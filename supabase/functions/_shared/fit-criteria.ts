/**
 * Plain-language "who should this reach / who should pass" criteria, checked
 * by AI in lead-fit-check. Turns a library product/service or saved ICP into
 * starting text. Keep icpToCriteriaText/productToCriteriaText in sync with
 * src/lib/fit-criteria.ts, which the campaign builder uses for the same picker.
 */
// deno-lint-ignore-file no-explicit-any

export interface FitCriteria {
  text: string;
  product_id: string | null;
  icp_id: string | null;
}

export interface FitInput {
  text?: unknown;
  product_id?: unknown;
  icp_id?: unknown;
}

const ICP_COLUMNS =
  'id, name, summary, description, decision_maker_notes, target_title_keywords, target_seniorities, ' +
  'target_departments, target_employee_bands, target_revenue_bands, target_industries, target_locations';

const join = (xs?: string[] | null) => (xs ?? []).filter(Boolean).join(', ');

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t;
};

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
  for (let i = 1; i < sorted.length; i++) if (sorted[i].min > sorted[i - 1].max + 1) return join(bands);
  const lo = sorted[0].min;
  const hi = sorted[sorted.length - 1].max;
  return hi === Infinity ? `${lo}+` : `${lo}-${hi}`;
}

export function icpToCriteriaText(icp: any): string {
  const lines: string[] = [];
  const people = [join(icp.target_seniorities), join(icp.target_departments), join(icp.target_title_keywords)].filter(Boolean);
  lines.push(people.length ? `People: ${people.join(' · ')}` : `People: decision makers who match "${icp.name}"`);
  if (icp.target_employee_bands?.length) lines.push(`Company size: ${bandsToRange(icp.target_employee_bands)} employees`);
  if (icp.target_revenue_bands?.length) lines.push(`Revenue: ${join(icp.target_revenue_bands)}`);
  if (icp.target_industries?.length) lines.push(`Industries: ${join(icp.target_industries)}`);
  if (icp.target_locations?.length) lines.push(`Locations: ${join(icp.target_locations)}`);
  const about = icp.summary || icp.description;
  if (about) lines.push(`About them: ${String(about).trim()}`);
  if (icp.decision_maker_notes) lines.push(`Notes: ${String(icp.decision_maker_notes).trim()}`);
  return lines.join('\n');
}

export function productToCriteriaText(product: any, linkedIcps: any[] = []): string {
  const name = String(product.name ?? '').trim();
  const about = product.description ? clip(product.description, 400) : '';
  const benefits = ((product.key_benefits ?? []) as string[]).filter(Boolean).slice(0, 4);
  if (linkedIcps.length) {
    return [...linkedIcps.slice(0, 2).map(icpToCriteriaText), `Likely buyers of ${name}${about ? `: ${about}` : ''}`].join('\n\n');
  }
  const lines = [`People likely to buy ${name}${about ? `: ${about}` : ''}`];
  if (benefits.length) lines.push(`It helps them: ${benefits.join('; ')}`);
  return lines.join('\n');
}

/**
 * Resolves { text?, product_id?, icp_id? } into criteria for this org. Text
 * wins; otherwise it is built from the product (with its linked ICPs) or ICP.
 * Returns null when nothing was given. Throws on ids outside the org.
 */
export async function resolveFitCriteria(supabase: any, orgId: string, input: FitInput | null | undefined, label: string): Promise<FitCriteria | null> {
  if (!input || typeof input !== 'object') return null;
  const productId = typeof input.product_id === 'string' && input.product_id ? input.product_id : null;
  const icpId = typeof input.icp_id === 'string' && input.icp_id ? input.icp_id : null;
  let text = typeof input.text === 'string' ? input.text.trim() : '';

  let product: any = null;
  if (productId) {
    const { data, error } = await supabase.from('library_products').select('id, name, description, key_benefits').eq('id', productId).eq('organization_id', orgId).maybeSingle();
    if (error) throw new Error(`${label}: ${error.message}`);
    if (!data) throw new Error(`${label}: product ${productId} not found (list_products)`);
    product = data;
  }
  let icp: any = null;
  if (icpId) {
    const { data, error } = await supabase.from('library_icps').select(ICP_COLUMNS).eq('id', icpId).eq('organization_id', orgId).maybeSingle();
    if (error) throw new Error(`${label}: ${error.message}`);
    if (!data) throw new Error(`${label}: ICP ${icpId} not found (list_icps)`);
    icp = data;
  }

  if (!text && product) {
    const { data: links } = await supabase.from('product_icp_fit').select('icp_id').eq('product_id', product.id);
    const ids = (links ?? []).map((l: { icp_id: string }) => l.icp_id);
    const { data: linked } = ids.length
      ? await supabase.from('library_icps').select(ICP_COLUMNS).in('id', ids).eq('organization_id', orgId)
      : { data: [] };
    text = productToCriteriaText(product, linked ?? []);
  } else if (!text && icp) {
    text = icpToCriteriaText(icp);
  }
  if (!text) return null;
  if (text.length > 2000) throw new Error(`${label}: keep the description under 2,000 characters`);
  return { text, product_id: productId, icp_id: icpId };
}
