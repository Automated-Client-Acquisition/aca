/**
 * Worker for queued API imports (csv_import_jobs.source = 'api').
 *
 * bulk-create-contacts and POST /v1/contacts queue anything over 1,000 rows
 * (_shared/bulk-contacts.ts enqueueContactsImport): rows are already validated
 * and stored as JSONL at job.file_path. Each 100-row chunk goes through the same
 * insertContactsBulk -> bulk_import_contacts core as a synchronous call, so a
 * queued import gives exactly the per-row results a sync one would.
 *
 * Checkpoints every CHECKPOINT_ROWS: the per-row results of that segment are
 * uploaded as <org>/<job>/results-<firstRow>.jsonl first, then current_row,
 * counts and results_paths are saved. A crash between the two re-runs the
 * segment (idempotent: rows resolve to the contacts already created) and
 * overwrites the same results file.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { TextLineStream } from 'jsr:@std/streams@1.0.9/text-line-stream';
import { insertContactsBulk, type BulkContactInput, type BulkContactRowResult } from '../_shared/bulk-contacts.ts';
import { dispatchQueuedJobs, invokeWorker } from '../_shared/import-queue.ts';

const CHUNK_ROWS = 100;
const CHECKPOINT_ROWS = 1000;

interface ApiJobContext {
  supabase: SupabaseClient;
  supabaseUrl: string;
  supabaseKey: string;
  // deno-lint-ignore no-explicit-any
  job: any;
  signedUrl: string;
  startTime: number;
  timeBudgetMs: number;
  rowsPerInvocation: number;
}

export async function runApiImportJob(ctx: ApiJobContext): Promise<Record<string, unknown>> {
  const { supabase, supabaseUrl, supabaseKey, job, startTime } = ctx;
  const jobId: string = job.id;
  const opts = (job.options ?? {}) as { dedupe_on_email?: boolean; log_activity?: boolean; source?: string };
  const startRow: number = job.current_row || 0;

  const { rows, reachedEof } = await readJsonlWindow(ctx.signedUrl, startRow, ctx.rowsPerInvocation);
  const windowEnd = startRow + rows.length;

  let created = startRow > 0 ? job.imported_count || 0 : 0;
  let existing = startRow > 0 ? job.skipped_count || 0 : 0;
  let failed = startRow > 0 ? job.failed_count || 0 : 0;
  let addedToList = startRow > 0 ? (job.skip_reasons?.added_to_list || 0) : 0;
  const resultsPaths: string[] = startRow > 0 ? [...(job.results_paths ?? [])] : [];

  let currentRow = startRow;
  let timedOut = false;

  while (currentRow < windowEnd) {
    if (Date.now() - startTime > ctx.timeBudgetMs) { timedOut = true; break; }

    const { data: live } = await supabase.from('csv_import_jobs').select('status').eq('id', jobId).single();
    if (live?.status === 'cancelled') {
      console.log(`API import ${jobId} cancelled at row ${currentRow}`);
      await dispatchQueuedJobs(supabase, supabaseUrl, supabaseKey);
      return { success: false, error: 'Job was cancelled' };
    }

    const segStart = currentRow;
    const segEnd = Math.min(segStart + CHECKPOINT_ROWS, windowEnd);
    const segResults: Array<BulkContactRowResult | { index: number; contact_id: null; status: 'failed'; error: string }> = [];

    for (let i = segStart; i < segEnd; i += CHUNK_ROWS) {
      const chunk = rows.slice(i - startRow, Math.min(i + CHUNK_ROWS, segEnd) - startRow);
      const res = await importChunkWithRetry(supabase, job.organization_id, chunk, {
        dedupeOnEmail: opts.dedupe_on_email !== false,
        logActivity: opts.log_activity !== false,
        defaultSource: opts.source || 'api',
        listId: job.target_list_id ?? undefined,
        maxBatch: CHUNK_ROWS,
      });
      if ('error' in res) {
        failed += chunk.length;
        chunk.forEach((_, k) => segResults.push({ index: i + k, contact_id: null, status: 'failed', error: res.error }));
        continue;
      }
      for (const r of res.results) {
        const row = { ...r, index: i + r.index };
        segResults.push(row);
        if (row.status === 'created') created++;
        else if (row.status === 'existing') existing++;
        else failed++;
        if (row.added_to_list) addedToList++;
      }
    }
    currentRow = segEnd;

    const path = `${job.organization_id}/${jobId}/results-${String(segStart).padStart(8, '0')}.jsonl`;
    const body = segResults.map((r) => JSON.stringify(r)).join('\n') + '\n';
    const { error: upErr } = await supabase.storage
      .from('csv-imports')
      .upload(path, new Blob([body], { type: 'text/plain' }), { upsert: true });
    if (upErr) console.error(`Results upload failed for ${path}:`, upErr);
    else if (!resultsPaths.includes(path)) resultsPaths.push(path);

    const totalRows = job.total_rows || windowEnd;
    const { error: cpErr } = await supabase.from('csv_import_jobs').update({
      current_row: currentRow,
      progress: Math.min(Math.round((currentRow / Math.max(totalRows, 1)) * 100), 99),
      imported_count: created,
      skipped_count: existing,
      failed_count: failed,
      skip_reasons: { existing, added_to_list: addedToList },
      results_paths: resultsPaths,
      updated_at: new Date().toISOString(),
    }).eq('id', jobId);
    if (cpErr) console.error(`Checkpoint failed at row ${currentRow} (cron will resume from the last saved one):`, cpErr);
  }

  if (!timedOut && !reachedEof) timedOut = true;

  if (timedOut) {
    await supabase.from('csv_import_jobs')
      .update({ processing_lock_at: null, updated_at: new Date().toISOString() })
      .eq('id', jobId);
    invokeWorker(supabaseUrl, supabaseKey, jobId);
    return { success: true, complete: false, resumeRow: currentRow, created, existing, failed };
  }

  await supabase.from('csv_import_jobs').update({
    status: 'completed',
    progress: 100,
    total_rows: windowEnd,
    current_row: windowEnd,
    completed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', jobId);
  await dispatchQueuedJobs(supabase, supabaseUrl, supabaseKey);
  console.log(`API import ${jobId} COMPLETE: ${created} created, ${existing} existing, ${failed} failed of ${windowEnd}`);
  return { success: true, complete: true, created, existing, failed, total: windowEnd };
}

/** One chunk through the shared core; one retry (statement timeouts under load are transient). */
async function importChunkWithRetry(
  supabase: SupabaseClient,
  orgId: string,
  chunk: BulkContactInput[],
  opts: Parameters<typeof insertContactsBulk>[3],
): Promise<{ results: BulkContactRowResult[] } | { error: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await insertContactsBulk(supabase, orgId, chunk, opts);
      return { results: r.results };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt >= 2 || msg === 'List not found') {
        console.error(`Chunk of ${chunk.length} failed after ${attempt} attempt(s):`, msg);
        return { error: msg };
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

/** Rows [skip, skip + limit) of a JSONL file; memory bounded by `limit`. */
async function readJsonlWindow(
  url: string,
  skip: number,
  limit: number,
): Promise<{ rows: BulkContactInput[]; reachedEof: boolean }> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Import file download failed: HTTP ${res.status}`);
  const lines = res.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TextLineStream()).getReader();
  const rows: BulkContactInput[] = [];
  let index = 0;
  let reachedEof = false;
  while (true) {
    const { done, value } = await lines.read();
    if (done) { reachedEof = true; break; }
    if (!value.trim()) continue;
    if (index >= skip) rows.push(JSON.parse(value));
    index++;
    if (rows.length >= limit) break;
  }
  if (!reachedEof) await lines.cancel().catch(() => {});
  return { rows, reachedEof };
}
