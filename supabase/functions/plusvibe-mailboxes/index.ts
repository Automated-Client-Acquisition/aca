/**
 * PlusVibe sending accounts for a PlusVibe connection.
 *
 * POST { action, connectionId, ... } with a user JWT / aca_ token (or service role).
 *
 * Actions:
 *  - list        { days? }   PlusVibe accounts with status, warmup placement and campaign
 *                            sending stats for the last `days` (default 14), plus which ACA
 *                            mailbox each one is.
 *  - candidates              ACA mailboxes (not archived) with whether they're already in
 *                            this PlusVibe workspace and whether they can be pushed.
 *  - push        { mailboxIds[], enableWarmup, warmupDailyLimit?, dailyLimit?, minInterval? }
 *                            Sends the mailboxes' SMTP/IMAP logins to PlusVibe. PlusVibe adds
 *                            them asynchronously and emails the account owner the results.
 *  - warmup      { accountIds[], enable }
 *
 * ACA's own email_mailboxes rows are never modified.
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { unauthorized } from '../_shared/cli-auth.ts';
import { resolvePlusVibeConnectionId, ConnectionPickError } from '../_shared/plusvibe-connection.ts';
import { PlusVibeClient, PlusVibeError } from '../_shared/plusvibe-client.ts';
import { extractSMTPCredentials } from '../_shared/smtp-client.ts';
import { toPlusVibeAccount, type AcaMailboxRow } from '../_shared/plusvibe-mailboxes.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const day = (d: Date) => d.toISOString().slice(0, 10);
const MAX_PUSH = 500;

async function acaMailboxes(supabase: SupabaseClient, orgId: string, ids?: string[]) {
  const rows: AcaMailboxRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase
      .from('email_mailboxes')
      .select('id, email_address, display_name, first_name, last_name, connection_type, daily_limit, metadata, status')
      .eq('organization_id', orgId)
      .neq('status', 'archived')
      .order('email_address')
      .range(from, from + 999);
    if (ids) q = q.in('id', ids);
    const { data, error } = await q;
    if (error) throw new Error(`Mailbox lookup failed: ${error.message}`);
    rows.push(...((data ?? []) as AcaMailboxRow[]));
    if (!data || data.length < 1000 || ids) break;
  }
  return rows;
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

    switch (action) {
      case 'list': {
        const days = Math.min(Math.max(Number(body.days) || 14, 1), 90);
        const end = new Date();
        const start = new Date(end.getTime() - days * 86400_000);
        const [accounts, warmup, sending, aca] = await Promise.all([
          pv.listEmailAccounts(),
          pv.warmupStatsBulk(day(start), day(end)).catch(() => []),
          pv.emailStatsBulk(day(start), day(end)).catch(() => []),
          acaMailboxes(supabase, orgId),
        ]);
        const warmupById = new Map(warmup.map((w) => [String(w.email_acc_id), w]));
        const sendingById = new Map(sending.map((s) => [String(s.email_acc_id), s]));
        const acaByEmail = new Map(aca.map((m) => [m.email_address.toLowerCase(), m]));
        return json({
          success: true,
          days,
          accounts: accounts.map((a) => {
            const id = String(a.id ?? a._id);
            const w = warmupById.get(id) ?? {};
            const h = ((sendingById.get(id) ?? {}).header ?? {}) as Record<string, unknown>;
            const payload = (a.payload ?? {}) as Record<string, unknown>;
            const email = String(a.email ?? '').toLowerCase();
            const acaMb = acaByEmail.get(email);
            return {
              id,
              email,
              status: a.status ?? null,
              warmupStatus: a.warmup_status ?? null,
              provider: a.provider ?? null,
              dailyLimit: payload.daily_limit ?? null,
              warmup: {
                sent: w.total_warmup_sent ?? null,
                inboxPercent: w.inbox_percent ?? null,
                spamPercent: w.spam_percent ?? null,
                promotionPercent: w.promotion_percent ?? null,
              },
              sending: {
                sent: h.total_sent_count ?? null,
                replyRate: h.reply_rate ?? null,
                positiveReplyRate: h.pos_reply_rate ?? null,
                bounceRate: h.bounce_rate ?? null,
              },
              acaMailbox: acaMb ? { id: acaMb.id, connectionType: acaMb.connection_type } : null,
            };
          }),
        });
      }

      case 'candidates': {
        const [accounts, aca] = await Promise.all([pv.listEmailAccounts(), acaMailboxes(supabase, orgId)]);
        const inPlusVibe = new Set(accounts.map((a) => String(a.email ?? '').toLowerCase()));
        return json({
          success: true,
          mailboxes: aca.map((m) => ({
            id: m.id,
            email: m.email_address,
            name: m.display_name || [m.first_name, m.last_name].filter(Boolean).join(' ') || null,
            connectionType: m.connection_type,
            dailyLimit: m.daily_limit,
            hasCredentials: typeof m.metadata?.smtp_credentials === 'string',
            inPlusVibe: inPlusVibe.has(m.email_address.toLowerCase()),
          })),
        });
      }

      case 'push': {
        const ids: string[] = Array.isArray(body.mailboxIds) ? body.mailboxIds.filter((x: unknown) => typeof x === 'string') : [];
        if (!ids.length) return json({ success: false, error: 'No mailboxes selected' }, 400);
        if (ids.length > MAX_PUSH) return json({ success: false, error: `At most ${MAX_PUSH} mailboxes per push` }, 400);

        const mailboxes = await acaMailboxes(supabase, orgId, ids);
        const existing = new Set((await pv.listEmailAccounts()).map((a) => String(a.email ?? '').toLowerCase()));
        const opts = {
          enableWarmup: body.enableWarmup === true,
          warmupDailyLimit: Number(body.warmupDailyLimit) || undefined,
          dailyLimit: Number(body.dailyLimit) || undefined,
          minInterval: Number(body.minInterval) || undefined,
        };

        const accounts = [];
        const skipped: Array<{ id: string; email: string; reason: string }> = [];
        for (const mb of mailboxes) {
          if (existing.has(mb.email_address.toLowerCase())) {
            skipped.push({ id: mb.id, email: mb.email_address, reason: 'already in this PlusVibe workspace' });
            continue;
          }
          const mapped = toPlusVibeAccount(mb, await extractSMTPCredentials(mb.metadata ?? {}), opts);
          if (mapped.ok) accounts.push(mapped.account);
          else skipped.push({ id: mb.id, email: mb.email_address, reason: mapped.reason });
        }
        const notFound = ids.length - mailboxes.length;

        for (let i = 0; i < accounts.length; i += 100) {
          await pv.bulkAddSmtpAccounts(accounts.slice(i, i + 100));
        }
        console.log(`[plusvibe-mailboxes] org ${orgId}: submitted ${accounts.length}, skipped ${skipped.length}`);
        return json({ success: true, submitted: accounts.length, skipped, notFound });
      }

      case 'warmup': {
        const ids: string[] = Array.isArray(body.accountIds) ? body.accountIds.filter((x: unknown) => typeof x === 'string' && OBJECT_ID.test(x)) : [];
        if (!ids.length) return json({ success: false, error: 'No PlusVibe accounts selected' }, 400);
        await pv.setWarmup(ids, body.enable === true);
        return json({ success: true, updated: ids.length });
      }

      default:
        return json({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[plusvibe-mailboxes]', message);
    if (err instanceof PlusVibeError) return json({ success: false, error: message, code: err.code }, err.status >= 500 || err.status === 0 ? 502 : 400);
    return json({ success: false, error: message }, 500);
  }
});
