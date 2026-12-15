/**
 * PlusVibe API client (https://developer.plusvibe.ai/).
 *
 * - Base https://api.plusvibe.ai/api/v1, auth header `x-api-key`.
 * - One key covers every workspace of the PlusVibe account; every call needs
 *   `workspace_id` (query string on GET/DELETE-with-query, JSON body otherwise).
 * - 10 requests/second; 429 carries `Retry-After` (seconds). We retry 429 and
 *   5xx a few times with backoff.
 * - List endpoints page with `starting_after` -> `has_more` / `next_starting_after`.
 * - Webhooks are signed: Signature = hex(HMAC-SHA256(secret, raw body)).
 */

export const PLUSVIBE_API_BASE = 'https://api.plusvibe.ai/api/v1';

export class PlusVibeError extends Error {
  status: number;
  code: 'AUTHENTICATION_FAILED' | 'RATE_LIMITED' | 'NOT_FOUND' | 'BAD_REQUEST' | 'SERVER_ERROR' | 'NETWORK_ERROR';
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'PlusVibeError';
    this.status = status;
    this.body = body;
    this.code =
      status === 401 || status === 403 ? 'AUTHENTICATION_FAILED'
      : status === 429 ? 'RATE_LIMITED'
      : status === 404 ? 'NOT_FOUND'
      : status === 0 ? 'NETWORK_ERROR'
      : status >= 500 ? 'SERVER_ERROR'
      : 'BAD_REQUEST';
  }
}

export interface PlusVibeWorkspace {
  _id: string;
  name: string;
}

export interface PlusVibeCampaign {
  id: string;
  camp_name: string;
  status: string;
  campaign_type?: string;
  parent_camp_id?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface PlusVibeLeadInput {
  email: string;
  first_name?: string;
  last_name?: string;
  notes?: string;
  city?: string;
  country?: string;
  phone_number?: string;
  company_name?: string;
  company_website?: string;
  linkedin_person_url?: string;
  linkedin_company_url?: string;
  custom_variables?: Record<string, string>;
}

export interface PlusVibeSmtpAccountInput {
  first_name: string;
  last_name: string;
  email: string;
  daily_limit: number;
  /** IMAP username / password */
  username: string;
  password: string;
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_username: string;
  smtp_password: string;
  smtp_port: number;
  min_interval?: number;
  enable_warmup?: 'yes' | 'no';
  warmup_daily_limit?: number;
  enable_warmup_rampup?: 'yes' | 'no';
}

export interface PlusVibeAddLeadsResult {
  status?: string;
  total_sent?: number;
  leads_uploaded?: number;
  duplicate_email_count?: number;
  already_in_campaign?: number;
  invalid_email_count?: number;
  skipped?: number;
  remaining_in_plan?: number;
  overflowed_lead_count?: number;
  verification_task_id?: string;
}

/**
 * PlusVibe renders templates as HTML. ACA writes plain text, so line breaks
 * become <br> (text that already looks like HTML is left alone).
 */
export function toPlusVibeHtml(text: string): string {
  if (!text) return '';
  if (/<(p|br|div|a|span|strong|em|ul|ol|li)\b/i.test(text)) return text;
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n/g, '\n')
    .replace(/\n/g, '<br>');
}

export interface PlusVibePage<T> {
  data: T[];
  has_more: boolean;
  next_starting_after: string | null;
}

export type PlusVibeWebhookEvent =
  | 'FIRST_EMAIL_REPLIES'
  | 'ALL_EMAIL_REPLIES'
  | 'ALL_SUBSEQUENCE_REPLIES'
  | 'ALL_POSITIVE_REPLIES'
  | 'EMAIL_SENT'
  | 'BOUNCED_EMAIL'
  | 'UNIBOX_EMAIL_SENT'
  | 'SYSTEM_ALERT'
  | `LEAD_MARKED_AS_${string}`;

/**
 * Events ACA subscribes to when a connection is made. A LEAD_MARKED_AS_<KEY>
 * event is added per lead label in the workspace (see buildAcaWebhookEvents).
 */
export const ACA_PLUSVIBE_BASE_EVENTS: PlusVibeWebhookEvent[] = [
  'ALL_EMAIL_REPLIES',
  'UNIBOX_EMAIL_SENT',
  'EMAIL_SENT',
  'BOUNCED_EMAIL',
  'SYSTEM_ALERT',
];

/** Used when the workspace's label list can't be read. */
const FALLBACK_LABEL_KEYS = ['INTERESTED', 'NOT_INTERESTED'];

export function buildAcaWebhookEvents(labelKeys: string[]): string[] {
  const keys = labelKeys.length ? labelKeys : FALLBACK_LABEL_KEYS;
  const labelEvents = keys.map((k) => `LEAD_MARKED_AS_${k.toUpperCase()}`);
  return [...new Set([...ACA_PLUSVIBE_BASE_EVENTS, ...labelEvents])];
}

export interface PlusVibeLeadLabel {
  id: string | null;
  key: string;
  name: string;
  sentiment?: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | string;
  is_system?: number;
}

/** System alerts ACA asks for (SYSTEM_ALERT needs an explicit list). */
export const ACA_PLUSVIBE_SYSTEM_ALERTS = [
  'EMAIL_ACCOUNT_DISCONNECTED',
  'EMAIL_ACCOUNT_FORWARDING_BOUNCED',
  'CAMPAIGN_AUTO_PAUSED',
  'WEBHOOK_DISABLED',
  'BILLING_PAYMENT_FAILED',
  'BILLING_SUBSCRIPTION_EXPIRED',
];

type Query = Record<string, string | number | boolean | undefined | null>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class PlusVibeClient {
  private apiKey: string;
  private workspaceId?: string;
  private maxRetries: number;

  constructor(apiKey: string, workspaceId?: string, opts: { maxRetries?: number } = {}) {
    this.apiKey = apiKey;
    this.workspaceId = workspaceId;
    this.maxRetries = opts.maxRetries ?? 3;
  }

  withWorkspace(workspaceId: string): PlusVibeClient {
    return new PlusVibeClient(this.apiKey, workspaceId, { maxRetries: this.maxRetries });
  }

  private requireWorkspace(): string {
    if (!this.workspaceId) throw new Error('PlusVibe workspace_id is required for this call');
    return this.workspaceId;
  }

  /**
   * Low-level request. GET puts params (plus workspace_id) in the query string;
   * other methods send them as JSON body. `query` always goes to the URL.
   */
  async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    opts: { query?: Query; body?: Record<string, unknown>; withWorkspace?: boolean } = {},
  ): Promise<T> {
    const withWs = opts.withWorkspace !== false && !!this.workspaceId;
    const url = new URL(PLUSVIBE_API_BASE + path);
    const query: Query = { ...(opts.query || {}) };
    let body = opts.body ? { ...opts.body } : undefined;

    if (withWs) {
      if (method === 'GET') query.workspace_id = this.workspaceId;
      else body = { workspace_id: this.workspaceId, ...(body || {}) };
    }
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }

    let attempt = 0;
    while (true) {
      let res: Response;
      try {
        res = await fetch(url.toString(), {
          method,
          headers: {
            'x-api-key': this.apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        if (attempt < this.maxRetries) {
          attempt++;
          await sleep(500 * 2 ** attempt);
          continue;
        }
        throw new PlusVibeError(
          `PlusVibe network error: ${err instanceof Error ? err.message : String(err)}`,
          0,
          null,
        );
      }

      const text = await res.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        /* keep raw text */
      }

      if (res.ok) return parsed as T;

      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt < this.maxRetries) {
        attempt++;
        const retryAfter = Number(res.headers.get('Retry-After'));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter, 30) * 1000
          : 1000 * 2 ** attempt;
        await sleep(waitMs);
        continue;
      }

      const detail =
        (parsed && typeof parsed === 'object' &&
          ((parsed as Record<string, unknown>).error || (parsed as Record<string, unknown>).message)) ||
        (typeof parsed === 'string' ? parsed.slice(0, 300) : '');
      throw new PlusVibeError(`PlusVibe ${method} ${path} failed (${res.status}): ${detail}`, res.status, parsed);
    }
  }

  /** Walks a `starting_after` paged list endpoint. */
  async *paginate<T>(path: string, query: Query = {}, pageSize = 100): AsyncGenerator<T> {
    let startingAfter: string | null = null;
    while (true) {
      const page: PlusVibePage<T> = await this.request<PlusVibePage<T>>('GET', path, {
        query: { ...query, limit: pageSize, starting_after: startingAfter ?? undefined },
      });
      for (const item of page?.data || []) yield item;
      if (!page?.has_more || !page.next_starting_after) return;
      startingAfter = page.next_starting_after;
    }
  }

  // ---------------------------------------------------------------- workspace

  /** Tests the key and returns the workspaces it can reach. */
  async listWorkspaces(): Promise<PlusVibeWorkspace[]> {
    const res = await this.request<{ status: string; workspaces: PlusVibeWorkspace[] }>(
      'GET',
      '/authenticate',
      { withWorkspace: false },
    );
    return res?.workspaces || [];
  }

  // ---------------------------------------------------------------- campaigns

  async listCampaigns(opts: { status?: string; max?: number } = {}): Promise<PlusVibeCampaign[]> {
    this.requireWorkspace();
    const out: PlusVibeCampaign[] = [];
    const max = opts.max ?? 1000;
    for await (const c of this.paginate<PlusVibeCampaign>('/campaign/list-all', { status: opts.status })) {
      out.push(c);
      if (out.length >= max) break;
    }
    return out;
  }

  // ---------------------------------------------------------------- leads

  /**
   * Adds leads to a campaign. PlusVibe answers with counts only (no lead ids):
   * leads_uploaded, already_in_campaign, duplicate_email_count, invalid_email_count, skipped.
   */
  async addLeads(
    campaignId: string,
    leads: PlusVibeLeadInput[],
    opts: { skipIfInWorkspace?: boolean; skipLeadInActivePausedCampaign?: boolean; overwrite?: boolean; verify?: boolean } = {},
  ): Promise<PlusVibeAddLeadsResult> {
    this.requireWorkspace();
    return await this.request<PlusVibeAddLeadsResult>('POST', '/lead/add', {
      body: {
        campaign_id: campaignId,
        skip_if_in_workspace: opts.skipIfInWorkspace ?? false,
        skip_lead_in_active_pause_camp: opts.skipLeadInActivePausedCampaign ?? false,
        is_overwrite: opts.overwrite ?? true,
        verify_lead: opts.verify ?? false,
        leads,
      },
    });
  }

  async deleteLeads(campaignId: string, emails: string[]): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('POST', '/lead/delete', {
      body: {
        campaign_id: campaignId,
        delete_list: emails,
        delete_parent_lead: true,
        delete_all_from_company: false,
      },
    });
  }

  // ---------------------------------------------------------------- unibox

  /**
   * Replies in an existing Unibox thread. `replyToId` is a PlusVibe email id
   * (webhook `last_email_id`). Returns the id of the sent email.
   */
  async replyToEmail(input: {
    replyToId: string;
    subject: string;
    from: string;
    to: string;
    body: string;
    cc?: string;
    bcc?: string;
    attachments?: Array<{ file_name: string; content: string }>;
  }): Promise<{ id?: string; status?: string }> {
    const body: Record<string, unknown> = {
      reply_to_id: input.replyToId,
      subject: input.subject,
      from: input.from,
      to: input.to,
      body: input.body,
    };
    if (input.cc) body.cc = input.cc;
    if (input.bcc) body.bcc = input.bcc;
    if (input.attachments?.length) body.attachments = input.attachments;
    // workspace_id is added like on every call (the Getting Started page says all
    // endpoints need it, though the reply schema doesn't list it).
    return await this.request<{ id?: string; status?: string }>('POST', '/unibox/emails/reply', { body });
  }

  // ---------------------------------------------------------------- labels

  async listLeadLabels(): Promise<PlusVibeLeadLabel[]> {
    this.requireWorkspace();
    const res = await this.request<unknown>('GET', '/workspace-settings/lead-labels');
    if (Array.isArray(res)) return res as PlusVibeLeadLabel[];
    const r = res as Record<string, unknown>;
    return (Array.isArray(r?.data) ? r.data : Array.isArray(r?.labels) ? r.labels : []) as PlusVibeLeadLabel[];
  }

  // ---------------------------------------------------------------- campaign management

  async createCampaign(name: string): Promise<string> {
    this.requireWorkspace();
    const res = await this.request<{ id?: string; _id?: string }>('POST', '/campaign/add/campaign', { body: { camp_name: name } });
    const id = res?.id || res?._id;
    if (!id) throw new Error('PlusVibe did not return a campaign id');
    return id;
  }

  /** PATCH /campaign/update/campaign: name, schedule, sequences, accounts, settings. */
  async updateCampaign(campaignId: string, patch: Record<string, unknown>): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('PATCH', '/campaign/update/campaign', { body: { campaign_id: campaignId, ...patch } });
  }

  async launchCampaign(campaignId: string): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('POST', '/campaign/launch', { body: { campaign_id: campaignId } });
  }

  async pauseCampaign(campaignId: string): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('POST', '/campaign/pause', { body: { campaign_id: campaignId } });
  }

  /** Archive keeps lead data (`is_archive: yes`); otherwise the campaign is deleted. */
  async deleteCampaign(campaignId: string, archive = true): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('DELETE', '/campaign/delete', {
      body: { campaign_id: campaignId, is_archive: archive ? 'yes' : 'no', is_save_lead_data: 'yes' },
    });
  }

  /** Per-campaign stats for a date range (all campaigns when campaignId is omitted). */
  async campaignStats(startDate: string, endDate?: string, campaignId?: string): Promise<Array<Record<string, unknown>>> {
    this.requireWorkspace();
    const res = await this.request<unknown>('GET', '/analytics/campaign/stats', {
      query: { start_date: startDate, end_date: endDate, campaign_id: campaignId },
    });
    if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
    const r = res as Record<string, unknown>;
    return (Array.isArray(r?.data) ? r.data : []) as Array<Record<string, unknown>>;
  }

  async variationStats(campaignId: string): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('GET', '/campaign/get/variation-stats', { query: { campaign_id: campaignId } });
  }

  // ---------------------------------------------------------------- email accounts

  async listEmailAccounts(max = 1000): Promise<Array<Record<string, unknown>>> {
    this.requireWorkspace();
    const out: Array<Record<string, unknown>> = [];
    let startingAfter: string | undefined;
    while (out.length < max) {
      const res = await this.request<Record<string, unknown>>('GET', '/account/list', {
        query: { limit: 100, starting_after: startingAfter },
      });
      const page = (Array.isArray(res?.accounts) ? res.accounts : Array.isArray(res?.data) ? res.data : []) as Array<Record<string, unknown>>;
      out.push(...page);
      const next = (res?.next_starting_after as string) || undefined;
      if (!res?.has_more || !next || page.length === 0) break;
      startingAfter = next;
    }
    return out.slice(0, max);
  }

  /**
   * Bulk-adds SMTP/IMAP accounts. Asynchronous on PlusVibe's side: a success only
   * means the request was accepted; PlusVibe emails the upload results.
   */
  async bulkAddSmtpAccounts(accounts: PlusVibeSmtpAccountInput[]): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('POST', '/account/bulk-add-regular-accounts', { body: { accounts } });
  }

  async setWarmup(accountIds: string[], active: boolean): Promise<unknown> {
    this.requireWorkspace();
    return await this.request('PATCH', '/account/bulk-update-warmup', {
      body: { ids: accountIds, warmup_status: active ? 'ACTIVE' : 'INACTIVE' },
    });
  }

  /** Per-mailbox warmup placement (inbox / spam / promotion) for a date range. */
  async warmupStatsBulk(startDate: string, endDate: string): Promise<Array<Record<string, unknown>>> {
    return await this.pagedAccountStats('/account/warmup-stats/bulk', startDate, endDate);
  }

  /** Per-mailbox campaign sending stats for a date range (`header` holds the totals). */
  async emailStatsBulk(startDate: string, endDate: string): Promise<Array<Record<string, unknown>>> {
    return await this.pagedAccountStats('/account/email-stats/bulk', startDate, endDate);
  }

  private async pagedAccountStats(path: string, startDate: string, endDate: string, max = 2000) {
    this.requireWorkspace();
    const out: Array<Record<string, unknown>> = [];
    let startingAfter: string | undefined;
    while (out.length < max) {
      const res = await this.request<Record<string, unknown>>('GET', path, {
        query: { start_date: startDate, end_date: endDate, limit: 100, starting_after: startingAfter, include_chart: false },
      });
      const page = (Array.isArray(res?.accounts) ? res.accounts : []) as Array<Record<string, unknown>>;
      out.push(...page);
      const next = (res?.next_starting_after as string) || (page.length ? String(page[page.length - 1].email_acc_id ?? '') : '');
      if (!res?.has_more || !next || !page.length) break;
      startingAfter = next;
    }
    return out;
  }

  async listTags(): Promise<Array<Record<string, unknown>>> {
    this.requireWorkspace();
    const out: Array<Record<string, unknown>> = [];
    for await (const t of this.paginate<Record<string, unknown>>('/tags/list')) out.push(t);
    return out;
  }

  // ---------------------------------------------------------------- webhooks

  async addWebhook(input: {
    name: string;
    url: string;
    eventTypes: string[];
    secret: string;
    campIds?: string[];
    alerts?: string[];
    ignoreOoo?: boolean;
    ignoreAutomatic?: boolean;
  }): Promise<{ _id: string }> {
    this.requireWorkspace();
    const body: Record<string, unknown> = {
      name: input.name,
      url: input.url,
      camp_ids: input.campIds ?? ['ALL'],
      event_types: input.eventTypes,
      secret: input.secret,
      ignore_ooo: input.ignoreOoo ? 1 : 0,
      ignore_automatic: input.ignoreAutomatic ? 1 : 0,
    };
    if (input.eventTypes.includes('SYSTEM_ALERT') && input.alerts?.length) {
      body.alerts = Object.fromEntries(input.alerts.map((a) => [a, { type: 'URGENT' }]));
    }
    return await this.request<{ _id: string }>('POST', '/hook/add', { body });
  }

  async listWebhooks(): Promise<Array<{ _id: string; name?: string; url?: string; [k: string]: unknown }>> {
    this.requireWorkspace();
    const res = await this.request<unknown>('GET', '/hook/list');
    if (Array.isArray(res)) return res;
    const r = res as Record<string, unknown>;
    return (Array.isArray(r?.data) ? r.data : Array.isArray(r?.webhooks) ? r.webhooks : []) as Array<{ _id: string }>;
  }

  /** The docs don't spell out the body; `ids` matches the other bulk deletes. */
  async deleteWebhooks(ids: string[]): Promise<void> {
    this.requireWorkspace();
    await this.request('DELETE', '/hook/del', { body: { ids } });
  }
}

// ------------------------------------------------------------------ webhooks

/** hex(HMAC-SHA256(secret, rawBody)) — PlusVibe's `Signature` header. */
export async function computePlusVibeSignature(secret: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPlusVibeSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | null,
): Promise<boolean> {
  if (!signatureHeader) return false;
  const expected = await computePlusVibeSignature(secret, rawBody);
  return timingSafeEqual(expected, signatureHeader.trim().toLowerCase());
}

/** Random secret / URL token (hex). */
export function randomHex(bytes = 24): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
