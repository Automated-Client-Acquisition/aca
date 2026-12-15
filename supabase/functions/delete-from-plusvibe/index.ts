/**
 * Delete leads from PlusVibe campaigns, by lead handoff id.
 * Same request/response shape as delete-from-instantly:
 *   { connectionId, handoffIds[] } -> { success, deleted, failed, errors[] }
 */

import { createClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { unauthorized } from '../_shared/cli-auth.ts';
import { PlusVibeClient } from '../_shared/plusvibe-client.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
    if (!encryptionKey) throw new Error('ENCRYPTION_KEY not configured');
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { connectionId, handoffIds } = await req.json() as { connectionId: string; handoffIds: string[] };
    if (!connectionId || !Array.isArray(handoffIds) || handoffIds.length === 0) {
      return json({ success: false, deleted: 0, failed: 0, errors: [], error: 'Missing required fields: connectionId, handoffIds' }, 400);
    }

    const { data: connection } = await supabase
      .from('email_tool_connections')
      .select('id, organization_id, tool_type, api_key_encrypted, external_workspace_id')
      .eq('id', connectionId)
      .maybeSingle();
    if (!connection) return json({ success: false, deleted: 0, failed: 0, errors: [], error: 'Connection not found' }, 404);

    try {
      await assertOrgAccess(req, supabase as unknown as Parameters<typeof assertOrgAccess>[1], connection.organization_id);
    } catch (authErr) {
      return unauthorized(authErr, corsHeaders);
    }
    if (connection.tool_type !== 'plusvibe' || !connection.external_workspace_id) {
      return json({ success: false, deleted: 0, failed: 0, errors: [], error: 'Not a PlusVibe connection with a workspace' }, 400);
    }

    const { data: handoffs, error: handoffsError } = await supabase
      .from('lead_handoffs')
      .select('id, external_campaign_id, crm_contacts!inner(primary_email)')
      .in('id', handoffIds)
      .eq('organization_id', connection.organization_id)
      .eq('tool_type', 'plusvibe')
      .eq('status', 'sent')
      .is('deletion_status', null);
    if (handoffsError) throw new Error(`Failed to fetch handoffs: ${handoffsError.message}`);
    if (!handoffs?.length) {
      return json({ success: true, deleted: 0, failed: 0, errors: [], message: 'No eligible handoffs found to delete' });
    }

    await supabase.from('lead_handoffs').update({ deletion_status: 'pending' }).in('id', handoffs.map((h) => h.id));

    const client = new PlusVibeClient(
      await decryptApiKey(connection.api_key_encrypted, encryptionKey),
      connection.external_workspace_id,
    );
    const result = { success: true, deleted: 0, failed: 0, errors: [] as Array<{ handoffId: string; error: string }> };

    const byCampaign = new Map<string, typeof handoffs>();
    for (const h of handoffs) {
      if (!h.external_campaign_id) continue;
      byCampaign.set(h.external_campaign_id, [...(byCampaign.get(h.external_campaign_id) || []), h]);
    }

    for (const [campaignId, rows] of byCampaign) {
      // deno-lint-ignore no-explicit-any
      const emailOf = (h: any) => (Array.isArray(h.crm_contacts) ? h.crm_contacts[0] : h.crm_contacts)?.primary_email;
      for (let i = 0; i < rows.length; i += 500) {
        const slice = rows.slice(i, i + 500);
        const emails = [...new Set(slice.map(emailOf).filter(Boolean).map((e: string) => e.toLowerCase()))];
        if (!emails.length) continue;
        try {
          await client.deleteLeads(campaignId, emails);
          await supabase
            .from('lead_handoffs')
            .update({ deletion_status: 'deleted', deleted_at: new Date().toISOString() })
            .in('id', slice.map((h) => h.id));
          result.deleted += slice.length;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await supabase
            .from('lead_handoffs')
            .update({ deletion_status: 'failed', deletion_error: message })
            .in('id', slice.map((h) => h.id));
          result.failed += slice.length;
          for (const h of slice) result.errors.push({ handoffId: h.id, error: message });
        }
      }
    }

    result.success = result.failed === 0;
    return json(result);
  } catch (error) {
    console.error('[delete-from-plusvibe] error:', error);
    return json({ success: false, deleted: 0, failed: 0, errors: [], error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});
