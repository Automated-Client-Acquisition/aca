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
import { getPlatformUnipileV2ApiKey, UnipileV2Client } from '../_shared/unipile/index.ts';
import { type ChatUserProvider, type ChatUserSummary, fetchChatUser } from '../_shared/unipile/chat-user-v2.ts';
import {
  resolveOrgV2Key,
  ensureV2WebhookEndpoint,
  V2_WEBHOOK_EVENTS,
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
  created_at?: string;
  payload?: Record<string, unknown>;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const raw = await req.text();

  const endpoint = await verifySignature(supabase, req.headers.get('unipile-signature'), raw);
  if (!endpoint) {
    console.warn('[Unipile v2 Webhook] Rejected: bad or missing signature');
    return json({ error: 'Unauthorized' }, 401);
  }

  let event: V2Event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const work = Promise.allSettled([
    handleEvent(supabase, supabaseUrl, event, endpoint.organization_id).catch((error) => {
      console.error(`[Unipile v2 Webhook] ${event.type} ${event.id} failed:`, error);
    }),
    ensurePlatformEvents(supabase, supabaseUrl, endpoint),
  ]);
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(work);
  else await work;

  return json({ received: true, type: event.type ?? null });
});

async function handleEvent(supabase: SupabaseClient, supabaseUrl: string, event: V2Event, endpointOrg: string | null): Promise<void> {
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

    case 'message.receipt.read':
      await recordReadReceipt(supabase, accountId, event.payload ?? {}, endpointOrg);
      return;
    case 'account.status.degraded':
    case 'account.status.partial':
    case 'account.initial_sync.failed':
    case 'account.initial_sync.completed':
      await recordV2Health(supabase, accountId, event, endpointOrg);
      return;

    case 'relation.new': {
      const relation = event.payload ?? {};
      const user = (relation.user ?? {}) as Record<string, unknown>;
      const userId = user.id ?? relation.id;
      if (!userId) return;
      await forwardToV1Handler(supabaseUrl, {
        event: 'new_relation',
        id: event.id,
        account_id: accountId,
        v2_relation_created_at: event.created_at,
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
      await recordV2Health(supabase, accountId, event, endpointOrg);
      await setStatus(supabase, accountId, 'active', null);
      return;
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
    status: 'sent',
    metadata: { source: 'unipile_v2_webhook_own_send', sent_at: sentAt },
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

type SignedEndpoint = {
  organization_id: string | null;
  trigger_events: string[] | null;
};
let platformRegistrationAttempt = 0;
async function ensurePlatformEvents(supabase: SupabaseClient, supabaseUrl: string, endpoint: SignedEndpoint): Promise<void> {
  if (endpoint.organization_id !== null ||
      !V2_WEBHOOK_EVENTS.some(item => !(endpoint.trigger_events ?? []).includes(item)) ||
      Date.now() - platformRegistrationAttempt < 10 * 60 * 1000) return;
  platformRegistrationAttempt = Date.now();
  try {
    // A verified, previously stored platform endpoint triggered this. Ensure updates that endpoint.
    const result = await ensureV2WebhookEndpoint(supabase, new UnipileV2Client({ apiKey: getPlatformUnipileV2ApiKey() }), null, supabaseUrl);
    console.log(`[Unipile v2 Webhook] Platform event subscription reconciliation: ${result}`);
  } catch (error) {
    console.error('[Unipile v2 Webhook] Could not reconcile platform webhook events:', error instanceof Error ? error.message : 'unknown error');
  }
}

function eventTime(value: unknown): string | null {
  const ms = typeof value === 'string' ? Date.parse(value) : typeof value === 'number' && Number.isFinite(value)
    ? (value < 10_000_000_000 ? value * 1000 : value) : NaN;
  return Number.isFinite(ms) && ms > 0 && ms < Date.now() + 300_000 ? new Date(ms).toISOString() : null;
}

async function recordReadReceipt(supabase: SupabaseClient, accountId: string, payload: Record<string, unknown>, endpointOrg: string | null) {
  const chatId = str(payload.chat_id);
  const messageId = str(payload.message_id);
  const reader = str(payload.user_id);
  const readAt = eventTime(payload.timestamp);
  if (!chatId || !messageId || !reader || !readAt) return;

  let accountQuery = supabase.from('unipile_accounts').select('id, organization_id')
    .eq('unipile_account_id', accountId).eq('api_version', 'v2').in('provider', ['LINKEDIN','INSTAGRAM']);
  if (endpointOrg) accountQuery = accountQuery.eq('organization_id', endpointOrg);
  const { data: account, error: accountError } = await accountQuery.maybeSingle();
  if (accountError) throw accountError;
  if (!account) return;

  const [delivery, conversation] = await Promise.all([
    supabase.from('unipile_message_queue').select('lead_id')
      .eq('organization_id', account.organization_id).eq('account_id', account.id).eq('status', 'sent')
      .eq('chat_id', chatId).eq('message_id', messageId).eq('recipient_platform_id', reader).maybeSingle(),
    supabase.from('crm_conversations').select('id')
      .eq('organization_id', account.organization_id).eq('channel_account_id', account.id)
      .eq('external_conversation_id', chatId).eq('external_participant_id', reader).maybeSingle(),
  ]);
  if (delivery.error) throw delivery.error;
  if (conversation.error) throw conversation.error;

  if (delivery.data?.lead_id) {
    const { error } = await supabase.from('unipile_leads').update({ dm_read_at: readAt })
      .eq('organization_id', account.organization_id).eq('id', delivery.data.lead_id)
      .eq('sender_account_id', account.id).not('dm_sent_at', 'is', null).is('dm_read_at', null);
    if (error) throw error;
  }
  if (conversation.data?.id) {
    const { error } = await supabase.from('crm_messages').update({ status: 'read', read_at: readAt })
      .eq('organization_id', account.organization_id).eq('conversation_id', conversation.data.id)
      .eq('external_message_id', messageId).eq('direction', 'outbound')
      .in('status', ['sent', 'delivered', 'read']).is('read_at', null);
    if (error) throw error;
  }
}

type HealthEntry = { state: string; at: string; product: string | null };
type ProviderHealth = { availability?: HealthEntry; initial_sync?: HealthEntry };

function healthChange(previous: ProviderHealth, event: V2Event): ProviderHealth | null {
  const type = event.type ?? '';
  const sync = type.startsWith('account.initial_sync.');
  const field = sync ? 'initial_sync' : 'availability';
  const next = type.split('.').at(-1) ?? '';
  if (!(sync ? ['completed','failed'] : ['running','degraded','partial']).includes(next)) return null;
  const at = eventTime(event.payload?.timestamp) ?? eventTime(event.created_at);
  if (!at) return null;
  const old = previous[field];
  const product = str(event.payload?.product);
  if (old && Date.parse(old.at) >= Date.parse(at)) return null;
  // A product-specific recovery must not hide a different product's warning.
  if (!sync && next === 'running' && product && old && old.state !== 'running' && old.product !== product) return null;
  return { ...previous, [field]: { state: next, at, product } };
}

async function recordV2Health(supabase: SupabaseClient, accountId: string, event: V2Event, endpointOrg: string | null) {
  for (let i = 0; i < 3; i++) {
    let q = supabase.from('unipile_accounts').select('id, organization_id, metadata, updated_at')
      .eq('unipile_account_id', accountId).eq('api_version', 'v2');
    if (endpointOrg) q = q.eq('organization_id', endpointOrg);
    const { data: row, error } = await q.maybeSingle();
    if (error) throw error;
    if (!row) return;
    const metadata = (row.metadata ?? {}) as Record<string, unknown>;
    const previous = (metadata.v2_provider_health ?? {}) as ProviderHealth;
    if (event.type === 'account.status.running' && !previous.availability) return;
    const health = healthChange(previous, event);
    if (!health) return;
    const update = supabase.from('unipile_accounts')
      .update({ metadata: { ...metadata, v2_provider_health: health }, updated_at: new Date().toISOString() })
      .eq('id', row.id).eq('organization_id', row.organization_id);
    const { data: updated, error: writeError } = await (row.updated_at ? update.eq('updated_at', row.updated_at) : update.is('updated_at', null)).select('id').maybeSingle();
    if (writeError) throw writeError;
    if (updated) return;
  }
  console.warn('[Unipile v2 Webhook] Account health write could not be reconciled after concurrent updates');
}

async function verifySignature(supabase: SupabaseClient, header: string | null, raw: string): Promise<SignedEndpoint | null> {
  if (!header) return null;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  const v0 = parts.v0;
  if (!Number.isFinite(t) || !v0) return null;
  if (Math.abs(Date.now() / 1000 - t) > MAX_SKEW_SECONDS) return null;

  const { data: endpoints } = await supabase.from('unipile_v2_webhook_endpoints').select('secret_encrypted,organization_id,trigger_events');
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  for (const endpoint of endpoints ?? []) {
    const secret = await decryptApiKey(endpoint.secret_encrypted, encryptionKey);
    if (timingSafeEqual(await hmacHex(secret, `${parts.t}.${raw}`), v0)) {
      return { organization_id: endpoint.organization_id, trigger_events: endpoint.trigger_events };
    }
  }
  return null;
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
