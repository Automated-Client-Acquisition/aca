/**
 * BlitzAPI (https://blitz-api.ai, docs https://docs.blitz-api.ai) enrichment adapter.
 *
 * Auth: `x-api-key` header. Billing is in "records": a call that finds nothing (`found: false`,
 * or `status: not_found` on identity match) costs 0, a hit costs 1. Plans cap requests per
 * second per endpoint (Trial 5, Start 10, Scale 25); a 429 carries Retry-After: 1.
 *
 * Email and phone both need a personal LinkedIn URL. Without one, the person is first resolved
 * by name + company through /v2/identity/person-match (1 record when matched), then looked up.
 * Verified emails only: Blitz returns found:false instead of a guess.
 */
import type {
  EnrichedCompany, EnrichedData, EnrichmentAdapter, EnrichmentInput, EnrichmentResult, EnrichmentType,
} from './index.ts';

export const BLITZAPI_BASE = 'https://api.blitz-api.ai';

export class BlitzapiHttpError extends Error {
  constructor(readonly status: number, readonly retryAfter: number | null, detail: string) {
    super(`BlitzAPI HTTP ${status}: ${detail}`);
  }
}

/** POST a BlitzAPI v2 endpoint. 404 "Not Found" on an enrichment is a miss, not an error. */
export async function blitzPost(apiKey: string, path: string, body: Record<string, unknown>, timeoutMs = 20_000): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BLITZAPI_BASE}${path}`, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* gateway HTML */ }
    if (res.ok || res.status === 404) return { status: res.status, data };
    const ra = Number(res.headers.get('retry-after'));
    throw new BlitzapiHttpError(res.status, Number.isFinite(ra) && ra > 0 ? ra : null, String(data?.message ?? text).slice(0, 300));
  } finally {
    clearTimeout(timer);
  }
}

const personalLinkedin = (url?: string) => (url && /linkedin\.com\/in\//i.test(url) ? url.trim() : undefined);

export class BlitzapiAdapter implements EnrichmentAdapter {
  readonly provider = 'blitzapi' as const;
  readonly supportedTypes: EnrichmentType[] = ['email', 'phone', 'company', 'full'];
  readonly creditsPerEnrichment = 1;

  canHandle(input: EnrichmentInput, types: EnrichmentType[]): boolean {
    if (!types.some((t) => this.supportedTypes.includes(t))) return false;
    if (personalLinkedin(input.linkedinUrl)) return true;
    const last = input.lastName || input.fullName?.trim().split(/\s+/).slice(1).join(' ');
    return !!(last && (input.companyDomain || input.companyName));
  }

  async enrich(apiKey: string, input: EnrichmentInput, types: EnrichmentType[]): Promise<EnrichmentResult> {
    let credits = 0;
    try {
      let linkedin = personalLinkedin(input.linkedinUrl);
      const data: EnrichedData = {};
      if (!linkedin) {
        const parts = (input.fullName ?? '').trim().split(/\s+/);
        const last = input.lastName || parts.slice(1).join(' ');
        const first = input.firstName || parts[0];
        if (!last) return this.miss(0, 'Needs a LinkedIn URL, or a name and a company');
        const { data: m } = await blitzPost(apiKey, '/v2/identity/person-match', {
          last_name: last,
          ...(first ? { first_name: first } : {}),
          ...(input.companyDomain ? { company_domain: input.companyDomain } : {}),
          ...(input.companyName ? { company_name: input.companyName } : {}),
        });
        if (m?.status === 'matched' || m?.status === 'ambiguous') credits += 1;
        linkedin = m?.status === 'matched' ? personalLinkedin(m?.match?.linkedin_url) : undefined;
        if (!linkedin) return this.miss(credits, m?.status === 'ambiguous' ? 'Several people match this name and company' : 'No LinkedIn profile matches this name and company');
        data.socialProfiles = [{ platform: 'linkedin', url: linkedin }];
      }

      const wantEmail = types.includes('email') || types.includes('full');
      const wantPhone = types.includes('phone') || types.includes('full');
      const wantPerson = types.includes('full') || types.includes('company');

      if (wantEmail) {
        const { data: e } = await blitzPost(apiKey, '/v2/enrichment/email', { person_linkedin_url: linkedin });
        if (e?.found && e?.email) {
          credits += 1;
          data.email = e.email;
          // Blitz only returns addresses proven against the live mail server.
          data.emailVerified = true;
          data.emailConfidence = 95;
          data.emailType = 'business';
          const alts = (Array.isArray(e.all_emails) ? e.all_emails : []).map((x: any) => x?.email).filter((x: unknown) => typeof x === 'string' && x !== e.email);
          if (alts.length) data.alternateEmails = alts;
        }
      }
      if (wantPhone) {
        const { data: p } = await blitzPost(apiKey, '/v2/enrichment/phone', { person_linkedin_url: linkedin });
        if (p?.found && p?.phone) {
          credits += 1;
          data.phone = p.phone;
          data.phoneType = 'mobile';
        }
      }
      if (wantPerson) {
        const { data: r } = await blitzPost(apiKey, '/v2/enrichment/person', { person_linkedin_url: linkedin });
        if (r?.found && r?.person) {
          credits += 1;
          const person = r.person;
          const job = (Array.isArray(person.experiences) ? person.experiences : []).find((x: any) => x?.job_is_current) ?? person.experiences?.[0];
          data.title = job?.job_title ?? data.title;
          data.city = person.location?.city ?? undefined;
          data.state = person.location?.state_code ?? undefined;
          data.country = person.location?.country_code ?? undefined;
          data.socialProfiles = [{ platform: 'linkedin', url: person.linkedin_url ?? linkedin }];
          if (job?.company_name) {
            const company: EnrichedCompany = { name: job.company_name, domain: job.company_domain ?? undefined, linkedinUrl: job.company_linkedin_url ?? undefined };
            data.company = company;
          }
          data.rawResponse = { person };
        }
      }

      const found = !!(data.email || data.phone || data.title || data.company);
      if (!found) return this.miss(credits, 'BlitzAPI found nothing for this person');
      return { success: true, provider: this.provider, creditsUsed: credits, data, metadata: { linkedin_url: linkedin } };
    } catch (error) {
      return this.fail(error, credits);
    }
  }

  async validateApiKey(apiKey: string): Promise<boolean> {
    const res = await fetch(`${BLITZAPI_BASE}/v2/account/key-info`, { headers: { 'x-api-key': apiKey } });
    return res.ok;
  }

  private miss(credits: number, message: string): EnrichmentResult {
    return { success: false, provider: this.provider, creditsUsed: credits, data: {}, error: { code: 'NOT_FOUND', message, retryable: false } };
  }

  private fail(error: unknown, credits: number): EnrichmentResult {
    if (error instanceof BlitzapiHttpError) {
      const code = error.status === 429 ? 'RATE_LIMITED'
        : error.status === 402 ? 'QUOTA_EXCEEDED'
        : error.status === 401 || error.status === 403 || error.status === 423 ? 'AUTHENTICATION_FAILED'
        : error.status === 422 || error.status === 400 ? 'INVALID_INPUT'
        : 'PROVIDER_ERROR';
      return {
        success: false, provider: this.provider, creditsUsed: credits, data: {},
        error: { code, message: error.message, retryable: code === 'RATE_LIMITED' || error.status >= 500, details: { retryAfter: error.retryAfter } },
      };
    }
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      success: false, provider: this.provider, creditsUsed: credits, data: {},
      error: { code: 'NETWORK_ERROR', message: aborted ? 'BlitzAPI timed out' : String((error as Error)?.message ?? error), retryable: true },
    };
  }
}
