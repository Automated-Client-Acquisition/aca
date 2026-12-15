/**
 * Repair for contacts that inbound Unipile v2 DMs created before the webhook looked up the sender:
 *  - instagram: named after their numeric id, no avatar or profile link;
 *  - linkedin: no avatar.
 * For each, read the 1:1 chat (and profile) from Unipile and fill in name, avatar and profile link.
 * Never overwrites a name, avatar or URL someone set.
 *
 * Service-role only. Body: { channel: 'instagram' | 'linkedin', organization_id?, limit?, dry_run? }.
 * A LinkedIn contact costs up to one profile view, so keep `limit` modest per account.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { UnipileV2Client } from '../_shared/unipile/index.ts';
import { accountPath } from '../_shared/unipile/v2-client.ts';
import { type ChatUserProvider, fetchChatUser } from '../_shared/unipile/chat-user-v2.ts';
import { v2ApiKeyForAccount } from '../_shared/unipile/v2-accounts.ts';
import { backfillSenderProfile } from '../_shared/contact-sender-profile.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!isServiceRoleRequest(req)) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => ({}));
  const channel: 'instagram' | 'linkedin' = body.channel === 'linkedin' ? 'linkedin' : 'instagram';
  const provider: ChatUserProvider = channel === 'linkedin' ? 'LINKEDIN' : 'INSTAGRAM';
  const orgId: string | undefined = body.organization_id;
  const limit = Math.min(Number(body.limit) || 100, 500);
  const dryRun = body.dry_run === true;

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;

  if (body.mode === 'own_messages') {
    if (!orgId) return json({ error: 'organization_id is required' }, 400);
    return json(await findMissingOwnMessages(supabase, encryptionKey, orgId, channel, limit, Math.max(Number(body.offset) || 0, 0)));
  }

  let query = supabase
    .from('crm_conversations')
    .select('contact_id, external_conversation_id, external_participant_id, channel_account_id, crm_contacts!inner(display_name, avatar_url)')
    .eq('channel', channel)
    .not('channel_account_id', 'is', null)
    .not('external_conversation_id', 'is', null)
    .order('last_message_at', { ascending: false })
    .limit(limit);
  query = channel === 'instagram'
    ? query.filter('crm_contacts.display_name', 'match', '^[0-9]+$')
    : query.is('crm_contacts.avatar_url', null);
  if (orgId) query = query.eq('organization_id', orgId);
  const { data: targets, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const clients = new Map<string, { client: UnipileV2Client; unipileAccountId: string } | null>();
  const done = new Set<string>();
  const results: Record<string, unknown>[] = [];

  for (const conv of targets ?? []) {
    if (done.has(conv.contact_id)) continue;
    done.add(conv.contact_id);
    try {
      if (!clients.has(conv.channel_account_id)) {
        const { data: acct } = await supabase
          .from('unipile_accounts')
          .select('unipile_account_id, access_token_encrypted, api_version, status')
          .eq('id', conv.channel_account_id)
          .maybeSingle();
        clients.set(
          conv.channel_account_id,
          acct?.api_version === 'v2' && acct.status === 'active'
            ? { client: new UnipileV2Client({ apiKey: await v2ApiKeyForAccount(acct, encryptionKey) }), unipileAccountId: acct.unipile_account_id }
            : null,
        );
      }
      const conn = clients.get(conv.channel_account_id);
      if (!conn) {
        results.push({ contact_id: conv.contact_id, status: 'skipped_not_active_v2' });
        continue;
      }
      const user = await fetchChatUser(
        conn.client,
        conn.unipileAccountId,
        conv.external_conversation_id,
        provider,
        channel === 'linkedin' ? conv.external_participant_id : null,
      );
      if (!user) {
        results.push({ contact_id: conv.contact_id, status: 'no_profile' });
        continue;
      }
      const updated = dryRun ? false : await backfillSenderProfile(supabase, conv.contact_id, conv.external_conversation_id, channel, {
        name: user.name,
        handle: user.handle,
        avatar: user.avatarUrl,
        instagramUrl: channel === 'instagram' ? user.profileUrl : null,
        linkedinUrl: channel === 'linkedin' ? user.profileUrl : null,
      });
      results.push({ contact_id: conv.contact_id, status: dryRun ? 'dry_run' : updated ? 'updated' : 'unchanged', handle: user.handle, name: user.name, has_avatar: !!user.avatarUrl });
    } catch (e) {
      results.push({ contact_id: conv.contact_id, status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  }

  return json({ channel, dry_run: dryRun, candidates: done.size, results });
});

/**
 * mode 'own_messages' (read-only): messages the account owner sent in each v2 chat that has an
 * inbox conversation but are not in crm_messages, because the v2 webhook dropped own sends until
 * 2026-11-23. Returns the rows to insert; the caller inserts them (with triggers off, so old
 * messages don't fire message_sent webhooks or jump conversations to the top of the inbox).
 */
// deno-lint-ignore no-explicit-any
async function findMissingOwnMessages(supabase: any, encryptionKey: string, orgId: string, channel: string, limit: number, offset: number) {
  const { data: convs, error } = await supabase
    .from('crm_conversations')
    .select('id, contact_id, external_conversation_id, channel_account_id, unipile_accounts!inner(unipile_account_id, access_token_encrypted, api_version, status)')
    .eq('organization_id', orgId)
    .eq('channel', channel)
    .eq('unipile_accounts.api_version', 'v2')
    .not('external_conversation_id', 'is', null)
    .order('last_message_at', { ascending: false })
    .order('id')
    .range(offset, offset + limit - 1);
  if (error) return { error: error.message };

  const clients = new Map<string, UnipileV2Client>();
  const rows: Record<string, unknown>[] = [];
  const perConversation: Record<string, unknown>[] = [];

  for (const conv of convs ?? []) {
    const acct = conv.unipile_accounts;
    try {
      if (!clients.has(conv.channel_account_id)) {
        clients.set(conv.channel_account_id, new UnipileV2Client({ apiKey: await v2ApiKeyForAccount(acct, encryptionKey) }));
      }
      const client = clients.get(conv.channel_account_id)!;
      const own: { id: string; text: string; timestamp: string }[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 5; page++) {
        // Unipile allows 10 chat-message reads a minute per account.
        await new Promise((resolve) => setTimeout(resolve, 6500));
        // deno-lint-ignore no-explicit-any
        const res: any = await client.get(
          accountPath(acct.unipile_account_id, `/chats/${encodeURIComponent(conv.external_conversation_id)}/messages`),
          { query: cursor ? { cursor } : { limit: 100 }, noCache: true },
        );
        for (const m of res?.data ?? []) {
          if (m?.is_sender === true && !m?.is_event && typeof m.text === 'string' && m.text.trim() && m.id) {
            own.push({ id: m.id, text: m.text, timestamp: m.timestamp });
          }
        }
        cursor = res?.next_cursor;
        if (!cursor) break;
      }

      const { data: stored } = await supabase
        .from('crm_messages')
        .select('external_message_id, content')
        .eq('conversation_id', conv.id)
        .eq('direction', 'outbound');
      const storedIds = new Set((stored ?? []).map((s: { external_message_id: string | null }) => s.external_message_id).filter(Boolean));
      const storedTexts = new Set((stored ?? []).map((s: { content: string | null }) => (s.content ?? '').trim()));

      let missing = 0;
      for (const m of own) {
        if (storedIds.has(m.id) || storedTexts.has(m.text.trim())) continue;
        missing++;
        rows.push({
          conversation_id: conv.id,
          contact_id: conv.contact_id,
          external_message_id: m.id,
          external_thread_id: conv.external_conversation_id,
          content: m.text,
          sent_at: m.timestamp,
        });
      }
      perConversation.push({ conversation_id: conv.id, own_in_unipile: own.length, missing });
    } catch (e) {
      perConversation.push({ conversation_id: conv.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { mode: 'own_messages', conversations: convs?.length ?? 0, missing: rows.length, perConversation, rows };
}
