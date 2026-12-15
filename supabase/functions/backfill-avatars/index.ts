/**
 * Backfill Avatars Edge Function
 *
 * Repairs sender (unipile_accounts) profile photos. LinkedIn photo links expire within weeks,
 * so a row whose avatar is missing or still points at LinkedIn's CDN gets a fresh photo from
 * Unipile, copied into our own storage (see _shared/sender-avatar.ts) so it never expires again.
 *
 * Service key only: it reads and writes every org's accounts.
 *
 * POST /backfill-avatars  { dry_run?: boolean, organization_id?: string }
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey, normalizeDsnUrl } from '../_shared/unipile-client.ts';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { resolveApiKey } from '../_shared/resolve-api-key.ts';
import { fetchV2OwnProfile, v2ApiKeyForAccount, v2PictureUrl } from '../_shared/unipile/v2-accounts.ts';
import { UnipileV2Client } from '../_shared/unipile/v2-client.ts';
import {
  isExpiredSignedAvatar,
  isStoredSenderAvatar,
  persistSenderAvatar,
  pickProfilePictureUrl,
} from '../_shared/sender-avatar.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

interface AccountRow {
  id: string;
  organization_id: string;
  unipile_account_id: string;
  provider: string;
  api_version: string | null;
  access_token_encrypted: string | null;
  dsn_url: string | null;
  avatar_url: string | null;
  username: string | null;
  display_name: string | null;
  metadata: Record<string, unknown> | null;
}

/** A fresh photo URL straight from Unipile, or null when it has none / the call fails. */
async function fetchFreshPictureUrl(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  account: AccountRow,
  encryptionKey: string,
): Promise<string | null> {
  if (account.api_version === 'v2') {
    // Only LinkedIn and Instagram accounts have a profile photo of their own.
    if (!['LINKEDIN', 'INSTAGRAM'].includes(account.provider)) return null;
    const apiKey = await v2ApiKeyForAccount(account, encryptionKey);
    const client = new UnipileV2Client({ apiKey });
    const v2Meta = account.metadata?.unipile_v2 as Record<string, unknown> | undefined;
    const ownUserId = typeof v2Meta?.user_id === 'string' ? v2Meta.user_id : null;
    const username = account.username || (account.provider === 'INSTAGRAM' ? account.display_name : null);
    return v2PictureUrl(await fetchV2OwnProfile(client, account.unipile_account_id, ownUserId, username));
  }

  const connParams = account.metadata?.connection_params as Record<string, unknown> | undefined;
  const imParams = connParams?.im as Record<string, unknown> | undefined;
  const identifier = imParams?.publicIdentifier || imParams?.id;
  if (!identifier) return null;

  // The org's current key, as the status sync uses: the copy on the row goes stale after a
  // key rotation.
  const orgKey = await resolveApiKey(supabase, account.organization_id, 'unipile');
  const encrypted = orgKey?.key_encrypted || account.access_token_encrypted;
  if (!encrypted) return null;
  const apiKey = await decryptApiKey(encrypted, encryptionKey);
  const dsnUrl = normalizeDsnUrl(orgKey?.key_encrypted ? orgKey.metadata?.dsn_url : account.dsn_url);
  const res = await fetch(
    `${dsnUrl}/api/v1/users/${encodeURIComponent(String(identifier))}?account_id=${account.unipile_account_id}`,
    { method: 'GET', headers: { 'X-API-KEY': apiKey, 'Accept': 'application/json' } },
  );
  if (!res.ok) throw new Error(`Unipile API returned ${res.status}`);
  return pickProfilePictureUrl(await res.json() as Record<string, unknown>);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  const body = await req.json().catch(() => ({})) as { dry_run?: boolean; organization_id?: string };

  try {
    let query = supabase
      .from('unipile_accounts')
      .select('id, organization_id, unipile_account_id, provider, api_version, access_token_encrypted, dsn_url, avatar_url, username, display_name, metadata')
      .eq('status', 'active');
    if (body.organization_id) query = query.eq('organization_id', body.organization_id);
    const { data, error } = await query;
    if (error) throw new Error(`Failed to query accounts: ${error.message}`);

    const accounts = ((data ?? []) as AccountRow[]).filter((a) => !isStoredSenderAvatar(a.avatar_url));
    const results: Array<{ id: string; outcome: string }> = [];

    for (const account of accounts) {
      try {
        let source: string | null = null;
        try {
          source = await fetchFreshPictureUrl(supabase, account, encryptionKey);
        } catch (e) {
          results.push({ id: account.id, outcome: `profile fetch failed: ${e instanceof Error ? e.message : e}` });
        }
        // No fresh photo: a still-valid stored link can be copied as is.
        if (!source && account.avatar_url && !isExpiredSignedAvatar(account.avatar_url)) source = account.avatar_url;
        if (!source) {
          results.push({ id: account.id, outcome: 'no photo available' });
          continue;
        }

        if (body.dry_run) {
          results.push({ id: account.id, outcome: 'would update' });
          continue;
        }
        const stored = await persistSenderAvatar(supabase, account.organization_id, account.unipile_account_id, source);
        if (!stored || !isStoredSenderAvatar(stored)) {
          results.push({ id: account.id, outcome: 'copy to storage failed' });
          continue;
        }
        const { error: updateError } = await supabase
          .from('unipile_accounts')
          .update({ avatar_url: stored })
          .eq('id', account.id);
        results.push({ id: account.id, outcome: updateError ? `db update failed: ${updateError.message}` : 'updated' });
      } catch (e) {
        results.push({ id: account.id, outcome: `error: ${e instanceof Error ? e.message : e}` });
      }
    }

    const updated = results.filter((r) => r.outcome === 'updated').length;
    console.log(`[Backfill Avatars] ${accounts.length} candidates, ${updated} updated`);
    return json({ success: true, candidates: accounts.length, updated, results });
  } catch (error) {
    console.error('[Backfill Avatars] Error:', error);
    return json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});
