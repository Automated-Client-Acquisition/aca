import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import { extractPostInfo } from '../_shared/linkedin-engagement/post-resolver.ts';
import { processUser } from '../_shared/linkedin-engagement/process-user.ts';
import {
  abortRun,
  actorPostUrl,
  apifyTokenForOrg,
  commentsInput,
  COMMENTS_ACTOR,
  engagersOf,
  getRunStatus,
  NO_APIFY_KEY,
  PRICE_PER_RESULT_USD,
  reactionsInput,
  REACTIONS_ACTOR,
  readDatasetPage,
  RUN_IN_FLIGHT,
  startActorRun,
} from '../_shared/linkedin-engagement/apify-engagement.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { AuthError, unauthorized } from '../_shared/cli-auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const LOG_PREFIX = '[LinkedIn Post Import]';

// Yield and re-invoke before the 60s edge limit.
const MAX_EXECUTION_MS = 45000;
// Dataset rows read per request.
const PAGE_SIZE = 50;
// A run still going after this long is aborted; whatever it produced is kept.
const RUN_STALL_MS = 45 * 60_000;

interface RunState { kind: 'reactions' | 'comments'; id: string; dataset_id: string; offset: number; done?: boolean; failed?: string }

interface ImportMetadata {
  max_leads?: number;
  include_reactors?: boolean;
  include_commenters?: boolean;
  reaction_types?: string[];
  apify?: { runs: RunState[]; started_at: string };
  processed_ids?: string[];
  [key: string]: unknown;
}

/**
 * LinkedIn Post Import Edge Function
 *
 * Imports a post's reactors and/or commenters into a lead list, scraped with
 * Apify (harvestapi actors). No LinkedIn account is used: Unipile is reserved
 * for connections and messaging.
 *
 * The first invocation starts the actor runs (capped at max_leads results each,
 * with a matching maxTotalChargeUsd). Each invocation then waits on the runs and
 * ingests their datasets until it nears the edge timeout, saves its place in
 * job.metadata, and re-invokes itself.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  let jobId: string | undefined;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  try {
    if (!supabaseUrl || !supabaseKey) throw new Error('Missing required environment variables');

    const body = await req.json();
    jobId = body.jobId;
    if (!jobId) {
      return new Response(JSON.stringify({ success: false, error: 'jobId is required' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: job, error: jobError } = await supabase
      .from('linkedin_import_jobs')
      .select('*')
      .eq('id', jobId)
      .single();
    if (jobError || !job) throw new Error(`Job not found: ${jobError?.message || 'Not found'}`);

    // Internal continuations carry the service-role key; anyone else must belong to the job's org.
    try {
      await assertOrgAccess(req, supabase, job.organization_id);
    } catch (err) {
      jobId = undefined; // don't let an unauthorized caller fail someone else's job
      if (err instanceof AuthError) return unauthorized(err, corsHeaders);
      throw err;
    }

    const metadata = (job.metadata || {}) as ImportMetadata;
    const token = await apifyTokenForOrg(supabase, job.organization_id);

    if (job.status === 'cancelled' || job.status === 'completed' || job.status === 'failed') {
      if (job.status === 'cancelled' && token) {
        for (const run of metadata.apify?.runs || []) if (!run.done) await abortRun(token, run.id);
      }
      return json({ success: false, reason: job.status });
    }
    if (!token) throw new Error(NO_APIFY_KEY);

    if (job.status !== 'running') {
      await supabase.from('linkedin_import_jobs')
        .update({ status: 'running', started_at: new Date().toISOString() })
        .eq('id', jobId);
    }

    const maxLeads = metadata.max_leads || 500;
    const includeReactors = metadata.include_reactors !== false;
    const includeCommenters = metadata.include_commenters !== false;

    let totalFound = job.total_found || 0;
    let totalImported = job.total_imported || 0;
    let totalSkipped = job.total_skipped || 0;
    const processedIds = new Set<string>(metadata.processed_ids || []);
    const startTime = Date.now();
    const timeLeft = () => MAX_EXECUTION_MS - (Date.now() - startTime);

    // --- Start runs on the first invocation ---------------------------------
    if (!metadata.apify?.runs?.length) {
      const { activityId } = extractPostInfo(job.source_url);
      if (!activityId) throw new Error('Could not extract post ID from URL');
      const postUrl = actorPostUrl(job.source_url);
      const maxCharge = maxLeads * PRICE_PER_RESULT_USD + 0.05;
      const runs: RunState[] = [];
      if (includeReactors) {
        const run = await startActorRun(token, REACTIONS_ACTOR, reactionsInput(postUrl, maxLeads, metadata.reaction_types), maxCharge);
        runs.push({ kind: 'reactions', id: run.id, dataset_id: run.datasetId, offset: 0 });
      }
      if (includeCommenters) {
        const run = await startActorRun(token, COMMENTS_ACTOR, commentsInput(postUrl, maxLeads), maxCharge);
        runs.push({ kind: 'comments', id: run.id, dataset_id: run.datasetId, offset: 0 });
      }
      if (runs.length === 0) throw new Error('Select reactors and/or commenters to import');
      metadata.apify = { runs, started_at: new Date().toISOString() };
      await supabase.from('linkedin_import_jobs').update({ metadata }).eq('id', jobId);
      console.log(`${LOG_PREFIX} Job ${jobId}: started ${runs.map(r => `${r.kind}=${r.id}`).join(', ')}`);
    }

    const apify = metadata.apify!;
    const stalled = Date.now() - Date.parse(apify.started_at) > RUN_STALL_MS;
    const full = () => totalImported + totalSkipped >= maxLeads;

    const saveState = async () => {
      await supabase.from('linkedin_import_jobs').update({
        metadata: { ...metadata, apify, processed_ids: Array.from(processedIds).slice(-5000) },
        total_found: totalFound,
        total_imported: totalImported,
        total_skipped: totalSkipped,
        progress: Math.min(Math.round(((totalImported + totalSkipped) / maxLeads) * 100), 99),
      }).eq('id', jobId);
    };

    const isCancelled = async () => {
      const { data } = await supabase.from('linkedin_import_jobs').select('status').eq('id', jobId).single();
      return data?.status === 'cancelled';
    };

    // --- Wait on runs, ingesting each as soon as it finishes ----------------
    for (const run of apify.runs) {
      while (!run.done && !full() && timeLeft() > 5000) {
        const status = await getRunStatus(token, run.id, Math.min(30, Math.floor((timeLeft() - 5000) / 1000)));
        if (RUN_IN_FLIGHT.has(status)) {
          if (stalled) {
            await abortRun(token, run.id);
          } else {
            break; // still running; next invocation picks it up
          }
        } else if (status !== 'SUCCEEDED' && status !== 'ABORTED') {
          run.done = true;
          run.failed = `Apify ${run.kind} run ${status.toLowerCase() || 'failed'}`;
          break;
        }

        // Finished (or aborted after a stall): ingest what's in the dataset.
        while (!full() && timeLeft() > 5000) {
          if (await isCancelled()) {
            for (const r of apify.runs) if (!r.done) await abortRun(token, r.id);
            await saveState();
            return json({ success: false, reason: 'cancelled' });
          }
          const page = await readDatasetPage(token, run.dataset_id, run.offset, PAGE_SIZE);
          for (const engager of engagersOf(page, run.kind === 'reactions' ? 'reaction' : 'comment')) {
            if (full()) break;
            totalFound++;
            if (processedIds.has(engager.userId)) continue;
            processedIds.add(engager.userId);
            try {
              const result = await processUser(
                supabase,
                job.organization_id,
                job.target_list_id,
                engager.author,
                engager.kind === 'reaction' ? 'post_reactor' : 'post_commenter',
                { scraped_with: 'apify', post_url: job.source_url },
                LOG_PREFIX,
              );
              if (result === 'imported') totalImported++;
              else totalSkipped++;
            } catch (err) {
              console.error(`${LOG_PREFIX} Error processing engager:`, err);
              totalSkipped++;
            }
          }
          // A page is the unit of progress: offsets only move by whole pages.
          run.offset += page.length;
          await saveState();
          if (page.length < PAGE_SIZE) { run.done = true; break; }
        }
      }
    }

    if (full()) {
      for (const run of apify.runs) if (!run.done) { await abortRun(token, run.id); run.done = true; }
    }

    // --- Not finished: save and continue in a fresh invocation --------------
    if (apify.runs.some(r => !r.done)) {
      await saveState();
      scheduleContinuation(supabaseUrl, supabaseKey, jobId);
      return json({ success: true, status: 'continuing' });
    }

    const failures = apify.runs.map(r => r.failed).filter(Boolean);
    const allFailed = failures.length === apify.runs.length;
    await supabase.from('linkedin_import_jobs').update({
      metadata: { ...metadata, apify, processed_ids: Array.from(processedIds).slice(-5000) },
      status: allFailed ? 'failed' : 'completed',
      error_message: failures.length ? failures.join('; ') : null,
      progress: 100,
      total_found: totalFound,
      total_imported: totalImported,
      total_skipped: totalSkipped,
      completed_at: new Date().toISOString(),
    }).eq('id', jobId);

    console.log(`${LOG_PREFIX} Job ${jobId} ${allFailed ? 'failed' : 'completed'}: imported=${totalImported}, skipped=${totalSkipped}`);
    return json({ success: !allFailed, totalImported, totalSkipped });

  } catch (error) {
    console.error(`${LOG_PREFIX} Fatal error:`, error);
    if (jobId && supabaseUrl && supabaseKey) {
      try {
        const supabase: SupabaseClient = createClient(supabaseUrl, supabaseKey);
        await supabase.from('linkedin_import_jobs').update({
          status: 'failed',
          error_message: error instanceof Error ? error.message : 'Unknown error',
          completed_at: new Date().toISOString(),
        }).eq('id', jobId);
      } catch (updateError) {
        console.error(`${LOG_PREFIX} Failed to update job status:`, updateError);
      }
    }
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

/** Re-invoke this function with the service-role key (same pattern as linkedin-search-import). */
function scheduleContinuation(supabaseUrl: string, serviceRoleKey: string, jobId: string) {
  const continuation = fetch(`${supabaseUrl}/functions/v1/linkedin-post-import`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ jobId }),
  }).catch(err => console.error(`${LOG_PREFIX} Failed to schedule continuation:`, err));

  const edgeRuntime = (globalThis as unknown as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  edgeRuntime?.waitUntil(continuation);
}
