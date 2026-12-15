/**
 * Import queue helpers (process-csv-import, bulk-contacts enqueue).
 *
 * Jobs are started only by the dispatch_csv_import_jobs RPC (global cap from
 * import_queue_settings, at most 1 running import per org). Every place a job
 * can end calls dispatchQueuedJobs so the next queued job starts immediately
 * instead of waiting for the per-minute cron (kick_csv_import_queue).
 */
// deno-lint-ignore no-explicit-any
type SupabaseClient = { rpc(fn: string, args?: Record<string, unknown>): any };

/** Fire-and-forget POST to process-csv-import, kept alive with waitUntil. */
export function invokeWorker(supabaseUrl: string, supabaseKey: string, jobId: string): void {
  const call = fetch(`${supabaseUrl}/functions/v1/process-csv-import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${supabaseKey}` },
    body: JSON.stringify({ jobId }),
  }).catch((err) => console.error(`Invoke of job ${jobId} failed (cron will retry):`, err));
  try {
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil(call);
  } catch (_) { /* not available in all environments */ }
}

/**
 * Moves queued jobs to running and invokes the worker for each, except `selfId`
 * (the caller processes that one itself). Returns every id it started.
 * Never throws: a failed dispatch is retried by the cron within a minute.
 */
export async function dispatchQueuedJobs(
  supabase: SupabaseClient,
  supabaseUrl: string,
  supabaseKey: string,
  selfId?: string,
): Promise<string[]> {
  const { data, error } = await supabase.rpc('dispatch_csv_import_jobs');
  if (error) {
    console.error('dispatch_csv_import_jobs failed (cron will retry):', error);
    return [];
  }
  const ids = ((data ?? []) as unknown[]).map((r) =>
    typeof r === 'string' ? r : (r as Record<string, string>).dispatch_csv_import_jobs
  ).filter(Boolean);
  for (const id of ids) {
    if (id !== selfId) invokeWorker(supabaseUrl, supabaseKey, id);
  }
  if (ids.length) console.log(`Dispatched ${ids.length} queued import job(s): ${ids.join(', ')}`);
  return ids;
}
