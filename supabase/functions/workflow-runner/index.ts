/**
 * Workflows engine (Clay "Workflows").
 *
 * User actions (JWT or aca_ token, org-checked):
 *   { action: 'publish', organization_id, workflow_id, note? }  → snapshot the draft as a new version and go live
 *   { action: 'test', organization_id, workflow_id, input }     → run the DRAFT once on this input
 *   { action: 'run', organization_id, workflow_id, input }      → run the LIVE version once (manual trigger)
 *   { action: 'test_step', organization_id, workflow_id, node_id, input, context? } → run ONE draft step (write steps preview only)
 * Public:
 *   POST ?token=<webhook_token> with any JSON body              → one run of the live version (webhook trigger)
 * Comment trigger: a keyword comment captured by the workflow's comment watcher starts a run in SQL
 *   (commenter_to_table, 20261204140000_comment_keyword_workflows.sql) with input { lead_id, row, ... }.
 * Worker (service role; kicked by enqueues and a per-minute cron):
 *   { action: 'work' }
 *
 * Graph: { nodes: [{ id, type, label, config }], edges: [{ source, target, sourceHandle? }] }
 * Context passed between steps: { trigger: <input>, contact: <crm contact or null>, <nodeId>: <node output> }.
 * Templates reference it as {{contact.first_name}}, {{trigger.email}}, {{<nodeId>.Field name}}.
 *
 * Node types: trigger, agent, ai, waterfall, condition (yes/no handles), find_or_create_contact,
 * update_contact, add_to_list, enroll_sequence, enroll_campaign (LinkedIn automation), slack, http, delay,
 * reply_to_comment and send_dm (for a 'comment_keyword' run: the public reply and the DM to the commenter,
 * _shared/lead-magnet-delivery.ts),
 * company_signals, company_investors (who funded the company) and vc_portfolio (a fund's portfolio and team;
 * both scrape public pages on the org's Oxylabs account and cache for 30 days).
 * A failing step stops the run and keeps everything before it (like Clay). Each run copies its
 * graph, so publishing a new version never changes a run in flight.
 *
 * AI and agent steps run on the org's own agent (Claude, Codex or Grok) unless the org opted into its
 * OpenRouter key: the step queues a research_rows task and the run waits ('waiting'). The agent's
 * complete_task records the step and puts the run back in line; no answer in AGENT_WAIT_H hours fails it.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { assertOrgAccess, isServiceRoleRequest } from '../_shared/org-access.ts';
import { authenticateRequest, AuthError, unauthorized } from '../_shared/cli-auth.ts';
import { makeAi, makeWaterfall, providerKeys, WATERFALL_FIELDS, resolveAiSpec, type ProviderKeys, type Row } from '../_shared/table-runners.ts';
import { aiEngine, queueInline } from '../_shared/agent-research.ts';
import { signalForMember, signalsForCompany } from '../_shared/signal-context.ts';
import { findInvestors, investorsLabel, scrapeFund, SENIORITY_LABEL, vcContext } from '../_shared/vc-referrals.ts';
import { replyToLeadComment, sendLeadDm } from '../_shared/lead-magnet-delivery.ts';
import { assertLeadMagnetCanaryOperator, leadMagnetCanary } from '../_shared/lead-magnet-canary.ts';
import { leadMagnetRetrySeconds } from '../_shared/lead-magnet-linkedin-recovery.ts';
import { ChannelRouter } from '../_shared/channels/router.ts';
import { createUnipileV2Client } from '../_shared/unipile/v2-client.ts';
import {
  acceptRelationRequest as acceptV2RelationRequest,
  cancelRelationRequest as cancelV2RelationRequest,
  commentOnPost as commentV2Post,
  declineRelationRequest as declineV2RelationRequest,
  getProfile as getV2LinkedInProfile,
  listPendingSentRequests as listV2PendingSentRequests,
  listReceivedRelationRequests as listV2ReceivedRequests,
  listUserPosts as listV2UserPosts,
  reactToPost as reactV2Post,
  sendLinkedInMessage as sendV2LinkedInMessage,
  sendRelationRequest as sendV2RelationRequest,
  viewProfile as viewV2LinkedInProfile,
} from '../_shared/unipile/linkedin-v2.ts';
import { v2ApiKeyForAccount } from '../_shared/unipile/v2-accounts.ts';
import { normalizeDsnUrl } from '../_shared/unipile-client.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const BUDGET_MS = 100_000;
const CLAIM = 30;
const PARALLEL = 10;
const MAX_STEPS = 50;
const AGENT_WAIT_H = 24;

type Node = { id: string; type: string; label?: string; config?: Record<string, any> };
type Edge = { source: string; target: string; sourceHandle?: string | null };
type Graph = { nodes: Node[]; edges: Edge[] };
type Ctx = Record<string, any>;

const CONTACT_COLS = 'id, organization_id, display_name, first_name, last_name, job_title, company, company_website, primary_email, primary_phone, primary_linkedin_url, instagram_url, city, state, country, status, custom_fields, discovery_metadata';
const CONTACT_FIELDS = ['first_name', 'last_name', 'job_title', 'company', 'company_website', 'primary_email', 'primary_phone', 'primary_linkedin_url', 'city', 'state', 'country'];

// ---------------------------------------------------------------------------
// Templates

function lookup(ctx: Ctx, path: string): unknown {
  const p = path.trim();
  const dot = p.indexOf('.');
  const head = dot < 0 ? p : p.slice(0, dot);
  const rest = dot < 0 ? '' : p.slice(dot + 1);
  let cur: any = ctx[head] ?? ctx[Object.keys(ctx).find((k) => k.toLowerCase() === head.toLowerCase()) ?? ''];
  if (!rest) return cur;
  if (cur && typeof cur === 'object' && rest in cur) return cur[rest];          // field names may contain dots/spaces
  for (const part of rest.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    const k = part in cur ? part : Object.keys(cur).find((x) => x.toLowerCase() === part.toLowerCase());
    cur = k == null ? undefined : cur[k];
  }
  return cur;
}
const fmt = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const fill = (tpl: unknown, ctx: Ctx) => String(tpl ?? '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, p: string) => fmt(lookup(ctx, p)));

// ---------------------------------------------------------------------------
// Node execution

type StepResult = { output: any; next?: 'yes' | 'no'; wait_until?: string; retry_at?: string; skip?: boolean };

async function loadContact(supabase: any, orgId: string, id: string | null | undefined) {
  if (!id) return null;
  const { data } = await supabase.from('crm_contacts').select(CONTACT_COLS).eq('id', id).eq('organization_id', orgId).maybeSingle();
  return data ?? null;
}

const isPublicHttps = (u: string) => {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:') return false;
    const h = x.hostname;
    return !/^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?$)/i.test(h) && !h.endsWith('.internal');
  } catch { return false; }
};

/** The commenter behind a comment-trigger run ({{trigger.lead_id}}), checked against the org. */
async function leadForStep(supabase: any, org: string, ctx: Ctx) {
  const leadId = ctx.trigger?.lead_id ?? ctx.trigger?.row?.lead_id;
  if (!leadId) throw new Error('This step needs someone who commented. Use it after the "When someone comments on a post" trigger.');
  const { data: lead } = await supabase.from('unipile_leads')
    .select('id, status, commenter_name, comment_text, is_connected, comment_replied_at, post:unipile_monitored_posts(provider)')
    .eq('id', String(leadId)).eq('organization_id', org).maybeSingle();
  if (!lead) throw new Error('That commenter is not in this workspace.');
  return lead;
}

async function resolveUnipileAccount(supabase: any, org: string, providers: string[], explicitId?: string) {
  let q = supabase
    .from('unipile_accounts')
    .select('id, unipile_account_id, provider, display_name, username, status, api_version, dsn_url, access_token_encrypted')
    .eq('organization_id', org);
  if (explicitId) {
    const { data } = await q.eq('id', explicitId).maybeSingle();
    return data ?? null;
  }
  const { data } = await q.in('provider', providers).in('status', ['active', 'connected', 'OK']).order('created_at', { ascending: true }).limit(1).maybeSingle();
  return data ?? null;
}

function extractLinkedInSlug(raw: string): string {
  const m = raw.trim().match(/linkedin\.com\/in\/([^/?#]+)/i);
  if (m) return decodeURIComponent(m[1]).replace(/\/+$/, '');
  return raw.trim().replace(/^@/, '');
}

function extractInstagramHandle(raw: string): string {
  const m = raw.trim().match(/instagram\.com\/([^/?#]+)/i);
  if (m) return m[1].replace(/\/+$/, '');
  return raw.trim().replace(/^@/, '');
}

function makeChannelRouter(supabase: any) {
  return new ChannelRouter(supabase, Deno.env.get('ENCRYPTION_KEY') ?? '');
}

async function sendLinkedInConnection(supabase: any, org: string, account: any, linkedinUrl: string, note: string) {
  const slug = extractLinkedInSlug(linkedinUrl);
  if (!slug) throw new Error('Invalid LinkedIn URL.');
  const trimmedNote = note.trim().slice(0, 300);

  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) throw new Error('Unipile v2 API key not configured.');
    const client = createUnipileV2Client({ apiKey });
    const profile = await getV2LinkedInProfile(client, account.unipile_account_id, slug, false);
    const providerId = profile?.id;
    if (!providerId) throw new Error(`Could not resolve LinkedIn profile "${slug}".`);
    const res = await sendV2RelationRequest(client, account.unipile_account_id, providerId, trimmedNote || undefined);
    if (!res.success) throw new Error(res.error || 'LinkedIn connection request failed.');
    return { external_id: res.externalId ?? null, recipient_id: providerId };
  }

  // Unipile v1 fallback
  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
  const profRes = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(account.unipile_account_id)}`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  if (!profRes.ok) throw new Error(`LinkedIn profile lookup failed (${profRes.status}).`);
  const prof = await profRes.json();
  const providerId = prof?.provider_id || prof?.id;
  if (!providerId) throw new Error(`Could not resolve LinkedIn user "${slug}".`);
  const invRes = await fetch(`${dsn}/api/v1/users/invite`, {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      provider_id: providerId,
      account_id: account.unipile_account_id,
      ...(trimmedNote ? { message: trimmedNote } : {}),
    }),
  });
  if (!invRes.ok) {
    const txt = await invRes.text();
    if (/already/i.test(txt)) return { external_id: null, recipient_id: providerId, already_invited: true };
    throw new Error(`LinkedIn invite failed (${invRes.status}): ${txt.slice(0, 200)}`);
  }
  const inv = await invRes.json();
  return { external_id: inv?.invitation_id ?? inv?.id ?? null, recipient_id: providerId };
}

async function visitLinkedInProfile(supabase: any, org: string, account: any, linkedinUrl: string) {
  const slug = extractLinkedInSlug(linkedinUrl);
  if (!slug) throw new Error('Invalid LinkedIn URL.');

  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) throw new Error('Unipile v2 API key not configured.');
    const client = createUnipileV2Client({ apiKey });
    const profile = await viewV2LinkedInProfile(client, account.unipile_account_id, slug);
    return { recipient_id: profile?.id ?? null };
  }

  // Unipile v1 fallback: notify=true triggers a LinkedIn profile view notification
  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
  const res = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(account.unipile_account_id)}&notify=true`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`LinkedIn profile visit failed (${res.status}).`);
  const prof = await res.json();
  return { recipient_id: prof?.provider_id || prof?.id || null };
}

async function inspectLinkedInProfile(supabase: any, org: string, account: any, linkedinUrl: string) {
  const slug = extractLinkedInSlug(linkedinUrl);
  if (!slug) throw new Error('Invalid LinkedIn URL.');

  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) throw new Error('Unipile v2 API key not configured.');
    const client = createUnipileV2Client({ apiKey });
    const prof = await getV2LinkedInProfile(client, account.unipile_account_id, slug, true);
    const sp = (prof?.specifics ?? {}) as Record<string, unknown>;
    const rawAny = prof as unknown as Record<string, unknown>;
    const distance = String(sp.network_distance ?? rawAny.network_distance ?? '').toUpperCase() || null;
    const isConnected = distance === 'FIRST_DEGREE' || distance === 'DISTANCE_1' || distance === '1ST' || sp.is_relationship === true || rawAny.is_relationship === true;
    const isOpenProfile = Boolean(sp.is_open_profile ?? sp.open_profile ?? rawAny.is_open_profile ?? rawAny.open_profile);
    const isPending = String(sp.relation_request_status ?? '').toUpperCase() === 'PENDING' || Boolean(sp.relation_request?.id) || rawAny.pending_invitation === true;
    const isPremium = Boolean(sp.is_premium ?? rawAny.is_premium);
    return {
      is_connected: isConnected,
      is_open_profile: isOpenProfile,
      is_pending: isPending,
      is_premium: isPremium,
      network_distance: distance,
      headline: prof?.description ?? null,
      recipient_id: prof?.id ?? null,
    };
  }

  // Unipile v1 fallback
  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
  const res = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(account.unipile_account_id)}`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`LinkedIn profile check failed (${res.status}).`);
  const prof = await res.json();
  const distance = String(prof?.network_distance ?? '').toUpperCase() || null;
  const isConnected = distance === 'FIRST_DEGREE' || distance === 'DISTANCE_1' || distance === '1ST' || prof?.is_relationship === true;
  const isOpenProfile = Boolean(prof?.is_open_profile ?? prof?.open_profile);
  const isPending = Boolean(prof?.pending_invitation || prof?.invitation_status === 'PENDING');
  const isPremium = Boolean(prof?.is_premium);
  return {
    is_connected: isConnected,
    is_open_profile: isOpenProfile,
    is_pending: isPending,
    is_premium: isPremium,
    network_distance: distance,
    headline: prof?.headline ?? null,
    recipient_id: prof?.provider_id || prof?.id || null,
  };
}

async function listReceivedLinkedInRequests(supabase: any, org: string, account: any) {
  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) return [];
    const client = createUnipileV2Client({ apiKey });
    const reqs = await listV2ReceivedRequests(client, account.unipile_account_id, 1);
    return reqs.map((r) => ({
      request_id: r.id,
      sender_provider_id: r.user.id,
      sender_public_id: r.user.public_identifier,
      sender_name: r.user.display_name,
      sender_headline: r.user.headline ?? null,
      sender_linkedin_url: r.user.profile_url || (r.user.public_identifier ? `https://www.linkedin.com/in/${r.user.public_identifier}` : null),
      invitation_message: r.message ?? null,
    }));
  }

  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) return [];
  const res = await fetch(`${dsn}/api/v1/users/invite/received?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=50`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  if (!res.ok) return [];
  const data = await res.json();
  const items = Array.isArray(data?.items) ? data.items : Array.isArray(data?.data) ? data.data : [];
  return items.filter((i: any) => i?.id).map((i: any) => {
    const pubId = i.inviter_public_identifier || i.inviter?.public_identifier || null;
    return {
      request_id: String(i.id),
      sender_provider_id: i.inviter_id || i.inviter?.id || null,
      sender_public_id: pubId,
      sender_name: i.inviter_name || i.inviter?.name || i.inviter?.display_name || null,
      sender_headline: i.inviter_description || i.inviter?.headline || null,
      sender_linkedin_url: pubId ? `https://www.linkedin.com/in/${pubId}` : null,
      invitation_message: i.invitation_text || i.message || null,
    };
  });
}

async function respondLinkedInRequest(supabase: any, org: string, account: any, requestId: string, action: 'accept' | 'decline') {
  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) throw new Error('Unipile v2 API key not configured.');
    const client = createUnipileV2Client({ apiKey });
    const res = action === 'accept'
      ? await acceptV2RelationRequest(client, account.unipile_account_id, requestId)
      : await declineV2RelationRequest(client, account.unipile_account_id, requestId);
    if (!res.success) throw new Error(res.error || `Failed to ${action} connection request.`);
  } else {
    const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
    const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
    if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
    const res = await fetch(`${dsn}/api/v1/users/invite/received/${encodeURIComponent(requestId)}`, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ provider: 'LINKEDIN', account_id: account.unipile_account_id, action }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Failed to ${action} connection request (${res.status}): ${txt.slice(0, 200)}`);
    }
  }
  await supabase.from('linkedin_received_requests')
    .update({ status: action === 'accept' ? 'accepted' : 'declined', handled_at: new Date().toISOString() })
    .eq('account_id', account.id)
    .eq('request_id', requestId);
  return { handled: true, action, request_id: requestId };
}

async function withdrawLinkedInInvite(supabase: any, org: string, account: any, linkedinUrl: string, recipientId?: string | null) {
  const slug = extractLinkedInSlug(linkedinUrl);
  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) return { withdrawn: false, reason: 'Unipile v2 API key not configured' };
    const client = createUnipileV2Client({ apiKey });
    let targetId = recipientId ?? null;
    if (!targetId && slug) {
      const prof = await getV2LinkedInProfile(client, account.unipile_account_id, slug, false).catch(() => null);
      targetId = prof?.id ?? null;
    }
    if (!targetId) return { withdrawn: false, reason: 'Could not resolve recipient ID' };
    const pending = await listV2PendingSentRequests(client, account.unipile_account_id, 5);
    const reqId = pending.get(targetId);
    if (!reqId) return { withdrawn: false, reason: 'No pending sent invite found' };
    const res = await cancelV2RelationRequest(client, account.unipile_account_id, reqId);
    return { withdrawn: res.success, request_id: reqId, ...(res.error ? { error: res.error } : {}) };
  }

  // Unipile v1 fallback
  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) return { withdrawn: false, reason: 'Unipile v1 DSN/API key not configured' };
  const listRes = await fetch(`${dsn}/api/v1/users/invite/sent?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=100`, {
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  if (!listRes.ok) return { withdrawn: false, reason: `Sent invites lookup failed (${listRes.status})` };
  const data = await listRes.json();
  const items = Array.isArray(data?.items) ? data.items : Array.isArray(data?.data) ? data.data : [];
  const match = items.find((i: any) =>
    (recipientId && (i.invited_user_id === recipientId || i.user_id === recipientId)) ||
    (slug && String(i.invited_user_public_id || i.public_identifier || '').toLowerCase() === slug.toLowerCase()),
  );
  if (!match?.id) return { withdrawn: false, reason: 'No pending sent invite found' };
  const delRes = await fetch(`${dsn}/api/v1/users/invite/sent/${encodeURIComponent(match.id)}?account_id=${encodeURIComponent(account.unipile_account_id)}`, {
    method: 'DELETE',
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
  });
  return { withdrawn: delRes.ok, request_id: String(match.id) };
}

async function engageLatestLinkedInPost(
  supabase: any,
  org: string,
  account: any,
  linkedinUrl: string,
  opts: { mode: 'like' | 'comment'; reaction?: string; comment?: string; postIdOverride?: string; maxAgeDays?: number },
) {
  const slug = extractLinkedInSlug(linkedinUrl);
  if (!slug && !opts.postIdOverride) throw new Error('Invalid LinkedIn URL.');
  const maxAgeMs = Math.max(1, Number(opts.maxAgeDays) || 30) * 86_400_000;
  const isFresh = (iso: string | null) => !iso || (Date.now() - new Date(iso).getTime()) <= maxAgeMs;
  const reaction = (['like', 'celebrate', 'support', 'love', 'insightful', 'funny'].includes(String(opts.reaction || '').toLowerCase())
    ? String(opts.reaction).toLowerCase()
    : 'like') as 'like' | 'celebrate' | 'support' | 'love' | 'insightful' | 'funny';

  if (account.api_version === 'v2') {
    const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
    if (!apiKey) throw new Error('Unipile v2 API key not configured.');
    const client = createUnipileV2Client({ apiKey });
    let post: { id: string; text: string; url: string | null; created_at: string | null } | null = opts.postIdOverride
      ? { id: opts.postIdOverride, text: '', url: null, created_at: null }
      : null;
    if (!post) {
      const prof = await getV2LinkedInProfile(client, account.unipile_account_id, slug, false);
      const userId = prof?.id || slug;
      const posts = await listV2UserPosts(client, account.unipile_account_id, userId, 5);
      post = posts.find((p) => isFresh(p.created_at)) ?? null;
      if (!post) return { skipped: true, reason: `No LinkedIn post in the last ${Math.max(1, Number(opts.maxAgeDays) || 30)} days` };
    }
    const res = opts.mode === 'like'
      ? await reactV2Post(client, account.unipile_account_id, post.id, reaction)
      : await commentV2Post(client, account.unipile_account_id, post.id, opts.comment || '');
    if (!res.success) throw new Error(res.error || `Failed to ${opts.mode} LinkedIn post.`);
    return { skipped: false, post_id: post.id, post_url: post.url, post_text: post.text.slice(0, 1500), external_id: res.externalId ?? null };
  }

  // Unipile v1 fallback
  const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
  const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
  if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
  let post: { id: string; text: string; url: string | null; created_at: string | null } | null = opts.postIdOverride
    ? { id: opts.postIdOverride, text: '', url: null, created_at: null }
    : null;
  if (!post) {
    const profRes = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(account.unipile_account_id)}`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    });
    if (!profRes.ok) throw new Error(`LinkedIn profile lookup failed (${profRes.status}).`);
    const prof = await profRes.json();
    const providerId = prof?.provider_id || prof?.id;
    if (!providerId) throw new Error(`Could not resolve LinkedIn user "${slug}".`);
    const postsRes = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(providerId)}/posts?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=5`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    });
    if (!postsRes.ok) throw new Error(`LinkedIn posts lookup failed (${postsRes.status}).`);
    const pData = await postsRes.json();
    const items = Array.isArray(pData?.items) ? pData.items : Array.isArray(pData?.data) ? pData.data : [];
    const found = items.find((p: any) => (p?.social_id || p?.id) && isFresh(p?.date || p?.created_at || null));
    if (!found) return { skipped: true, reason: `No LinkedIn post in the last ${Math.max(1, Number(opts.maxAgeDays) || 30)} days` };
    post = { id: String(found.social_id || found.id), text: String(found.text || ''), url: found.share_url || found.url || null, created_at: found.date || found.created_at || null };
  }
  if (opts.mode === 'like') {
    const res = await fetch(`${dsn}/api/v1/posts/reaction`, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ account_id: account.unipile_account_id, post_id: post.id, reaction_type: reaction }),
    });
    if (!res.ok) throw new Error(`LinkedIn reaction failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    return { skipped: false, post_id: post.id, post_url: post.url, post_text: post.text.slice(0, 1500) };
  }
  const res = await fetch(`${dsn}/api/v1/posts/${encodeURIComponent(post.id)}/comments`, {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ account_id: account.unipile_account_id, text: opts.comment || '' }),
  });
  if (!res.ok) throw new Error(`LinkedIn comment failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const out = await res.json();
  return { skipped: false, post_id: post.id, post_url: post.url, post_text: post.text.slice(0, 1500), external_id: out?.comment_id ?? out?.id ?? null };
}

async function execNode(supabase: any, run: any, node: Node, ctx: Ctx, keysCache: Map<string, ProviderKeys>): Promise<StepResult> {
  const c = node.config ?? {};
  const org = run.organization_id;
  switch (node.type) {
    case 'agent':
    case 'ai': {
      // Resolve the inputs into a synthetic row, then reuse the table AI runner (saved agents included).
      const data: Record<string, unknown> = {};
      let config: Record<string, unknown>;
      if (node.type === 'agent') {
        if (!c.agent_id) throw new Error('Pick an agent.');
        const inputMap: Record<string, string> = {};
        for (const [name, tpl] of Object.entries(c.input_map ?? {})) { data[name] = fill(tpl, ctx); inputMap[name] = name; }
        config = { agent_id: c.agent_id, input_map: inputMap };
      } else {
        const prompt = fill(c.prompt, ctx);
        if (!prompt.trim()) throw new Error('The prompt is empty.');
        config = { use_case: c.use_case ?? 'content', prompt, model: c.model, categories: c.categories ?? [], outputs: c.outputs ?? [], max_results: c.max_results ?? 5 };
      }
      const columns = Object.keys(data).map((k) => ({ key: k, name: k }));
      if (await aiEngine(supabase, org) === 'agent') {
        const spec = await resolveAiSpec(supabase, config, org);
        const taskId = await queueInline(supabase, org, {
          title: `Workflow step "${node.label ?? (node.type === 'agent' ? 'Agent' : 'AI')}"${ctx.contact?.display_name ? ` for ${ctx.contact.display_name}` : ''}`,
          spec, rows: [{ row_id: 1, label: String(ctx.contact?.display_name ?? ctx.contact?.company ?? 'This record'), data }],
          input_map: (config.input_map as Record<string, string>) ?? {}, columns,
          ...(run.id ? { workflow_run_id: run.id, node_id: node.id } : { test: true }),
        });
        return { output: { pending: true, task_id: taskId, waiting_on: 'your agent' }, wait_until: new Date(Date.now() + AGENT_WAIT_H * 3600_000).toISOString() };
      }
      const runner = await makeAi(supabase, { config }, columns, org);
      const r = await runner({ id: 0, data, cell_meta: {} } as Row);
      if (r.outcome === 'error') throw new Error(String(r.meta.error ?? 'AI step failed'));
      return { output: { value: r.value, ...(r.fields ?? {}), found: r.outcome === 'found', sources: r.meta.sources ?? [] } };
    }
    case 'waterfall': {
      if (!keysCache.has(org)) keysCache.set(org, await providerKeys(supabase, org));
      const data: Record<string, unknown> = {};
      const inputs: Record<string, string> = {};
      for (const [k, tpl] of Object.entries(c.inputs ?? {})) { data[k] = fill(tpl, ctx); inputs[k] = k; }
      const runner = makeWaterfall({ config: { kind: c.kind ?? 'email', providers: c.providers ?? null, inputs } }, keysCache.get(org)!, { supabase, organizationId: org });
      const r = await runner({ id: 0, data, cell_meta: {} } as Row);
      if (r.outcome === 'error') throw new Error(String(r.meta.error ?? 'Waterfall failed'));
      // Everything else the winning provider returned, by key: {{email.job_title}}, {{email.company}}...
      const extra = Object.fromEntries(WATERFALL_FIELDS.map((f) => [f.key, r.fields?.[f.name] ?? null]));
      return { output: { value: r.value, found: r.outcome === 'found', provider: r.meta.provider ?? null, ...extra, steps: r.meta.steps ?? [] } };
    }
    case 'condition': {
      const rules: Array<{ left: string; op: string; value?: string }> = c.rules ?? [];
      const test = (r: { left: string; op: string; value?: string }) => {
        const raw = lookup(ctx, String(r.left ?? '').replace(/^\{\{|\}\}$/g, ''));
        const l = fmt(raw).trim().toLowerCase();
        const v = String(r.value ?? '').trim().toLowerCase();
        switch (r.op) {
          case 'is_empty': return raw == null || l === '';
          case 'not_empty': return !(raw == null || l === '');
          case 'equals': return l === v;
          case 'not_equals': return l !== v;
          case 'contains': return l.includes(v);
          case 'not_contains': return !l.includes(v);
          case 'is_true': return raw === true || ['true', 'yes', '1'].includes(l);
          case 'is_false': return raw === false || ['false', 'no', '0', ''].includes(l);
          case 'gt': return Number(l) > Number(v);
          case 'lt': return Number(l) < Number(v);
          default: return false;
        }
      };
      const results = rules.map(test);
      const pass = rules.length === 0 ? true : c.match === 'any' ? results.some(Boolean) : results.every(Boolean);
      return { output: { result: pass, rules: rules.map((r, i) => ({ ...r, passed: results[i] })) }, next: pass ? 'yes' : 'no' };
    }
    case 'find_or_create_contact': {
      const row: Record<string, unknown> = { source: 'workflow' };
      for (const f of [...CONTACT_FIELDS, 'display_name']) if (c.fields?.[f]) { const v = fill(c.fields[f], ctx).trim(); if (v) row[f] = v; }
      if (!row.primary_email && !row.primary_linkedin_url) throw new Error('Map an email or LinkedIn URL to find or create the contact.');
      const { data, error } = await supabase.rpc('bulk_import_contacts', {
        p_organization_id: org, p_rows: [row], p_list_id: null, p_dedupe_on_email: true, p_default_source: 'workflow', p_log_activity: true,
      });
      if (error) throw new Error(error.message);
      const r = (data ?? [])[0];
      if (!r?.contact_id) throw new Error('The contact could not be created (invalid data).');
      ctx.contact = await loadContact(supabase, org, r.contact_id);
      return { output: { contact_id: r.contact_id, status: r.status } };
    }
    case 'update_contact': {
      if (!ctx.contact?.id) throw new Error('No contact in this run. Start from a list trigger or add "Find or create contact" first.');
      const patch: Record<string, unknown> = {};
      for (const f of CONTACT_FIELDS) if (c.fields?.[f]) { const v = fill(c.fields[f], ctx).trim(); if (v) patch[f] = v; }
      const custom: Record<string, unknown> = {};
      for (const cf of (c.custom_fields ?? []) as Array<{ key: string; value: string }>) {
        if (cf?.key && /^[a-zA-Z0-9_ -]{1,60}$/.test(cf.key)) { const v = fill(cf.value, ctx); if (v !== '') custom[cf.key] = v; }
      }
      if (Object.keys(custom).length) patch.custom_fields = { ...(ctx.contact.custom_fields ?? {}), ...custom };
      if (!Object.keys(patch).length) return { output: { updated: [] }, skip: true };
      const { error } = await supabase.from('crm_contacts').update(patch).eq('id', ctx.contact.id).eq('organization_id', org);
      if (error) throw new Error(error.message);
      ctx.contact = { ...ctx.contact, ...patch };
      return { output: { updated: Object.keys(patch).flatMap((k) => (k === 'custom_fields' ? Object.keys(custom) : [k])) } };
    }
    case 'add_to_list': {
      if (!ctx.contact?.id) throw new Error('No contact in this run.');
      if (!c.list_id) throw new Error('Pick a list.');
      const { data, error } = await supabase.rpc('add_list_members', { p_organization_id: org, p_list_id: c.list_id, p_contact_ids: [ctx.contact.id] });
      if (error) throw new Error(error.message);
      return { output: { added: (Array.isArray(data) ? data[0]?.added : data?.added) ?? 0 } };
    }
    case 'add_to_table': {
      if (!c.table_id) throw new Error('Pick a table.');
      const { data: targetList } = await supabase
        .from('lead_lists')
        .select('id, source_type')
        .eq('id', c.table_id)
        .eq('organization_id', org)
        .maybeSingle();
      if (!targetList) throw new Error('The table was deleted.');
      if (targetList.source_type !== 'table') {
        if (!ctx.contact?.id) throw new Error('No contact in this run.');
        const { data, error } = await supabase.rpc('add_list_members', { p_organization_id: org, p_list_id: c.table_id, p_contact_ids: [ctx.contact.id] });
        if (error) throw new Error(error.message);
        return { output: { added: ((Array.isArray(data) ? data[0]?.added : data?.added) ?? 0) > 0, table_id: c.table_id } };
      }
      const rowData: Record<string, unknown> = {};
      const cName = ctx.contact?.display_name || ctx.trigger?.sender_name || '';
      const cLinkedin = ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '';
      const cEmail = ctx.contact?.primary_email || ctx.trigger?.email || ctx.trigger?.row?.email || '';
      const cTitle = ctx.contact?.job_title || ctx.trigger?.sender_headline || '';
      const cCompany = ctx.contact?.company || '';
      if (cName) rowData.name = cName;
      if (cLinkedin) rowData.linkedin_url = cLinkedin;
      if (cEmail) rowData.email = cEmail;
      if (cTitle) rowData.headline = cTitle;
      if (cCompany) rowData.company = cCompany;
      if (ctx.trigger?.invitation_message) rowData.invitation_message = ctx.trigger.invitation_message;
      for (const m of (c.fields ?? []) as Array<{ key: string; value: string }>) {
        if (m?.key) {
          const val = fill(m.value ?? '', ctx).trim();
          if (val) rowData[m.key] = val;
        }
      }
      const dedupeKey = String(cLinkedin || cEmail || ctx.contact?.id || crypto.randomUUID()).toLowerCase().trim();
      const { data: row, error } = await supabase
        .from('list_rows')
        .upsert(
          { list_id: c.table_id, organization_id: org, data: rowData, cell_meta: {}, dedupe_key: dedupeKey, contact_id: ctx.contact?.id ?? null },
          { onConflict: 'list_id,dedupe_key' },
        )
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      return { output: { added: true, table_id: c.table_id, row_id: row?.id ?? null, fields: Object.keys(rowData) } };
    }
    case 'enroll_sequence': {
      if (!ctx.contact?.id) throw new Error('No contact in this run.');
      if (!c.sequence_id) throw new Error('Pick a sequence.');
      if (!ctx.contact.primary_email) return { output: { enrolled: false, reason: 'No email on the contact' }, skip: true };
      // A workflow-fed sequence can be picked while it's a draft (Clay's "Enroll in campaign"),
      // but nobody enrolls until it's launched.
      const { data: seq } = await supabase.from('email_sequences').select('status').eq('id', c.sequence_id).eq('organization_id', org).maybeSingle();
      if (!seq) throw new Error('The sequence was deleted.');
      if (seq.status !== 'active') return { output: { enrolled: false, reason: `The sequence is ${seq.status}. Launch it and people who reach this step enroll.` }, skip: true };
      const { data, error } = await supabase.rpc('create_email_enrollment_job', {
        p_org: org, p_sequence_id: c.sequence_id, p_list_ids: null, p_filters: null, p_delay_hours: null, p_created_by: run.created_by, p_contact_ids: [ctx.contact.id],
      });
      if (error) throw new Error(error.message);
      return { output: { enrollment_job_id: data?.jobId ?? null, queued: !!data?.queued } };
    }
    case 'enroll_campaign': {
      // Same path as the app: put the contact on one of the automation's static lists, then
      // initialize_campaign_leads enrolls with the automation's exclusion guards.
      if (!ctx.contact?.id) throw new Error('No contact in this run.');
      if (!c.campaign_id) throw new Error('Pick a LinkedIn automation.');
      // Campaigns can mix LinkedIn, email, WhatsApp and Instagram steps: any way to reach them will do.
      if (!reachable(ctx.contact)) return { output: { enrolled: false, reason: 'No LinkedIn URL, email, phone or Instagram on the contact' }, skip: true };
      const { data: camp } = await supabase.from('linkedin_campaigns').select('id, status, lead_list_id, lead_list_ids').eq('id', c.campaign_id).eq('organization_id', org).maybeSingle();
      if (!camp) throw new Error('The automation was deleted.');
      const ids: string[] = camp.lead_list_ids?.length ? camp.lead_list_ids : camp.lead_list_id ? [camp.lead_list_id] : [];
      const { data: lists } = ids.length ? await supabase.from('lead_lists').select('id, is_smart, source_type, status').in('id', ids) : { data: [] };
      const target = (lists ?? []).find((l: any) => !l.is_smart && l.source_type !== 'smart' && l.source_type !== 'table' && l.status !== 'archived');
      if (!target) throw new Error('This automation has no static list to add people to.');
      const { error: addErr } = await supabase.rpc('add_list_members', { p_organization_id: org, p_list_id: target.id, p_contact_ids: [ctx.contact.id] });
      if (addErr) throw new Error(addErr.message);
      if (camp.status !== 'active') return { output: { list_id: target.id, enrolled: false, reason: `Automation is ${camp.status}; they enroll when it starts` } };
      const { data: init, error } = await supabase.rpc('initialize_campaign_leads', { p_campaign_id: camp.id });
      if (error) throw new Error(error.message);
      const r0 = Array.isArray(init) ? init[0] : init;
      const { data: prog } = await supabase.from('campaign_lead_progress').select('status').eq('campaign_id', camp.id).eq('contact_id', ctx.contact.id).maybeSingle();
      return { output: { list_id: target.id, enrolled: !!prog, status: prog?.status ?? null, excluded_in_batch: r0?.leads_excluded ?? 0 } };
    }
    case 'reply_to_comment': {
      const lead = await leadForStep(supabase, org, ctx);
      try {
        const r = await replyToLeadComment(supabase, lead.id, c);
        return { output: { replied: r.done, status: r.status, detail: r.detail, person: lead.commenter_name }, skip: !!r.skipped };
      } catch (error) {
        const seconds = run.trigger_type === 'comment_keyword' ? leadMagnetRetrySeconds(error) : null;
        const retryAt = Date.now() + (seconds ?? 0) * 1000;
        if (seconds !== null && retryAt < Date.parse(run.created_at) + 24 * 60 * 60 * 1000) {
          return { output: { replied: false, detail: 'LinkedIn rate limit; waiting to retry' }, retry_at: new Date(retryAt).toISOString() };
        }
        throw error;
      }
    }
    case 'send_dm': {
      const lead = await leadForStep(supabase, org, ctx);
      const r = await sendLeadDm(supabase, lead.id, c);
      const output = { sent: r.done, status: r.status, detail: r.detail, person: lead.commenter_name };
      if (run.trigger_type === 'comment_keyword' && c.wait_for_connection) {
        const { data: delivery, error } = await supabase.from('unipile_leads')
          .select('dm_sent_at, status').eq('id', lead.id).eq('organization_id', org).maybeSingle();
        if (error) throw error;
        if (!delivery) throw new Error('Lead magnet delivery record no longer exists.');
        if (delivery.dm_sent_at) return { output: { ...output, sent: true } };
        if (['dm_failed', 'skipped'].includes(delivery.status)) throw new Error('The resource DM did not send. No follow-up was started.');
        const intervalMinutes = delivery.status === 'awaiting_connection' ? 30 : 5;
        const retryAt = Date.now() + intervalMinutes * 60 * 1000;
        if (retryAt >= Date.parse(run.created_at) + 7 * 24 * 60 * 60 * 1000) {
          throw new Error('The connection and delivery window closed. No follow-up was started.');
        }
        return { output: { ...output, sent: false, detail: 'Waiting for the resource DM to send' }, retry_at: new Date(retryAt).toISOString() };
      }
      return { output, skip: !!r.skipped };
    }
    case 'linkedin_visit': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      if (!linkedinUrl) return { output: { visited: false, reason: 'No LinkedIn URL on the contact' }, skip: true };
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const res = await visitLinkedInProfile(supabase, org, account, linkedinUrl);
      return { output: { visited: true, channel: 'linkedin', action: 'visit_profile', to: linkedinUrl, account: account.display_name || account.username, ...res } };
    }
    case 'linkedin_like_post': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      const postIdOverride = fill(c.post_id ?? '', ctx).trim() || undefined;
      if (!linkedinUrl && !postIdOverride) return { output: { reacted: false, reason: 'No LinkedIn URL on the contact' }, skip: true };
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const res = await engageLatestLinkedInPost(supabase, org, account, linkedinUrl, {
        mode: 'like', reaction: c.reaction || 'like', postIdOverride, maxAgeDays: Number(c.max_age_days) || 30,
      });
      if (res.skipped) return { output: { reacted: false, reason: res.reason }, skip: true };
      return { output: { reacted: true, reaction: c.reaction || 'like', channel: 'linkedin', to: linkedinUrl, account: account.display_name || account.username, post_id: res.post_id, post_url: res.post_url, post_text: res.post_text } };
    }
    case 'linkedin_comment_post': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      const postIdOverride = fill(c.post_id ?? '', ctx).trim() || undefined;
      if (!linkedinUrl && !postIdOverride) return { output: { commented: false, reason: 'No LinkedIn URL on the contact' }, skip: true };
      const comment = fill(c.comment ?? '', ctx).trim();
      if (!comment) throw new Error('Write a comment (or reference an AI step output).');
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const res = await engageLatestLinkedInPost(supabase, org, account, linkedinUrl, {
        mode: 'comment', comment, postIdOverride, maxAgeDays: Number(c.max_age_days) || 30,
      });
      if (res.skipped) return { output: { commented: false, reason: res.reason }, skip: true };
      return { output: { commented: true, comment, channel: 'linkedin', to: linkedinUrl, account: account.display_name || account.username, post_id: res.post_id, post_url: res.post_url, post_text: res.post_text } };
    }
    case 'linkedin_if_open_profile': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      if (!linkedinUrl) return { output: { is_open_profile: false, reason: 'No LinkedIn URL on the contact' }, next: 'no' };
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const info = await inspectLinkedInProfile(supabase, org, account, linkedinUrl);
      return { output: { ...info, to: linkedinUrl, account: account.display_name || account.username }, next: info.is_open_profile ? 'yes' : 'no' };
    }
    case 'linkedin_if_connected': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      if (!linkedinUrl) return { output: { is_connected: false, reason: 'No LinkedIn URL on the contact' }, next: 'no' };
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const info = await inspectLinkedInProfile(supabase, org, account, linkedinUrl);
      const waitDays = Math.max(0, Math.min(60, Number(c.wait_days ?? 0)));
      const withdrawOnTimeout = c.withdraw_on_timeout !== false;

      if (info.is_connected) {
        return { output: { ...info, accepted: true, to: linkedinUrl, account: account.display_name || account.username }, next: 'yes' };
      }

      // Single-step test (run.id === null) or immediate check (wait_days === 0): evaluate right away.
      if (!run.id || waitDays <= 0) {
        return {
          output: {
            ...info,
            to: linkedinUrl,
            account: account.display_name || account.username,
            wait_days: waitDays,
            withdraw_on_timeout: withdrawOnTimeout,
          },
          next: 'no',
        };
      }

      // Live run with a wait window: check every 6h until accepted or deadline passes.
      const stateKey = `__wait_${node.id}`;
      const existing = ctx[stateKey] as { deadline?: number; checks?: number } | undefined;
      const now = Date.now();
      const deadline = existing?.deadline ?? (now + waitDays * 86_400_000);
      const checks = (existing?.checks ?? 0) + 1;
      ctx[stateKey] = { deadline, checks };

      if (now < deadline) {
        const nextCheckMs = Math.min(deadline, now + 6 * 3600_000);
        return {
          output: {
            ...info,
            waiting: true,
            checks,
            wait_days: waitDays,
            deadline: new Date(deadline).toISOString(),
            next_check_at: new Date(nextCheckMs).toISOString(),
            to: linkedinUrl,
            account: account.display_name || account.username,
          },
          retry_at: new Date(nextCheckMs).toISOString(),
        };
      }

      // Deadline reached without acceptance: optionally withdraw the pending invite, then route to 'no'.
      let withdrawResult: Record<string, unknown> = { withdrawn: false };
      if (withdrawOnTimeout) {
        withdrawResult = await withdrawLinkedInInvite(supabase, org, account, linkedinUrl, info.recipient_id).catch((e) => ({
          withdrawn: false,
          error: (e as Error).message,
        }));
      }
      delete ctx[stateKey];
      return {
        output: {
          ...info,
          timed_out: true,
          waited_days: waitDays,
          checks,
          ...withdrawResult,
          to: linkedinUrl,
          account: account.display_name || account.username,
        },
        next: 'no',
      };
    }
    case 'linkedin_accept_request':
    case 'linkedin_decline_request': {
      const action = node.type === 'linkedin_accept_request' ? 'accept' : 'decline';
      const accountId = c.account_id || ctx.trigger?.account_id || undefined;
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], accountId);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      let requestId = String(fill(c.request_id ?? '', ctx) || ctx.trigger?.request_id || '').trim();
      if (!requestId) {
        const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
        const slug = linkedinUrl ? extractLinkedInSlug(linkedinUrl).toLowerCase() : '';
        if (slug) {
          const pending = await listReceivedLinkedInRequests(supabase, org, account);
          const match = pending.find((p) => (p.sender_public_id || '').toLowerCase() === slug);
          if (match) requestId = match.request_id;
        }
      }
      if (!requestId) return { output: { handled: false, action, reason: 'No pending connection request found for this contact' }, skip: true };
      const res = await respondLinkedInRequest(supabase, org, account, requestId, action);
      return { output: { ...res, channel: 'linkedin', account: account.display_name || account.username } };
    }
    case 'linkedin_connect': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      if (!linkedinUrl) return { output: { sent: false, reason: 'No LinkedIn URL on the contact' }, skip: true };
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      const note = fill(c.note ?? '', ctx).trim().slice(0, 300);
      const res = await sendLinkedInConnection(supabase, org, account, linkedinUrl, note);
      return { output: { sent: true, channel: 'linkedin', action: 'connect', to: linkedinUrl, note: note || null, account: account.display_name || account.username, ...res } };
    }
    case 'linkedin_message': {
      const linkedinUrl = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      if (!linkedinUrl) return { output: { sent: false, reason: 'No LinkedIn URL on the contact' }, skip: true };
      const message = fill(c.message ?? '', ctx).trim();
      if (!message) throw new Error('Write a LinkedIn message.');
      const account = await resolveUnipileAccount(supabase, org, ['LINKEDIN', 'linkedin'], c.account_id || undefined);
      if (!account) throw new Error('No connected LinkedIn account. Connect one in Settings → Senders.');
      if (c.inmail) {
        const subject = fill(c.subject ?? '', ctx).trim() || undefined;
        const slug = extractLinkedInSlug(linkedinUrl);
        if (!slug) throw new Error('Invalid LinkedIn URL.');
        if (account.api_version === 'v2') {
          const apiKey = await v2ApiKeyForAccount(supabase, org, account.id);
          if (!apiKey) throw new Error('Unipile v2 API key not configured.');
          const client = createUnipileV2Client({ apiKey });
          const prof = await getV2LinkedInProfile(client, account.unipile_account_id, slug, false);
          if (!prof?.id) throw new Error(`Could not resolve LinkedIn profile "${slug}".`);
          const res = await sendV2LinkedInMessage(client, account.unipile_account_id, prof.id, message, { inmail: true, subject });
          if (!res.success) throw new Error(res.error || 'Failed to send LinkedIn InMail.');
          return { output: { sent: true, channel: 'linkedin', inmail: true, subject: subject ?? null, to: linkedinUrl, external_id: res.externalId ?? null, account: account.display_name || account.username } };
        }
        const dsn = normalizeDsnUrl(account.dsn_url || Deno.env.get('UNIPILE_DSN') || '');
        const apiKey = Deno.env.get('UNIPILE_API_KEY') || '';
        if (!dsn || !apiKey) throw new Error('Unipile v1 DSN/API key not configured.');
        const profRes = await fetch(`${dsn}/api/v1/users/${encodeURIComponent(slug)}?account_id=${encodeURIComponent(account.unipile_account_id)}`, {
          headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
        });
        if (!profRes.ok) throw new Error(`LinkedIn profile lookup failed (${profRes.status}).`);
        const prof = await profRes.json();
        const providerId = prof?.provider_id || prof?.id;
        if (!providerId) throw new Error(`Could not resolve LinkedIn user "${slug}".`);
        const fd = new FormData();
        fd.append('account_id', account.unipile_account_id);
        fd.append('attendees_ids', providerId);
        fd.append('text', message);
        fd.append('linkedin[inmail]', 'true');
        if (subject) fd.append('subject', subject);
        const sendRes = await fetch(`${dsn}/api/v1/chats`, { method: 'POST', headers: { 'X-API-KEY': apiKey }, body: fd });
        if (!sendRes.ok) throw new Error(`LinkedIn InMail failed (${sendRes.status}): ${(await sendRes.text()).slice(0, 200)}`);
        const sent = await sendRes.json();
        return { output: { sent: true, channel: 'linkedin', inmail: true, subject: subject ?? null, to: linkedinUrl, external_id: sent?.chat_id ?? null, account: account.display_name || account.username } };
      }
      const router = makeChannelRouter(supabase);
      const res = await router.sendMessage(account.id, {
        id: crypto.randomUUID(),
        organizationId: org,
        contactId: ctx.contact?.id ?? '',
        channel: 'linkedin',
        recipientExternalId: linkedinUrl,
        recipientDisplayName: ctx.contact?.display_name ?? undefined,
        content: message,
        contentType: 'text',
        senderType: 'automation',
        metadata: { workflow_id: run.workflow_id, workflow_run_id: run.id },
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send LinkedIn message.');
      return { output: { sent: true, channel: 'linkedin', inmail: false, to: linkedinUrl, external_id: res.externalMessageId ?? null, account: account.display_name || account.username } };
    }
    case 'send_email': {
      const email = String(ctx.contact?.primary_email || ctx.trigger?.email || ctx.trigger?.row?.email || '').trim();
      if (!email) return { output: { sent: false, reason: 'No email on the contact' }, skip: true };
      const subject = fill(c.subject ?? '', ctx).trim();
      const body = fill(c.body ?? '', ctx).trim();
      if (!subject || !body) throw new Error('Set both email subject and body.');
      const router = makeChannelRouter(supabase);
      const senderSpec = String(c.sender_id ?? '').trim();

      if (senderSpec.startsWith('unipile:')) {
        const accountId = senderSpec.slice('unipile:'.length);
        const res = await router.sendMessage(accountId, {
          id: crypto.randomUUID(),
          organizationId: org,
          contactId: ctx.contact?.id ?? '',
          channel: 'email',
          recipientExternalId: email,
          recipientDisplayName: ctx.contact?.display_name ?? undefined,
          emailSubject: subject,
          content: body,
          contentType: 'text',
          senderType: 'automation',
          metadata: { workflow_id: run.workflow_id, workflow_run_id: run.id },
        });
        if (!res.success) throw new Error(res.error?.message || 'Failed to send email.');
        return { output: { sent: true, channel: 'email', to: email, subject, external_id: res.externalMessageId ?? null } };
      }

      // SMTP mailbox (explicit mailbox:<id> or first active mailbox; falls back to first Unipile email account)
      let mailboxId = senderSpec.startsWith('mailbox:') ? senderSpec.slice('mailbox:'.length) : '';
      if (!mailboxId) {
        const { data: mb } = await supabase
          .from('email_mailboxes')
          .select('id')
          .eq('organization_id', org)
          .in('status', ['active', 'connected', 'verified'])
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        mailboxId = mb?.id ?? '';
      }
      if (mailboxId) {
        const res = await router.sendViaSMTP({
          id: crypto.randomUUID(),
          organizationId: org,
          contactId: ctx.contact?.id ?? '',
          channel: 'email',
          recipientExternalId: email,
          recipientDisplayName: ctx.contact?.display_name ?? undefined,
          emailSubject: subject,
          content: body,
          contentType: 'text',
          senderType: 'automation',
          metadata: { mailboxId, workflow_id: run.workflow_id, workflow_run_id: run.id },
        });
        if (!res.success) throw new Error(res.error?.message || 'Failed to send email via mailbox.');
        return { output: { sent: true, channel: 'email', to: email, subject, mailbox_id: mailboxId, external_id: res.externalMessageId ?? null } };
      }

      const unipileEmail = await resolveUnipileAccount(supabase, org, ['GOOGLE', 'OUTLOOK', 'MAIL', 'EMAIL', 'google', 'outlook', 'mail', 'email']);
      if (!unipileEmail) throw new Error('No active email mailbox or connected email account. Add one in Settings → Email.');
      const res = await router.sendMessage(unipileEmail.id, {
        id: crypto.randomUUID(),
        organizationId: org,
        contactId: ctx.contact?.id ?? '',
        channel: 'email',
        recipientExternalId: email,
        recipientDisplayName: ctx.contact?.display_name ?? undefined,
        emailSubject: subject,
        content: body,
        contentType: 'text',
        senderType: 'automation',
        metadata: { workflow_id: run.workflow_id, workflow_run_id: run.id },
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send email.');
      return { output: { sent: true, channel: 'email', to: email, subject, external_id: res.externalMessageId ?? null } };
    }
    case 'instagram_dm': {
      const rawIg = String(ctx.contact?.instagram_url || ctx.trigger?.row?.instagram_url || '').trim();
      if (!rawIg) return { output: { sent: false, reason: 'No Instagram handle/URL on the contact' }, skip: true };
      const message = fill(c.message ?? '', ctx).trim();
      if (!message) throw new Error('Write an Instagram DM.');
      const account = await resolveUnipileAccount(supabase, org, ['INSTAGRAM', 'instagram'], c.account_id || undefined);
      if (!account) throw new Error('No connected Instagram account. Connect one in Settings → Senders.');
      const handle = extractInstagramHandle(rawIg);
      const router = makeChannelRouter(supabase);
      const res = await router.sendMessage(account.id, {
        id: crypto.randomUUID(),
        organizationId: org,
        contactId: ctx.contact?.id ?? '',
        channel: 'instagram',
        recipientExternalId: handle,
        recipientDisplayName: ctx.contact?.display_name ?? undefined,
        content: message,
        contentType: 'text',
        senderType: 'automation',
        metadata: { workflow_id: run.workflow_id, workflow_run_id: run.id },
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send Instagram DM.');
      return { output: { sent: true, channel: 'instagram', to: handle, external_id: res.externalMessageId ?? null, account: account.display_name || account.username } };
    }
    case 'whatsapp_message': {
      const phone = String(ctx.contact?.primary_phone || ctx.trigger?.row?.phone || '').trim();
      if (!phone) return { output: { sent: false, reason: 'No phone number on the contact' }, skip: true };
      const message = fill(c.message ?? '', ctx).trim();
      if (!message) throw new Error('Write a WhatsApp message.');
      const account = await resolveUnipileAccount(supabase, org, ['WHATSAPP', 'whatsapp'], c.account_id || undefined);
      if (!account) throw new Error('No connected WhatsApp account. Connect one in Settings → Senders.');
      const router = makeChannelRouter(supabase);
      const res = await router.sendMessage(account.id, {
        id: crypto.randomUUID(),
        organizationId: org,
        contactId: ctx.contact?.id ?? '',
        channel: 'whatsapp',
        recipientExternalId: phone,
        recipientDisplayName: ctx.contact?.display_name ?? undefined,
        content: message,
        contentType: 'text',
        senderType: 'automation',
        metadata: { workflow_id: run.workflow_id, workflow_run_id: run.id },
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send WhatsApp message.');
      return { output: { sent: true, channel: 'whatsapp', to: phone, external_id: res.externalMessageId ?? null, account: account.display_name || account.username } };
    }
    case 'company_signals': {
      // Recent buying signals for the contact's company (public signal library).
      const domain = fill(c.domain ?? '{{contact.company_website}}', ctx);
      const company = fill(c.company ?? '{{contact.company}}', ctx);
      const sigs = await signalsForCompany(supabase, { domain, company, types: c.signal_types ?? [], sinceDays: Number(c.since_days) || 180, limit: 5 });
      const latest = sigs[0] ?? null;
      return { output: { found: sigs.length > 0, count: sigs.length, latest_type: latest?.type ?? null, latest_title: latest?.title ?? null, latest_date: latest?.date ?? null, latest_amount: latest?.amount ?? null, latest_url: latest?.source_url ?? null, signals: sigs } };
    }
    case 'company_investors': {
      // Who funded the company, from its funding announcements (cached 30 days for everyone).
      const domain = fill(c.domain ?? '{{contact.company_website}}', ctx).trim();
      const company = fill(c.company ?? '{{contact.company}}', ctx).trim();
      if (!domain && !company) return { output: { found: false, count: 0, reason: 'No company domain or name' }, skip: true };
      const { investors, cached, sources } = await findInvestors(supabase, await vcContext(supabase, org), { domain, company });
      const lead = investors.find((i) => i.is_lead) ?? investors[0] ?? null;
      return { output: {
        found: investors.length > 0, count: investors.length, investor_names: investorsLabel(investors),
        lead_investor: lead?.name ?? null, lead_investor_website: lead?.domain ?? null,
        latest_round: lead?.round ?? null, latest_amount: lead?.amount ?? null, latest_date: lead?.announced_on ?? null,
        investors: investors.map((i) => ({ name: i.name, website: i.domain, round: i.round, amount: i.amount, date: i.announced_on, lead: i.is_lead, source_url: i.source_url })),
        sources, cached,
      } };
    }
    case 'vc_portfolio': {
      // A fund's portfolio companies and team, people who may introduce you first.
      const fund = fill(c.fund ?? '', ctx).trim();
      const website = fill(c.website ?? '', ctx).trim();
      if (!fund && !website) return { output: { found: false, reason: 'No fund name or website' }, skip: true };
      const f = await scrapeFund(supabase, await vcContext(supabase, org), { name: fund || undefined, domain: website || undefined });
      const first = f.people[0] ?? null;
      return { output: {
        found: f.portfolio.length > 0, fund: f.name, fund_website: f.domain, status: f.status, error: f.error,
        portfolio_count: f.portfolio.length, partner_count: f.people.length,
        portfolio_names: f.portfolio.slice(0, 30).map((p) => p.name).join(', '),
        first_contact_name: first?.name ?? null, first_contact_title: first?.title ?? null,
        first_contact_seniority: first ? SENIORITY_LABEL[first.seniority] : null, first_contact_linkedin: first?.linkedin_url ?? null,
        portfolio: f.portfolio.slice(0, 200), partners: f.people.map((p) => ({ ...p, seniority: SENIORITY_LABEL[p.seniority] })),
      } };
    }
    case 'slack': {
      const url = String(c.webhook_url ?? '');
      if (!/^https:\/\/hooks\.slack\.com\//.test(url)) throw new Error('Paste a Slack incoming webhook URL (https://hooks.slack.com/...).');
      const text = fill(c.text, ctx);
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error(`Slack answered ${res.status}`);
      return { output: { sent: true } };
    }
    case 'http': {
      const url = fill(c.url, ctx);
      if (!isPublicHttps(url)) throw new Error('The URL must be a public https address.');
      const method = ['POST', 'PUT', 'PATCH', 'GET'].includes(c.method) ? c.method : 'POST';
      const body = method === 'GET' ? undefined : fill(c.body ?? '{{contact}}', ctx);
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(20_000) });
      const text = (await res.text()).slice(0, 2000);
      if (!res.ok) throw new Error(`${url} answered ${res.status}: ${text.slice(0, 200)}`);
      let parsed: unknown = text;
      try { parsed = JSON.parse(text); } catch { /* keep text */ }
      return { output: { status: res.status, response: parsed } };
    }
    case 'delay': {
      const minutes = Math.min(60 * 24 * 30, Math.max(1, Number(c.minutes) || 60));
      return { output: { minutes }, wait_until: new Date(Date.now() + minutes * 60_000).toISOString() };
    }
    default:
      throw new Error(`Unknown step type "${node.type}"`);
  }
}

// ---------------------------------------------------------------------------
// Single-step test (the ▶ Test on each step). Steps that only read or compute run for real;
// steps that write (contacts, lists, outreach, Slack, HTTP) show what they would do instead.

const WRITE_STEPS = new Set([
  'find_or_create_contact', 'update_contact', 'add_to_list', 'add_to_table', 'enroll_sequence', 'enroll_campaign',
  'linkedin_visit', 'linkedin_like_post', 'linkedin_comment_post', 'linkedin_connect', 'linkedin_message', 'linkedin_accept_request', 'linkedin_decline_request',
  'send_email', 'instagram_dm', 'whatsapp_message',
  'slack', 'http', 'delay',
]);

async function previewNode(supabase: any, org: string, node: Node, ctx: Ctx): Promise<StepResult> {
  const c = node.config ?? {};
  const pick = (fields: Record<string, unknown> | undefined, keys: string[]) => {
    const out: Record<string, string> = {};
    for (const f of keys) if (fields?.[f]) { const v = fill(fields[f], ctx).trim(); if (v) out[f] = v; }
    return out;
  };
  switch (node.type) {
    case 'find_or_create_contact': {
      const row = pick(c.fields, [...CONTACT_FIELDS, 'display_name']);
      if (!row.primary_email && !row.primary_linkedin_url) throw new Error('Map an email or LinkedIn URL to find or create the contact.');
      return { output: { preview: true, would_find_or_create: row } };
    }
    case 'update_contact': {
      if (!ctx.contact?.id) throw new Error('No contact in this test. Pick a contact, or test "Find or create contact" first.');
      const patch: Record<string, unknown> = pick(c.fields, CONTACT_FIELDS);
      for (const cf of (c.custom_fields ?? []) as Array<{ key: string; value: string }>) if (cf?.key) { const v = fill(cf.value, ctx); if (v !== '') patch[`custom.${cf.key}`] = v; }
      return { output: { preview: true, would_update: patch }, skip: !Object.keys(patch).length };
    }
    case 'add_to_list': {
      if (!c.list_id) throw new Error('Pick a list.');
      const { data: l } = await supabase.from('lead_lists').select('name').eq('id', c.list_id).eq('organization_id', org).maybeSingle();
      return { output: { preview: true, would_add_to: l?.name ?? 'Deleted list', contact: ctx.contact?.display_name ?? null } };
    }
    case 'add_to_table': {
      if (!c.table_id) throw new Error('Pick a table.');
      const { data: tbl } = await supabase.from('lead_lists').select('name').eq('id', c.table_id).eq('organization_id', org).maybeSingle();
      return { output: { preview: true, would_add_to_table: tbl?.name ?? 'Deleted table', contact: ctx.contact?.display_name || ctx.trigger?.sender_name || null } };
    }
    case 'enroll_sequence': {
      if (!c.sequence_id) throw new Error('Pick a sequence.');
      const { data: seq } = await supabase.from('email_sequences').select('name, status').eq('id', c.sequence_id).eq('organization_id', org).maybeSingle();
      if (!seq) throw new Error('The sequence was deleted.');
      const reason = !ctx.contact?.primary_email ? 'No email on the contact' : seq.status !== 'active' ? `The sequence is ${seq.status}. Launch it first.` : null;
      return { output: { preview: true, sequence: seq.name, would_enroll: !reason, reason } };
    }
    case 'enroll_campaign': {
      if (!c.campaign_id) throw new Error('Pick a LinkedIn automation.');
      const { data: camp } = await supabase.from('linkedin_campaigns').select('name, status').eq('id', c.campaign_id).eq('organization_id', org).maybeSingle();
      if (!camp) throw new Error('The automation was deleted.');
      const reason = !reachable(ctx.contact) ? 'No LinkedIn URL, email, phone or Instagram on the contact' : camp.status !== 'active' ? `Automation is ${camp.status}; they'd be added to its list and enroll when it starts` : null;
      return { output: { preview: true, automation: camp.name, would_enroll: !reason, reason } };
    }
    case 'reply_to_comment': {
      const lead = await leadForStep(supabase, org, ctx);
      const linkedin = lead.post?.provider === 'LINKEDIN';
      return { output: { preview: true, person: lead.commenter_name, comment: lead.comment_text,
        would_reply: linkedin && !lead.comment_replied_at,
        reply: !linkedin ? 'Instagram comments get no public reply' : c.mode === 'link' ? 'The resource link' : lead.is_connected ? '"Sent to your DMs"' : '"Connect and DM me the keyword"' } };
    }
    case 'send_dm': {
      const lead = await leadForStep(supabase, org, ctx);
      return { output: { preview: true, person: lead.commenter_name, status: lead.status, message: String(c.message ?? '').slice(0, 2000),
        would_send: lead.post?.provider !== 'LINKEDIN' || lead.is_connected ? 'now' : c.wait_for_connection ? 'once they connect' : 'no (not connected)' } };
    }
    case 'linkedin_visit': {
      const to = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      return { output: { preview: true, channel: 'linkedin', action: 'visit_profile', to: to || null, would_visit: !!to, reason: to ? null : 'No LinkedIn URL on the contact' } };
    }
    case 'linkedin_like_post': {
      const to = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      return { output: { preview: true, channel: 'linkedin', action: 'like_latest_post', reaction: c.reaction || 'like', max_age_days: Number(c.max_age_days) || 30, to: to || null, would_react: !!to, reason: to ? null : 'No LinkedIn URL on the contact' } };
    }
    case 'linkedin_comment_post': {
      const to = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      const comment = fill(c.comment ?? '', ctx).trim();
      return { output: { preview: true, channel: 'linkedin', action: 'comment_latest_post', to: to || null, comment: comment.slice(0, 1000), would_comment: !!(to && comment), reason: !to ? 'No LinkedIn URL on the contact' : !comment ? 'Comment is empty' : null } };
    }
    case 'linkedin_accept_request':
    case 'linkedin_decline_request': {
      const action = node.type === 'linkedin_accept_request' ? 'accept' : 'decline';
      const reqId = String(fill(c.request_id ?? '', ctx) || ctx.trigger?.request_id || '').trim();
      const who = ctx.contact?.display_name || ctx.trigger?.sender_name || ctx.contact?.primary_linkedin_url || null;
      return { output: { preview: true, channel: 'linkedin', action, request_id: reqId || '(matched by LinkedIn URL at runtime)', person: who } };
    }
    case 'linkedin_connect': {
      const to = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      const note = fill(c.note ?? '', ctx).trim().slice(0, 300);
      return { output: { preview: true, channel: 'linkedin', action: 'connection_request', to: to || null, would_send: !!to, note: note || '(no note)', reason: to ? null : 'No LinkedIn URL on the contact' } };
    }
    case 'linkedin_message': {
      const to = String(ctx.contact?.primary_linkedin_url || ctx.trigger?.sender_linkedin_url || ctx.trigger?.row?.linkedin_url || '').trim();
      const message = fill(c.message ?? '', ctx).trim();
      const subject = c.inmail ? fill(c.subject ?? '', ctx).trim() : null;
      return { output: { preview: true, channel: 'linkedin', inmail: !!c.inmail, ...(subject ? { subject } : {}), to: to || null, would_send: !!(to && message), message: message.slice(0, 2000), reason: !to ? 'No LinkedIn URL on the contact' : !message ? 'Message is empty' : null } };
    }
    case 'send_email': {
      const to = String(ctx.contact?.primary_email || ctx.trigger?.email || ctx.trigger?.row?.email || '').trim();
      const subject = fill(c.subject ?? '', ctx).trim();
      const body = fill(c.body ?? '', ctx).trim();
      return { output: { preview: true, channel: 'email', to: to || null, would_send: !!(to && subject && body), subject, body: body.slice(0, 2000), reason: !to ? 'No email on the contact' : (!subject || !body) ? 'Subject and body required' : null } };
    }
    case 'instagram_dm': {
      const to = String(ctx.contact?.instagram_url || ctx.trigger?.row?.instagram_url || '').trim();
      const message = fill(c.message ?? '', ctx).trim();
      return { output: { preview: true, channel: 'instagram', to: to ? extractInstagramHandle(to) : null, would_send: !!(to && message), message: message.slice(0, 2000), reason: !to ? 'No Instagram handle/URL on the contact' : !message ? 'Message is empty' : null } };
    }
    case 'whatsapp_message': {
      const to = String(ctx.contact?.primary_phone || ctx.trigger?.row?.phone || '').trim();
      const message = fill(c.message ?? '', ctx).trim();
      return { output: { preview: true, channel: 'whatsapp', to: to || null, would_send: !!(to && message), message: message.slice(0, 2000), reason: !to ? 'No phone number on the contact' : !message ? 'Message is empty' : null } };
    }
    case 'slack': return { output: { preview: true, would_post: fill(c.text, ctx) } };
    case 'http': {
      const method = ['POST', 'PUT', 'PATCH', 'GET'].includes(c.method) ? c.method : 'POST';
      return { output: { preview: true, method, url: fill(c.url, ctx), body: method === 'GET' ? null : fill(c.body ?? '{{contact}}', ctx).slice(0, 4000) } };
    }
    case 'delay': return { output: { preview: true, would_wait_minutes: Math.min(60 * 24 * 30, Math.max(1, Number(c.minutes) || 60)) } };
    default: throw new Error(`No preview for "${node.type}"`);
  }
}

// ---------------------------------------------------------------------------
// Run loop

function nextNodes(g: Graph, id: string, branch?: 'yes' | 'no'): string[] {
  return g.edges.filter((e) => e.source === id && (!branch || (e.sourceHandle ?? 'yes') === branch)).map((e) => e.target);
}

const OUTREACH_STEPS = new Set([
  'linkedin_visit', 'linkedin_like_post', 'linkedin_comment_post', 'linkedin_connect', 'linkedin_message',
  'send_email', 'instagram_dm', 'whatsapp_message', 'enroll_sequence', 'enroll_campaign',
]);

async function contactReplySince(supabase: any, org: string, contactId: string | undefined, sinceIso: string | undefined) {
  if (!contactId || !sinceIso) return null;
  const { data } = await supabase
    .from('crm_messages')
    .select('id, created_at, content')
    .eq('organization_id', org)
    .eq('contact_id', contactId)
    .eq('direction', 'inbound')
    .gt('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

async function processRun(supabase: any, run: any, deadline: number, keysCache: Map<string, ProviderKeys>) {
  const g: Graph = run.graph ?? { nodes: [], edges: [] };
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const trigger = g.nodes.find((n) => n.type === 'trigger');
  const ctx: Ctx = { ...(run.context ?? {}) };
  if (!('trigger' in ctx)) ctx.trigger = run.input ?? {};
  if (!('contact' in ctx)) {
    let contactId = run.input?.contact_id;
    // A commenter is linked to People just after capture, so the row may predate the link.
    if (!contactId && run.input?.lead_id) {
      const { data: l } = await supabase.from('unipile_leads').select('crm_contact_id').eq('id', String(run.input.lead_id)).eq('organization_id', run.organization_id).maybeSingle();
      contactId = l?.crm_contact_id ?? null;
    }
    ctx.contact = await loadContact(supabase, run.organization_id, contactId);
  }
  let queue: string[] = run.next_node ? JSON.parse(run.next_node) : trigger ? nextNodes(g, trigger.id) : [];

  // Signal trigger: build {{signal.*}}, then apply the trigger's filters (signal types, list).
  if (!('signal' in ctx) && (run.trigger_type === 'signal' || run.input?.source_data)) {
    ctx.signal = await signalForMember(supabase, run.input?.source_data ?? {}, ctx.contact);
    const tc = trigger?.config ?? {};
    const types: string[] = Array.isArray(tc.signal_types) ? tc.signal_types : [];
    const reason = types.length && !types.includes(String(ctx.signal.type ?? '')) ? `Signal type "${ctx.signal.type ?? 'unknown'}" is not one this workflow listens to`
      : tc.list_id && run.input?.list_id && tc.list_id !== run.input.list_id ? 'The signal landed on a different list'
      : null;
    if (reason && run.trigger_type === 'signal') {
      await supabase.from('workflow_run_steps').insert({ run_id: run.id, organization_id: run.organization_id, node_id: trigger!.id, node_type: 'trigger', label: 'Trigger', status: 'skipped', output: { reason } });
      await supabase.from('workflow_runs').update({ context: ctx, status: 'done', error: null, finished_at: new Date().toISOString(), locked_until: null, next_node: '[]' }).eq('id', run.id);
      return;
    }
  }
  let steps = run.steps_done ?? 0;

  const save = (patch: Record<string, unknown>) =>
    supabase.from('workflow_runs').update({ context: ctx, next_node: JSON.stringify(queue), steps_done: steps, updated_at: new Date().toISOString(), ...patch }).eq('id', run.id);

  // Back from a wait with an AI step still pending: the agent never answered in time.
  const stuck = Object.entries(ctx).find(([, v]) => v && typeof v === 'object' && (v as any).pending === true && (v as any).task_id);
  if (stuck) {
    const [nodeId, out] = stuck as [string, any];
    const label = byId.get(nodeId)?.label ?? 'AI step';
    const msg = `No agent answered within ${AGENT_WAIT_H} hours. Start one with "aca work watch --agent claude" and run it again.`;
    await supabase.from('agent_tasks').update({ status: 'cancelled', result: { reason: 'The workflow run timed out' }, completed_at: new Date().toISOString(), claim_expires_at: null })
      .eq('id', out.task_id).in('status', ['open', 'claimed']);
    await supabase.from('workflow_run_steps').update({ status: 'failed', error: msg }).eq('run_id', run.id).eq('node_id', nodeId).eq('status', 'waiting');
    queue = [];
    await save({ status: 'failed', error: `${label}: ${msg}`, finished_at: new Date().toISOString(), locked_until: null, resume_at: null });
    return;
  }

  while (queue.length) {
    const { data: live } = await supabase.from('workflow_runs').select('status').eq('id', run.id).single();
    if (live?.status === 'cancelled') { await save({ finished_at: new Date().toISOString(), locked_until: null }); return; }
    if (Date.now() > deadline) { await save({ status: 'queued', locked_until: null }); return; }
    if (steps >= MAX_STEPS) { await save({ status: 'failed', error: `Stopped after ${MAX_STEPS} steps.`, finished_at: new Date().toISOString(), locked_until: null }); return; }

    const id = queue.shift()!;
    const node = byId.get(id);
    if (!node) continue;
    const t0 = Date.now();
    const inputPreview = node.type === 'ai' ? { prompt: fill(node.config?.prompt, ctx).slice(0, 2000) } : node.config ?? {};
    if (OUTREACH_STEPS.has(node.type) && trigger?.config?.stop_on_reply !== false && ctx.contact?.id && run.created_at) {
      const reply = await contactReplySince(supabase, run.organization_id, ctx.contact.id, run.created_at);
      if (reply) {
        await supabase.from('workflow_run_steps').insert({
          run_id: run.id, organization_id: run.organization_id, node_id: node.id, node_type: node.type, label: node.label ?? node.type,
          status: 'skipped', input: inputPreview,
          output: { stopped: true, reason: 'Contact replied — sequence stopped', reply_at: reply.created_at, reply_preview: String(reply.content ?? '').slice(0, 160) },
          ms: Date.now() - t0,
        });
        queue = [];
        await save({ status: 'done', finished_at: new Date().toISOString(), locked_until: null, resume_at: null });
        return;
      }
    }
    try {
      const r = await execNode(supabase, run, node, ctx, keysCache);
      ctx[node.id] = r.output;
      if (r.retry_at) {
        const { data: prevWait } = await supabase.from('workflow_run_steps')
          .select('id').eq('run_id', run.id).eq('node_id', node.id).eq('status', 'waiting').limit(1).maybeSingle();
        if (prevWait?.id) {
          await supabase.from('workflow_run_steps').update({ output: r.output, ms: Date.now() - t0 }).eq('id', prevWait.id);
        } else {
          await supabase.from('workflow_run_steps').insert({
            run_id: run.id, organization_id: run.organization_id, node_id: node.id, node_type: node.type, label: node.label ?? node.type,
            status: 'waiting', input: inputPreview, output: r.output, ms: Date.now() - t0,
          });
        }
        queue = [node.id, ...queue];
        await save({ status: 'waiting', resume_at: r.retry_at, locked_until: null });
        return;
      }
      steps++;
      const { data: prevWait } = await supabase.from('workflow_run_steps')
        .select('id').eq('run_id', run.id).eq('node_id', node.id).eq('status', 'waiting').limit(1).maybeSingle();
      if (prevWait?.id) {
        await supabase.from('workflow_run_steps').update({
          status: r.wait_until ? 'waiting' : r.skip ? 'skipped' : 'done', output: r.output, ms: Date.now() - t0,
        }).eq('id', prevWait.id);
      } else {
        await supabase.from('workflow_run_steps').insert({
          run_id: run.id, organization_id: run.organization_id, node_id: node.id, node_type: node.type, label: node.label ?? node.type,
          status: r.wait_until ? 'waiting' : r.skip ? 'skipped' : 'done', input: inputPreview, output: r.output, ms: Date.now() - t0,
        });
      }
      queue = [...nextNodes(g, node.id, r.next ?? undefined), ...queue];
      if (r.wait_until) { await save({ status: 'waiting', resume_at: r.wait_until, locked_until: null }); return; }
      await save({});
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      await supabase.from('workflow_run_steps').insert({
        run_id: run.id, organization_id: run.organization_id, node_id: node.id, node_type: node.type, label: node.label ?? node.type,
        status: 'failed', input: inputPreview, error: msg, ms: Date.now() - t0,
      });
      queue = [];
      await save({ status: 'failed', error: `${node.label ?? node.type}: ${msg}`, finished_at: new Date().toISOString(), locked_until: null });
      return;
    }
  }
  await save({ status: 'done', finished_at: new Date().toISOString(), locked_until: null, resume_at: null });
}

function kick() {
  return fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/workflow-runner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ action: 'work' }),
  }).catch((e) => console.error('kick workflow-runner failed', e));
}

async function work(supabase: any) {
  const deadline = Date.now() + BUDGET_MS;
  const keysCache = new Map<string, ProviderKeys>();
  let claimedAny = false;
  while (Date.now() < deadline - 15_000) {
    const { data: runs, error } = await supabase.rpc('claim_workflow_runs', { p_limit: CLAIM, p_lease_seconds: 150 });
    if (error) { console.error('claim_workflow_runs', error); break; }
    if (!runs?.length) break;
    claimedAny = true;
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, runs.length) }, async () => {
      while (i < runs.length) {
        const run = runs[i++];
        if (run.attempts > 6) {
          await supabase.from('workflow_runs').update({ status: 'failed', error: run.error ?? 'The run kept stopping without progress.', finished_at: new Date().toISOString(), locked_until: null }).eq('id', run.id);
          continue;
        }
        await processRun(supabase, run, deadline, keysCache).catch(async (e) => {
          console.error('workflow run crashed', run.id, e);
          await supabase.from('workflow_runs').update({ error: String((e as Error)?.message ?? e).slice(0, 500), locked_until: null, status: 'queued' }).eq('id', run.id);
        });
      }
    }));
  }
  if (claimedAny) {
    const { count } = await supabase.from('workflow_runs').select('id', { count: 'exact', head: true }).eq('status', 'queued');
    if ((count ?? 0) > 0) await kick();
  }
}

// ---------------------------------------------------------------------------
// Publish / validate

/**
 * Publishing a comment-trigger workflow: check its watcher (the capture settings the trigger panel
 * edits) and copy the steps' delivery settings onto it, which the DM queue, the pending-connection
 * check and the AI follow-up read. Going live then turns polling on (comment_watcher_follow_workflow).
 */
async function bindCommentWatcher(supabase: any, org: string, workflowId: string, g: Graph): Promise<string | null> {
  const t = g.nodes.find((n) => n.type === 'trigger')?.config ?? {};
  const { data: w } = await supabase.from('unipile_campaigns').select('id, account_id, trigger_keywords, workflow_id, auto_add_posts, table_id, ai_chatbot_instructions')
    .eq('id', t.watcher_id).eq('organization_id', org).maybeSingle();
  if (!w) return 'The comment trigger was deleted. Set it up again.';
  if (w.workflow_id && w.workflow_id !== workflowId) {
    const { data: other } = await supabase.from('workflows').select('name, archived_at').eq('id', w.workflow_id).maybeSingle();
    if (other && !other.archived_at) return `This comment trigger belongs to "${other.name}". Set up a new one here.`;
  }
  if (!w.account_id) return 'Pick the account whose posts to watch.';
  if (!String(w.trigger_keywords ?? '').split(',').some((k: string) => k.trim())) return 'Add at least one keyword.';
  if (!w.auto_add_posts) {
    const { count } = await supabase.from('unipile_monitored_posts').select('id', { count: 'exact', head: true }).eq('campaign_id', w.id);
    if (!count) return 'Pick the posts to watch: all your posts, or add a post link.';
  }
  const reply = g.nodes.find((n) => n.type === 'reply_to_comment')?.config;
  const dm = g.nodes.find((n) => n.type === 'send_dm')?.config;
  const patch: Record<string, unknown> = { workflow_id: workflowId };
  if (!w.table_id) {
    const { data: tableId } = await supabase.rpc('commenters_table_for', { p_org: org });
    if (tableId) patch.table_id = tableId;
  }
  if (reply) {
    patch.require_connection_for_linkedin = reply.mode !== 'link';
    patch.comment_link_mode = reply.link_type === 'direct' ? 'direct' : 'gated';
  }
  const link = String(reply?.link_url || dm?.link_url || '').trim();
  if (link) patch.lead_magnet_url = link;
  if (dm) {
    if (String(dm.message ?? '').trim()) patch.dm_template = String(dm.message);
    patch.auto_send_on_connection = !!dm.wait_for_connection;
    patch.ai_chatbot_enabled = !!dm.ai_enabled;
    let profile = dm.ai_enabled ? (dm.agent_profile_id || null) : null;
    if (dm.ai_enabled && !profile && !String(w.ai_chatbot_instructions ?? '').trim()) {
      // "Workspace default" agent.
      const { data: d } = await supabase.from('ai_agent_profiles').select('id').eq('organization_id', org).eq('is_default', true).limit(1).maybeSingle();
      profile = d?.id ?? null;
    }
    patch.agent_profile_id = profile;
  }
  const { error } = await supabase.from('unipile_campaigns').update(patch).eq('id', w.id);
  return error ? error.message : null;
}

function validate(g: Graph, forTest = false): string | null {
  const triggers = g.nodes.filter((n) => n.type === 'trigger');
  if (triggers.length !== 1) return 'A workflow needs exactly one trigger.';
  if (g.nodes.length < 2) return 'Add at least one step after the trigger.';
  const t = triggers[0].config ?? {};
  // A test runs on a record you pick, so the trigger's own settings only matter when publishing.
  if (!forTest && t.trigger_type === 'list_member_added' && !t.list_id) return 'Pick the list that triggers this workflow.';
  if (!forTest && t.trigger_type === 'comment_keyword' && !t.watcher_id) return 'Set up the comment trigger: the account, the keywords and the posts.';
  const commentStep = g.nodes.find((n) => n.type === 'reply_to_comment' || n.type === 'send_dm');
  if (commentStep && t.trigger_type !== 'comment_keyword') return `"${commentStep.label ?? 'Send DM'}" only works after the "When someone comments on a post" trigger.`;
  // No cycles: walk from the trigger.
  const seen = new Set<string>(); const stack = new Set<string>();
  const dfs = (id: string): boolean => {
    if (stack.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id); stack.add(id);
    for (const nx of g.edges.filter((e) => e.source === id).map((e) => e.target)) if (dfs(nx)) return true;
    stack.delete(id);
    return false;
  };
  if (dfs(triggers[0].id)) return 'Steps loop back on themselves. Remove the loop.';
  return null;
}

/** A contact an outreach campaign can reach on at least one of its channels. */
const reachable = (c: any) => !!(c?.primary_linkedin_url || c?.primary_email || c?.primary_phone || c?.instagram_url);

async function createRun(supabase: any, wf: any, graph: Graph, version: number | null, isTest: boolean, triggerType: string, input: Record<string, unknown>, createdBy: string | null) {
  const { data, error } = await supabase.from('workflow_runs').insert({
    workflow_id: wf.id, organization_id: wf.organization_id, version, is_test: isTest, graph, trigger_type: triggerType, input, created_by: createdBy,
  }).select('id').single();
  if (error) throw error;
  const k = kick();
  // @ts-ignore EdgeRuntime exists in Supabase edge functions
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(k);
  return data.id as string;
}

/** Poll incoming LinkedIn connection requests for live workflows with trigger_type = 'linkedin_connection_request'. */
async function pollConnectionRequests(supabase: any) {
  const { data: wfs } = await supabase
    .from('workflows')
    .select('id, organization_id, live_version')
    .eq('status', 'live')
    .eq('trigger_type', 'linkedin_connection_request')
    .is('archived_at', null);
  if (!wfs?.length) return { workflows: 0, runs_started: 0 };

  let runsStarted = 0;
  for (const wf of wfs) {
    if (!wf.live_version) continue;
    const { data: ver } = await supabase
      .from('workflow_versions')
      .select('graph')
      .eq('workflow_id', wf.id)
      .eq('version', wf.live_version)
      .maybeSingle();
    if (!ver?.graph) continue;
    const g: Graph = ver.graph;
    const trig = g.nodes.find((n) => n.type === 'trigger')?.config ?? {};

    let accQuery = supabase
      .from('unipile_accounts')
      .select('id, unipile_account_id, api_version, dsn_url, display_name, username, provider')
      .eq('organization_id', wf.organization_id)
      .in('provider', ['LINKEDIN', 'linkedin'])
      .in('status', ['connected', 'active', 'OK']);
    if (trig.account_id) accQuery = accQuery.eq('id', trig.account_id);
    const { data: accounts } = await accQuery;
    if (!accounts?.length) continue;

    for (const acc of accounts) {
      const received = await listReceivedLinkedInRequests(supabase, wf.organization_id, acc).catch(() => []);
      if (!received.length) continue;

      const reqIds = received.map((r) => r.request_id);
      const { data: existing } = await supabase
        .from('linkedin_received_requests')
        .select('request_id')
        .eq('account_id', acc.id)
        .in('request_id', reqIds);
      const seen = new Set((existing ?? []).map((e: any) => String(e.request_id)));

      for (const req of received) {
        if (seen.has(req.request_id)) continue;
        const { error: insErr } = await supabase.from('linkedin_received_requests').insert({
          organization_id: wf.organization_id,
          account_id: acc.id,
          request_id: req.request_id,
          sender_provider_id: req.sender_provider_id,
          sender_public_id: req.sender_public_id,
          sender_name: req.sender_name,
          sender_headline: req.sender_headline,
          sender_linkedin_url: req.sender_linkedin_url,
          invitation_message: req.invitation_message,
        });
        if (insErr) continue;

        // Find or create a CRM contact so {{contact.*}} is immediately available
        let contactId: string | null = null;
        if (req.sender_linkedin_url) {
          const { data: found } = await supabase
            .from('crm_contacts')
            .select('id')
            .eq('organization_id', wf.organization_id)
            .ilike('primary_linkedin_url', `%${req.sender_public_id || req.sender_linkedin_url}%`)
            .limit(1)
            .maybeSingle();
          if (found?.id) {
            contactId = found.id;
          } else {
            const parts = String(req.sender_name || '').trim().split(/\s+/);
            const { data: created } = await supabase
              .from('crm_contacts')
              .insert({
                organization_id: wf.organization_id,
                display_name: req.sender_name || 'LinkedIn member',
                first_name: parts[0] || null,
                last_name: parts.slice(1).join(' ') || null,
                job_title: req.sender_headline || null,
                primary_linkedin_url: req.sender_linkedin_url,
              })
              .select('id')
              .single();
            contactId = created?.id ?? null;
          }
        }

        await createRun(supabase, wf, g, wf.live_version, false, 'linkedin_connection_request', {
          contact_id: contactId,
          request_id: req.request_id,
          account_id: acc.id,
          account_name: acc.display_name || acc.username || null,
          sender_name: req.sender_name,
          sender_headline: req.sender_headline,
          sender_linkedin_url: req.sender_linkedin_url,
          invitation_message: req.invitation_message,
        }, null);
        runsStarted++;
      }
    }
  }
  return { workflows: wfs.length, runs_started: runsStarted };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const url = new URL(req.url);
  try {
    // Public webhook trigger
    const token = url.searchParams.get('token');
    if (token) {
      if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
      const { data: wf } = await supabase.from('workflows').select('id, organization_id, status, trigger_type, live_version, archived_at').eq('webhook_token', token).maybeSingle();
      if (!wf || wf.archived_at || wf.trigger_type !== 'webhook') return json({ error: 'Unknown webhook' }, 404);
      if (wf.status !== 'live' || !wf.live_version) return json({ error: 'This workflow is not live' }, 409);
      const raw = await req.text();
      if (raw.length > 100_000) return json({ error: 'Payload too large (100 KB max)' }, 413);
      let payload: unknown = {};
      try { payload = raw ? JSON.parse(raw) : {}; } catch { return json({ error: 'Send a JSON body' }, 400); }
      const { data: v } = await supabase.from('workflow_versions').select('graph').eq('workflow_id', wf.id).eq('version', wf.live_version).single();
      if (!v) return json({ error: 'The live version is missing' }, 500);
      const runId = await createRun(supabase, wf, v.graph, wf.live_version, false, 'webhook', (payload && typeof payload === 'object' ? payload : { value: payload }) as Record<string, unknown>, null);
      return json({ success: true, run_id: runId }, 202);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    // Deployment check, authenticated at the gateway and here. Never starts a run.
    if (action === 'health') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      return json({ ok: true, page_admin_guard: true });
    }

    if (action === 'work') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const job = work(supabase);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(job); return json({ accepted: true }); }
      await job;
      return json({ done: true });
    }

    if (action === 'poll_connection_requests') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const summary = await pollConnectionRequests(supabase);
      return json({ ok: true, ...summary });
    }

    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);
    const caller = await authenticateRequest(req, supabase).catch(() => null);
    const { data: wf } = await supabase.from('workflows').select('*').eq('id', body.workflow_id).eq('organization_id', organizationId).maybeSingle();
    if (!wf || wf.archived_at) return json({ success: false, error: 'Workflow not found.' });

    if (['lead_magnet_test_preview', 'lead_magnet_test_send', 'lead_magnet_test_status'].includes(action)) {
      await assertLeadMagnetCanaryOperator(supabase, caller, organizationId);
      // Hard fail until the shared worker's canary-specific recipient and webhook guards ship.
      if (action === 'lead_magnet_test_send') {
        return json({ success: false, error: 'One-person sends are disabled until the ACA delivery worker is updated.' }, 409);
      }
      return json(await leadMagnetCanary(supabase, organizationId, wf.id, body));
    }

    if (action === 'publish') {
      const g: Graph = wf.graph;
      const problem = validate(g);
      if (problem) return json({ success: false, error: problem });
      const t = g.nodes.find((n) => n.type === 'trigger')!.config ?? {};
      if (t.trigger_type === 'comment_keyword') {
        const problem = await bindCommentWatcher(supabase, organizationId, wf.id, g);
        if (problem) return json({ success: false, error: problem });
      }
      const { data: last } = await supabase.from('workflow_versions').select('version').eq('workflow_id', wf.id).order('version', { ascending: false }).limit(1).maybeSingle();
      const version = (last?.version ?? 0) + 1;
      const { error: vErr } = await supabase.from('workflow_versions').insert({
        workflow_id: wf.id, organization_id: organizationId, version, graph: g, note: body.note ? String(body.note).slice(0, 200) : null, created_by: caller?.user_id ?? null,
      });
      if (vErr) throw vErr;
      const { error } = await supabase.from('workflows').update({
        live_version: version, status: 'live',
        trigger_type: ['list_member_added', 'webhook', 'signal', 'comment_keyword', 'linkedin_connection_request'].includes(t.trigger_type) ? t.trigger_type : 'manual',
        trigger_list_id: t.trigger_type === 'list_member_added' ? t.list_id : null,
      }).eq('id', wf.id);
      if (error) throw error;
      return json({ success: true, version });
    }

    if (action === 'test_step') {
      // Run one step of the DRAFT on a sample record, using earlier steps' outputs from the
      // client's step tests (or the latest test run on the same record). Nothing is stored.
      const g: Graph = wf.graph;
      const node = g.nodes.find((n) => n.id === body.node_id);
      if (!node || node.type === 'trigger') return json({ success: false, error: 'Pick a step to test.' });
      const input = body.input && typeof body.input === 'object' ? body.input : {};
      const ctx: Ctx = {};
      const { data: last } = await supabase.from('workflow_runs').select('id, context').eq('workflow_id', wf.id).eq('is_test', true)
        .eq('input->>contact_id', String(input.contact_id ?? '')).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (last?.context && input.contact_id) Object.assign(ctx, last.context);
      const given = body.context && typeof body.context === 'object' && JSON.stringify(body.context).length < 200_000 ? body.context : {};
      for (const [k, v] of Object.entries(given)) if (g.nodes.some((n) => n.id === k)) ctx[k] = v;
      ctx.trigger = input;
      ctx.contact = await loadContact(supabase, organizationId, input.contact_id as string | undefined);
      const trig = g.nodes.find((n) => n.type === 'trigger');
      if (trig?.config?.trigger_type === 'signal' && input.contact_id) {
        const { data: m } = await supabase.from('lead_list_members').select('source_data')
          .eq('contact_id', input.contact_id).ilike('source_data->>source', '%signal%').order('added_at', { ascending: false }).limit(1).maybeSingle();
        ctx.signal = await signalForMember(supabase, m?.source_data ?? {}, ctx.contact);
      }
      const t0 = Date.now();
      const fakeRun = { id: null, organization_id: organizationId, created_by: caller?.user_id ?? null };
      try {
        const r = WRITE_STEPS.has(node.type) ? await previewNode(supabase, organizationId, node, ctx) : await execNode(supabase, fakeRun, node, ctx, new Map());
        if (r.output?.pending && r.output?.task_id) return json({ success: true, status: 'queued', task_id: r.output.task_id, engine: 'agent', ms: Date.now() - t0, used_run: last?.id ?? null });
        return json({ success: true, status: r.skip ? 'skipped' : 'done', output: r.output, next: r.next ?? null, preview: WRITE_STEPS.has(node.type), ms: Date.now() - t0, used_run: last?.id ?? null });
      } catch (e) {
        return json({ success: true, status: 'failed', error: (e as Error).message.slice(0, 500), ms: Date.now() - t0, used_run: last?.id ?? null });
      }
    }

    if (action === 'test' || action === 'run') {
      const input = body.input && typeof body.input === 'object' ? body.input : {};
      if (action === 'test') {
        const problem = validate(wf.graph, true);
        if (problem) return json({ success: false, error: problem });
        // Testing a signal workflow on a contact: use that contact's latest signal lead, if any.
        const trig = (wf.graph as Graph).nodes.find((n) => n.type === 'trigger');
        if (trig?.config?.trigger_type === 'signal' && input.contact_id && !input.source_data) {
          const { data: m } = await supabase.from('lead_list_members').select('list_id, source_data')
            .eq('contact_id', input.contact_id).ilike('source_data->>source', '%signal%').order('added_at', { ascending: false }).limit(1).maybeSingle();
          if (m) { input.source_data = m.source_data; input.list_id = m.list_id; }
          else input.source_data = { source: 'test_without_signal' };
        }
        return json({ success: true, run_id: await createRun(supabase, wf, wf.graph, null, true, 'manual', input, caller?.user_id ?? null) });
      }
      if (wf.status !== 'live' || !wf.live_version) return json({ success: false, error: 'Publish the workflow first.' });
      const { data: v } = await supabase.from('workflow_versions').select('graph').eq('workflow_id', wf.id).eq('version', wf.live_version).single();
      if (!v) return json({ success: false, error: 'The live version is missing. Publish again.' });
      return json({ success: true, run_id: await createRun(supabase, wf, v.graph, wf.live_version, false, 'manual', input, caller?.user_id ?? null) });
    }

    return json({ success: false, error: `Unknown action "${action}"` }, 400);
  } catch (err) {
    if (err instanceof AuthError) return unauthorized(err, corsHeaders);
    console.error('workflow-runner error', err);
    return json({ success: false, error: err instanceof Error ? err.message : 'Unknown error' }, 500);
  }
});
