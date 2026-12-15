/**
 * How fast each provider may be called, from the org's key metadata (and MoltSets' own meter).
 * Shared by enrich-contact, table waterfalls and workflows so every surface goes through the same
 * org-wide scheduler (reserve_enrichment_provider_request) at the same rate.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import type { ProviderRateLimits } from '../enrichment/rate-limit.ts';
import { QUICKENRICH_PLAN_LIMITS, type QuickenrichPlanTier } from '../enrichment/quickenrich.ts';
import { resolveMoltsetsPacing } from '../enrichment/moltsets-budget.ts';
import type { MoltsetsPlanTier } from '../enrichment/moltsets.ts';

/** Static limits from key metadata. null = no pacing configured (provider 429s are retried). */
export function configuredProviderLimits(provider: string, metadata: Record<string, unknown> | null): ProviderRateLimits | null {
  if (provider === 'hunter') return { requestsPerMinute: 500 };
  if (provider === 'prospeo') {
    switch (metadata?.plan) {
      case 'starter': return { requestsPerMinute: 300, dailyCap: 2_000 };
      case 'growth': return { requestsPerMinute: 300, dailyCap: 5_000 };
      case 'pro': return { requestsPerMinute: 1_800, dailyCap: 500_000 };
      default: return { requestsPerMinute: 20, dailyCap: 50 };
    }
  }
  if (provider === 'quickenrich') {
    const tier = (metadata?.plan as QuickenrichPlanTier | undefined) ?? 'standard';
    const limits = QUICKENRICH_PLAN_LIMITS[tier] ?? QUICKENRICH_PLAN_LIMITS.standard;
    return { requestsPerMinute: limits.reqPerMin, dailyCap: limits.dailyCap };
  }
  if (provider === 'apollo') {
    const rpm = Number(metadata?.requests_per_minute);
    return Number.isFinite(rpm) && rpm > 0 ? { requestsPerMinute: rpm } : null;
  }
  if (provider === 'blitzapi') {
    // Limit is per second per endpoint (Trial 5, Start 10, Scale 25). One enrichment can hit two
    // endpoints (match + email), so pace at the plan rate per minute, not per endpoint.
    const rps = Number(metadata?.requests_per_second);
    return { requestsPerMinute: (Number.isFinite(rps) && rps > 0 ? rps : 5) * 60 };
  }
  if (provider === 'getleads') return { requestsPerMinute: 100 };
  return null;
}

export type Pacing = { limits: ProviderRateLimits | null; exhausted?: string };

/** Limits for one provider, asking MoltSets what it will still allow (its windows are shared). */
export async function providerPacing(
  supabase: SupabaseClient,
  organizationId: string,
  provider: string,
  apiKey: string,
  metadata: Record<string, unknown> | null,
): Promise<Pacing> {
  if (provider !== 'moltsets') return { limits: configuredProviderLimits(provider, metadata) };
  const pacing = await resolveMoltsetsPacing(supabase, organizationId, apiKey, (metadata?.plan as MoltsetsPlanTier | undefined) ?? null);
  if (!pacing) return { limits: null, exhausted: 'MoltSets plan tier is not configured' };
  if (pacing.exhausted) return { limits: null, exhausted: `MoltSets fair-use budget is spent until ${pacing.exhaustedResetAt ?? 'the next window'}` };
  return {
    limits: {
      requestsPerMinute: pacing.requestsPerMinute,
      dailyCap: pacing.dailyCap,
      recordsPerMinute: pacing.recordsPerMinute,
      maxRequestsPerMinute: pacing.maxRequestsPerMinute,
    },
  };
}
