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

type StepResult = { output: any; next?: 'yes' | 'no'; wait_until?: string; skip?: boolean };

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
      const r = await replyToLeadComment(supabase, lead.id, c);
      return { output: { replied: r.done, status: r.status, detail: r.detail, person: lead.commenter_name }, skip: !!r.skipped };
    }
    case 'send_dm': {
      const lead = await leadForStep(supabase, org, ctx);
      const r = await sendLeadDm(supabase, lead.id, c);
      return { output: { sent: r.done, status: r.status, detail: r.detail, person: lead.commenter_name }, skip: !!r.skipped };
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
      const minutes = Math.min(60 * 24 * 7, Math.max(1, Number(c.minutes) || 60));
      return { output: { minutes }, wait_until: new Date(Date.now() + minutes * 60_000).toISOString() };
    }
    default:
      throw new Error(`Unknown step type "${node.type}"`);
  }
}

// ---------------------------------------------------------------------------
// Single-step test (the ▶ Test on each step). Steps that only read or compute run for real;
// steps that write (contacts, lists, outreach, Slack, HTTP) show what they would do instead.

const WRITE_STEPS = new Set(['find_or_create_contact', 'update_contact', 'add_to_list', 'enroll_sequence', 'enroll_campaign', 'slack', 'http', 'delay']);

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
    case 'slack': return { output: { preview: true, would_post: fill(c.text, ctx) } };
    case 'http': {
      const method = ['POST', 'PUT', 'PATCH', 'GET'].includes(c.method) ? c.method : 'POST';
      return { output: { preview: true, method, url: fill(c.url, ctx), body: method === 'GET' ? null : fill(c.body ?? '{{contact}}', ctx).slice(0, 4000) } };
    }
    case 'delay': return { output: { preview: true, would_wait_minutes: Math.min(60 * 24 * 7, Math.max(1, Number(c.minutes) || 60)) } };
    default: throw new Error(`No preview for "${node.type}"`);
  }
}

// ---------------------------------------------------------------------------
// Run loop

function nextNodes(g: Graph, id: string, branch?: 'yes' | 'no'): string[] {
  return g.edges.filter((e) => e.source === id && (!branch || (e.sourceHandle ?? 'yes') === branch)).map((e) => e.target);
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
    try {
      const r = await execNode(supabase, run, node, ctx, keysCache);
      ctx[node.id] = r.output;
      steps++;
      await supabase.from('workflow_run_steps').insert({
        run_id: run.id, organization_id: run.organization_id, node_id: node.id, node_type: node.type, label: node.label ?? node.type,
        status: r.wait_until ? 'waiting' : r.skip ? 'skipped' : 'done', input: inputPreview, output: r.output, ms: Date.now() - t0,
      });
      queue = [...nextNodes(g, node.id, node.type === 'condition' ? r.next : undefined), ...queue];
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

    if (action === 'work') {
      if (!isServiceRoleRequest(req)) return json({ error: 'Forbidden' }, 403);
      const job = work(supabase);
      // @ts-ignore EdgeRuntime exists in Supabase edge functions
      if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(job); return json({ accepted: true }); }
      await job;
      return json({ done: true });
    }

    const organizationId = String(body.organization_id ?? '');
    await assertOrgAccess(req, supabase, organizationId);
    const caller = await authenticateRequest(req, supabase).catch(() => null);
    const { data: wf } = await supabase.from('workflows').select('*').eq('id', body.workflow_id).eq('organization_id', organizationId).maybeSingle();
    if (!wf || wf.archived_at) return json({ success: false, error: 'Workflow not found.' });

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
        trigger_type: ['list_member_added', 'webhook', 'signal', 'comment_keyword'].includes(t.trigger_type) ? t.trigger_type : 'manual',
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
