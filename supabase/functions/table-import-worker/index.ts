/**
 * Background import for data tables: pages through every QuickEnrich match and
 * writes rows into list_rows, 100 per request, until the job's max_rows.
 *
 * Invoked with the service-role key by ai-table-search (POST { job_id }) and by
 * the per-minute cron 'table-import-worker' (resumes stalled jobs). One
 * invocation works for about 100 seconds, then releases its lease and
 * re-invokes itself, so a 1M-row import is a chain of short, resumable runs.
 * Progress (cursor, counters) is saved after every page.
 *
 * Sources are <provider>_<kind>, provider = quickenrich | getleads | blitzapi (see _shared/data-providers/search.ts):
 *   <provider>_people               people search
 *   <provider>_companies            company search
 * (Finding people at a company table's companies is the Find people enrichment column, in table-column-run.)
 * Paging is the provider's own (cursor or offset), stored in the job's cursor column.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { companyDedupeKey, ensureColumns, personDedupeKey, UserFacingError } from '../_shared/data-tables.ts';
import { parseJobSource, providerHttpError, resolveSearchProvider, sourceSearch, type SourcePage } from '../_shared/data-providers/search.ts';
import { deferTableHttpImport, updateTableHttpImport, workTableHttpImport } from '../_shared/table-http-import.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const RUN_BUDGET_MS = 100_000;
const PAGE_SIZE = 100;
const MAX_ATTEMPTS_WITHOUT_PROGRESS = 8;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runJob(supabase: any, job: any): Promise<'done' | 'paused' | 'failed' | 'cancelled'> {
  const started = Date.now();
  let apiKey: string;
  const refreshing = job.state?.source_refresh === true;
  const updateFailed = async (message: string) => {
    const update = { status: 'failed', error: message, finished_at: new Date().toISOString() };
    if (refreshing) return await updateTableHttpImport(supabase, job, update) ? 'failed' as const : 'cancelled' as const;
    await supabase.from('table_import_jobs').update({
      ...update, locked_until: null, updated_at: new Date().toISOString(),
    }).eq('id', job.id);
    return 'failed' as const;
  };
  const { provider, kind } = parseJobSource(job.source);
  try {
    apiKey = (await resolveSearchProvider(supabase, job.organization_id, provider)).apiKey;
  } catch (e) {
    return await updateFailed((e as Error).message);
  }

  let cursor: string | null = job.cursor;
  let page: number = job.page ?? 0;
  let fetched: number = job.rows_fetched ?? 0;
  let inserted: number = job.rows_inserted ?? 0;
  let skipped: number = job.rows_skipped ?? 0;
  let columnsChecked = false;
  const state: Record<string, any> = { ...(job.state ?? {}) };
  const includeWebsiteMarkdown = provider === 'quickenrich' && kind === 'companies' && state.include_website_markdown === true;
  let backoffMs = 2000;

  while (Date.now() - started < RUN_BUDGET_MS) {
    // Cancelled from the UI?
    const { data: live } = await supabase.from('table_import_jobs').select('status,locked_until').eq('id', job.id).single();
    if (live?.status === 'cancelled' || (refreshing && (live?.status !== 'running' || live.locked_until !== job.locked_until))) return 'cancelled';

    const remaining = job.max_rows - fetched;
    if (remaining <= 0) break;

    let result: SourcePage;
    // Paid sources bill every row returned, so never ask for more than the job still needs.
    const perPage = includeWebsiteMarkdown ? Math.min(10, remaining)
      : provider === 'quickenrich' ? PAGE_SIZE : Math.min(PAGE_SIZE, remaining);
    try {
      result = await sourceSearch(provider, apiKey, kind, job.filters, { perPage, cursor, includeWebsiteMarkdown });
    } catch (e) {
      const http = providerHttpError(e);
      if (http && (http.status === 429 || http.status >= 500)) {
        await sleep(http.retryAfter ? http.retryAfter * 1000 : backoffMs);
        backoffMs = Math.min(30_000, backoffMs * 2);
        continue;
      }
      const msg = http && (http.status === 401 || http.status === 403)
        ? `${http.label} rejected the API key. Check it in Settings > Integrations, then restart the import.`
        : http?.status === 402
          ? `${http.label} says your plan's credits or fair-use limit are used up. Top up, then restart the import.`
          : (e as Error).message;
      return await updateFailed(msg);
    }
    backoffMs = 2000;

    const batch = result.rows.slice(0, remaining);
    if (batch.length && !columnsChecked) {
      await ensureColumns(supabase, job.list_id, job.organization_id, batch);
      columnsChecked = true;
    }
    if (refreshing) {
      const rows = batch.flatMap((data) => {
        const key = kind === 'companies' ? companyDedupeKey(data) : personDedupeKey(data);
        return key ? [{ key, data }] : [];
      });
      const done = !result.hasMore || !result.nextCursor || result.nextCursor === cursor ||
        fetched + batch.length >= job.max_rows || batch.length === 0;
      const { data: committed, error } = await supabase.rpc('commit_finder_table_refresh_page', {
        p_job_id: job.id, p_lease: job.locked_until, p_page: page, p_rows: rows,
        p_count: batch.length, p_next_cursor: result.nextCursor, p_total: result.total ?? null, p_done: done,
      });
      if (error) throw new Error('Could not save the Finder refresh page.');
      if (!committed) return 'cancelled';
      if (done) return 'done';
      fetched += batch.length;
      page += 1;
      cursor = result.nextCursor;
      continue;
    }
    if (batch.length) {
      const payload = batch.map((data) => {
        const key = kind === 'companies' ? companyDedupeKey(data) : personDedupeKey(data);
        return { list_id: job.list_id, organization_id: job.organization_id, data, import_job_id: job.id, ...(key ? { dedupe_key: key } : {}) };
      });
      const { data: ins, error } = await supabase.from('list_rows')
        .upsert(payload, { onConflict: 'list_id,dedupe_key', ignoreDuplicates: true })
        .select('id');
      if (error) {
        // Leave the cursor where it was so the next run retries this page.
        await supabase.from('table_import_jobs').update({ error: `Saving rows failed: ${error.message}`, locked_until: null, updated_at: new Date().toISOString() }).eq('id', job.id);
        return 'paused';
      }
      const n = ins?.length ?? 0;
      inserted += n;
      skipped += batch.length - n;
    }
    fetched += batch.length;
    page += 1;
    cursor = result.nextCursor;

    const finished = !result.hasMore || !cursor || fetched >= job.max_rows || batch.length === 0;
    await supabase.from('table_import_jobs').update({
      cursor, page, rows_fetched: fetched, rows_inserted: inserted, rows_skipped: skipped, state,
      total_estimate: result.total ?? job.total_estimate, error: null, attempts: 0,
      ...(finished ? { status: 'done', locked_until: null, finished_at: new Date().toISOString() } : {}),
      updated_at: new Date().toISOString(),
    }).eq('id', job.id);
    if (finished) return 'done';
  }

  if (refreshing) return await updateTableHttpImport(supabase, job, {}) ? 'paused' : 'cancelled';
  await supabase.from('table_import_jobs').update({ locked_until: null, updated_at: new Date().toISOString() }).eq('id', job.id);
  return 'paused';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({}));
  const jobId: string | null = body.job_id ?? null;

  const work = (async () => {
    const { data: claimed, error } = await supabase.rpc('claim_table_import_job', { p_job_id: jobId, p_lease_seconds: 150 });
    if (error) { console.error('claim_table_import_job', error); return; }
    const job = Array.isArray(claimed) ? claimed[0] : claimed;
    if (!job) return;
    const http = job.source === 'http_api';
    if (job.attempts > MAX_ATTEMPTS_WITHOUT_PROGRESS) {
      const update = { status: 'failed', error: job.error ?? 'The import kept stopping without progress.', finished_at: new Date().toISOString() };
      if (http || job.state?.source_refresh === true) await updateTableHttpImport(supabase, job, update);
      else await supabase.from('table_import_jobs').update({ ...update, locked_until: null }).eq('id', job.id);
      return;
    }
    const outcome = await (http ? workTableHttpImport(supabase, job) : runJob(supabase, job)).catch(async (e) => {
      console.error('table import job crashed', job.id, e);
      if (http || job.state?.source_refresh === true) return await deferTableHttpImport(supabase, job, 'The import was interrupted.');
      await supabase.from('table_import_jobs').update({ error: e instanceof UserFacingError ? e.message : String(e?.message ?? e), locked_until: null }).eq('id', job.id);
      return 'paused' as const;
    });
    if (outcome === 'paused') {
      // Continue in a fresh invocation rather than waiting for the cron.
      await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-import-worker`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
        body: JSON.stringify({ job_id: job.id }),
      }).catch((e) => console.error('re-kick failed', e));
    }
  })();

  // Answer immediately; keep working in the background.
  // @ts-ignore EdgeRuntime is available in Supabase edge functions
  if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(work); return json({ accepted: true }); }
  await work;
  return json({ done: true });
});
