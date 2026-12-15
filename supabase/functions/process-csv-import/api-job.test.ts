// deno test --allow-env --allow-net=localhost,127.0.0.1,0.0.0.0 supabase/functions/process-csv-import/api-job.test.ts
// Stub-client test for queued API imports: chunking, absolute row indexes,
// one results file per 1,000 rows, checkpoints, resume after a time-budget stop,
// and the dispatcher call when the job ends.
import { assertEquals } from 'jsr:@std/assert@1';
import { runApiImportJob } from './api-job.ts';

function makeStub(total: number) {
  const lines = Array.from({ length: total }, (_, i) =>
    JSON.stringify({ display_name: `P${i}`, primary_email: i % 10 === 0 ? `seen${i}@x.invalid` : `new${i}@x.invalid` }));
  const file = lines.join('\n') + '\n';
  const uploads = new Map<string, string>();
  const updates: Record<string, unknown>[] = [];
  const rpcCalls: string[] = [];
  let status = 'running';
  const supabase = {
    rpc(fn: string, args: Record<string, unknown>) {
      rpcCalls.push(fn);
      if (fn === 'dispatch_csv_import_jobs') return Promise.resolve({ data: [], error: null });
      const rows = args.p_rows as Array<{ primary_email: string }>;
      return Promise.resolve({
        data: rows.map((r, idx) => ({
          idx, contact_id: crypto.randomUUID(),
          status: r.primary_email.startsWith('seen') ? 'existing' : 'created', added_to_list: true,
        })),
        error: null,
      });
    },
    from(_t: string) {
      return {
        select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { status } }) }) }),
        update: (u: Record<string, unknown>) => ({ eq: () => { updates.push(u); if (u.status) status = u.status as string; return Promise.resolve({ error: null }); } }),
      };
    },
    storage: { from: () => ({ upload: async (p: string, b: Blob) => { uploads.set(p, await b.text()); return { error: null }; } }) },
  };
  return { supabase, file, uploads, updates, rpcCalls };
}

function serve(file: string) {
  const ac = new AbortController();
  const server = Deno.serve({ port: 0, signal: ac.signal, onListen() {} }, () => new Response(file));
  return { url: `http://localhost:${server.addr.port}/f.jsonl`, close: () => ac.abort(), done: server.finished };
}

Deno.test('processes 2,500 rows in one window: indexes, counts, results files, dispatch', async () => {
  const s = makeStub(2500);
  const srv = serve(s.file);
  const job = { id: 'job1', organization_id: 'org1', target_list_id: 'list1', current_row: 0, total_rows: 2500, options: {} };
  const out = await runApiImportJob({
    supabase: s.supabase as never, supabaseUrl: 'http://x', supabaseKey: 'k', job, signedUrl: srv.url,
    startTime: Date.now(), timeBudgetMs: 60_000, rowsPerInvocation: 20_000,
  });
  srv.close(); await srv.done;
  assertEquals(out.complete, true);
  assertEquals(out.created, 2250);
  assertEquals(out.existing, 250);
  assertEquals([...s.uploads.keys()].sort(), [
    'org1/job1/results-00000000.jsonl', 'org1/job1/results-00001000.jsonl', 'org1/job1/results-00002000.jsonl']);
  const idx = [...s.uploads.values()].flatMap((t) => t.trim().split('\n').map((l) => JSON.parse(l).index));
  assertEquals(idx, Array.from({ length: 2500 }, (_, i) => i));
  assertEquals(s.rpcCalls.filter((f) => f === 'bulk_import_contacts').length, 25);
  assertEquals(s.rpcCalls.at(-1), 'dispatch_csv_import_jobs');
  assertEquals(s.updates.at(-1)?.status, 'completed');
});

Deno.test('resumes from current_row and keeps earlier counts', async () => {
  const s = makeStub(1500);
  const srv = serve(s.file);
  const job = {
    id: 'job2', organization_id: 'org1', target_list_id: null, current_row: 1000, total_rows: 1500, options: {},
    imported_count: 900, skipped_count: 100, failed_count: 0, skip_reasons: { added_to_list: 0 },
    results_paths: ['org1/job2/results-00000000.jsonl'],
  };
  const out = await runApiImportJob({
    supabase: s.supabase as never, supabaseUrl: 'http://x', supabaseKey: 'k', job, signedUrl: srv.url,
    startTime: Date.now(), timeBudgetMs: 60_000, rowsPerInvocation: 20_000,
  });
  srv.close(); await srv.done;
  assertEquals(out.created, 900 + 450);
  assertEquals(out.existing, 100 + 50);
  const firstIdx = JSON.parse(s.uploads.get('org1/job2/results-00001000.jsonl')!.split('\n')[0]).index;
  assertEquals(firstIdx, 1000);
  const last = s.updates.filter((u) => u.results_paths).at(-1)!;
  assertEquals(last.results_paths, ['org1/job2/results-00000000.jsonl', 'org1/job2/results-00001000.jsonl']);
});

Deno.test('stops at the window limit and hands off (not complete)', async () => {
  const s = makeStub(1200);
  const srv = serve(s.file);
  const job = { id: 'job3', organization_id: 'org1', target_list_id: null, current_row: 0, total_rows: 1200, options: {} };
  const out = await runApiImportJob({
    supabase: s.supabase as never, supabaseUrl: 'http://127.0.0.1:9', supabaseKey: 'k', job, signedUrl: srv.url,
    startTime: Date.now(), timeBudgetMs: 60_000, rowsPerInvocation: 1000,
  });
  srv.close(); await srv.done;
  assertEquals(out.complete, false);
  assertEquals(out.resumeRow, 1000);
  assertEquals(s.updates.some((u) => u.status === 'completed'), false);
});
