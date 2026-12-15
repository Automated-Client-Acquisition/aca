/**
 * AI signal agents: tables an AI agent fills on a schedule (see _shared/signal-agent.ts).
 *
 * User actions (JWT or aca_ token, org-checked):
 *   POST { action: 'run_now', organization_id, list_id }   start a run now
 * Worker (service-role key only; the table-signal-agent-tick cron, every 10 minutes):
 *   POST { action: 'tick' }
 *     - starts every table whose next_run_at has passed (not paused, not archived)
 *     - runs through OpenRouter any find_rows task nobody picked up in FALLBACK_AFTER_MS,
 *       when the org has a key, so scheduled runs don't wait for a laptop to come online
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { API_MODEL, FALLBACK_AFTER_MS, finishRun, hasOpenRouter, loadList, runViaApi, startRun } from '../_shared/signal-agent.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-aca-runner',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// deno-lint-ignore no-explicit-any
async function tick(supabase: any) {
  const now = new Date().toISOString();
  const { data: due } = await supabase.from('lead_lists').select('id, organization_id, name, source_config, status')
    .eq('source_type', 'table').eq('source_config->>kind', 'signal_agent')
    .lte('source_config->>next_run_at', now).limit(20);
  let started = 0;
  for (const l of due ?? []) {
    const cfg = l.source_config ?? {};
    // A run that is still going (or stuck less than 6 hours) is left alone.
    const runningSince = cfg.running === true ? Date.parse(String(cfg.started_at ?? '')) : NaN;
    if (l.status === 'archived' || cfg.paused === true || (runningSince && Date.now() - runningSince < 6 * 3600_000)) continue;
    try { await startRun(supabase, l); started++; } catch (e) { console.error('signal agent run failed', l.id, e); }
  }

  // Tasks nobody claimed in time: run them on the org's OpenRouter key instead.
  const stale = new Date(Date.now() - FALLBACK_AFTER_MS).toISOString();
  const { data: waiting } = await supabase.from('agent_tasks').select('id, organization_id, payload')
    .eq('kind', 'find_rows').eq('status', 'open').lt('created_at', stale).limit(10);
  let fellBack = 0;
  for (const t of waiting ?? []) {
    const list = await loadList(supabase, String(t.payload?.list_id ?? ''), t.organization_id);
    if (!list || !(await hasOpenRouter(supabase, t.organization_id))) continue;
    const { data: taken } = await supabase.from('agent_tasks')
      .update({ status: 'cancelled', result: { reason: 'No agent picked it up; ran on the OpenRouter key instead' }, completed_at: new Date().toISOString() })
      .eq('id', t.id).eq('status', 'open').select('id');
    if (!taken?.length) continue;
    try {
      const added = await runViaApi(supabase, list);
      await finishRun(supabase, list, { added, engine: API_MODEL });
      fellBack++;
    } catch (e) {
      await finishRun(supabase, list, { added: 0, error: (e as Error).message.slice(0, 300), engine: API_MODEL });
    }
  }
  return { started, fell_back: fellBack };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    if (action === 'tick') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const job = tick(supabase);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(job); return json({ accepted: true }); }
      return json(await job);
    }

    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);

    if (action === 'run_now') {
      const list = await loadList(supabase, String(body.list_id ?? ''), organizationId);
      if (!list) return json({ success: false, error: 'Not an AI signal table' }, 404);
      if (list.source_config?.running === true) return json({ success: true, started: false, already_running: true });
      const job = startRun(supabase, list);
      // A web-search run can take a couple of minutes: answer now, finish in the background.
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') {
        // @ts-ignore EdgeRuntime exists in Supabase edge functions
        EdgeRuntime.waitUntil(job.catch((e) => console.error('run_now failed', list.id, e)));
        return json({ success: true, started: true });
      }
      return json({ success: true, ...(await job) });
    }

    return json({ success: false, error: `Unknown action ${action}` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    console.error('table-signal-agent', err);
    return json({ success: false, error: (err as Error).message }, 500);
  }
});
