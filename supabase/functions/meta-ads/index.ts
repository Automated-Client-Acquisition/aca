/**
 * meta-ads: the two Meta Ads entry points that aren't a user calling /v1/creative.
 *
 *   GET  ?code&state            Facebook's OAuth redirect (the org's own Meta app);
 *                               redirects the browser back to the Strategy page.
 *   POST { action: "sync_all" } the 6-hourly cron (service role only).
 *
 * Connecting, choosing ad accounts, "sync now" and the ads list live in
 * api-creative (/v1/creative/ad-connection, ad-accounts, ads, ads-sync).
 * Logic: _shared/meta-ads.ts. Deployed with verify_jwt = false.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { finishOAuth, syncAll } from '../_shared/meta-ads.ts';

const supabase = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    if (!url.searchParams.has('state') && !url.searchParams.has('code')) return json({ ok: true, service: 'meta-ads' });
    const to = await finishOAuth(supabase(), {
      code: url.searchParams.get('code'),
      state: url.searchParams.get('state'),
      error: url.searchParams.get('error'),
      error_description: url.searchParams.get('error_description'),
    });
    return new Response(null, { status: 302, headers: { Location: to } });
  }

  if (req.method === 'POST') {
    if (!isServiceRoleRequest(req)) return json({ error: 'Unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    if (body?.action !== 'sync_all') return json({ error: 'Unknown action' }, 400);
    const result = await syncAll(supabase());
    console.log('[meta-ads] sync_all', JSON.stringify({ orgs: result.orgs, errors: result.results.filter((r: any) => r.error).length }));
    return json(result);
  }

  return json({ error: 'Method not allowed' }, 405);
});
