// Match the pinned SDK used by the shared workspace authorization helper.
// deno-lint-ignore no-import-prefix
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-aca-webhook-secret, idempotency-key',
  'Access-Control-Expose-Headers': 'Retry-After',
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const secretFormat = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();

class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(status === 429 ? { 'Retry-After': '60' } : {}),
    },
  });
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hash(secret: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(secret))));
}

async function readJsonBody(req: Request, limit: number) {
  const mediaType = req.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json' && !mediaType?.endsWith('+json')) {
    throw new RequestError('Set Content-Type to application/json.', 415);
  }
  const tooLarge = () => new RequestError(`The JSON body can be at most ${limit / 1024} KB.`, 413);
  if (Number(req.headers.get('content-length')) > limit) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new RequestError('Send a JSON body.', 400);
  const bytes = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > limit) {
        void reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('Send a valid UTF-8 JSON body.', 400);
  } finally {
    reader.releaseLock();
  }
}

function rpcError(error: { code: string; message: string }) {
  if (/^PT(400|401|404|409|413|422|429)$/.test(error.code)) {
    return new RequestError(error.message, Number(error.code.slice(2)));
  }
  console.error('table-webhook database request failed', error.code);
  return new RequestError('Unable to process the webhook request.', 500);
}

async function deliver(req: Request, db: SupabaseClient, tableId: string) {
  const secret = req.headers.get('x-aca-webhook-secret') ?? '';
  if (!uuid.test(tableId) || !secretFormat.test(secret)) {
    throw new RequestError('Invalid webhook or secret.', 401);
  }
  const idempotencyKey = req.headers.get('idempotency-key');
  if (idempotencyKey !== null && (idempotencyKey.length === 0 || idempotencyKey.length > 250)) {
    throw new RequestError('Idempotency-Key must contain 1 to 250 characters.', 400);
  }
  const body = await readJsonBody(req, 64 * 1024);
  const { data, error } = await db.rpc('deliver_table_webhook', {
    p_list_id: tableId,
    p_secret_hash: await hash(secret),
    p_body: body,
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw rpcError(error);
  return json({ row_id: data.row_id }, data.created ? 201 : 200);
}

async function manage(req: Request, db: SupabaseClient, baseUrl: string) {
  const raw = await readJsonBody(req, 4 * 1024);
  const body = JSON.parse(raw);
  const { action, organization_id: orgId, list_id: tableId } = body ?? {};
  if (
    !['status', 'enable', 'rotate', 'disable'].includes(action) ||
    typeof orgId !== 'string' || !uuid.test(orgId) ||
    typeof tableId !== 'string' || !uuid.test(tableId)
  ) {
    throw new RequestError('A webhook action, organization ID and table ID are required.', 400);
  }
  await assertOrgAccess(req, db, orgId);
  const secret = action === 'enable' || action === 'rotate'
    ? hex(crypto.getRandomValues(new Uint8Array(32)))
    : undefined;
  const { data, error } = await db.rpc('manage_table_webhook', {
    p_list_id: tableId,
    p_organization_id: orgId,
    p_action: action,
    p_new_secret_hash: secret ? await hash(secret) : null,
  });
  if (error) throw rpcError(error);

  const url = new URL('/functions/v1/table-webhook', baseUrl);
  url.searchParams.set('table_id', tableId);
  return json({
    enabled: data.enabled,
    last_received_at: data.last_received_at,
    url: url.toString(),
    ...(data.secret_created ? { secret } : {}),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST for table webhooks.' }, 405);
  try {
    const baseUrl = Deno.env.get('SUPABASE_URL')!;
    const db = createClient(baseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const tableId = new URL(req.url).searchParams.get('table_id');
    return tableId === null ? await manage(req, db, baseUrl) : await deliver(req, db, tableId);
  } catch (error) {
    if (error instanceof AuthError) return unauthorized(error, corsHeaders);
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: 'Send a valid JSON object.' }, 400);
    console.error('table-webhook request failed');
    return json({ error: 'Unable to process the webhook request.' }, 500);
  }
});
