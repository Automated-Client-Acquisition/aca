/**
 * Credits left on each data provider key the org has connected, read live from the providers.
 *
 * POST { organization_id } → { success: true, balances: ProviderBalance[] }
 * Every provider call is free (see _shared/data-providers/credits.ts). Keys stay server-side.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { DATA_PROVIDER_IDS } from '../_shared/data-providers/registry.ts';
import type { EnrichmentProvider as DataProviderId } from '../_shared/enrichment/index.ts';
import { providerBalance } from '../_shared/data-providers/credits.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const body = await req.json().catch(() => ({}));
    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);

    const { data: keys, error } = await supabase.from('api_keys').select('provider, key_encrypted')
      .eq('organization_id', organizationId).eq('is_valid', true).in('provider', DATA_PROVIDER_IDS);
    if (error) throw error;

    const balances = await Promise.all((keys ?? []).map(async (k: { provider: DataProviderId; key_encrypted: string }) => {
      try {
        const key = await decryptApiKey(k.key_encrypted, Deno.env.get('ENCRYPTION_KEY')!);
        return await providerBalance(k.provider, key);
      } catch {
        return { provider: k.provider, supported: true, remaining: null, unlimited: false, unit: 'credits', error: 'Could not read the saved key' };
      }
    }));
    return json({ success: true, checked_at: new Date().toISOString(), balances });
  } catch (e) {
    const status = (e as { status?: number })?.status;
    if (status === 401 || status === 403) return json({ success: false, error: 'Not allowed' }, status);
    console.error('data-provider-credits', e);
    return json({ success: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
