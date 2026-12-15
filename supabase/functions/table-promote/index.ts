/**
 * Data tables → People bridge (Clay's "create or update Audiences record").
 *
 * User actions (JWT or aca_ token, org-checked):
 *   POST { action: 'preview', organization_id, list_id, selection, mapping }
 *        → { selected, with_email, with_identity, already_in_people }
 *   POST { action: 'start', organization_id, list_id, selection, mapping,
 *          target_list_id? | new_list_name?, sequence_id?, require_email? }
 *        → queue a promote job and start it
 * Worker (service-role key only; also the per-minute cron 'table-promote-worker'):
 *   POST { action: 'work', job_id? }
 *
 * selection = { row_ids: number[] } | { filter, except_ids?, row_limit? }  (same shape as column runs)
 * mapping   = { first_name, last_name, full_name, job_title, company, company_website,
 *               primary_email, primary_phone, primary_linkedin_url, city, state, country }  → table column keys
 *
 * Rows are written through bulk_import_contacts (matches on lower(email), then LinkedIn;
 * never creates duplicates) in chunks of 100, and each row gets list_rows.contact_id so a
 * second promote is a no-op. When a sequence is chosen, the finished target list is handed to
 * create_email_enrollment_job, the same path as enrolling a list from the sequence page,
 * so suppression, one-active-sequence and bounce rules all apply.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { authenticateRequest, AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { applyRowFilter, type RowFilterSpec } from '../_shared/data-tables.ts';
import { cleanMapping, EMAIL_RE, str, toContact, type Row } from '../_shared/table-contacts.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const RUN_BUDGET_MS = 100_000;
const CHUNK = 100; // bulk_import_contacts stays under the 8 s statement timeout at 100 rows
const PARALLEL = 4; // ~10 ms/row on crm_contacts (65 indexes), so 4 streams ≈ 400 rows/s
const FETCH = CHUNK * PARALLEL;
const MAX_ROW_IDS = 10_000;
type Selection = { row_ids?: number[]; filter?: RowFilterSpec; except_ids?: number[]; row_limit?: number | null };
function parseSelection(raw: any): { scope: 'rows' | 'all'; rowIds: number[]; filter: RowFilterSpec; exceptIds: number[]; rowLimit: number | null } {
  const ids: number[] = Array.isArray(raw?.row_ids) ? [...new Set<number>(raw.row_ids.map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : [];
  if (ids.length) return { scope: 'rows', rowIds: ids, filter: null, exceptIds: [], rowLimit: null };
  const exceptIds: number[] = Array.isArray(raw?.except_ids) ? [...new Set<number>(raw.except_ids.map(Number).filter(Number.isFinite))].slice(0, MAX_ROW_IDS) : [];
  const rowLimit = Number(raw?.row_limit) > 0 ? Math.floor(Number(raw.row_limit)) : null;
  return { scope: 'all', rowIds: [], filter: raw?.filter && typeof raw.filter === 'object' ? raw.filter : null, exceptIds, rowLimit };
}

/** Count rows in a selection, optionally only those where `extra` holds. */
async function countSelection(supabase: any, listId: string, sel: ReturnType<typeof parseSelection>, extra?: (q: any) => any): Promise<number> {
  if (sel.scope === 'rows') {
    let total = 0;
    for (let i = 0; i < sel.rowIds.length; i += 500) {
      let q = supabase.from('list_rows').select('id', { count: 'exact', head: true }).eq('list_id', listId).in('id', sel.rowIds.slice(i, i + 500));
      if (extra) q = extra(q);
      const { count } = await q;
      total += count ?? 0;
    }
    return total;
  }
  let q = supabase.from('list_rows').select('id', { count: 'exact', head: true }).eq('list_id', listId);
  q = applyRowFilter(q, sel.filter);
  if (extra) q = extra(q);
  const { count } = await q;
  const n = Math.max(0, (count ?? 0) - (extra ? 0 : sel.exceptIds.length));
  return sel.rowLimit ? Math.min(sel.rowLimit, n) : n;
}

async function finish(supabase: any, jobId: string, patch: Record<string, unknown>) {
  await supabase.from('table_promote_jobs').update({ ...patch, locked_until: null, updated_at: new Date().toISOString() }).eq('id', jobId);
}

async function work(supabase: any, job: any): Promise<'done' | 'paused' | 'failed' | 'cancelled'> {
  const started = Date.now();
  const mapping = cleanMapping(job.mapping);
  const except = new Set<number>((job.except_ids ?? []).map(Number));
  let cursor = Number(job.cursor) || 0;
  let processed = job.processed, created = job.created_count, existing = job.existing_count, skipped = job.skipped_count, invalid = job.invalid_count;

  while (Date.now() - started < RUN_BUDGET_MS) {
    const { data: fresh } = await supabase.from('table_promote_jobs').select('status').eq('id', job.id).single();
    if (fresh?.status === 'cancelled') { await finish(supabase, job.id, { finished_at: new Date().toISOString() }); return 'cancelled'; }
    if (job.row_limit && processed >= job.row_limit) break;

    let rows: Row[] = [];
    if (job.scope === 'rows') {
      const next = (job.row_ids ?? []).map(Number).filter((id: number) => id > cursor).slice(0, FETCH);
      if (!next.length) break;
      const { data, error } = await supabase.from('list_rows').select('id, data, contact_id').eq('list_id', job.list_id).in('id', next).order('id');
      if (error) throw error;
      rows = data ?? [];
      cursor = next[next.length - 1];
    } else {
      let q = supabase.from('list_rows').select('id, data, contact_id').eq('list_id', job.list_id).gt('id', cursor).lte('id', job.max_row_id);
      q = applyRowFilter(q, job.filter);
      if (job.only_unlinked) q = q.is('contact_id', null);
      const { data, error } = await q.order('id').limit(FETCH);
      if (error) throw error;
      if (!data?.length) break;
      cursor = data[data.length - 1].id;
      rows = data.filter((r: Row) => !except.has(r.id));
      if (job.row_limit) rows = rows.slice(0, Math.max(0, job.row_limit - processed));
    }
    if (!rows.length) { await supabase.from('table_promote_jobs').update({ cursor, updated_at: new Date().toISOString() }).eq('id', job.id); continue; }

    // Rows already promoted: just make sure they're on the target list.
    const linked = rows.filter((r) => r.contact_id);
    const fresh_ = rows.filter((r) => !r.contact_id);
    const payload: Record<string, unknown>[] = [];
    const payloadRows: Row[] = [];
    for (const r of fresh_) {
      const c = toContact(r, mapping, job.require_email, job.require_linkedin);
      if (c) { payload.push(c); payloadRows.push(r); } else skipped++;
    }
    // A linked contact without an email (sequence) or LinkedIn URL (automation) can't be sent either.
    const sendable = (r: Row) =>
      (!job.require_email || EMAIL_RE.test(mapping.primary_email ? str(r.data[mapping.primary_email]) : '')) &&
      (!job.require_linkedin || /linkedin\.com\/(in|pub)\//i.test(mapping.primary_linkedin_url ? str(r.data[mapping.primary_linkedin_url]) : ''));
    for (const r of linked) if (!sendable(r)) skipped++;

    if (payload.length) {
      // Split into PARALLEL chunks with disjoint identities; rows whose email/LinkedIn already
      // appeared in this tick go in a second, sequential pass so parallel inserts can't duplicate.
      const seen = new Set<string>();
      const first: number[] = [], later: number[] = [];
      payload.forEach((c, i) => {
        const keys = [c.primary_email, c.primary_linkedin_url].filter(Boolean).map((k) => String(k).toLowerCase());
        if (keys.some((k) => seen.has(k))) later.push(i); else { keys.forEach((k) => seen.add(k)); first.push(i); }
      });
      const chunks: number[][] = [];
      for (let i = 0; i < first.length; i += CHUNK) chunks.push(first.slice(i, i + CHUNK));
      const importChunk = async (idxs: number[]) => {
        const { data: res, error } = await supabase.rpc('bulk_import_contacts', {
          p_organization_id: job.organization_id, p_rows: idxs.map((i) => payload[i]), p_list_id: job.target_list_id,
          p_dedupe_on_email: true, p_default_source: 'table', p_log_activity: true,
        });
        if (error) throw new Error(`bulk_import_contacts: ${error.message}`);
        const pairs: Array<{ id: number; contact_id: string }> = [];
        for (const r of res ?? []) {
          const row = payloadRows[idxs[Number(r.idx)]]; // bulk_import_contacts idx is 0-based (ordinality - 1)
          if (r.status === 'created') created++;
          else if (r.status === 'existing') existing++;
          else invalid++;
          if (row && r.contact_id) pairs.push({ id: row.id, contact_id: r.contact_id });
        }
        if (pairs.length) await supabase.rpc('set_list_rows_contact', { p_list_id: job.list_id, p_pairs: pairs });
      };
      await Promise.all(chunks.map(importChunk));
      for (let i = 0; i < later.length; i += CHUNK) await importChunk(later.slice(i, i + CHUNK));
    }
    const keepLinked = linked.filter(sendable);
    if (keepLinked.length) {
      existing += keepLinked.length;
      if (job.target_list_id) {
        await supabase.rpc('add_list_members', { p_organization_id: job.organization_id, p_list_id: job.target_list_id, p_contact_ids: keepLinked.map((r) => r.contact_id) });
      }
    }
    processed += rows.length;
    await supabase.from('table_promote_jobs').update({
      cursor, processed, created_count: created, existing_count: existing, skipped_count: skipped, invalid_count: invalid,
      locked_until: new Date(Date.now() + 150_000).toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', job.id);
  }

  const more = job.scope === 'rows'
    ? (job.row_ids ?? []).some((id: number) => Number(id) > cursor)
    : !(job.row_limit && processed >= job.row_limit) && await (async () => {
      let q = supabase.from('list_rows').select('id').eq('list_id', job.list_id).gt('id', cursor).lte('id', job.max_row_id);
      q = applyRowFilter(q, job.filter);
      if (job.only_unlinked) q = q.is('contact_id', null);
      const { data } = await q.limit(1);
      return !!data?.length;
    })();
  if (more && !(job.row_limit && processed >= job.row_limit)) {
    await finish(supabase, job.id, { status: 'running' });
    return 'paused';
  }

  // Done promoting. A LinkedIn automation enrolls from its own lists with its exclusion guards.
  if (job.campaign_id) {
    const { data: camp } = await supabase.from('linkedin_campaigns').select('id, status').eq('id', job.campaign_id).maybeSingle();
    let result: Record<string, unknown> = { campaign_status: camp?.status ?? 'missing' };
    if (camp?.status === 'active') {
      await supabase.from('table_promote_jobs').update({ status: 'enrolling', updated_at: new Date().toISOString() }).eq('id', job.id);
      const { data: init, error } = await supabase.rpc('initialize_campaign_leads', { p_campaign_id: camp.id });
      if (error) {
        await finish(supabase, job.id, { status: 'failed', error: `Contacts are on the automation's list, but enrolling failed: ${error.message}`, finished_at: new Date().toISOString() });
        return 'failed';
      }
      const r0 = Array.isArray(init) ? init[0] : init;
      result = { ...result, leads_added: r0?.leads_added ?? 0, leads_excluded: r0?.leads_excluded ?? 0 };
    }
    await finish(supabase, job.id, { status: 'done', enroll_result: result, finished_at: new Date().toISOString() });
    return 'done';
  }

  // Hand the list to the email enrollment job when a sequence was chosen.
  if (job.sequence_id && job.target_list_id) {
    await supabase.from('table_promote_jobs').update({ status: 'enrolling', updated_at: new Date().toISOString() }).eq('id', job.id);
    const { data: enr, error } = await supabase.rpc('create_email_enrollment_job', {
      p_org: job.organization_id, p_sequence_id: job.sequence_id, p_list_ids: [job.target_list_id],
      p_filters: null, p_delay_hours: null, p_created_by: job.created_by, p_contact_ids: null,
    });
    if (error) {
      await finish(supabase, job.id, { status: 'failed', error: `Contacts are in the list, but enrolling failed: ${error.message}`, finished_at: new Date().toISOString() });
      return 'failed';
    }
    await finish(supabase, job.id, { status: 'done', enrollment_job_id: enr?.jobId ?? null, finished_at: new Date().toISOString() });
    return 'done';
  }
  await finish(supabase, job.id, { status: 'done', finished_at: new Date().toISOString() });
  return 'done';
}

function kick(jobId: string) {
  return fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/table-promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ action: 'work', job_id: jobId }),
  }).catch((e) => console.error('kick table-promote failed', e));
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    if (action === 'work') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const run = (async () => {
        const { data: claimed, error } = await supabase.rpc('claim_table_promote_job', { p_job_id: body.job_id ?? null, p_lease_seconds: 150 });
        if (error) { console.error('claim_table_promote_job', error); return; }
        const job = Array.isArray(claimed) ? claimed[0] : claimed;
        if (!job) return;
        if (job.attempts > 12) { await finish(supabase, job.id, { status: 'failed', error: job.error ?? 'The job kept stopping without progress.', finished_at: new Date().toISOString() }); return; }
        const outcome = await work(supabase, job).catch(async (e) => {
          console.error('promote job crashed', job.id, e);
          await finish(supabase, job.id, { error: String((e as Error)?.message ?? e).slice(0, 500) });
          return 'paused' as const;
        });
        if (outcome === 'paused') await kick(job.id);
      })();
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(run); return json({ accepted: true }); }
      await run;
      return json({ done: true });
    }

    // Keep table-fed lists in sync (called by table-column-run when a run finishes): queue a job per
    // linked list that adds rows which now have an email and aren't in People yet.
    if (action === 'sync') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const { data: lists } = await supabase.from('lead_lists').select('id, organization_id, source_config, status')
        .eq('source_config->>kind', 'table_sync').eq('source_config->>table_id', String(body.table_id ?? '')).neq('status', 'archived');
      let queued = 0;
      for (const l of lists ?? []) {
        const mapping = cleanMapping(l.source_config?.mapping);
        if (!mapping.primary_email) continue;
        const { data: busy } = await supabase.from('table_promote_jobs').select('id').eq('target_list_id', l.id).in('status', ['queued', 'running']).limit(1);
        if (busy?.length) continue;
        const { data: last } = await supabase.from('list_rows').select('id').eq('list_id', body.table_id).order('id', { ascending: false }).limit(1).maybeSingle();
        const { data: job } = await supabase.from('table_promote_jobs').insert({
          organization_id: l.organization_id, list_id: body.table_id, target_list_id: l.id, scope: 'all',
          filter: { search: '', filters: [{ key: mapping.primary_email, op: 'not_empty' }] }, mapping, require_email: true, only_unlinked: true,
          max_row_id: last?.id ?? 0,
        }).select('id').single();
        if (job) {
          queued++;
          const k = kick(job.id);
          // @ts-ignore EdgeRuntime exists in Supabase edge functions
          if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(k);
        }
      }
      return json({ success: true, queued });
    }

    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);
    const { data: table } = await supabase.from('lead_lists').select('id, name, source_type').eq('id', body.list_id).eq('organization_id', organizationId).maybeSingle();
    if (!table || table.source_type !== 'table') return json({ success: false, error: 'Table not found.' });
    const sel = parseSelection(body.selection);
    if (sel.scope === 'rows' && sel.rowIds.length > MAX_ROW_IDS) return json({ success: false, error: `Pick at most ${MAX_ROW_IDS.toLocaleString()} rows by hand, or use "select all".` });
    const mapping = cleanMapping(body.mapping);

    if (action === 'preview') {
      const emailKey = mapping.primary_email, liKey = mapping.primary_linkedin_url;
      const [selected, withEmail, withLinkedIn, already] = await Promise.all([
        countSelection(supabase, table.id, sel),
        emailKey ? countSelection(supabase, table.id, sel, (q) => q.ilike(`data->>${emailKey}`, '%@%.%')) : Promise.resolve(0),
        liKey ? countSelection(supabase, table.id, sel, (q) => q.ilike(`data->>${liKey}`, '%linkedin.com/%')) : Promise.resolve(0),
        countSelection(supabase, table.id, sel, (q) => q.not('contact_id', 'is', null)),
      ]);
      return json({ success: true, selected, with_email: withEmail, with_linkedin: withLinkedIn, already_in_people: already });
    }

    if (action === 'start') {
      if (!mapping.primary_email && !mapping.primary_linkedin_url) return json({ success: false, error: 'Map an email or LinkedIn URL column so people can be matched.' });
      const sequenceId = body.sequence_id ? String(body.sequence_id) : null;
      if (sequenceId) {
        const { data: seq } = await supabase.from('email_sequences').select('id, status').eq('id', sequenceId).eq('organization_id', organizationId).maybeSingle();
        if (!seq) return json({ success: false, error: 'Sequence not found.' });
        if (!mapping.primary_email) return json({ success: false, error: 'Map the email column to send to a sequence.' });
      }
      const caller = await authenticateRequest(req, supabase).catch(() => null);
      let targetListId: string | null = body.target_list_id ? String(body.target_list_id) : null;
      const campaignId = body.campaign_id ? String(body.campaign_id) : null;
      if (campaignId) {
        if (!mapping.primary_linkedin_url) return json({ success: false, error: 'Map the LinkedIn URL column to send to a LinkedIn automation.' });
        const { data: camp } = await supabase.from('linkedin_campaigns').select('id, status, lead_list_id, lead_list_ids').eq('id', campaignId).eq('organization_id', organizationId).maybeSingle();
        if (!camp) return json({ success: false, error: 'Automation not found.' });
        const ids: string[] = (camp.lead_list_ids?.length ? camp.lead_list_ids : camp.lead_list_id ? [camp.lead_list_id] : []);
        const { data: lists } = ids.length ? await supabase.from('lead_lists').select('id, is_smart, source_type, status').in('id', ids) : { data: [] };
        const staticList = (lists ?? []).find((l: any) => !l.is_smart && l.source_type !== 'smart' && l.source_type !== 'table' && l.status !== 'archived');
        if (!staticList) return json({ success: false, error: 'This automation has no static list to add people to. Add one in its lead settings first.' });
        targetListId = staticList.id;
      }
      if (targetListId) {
        const { data: tl } = await supabase.from('lead_lists').select('id, source_type, is_smart').eq('id', targetListId).eq('organization_id', organizationId).maybeSingle();
        if (!tl) return json({ success: false, error: 'List not found.' });
        if (tl.is_smart || tl.source_type === 'smart' || tl.source_type === 'table') return json({ success: false, error: 'Pick a static list. Smart lists and tables fill themselves.' });
      } else if (!campaignId && (body.new_list_name || sequenceId)) {
        const name = String(body.new_list_name || `${table.name} → sequence`).slice(0, 120);
        const { data: nl, error } = await supabase.from('lead_lists').insert({
          organization_id: organizationId, name, source_type: 'manual', lead_count: 0,
          // A list fed by a table for a sequence remembers where it comes from, so column runs can keep it in sync.
          ...(body.table_sync ? { source_config: { kind: 'table_sync', table_id: table.id, table_name: table.name, mapping } } : {}),
          description: `From the table "${table.name}"`, created_by: caller?.user_id ?? null,
        }).select('id').single();
        if (error) throw error;
        targetListId = nl.id;
      }
      const { data: last } = await supabase.from('list_rows').select('id').eq('list_id', table.id).order('id', { ascending: false }).limit(1).maybeSingle();
      const estimate = await countSelection(supabase, table.id, sel);
      const { data: job, error } = await supabase.from('table_promote_jobs').insert({
        organization_id: organizationId, list_id: table.id, target_list_id: targetListId, sequence_id: sequenceId,
        scope: sel.scope, row_ids: sel.scope === 'rows' ? sel.rowIds : null, filter: sel.filter, except_ids: sel.exceptIds.length ? sel.exceptIds : null,
        row_limit: sel.rowLimit, mapping, require_email: !!sequenceId || !!body.require_email,
        campaign_id: campaignId, require_linkedin: !!campaignId, only_unlinked: !!body.only_unlinked,
        max_row_id: last?.id ?? 0, total_estimate: estimate, created_by: caller?.user_id ?? null,
      }).select('id').single();
      if (error) throw error;
      const k = kick(job.id);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(k);
      return json({ success: true, job_id: job.id, target_list_id: targetListId, estimate });
    }

    return json({ success: false, error: `Unknown action "${action}"` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    console.error('table-promote error', err);
    return json({ success: false, error: err instanceof Error ? err.message : 'Unknown error' }, 500);
  }
});
