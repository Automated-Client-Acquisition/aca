/**
 * PlusVibe campaign management for a PlusVibe connection.
 *
 * POST { action, connectionId, ... } with a user JWT / aca_ token (or service role).
 *
 * Actions:
 *  - list            { startDate? }                      campaigns + stats for the range (default: last 30 days)
 *  - accounts                                            PlusVibe sending accounts + tags (for the sender picker)
 *  - preview_sequence { sequenceId }                     what create/sync would build, with warnings; sends nothing
 *  - create_from_sequence { sequenceId, name?, emailAccountIds?, launch? }
 *  - sync_sequence   { campaignId, sequenceId? }         rewrite the campaign's steps/schedule from the sequence
 *  - launch | pause  { campaignId }
 *  - rename          { campaignId, name }
 *  - archive         { campaignId }
 *  - stats           { campaignId, startDate? }           campaign stats + per-variation stats
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { unauthorized } from '../_shared/cli-auth.ts';
import { resolvePlusVibeConnectionId, ConnectionPickError, callerOrgId, listPlusVibeConnections } from '../_shared/plusvibe-connection.ts';
import { PlusVibeClient, PlusVibeError } from '../_shared/plusvibe-client.ts';
import { buildPlusVibeCampaign } from '../_shared/plusvibe-campaign-builder.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

async function loadSequence(supabase: SupabaseClient, orgId: string, sequenceId: string) {
  const { data } = await supabase
    .from('email_sequences')
    .select('id, name, steps, settings')
    .eq('id', sequenceId)
    .eq('organization_id', orgId)
    .maybeSingle();
  if (!data) throw Object.assign(new Error('Sequence not found in this organization'), { status: 404 });
  return data;
}

function campaignPatch(build: ReturnType<typeof buildPlusVibeCampaign>, emailAccountIds?: string[]) {
  const patch: Record<string, unknown> = {
    sequences: build.sequences,
    ...build.settings,
  };
  if (build.schedules) patch.schedules = build.schedules;
  const accounts = (emailAccountIds || []).filter((id) => OBJECT_ID.test(id));
  if (accounts.length) patch.email_accounts = accounts;
  return patch;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ success: false, error: 'Method not allowed' }, 405);

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    // deno-lint-ignore no-explicit-any
    const body = await req.json().catch(() => ({})) as Record<string, any>;
    const { action } = body;
    if (!action) return json({ success: false, error: 'Missing action' }, 400);

    // The caller's PlusVibe connections (CLI, n8n, /v1): no connectionId needed.
    if (action === 'connections') {
      try {
        const rows = await listPlusVibeConnections(supabase, await callerOrgId(req, supabase));
        return json({
          success: true,
          connections: rows.map((c) => ({
            id: c.id,
            name: c.name,
            workspaceId: c.external_workspace_id,
            workspaceName: c.external_workspace_name,
            replySync: !!c.external_webhook_id,
            lastWebhookAt: c.webhook_last_received_at,
            lastAlert: c.last_alert,
            error: c.error_message,
          })),
        });
      } catch (err) {
        if (err instanceof ConnectionPickError) return json({ success: false, error: err.message }, err.status);
        return unauthorized(err, corsHeaders);
      }
    }

    let connectionId: string;
    try {
      connectionId = await resolvePlusVibeConnectionId(req, supabase, body.connectionId);
    } catch (err) {
      if (err instanceof ConnectionPickError) return json({ success: false, error: err.message }, err.status);
      return unauthorized(err, corsHeaders);
    }

    const { data: conn } = await supabase
      .from('email_tool_connections')
      .select('id, organization_id, tool_type, api_key_encrypted, external_workspace_id')
      .eq('id', connectionId)
      .maybeSingle();
    if (!conn || conn.tool_type !== 'plusvibe') return json({ success: false, error: 'PlusVibe connection not found' }, 404);

    try {
      await assertOrgAccess(req, supabase as unknown as Parameters<typeof assertOrgAccess>[1], conn.organization_id);
    } catch (err) {
      return unauthorized(err, corsHeaders);
    }
    if (!conn.external_workspace_id) {
      return json({ success: false, error: 'This PlusVibe connection has no workspace. Reconnect it in Settings > Integrations.' }, 400);
    }

    const pv = new PlusVibeClient(
      await decryptApiKey(conn.api_key_encrypted, Deno.env.get('ENCRYPTION_KEY')!),
      conn.external_workspace_id,
    );
    const orgId = conn.organization_id as string;
    const campaignId = typeof body.campaignId === 'string' ? body.campaignId : '';
    const needCampaign = () => {
      if (!OBJECT_ID.test(campaignId)) throw Object.assign(new Error('Missing or invalid campaignId'), { status: 400 });
    };

    switch (action) {
      case 'list': {
        const start = typeof body.startDate === 'string' ? body.startDate : isoDay(new Date(Date.now() - 30 * 86400_000));
        const [campaigns, stats, links] = await Promise.all([
          pv.listCampaigns(),
          pv.campaignStats(start).catch(() => []),
          supabase.from('plusvibe_campaign_links')
            .select('external_campaign_id, sequence_id, last_synced_at, sync_warnings, email_sequences(name)')
            .eq('connection_id', conn.id),
        ]);
        const statsById = new Map(stats.map((s) => [String(s._id ?? s.id ?? s.campaign_id), s]));
        const linkById = new Map((links.data ?? []).map((l) => [l.external_campaign_id, l]));
        return json({
          success: true,
          startDate: start,
          campaigns: campaigns
            .filter((c) => c.status !== 'ARCHIVED' && !c.parent_camp_id)
            .map((c) => {
              const s = statsById.get(c.id) ?? {};
              const link = linkById.get(c.id);
              return {
                id: c.id,
                name: c.camp_name,
                status: c.status,
                createdAt: c.created_at ?? null,
                stats: {
                  leads: s.lead_count ?? null,
                  contacted: s.lead_contacted_count ?? null,
                  sent: s.sent_count ?? null,
                  opened: s.unique_opened_count ?? null,
                  replied: s.replied_count ?? null,
                  positive: s.positive_reply_count ?? null,
                  bounced: s.bounced_count ?? null,
                  unsubscribed: s.unsubscribed_count ?? null,
                },
                linkedSequence: link
                  ? {
                    id: link.sequence_id,
                    // deno-lint-ignore no-explicit-any
                    name: (link as any).email_sequences?.name ?? null,
                    lastSyncedAt: link.last_synced_at,
                    warnings: link.sync_warnings,
                  }
                  : null,
              };
            }),
        });
      }

      case 'accounts': {
        const [accounts, tags] = await Promise.all([pv.listEmailAccounts(), pv.listTags().catch(() => [])]);
        return json({
          success: true,
          accounts: accounts.map((a) => ({
            id: a.id ?? a._id,
            email: a.email,
            status: a.status,
            warmupStatus: a.warmup_status ?? null,
            provider: a.provider ?? null,
            tags: (a as Record<string, unknown>).tags ?? (a.payload as Record<string, unknown> | undefined)?.tags ?? [],
          })),
          tags: tags.map((t) => ({ id: t._id ?? t.id, name: t.name, accountCount: t.ea_count ?? null })),
        });
      }

      case 'preview_sequence': {
        const seq = await loadSequence(supabase, orgId, body.sequenceId);
        const build = buildPlusVibeCampaign(seq.steps ?? [], seq.settings ?? {});
        return json({ success: true, sequenceName: seq.name, ...build });
      }

      case 'create_from_sequence': {
        const seq = await loadSequence(supabase, orgId, body.sequenceId);
        const build = buildPlusVibeCampaign(seq.steps ?? [], seq.settings ?? {});
        if (!build.sequences.length) return json({ success: false, error: 'The sequence has no email steps', warnings: build.warnings }, 400);

        const name = (typeof body.name === 'string' && body.name.trim()) || seq.name || 'ACA sequence';
        const newId = await pv.createCampaign(name.slice(0, 200));
        try {
          await pv.updateCampaign(newId, campaignPatch(build, body.emailAccountIds));
        } catch (err) {
          // Don't leave a half-built campaign behind.
          await pv.deleteCampaign(newId, false).catch(() => {});
          throw err;
        }

        const { data: caller } = await supabase.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
        await supabase.from('plusvibe_campaign_links').upsert({
          organization_id: orgId,
          connection_id: conn.id,
          sequence_id: seq.id,
          external_campaign_id: newId,
          campaign_name: name,
          last_synced_at: new Date().toISOString(),
          sync_warnings: build.warnings,
          created_by: caller?.user?.id ?? null,
        }, { onConflict: 'connection_id,external_campaign_id' });

        let launched = false;
        let launchError: string | null = null;
        if (body.launch === true) {
          try {
            await pv.launchCampaign(newId);
            launched = true;
          } catch (err) {
            launchError = err instanceof Error ? err.message : String(err);
          }
        }
        return json({ success: true, campaignId: newId, name, steps: build.sequences.length, warnings: build.warnings, launched, launchError });
      }

      case 'sync_sequence': {
        needCampaign();
        let sequenceId = body.sequenceId as string | undefined;
        if (!sequenceId) {
          const { data: link } = await supabase.from('plusvibe_campaign_links')
            .select('sequence_id').eq('connection_id', conn.id).eq('external_campaign_id', campaignId).maybeSingle();
          sequenceId = link?.sequence_id ?? undefined;
        }
        if (!sequenceId) return json({ success: false, error: 'No ACA sequence is linked to this campaign' }, 400);
        const seq = await loadSequence(supabase, orgId, sequenceId);
        const build = buildPlusVibeCampaign(seq.steps ?? [], seq.settings ?? {});
        // Keep the campaign's existing start date: only steps + settings are rewritten.
        const patch = campaignPatch(build, body.emailAccountIds);
        delete patch.schedules;
        await pv.updateCampaign(campaignId, patch);
        await supabase.from('plusvibe_campaign_links').upsert({
          organization_id: orgId,
          connection_id: conn.id,
          sequence_id: seq.id,
          external_campaign_id: campaignId,
          last_synced_at: new Date().toISOString(),
          sync_warnings: build.warnings,
        }, { onConflict: 'connection_id,external_campaign_id' });
        return json({ success: true, steps: build.sequences.length, warnings: build.warnings });
      }

      case 'launch':
        needCampaign();
        await pv.launchCampaign(campaignId);
        return json({ success: true });

      case 'pause':
        needCampaign();
        await pv.pauseCampaign(campaignId);
        return json({ success: true });

      case 'rename': {
        needCampaign();
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name) return json({ success: false, error: 'Missing name' }, 400);
        await pv.updateCampaign(campaignId, { camp_name: name.slice(0, 200) });
        await supabase.from('plusvibe_campaign_links').update({ campaign_name: name })
          .eq('connection_id', conn.id).eq('external_campaign_id', campaignId);
        return json({ success: true });
      }

      case 'archive':
        needCampaign();
        await pv.deleteCampaign(campaignId, true);
        await supabase.from('plusvibe_campaign_links').delete()
          .eq('connection_id', conn.id).eq('external_campaign_id', campaignId);
        return json({ success: true });

      case 'stats': {
        needCampaign();
        const start = typeof body.startDate === 'string' ? body.startDate : isoDay(new Date(Date.now() - 30 * 86400_000));
        const [stats, variations] = await Promise.all([
          pv.campaignStats(start, undefined, campaignId),
          pv.variationStats(campaignId).catch(() => null),
        ]);
        return json({ success: true, startDate: start, stats: stats[0] ?? null, variations });
      }

      default:
        return json({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[plusvibe-campaigns]', message);
    // PlusVibe API errors are upstream failures, not auth failures of this call.
    if (err instanceof PlusVibeError) return json({ success: false, error: message, code: err.code }, err.status >= 500 || err.status === 0 ? 502 : 400);
    const status = (err as { status?: number })?.status;
    return json({ success: false, error: message }, status && status >= 400 && status < 500 ? status : 500);
  }
});
