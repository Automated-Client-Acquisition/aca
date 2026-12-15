/**
 * postshiba-connect
 *
 * Connects an org to its own PostShiba team (BYOK). ACA's own orgs connect ACA's
 * team; customers connect theirs. Actions:
 *   - validate:   check the team id + API key and list the team's clusters and tenants
 *   - connect:    pick a cluster and a tenant (an existing one, or a new one by name);
 *                 create the tenant's SMTP credential on that cluster and store
 *                 everything encrypted. Switching tenant moves the org's PostShiba
 *                 domains into the new tenant; switching tenant or cluster re-keys
 *                 the org's PostShiba senders with the new credential.
 *   - status:     the org's connection, re-validated against PostShiba every 6h
 *   - disconnect: disable the SMTP credentials and remove the connection
 *   - team_clusters:  the team's clusters (stored key), flagged when already added
 *   - add_cluster:    send through another cluster of the same team: create an SMTP
 *                     credential for the org's tenant on it. Domains pick their cluster
 *                     (postshiba-provision set_domain_cluster); new domains use the default.
 *   - remove_cluster: drop an added cluster no domain uses (never the default)
 *   - set_default_cluster: the cluster new domains use
 *
 * A sending domain belongs to the tenant; the SMTP credential is bound to
 * (cluster, tenant), so it is what picks the cluster. The connection's cluster
 * columns are the default cluster. Every cluster the org sends through, the default
 * included, has a postshiba_connection_clusters row with its own credential.
 * Connecting again with another cluster, tenant or team resets the org to that one
 * cluster. Plan: tasks/postshiba-multi-cluster-2026-11-04.md.
 *
 * ACA never creates clusters on a team (each one is a paid PostShiba plan, so the
 * UI links to PostShiba instead). A tenant serves one ACA org: one already used by
 * another org's connection is refused, since suppressions and events are per tenant. Each
 * connection gets one delivery-events webhook (postshiba-events/<webhook_token>)
 * scoped to its tenant: registered on connect, added by status when missing,
 * removed on disconnect.
 * Plan: tasks/postshiba-integration-2026-10-22.md.
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { encryptValue, decryptValue } from '../_shared/encryption.ts';
import { encryptCredentials } from '../_shared/smtp-client.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { unauthorized } from '../_shared/cli-auth.ts';
import { checkFeatureAccess } from '../_shared/featureAccess.ts';
import {
  createPostShibaClient,
  describePostShibaError,
  PostShibaError,
  type PostShibaCluster,
  type PostShibaTenant,
} from '../_shared/postshiba-client.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const REVALIDATE_AFTER_MS = 6 * 60 * 60 * 1000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function publicCluster(c: PostShibaCluster) {
  return {
    id: c.id,
    name: c.name,
    plan: c.plan,
    classification: c.classification,
    status: c.status,
    sending_ready: c.sending_ready,
    emails_per_day: c.emails_per_day,
    emails_per_hour: c.emails_per_hour,
  };
}

// deno-lint-ignore no-explicit-any
function publicConnection(row: any, clusters: unknown[] = []) {
  return {
    team_id: row.team_id,
    api_key_hint: row.api_key_hint,
    cluster_id: row.cluster_id,
    cluster_name: row.cluster_name,
    cluster_plan: row.cluster_plan,
    cluster_classification: row.cluster_classification,
    emails_per_day: row.emails_per_day,
    emails_per_hour: row.emails_per_hour,
    tenant_id: row.tenant_id,
    tenant_slug: row.tenant_slug,
    tenant_name: row.tenant_name,
    status: row.status,
    last_validated_at: row.last_validated_at,
    last_error: row.last_error,
    events_webhook_registered: !!row.events_webhook_id,
    clusters,
  };
}

/** The org's clusters (default first) with how many domains send through each. */
// deno-lint-ignore no-explicit-any
async function loadClusters(supabase: SupabaseClient, row: any) {
  const [{ data: clusters }, { data: domains }] = await Promise.all([
    supabase
      .from('postshiba_connection_clusters')
      .select('cluster_id, cluster_name, cluster_plan, cluster_classification, emails_per_day, emails_per_hour, status, created_at')
      .eq('connection_id', row.id)
      .order('created_at'),
    supabase
      .from('email_sending_domains')
      .select('postshiba_cluster_id')
      .eq('postshiba_connection_id', row.id)
      .eq('infra_type', 'postshiba'),
  ]);
  const used = new Map<string, number>();
  for (const d of domains ?? []) {
    const id = d.postshiba_cluster_id ?? row.cluster_id;
    used.set(id, (used.get(id) ?? 0) + 1);
  }
  return (clusters ?? [])
    .map((c) => ({
      id: c.cluster_id,
      name: c.cluster_name,
      plan: c.cluster_plan,
      classification: c.cluster_classification,
      emails_per_day: c.emails_per_day,
      emails_per_hour: c.emails_per_hour,
      status: c.status,
      is_default: c.cluster_id === row.cluster_id,
      domain_count: used.get(c.cluster_id) ?? 0,
    }))
    .sort((a, b) => Number(b.is_default) - Number(a.is_default));
}

// deno-lint-ignore no-explicit-any
async function respondConnection(supabase: SupabaseClient, row: any, extra: Record<string, unknown> = {}) {
  return json({ ...extra, connection: publicConnection(row, await loadClusters(supabase, row)) });
}

function clusterColumns(c: PostShibaCluster) {
  return {
    cluster_name: c.name,
    cluster_plan: c.plan,
    cluster_classification: c.classification,
    emails_per_day: c.emails_per_day,
    emails_per_hour: c.emails_per_hour,
    smtp_endpoint: c.smtp_endpoint,
  };
}

/**
 * The team's tenants, each flagged when another org's connection already uses it.
 * PostShiba's list omits the team's default tenant.
 */
async function listTenantsFor(
  supabase: SupabaseClient,
  organizationId: string,
  teamId: string,
  tenants: PostShibaTenant[],
) {
  const { data: used } = await supabase
    .from('postshiba_connections')
    .select('organization_id, tenant_id')
    .eq('team_id', teamId)
    .not('tenant_id', 'is', null);
  const takenByOthers = new Set((used ?? []).filter((r) => r.organization_id !== organizationId).map((r) => r.tenant_id));
  const current = (used ?? []).find((r) => r.organization_id === organizationId)?.tenant_id ?? null;
  return tenants.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    suspended: t.suspended,
    in_use_elsewhere: takenByOthers.has(t.id),
    current: t.id === current,
  }));
}

function smtpHostPort(endpoint: string | null): { host: string; port: number } {
  const [host, port] = (endpoint ?? '').split(':');
  const parsedPort = parseInt(port ?? '', 10);
  return { host: host || 'smtp.postshiba.com', port: Number.isFinite(parsedPort) ? parsedPort : 587 };
}

/**
 * After the tenant or cluster changes: move the org's PostShiba domains into the
 * new tenant (same team only; a domain can't leave its team) and give every
 * PostShiba sender the new SMTP credential, which is bound to tenant + cluster.
 */
async function migrateDomainsAndSenders(
  supabase: SupabaseClient,
  // deno-lint-ignore no-explicit-any
  row: any,
  apiKey: string,
  smtpPassword: string,
  moveDomains: boolean,
) {
  const failed: Array<{ domain: string; error: string }> = [];
  let moved = 0;
  if (moveDomains) {
    const client = createPostShibaClient(apiKey, row.team_id);
    const { data: domains } = await supabase
      .from('email_sending_domains')
      .select('id, domain, postshiba_domain_id')
      .eq('organization_id', row.organization_id)
      .eq('infra_type', 'postshiba')
      .not('postshiba_domain_id', 'is', null);
    for (const d of domains ?? []) {
      try {
        await client.moveSendingDomain(d.postshiba_domain_id, row.tenant_id);
        moved++;
      } catch (err) {
        const message = describePostShibaError(err).error;
        failed.push({ domain: d.domain, error: message });
        await supabase
          .from('email_sending_domains')
          .update({ postshiba_last_error: `Could not move to tenant ${row.tenant_name ?? row.tenant_slug}: ${message}` })
          .eq('id', d.id);
      }
    }
  }

  const smtp = smtpHostPort(row.smtp_endpoint);
  const smtpCredentials = await encryptCredentials({
    smtp_host: smtp.host,
    smtp_port: smtp.port,
    smtp_username: row.smtp_username,
    smtp_password: smtpPassword,
  });
  const { data: mailboxes } = await supabase
    .from('email_mailboxes')
    .select('id, metadata')
    .eq('organization_id', row.organization_id)
    .eq('connection_type', 'postshiba');
  for (const m of mailboxes ?? []) {
    // deno-lint-ignore no-explicit-any
    const metadata = (m.metadata ?? {}) as Record<string, any>;
    await supabase
      .from('email_mailboxes')
      .update({
        metadata: {
          ...metadata,
          smtp_credentials: smtpCredentials,
          smtp_host: smtp.host,
          smtp_port: smtp.port,
          postshiba: { ...(metadata.postshiba ?? {}), tenant_id: row.tenant_id, cluster_id: row.cluster_id },
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', m.id);
  }
  return { domains_moved: moved, domains_failed: failed, senders_updated: (mailboxes ?? []).length };
}

/** Stable per-org tenant slug, so a re-run finds the tenant it created. */
function tenantSlug(organizationId: string): string {
  return `aca-${organizationId.replace(/-/g, '').slice(0, 12)}`;
}

/**
 * Make sure the connection has its tenant-scoped delivery-events webhook, and
 * store the endpoint id and signing secret (returned only on create). Best
 * effort: a failure leaves the connection working and is retried on the next status.
 */
// deno-lint-ignore no-explicit-any
async function ensureEventsWebhook(supabase: SupabaseClient, row: any, apiKey: string) {
  if (row.events_webhook_id || !row.tenant_id || !row.webhook_token) return row;
  try {
    const endpoint = await createPostShibaClient(apiKey, row.team_id).createWebhookEndpoint(
      `${Deno.env.get('SUPABASE_URL')}/functions/v1/postshiba-events/${row.webhook_token}`,
      row.tenant_id,
    );
    if (!endpoint.secret) throw new Error('PostShiba did not return the webhook secret.');
    const { data: updated } = await supabase
      .from('postshiba_connections')
      .update({ events_webhook_id: endpoint.id, events_webhook_secret_encrypted: await encryptValue(endpoint.secret) })
      .eq('id', row.id)
      .select('*')
      .single();
    return updated ?? row;
  } catch (err) {
    console.warn('[postshiba-connect] could not register the events webhook:', err instanceof Error ? err.message : err);
    return row;
  }
}

function keyHint(apiKey: string): string {
  return apiKey.length > 4 ? `••••${apiKey.slice(-4)}` : '••••';
}

function readCredentials(body: Record<string, unknown>) {
  const teamId = typeof body.team_id === 'string' ? body.team_id.trim() : '';
  const apiKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
  return { teamId, apiKey };
}

/**
 * Disable every SMTP credential of a connection: one per cluster row, plus the
 * connection's own (the default cluster's) if no row holds it. Best effort per credential.
 */
async function disableClusterCredentials(
  supabase: SupabaseClient,
  client: ReturnType<typeof createPostShibaClient>,
  // deno-lint-ignore no-explicit-any
  connection: any,
) {
  const { data: rows } = await supabase
    .from('postshiba_connection_clusters')
    .select('cluster_id, smtp_credential_id')
    .eq('connection_id', connection.id);
  const credentials = (rows ?? []).filter((r) => r.smtp_credential_id);
  if (connection.smtp_credential_id && !credentials.some((r) => r.smtp_credential_id === connection.smtp_credential_id)) {
    credentials.push({ cluster_id: connection.cluster_id, smtp_credential_id: connection.smtp_credential_id });
  }
  for (const r of credentials) {
    try {
      await client.disableSmtpCredential(r.cluster_id, r.smtp_credential_id);
    } catch (err) {
      console.warn(`[postshiba-connect] could not disable the SMTP credential on cluster ${r.cluster_id}:`, err instanceof Error ? err.message : err);
    }
  }
}

/** The team's clusters, each flagged when the org already sends through it. */
// deno-lint-ignore no-explicit-any
async function teamClusters(supabase: SupabaseClient, row: any) {
  const client = createPostShibaClient(await decryptValue(row.api_key_encrypted), row.team_id);
  const [clusters, added] = await Promise.all([client.listClusters(), loadClusters(supabase, row)]);
  const addedIds = new Set(added.map((c) => c.id));
  return json({ ok: true, clusters: clusters.map((c) => ({ ...publicCluster(c), added: addedIds.has(c.id) })) });
}

/** Send through another cluster of the team: a credential for the org's tenant on it. */
// deno-lint-ignore no-explicit-any
async function addCluster(supabase: SupabaseClient, row: any, clusterId: string) {
  if (row.status !== 'active') {
    return json({ error: row.last_error || `The PostShiba connection is ${row.status}.`, error_code: 'connection_inactive' }, 400);
  }
  const { data: already } = await supabase
    .from('postshiba_connection_clusters')
    .select('id')
    .eq('connection_id', row.id)
    .eq('cluster_id', clusterId)
    .maybeSingle();
  if (already || clusterId === row.cluster_id) return await respondConnection(supabase, row, { ok: true });

  const client = createPostShibaClient(await decryptValue(row.api_key_encrypted), row.team_id);
  const cluster = (await client.listClusters()).find((c) => c.id === clusterId);
  if (!cluster) {
    return json({ error: 'That cluster is not in this PostShiba team.', error_code: 'cluster_not_ready' }, 400);
  }
  if (!cluster.sending_ready) {
    return json({ error: 'That cluster cannot send yet. Finish setting it up in PostShiba, then try again.', error_code: 'cluster_not_ready' }, 400);
  }
  const credential = await client.createSmtpCredential(cluster.id, row.tenant_id);
  if (!credential.password) {
    throw new Error('PostShiba did not return the SMTP password for the new credential.');
  }
  const { error } = await supabase.from('postshiba_connection_clusters').insert({
    connection_id: row.id,
    organization_id: row.organization_id,
    cluster_id: cluster.id,
    ...clusterColumns(cluster),
    smtp_credential_id: credential.id,
    smtp_username: credential.username,
    smtp_password_encrypted: await encryptValue(credential.password),
  });
  if (error) {
    await client.disableSmtpCredential(cluster.id, credential.id).catch(() => {});
    throw new Error(`Failed to save the cluster: ${error.message}`);
  }
  return await respondConnection(supabase, row, { ok: true });
}

/** Stop sending through an added cluster. Never the default, never one a domain uses. */
// deno-lint-ignore no-explicit-any
async function removeCluster(supabase: SupabaseClient, row: any, clusterId: string) {
  if (clusterId === row.cluster_id) {
    return json({ error: 'This is the default cluster. Make another cluster the default first.', error_code: 'cluster_is_default' }, 400);
  }
  const { data: cluster } = await supabase
    .from('postshiba_connection_clusters')
    .select('id, cluster_id, cluster_name, smtp_credential_id')
    .eq('connection_id', row.id)
    .eq('cluster_id', clusterId)
    .maybeSingle();
  if (!cluster) return await respondConnection(supabase, row, { ok: true });

  const { count } = await supabase
    .from('email_sending_domains')
    .select('id', { count: 'exact', head: true })
    .eq('postshiba_connection_id', row.id)
    .eq('infra_type', 'postshiba')
    .eq('postshiba_cluster_id', clusterId);
  if (count) {
    return json({
      error: `${count} domain${count === 1 ? '' : 's'} still send${count === 1 ? 's' : ''} through ${cluster.cluster_name ?? clusterId}. Move ${count === 1 ? 'it' : 'them'} to another cluster first.`,
      error_code: 'cluster_in_use',
    }, 409);
  }
  if (cluster.smtp_credential_id) {
    try {
      const client = createPostShibaClient(await decryptValue(row.api_key_encrypted), row.team_id);
      await client.disableSmtpCredential(clusterId, cluster.smtp_credential_id);
    } catch (err) {
      console.warn('[postshiba-connect] could not disable the SMTP credential:', err instanceof Error ? err.message : err);
    }
  }
  const { error } = await supabase.from('postshiba_connection_clusters').delete().eq('id', cluster.id);
  if (error) throw new Error(`Failed to remove the cluster: ${error.message}`);
  return await respondConnection(supabase, row, { ok: true });
}

/**
 * New domains use the default cluster. The connection's own cluster columns and
 * credential mirror the default cluster's row, so code reading the connection
 * alone keeps working.
 */
// deno-lint-ignore no-explicit-any
async function setDefaultCluster(supabase: SupabaseClient, row: any, clusterId: string) {
  if (clusterId === row.cluster_id) return await respondConnection(supabase, row, { ok: true });
  const { data: cluster } = await supabase
    .from('postshiba_connection_clusters')
    .select('*')
    .eq('connection_id', row.id)
    .eq('cluster_id', clusterId)
    .maybeSingle();
  if (!cluster) return json({ error: 'Add that cluster first.', error_code: 'cluster_not_added' }, 400);

  // Domains with no cluster of their own stay on the current default.
  await supabase
    .from('email_sending_domains')
    .update({ postshiba_cluster_id: row.cluster_id })
    .eq('postshiba_connection_id', row.id)
    .eq('infra_type', 'postshiba')
    .is('postshiba_cluster_id', null);

  const { data: updated, error } = await supabase
    .from('postshiba_connections')
    .update({
      cluster_id: cluster.cluster_id,
      cluster_name: cluster.cluster_name,
      cluster_plan: cluster.cluster_plan,
      cluster_classification: cluster.cluster_classification,
      emails_per_day: cluster.emails_per_day,
      emails_per_hour: cluster.emails_per_hour,
      smtp_endpoint: cluster.smtp_endpoint,
      smtp_credential_id: cluster.smtp_credential_id,
      smtp_username: cluster.smtp_username,
      smtp_password_encrypted: cluster.smtp_password_encrypted,
    })
    .eq('id', row.id)
    .select('*')
    .single();
  if (error) throw new Error(`Failed to change the default cluster: ${error.message}`);
  return await respondConnection(supabase, updated, { ok: true });
}

async function connect(
  supabase: SupabaseClient,
  organizationId: string,
  teamId: string,
  apiKey: string,
  clusterId: string,
  tenantChoice: { tenantId: string; newTenantName: string },
) {
  const client = createPostShibaClient(apiKey, teamId);
  const clusters = await client.listClusters();
  const cluster = clusters.find((c) => c.id === clusterId);
  if (!cluster) {
    return json({ error: 'That cluster is not in this PostShiba team.', error_code: 'cluster_not_ready' }, 400);
  }
  if (!cluster.sending_ready) {
    return json({ error: 'That cluster cannot send yet. Finish setting it up in PostShiba, then try again.', error_code: 'cluster_not_ready' }, 400);
  }

  const { data: existing } = await supabase
    .from('postshiba_connections')
    .select('id, team_id, cluster_id, api_key_encrypted, smtp_credential_id, tenant_id, events_webhook_id')
    .eq('organization_id', organizationId)
    .maybeSingle();
  const sameTeam = existing?.team_id === teamId;

  // Resolve the tenant: the one picked, a new one by name, else the org's current
  // tenant on this team, else the org's stable-slug tenant (found or created).
  const tenants = await client.listTenants();
  let tenant: PostShibaTenant | undefined;
  if (tenantChoice.tenantId) {
    tenant = tenants.find((t) => t.id === tenantChoice.tenantId);
    if (!tenant) {
      return json({ error: 'That tenant is not in this PostShiba team.', error_code: 'tenant_not_found' }, 400);
    }
    const { data: taken } = await supabase
      .from('postshiba_connections')
      .select('organization_id')
      .eq('team_id', teamId)
      .eq('tenant_id', tenant.id)
      .neq('organization_id', organizationId)
      .limit(1);
    if (taken?.length) {
      return json({
        error: `Tenant ${tenant.name} is already used by another ACA organization. Pick another tenant or create a new one.`,
        error_code: 'tenant_in_use',
      }, 409);
    }
  } else if (!tenantChoice.newTenantName && sameTeam && existing?.tenant_id) {
    tenant = tenants.find((t) => t.id === existing.tenant_id);
  }

  // Same team, cluster and tenant with a live credential: just refresh the key and cluster info.
  if (
    existing && sameTeam && existing.cluster_id === clusterId && existing.smtp_credential_id &&
    !tenantChoice.newTenantName && (!tenant || tenant.id === existing.tenant_id)
  ) {
    const { data: row, error } = await supabase
      .from('postshiba_connections')
      .update({
        api_key_encrypted: await encryptValue(apiKey),
        api_key_hint: keyHint(apiKey),
        ...clusterColumns(cluster),
        ...(tenant ? { tenant_name: tenant.name } : {}),
        status: 'active',
        last_validated_at: new Date().toISOString(),
        last_error: null,
      })
      .eq('organization_id', organizationId)
      .select('*')
      .single();
    if (error) throw new Error(`Failed to update connection: ${error.message}`);
    await supabase
      .from('postshiba_connection_clusters')
      .update(clusterColumns(cluster))
      .eq('connection_id', row.id)
      .eq('cluster_id', cluster.id);
    return await respondConnection(supabase, await ensureEventsWebhook(supabase, row, apiKey), { ok: true });
  }

  if (tenantChoice.newTenantName) {
    tenant = await client.createTenant(tenantChoice.newTenantName);
  } else if (!tenant) {
    const { data: org } = await supabase.from('organizations').select('name').eq('id', organizationId).maybeSingle();
    const slug = tenantSlug(organizationId);
    tenant = tenants.find((t) => t.slug === slug) ?? await client.createTenant(org?.name || slug, slug);
  }

  const credential = await client.createSmtpCredential(cluster.id, tenant.id);
  if (!credential.password) {
    throw new Error('PostShiba did not return the SMTP password for the new credential.');
  }

  // Switching team, cluster or tenant: retire the old credential and events endpoint
  // once the new credential exists (best effort).
  // Added clusters go too: connecting again resets the org to the one cluster picked.
  if (existing) {
    try {
      const oldKey = await decryptValue(existing.api_key_encrypted);
      const oldClient = createPostShibaClient(oldKey, existing.team_id);
      await disableClusterCredentials(supabase, oldClient, existing);
      if (existing.events_webhook_id) await oldClient.deleteWebhookEndpoint(existing.events_webhook_id);
    } catch (err) {
      console.warn('[postshiba-connect] could not disable the previous SMTP credentials:', err instanceof Error ? err.message : err);
    }
  }

  const { data: row, error } = await supabase
    .from('postshiba_connections')
    .upsert(
      {
        organization_id: organizationId,
        team_id: teamId,
        api_key_encrypted: await encryptValue(apiKey),
        api_key_hint: keyHint(apiKey),
        cluster_id: cluster.id,
        ...clusterColumns(cluster),
        tenant_id: tenant.id,
        tenant_slug: tenant.slug,
        tenant_name: tenant.name,
        smtp_credential_id: credential.id,
        smtp_username: credential.username,
        smtp_password_encrypted: await encryptValue(credential.password),
        events_webhook_id: null,
        events_webhook_secret_encrypted: null,
        status: tenant.suspended ? 'suspended' : 'active',
        last_validated_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: 'organization_id' },
    )
    .select('*')
    .single();
  if (error) throw new Error(`Failed to save connection: ${error.message}`);

  // One cluster: the one picked. Every domain sends through it.
  await supabase.from('postshiba_connection_clusters').delete().eq('connection_id', row.id);
  const { error: clusterErr } = await supabase.from('postshiba_connection_clusters').insert({
    connection_id: row.id,
    organization_id: organizationId,
    cluster_id: cluster.id,
    ...clusterColumns(cluster),
    smtp_credential_id: credential.id,
    smtp_username: credential.username,
    smtp_password_encrypted: row.smtp_password_encrypted,
  });
  if (clusterErr) throw new Error(`Failed to save the cluster: ${clusterErr.message}`);
  await supabase
    .from('email_sending_domains')
    .update({ postshiba_cluster_id: cluster.id })
    .eq('postshiba_connection_id', row.id)
    .eq('infra_type', 'postshiba');

  // Domains follow the tenant (same team only), and senders take the new credential.
  const migration = existing
    ? await migrateDomainsAndSenders(
      supabase,
      row,
      apiKey,
      credential.password,
      sameTeam && existing.tenant_id !== tenant.id,
    )
    : null;

  return await respondConnection(supabase, await ensureEventsWebhook(supabase, row, apiKey), { ok: true, migration });
}

// deno-lint-ignore no-explicit-any
async function status(supabase: SupabaseClient, row: any) {
  if (!row.events_webhook_id && row.status === 'active') {
    row = await ensureEventsWebhook(supabase, row, await decryptValue(row.api_key_encrypted));
  }
  // A connection saved before emails_per_hour / tenant_name existed re-reads PostShiba once.
  const stale = !row.last_validated_at || row.emails_per_hour == null || row.tenant_name == null ||
    Date.now() - new Date(row.last_validated_at).getTime() > REVALIDATE_AFTER_MS;
  if (!stale) return await respondConnection(supabase, row, { connected: true });

  // deno-lint-ignore no-explicit-any
  let update: Record<string, any>;
  try {
    const apiKey = await decryptValue(row.api_key_encrypted);
    const client = createPostShibaClient(apiKey, row.team_id);
    const [clusters, tenants] = await Promise.all([client.listClusters(), client.listTenants()]);
    const cluster = clusters.find((c) => c.id === row.cluster_id);
    const tenant = tenants.find((t) => t.id === row.tenant_id);
    // Every added cluster: refresh its plan and caps (an upgrade reshares its volume).
    const { data: rows } = await supabase
      .from('postshiba_connection_clusters')
      .select('id, cluster_id')
      .eq('connection_id', row.id);
    for (const r of rows ?? []) {
      const c = clusters.find((x) => x.id === r.cluster_id);
      await supabase
        .from('postshiba_connection_clusters')
        .update(c ? { ...clusterColumns(c), status: 'active' } : { status: 'missing' })
        .eq('id', r.id);
    }
    update = {
      ...(cluster ? clusterColumns(cluster) : {}),
      tenant_name: tenant?.name ?? row.tenant_name ?? row.tenant_slug,
      status: tenant?.suspended ? 'suspended' : 'active',
      last_validated_at: new Date().toISOString(),
      last_error: cluster ? null : 'The connected cluster no longer exists in this PostShiba team.',
    };
  } catch (err) {
    const described = describePostShibaError(err);
    update = {
      status: described.error_code === 'invalid_key'
        ? 'invalid'
        : described.error_code === 'team_suspended'
        ? 'team_suspended'
        : row.status,
      last_validated_at: new Date().toISOString(),
      last_error: described.error,
    };
  }

  const { data: refreshed } = await supabase
    .from('postshiba_connections')
    .update(update)
    .eq('id', row.id)
    .select('*')
    .single();
  return await respondConnection(supabase, refreshed ?? { ...row, ...update }, { connected: true });
}

// deno-lint-ignore no-explicit-any
async function disconnect(supabase: SupabaseClient, row: any) {
  {
    try {
      const apiKey = await decryptValue(row.api_key_encrypted);
      const client = createPostShibaClient(apiKey, row.team_id);
      await disableClusterCredentials(supabase, client, row);
      if (row.events_webhook_id) await client.deleteWebhookEndpoint(row.events_webhook_id);
    } catch (err) {
      console.warn('[postshiba-connect] could not disable the SMTP credential or events webhook:', err instanceof Error ? err.message : err);
    }
  }

  // Senders that used this connection can no longer send.
  await supabase
    .from('email_mailboxes')
    .update({ status: 'disconnected', updated_at: new Date().toISOString() })
    .eq('organization_id', row.organization_id)
    .eq('connection_type', 'postshiba');

  const { error } = await supabase.from('postshiba_connections').delete().eq('id', row.id);
  if (error) throw new Error(`Failed to remove connection: ${error.message}`);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    const body = await req.json().catch(() => ({}));
    const { action, organization_id } = body as { action?: string; organization_id?: string };
    if (!organization_id) return json({ error: 'organization_id is required' }, 400);

    // The service-role client acts on whatever org the body names, so the caller
    // must be able to access it (a valid anon-key JWT alone is not enough).
    try {
      await assertOrgAccess(req, supabase, organization_id);
    } catch (authErr) {
      return unauthorized(authErr, corsHeaders);
    }

    const feature = await checkFeatureAccess(supabase, organization_id, 'postshiba');
    if (!feature.allowed) {
      return json({ error: 'PostShiba is not enabled for this organization yet.', error_code: 'feature_disabled' }, 403);
    }

    if (action === 'validate' || action === 'connect') {
      const { teamId, apiKey } = readCredentials(body);
      if (!teamId || !apiKey) return json({ error: 'team_id and api_key are required' }, 400);

      if (action === 'validate') {
        const client = createPostShibaClient(apiKey, teamId);
        const [clusters, tenants] = await Promise.all([client.listClusters(), client.listTenants()]);
        return json({
          ok: true,
          clusters: clusters.map(publicCluster),
          tenants: await listTenantsFor(supabase, organization_id, teamId, tenants),
        });
      }

      const clusterId = typeof body.cluster_id === 'string' ? body.cluster_id.trim() : '';
      if (!clusterId) return json({ error: 'cluster_id is required' }, 400);
      const tenantId = typeof body.tenant_id === 'string' ? body.tenant_id.trim() : '';
      const newTenantName = typeof body.new_tenant_name === 'string' ? body.new_tenant_name.trim().slice(0, 100) : '';
      return await connect(supabase, organization_id, teamId, apiKey, clusterId, { tenantId, newTenantName });
    }

    if (['status', 'disconnect', 'team_clusters', 'add_cluster', 'remove_cluster', 'set_default_cluster'].includes(action ?? '')) {
      const { data: row, error } = await supabase
        .from('postshiba_connections')
        .select('*')
        .eq('organization_id', organization_id)
        .maybeSingle();
      if (error) throw new Error(`Failed to read connection: ${error.message}`);
      if (!row) {
        return action === 'status'
          ? json({ connected: false })
          : json({ error: 'This organization has no PostShiba connection.', error_code: 'not_connected' }, 404);
      }
      if (action === 'status') return await status(supabase, row);
      if (action === 'disconnect') return await disconnect(supabase, row);
      if (action === 'team_clusters') return await teamClusters(supabase, row);
      const clusterId = typeof body.cluster_id === 'string' ? body.cluster_id.trim() : '';
      if (!clusterId) return json({ error: 'cluster_id is required' }, 400);
      if (action === 'add_cluster') return await addCluster(supabase, row, clusterId);
      if (action === 'remove_cluster') return await removeCluster(supabase, row, clusterId);
      return await setDefaultCluster(supabase, row, clusterId);
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    if (err instanceof PostShibaError) {
      const described = describePostShibaError(err);
      return json({ error: described.error, error_code: described.error_code }, described.status);
    }
    console.error('[postshiba-connect] unhandled:', err);
    return json({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});
