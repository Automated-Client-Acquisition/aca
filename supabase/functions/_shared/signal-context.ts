/**
 * Buying-signal context for workflows and table signal columns.
 *
 * - signalForMember(): the signal behind a signal lead (a lead_list_members row whose
 *   source_data.source contains "signal"). Same field names and precedence as the
 *   signal_lead_added webhook (trigger_signal_lead_webhook): the live public_signals
 *   row wins, then the contact's discovery_metadata stamp, then source_data.
 * - signalsForCompany(): recent public signals for a company, matched on normalized
 *   domain or exact lower(company_name) (never a prefix match; see the Sugarfina incident).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (v: unknown) => (v == null ? '' : String(v).trim());
const first = (...vals: unknown[]) => { for (const v of vals) { const t = s(v); if (t) return t; } return null; };

export const SIGNAL_TYPES = ['funding', 'hiring', 'acquisition', 'growth', 'hiring_demand', 'job_change', 'executive_hire'];

export function normalizeDomain(v: unknown): string {
  return s(v).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
}

export async function signalForMember(supabase: any, sourceData: Record<string, any>, contact: Record<string, any> | null) {
  const dm: Record<string, any> = contact?.discovery_metadata ?? {};
  const idText = first(sourceData?.public_signal_id, dm.public_signal_id);
  let sig: any = null, company: any = null;
  if (idText && UUID_RE.test(idText)) {
    const { data } = await supabase.from('public_signals')
      .select('id, company_name, signal_type, signal_date, title, summary, why_it_matters, source_url, amount_label, company_linkedin_url, domain, metadata')
      .eq('id', idText).maybeSingle();
    sig = data;
    if (sig?.company_name) {
      const { data: c } = await supabase.from('public_signal_companies')
        .select('industry, employee_range, employee_count, revenue_range').eq('company_key', String(sig.company_name).toLowerCase()).maybeSingle();
      company = c;
    }
  }
  const investors = Array.isArray(sig?.metadata?.investors) ? sig.metadata.investors.map(s).filter(Boolean).join(', ') : null;
  return {
    source: s(sourceData?.source) || null,
    id: sig?.id ?? null,
    type: first(sig?.signal_type, dm.signal_type, sourceData?.signal_type),
    date: first(sig?.signal_date, dm.signal_date),
    title: first(sig?.title),
    detail: first(sig?.summary, sig?.title, dm.signal_detail),
    why_it_matters: first(sig?.why_it_matters, dm.signal_outreach_context, sourceData?.why),
    source_url: first(sig?.source_url, dm.signal_source_url, sourceData?.source_url),
    amount: first(sig?.amount_label, dm.ai_signal_amount),
    investors: first(investors, dm.ai_signal_investors),
    company: first(sig?.company_name, contact?.company),
    company_domain: first(sig?.domain),
    company_website: first(sig?.domain ? `https://${sig.domain}` : null, dm.ai_signal_company_website),
    company_linkedin: first(sig?.company_linkedin_url, dm.ai_signal_company_linkedin),
    company_industry: first(company?.industry, dm.ai_signal_company_industry),
    company_employee_range: first(company?.employee_range, dm.company_employee_range),
    company_revenue_range: first(company?.revenue_range, dm.company_revenue_range),
    auto_enroll_rule_id: first(sourceData?.auto_enroll_rule_id),
    signal_subscription_id: first(sourceData?.signal_subscription_id),
  };
}

export type CompanySignal = { id: string; type: string; date: string | null; title: string | null; amount: string | null; source_url: string | null; why_it_matters: string | null };

export async function signalsForCompany(
  supabase: any, opts: { domain?: unknown; company?: unknown; types?: string[]; sinceDays?: number; limit?: number },
): Promise<CompanySignal[]> {
  const domain = normalizeDomain(opts.domain);
  const name = s(opts.company).toLowerCase();
  if (!domain && !name) return [];
  const since = new Date(Date.now() - (opts.sinceDays ?? 180) * 86400_000).toISOString().slice(0, 10);
  const sel = 'id, signal_type, signal_date, title, amount_label, source_url, why_it_matters, domain, company_name';
  const run = async (col: 'domain' | 'company_name', val: string) => {
    let q = supabase.from('public_signals').select(sel).eq('published', true).gte('signal_date', since).order('signal_date', { ascending: false }).limit(opts.limit ?? 5);
    q = col === 'domain' ? q.eq('domain', val) : q.ilike('company_name', val.replace(/[%_]/g, (m) => `\\${m}`));
    if (opts.types?.length) q = q.in('signal_type', opts.types);
    const { data } = await q;
    return data ?? [];
  };
  let rows = domain ? await run('domain', domain) : [];
  if (!rows.length && name) rows = (await run('company_name', name)).filter((r: any) => s(r.company_name).toLowerCase() === name);
  return rows.map((r: any) => ({
    id: r.id, type: r.signal_type, date: r.signal_date, title: r.title, amount: r.amount_label, source_url: r.source_url, why_it_matters: r.why_it_matters,
  }));
}
