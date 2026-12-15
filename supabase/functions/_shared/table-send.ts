/**
 * "Send to automation" column (list_columns.type 'enrichment', config.kind 'automation'):
 * Clay's action column. For each row it runs on, the row becomes a People contact (the same
 * mapping as the Send menu, table-contacts.ts) and one run of a live Automation starts with
 * { contact_id, table_id, row_id, row } as its trigger, so steps can read {{trigger.row.<key>}}.
 * What happens next (outreach campaign, email sequence, conditions) lives in the automation.
 *
 * config = { kind: 'automation', workflow_id, mapping, run_if?, auto_run? }
 */
import type { CellResult } from './table-runners.ts';
import { cleanMapping, toContact } from './table-contacts.ts';

export const isAutomationColumn = (col: any) => col?.type === 'enrichment' && col?.config?.kind === 'automation';

type SendRow = { id: number; data: Record<string, unknown>; cell_meta: Record<string, unknown>; contact_id?: string | null };

export async function makeSendToAutomation(supabase: any, col: any, organizationId: string) {
  const workflowId = col.config?.workflow_id;
  if (!workflowId) throw new Error('Pick the automation this column sends rows to.');
  const { data: wf } = await supabase.from('workflows').select('id, name, status, live_version, archived_at')
    .eq('id', workflowId).eq('organization_id', organizationId).maybeSingle();
  if (!wf || wf.archived_at) throw new Error('The automation was deleted. Pick another one in the column settings.');
  if (wf.status !== 'live' || !wf.live_version) throw new Error(`"${wf.name}" isn't live. Publish it, then run this column.`);
  const { data: v } = await supabase.from('workflow_versions').select('graph').eq('workflow_id', wf.id).eq('version', wf.live_version).maybeSingle();
  if (!v) throw new Error(`"${wf.name}" has no live version. Publish it again.`);
  const mapping = cleanMapping(col.config?.mapping);
  const route = col.config?.outreach_route;
  const identity = route?.kind === 'sequence' ? 'primary_email' : 'primary_linkedin_url';
  if (route) {
    const kind = route.kind === 'sequence' ? 'enroll_sequence' : 'enroll_campaign';
    const targetKey = route.kind === 'sequence' ? 'sequence_id' : 'campaign_id';
    const graph = v.graph;
    if (graph?.nodes?.length !== 2 || graph?.edges?.length !== 1 ||
        !graph.nodes.some((n: any) => n.id === 'trigger' && n.type === 'trigger') ||
        !graph.nodes.some((n: any) => n.id === 'enroll' && n.type === kind && n.config?.[targetKey] === route.destination_id) ||
        graph.edges[0].source !== 'trigger' || graph.edges[0].target !== 'enroll') {
      throw new Error('The managed workflow was changed. Restore its original enrollment step before routing.');
    }
  }
  let started = 0;

  const runner = async (row: SendRow): Promise<CellResult> => {
    const at = new Date().toISOString();
    let contactId = row.contact_id ?? null;
    const c = toContact({ id: row.id, data: row.data, contact_id: null }, mapping, route?.kind === 'sequence', route?.kind === 'campaign');
    const fail = (error: string, outcome: 'error' | 'not_found' = 'error'): CellResult =>
      ({ value: 'Needs review', credits: 0, outcome, meta: { status: outcome, at, error } });
    if (route && !c?.[identity]) return fail('The mapped identity is missing or invalid.', 'not_found');
    if (!contactId) {
      if (!c) return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', at, error: 'No email or LinkedIn URL to create the contact from. Check the column mapping.' } };
      const { data: res, error } = await supabase.rpc('bulk_import_contacts', {
        p_organization_id: organizationId, p_rows: [c], p_list_id: null,
        p_dedupe_on_email: true, p_default_source: 'table', p_log_activity: true,
      });
      if (error) return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', at, error: `Creating the contact failed: ${error.message}` } };
      contactId = (Array.isArray(res) ? res[0] : res)?.contact_id ?? null;
      if (!contactId) return { value: null, credits: 0, outcome: 'not_found', meta: { status: 'not_found', at, error: 'The contact could not be created from this row.' } };
      await supabase.rpc('set_list_rows_contact', { p_list_id: col.list_id, p_pairs: [{ id: row.id, contact_id: contactId }] });
    }
    if (route) {
      // Table values must never silently change where an existing People record is contacted.
      const actual = String(c![identity]);
      const { data: current, error } = await supabase.from('crm_contacts').select(identity)
        .eq('organization_id', organizationId).eq('id', contactId).maybeSingle();
      if (error || !current) return fail('The People contact could not be verified.');
      const saved = current[identity];
      if (saved && String(saved).trim().toLowerCase().replace(/\/$/, '') !== actual.toLowerCase().replace(/\/$/, '')) {
        return fail('The Table identity differs from the existing People contact.', 'not_found');
      }
      if (!saved) {
        let q = supabase.from('crm_contacts').update({ [identity]: actual }).eq('organization_id', organizationId).eq('id', contactId);
        q = saved === '' ? q.eq(identity, '') : q.is(identity, null);
        const { data: filled, error: fillError } = await q.select('id').maybeSingle();
        if (fillError || !filled) return fail('The missing People contact field could not be filled safely.');
      }
    }
    const { data: run, error } = await supabase.from('workflow_runs').insert({
      workflow_id: wf.id, organization_id: organizationId, version: wf.live_version, graph: v.graph, trigger_type: 'table_row',
      input: { contact_id: contactId, table_id: col.list_id, row_id: row.id, row: row.data,
        ...(route ? { outreach_column_id: col.id } : {}) },
    }).select('id').single();
    if (route && error?.code === '23505') {
      const { data: existing } = await supabase.from('workflow_runs').select('id')
        .eq('organization_id', organizationId).eq('workflow_id', wf.id).eq('trigger_type', 'table_row')
        .eq('input->>outreach_column_id', col.id).or(`input->>row_id.eq.${row.id},input->>contact_id.eq.${contactId}`).limit(1).maybeSingle();
      if (existing) return { value: 'Already routed', credits: 0, outcome: 'found', meta: { status: 'found', at, run_id: existing.id, contact_id: contactId } };
    }
    if (error) return fail(`Starting the automation failed: ${error.message}`);
    started++;
    return { value: route ? 'Enrollment queued' : `Sent to ${wf.name}`, credits: 0, outcome: 'found', meta: { status: 'found', provider: wf.name, at, run_id: run.id, contact_id: contactId } };
  };
  /** After each block: wake the automation runner so the new runs start now, not at the next cron tick. */
  (runner as any).flush = async () => {
    if (!started) return;
    started = 0;
    const { error } = await supabase.rpc('kick_workflow_runner');
    if (error) console.error('kick_workflow_runner failed', error.message);
  };
  return runner;
}
