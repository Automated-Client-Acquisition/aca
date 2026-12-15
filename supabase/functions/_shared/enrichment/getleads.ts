/**
 * GetLeads (https://www.getleads.io, docs https://www.getleads.io/docs) enrichment adapter.
 *
 * Auth: `Authorization: Bearer glb_live_…`. 1 credit per matched record; a no-match costs 0.
 * Rate limit 100 requests/min per account (429 with Retry-After). Unlimited plans have daily
 * and monthly fair-use caps instead of credits (402 when reached).
 *
 * Person enrichment, 3 ways (each takes `items`, up to 100 per request):
 *   /api/v1/enrich/from-linkedin  { linkedin_url }
 *   /api/v1/enrich/from-person    { first_name, last_name, company_name | email_domain }
 *   /api/v1/enrich/from-email     { email }
 * A match carries the stored work_email with email_status VALID | CATCH_ALL | UNKNOWN; only VALID
 * is verified. A matched profile can have no email.
 */
import type {
  EnrichedCompany, EnrichedData, EnrichmentAdapter, EnrichmentInput, EnrichmentResult, EnrichmentType,
} from './index.ts';

export const GETLEADS_BASE = 'https://app.getleads.io';

export class GetleadsHttpError extends Error {
  constructor(readonly status: number, readonly retryAfter: number | null, detail: string) {
    super(`GetLeads HTTP ${status}: ${detail}`);
  }
}

export async function getleadsRequest(apiKey: string, method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, timeoutMs = 30_000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GETLEADS_BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* gateway page */ }
    if (!res.ok) {
      const ra = Number(res.headers.get('retry-after'));
      throw new GetleadsHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : null, String(data?.message ?? data?.error ?? text).slice(0, 300));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

const personalLinkedin = (url?: string) => (url && /linkedin\.com\/in\//i.test(url) ? url.trim() : undefined);
const first = (v: unknown): string | undefined => {
  if (Array.isArray(v)) return v.map((x) => String(x ?? '').trim()).find(Boolean);
  const s = typeof v === 'string' ? v.split(',')[0].trim() : '';
  return s || undefined;
};

/** Read one matched GetLeads contact into ACA's enrichment shape. */
export function getleadsContactToEnriched(c: Record<string, any>): EnrichedData {
  const data: EnrichedData = {};
  const status = String(c.email_status ?? '').toUpperCase();
  const workEmail = first(c.work_email);
  if (workEmail) {
    data.email = workEmail;
    data.emailType = 'business';
    data.emailVerified = status === 'VALID';
    data.emailConfidence = status === 'VALID' ? 90 : status === 'CATCH_ALL' ? 50 : 30;
    data.emailLastValidatedAt = c.email_verified_at ?? null;
  }
  const personal = Array.isArray(c.personal_emails) ? c.personal_emails : first(c.personal_emails) ? [first(c.personal_emails)] : [];
  if (personal.length) data.alternateEmails = personal.filter(Boolean);
  const mobile = first(c.mobile_phone), direct = first(c.direct_dial ?? c.direct_phone);
  if (mobile) { data.phone = mobile; data.phoneType = 'mobile'; }
  else if (direct) { data.phone = direct; data.phoneType = 'direct'; }
  data.title = c.current_title ?? c.job_title ?? undefined;
  data.seniority = c.current_seniority ?? undefined;
  data.department = c.current_function ?? undefined;
  data.city = c.contact_city ?? undefined;
  data.state = c.contact_state ?? undefined;
  data.country = c.contact_country ?? undefined;
  const li = c.linkedin_url ?? c.linkedinUrl ?? c.profileUrl;
  if (li) data.socialProfiles = [{ platform: 'linkedin', url: li }];
  const companyName = c.current_company_name ?? c.co_name ?? c.company_name;
  if (companyName) {
    const company: EnrichedCompany = {
      name: companyName,
      domain: c.org_domain ?? c.company_domain ?? undefined,
      industry: c.current_company_industry ?? undefined,
      size: c.employee_count_range ?? undefined,
      revenue: c.org_revenue_range ?? undefined,
      linkedinUrl: c.current_company_linkedin_url ?? c.company_linkedin_url ?? undefined,
      website: c.current_company_website ?? c.co_website ?? undefined,
      technologies: Array.isArray(c.company_technologies) ? c.company_technologies : undefined,
    };
    data.company = company;
  }
  return data;
}

export class GetleadsAdapter implements EnrichmentAdapter {
  readonly provider = 'getleads' as const;
  readonly supportedTypes: EnrichmentType[] = ['email', 'phone', 'company', 'full'];
  readonly creditsPerEnrichment = 1;

  canHandle(input: EnrichmentInput, types: EnrichmentType[]): boolean {
    if (!types.some((t) => this.supportedTypes.includes(t))) return false;
    if (personalLinkedin(input.linkedinUrl) || input.email) return true;
    const hasName = !!(input.lastName || (input.fullName && input.fullName.trim().includes(' ')));
    return hasName && !!(input.companyDomain || input.companyName);
  }

  async enrich(apiKey: string, input: EnrichmentInput, types: EnrichmentType[]): Promise<EnrichmentResult> {
    try {
      const linkedin = personalLinkedin(input.linkedinUrl);
      let path: string, item: Record<string, string>;
      if (linkedin) {
        path = '/api/v1/enrich/from-linkedin'; item = { linkedin_url: linkedin };
      } else if (input.email && !types.includes('email')) {
        // Reverse lookup only when we're not trying to find the email itself.
        path = '/api/v1/enrich/from-email'; item = { email: input.email };
      } else {
        const parts = (input.fullName ?? '').trim().split(/\s+/);
        const firstName = input.firstName || parts[0] || '';
        const lastName = input.lastName || parts.slice(1).join(' ');
        if (!firstName || !lastName || !(input.companyDomain || input.companyName)) {
          if (input.email) { path = '/api/v1/enrich/from-email'; item = { email: input.email }; }
          else return this.miss('Needs a LinkedIn URL, an email, or a name and a company');
        } else {
          path = '/api/v1/enrich/from-person';
          item = { first_name: firstName, last_name: lastName, ...(input.companyDomain ? { email_domain: input.companyDomain } : { company_name: input.companyName! }) };
        }
      }
      const body = await getleadsRequest(apiKey, 'POST', path, { items: [item], ...(path.endsWith('from-linkedin') ? { limit_per_item: 1 } : {}) });
      const result = Array.isArray(body?.results) ? body.results[0] : null;
      const contact = result?.success ? (Array.isArray(result.data) ? result.data[0] : result.data) : null;
      if (!contact) return this.miss('GetLeads has no match for this person');
      const data = getleadsContactToEnriched({ ...contact, linkedinUrl: contact.linkedin_url ?? result.linkedinUrl ?? result.profileUrl });
      data.rawResponse = contact as unknown as Record<string, unknown>;
      const wanted = (types.includes('email') && data.email) || (types.includes('phone') && data.phone)
        || ((types.includes('full') || types.includes('company')) && (data.title || data.company));
      // A matched profile is billed even when it lacks the field asked for.
      if (!wanted) return { ...this.miss(types.includes('phone') ? 'Matched, but no phone on file' : 'Matched, but no work email on file'), creditsUsed: 1, data };
      return { success: true, provider: this.provider, creditsUsed: 1, data, metadata: { email_status: contact.email_status ?? null } };
    } catch (error) {
      return this.fail(error);
    }
  }

  async validateApiKey(apiKey: string): Promise<boolean> {
    try { await getleadsRequest(apiKey, 'GET', '/api/v1/usage/fair-use'); return true; } catch { return false; }
  }

  private miss(message: string): EnrichmentResult {
    return { success: false, provider: this.provider, creditsUsed: 0, data: {}, error: { code: 'NOT_FOUND', message, retryable: false } };
  }

  private fail(error: unknown): EnrichmentResult {
    if (error instanceof GetleadsHttpError) {
      const code = error.status === 429 ? 'RATE_LIMITED'
        : error.status === 402 ? 'QUOTA_EXCEEDED'
        : error.status === 401 || error.status === 403 ? 'AUTHENTICATION_FAILED'
        : error.status === 400 ? 'INVALID_INPUT'
        : 'PROVIDER_ERROR';
      return {
        success: false, provider: this.provider, creditsUsed: 0, data: {},
        error: { code, message: error.message, retryable: code === 'RATE_LIMITED' || error.status >= 500, details: { retryAfter: error.retryAfter } },
      };
    }
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      success: false, provider: this.provider, creditsUsed: 0, data: {},
      error: { code: 'NETWORK_ERROR', message: aborted ? 'GetLeads timed out' : String((error as Error)?.message ?? error), retryable: true },
    };
  }
}
