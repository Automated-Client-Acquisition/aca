/**
 * creative-scrapes: the 3-minute cron that finishes running competitor-ad and review
 * scrapes (ingests the Apify dataset when the run is done). Service role only.
 * Quoting and confirming happen in api-creative (/v1/creative/scrapes).
 * Logic: _shared/creative-research.ts. Deployed with verify_jwt = false.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { tickScrapes } from '../_shared/creative-research.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true, service: 'creative-scrapes' });
  if (!isServiceRoleRequest(req)) return json({ error: 'Unauthorized' }, 401);
  const result = await tickScrapes(createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!));
  if (result.checked) console.log('[creative-scrapes] tick', JSON.stringify(result));
  return json(result);
});
