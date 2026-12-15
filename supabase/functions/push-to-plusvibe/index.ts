/**
 * Push leads to a PlusVibe campaign.
 *
 * Same request shape as push-to-instantly (one `contact`), plus a batch form
 * (`leads: [...]`, up to 1000) so lists don't need one call per lead.
 *
 * Merge fields land in PlusVibe `custom_variables`, usable in the campaign's
 * steps as {{email_subject}}, {{email_body}}, {{email_1_subject}}, {{email_1_body}},
 * {{job_title}}, ... Bodies are converted to HTML line breaks.
 *
 * PlusVibe's /lead/add returns counts, not lead ids, so handoffs are recorded
 * by contact + campaign; replies are matched back by email (plusvibe-webhook).
 */

import { createClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { decryptApiKey } from '../_shared/unipile-client.ts';
import { assertOrgAccess } from '../_shared/org-access.ts';
import { unauthorized } from '../_shared/cli-auth.ts';
import { resolvePlusVibeConnectionId, ConnectionPickError } from '../_shared/plusvibe-connection.ts';
import {
  PlusVibeClient,
  PlusVibeError,
  toPlusVibeHtml,
  type PlusVibeLeadInput,
  type PlusVibeAddLeadsResult,
} from '../_shared/plusvibe-client.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

interface PushContact {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  jobTitle?: string;
  linkedinUrl?: string;
  phone?: string;
  website?: string;
  city?: string;
  country?: string;
}

interface PushLead {
  contact: PushContact;
  personalizedSubject?: string;
  personalizedBody?: string;
  customFields?: Record<string, string>;
  progressId?: string;
}

interface PushRequest extends Partial<PushLead> {
  /** Optional for JWT / aca_ callers whose organization has one PlusVibe connection. */
  connectionId?: string;
  campaignId: string;
  leads?: PushLead[];
  internalCampaignId?: string;
  organizationId?: string;
  leadsOnly?: boolean;
  /** Skip leads already anywhere in the PlusVibe workspace. Default false. */
  skipIfInWorkspace?: boolean;
  /** Ask PlusVibe to verify emails before sending (uses PlusVibe credits). */
  verifyLeads?: boolean;
  /**
   * Push existing ACA contacts by id, or a whole lead list (CLI, MCP, n8n).
   * Contact data is read server-side; always leads-only (the PlusVibe campaign
   * holds the copy). Contacts without an email, or marked bounced, unsubscribed
   * or do-not-contact, are skipped.
   */
  contactIds?: string[];
  listId?: string;
}

const MAX_BATCH = 1000;
const CHUNK = 100;
const UNSENDABLE = new Set(['bounced', 'unsubscribed', 'do_not_contact']);

// deno-lint-ignore no-explicit-any
type ServiceClient = any;

/** Loads ACA contacts (by id, or every member of a lead list) as leads-only PushLeads. */
async function leadsFromContacts(
  supabase: ServiceClient,
  orgId: string,
  contactIds: string[] | undefined,
  listId: string | undefined,
): Promise<{ leads: PushLead[]; skipped: number; error?: string }> {
  let ids = [...new Set((contactIds ?? []).filter((x) => typeof x === 'string'))];
  if (listId) {
    const { data: list } = await supabase.from('lead_lists').select('id').eq('id', listId).eq('organization_id', orgId).maybeSingle();
    if (!list) return { leads: [], skipped: 0, error: `Lead list not found: ${listId}` };
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('lead_list_members')
        .select('contact_id')
        .eq('list_id', listId)
        .not('contact_id', 'is', null)
        .order('id')
        .range(from, from + 999);
      if (error) return { leads: [], skipped: 0, error: `List lookup failed: ${error.message}` };
      ids.push(...((data ?? []) as Array<{ contact_id: string }>).map((r) => r.contact_id));
      if (!data || data.length < 1000 || ids.length > MAX_BATCH) break;
    }
    ids = [...new Set(ids)];
  }
  if (ids.length > MAX_BATCH) return { leads: [], skipped: 0, error: `At most ${MAX_BATCH} contacts per call (got ${ids.length})` };

  const leads: PushLead[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from('crm_contacts')
      .select('id, email, first_name, last_name, company, company_name, job_title, title, linkedin_url, phone, company_website, city, country, status')
      .eq('organization_id', orgId)
      .in('id', ids.slice(i, i + 200));
    if (error) return { leads: [], skipped: 0, error: `Contact lookup failed: ${error.message}` };
    // deno-lint-ignore no-explicit-any
    for (const c of (data ?? []) as any[]) {
      if (!c.email || UNSENDABLE.has(String(c.status ?? ''))) continue;
      leads.push({
        contact: {
          id: c.id,
          email: c.email,
          firstName: c.first_name ?? undefined,
          lastName: c.last_name ?? undefined,
          company: c.company_name || c.company || undefined,
          jobTitle: c.job_title || c.title || undefined,
          linkedinUrl: c.linkedin_url ?? undefined,
          phone: c.phone ?? undefined,
          website: c.company_website ?? undefined,
          city: c.city ?? undefined,
          country: c.country ?? undefined,
        },
      });
    }
  }
  // No email, unsendable status, or not a contact of this org.
  return { leads, skipped: ids.length - leads.length };
}

/** ACA custom fields -> PlusVibe custom variables named custom_<field> (as ACA templates use them). */
function customFieldVars(fields: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields || {})) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    if (!/^[A-Za-z0-9_]{1,60}$/.test(k)) continue;
    out[`custom_${k}`] = String(v).slice(0, 2000);
  }
  return out;
}

function buildLead(lead: PushLead, leadsOnly: boolean, customFields?: Record<string, unknown> | null): PlusVibeLeadInput {
  const c = lead.contact;
  const vars: Record<string, string> = {
    ...customFieldVars(customFields),
    job_title: c.jobTitle || '',
    linkedin_url: c.linkedinUrl || '',
  };
  for (const [k, v] of Object.entries(lead.customFields || {})) {
    if (v === undefined || v === null) continue;
    vars[k] = /_body$/.test(k) ? toPlusVibeHtml(String(v)) : String(v);
  }
  if (!leadsOnly && lead.personalizedSubject && lead.personalizedBody) {
    vars.email_subject = lead.personalizedSubject;
    vars.email_body = toPlusVibeHtml(lead.personalizedBody);
  }
  const clean = (s?: string) => (s && s.trim() ? s.trim() : undefined);
  return {
    email: c.email.trim().toLowerCase(),
    first_name: clean(c.firstName),
    last_name: clean(c.lastName),
    company_name: clean(c.company),
    company_website: clean(c.website),
    phone_number: clean(c.phone),
    linkedin_person_url: clean(c.linkedinUrl),
    city: clean(c.city),
    country: clean(c.country),
    custom_variables: vars,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const encryptionKey = Deno.env.get('ENCRYPTION_KEY');
    if (!encryptionKey) throw new Error('ENCRYPTION_KEY not configured');
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const body: PushRequest = await req.json();
    const { campaignId, internalCampaignId } = body;
    const byContacts = !!(body.contactIds?.length || body.listId);
    let leadsOnly = byContacts || body.leadsOnly === true;

    let leads: PushLead[] = byContacts ? [] : body.leads?.length
      ? body.leads
      : body.contact
        ? [{
            contact: body.contact,
            personalizedSubject: body.personalizedSubject,
            personalizedBody: body.personalizedBody,
            customFields: body.customFields,
            progressId: body.progressId,
          }]
        : [];

    if (!campaignId || (!byContacts && leads.length === 0)) {
      return json({ success: false, error: 'Missing required fields: campaignId, and contact, leads, contactIds or listId' }, 400);
    }
    let connectionId: string;
    try {
      connectionId = await resolvePlusVibeConnectionId(req, supabase, body.connectionId);
    } catch (err) {
      if (err instanceof ConnectionPickError) return json({ success: false, error: err.message }, err.status);
      return unauthorized(err, corsHeaders);
    }
    if (leads.length > MAX_BATCH) {
      return json({ success: false, error: `At most ${MAX_BATCH} leads per call` }, 400);
    }
    const invalid = leads.filter((l) => !l.contact?.id || !l.contact?.email);
    if (invalid.length) {
      return json({ success: false, error: `${invalid.length} lead(s) missing contact.id or contact.email` }, 400);
    }
    if (!leadsOnly && leads.some((l) => !l.personalizedSubject || !l.personalizedBody)) {
      return json({
        success: false,
        error: 'personalizedSubject and personalizedBody are required for every lead unless leadsOnly is true',
      }, 400);
    }

    const { data: connection } = await supabase
      .from('email_tool_connections')
      .select('id, organization_id, tool_type, api_key_encrypted, external_workspace_id')
      .eq('id', connectionId)
      .maybeSingle();
    if (!connection) return json({ success: false, error: `Connection not found: ${connectionId}` }, 404);

    // The service-role client acts on whatever row the body names, so the
    // caller must be able to access that row's org.
    try {
      await assertOrgAccess(req, supabase as unknown as Parameters<typeof assertOrgAccess>[1], connection.organization_id);
    } catch (authErr) {
      return unauthorized(authErr, corsHeaders);
    }

    if (connection.tool_type !== 'plusvibe') {
      return json({ success: false, error: `Invalid connection type: expected plusvibe, got ${connection.tool_type}` }, 400);
    }
    if (!connection.external_workspace_id) {
      return json({ success: false, error: 'This PlusVibe connection has no workspace. Reconnect it in Settings > Integrations.' }, 400);
    }

    let notSendable = 0;
    if (byContacts) {
      const loaded = await leadsFromContacts(supabase, connection.organization_id, body.contactIds, body.listId);
      if (loaded.error) return json({ success: false, error: loaded.error }, 400);
      leads = loaded.leads;
      notSendable = loaded.skipped;
      leadsOnly = true;
      if (!leads.length) {
        return json({ success: false, error: 'None of these contacts can be pushed (no email, bounced, unsubscribed, do-not-contact, or not in this organization)', notSendable }, 400);
      }
    }

    const apiKey = await decryptApiKey(connection.api_key_encrypted, encryptionKey);
    const client = new PlusVibeClient(apiKey, connection.external_workspace_id);
    const organizationId = connection.organization_id;

    const totals: Required<Pick<PlusVibeAddLeadsResult,
      'leads_uploaded' | 'already_in_campaign' | 'duplicate_email_count' | 'invalid_email_count' | 'skipped'>> = {
      leads_uploaded: 0,
      already_in_campaign: 0,
      duplicate_email_count: 0,
      invalid_email_count: 0,
      skipped: 0,
    };
    let remainingInPlan: number | undefined;
    const errors: string[] = [];
    const handoffRows: Record<string, unknown>[] = [];
    const now = new Date().toISOString();

    for (let i = 0; i < leads.length; i += CHUNK) {
      const chunk = leads.slice(i, i + CHUNK);
      let status: 'sent' | 'failed' = 'sent';
      let errorMessage: string | null = null;

      // Contact custom fields fill {{custom_*}} variables of campaigns built from ACA sequences.
      const { data: contactRows } = await supabase
        .from('crm_contacts')
        .select('id, custom_fields')
        .eq('organization_id', organizationId)
        .in('id', chunk.map((l) => l.contact.id));
      const customById = new Map((contactRows ?? []).map((r) => [r.id, r.custom_fields as Record<string, unknown> | null]));

      try {
        const res = await client.addLeads(campaignId, chunk.map((l) => buildLead(l, leadsOnly, customById.get(l.contact.id))), {
          skipIfInWorkspace: body.skipIfInWorkspace ?? false,
          verify: body.verifyLeads ?? false,
        });
        totals.leads_uploaded += res.leads_uploaded ?? 0;
        totals.already_in_campaign += res.already_in_campaign ?? 0;
        totals.duplicate_email_count += res.duplicate_email_count ?? 0;
        totals.invalid_email_count += res.invalid_email_count ?? 0;
        totals.skipped += res.skipped ?? 0;
        if (typeof res.remaining_in_plan === 'number') remainingInPlan = res.remaining_in_plan;

        // A single lead that PlusVibe neither added nor already had is a failure.
        if (chunk.length === 1 && !(res.leads_uploaded || res.already_in_campaign)) {
          status = 'failed';
          errorMessage = res.invalid_email_count
            ? 'PlusVibe rejected the email address as invalid'
            : res.overflowed_lead_count
              ? 'PlusVibe plan lead limit reached'
              : res.skipped
                ? 'PlusVibe skipped the lead (already in the workspace or in another active campaign)'
                : 'PlusVibe did not add the lead';
        }
      } catch (err) {
        status = 'failed';
        errorMessage = err instanceof PlusVibeError || err instanceof Error ? err.message : String(err);
        errors.push(errorMessage);
      }

      for (const l of chunk) {
        handoffRows.push({
          campaign_id: internalCampaignId || null,
          progress_id: l.progressId || null,
          contact_id: l.contact.id,
          organization_id: organizationId,
          tool_type: 'plusvibe',
          connection_id: connectionId,
          external_campaign_id: campaignId,
          email_subject: leadsOnly ? null : l.personalizedSubject ?? null,
          email_body: leadsOnly ? null : l.personalizedBody ?? null,
          push_mode: leadsOnly ? 'leads_only' : 'with_sequences',
          status,
          external_lead_id: null,
          pushed_at: now,
          error_message: errorMessage,
        });
      }
    }

    for (let i = 0; i < handoffRows.length; i += 500) {
      const { error: handoffError } = await supabase.from('lead_handoffs').insert(handoffRows.slice(i, i + 500));
      if (handoffError) console.error('[push-to-plusvibe] failed to record handoffs:', handoffError.message);
    }

    const accepted = totals.leads_uploaded + totals.already_in_campaign;
    const success = errors.length === 0 && (leads.length > 1 || accepted > 0);

    return json({
      success,
      pushed: totals.leads_uploaded,
      alreadyInCampaign: totals.already_in_campaign,
      duplicates: totals.duplicate_email_count,
      invalid: totals.invalid_email_count,
      skipped: totals.skipped,
      remainingInPlan,
      ...(byContacts && { notSendable }),
      errors,
      error: success ? undefined : (errors[0] || (handoffRows[0]?.error_message as string) || 'PlusVibe did not add the lead'),
    }, success ? 200 : 400);
  } catch (error) {
    console.error('[push-to-plusvibe] error:', error);
    return json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});
