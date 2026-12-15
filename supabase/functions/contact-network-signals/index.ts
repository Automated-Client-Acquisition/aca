import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';
import { authenticateRequest, AuthError } from '../_shared/cli-auth.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { deriveRecipientKey, readRelease } from './projection.ts';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const headers = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const unavailable = () => json({ status: 'unavailable', items: [] });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (isServiceRoleRequest(req)) return json({ error: 'User authentication required' }, 401);
  let input;
  try {
    const raw = await req.text();
    if (raw.length > 3000) return json({ error: 'Invalid request' }, 400);
    input = JSON.parse(raw);
  } catch { return json({ error: 'Invalid request' }, 400); }
  const org = input?.organizationId;
  const ids = input?.contactIds;
  if (typeof org !== 'string' || !UUID.test(org) || !Array.isArray(ids) || !ids.length || ids.length > 25 ||
      !ids.every((id: unknown) => typeof id === 'string' && UUID.test(id)) ||
      Object.keys(input).some((k) => k !== 'organizationId' && k !== 'contactIds')) {
    return json({ error: 'Choose up to 25 CRM contacts' }, 400);
  }
  if (Deno.env.get('ACA_RECIPIENT_NETWORK_ENABLED') !== 'true') return json({ status: 'disabled', items: [] });
  const secret = Deno.env.get('ACA_RECIPIENT_NETWORK_HMAC_V1');
  if (!secret) return unavailable();

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const caller = await authenticateRequest(req, admin);
    if (caller.auth_method !== 'jwt') return json({ error: 'User authentication required' }, 401);
    const { data: membership, error: memberError } = await admin.from('organization_members')
      .select('id').eq('organization_id', org).eq('user_id', caller.user_id).maybeSingle();
    if (memberError) return unavailable();
    if (!membership) return unavailable();
    const { data: budget, error: budgetError } = await admin.rpc('check_api_rate_limit', {
      p_key: 'platform-recipient-signals:v1:org:' + org, p_limit: 24, p_window_seconds: 3600,
    });
    if (budgetError || budget?.[0]?.allowed !== true) return unavailable();

    const userDb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization')! } },
    });
    const { data: contacts, error } = await userDb.from('crm_contacts')
      .select('id,primary_email').eq('organization_id', org).in('id', [...new Set<string>(ids)]);
    if (error || !contacts?.length) return unavailable();
    const keys = new Map<string, string[]>();
    for (const contact of contacts) {
      const key = await deriveRecipientKey(secret, contact.primary_email);
      if (key) keys.set(key, [...(keys.get(key) ?? []), contact.id]);
    }
    if (!keys.size) return unavailable();
    const response = await admin.rpc('read_platform_recipient_releases', { p_org_id: org, p_recipient_keys: [...keys.keys()] });
    if (response.error || !Array.isArray(response.data)) return unavailable();
    const items = [];
    for (const row of response.data) {
      if (!row || typeof row.recipientKey !== 'string') continue;
      const projection = readRelease(row);
      if (!projection) continue;
      for (const contactId of keys.get(row.recipientKey) ?? []) items.push({ contactId, ...projection });
    }
    return items.length ? json({ status: 'available', items }) : unavailable();
  } catch (e) {
    if (e instanceof AuthError && e.status === 401) return json({ error: 'User authentication required' }, 401);
    return unavailable();
  }
});
