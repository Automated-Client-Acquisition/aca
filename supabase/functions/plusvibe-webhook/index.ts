/**
 * PlusVibe webhook receiver: POST /functions/v1/plusvibe-webhook/<webhook_token>
 *
 * PlusVibe can't send a Supabase JWT (verify_jwt = false). Each request is
 * authenticated by:
 *   1. the per-connection random token in the URL (finds the connection), and
 *   2. the `Signature` header = hex(HMAC-SHA256(connection secret, raw body)).
 *
 * Every event is stored once in plusvibe_webhook_events, keyed by PlusVibe's
 * event_id (X-Event-Id), so retries are acknowledged without reprocessing.
 * The event is then processed in the background (_shared/plusvibe-events.ts)
 * and its row marked processed / ignored / failed.
 *
 * POST /functions/v1/plusvibe-webhook/replay (service-role key only) processes
 * stored events that are still 'received' or 'failed' (fewer than 5 attempts),
 * oldest first. Body: { limit?: number (default 50, max 200), connectionId?: uuid }.
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { verifyPlusVibeSignature } from '../_shared/plusvibe-client.ts';
import { processPlusVibeEvent, type PlusVibeConnectionRow } from '../_shared/plusvibe-events.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';

const MAX_ATTEMPTS = 5;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: { waitUntil(p: Promise<any>): void } | undefined;

async function processStoredEvent(
  supabase: SupabaseClient,
  conn: PlusVibeConnectionRow,
  event: { event_id: string; webhook_event: string; payload: Record<string, unknown>; received_at: string; attempts: number },
): Promise<string> {
  await supabase
    .from('plusvibe_webhook_events')
    .update({ attempts: event.attempts + 1 })
    .eq('event_id', event.event_id);
  try {
    const outcome = await processPlusVibeEvent(supabase, conn, event.webhook_event, event.payload, event.received_at);
    await supabase.from('plusvibe_webhook_events').update({
      status: outcome.status,
      error_message: outcome.note ?? null,
      processed_at: new Date().toISOString(),
    }).eq('event_id', event.event_id);
    return outcome.status;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[plusvibe-webhook] processing failed', event.event_id, event.webhook_event, message);
    await supabase.from('plusvibe_webhook_events').update({
      status: 'failed',
      error_message: message.slice(0, 1000),
    }).eq('event_id', event.event_id);
    return 'failed';
  }
}

async function replay(req: Request, supabase: SupabaseClient): Promise<Response> {
  if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
  const body = await req.json().catch(() => ({})) as { limit?: number; connectionId?: string };
  const limit = Math.min(Math.max(Number(body.limit) || 50, 1), 200);

  let q = supabase
    .from('plusvibe_webhook_events')
    .select('event_id, connection_id, webhook_event, payload, received_at, attempts')
    .in('status', ['received', 'failed'])
    .lt('attempts', MAX_ATTEMPTS)
    .order('received_at', { ascending: true })
    .limit(limit);
  if (body.connectionId) q = q.eq('connection_id', body.connectionId);
  const { data: events, error } = await q;
  if (error) return json({ error: error.message }, 500);

  const connIds = [...new Set((events ?? []).map((e) => e.connection_id).filter(Boolean))];
  const { data: conns } = connIds.length
    ? await supabase.from('email_tool_connections').select('id, organization_id, external_workspace_id').in('id', connIds)
    : { data: [] };
  const byId = new Map((conns ?? []).map((c) => [c.id, c as PlusVibeConnectionRow]));

  const counts: Record<string, number> = {};
  for (const e of events ?? []) {
    const conn = byId.get(e.connection_id);
    if (!conn) continue;
    const status = await processStoredEvent(supabase, conn, e);
    counts[status] = (counts[status] ?? 0) + 1;
  }
  return json({ ok: true, considered: events?.length ?? 0, ...counts });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';

  if (token === 'replay') return await replay(req, supabase);
  if (!/^[a-f0-9]{32,128}$/.test(token)) return json({ error: 'Not found' }, 404);

  const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
  if (!encryptionKey) return json({ error: 'Server misconfigured' }, 500);

  const { data: connection } = await supabase
    .from('email_tool_connections')
    .select('id, organization_id, webhook_secret_encrypted, external_workspace_id')
    .eq('webhook_token', token)
    .eq('tool_type', 'plusvibe')
    .maybeSingle();
  if (!connection?.webhook_secret_encrypted) return json({ error: 'Not found' }, 404);

  // Hash the body exactly as received, before any parsing.
  const rawBody = await req.text();

  let secret: string;
  try {
    secret = await decryptApiKey(connection.webhook_secret_encrypted, encryptionKey);
  } catch {
    console.error('[plusvibe-webhook] cannot decrypt secret for connection', connection.id);
    return json({ error: 'Server misconfigured' }, 500);
  }
  if (!(await verifyPlusVibeSignature(secret, rawBody, req.headers.get('Signature')))) {
    console.warn('[plusvibe-webhook] bad signature for connection', connection.id);
    return json({ error: 'Invalid signature' }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  // Header first: a lead variable named event_id would shadow the body field.
  const eventId = req.headers.get('X-Event-Id') || (typeof payload.event_id === 'string' ? payload.event_id : '');
  const webhookEvent = typeof payload.webhook_event === 'string' ? payload.webhook_event : 'UNKNOWN';
  if (!eventId) {
    console.warn('[plusvibe-webhook] event without event_id', webhookEvent);
    return json({ error: 'Missing event id' }, 400);
  }

  if (payload.workspace_id && connection.external_workspace_id && payload.workspace_id !== connection.external_workspace_id) {
    console.warn('[plusvibe-webhook] workspace mismatch', connection.id, payload.workspace_id);
    return json({ ok: true, ignored: 'workspace mismatch' });
  }

  const receivedAt = new Date().toISOString();
  const { error: insertError } = await supabase.from('plusvibe_webhook_events').insert({
    event_id: eventId,
    connection_id: connection.id,
    organization_id: connection.organization_id,
    webhook_event: webhookEvent,
    payload,
    received_at: receivedAt,
  });

  if (insertError) {
    if (insertError.code === '23505') return json({ ok: true, duplicate: true });
    console.error('[plusvibe-webhook] insert failed', insertError.message);
    return json({ error: 'Could not store event' }, 500); // PlusVibe will retry
  }

  await supabase
    .from('email_tool_connections')
    .update({ webhook_last_received_at: receivedAt })
    .eq('id', connection.id);

  // Acknowledge now; process in the background. A failure stays in the table
  // as 'failed' and is retried by /replay.
  const work = processStoredEvent(supabase, connection as PlusVibeConnectionRow, {
    event_id: eventId,
    webhook_event: webhookEvent,
    payload,
    received_at: receivedAt,
    attempts: 0,
  });
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(work);
  else await work;

  return json({ ok: true });
});
