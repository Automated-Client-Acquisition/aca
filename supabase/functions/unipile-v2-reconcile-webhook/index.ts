import { timingSafeEqual } from 'node:crypto';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { V2_WEBHOOK_EVENTS } from '../_shared/unipile/v2-accounts.ts';
import { reconcile } from './reconcile.js';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const enc = new TextEncoder();
  const provided = enc.encode(req.headers.get('authorization') ?? '');
  const expected = enc.encode('Bearer ' + serviceKey);
  if (!serviceKey || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const payload = await req.json().catch(() => null);
  if (payload?.mode !== 'inspect' && payload?.mode !== 'apply') return json({ error: 'invalid_mode' }, 400);
  const url = Deno.env.get('SUPABASE_URL');
  const providerKey = Deno.env.get('UNIPILE_V2_API_KEY');
  if (!url || !providerKey) return json({ error: 'missing_configuration' }, 503);
  const db = createClient(url, serviceKey);
  try {
    const expectedUrl = url + '/functions/v1/unipile-v2-webhook';
    const { data: row, error } = await db.from('unipile_v2_webhook_endpoints')
      .select('id,url').is('organization_id', null).maybeSingle();
    if (error || row?.url !== expectedUrl || !/^we_[A-Za-z0-9_-]+$/.test(row.id)) {
      throw new Error('platform_endpoint_missing_or_ambiguous');
    }
    const endpoint = 'https://api.unipile.com/v2/webhooks/endpoints/' + encodeURIComponent(row.id);
    const provider = async (method: 'GET' | 'PATCH', body?: unknown) => {
      const response = await fetch(endpoint, {
        method, redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { 'X-API-KEY': providerKey, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (!response.ok) throw new Error('provider_' + method.toLowerCase() + '_' + response.status);
      if (method === 'GET') return await response.json();
      await response.body?.cancel();
    };
    const result = await reconcile({
      lookup: () => provider('GET'),
      patch: (body: unknown) => provider('PATCH', body),
      persist: async (events: string[]) => {
        const { data, error: saveError } = await db.from('unipile_v2_webhook_endpoints')
          .update({ trigger_events: events }).eq('id', row.id).eq('url', expectedUrl)
          .is('organization_id', null).select('id').maybeSingle();
        if (saveError || !data) throw new Error('subscription_cache_write_failed');
      },
      id: row.id, url: expectedUrl, required: V2_WEBHOOK_EVENTS, apply: payload.mode === 'apply',
    });
    return json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const safe = /^(provider_(get|patch)_\d{3}|provider_endpoint_mismatch|provider_verification_failed|platform_endpoint_missing_or_ambiguous|subscription_cache_write_failed)$/.test(message)
      ? message : 'reconciliation_failed';
    console.error('[Unipile v2 webhook reconcile]', safe);
    return json({ error: safe }, 502);
  }
});
