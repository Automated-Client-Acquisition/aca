import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { graphGet, MetaError } from './meta-ads.ts';
import { normalizePhone } from './phone.ts';
import { ApiError } from './rest-api.ts';

const META_ID = /^[0-9]{1,32}$/;
const META_CURSOR = /^[a-zA-Z0-9+/=_.~-]{1,4096}$/;
const PAGE_SIZE = 100;
const MAX_FORM_PAGES = 50;

type JsonRecord = Record<string, unknown>;

type MetaForm = {
  id: string;
  name: string;
  status: string | null;
};

type LeadImportOptions = {
  after?: string;
  test?: boolean;
};

type LeadImportCounts = {
  created: number;
  matched: number;
  alreadyImported: number;
  skipped: number;
};

type LeadImportResult = LeadImportCounts & {
  scanned: number;
  nextCursor: string | null;
};

type GraphPage = {
  rows: JsonRecord[];
  nextCursor: string | null;
};

function record(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : null;
}

function text(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.replaceAll('\0', '').trim();
  return (clean.length > limit ? Array.from(clean).slice(0, limit).join('') : clean) || null;
}

function metaId(value: unknown): string | null {
  return typeof value === 'string' && META_ID.test(value) ? value : null;
}

async function getLeadGraph(path: string, pageToken: string, params: Record<string, string>, fetcher: typeof fetch) {
  try {
    // Use fixed, relative Graph routes and the server-held token in a header.
    // Response paging links may carry credentials and are never forwarded.
    return record(await graphGet(path, '', params, (input) => fetcher(input, {
      headers: { Authorization: `Bearer ${pageToken}` },
      redirect: 'error',
    })));
  } catch (error) {
    if (error instanceof MetaError) {
      if (error.kind === 'auth') throw new ApiError('Reconnect this Facebook Page to access lead forms.', 401);
      if (error.kind === 'permission') {
        throw new ApiError('Facebook denied lead access. Check the Page and Leads Access settings in Meta.', 403);
      }
      if (error.kind === 'rate_limit') throw new ApiError('Facebook is rate limiting lead retrieval. Try again shortly.', 429);
    }
    throw new ApiError('ACA could not retrieve lead forms or leads from Facebook.', 502);
  }
}

async function getLeadGraphPage(path: string, pageToken: string, fields: string, after: string | undefined, fetcher: typeof fetch): Promise<GraphPage> {
  const params = { fields, limit: String(PAGE_SIZE), ...(after ? { after } : {}) };
  const page = await getLeadGraph(path, pageToken, params, fetcher);
  if (!Array.isArray(page?.data)) throw new ApiError('Facebook returned an invalid lead response.', 502);
  const paging = record(page.paging);
  const cursor = record(paging?.cursors)?.after;
  if (paging?.next && (typeof cursor !== 'string' || !META_CURSOR.test(cursor) || cursor === after)) {
    throw new ApiError('Facebook returned an invalid lead pagination cursor.', 502);
  }
  return { rows: page.data.map((value) => record(value) ?? {}), nextCursor: paging?.next ? String(cursor) : null };
}

function parseForm(row: JsonRecord): MetaForm | null {
  const id = metaId(row.id);
  if (!id) return null;
  return { id, name: text(row.name, 250) ?? 'Untitled form', status: text(row.status, 50) };
}

async function* getFormPages(pageId: string, pageToken: string, fields: string, fetcher: typeof fetch) {
  if (!metaId(pageId)) throw new ApiError('Choose a valid Facebook Page.');
  let after: string | undefined;
  const seenCursors = new Set<string>();
  for (let pageIndex = 0; pageIndex < MAX_FORM_PAGES; pageIndex++) {
    const page = await getLeadGraphPage(`${pageId}/leadgen_forms`, pageToken, fields, after, fetcher);
    yield page.rows;
    if (!page.nextCursor) return;
    if (seenCursors.has(page.nextCursor)) break;
    seenCursors.add(page.nextCursor);
    after = page.nextCursor;
  }
  throw new ApiError('Facebook returned too many form pages to verify the result.', 502);
}

export async function listMetaLeadForms(pageId: string, pageToken: string, fetcher: typeof fetch = fetch): Promise<{ forms: MetaForm[] }> {
  const forms = new Map<string, MetaForm>();
  for await (const rows of getFormPages(pageId, pageToken, 'id,name,status', fetcher)) {
    for (const row of rows) {
      const form = parseForm(row);
      if (form) forms.set(form.id, form);
    }
  }
  return { forms: [...forms.values()] };
}

async function findOwnedForm(pageId: string, pageToken: string, formId: string, fetcher: typeof fetch) {
  for await (const rows of getFormPages(pageId, pageToken, 'id,questions', fetcher)) {
    const form = rows.find((row) => row.id === formId);
    if (form) return form;
  }
  throw new ApiError('This instant form was not found on the connected Facebook Page.', 404);
}

function questionTypes(value: unknown): Map<string, string> {
  const result = new Map<string, string>();
  if (Array.isArray(value)) {
    for (const item of value) {
      const question = record(item);
      const key = text(question?.key, 250)?.toLowerCase();
      const type = text(question?.type, 50)?.toLowerCase();
      if (key && type) result.set(key, type);
    }
  }
  return result;
}

function contactForLead(lead: JsonRecord, formId: string, pageId: string, typesByKey: Map<string, string>, test: boolean) {
  const leadId = metaId(lead.id);
  if (!leadId || (lead.form_id != null && lead.form_id !== formId) || !Array.isArray(lead.field_data)) return null;

  const values = new Map<string, string>();
  for (const item of lead.field_data) {
    const field = record(item);
    const key = text(field?.name, 250)?.toLowerCase();
    if (!key || !Array.isArray(field?.values)) continue;
    const value = field.values.map((entry) => text(entry, 500)).find((entry) => entry !== null);
    const type = typesByKey.get(key) ?? key;
    if (value && !values.has(type)) values.set(type, value);
  }

  const firstName = values.get('first_name');
  const lastName = values.get('last_name');
  const fullName = values.get('full_name') ?? [firstName, lastName].filter(Boolean).join(' ');
  const email = [values.get('email'), values.get('work_email'), values.get('email_alias')].map((x) => x?.toLowerCase())
    .find((x) => x && x.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  const country = values.get('country');
  const rawPhone = ['phone_number', 'phone', 'phone_otp', 'mobile_phone', 'work_phone_number', 'whatsapp_number', 'user_provided_phone_number']
    .map((type) => values.get(type)).find((value) => value && /^(?=.*\d{2})[+()\d .-]{6,40}$/.test(value) && value.replace(/\D/g, '').length >= 6);
  const phone = normalizePhone(rawPhone, { contact: country })?.phone_e164 ?? rawPhone;

  if (!fullName && !email && !phone) return null;
  const createdTime = typeof lead.created_time === 'string' ? Date.parse(lead.created_time) : NaN;
  return {
    meta_lead_id: leadId,
    display_name: fullName || email || phone,
    first_name: firstName,
    last_name: lastName,
    primary_email: email,
    primary_phone: phone,
    company: values.get('company_name'),
    job_title: values.get('job_title'),
    city: values.get('city'),
    state: values.get('state') ?? values.get('province'),
    country,
    source: test ? 'facebook_test_lead' : 'facebook_lead_ads',
    discovery_metadata: {
      facebook_lead_ads: {
        page_id: pageId,
        form_id: formId,
        submitted_at: Number.isFinite(createdTime) ? new Date(createdTime).toISOString() : null,
        test,
      },
    },
  };
}

export async function importMetaFormLeads(
  supabase: SupabaseClient,
  organizationId: string,
  pageId: string,
  pageToken: string,
  formId: string,
  options: LeadImportOptions = {},
  fetcher: typeof fetch = fetch,
): Promise<LeadImportResult> {
  if (!metaId(formId)) throw new ApiError('Choose a valid Facebook instant form.');
  if (options.after !== undefined && (typeof options.after !== 'string' || !META_CURSOR.test(options.after))) {
    throw new ApiError('Invalid Facebook lead cursor.');
  }

  const form = await findOwnedForm(pageId, pageToken, formId, fetcher);
  const types = questionTypes(form.questions);
  const test = options.test === true;
  const fields = 'id,form_id,created_time,field_data';
  const page = await getLeadGraphPage(
    `${formId}/${test ? 'test_leads' : 'leads'}`,
    pageToken,
    test ? 'id,created_time' : fields,
    options.after,
    fetcher,
  );
  if (page.rows.length > PAGE_SIZE) throw new ApiError('Facebook returned more leads than ACA can import in one batch.', 502);
  const leads = new Map<string, NonNullable<ReturnType<typeof contactForLead>>>();
  for (const item of page.rows) {
    // The test-leads edge lists test IDs. Use Meta's normal lead node for the
    // contact fields so QA exercises the same field mapping as an ordinary import.
    const leadId = metaId(item.id);
    const lead = test && leadId ? await getLeadGraph(leadId, pageToken, { fields }, fetcher) : item;
    if (!lead || (test && lead.id !== leadId)) continue;
    const contact = contactForLead(lead, formId, pageId, types, test);
    if (contact && !leads.has(contact.meta_lead_id)) leads.set(contact.meta_lead_id, contact);
  }

  const scanned = page.rows.length;
  const nextCursor = page.nextCursor;
  if (leads.size === 0) return { scanned, created: 0, matched: 0, alreadyImported: 0, skipped: scanned, nextCursor };

  const { data, error } = await supabase.rpc('import_meta_form_lead_batch', {
    p_organization_id: organizationId,
    p_rows: [...leads.values()],
  });
  const result = record(data);
  if (error || !result ||
    !['created', 'matched', 'alreadyImported', 'skipped'].every((key) => Number.isSafeInteger(result[key]) && Number(result[key]) >= 0)) {
    throw new ApiError('ACA could not save this batch of Facebook leads. It is safe to retry.', 502);
  }
  const counts = result as LeadImportCounts;
  if (counts.created + counts.matched + counts.alreadyImported + counts.skipped !== leads.size) {
    throw new ApiError('ACA could not verify the imported counts. It is safe to retry.', 502);
  }
  return { ...counts, scanned, skipped: counts.skipped + scanned - leads.size, nextCursor };
}
