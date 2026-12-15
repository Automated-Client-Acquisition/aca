/**
 * What each data provider says is left on the org's own key, read live from the provider.
 *
 * Every call here is free on the provider's side:
 *   QuickEnrich  no balance endpoint; the contact finder is free and reports meta.remaining_credits
 *   GetLeads     GET /api/v1/usage/fair-use ("fair-use limits and credit balance"; fields undocumented)
 *   BlitzAPI     GET /v2/account/key-info → records_remaining (number | "unlimited"), next_reset_at
 *   Prospeo      GET /account-information → response.remaining_credits, next_quota_renewal_date
 *   MoltSets     POST /tools/get_account → token_balance (-1 = unlimited), fair_use windows
 *   Hunter       GET /v2/account → data.requests.credits|searches.remaining, data.reset_date
 *   Apollo       nothing an API key can read
 */
import type { EnrichmentProvider as DataProviderId } from '../enrichment/index.ts';

export interface ProviderBalance {
  provider: DataProviderId;
  /** false when the provider has no way to read a balance (Apollo). */
  supported: boolean;
  remaining: number | null;
  unlimited: boolean;
  /** What the number counts, in the provider's own word. */
  unit: 'credits' | 'records' | 'tokens' | 'lookups';
  /** Set when remaining counts a rolling window rather than a balance, e.g. '5h'. */
  period?: string | null;
  used?: number | null;
  limit?: number | null;
  resets_at?: string | null;
  /** A second meter that can block before the balance does (MoltSets' rolling fair-use window). */
  window?: { label: string; remaining: number | null; limit: number | null; resets_at: string | null } | null;
  plan?: string | null;
  error?: string;
}

const TIMEOUT_MS = 12_000;
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

async function getJson(url: string, init: RequestInit): Promise<any> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Error('The saved key was rejected');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  try { return JSON.parse(text); } catch { throw new Error('Unreadable response'); }
}

async function quickenrich(key: string): Promise<Partial<ProviderBalance>> {
  // A one-row contact-finder search: free (credits_used 0), and its meta carries the balance.
  const j = await getJson('https://app.quickenrich.io/api/employees/contact-finder', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: { include: ['CEO'], exclude: [] }, per_page: 1, page: 1 }),
  });
  if (num(j?.meta?.credits_used)) console.warn('QuickEnrich charged for a balance read', j.meta.credits_used);
  return { unit: 'credits', remaining: num(j?.meta?.remaining_credits) };
}

/** GetLeads documents the endpoint but not its fields, so read the likely spellings. */
async function getleads(key: string): Promise<Partial<ProviderBalance>> {
  const j = await getJson('https://app.getleads.io/api/v1/usage/fair-use', {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
  });
  const d = j?.data ?? j;
  const credits = d?.credits ?? d?.credit_balance ?? {};
  const remaining = num(d?.credits_remaining) ?? num(d?.creditsRemaining) ?? num(d?.remaining_credits)
    ?? num(credits?.remaining) ?? num(credits?.balance) ?? num(d?.balance) ?? num(d?.remaining);
  const unlimited = d?.unlimited === true || d?.is_unlimited === true || d?.plan?.unlimited === true;
  if (remaining == null && !unlimited) console.warn('GetLeads fair-use shape', JSON.stringify(j).slice(0, 500));
  return {
    unit: 'credits', remaining, unlimited,
    used: num(d?.credits_used) ?? num(credits?.used),
    limit: num(d?.credits_limit) ?? num(d?.credits_total) ?? num(credits?.limit) ?? num(credits?.total),
    resets_at: d?.resets_at ?? d?.reset_at ?? d?.period_end ?? null,
    plan: typeof d?.plan === 'string' ? d.plan : d?.plan?.name ?? null,
  };
}

async function blitzapi(key: string): Promise<Partial<ProviderBalance>> {
  const j = await getJson('https://api.blitz-api.ai/v2/account/key-info', { headers: { 'x-api-key': key, Accept: 'application/json' } });
  const unlimited = j?.records_remaining === 'unlimited';
  return {
    unit: 'records', unlimited,
    remaining: unlimited ? null : num(j?.records_remaining) ?? num(j?.fair_usage?.records_remaining),
    used: num(j?.fair_usage?.records_used),
    resets_at: j?.next_reset_at ?? j?.fair_usage?.next_reset_at ?? null,
    plan: Array.isArray(j?.active_plans) ? j.active_plans.map((p: any) => p?.name).filter(Boolean).join(', ') || null : null,
  };
}

async function prospeo(key: string): Promise<Partial<ProviderBalance>> {
  const j = await getJson('https://api.prospeo.io/account-information', { headers: { 'X-KEY': key, 'Content-Type': 'application/json' } });
  if (j?.error === true) throw new Error(String(j?.message ?? 'Prospeo returned an error'));
  const r = j?.response ?? {};
  return {
    unit: 'credits', remaining: num(r.remaining_credits), used: num(r.used_credits),
    resets_at: r.next_quota_renewal_date ?? null, plan: r.current_plan ?? null,
  };
}

async function moltsets(key: string): Promise<Partial<ProviderBalance>> {
  const j = await getJson('https://api.moltsets.com/api/v1/tools/get_account', {
    method: 'POST',
    // MoltSets refuses requests without a User-Agent.
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'User-Agent': 'ACA/1.0' },
    body: '{}',
  });
  const r = j?.results ?? j;
  const balance = num(r?.token_balance);
  const unlimited = r?.unlimited === true || (balance != null && balance < 0);
  // Rolling 5-hour enrichment window: counted in records on some plans, in requests on others.
  const enrich = r?.fair_use?.enrich;
  const w = enrich?.records?.['5h'] ?? enrich?.requests?.['5h'];
  const window = w ? { label: '5-hour enrichment window', remaining: num(w.remaining), limit: num(w.limit), resets_at: w.resets_at ?? null } : null;
  const plan = typeof r?.plan === 'string' ? r.plan : null;
  // Subscription plans carry no tokens (balance 0); the window is what they spend, so show it.
  if (window && !unlimited && (balance ?? 0) <= 0) {
    return { unit: 'lookups', period: '5h', remaining: window.remaining, limit: window.limit, resets_at: window.resets_at, plan };
  }
  return { unit: 'tokens', unlimited, remaining: unlimited ? null : balance, plan, window };
}

async function hunter(key: string): Promise<Partial<ProviderBalance>> {
  const j = await getJson(`https://api.hunter.io/v2/account?api_key=${encodeURIComponent(key)}`, { headers: { Accept: 'application/json' } });
  const req = j?.data?.requests ?? {};
  // Single-pool teams get requests.credits; older plans count searches (what email finding spends).
  const meter = req.credits ?? req.searches ?? {};
  const limit = num(meter.available);
  const used = num(meter.used);
  return {
    unit: 'credits',
    remaining: num(meter.remaining) ?? (limit != null && used != null ? Math.max(0, limit - used) : null),
    used, limit, resets_at: j?.data?.reset_date ?? null, plan: j?.data?.plan_name ?? null,
  };
}

const READERS: Partial<Record<DataProviderId, (key: string) => Promise<Partial<ProviderBalance>>>> = {
  quickenrich, getleads, blitzapi, prospeo, moltsets, hunter,
};

/** One provider's balance. Never throws: a failed read comes back with error set. */
export async function providerBalance(provider: DataProviderId, apiKey: string): Promise<ProviderBalance> {
  const base: ProviderBalance = { provider, supported: !!READERS[provider], remaining: null, unlimited: false, unit: 'credits' };
  const read = READERS[provider];
  if (!read) return base;
  try {
    return { ...base, ...(await read(apiKey)) };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === 'TimeoutError' ? 'Timed out' : e.message) : String(e);
    return { ...base, error: msg };
  }
}
