/**
 * Meta Ads, read-only (creative strategist phase 2, tasks/creative-strategist-spec.md).
 *
 * Customers connect through ACA's Meta app. The backend also supports existing
 * System User token and custom Meta app connections.
 *
 * The sync reads ad-level daily insights for the enabled ad accounts (last 7
 * days, 90 on the first run), keeps the ads and their metrics, and links each ad
 * to its brief from the codes in the ad name ("B-0142 | A-001-H3 | ugc").
 * ACA never creates, edits or pauses ads.
 *
 * Used by api-creative (connect, accounts, ads, sync now) and meta-ads (OAuth
 * callback, 6-hourly cron). Pure helpers are exported for meta-ads_test.ts.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey, encryptApiKey } from './unipile-client.ts';
import { APP_URL, PUBLIC_SITE_URL } from './site-config.ts';
import { parseAdName } from './creative-strategy.ts';

export const GRAPH_VERSION = 'v27.0';
const MANAGED_OAUTH_PREFIX = 'meta-ads:';

const OPERATION_SCOPES = {
  campaigns: ['ads_read', 'ads_management', 'pages_manage_ads', 'pages_show_list', 'pages_read_engagement'],
  leads: ['leads_retrieval', 'ads_read', 'ads_management', 'business_management', 'pages_manage_ads', 'pages_show_list', 'pages_read_engagement'],
  comments: ['pages_manage_engagement', 'pages_read_user_content', 'pages_show_list', 'pages_read_engagement'],
} as const;

export type MetaOperation = keyof typeof OPERATION_SCOPES;
type ManagedCapability = 'reporting' | MetaOperation;

export function isMetaOperation(value: unknown): value is MetaOperation {
  return typeof value === 'string' && Object.hasOwn(OPERATION_SCOPES, value);
}

function activeConnection(conn: { token_expires_at?: string | null } | null) {
  return !!conn && (!conn.token_expires_at || Date.parse(conn.token_expires_at) > Date.now());
}

async function managedOperationConfig(supabase: SupabaseClient, orgId: string, operation: MetaOperation) {
  const { data } = await supabase.rpc('get_managed_meta_operation_config', { p_organization_id: orgId, p_capability: operation });
  if (!data || !/^\d+$/.test(data.app_id) || !/^\d+$/.test(data.config_id) ||
      typeof data.app_secret !== 'string' || !data.app_secret) return null;
  return { appId: String(data.app_id), secret: data.app_secret, configId: String(data.config_id) };
}

async function managedOAuthConfig(supabase: SupabaseClient, orgId: string) {
  const pilotOrg = Deno.env.get('META_ADS_PILOT_ORG_ID')?.trim();
  if (pilotOrg && pilotOrg !== orgId) return null;
  const appId = Deno.env.get('META_ADS_APP_ID')?.trim();
  const configId = Deno.env.get('META_ADS_LOGIN_CONFIG_ID')?.trim();
  const suppliedSecret = Deno.env.get('META_ADS_APP_SECRET')?.trim();
  if (appId && configId && /^\d+$/.test(appId) && /^\d+$/.test(configId)) {
    if (suppliedSecret) return { appId, secret: suppliedSecret, configId };
    const { data: secret, error } = await supabase.rpc('get_managed_meta_ads_app_secret', { p_app_id: appId });
    if (!error && typeof secret === 'string' && secret) return { appId, secret, configId };
    return null;
  }

  const { data, error } = await supabase.rpc('get_managed_meta_ads_config', { p_organization_id: orgId });
  if (error || !data || !/^\d+$/.test(data.app_id) || !/^\d+$/.test(data.config_id) ||
      typeof data.app_secret !== 'string' || !data.app_secret) return null;
  return { appId: String(data.app_id), secret: data.app_secret, configId: String(data.config_id) };
}

const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const FIRST_SYNC_DAYS = 90;
const RESYNC_DAYS = 7;
const MAX_PAGES = 40;

export class MetaError extends Error {
  /** auth: token invalid or expired. rate_limit: back off. permission: missing ads_read or account access. */
  constructor(message: string, public kind: 'auth' | 'rate_limit' | 'permission' | 'input' | 'other' = 'other', public status = 400) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Meta error payload → MetaError with a kind the caller can act on. */
export function classifyGraphError(body: any, httpStatus: number): MetaError {
  const e = body?.error ?? {};
  const code = Number(e.code);
  const sub = Number(e.error_subcode);
  const msg = String(e.error_user_msg || e.message || `Meta API error (${httpStatus})`);
  if (code === 190 || code === 102 || sub === 463 || sub === 467) return new MetaError(`Meta token is invalid or expired: ${msg}`, 'auth', 401);
  if ([4, 17, 32, 613].includes(code) || (code >= 80000 && code <= 80014)) return new MetaError(`Meta rate limit: ${msg}`, 'rate_limit', 429);
  if (code === 10 || (code >= 200 && code <= 299) || code === 275) return new MetaError(`Meta permission missing: ${msg}`, 'permission', 403);
  if (code === 100) return new MetaError(`Meta rejected the request: ${msg}`, 'input', 400);
  return new MetaError(msg, 'other', httpStatus >= 400 ? httpStatus : 502);
}

/** "123", "act_123" → "act_123". */
export function normalizeAccountId(id: unknown): string {
  const v = String(id ?? '').trim();
  if (!/^(act_)?\d{3,25}$/.test(v)) throw new MetaError(`"${v}" is not a Meta ad account id (act_<digits>)`, 'input');
  return v.startsWith('act_') ? v : `act_${v}`;
}

const CANONICAL: Record<string, string[]> = {
  purchase: ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase'],
  lead: ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead', 'onsite_web_lead'],
  complete_registration: ['omni_complete_registration', 'complete_registration', 'offsite_conversion.fb_pixel_complete_registration'],
};

/**
 * Meta's [{ action_type, value }] → { action_type: number } plus canonical keys
 * (purchase, lead, complete_registration). Meta reports the same conversion under
 * several overlapping types (omni_, offsite_, onsite_), so a canonical key takes the
 * first one present instead of summing them.
 */
export function actionsMap(list: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(list)) return out;
  for (const a of list) {
    const t = a?.action_type;
    const v = Number(a?.value);
    if (typeof t === 'string' && Number.isFinite(v)) out[t] = (out[t] ?? 0) + v;
  }
  for (const [key, types] of Object.entries(CANONICAL)) {
    const hit = types.find((t) => out[t] !== undefined);
    if (hit !== undefined) out[key] = out[hit];
  }
  return out;
}

export interface DailyRow {
  external_ad_id: string;
  ad_name: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  adset_id: string | null;
  adset_name: string | null;
  date: string;
  impressions: number;
  reach: number;
  spend: number;
  link_clicks: number;
  video_3s_views: number;
  thruplays: number;
  actions: Record<string, number>;
  action_values: Record<string, number>;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** One row of /insights?level=ad&time_increment=1 → a daily metrics row. */
export function insightToDaily(row: any): DailyRow {
  const actions = actionsMap(row.actions);
  const thru = actionsMap(row.video_thruplay_watched_actions);
  return {
    external_ad_id: String(row.ad_id),
    ad_name: row.ad_name ?? null,
    campaign_id: row.campaign_id ?? null,
    campaign_name: row.campaign_name ?? null,
    adset_id: row.adset_id ?? null,
    adset_name: row.adset_name ?? null,
    date: String(row.date_start),
    impressions: num(row.impressions),
    reach: num(row.reach),
    spend: num(row.spend),
    link_clicks: num(row.inline_link_clicks),
    // Meta's "3-second video plays" is the video_view action.
    video_3s_views: actions.video_view ?? 0,
    thruplays: thru.video_view ?? Object.values(thru).reduce((a, b) => a + b, 0),
    actions,
    action_values: actionsMap(row.action_values),
  };
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The window to sync: 90 days back on an account's first sync, 7 after. */
export function syncWindow(lastSyncedAt: string | null, now = new Date()): { since: string; until: string } {
  const days = lastSyncedAt ? RESYNC_DAYS : FIRST_SYNC_DAYS;
  return { since: isoDate(new Date(now.getTime() - days * 86400_000)), until: isoDate(now) };
}

// ---------------------------------------------------------------------------
// Graph client
// ---------------------------------------------------------------------------

type Fetch = typeof fetch;

export async function graphGet(path: string, token: string, params: Record<string, string> = {}, f: Fetch = fetch): Promise<any> {
  const url = path.startsWith('https://') ? new URL(path) : new URL(`${GRAPH}/${path.replace(/^\//, '')}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (token && !url.searchParams.has('access_token')) url.searchParams.set('access_token', token);
  const res = await f(url.toString());
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.error) throw classifyGraphError(body, res.status);
  return body;
}

/** Follow paging.next until done (or MAX_PAGES). */
export async function graphAll(path: string, token: string, params: Record<string, string>, f: Fetch = fetch): Promise<any[]> {
  const out: any[] = [];
  let page = await graphGet(path, token, params, f);
  for (let i = 0; i < MAX_PAGES; i++) {
    out.push(...(page.data ?? []));
    const next = page.paging?.next;
    if (!next) break;
    page = await graphGet(next, token, {}, f);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Connection storage
// ---------------------------------------------------------------------------

function encKey(): string {
  const k = Deno.env.get('ENCRYPTION_KEY');
  if (!k) throw new MetaError('ENCRYPTION_KEY not configured', 'other', 500);
  return k;
}

async function getConnection(supabase: SupabaseClient, orgId: string) {
  const { data, error } = await supabase.from('ad_connections').select('*').eq('organization_id', orgId).eq('platform', 'meta').maybeSingle();
  if (error) throw new MetaError(error.message, 'other', 500);
  return data;
}

async function tokenOf(conn: any): Promise<string> {
  if (!conn?.access_token_encrypted) throw new MetaError('Meta Ads is not connected', 'auth', 409);
  return decryptApiKey(conn.access_token_encrypted, encKey());
}

/** Public view of the connection: never the token or secret. */
function publicConnection(conn: any) {
  if (!conn) return null;
  return {
    id: conn.id, auth_method: conn.auth_method, status: conn.status, app_id: conn.app_id,
    user: conn.external_user_name, scopes: conn.scopes, token_expires_at: conn.token_expires_at,
    last_synced_at: conn.last_synced_at, last_error: conn.last_error, connected_at: conn.created_at,
  };
}

/**
 * Where Facebook sends the browser back: the app's own domain, proxied to the meta-ads
 * function by a Vercel rewrite (vercel.json "/oauth/meta/callback"). Facebook shows this
 * to the person connecting, and it must match the one registered in their Meta app.
 */
export function oauthRedirectUri(): string {
  return `${APP_URL}/oauth/meta/callback`;
}

/** Ad accounts the token can see → ad_accounts rows (new ones disabled unless it's the only one). */
async function refreshAccounts(supabase: SupabaseClient, orgId: string, connId: string, token: string, enable: string[] = [], f: Fetch = fetch) {
  const accounts = await graphAll('me/adaccounts', token, { fields: 'id,name,currency,timezone_name,account_status', limit: '200' }, f);
  if (!accounts.length) throw new MetaError('This token sees no ad accounts. Give the System User (or your Facebook user) access to the ad account in Business Settings → Ad accounts.', 'permission', 403);
  const { data: existing } = await supabase.from('ad_accounts').select('external_id, enabled').eq('organization_id', orgId).eq('platform', 'meta');
  const was = new Map((existing ?? []).map((a: any) => [a.external_id, a.enabled]));
  const want = new Set(enable.map(normalizeAccountId));
  const rows = accounts.map((a: any) => ({
    organization_id: orgId, connection_id: connId, platform: 'meta', external_id: a.id, name: a.name ?? null,
    currency: a.currency ?? null, timezone_name: a.timezone_name ?? null, account_status: a.account_status ?? null,
    enabled: want.size ? want.has(a.id) : (was.get(a.id) ?? accounts.length === 1),
  }));
  const { error } = await supabase.from('ad_accounts').upsert(rows, { onConflict: 'organization_id,platform,external_id' });
  if (error) throw new MetaError(error.message, 'other', 500);
  return rows.length;
}

/** Who the token belongs to and whether it carries ads_read. */
async function inspectToken(token: string, f: Fetch = fetch) {
  const me = await graphGet('me', token, { fields: 'id,name' }, f);
  let scopes: string[] = [];
  try {
    const perms = await graphGet('me/permissions', token, {}, f);
    scopes = (perms.data ?? []).filter((p: any) => p.status === 'granted').map((p: any) => p.permission);
  } catch {
    // System User tokens can't always list permissions; the ad account call below is the real test.
  }
  if (scopes.length && !scopes.includes('ads_read') && !scopes.includes('ads_management')) {
    throw new MetaError('The token is missing the ads_read permission. Regenerate it with ads_read ticked.', 'permission', 403);
  }
  return { id: String(me.id), name: String(me.name ?? ''), scopes };
}

// ---------------------------------------------------------------------------
// Operations (org-scoped; the caller checks the user may manage the org)
// ---------------------------------------------------------------------------

export async function getStatus(supabase: SupabaseClient, orgId: string) {
  const conn = await getConnection(supabase, orgId);
  const { data: accounts } = await supabase.from('ad_accounts').select('id, external_id, name, currency, timezone_name, account_status, enabled, last_synced_at, sync_error').eq('organization_id', orgId).eq('platform', 'meta').order('name');
  const { count: adCount } = await supabase.from('ads').select('id', { count: 'exact', head: true }).eq('organization_id', orgId);
  return {
    connected: !!conn && conn.status !== 'pending',
    connection: publicConnection(conn),
    accounts: accounts ?? [],
    ads_seen: adCount ?? 0,
    managed_oauth_available: Boolean(await managedOAuthConfig(supabase, orgId)),
    oauth_redirect_uri: oauthRedirectUri(),
    setup: {
      token: 'Meta Business Settings → Users → System users → Add (Employee) → Assign assets: your ad account (View performance) → Generate new token with ads_read. Paste it here; it does not expire.',
      oauth: `Create a Meta app (type Business) at developers.facebook.com, add Facebook Login for Business, set the Valid OAuth Redirect URI to ${oauthRedirectUri()}, then enter the app id and secret here and continue with Facebook.`,
    },
  };
}

export async function connectWithToken(supabase: SupabaseClient, orgId: string, input: { token?: unknown; ad_account_ids?: unknown }, userId: string | null, f: Fetch = fetch) {
  const token = String(input.token ?? '').trim();
  if (token.length < 40) throw new MetaError('Paste the full access token (it starts with "EAA")', 'input');
  const who = await inspectToken(token, f);
  const enc = await encryptApiKey(token, encKey());
  const { data: conn, error } = await supabase.from('ad_connections').upsert({
    organization_id: orgId, platform: 'meta', auth_method: 'token', access_token_encrypted: enc,
    app_id: null, app_secret_encrypted: null, token_expires_at: null,
    external_user_id: who.id, external_user_name: who.name, scopes: who.scopes,
    status: 'active', last_error: null, connected_by: userId,
  }, { onConflict: 'organization_id,platform' }).select('id').single();
  if (error) throw new MetaError(error.message, 'other', 500);
  const ids = Array.isArray(input.ad_account_ids) ? input.ad_account_ids.map(String) : [];
  await refreshAccounts(supabase, orgId, conn.id, token, ids, f);
  return getStatus(supabase, orgId);
}

/** Step 1 of OAuth: keep the org's app id + secret, return the Facebook login URL. */
export async function startOAuth(supabase: SupabaseClient, orgId: string, input: { app_id?: unknown; app_secret?: unknown; return_url?: unknown }, userId: string | null) {
  const appId = String(input.app_id ?? '').trim();
  const existing = await getConnection(supabase, orgId);
  const secretIn = String(input.app_secret ?? '').trim();
  if (!/^\d{5,25}$/.test(appId)) throw new MetaError('app_id is the numeric Meta App ID', 'input');
  if (!secretIn && !(existing?.app_id === appId && existing?.app_secret_encrypted)) throw new MetaError('app_secret is required', 'input');
  const secretEnc = secretIn ? await encryptApiKey(secretIn, encKey()) : existing!.app_secret_encrypted;
  const row: Record<string, unknown> = {
    organization_id: orgId, platform: 'meta', auth_method: 'oauth', app_id: appId, app_secret_encrypted: secretEnc, connected_by: userId,
  };
  // A working token connection stays usable until the OAuth flow completes.
  if (!existing || existing.status !== 'active') Object.assign(row, { status: 'pending', last_error: null });
  const { error } = await supabase.from('ad_connections').upsert(row, { onConflict: 'organization_id,platform' });
  if (error) throw new MetaError(error.message, 'other', 500);

  const state = crypto.randomUUID();
  const returnUrl = typeof input.return_url === 'string' && /^https?:\/\//.test(input.return_url) ? input.return_url : `${APP_URL}/strategy?tab=paid`;
  const { error: stErr } = await supabase.from('oauth_states').insert({
    state, organization_id: orgId, app_url: returnUrl, expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
  });
  if (stErr) throw new MetaError(stErr.message, 'other', 500);
  const url = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set('client_id', appId);
  url.searchParams.set('redirect_uri', oauthRedirectUri());
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'ads_read,business_management');
  url.searchParams.set('response_type', 'code');
  return { url: url.toString(), redirect_uri: oauthRedirectUri() };
}

export async function metaOperationsStatus(supabase: SupabaseClient, orgId: string) {
  const [ad, pages, campaignsConfig, leadsConfig, commentsConfig] = await Promise.all([
    getConnection(supabase, orgId),
    supabase.from('meta_page_connections').select('capability,token_expires_at').eq('organization_id', orgId),
    managedOperationConfig(supabase, orgId, 'campaigns'),
    managedOperationConfig(supabase, orgId, 'leads'),
    managedOperationConfig(supabase, orgId, 'comments'),
  ]);
  if (pages.error) throw new MetaError('Could not load Facebook connections.', 'other', 500);
  return {
    campaigns: {
      available: !!campaignsConfig,
      connected: !!campaignsConfig && ad?.status === 'active' && activeConnection(ad) &&
        OPERATION_SCOPES.campaigns.every((scope) => ad.scopes?.includes(scope)),
    },
    leads: { available: !!leadsConfig, connected: !!leadsConfig && activeConnection(pages.data?.find((row) => row.capability === 'leads') ?? null) },
    comments: { available: !!commentsConfig, connected: !!commentsConfig && activeConnection(pages.data?.find((row) => row.capability === 'comments') ?? null) },
  };
}

async function operationToken(supabase: SupabaseClient, orgId: string, operation: MetaOperation) {
  if (!await managedOperationConfig(supabase, orgId, operation)) {
    throw new MetaError('This Meta connection is currently unavailable.', 'permission', 403);
  }
  if (operation === 'campaigns') {
    const ad = await getConnection(supabase, orgId);
    if (!activeConnection(ad) || ad?.status !== 'active' ||
        !OPERATION_SCOPES.campaigns.every((scope) => ad.scopes?.includes(scope))) {
      throw new MetaError('Connect campaign management with Facebook first.', 'auth', 409);
    }
    return tokenOf(ad);
  }
  const { data, error } = await supabase.from('meta_page_connections').select('access_token_encrypted,token_expires_at')
    .eq('organization_id', orgId).eq('capability', operation).maybeSingle();
  if (error) throw new MetaError('Could not read the Facebook connection.', 'other', 500);
  if (!activeConnection(data)) throw new MetaError('Connect your Facebook Pages to continue.', 'auth', 409);
  return tokenOf(data);
}

export async function metaCampaignAccess(supabase: SupabaseClient, orgId: string, accountId: unknown) {
  if (typeof accountId !== 'string' || !/^(?:act_)?[0-9]{3,25}$/.test(accountId)) {
    throw new MetaError('Choose a Meta ad account.', 'input');
  }
  const id = normalizeAccountId(accountId);
  const token = await operationToken(supabase, orgId, 'campaigns');
  const { data, error } = await supabase.from('ad_accounts').select('id').eq('organization_id', orgId)
    .eq('platform', 'meta').eq('external_id', id).maybeSingle();
  if (error) throw new MetaError('Could not check the Meta ad account.', 'other', 500);
  if (!data) throw new MetaError('This ad account is unavailable to this workspace.', 'permission', 403);
  return { id, token };
}

async function operationPages(supabase: SupabaseClient, orgId: string, operation: MetaOperation, f: Fetch = fetch) {
  const token = await operationToken(supabase, orgId, operation);
  return listAuthorizedPages(token, operation, f);
}

async function listAuthorizedPages(token: string, operation: MetaOperation, f: Fetch = fetch) {
  const task = operation === 'comments' ? 'MODERATE' : 'ADVERTISE';
  let pages;
  try {
    pages = await graphAll('me/accounts', token, { fields: 'id,name,access_token,tasks', limit: '100' }, f);
  } catch (error) {
    if (error instanceof MetaError) {
      throw new MetaError('Could not load your Facebook Pages. Check your Page access and reconnect.', error.kind, error.status);
    }
    throw new MetaError('Facebook Pages are temporarily unavailable.', 'other', 502);
  }
  return pages.filter((page) => /^[1-9]\d{4,31}$/.test(page.id) && typeof page.access_token === 'string' &&
    Array.isArray(page.tasks) && page.tasks.some((value: string) =>
      [task, `PROFILE_PLUS_${task}`, 'MANAGE', 'PROFILE_PLUS_MANAGE', 'PROFILE_PLUS_FULL_CONTROL'].includes(value)));
}

export async function listMetaOperationPages(supabase: SupabaseClient, orgId: string, operation: MetaOperation) {
  const pages = await operationPages(supabase, orgId, operation);
  return { pages: pages.map(({ id, name }) => ({ id: String(id), name: String(name ?? id) })) };
}

export async function getMetaOperationPage(supabase: SupabaseClient, orgId: string, operation: MetaOperation, pageId: unknown) {
  if (typeof pageId !== 'string' || !/^[1-9]\d{4,31}$/.test(pageId)) throw new MetaError('Choose a Facebook Page.', 'input');
  const pages = await operationPages(supabase, orgId, operation);
  const page = pages.find((candidate) => String(candidate.id) === pageId);
  if (!page) throw new MetaError('This Facebook Page is unavailable to this workspace.', 'permission', 403);
  return { id: pageId, accessToken: String(page.access_token) };
}

export async function disconnectMetaPages(supabase: SupabaseClient, orgId: string, operation: 'leads' | 'comments') {
  const { error } = await supabase.from('meta_page_connections').delete().eq('organization_id', orgId).eq('capability', operation);
  if (error) throw new MetaError('Could not disconnect Facebook Pages.', 'other', 500);
  return { disconnected: true };
}

/** Start the ACA-hosted Facebook Login for Business flow for a workspace admin. */
export async function startManagedOAuth(supabase: SupabaseClient, orgId: string, userId: string | null, capability: ManagedCapability = 'reporting') {
  const config = capability === 'reporting' ? await managedOAuthConfig(supabase, orgId) : await managedOperationConfig(supabase, orgId, capability);
  if (!config) throw new MetaError('Facebook sign-in is currently unavailable.', 'other', 503);
  if (!userId) throw new MetaError('Sign in as a workspace owner or admin to connect Meta Ads.', 'permission', 403);

  const state = `${MANAGED_OAUTH_PREFIX}${crypto.randomUUID()}`;
  const now = new Date();
  const { error } = await supabase.from('meta_ads_oauth_states').insert({
    state, organization_id: orgId, user_id: userId, capability, expires_at: new Date(now.getTime() + 10 * 60_000).toISOString(),
  });
  if (error) throw new MetaError('Could not start Facebook sign-in. Please try again.', 'other', 500);
  await supabase.from('meta_ads_oauth_states').delete().lt('expires_at', now.toISOString());

  const url = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: config.appId, config_id: config.configId, redirect_uri: oauthRedirectUri(),
    state, response_type: 'code', override_default_response_type: 'true',
  }).toString();
  return { url: url.toString(), redirect_uri: oauthRedirectUri() };
}

async function finishManagedOAuth(
  supabase: SupabaseClient,
  params: { code?: string | null; state: string; error?: string | null },
  f: Fetch,
) {
  let capability: ManagedCapability = 'reporting';
  const back = (status: 'error' | 'connected', reason?: string) => {
    const url = new URL('/strategy/playbook', PUBLIC_SITE_URL);
    url.searchParams.set('meta', status);
    if (capability !== 'reporting') url.searchParams.set('meta_capability', capability);
    if (reason) url.searchParams.set('reason', reason);
    return url.toString();
  };
  const { data: state, error: stateError } = await supabase.from('meta_ads_oauth_states')
    .delete().eq('state', params.state).gt('expires_at', new Date().toISOString())
    .select('organization_id,user_id,capability').maybeSingle();
  if (stateError || !state) return back('error', 'This Facebook sign-in expired. Start again from ACA.');
  if (isMetaOperation(state.capability)) capability = state.capability;
  if (params.error || !params.code) return back('error', 'Facebook sign-in was not completed.');

  const config = capability === 'reporting' ? await managedOAuthConfig(supabase, state.organization_id) :
    await managedOperationConfig(supabase, state.organization_id, capability);
  if (!config) return back('error', 'Facebook sign-in is currently unavailable.');
  try {
    const short = await graphGet('oauth/access_token', '', {
      client_id: config.appId, client_secret: config.secret, redirect_uri: oauthRedirectUri(), code: params.code,
    }, f);
    if (typeof short.access_token !== 'string' || !short.access_token) throw new Error('Missing Facebook token');
    const long = await graphGet('oauth/access_token', '', {
      grant_type: 'fb_exchange_token', client_id: config.appId, client_secret: config.secret, fb_exchange_token: short.access_token,
    }, f);
    const token = long.access_token;
    if (typeof token !== 'string' || !token) throw new Error('Missing long-lived Facebook token');
    const debugUrl = new URL(`${GRAPH}/debug_token`);
    debugUrl.searchParams.set('input_token', token);
    const debugResponse = await f(debugUrl, {
      headers: { authorization: `Bearer ${config.appId}|${config.secret}` }, redirect: 'error',
    });
    const { data: debug } = await debugResponse.json();
    const requiredScopes = capability === 'reporting' ? ['ads_read'] : OPERATION_SCOPES[capability];
    if (!debugResponse.ok || debug?.is_valid !== true || String(debug.app_id) !== config.appId ||
        !Array.isArray(debug.scopes) || !requiredScopes.every((scope) => debug.scopes.includes(scope))) {
      return back('error', 'Allow the requested permissions on Facebook and try again.');
    }

    const expiresIn = Number(long.expires_in);
    const expiries = [Number(debug.expires_at) * 1000, Number(debug.data_access_expires_at) * 1000, Date.now() + expiresIn * 1000]
      .filter((expiry, index) => Number.isFinite(expiry) && expiry > 0 && (index !== 2 || expiresIn > 0));
    const expiresAt = expiries.length ? new Date(Math.min(...expiries)).toISOString() : null;
    if (capability === 'leads' || capability === 'comments') {
      if (!(await listAuthorizedPages(token, capability, f)).length) {
        return back('error', 'Facebook returned no Pages you can manage for this feature.');
      }
      const { error } = await supabase.rpc('save_managed_meta_page_connection', {
        p_organization_id: state.organization_id, p_user_id: state.user_id, p_capability: capability,
        p_token_encrypted: await encryptApiKey(token, encKey()), p_expires_at: expiresAt,
      });
      if (error?.code === '42501') return back('error', 'Only a workspace owner or admin can connect Facebook Pages.');
      if (error) throw error;
      return back('connected');
    }

    const who = await graphGet('me', token, { fields: 'id,name' }, f);
    if (typeof who.id !== 'string' || !who.id) throw new Error('Missing Facebook account ID');
    const accounts = await graphAll('me/adaccounts', token, { fields: 'id,name,currency,timezone_name,account_status', limit: '200' }, f);
    const validAccounts = [...new Map(accounts.filter((a) => /^act_\d+$/.test(a.id)).map((a) => [a.id, a])).values()];
    if (!validAccounts.length) return back('error', 'Facebook returned no ad accounts. Sign in with an account that can view ad performance.');

    const { error } = await supabase.rpc('save_managed_meta_ads_connection', {
      p_organization_id: state.organization_id, p_user_id: state.user_id, p_app_id: config.appId,
      p_token_encrypted: await encryptApiKey(token, encKey()),
      p_expires_at: expiresAt,
      p_external_user_id: who.id, p_external_user_name: typeof who.name === 'string' ? who.name : null,
      p_scopes: debug.scopes, p_accounts: validAccounts,
    });
    if (error?.code === '42501') return back('error', 'Only a workspace owner or admin can connect Meta Ads.');
    if (error) {
      console.error('[meta-ads] save connection failed', { capability, code: error.code });
      throw error;
    }
    return back('connected');
  } catch (error) {
    if (error instanceof MetaError && error.kind === 'permission') return back('error', 'Allow the requested permissions on Facebook and try again.');
    return back('error', 'ACA could not connect to Facebook. Please try again.');
  }
}

/** Step 2 of OAuth (meta-ads GET): code → short token → long-lived token. Returns where to send the browser. */
export async function finishOAuth(supabase: SupabaseClient, params: { code?: string | null; state?: string | null; error?: string | null; error_description?: string | null }, f: Fetch = fetch): Promise<string> {
  if (params.state?.startsWith(MANAGED_OAUTH_PREFIX)) return finishManagedOAuth(supabase, { ...params, state: params.state }, f);
  const fallback = `${APP_URL}/strategy?tab=paid`;
  if (!params.state) return `${fallback}&meta=error&reason=${encodeURIComponent('missing state')}`;
  const { data: st } = await supabase.from('oauth_states').select('*').eq('state', params.state).maybeSingle();
  if (!st || new Date(st.expires_at) < new Date()) return `${fallback}&meta=error&reason=${encodeURIComponent('The Facebook login expired; start again')}`;
  await supabase.from('oauth_states').delete().eq('state', params.state);
  const back = (status: string, reason?: string) => {
    const u = new URL(st.app_url || fallback);
    u.searchParams.set('meta', status);
    if (reason) u.searchParams.set('reason', reason.slice(0, 200));
    return u.toString();
  };
  if (params.error || !params.code) return back('error', params.error_description || params.error || 'No code returned');

  const orgId = st.organization_id;
  const conn = await getConnection(supabase, orgId);
  if (!conn?.app_id || !conn.app_secret_encrypted) return back('error', 'Enter the Meta app id and secret first');
  try {
    const secret = await decryptApiKey(conn.app_secret_encrypted, encKey());
    const short = await graphGet('oauth/access_token', '', {
      client_id: conn.app_id, client_secret: secret, redirect_uri: oauthRedirectUri(), code: params.code,
    }, f);
    const long = await graphGet('oauth/access_token', '', {
      grant_type: 'fb_exchange_token', client_id: conn.app_id, client_secret: secret, fb_exchange_token: short.access_token,
    }, f);
    const token = String(long.access_token ?? short.access_token);
    const expiresIn = Number(long.expires_in ?? short.expires_in ?? 0);
    const who = await inspectToken(token, f);
    await supabase.from('ad_connections').update({
      access_token_encrypted: await encryptApiKey(token, encKey()), auth_method: 'oauth',
      token_expires_at: expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
      external_user_id: who.id, external_user_name: who.name, scopes: who.scopes, status: 'active', last_error: null,
    }).eq('id', conn.id);
    await refreshAccounts(supabase, orgId, conn.id, token, [], f);
    return back('connected');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await supabase.from('ad_connections').update({ last_error: msg.slice(0, 500) }).eq('id', conn.id);
    return back('error', msg);
  }
}

export async function setAccounts(supabase: SupabaseClient, orgId: string, input: { enabled?: unknown; disabled?: unknown; refresh?: unknown }, f: Fetch = fetch) {
  const conn = await getConnection(supabase, orgId);
  if (!conn || conn.status === 'pending') throw new MetaError('Meta Ads is not connected', 'auth', 409);
  if (input.refresh === true || input.refresh === 'true') await refreshAccounts(supabase, orgId, conn.id, await tokenOf(conn), [], f);
  const on = Array.isArray(input.enabled) ? input.enabled.map(normalizeAccountId) : [];
  const off = Array.isArray(input.disabled) ? input.disabled.map(normalizeAccountId) : [];
  if (on.length) await supabase.from('ad_accounts').update({ enabled: true }).eq('organization_id', orgId).in('external_id', on);
  if (off.length) await supabase.from('ad_accounts').update({ enabled: false }).eq('organization_id', orgId).in('external_id', off);
  return getStatus(supabase, orgId);
}

/** Forget the connection, its accounts, ads and metrics (creative_assets ad links stay, harmlessly unmatched). */
export async function disconnect(supabase: SupabaseClient, orgId: string) {
  const { error } = await supabase.from('ad_connections').delete().eq('organization_id', orgId).eq('platform', 'meta');
  if (error) throw new MetaError(error.message, 'other', 500);
  return { disconnected: true };
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

const INSIGHT_FIELDS = [
  'ad_id', 'ad_name', 'adset_id', 'adset_name', 'campaign_id', 'campaign_name', 'date_start',
  'impressions', 'reach', 'spend', 'inline_link_clicks', 'actions', 'action_values', 'video_thruplay_watched_actions',
].join(',');

/** Link ads to briefs from the codes in their names (only ads not linked yet). */
export async function autoLinkAds(supabase: SupabaseClient, orgId: string, ads: Array<{ external_ad_id: string; name: string | null }>) {
  if (!ads.length) return 0;
  const { data: linked } = await supabase.from('creative_assets').select('external_ad_id').eq('organization_id', orgId).in('external_ad_id', ads.map((a) => a.external_ad_id));
  const done = new Set((linked ?? []).map((r: any) => r.external_ad_id));
  const todo = ads.map((a) => ({ ...a, code: a.name ? parseAdName(a.name).brief : null })).filter((a) => a.code && !done.has(a.external_ad_id));
  if (!todo.length) return 0;
  const { data: briefs } = await supabase.from('creative_briefs').select('id, code, channel').eq('organization_id', orgId).in('code', [...new Set(todo.map((a) => a.code!))]);
  const byCode = new Map((briefs ?? []).map((b: any) => [b.code, b]));
  const rows = todo.filter((a) => byCode.has(a.code!)).map((a) => ({
    organization_id: orgId, brief_id: byCode.get(a.code!)!.id, channel: 'paid', platform: 'meta_ads',
    external_ad_id: a.external_ad_id, external_ad_name: a.name, created_by_label: 'Meta sync (ad name)',
  }));
  if (!rows.length) return 0;
  const { error } = await supabase.from('creative_assets').upsert(rows, { onConflict: 'organization_id,external_ad_id', ignoreDuplicates: true });
  if (error) throw new MetaError(error.message, 'other', 500);
  await supabase.from('creative_briefs').update({ status: 'live' }).in('id', [...new Set(rows.map((r) => r.brief_id))]).in('status', ['draft', 'approved', 'in_production']);
  return rows.length;
}

/** Sync one ad account. Returns counts; throws MetaError on auth/permission/rate-limit. */
export async function syncAccount(supabase: SupabaseClient, account: any, token: string, f: Fetch = fetch, now = new Date()) {
  const window = syncWindow(account.last_synced_at, now);
  const rows = (await graphAll(`${account.external_id}/insights`, token, {
    level: 'ad', time_increment: '1', fields: INSIGHT_FIELDS, limit: '500',
    time_range: JSON.stringify(window), action_attribution_windows: JSON.stringify(['7d_click', '1d_view']),
  }, f)).map(insightToDaily);

  // Ads: latest name/campaign from insights, then status + thumbnail in batches of 50.
  const latest = new Map<string, DailyRow>();
  for (const r of rows) if (!latest.has(r.external_ad_id) || latest.get(r.external_ad_id)!.date < r.date) latest.set(r.external_ad_id, r);
  const ids = [...latest.keys()];
  const details = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const res = await graphGet('', token, { ids: ids.slice(i, i + 50).join(','), fields: 'name,effective_status,creative{thumbnail_url}' }, f);
      for (const [id, v] of Object.entries(res ?? {})) details.set(id, v);
    } catch (e) {
      if (e instanceof MetaError && e.kind !== 'other' && e.kind !== 'input') throw e;
      // A deleted ad in the batch fails the lookup; metrics still count, details stay empty.
    }
  }
  const nowIso = now.toISOString();
  const adRows = ids.map((id) => {
    const r = latest.get(id)!;
    const d = details.get(id) ?? {};
    return {
      organization_id: account.organization_id, ad_account_id: account.id, platform: 'meta', external_ad_id: id,
      name: d.name ?? r.ad_name, effective_status: d.effective_status ?? null,
      campaign_id: r.campaign_id, campaign_name: r.campaign_name, adset_id: r.adset_id, adset_name: r.adset_name,
      thumbnail_url: d.creative?.thumbnail_url ?? null, last_seen_at: nowIso,
    };
  });
  const adIdMap = new Map<string, string>();
  for (let i = 0; i < adRows.length; i += 500) {
    const { data, error } = await supabase.from('ads').upsert(adRows.slice(i, i + 500), { onConflict: 'organization_id,platform,external_ad_id' }).select('id, external_ad_id');
    if (error) throw new MetaError(error.message, 'other', 500);
    for (const a of data ?? []) adIdMap.set(a.external_ad_id, a.id);
  }

  const metricRows = rows.filter((r) => adIdMap.has(r.external_ad_id)).map((r) => ({
    ad_id: adIdMap.get(r.external_ad_id)!, date: r.date, organization_id: account.organization_id,
    impressions: r.impressions, reach: r.reach, spend: r.spend, link_clicks: r.link_clicks,
    video_3s_views: r.video_3s_views, thruplays: r.thruplays, actions: r.actions, action_values: r.action_values,
    currency: account.currency, synced_at: nowIso,
  }));
  for (let i = 0; i < metricRows.length; i += 500) {
    const { error } = await supabase.from('ad_metrics_daily').upsert(metricRows.slice(i, i + 500), { onConflict: 'ad_id,date' });
    if (error) throw new MetaError(error.message, 'other', 500);
  }
  const linked = await autoLinkAds(supabase, account.organization_id, adRows.map((a) => ({ external_ad_id: a.external_ad_id, name: a.name })));
  await supabase.from('ad_accounts').update({ last_synced_at: nowIso, sync_error: null }).eq('id', account.id);
  return { account: account.external_id, window, ads: adRows.length, days: metricRows.length, newly_linked: linked };
}

/** Sync every enabled account of one org. Errors are recorded on the account/connection, not thrown, except for "not connected". */
export async function syncOrg(supabase: SupabaseClient, orgId: string, f: Fetch = fetch) {
  const conn = await getConnection(supabase, orgId);
  if (!conn || conn.status === 'pending' || !conn.access_token_encrypted) throw new MetaError('Meta Ads is not connected', 'auth', 409);
  if (conn.token_expires_at && new Date(conn.token_expires_at) < new Date()) {
    await supabase.from('ad_connections').update({ status: 'expired', last_error: 'The Facebook login expired. Reconnect.' }).eq('id', conn.id);
    return { synced: [], error: 'Meta token expired: reconnect' };
  }
  const token = await tokenOf(conn);
  const { data: accounts } = await supabase.from('ad_accounts').select('*').eq('organization_id', orgId).eq('platform', 'meta').eq('enabled', true);
  const results: any[] = [];
  let connError: string | null = null;
  for (const acc of accounts ?? []) {
    try {
      results.push(await syncAccount(supabase, acc, token, f));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push({ account: acc.external_id, error: msg });
      await supabase.from('ad_accounts').update({ sync_error: msg.slice(0, 500) }).eq('id', acc.id);
      if (e instanceof MetaError && e.kind === 'auth') { connError = msg; break; }
      if (e instanceof MetaError && e.kind === 'rate_limit') break;
    }
  }
  await supabase.from('ad_connections').update(connError
    ? { status: conn.auth_method === 'oauth' ? 'expired' : 'error', last_error: connError.slice(0, 500) }
    : { last_synced_at: new Date().toISOString(), last_error: null, status: 'active' }).eq('id', conn.id);
  return { synced: results, accounts: (accounts ?? []).length, note: (accounts ?? []).length ? undefined : 'No ad account is enabled: enable one first.' };
}

/** Cron: every org with an enabled account. */
export async function syncAll(supabase: SupabaseClient, f: Fetch = fetch) {
  const { data } = await supabase.from('ad_accounts').select('organization_id').eq('enabled', true);
  const orgs = [...new Set((data ?? []).map((r: any) => r.organization_id))];
  const out: any[] = [];
  for (const org of orgs) {
    try {
      out.push({ org, ...(await syncOrg(supabase, org, f)) });
    } catch (e) {
      out.push({ org, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { orgs: orgs.length, results: out };
}

// ---------------------------------------------------------------------------
// Ads for agents: list (unlinked first) and manual linking
// ---------------------------------------------------------------------------

export async function listAds(supabase: SupabaseClient, orgId: string, opts: { unlinked?: unknown; days?: unknown; limit?: unknown } = {}) {
  const days = Math.min(Math.max(Number(opts.days) || 30, 1), 365);
  const since = isoDate(new Date(Date.now() - days * 86400_000));
  const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
  const { data: ads, error } = await supabase.from('ads')
    .select('id, external_ad_id, name, effective_status, campaign_name, adset_name, thumbnail_url, last_seen_at')
    .eq('organization_id', orgId).gte('last_seen_at', new Date(Date.now() - days * 86400_000).toISOString())
    .order('last_seen_at', { ascending: false }).limit(1000);
  if (error) throw new MetaError(error.message, 'other', 500);
  const ext = (ads ?? []).map((a: any) => a.external_ad_id);
  const { data: links } = ext.length
    ? await supabase.from('creative_assets').select('external_ad_id, brief:creative_briefs(code)').eq('organization_id', orgId).in('external_ad_id', ext)
    : { data: [] as any[] };
  const briefOf = new Map((links ?? []).map((l: any) => [l.external_ad_id, l.brief?.code ?? null]));
  const ids = (ads ?? []).map((a: any) => a.id);
  const totals = new Map<string, { impressions: number; spend: number; video_3s_views: number; link_clicks: number }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: m } = await supabase.from('ad_metrics_daily').select('ad_id, impressions, spend, video_3s_views, link_clicks').in('ad_id', ids.slice(i, i + 200)).gte('date', since).limit(20000);
    for (const r of m ?? []) {
      const t = totals.get(r.ad_id) ?? { impressions: 0, spend: 0, video_3s_views: 0, link_clicks: 0 };
      t.impressions += Number(r.impressions); t.spend += Number(r.spend); t.video_3s_views += Number(r.video_3s_views); t.link_clicks += Number(r.link_clicks);
      totals.set(r.ad_id, t);
    }
  }
  const unlinkedOnly = opts.unlinked === true || opts.unlinked === 'true';
  const rows = (ads ?? []).map((a: any) => {
    const t = totals.get(a.id) ?? { impressions: 0, spend: 0, video_3s_views: 0, link_clicks: 0 };
    return {
      ad_id: a.external_ad_id, name: a.name, status: a.effective_status, campaign: a.campaign_name, ad_set: a.adset_name,
      thumbnail_url: a.thumbnail_url, brief: briefOf.get(a.external_ad_id) ?? null,
      impressions: t.impressions, spend: Math.round(t.spend * 100) / 100,
      hook_rate: t.impressions ? Math.round((t.video_3s_views / t.impressions) * 10000) / 100 : null,
      ctr: t.impressions ? Math.round((t.link_clicks / t.impressions) * 10000) / 100 : null,
    };
  }).filter((r) => !unlinkedOnly || !r.brief).sort((a, b) => b.spend - a.spend).slice(0, limit);
  return {
    days, ads: rows,
    unlinked: rows.filter((r) => !r.brief).length,
    how_to_link: 'Name ads with their brief code ("B-0142 | A-001-H3 | ugc") and the next sync links them, or call link_creative_asset { brief, external_ad_id }.',
  };
}
