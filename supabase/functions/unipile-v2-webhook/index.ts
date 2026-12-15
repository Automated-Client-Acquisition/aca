/**
 * Unipile v2 webhook endpoint (application-level, one endpoint for every v2 account).
 *
 * 1. Verifies `unipile-signature: t=<unix>,v0=<hex HMAC-SHA256 of "<t>.<raw body>">` with the
 *    endpoint secret stored in unipile_v2_webhook_endpoints.
 * 2. Answers 200 at once: Unipile allows 5 s and retries only twice.
 * 3. In the background:
 *    - message.new (inbound only) and relation.new are translated into the v1 payload shape and
 *      handed to unipile-webhook-handler, which already files replies into the inbox, stops
 *      sequences, advances accepted connections, runs autopilot and lead-magnet delivery.
 *    - account.add / account.reconnect save the account for the org whose hosted-auth `state` it
 *      carries (the redirect callback does the same; whichever lands first wins).
 *    - account.* events update the account's status.
 */

import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { unipileWebhookHeaders } from '../_shared/unipile-webhook-auth.ts';
import { UnipileV2Client } from '../_shared/unipile/index.ts';
import { type ChatUserProvider, type ChatUserSummary, fetchChatUser } from '../_shared/unipile/chat-user-v2.ts';
import {
  resolveOrgV2Key,
  saveV2Account,
  v2ApiKeyForAccount,
  v2ProviderLabel,
  type V2Account,
} from '../_shared/unipile/v2-accounts.ts';

const MAX_SKEW_SECONDS = 300;

interface V2Event {
  id?: string;
  type?: string;
  account_id?: string;
  account_provider?: string;
  payload?: Record<string, unknown>;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const raw = await req.text();

  if (!(await verifySignature(supabase, req.headers.get('unipile-signature'), raw))) {
    console.warn('[Unipile v2 Webhook] Rejected: bad or missing signature');
    return json({ error: 'Unauthorized' }, 401);
  }

  let event: V2Event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const work = handleEvent(supabase, supabaseUrl, event).catch((error) => {
    console.error(`[Unipile v2 Webhook] ${event.type} ${event.id} failed:`, error);
  });
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(work);
  else await work;

  return json({ received: true, type: event.type ?? null });
});

async function handleEvent(supabase: SupabaseClient, supabaseUrl: string, event: V2Event): Promise<void> {
  const type = event.type ?? '';
  const accountId = event.account_id;
  if (!accountId) return;

  switch (type) {
    case 'message.new': {
      const msg = event.payload ?? {};
      // v2 fires message.new for our own sends too: file them (replies typed in LinkedIn itself)
      // into the conversation they belong to, instead of the inbound path.
      if (msg.is_sender === true) {
        await recordOwnMessage(supabase, accountId, msg);
        return;
      }
      const sender = (msg.sender ?? {}) as Record<string, unknown>;
      // v2 DMs arrive without the sender's picture (and, on Instagram, without handle or name):
      // look them up once per person, until their contact has an avatar.
      const provider = providerName(event.account_provider);
      const senderUser = (provider === 'INSTAGRAM' || provider === 'LINKEDIN') && typeof msg.chat_id === 'string' &&
          !str(sender.public_picture_url)
        ? await chatSender(supabase, accountId, provider, msg.chat_id, (msg.sender_id ?? sender.id) as string | undefined)
        : null;
      await forwardToV1Handler(supabaseUrl, {
        event: 'message_received',
        id: event.id,
        account_id: accountId,
        account_info: { type: providerName(event.account_provider) },
        chat_id: msg.chat_id,
        message_id: msg.id,
        message: msg.text,
        timestamp: msg.timestamp,
        is_sender: false,
        attachments: msg.attachments,
        sender: {
          // Instagram: the 1:1 chat id is the sender's messaging identifier, the id ACA DMs and stores
          // on lead-magnet leads; sender_id may be the profile id, which would match no lead.
          attendee_provider_id: providerName(event.account_provider) === 'INSTAGRAM' && msg.chat_id
            ? msg.chat_id
            : msg.sender_id ?? sender.id,
          attendee_name: sender.display_name ?? senderUser?.name ?? senderUser?.handle,
          attendee_username: senderUser?.handle ?? undefined,
          attendee_picture_url: sender.public_picture_url ?? senderUser?.avatarUrl ?? undefined,
          attendee_profile_url: sender.profile_url ?? senderUser?.profileUrl ?? undefined,
          attendee_specifics: { provider: providerName(event.account_provider) },
        },
      });
      return;
    }

    case 'relation.new': {
      const relation = event.payload ?? {};
      const user = (relation.user ?? {}) as Record<string, unknown>;
      const userId = user.id ?? relation.id;
      if (!userId) return;
      await forwardToV1Handler(supabaseUrl, {
        event: 'new_relation',
        id: event.id,
        account_id: accountId,
        user_provider_id: userId,
        user_full_name: user.display_name,
        user_profile_url: user.profile_url,
      });
      return;
    }

    case 'account.add':
    case 'account.reconnect': {
      const payload = event.payload ?? {};
      const account = payload.account as V2Account | undefined;
      const state = typeof payload.state === 'string' ? payload.state : null;
      if (state && account?.id) await saveFromState(supabase, state, account);
      if (type === 'account.reconnect') await setStatus(supabase, accountId, 'active', null);
      return;
    }

    case 'account.status.running':
    case 'account.unlocked':
      await setStatus(supabase, accountId, 'active', null);
      return;
    case 'account.status.disconnected':
      await setStatus(
        supabase, accountId, 'expired',
        `${v2ProviderLabel(event.account_provider)} logged this account out. Please reconnect it.`,
      );
      return;
    case 'account.status.errored':
    case 'account.locked':
      await setStatus(supabase, accountId, 'error', `Unipile reported ${type}. Please reconnect this account.`);
      return;
    case 'account.remove':
      await setStatus(supabase, accountId, 'disconnected', 'Account was removed from Unipile.');
      return;
    default:
      return;
  }
}

/** Saves a newly linked account for the org that created the hosted-auth link with `state`. */
async function saveFromState(supabase: SupabaseClient, state: string, account: V2Account): Promise<void> {
  const { data: stateRow } = await supabase
    .from('oauth_states')
    .select('organization_id, expires_at')
    .eq('state', state)
    .maybeSingle();
  // Spent (the redirect callback saved it) or not ours: nothing to do.
  if (!stateRow || new Date(stateRow.expires_at) < new Date()) return;

  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  const { data: existing } = await supabase
    .from('unipile_accounts')
    .select('access_token_encrypted')
    .eq('organization_id', stateRow.organization_id)
    .eq('unipile_account_id', account.id)
    .eq('api_version', 'v2')
    .maybeSingle();
  const key = existing
    ? { apiKey: await v2ApiKeyForAccount(existing, encryptionKey), encryptedKey: existing.access_token_encrypted }
    : await resolveOrgV2Key(supabase, stateRow.organization_id, encryptionKey);

  const saved = await saveV2Account(
    supabase, new UnipileV2Client({ apiKey: key.apiKey }), stateRow.organization_id, account, key.encryptedKey,
  );
  // The state stays: the redirect callback may still arrive and must find it.
  console.log(`[Unipile v2 Webhook] Saved ${account.id} (${saved.provider}) as ${saved.id} for org ${stateRow.organization_id}`);
}

/**
 * A message the account owner sent (from LinkedIn/Instagram directly, from ACA, or by a campaign).
 * Added to the existing inbox conversation for that chat so the thread shows both sides. Messages
 * ACA sent itself are already stored with the provider message id, so they are skipped; we wait a
 * few seconds first because ACA stores that id only after the send call returns. Chats with no
 * conversation yet are left alone: the next inbound reply creates it.
 */
async function recordOwnMessage(
  supabase: SupabaseClient,
  unipileAccountId: string,
  msg: Record<string, unknown>,
): Promise<void> {
  const chatId = str(msg.chat_id);
  const messageId = str(msg.id);
  const text = str(msg.text);
  if (!chatId || !messageId || !text) return;

  const { data: account } = await supabase
    .from('unipile_accounts')
    .select('id, organization_id')
    .eq('unipile_account_id', unipileAccountId)
    .eq('api_version', 'v2')
    .limit(1)
    .maybeSingle();
  if (!account) return;

  const { data: conversation } = await supabase
    .from('crm_conversations')
    .select('id, contact_id')
    .eq('organization_id', account.organization_id)
    .eq('external_conversation_id', chatId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!conversation) return;

  await new Promise((resolve) => setTimeout(resolve, 8000));

  const { data: sameId } = await supabase
    .from('crm_messages')
    .select('id')
    .eq('organization_id', account.organization_id)
    .eq('external_message_id', messageId)
    .limit(1);
  if (sameId && sameId.length > 0) return;

  // Sends that did not keep the provider id (campaign steps): match on the text instead.
  const { data: sameText } = await supabase
    .from('crm_messages')
    .select('id')
    .eq('conversation_id', conversation.id)
    .eq('direction', 'outbound')
    .eq('content', text)
    .gte('created_at', new Date(Date.now() - 30 * 60 * 1000).toISOString())
    .limit(1);
  if (sameText && sameText.length > 0) return;

  const sentAt = str(msg.timestamp) ?? new Date().toISOString();
  const { error } = await supabase.from('crm_messages').insert({
    organization_id: account.organization_id,
    conversation_id: conversation.id,
    contact_id: conversation.contact_id,
    direction: 'outbound',
    sender_type: 'user',
    content: text,
    content_type: 'text',
    external_message_id: messageId,
    external_thread_id: chatId,
    status: 'delivered',
    delivered_at: sentAt,
    metadata: { source: 'unipile_v2_webhook_own_send' },
  });
  if (error) {
    // 23505: another writer stored the same provider message id in the meantime.
    if (error.code !== '23505') console.error(`[Unipile v2 Webhook] Own message ${messageId} not saved:`, error.message);
    return;
  }
  console.log(`[Unipile v2 Webhook] Filed own message ${messageId} in conversation ${conversation.id}`);
}

/**
 * Best effort: a failed lookup must never stop the message from reaching the inbox. Skipped once
 * the sender's contact has an avatar, so a LinkedIn conversation costs one profile view, not one
 * per message.
 */
async function chatSender(
  supabase: SupabaseClient,
  unipileAccountId: string,
  provider: ChatUserProvider,
  chatId: string,
  userId: string | undefined,
): Promise<ChatUserSummary | null> {
  try {
    const { data: row } = await supabase
      .from('unipile_accounts')
      .select('id, organization_id, access_token_encrypted')
      .eq('unipile_account_id', unipileAccountId)
      .eq('api_version', 'v2')
      .limit(1)
      .maybeSingle();
    if (!row) return null;

    const channel = provider === 'LINKEDIN' ? 'linkedin' : 'instagram';
    const senderIds = [chatId, userId].filter((v): v is string => !!v);
    const { data: known } = await supabase
      .from('crm_contact_identities')
      .select('crm_contacts!inner(avatar_url)')
      .eq('organization_id', row.organization_id)
      .eq('channel', channel)
      .in('platform_user_id', senderIds)
      .not('crm_contacts.avatar_url', 'is', null)
      .limit(1);
    if (known && known.length > 0) return null;

    const apiKey = await v2ApiKeyForAccount(row, Deno.env.get('ENCRYPTION_KEY')!);
    return await fetchChatUser(new UnipileV2Client({ apiKey }), unipileAccountId, chatId, provider, userId);
  } catch (error) {
    console.warn(`[Unipile v2 Webhook] ${provider} sender lookup failed for chat ${chatId}:`, error instanceof Error ? error.message : error);
    return null;
  }
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

async function forwardToV1Handler(supabaseUrl: string, payload: Record<string, unknown>): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  for (const h of await unipileWebhookHeaders()) headers[h.key] = h.value;
  const res = await fetch(`${supabaseUrl}/functions/v1/unipile-webhook-handler`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`unipile-webhook-handler answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

async function setStatus(
  supabase: SupabaseClient,
  unipileAccountId: string,
  status: string,
  errorMessage: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('unipile_accounts')
    .update({ status, error_message: errorMessage, updated_at: new Date().toISOString() })
    .eq('unipile_account_id', unipileAccountId)
    .eq('api_version', 'v2')
    .neq('status', status);
  if (error) console.error(`[Unipile v2 Webhook] Status update for ${unipileAccountId} failed:`, error.message);
}

async function verifySignature(supabase: SupabaseClient, header: string | null, raw: string): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  const v0 = parts.v0;
  if (!Number.isFinite(t) || !v0) return false;
  if (Math.abs(Date.now() / 1000 - t) > MAX_SKEW_SECONDS) return false;

  const { data: endpoints } = await supabase.from('unipile_v2_webhook_endpoints').select('secret_encrypted');
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  for (const endpoint of endpoints ?? []) {
    const secret = await decryptApiKey(endpoint.secret_encrypted, encryptionKey);
    if (timingSafeEqual(await hmacHex(secret, `${parts.t}.${raw}`), v0)) return true;
  }
  return false;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function providerName(provider: string | undefined): string {
  return (provider ?? 'linkedin').toUpperCase();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
