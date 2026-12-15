/**
 * Workspace memory (tasks/aca-agent-layer-spec.md, Part A): what the AI knows about an
 * organization, shared by the agent (MCP, CLI, /v1/context) and the app's Context page.
 *
 *   sections     typed prose (business_overview, offers, positioning, current_goal,
 *                writing_rules, channels) + custom ones an agent creates
 *   competitors  one row each
 *   log          append-only: research (what was looked up, so it isn't bought twice),
 *                learning (what worked, with evidence), decision (choices not to re-ask)
 *
 * get_context is the digest every skill reads first. Nothing here calls a model.
 * Frontend mirror of SECTIONS: src/lib/workspace-context.ts (keep in sync).
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';

export class ContextError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'ContextError';
  }
}

/** Who made a change: a client label stamped by the server ("MCP", "ACA CLI", "ACA app"), never by the model. */
export interface Actor {
  label: string;
  userId: string | null;
}

export const SECTIONS = [
  { slug: 'business_overview', title: 'Business overview', hint: 'What the business does, for whom, how it makes money.' },
  { slug: 'offers', title: 'Offers', hint: 'What is being sold right now: each offer, its price, its proof, who it is for.' },
  { slug: 'positioning', title: 'Positioning', hint: 'Why buyers pick us, what we never claim, competitor claims we answer.' },
  { slug: 'current_goal', title: 'Current goal', hint: "This quarter's target in numbers, and what counts as progress." },
  { slug: 'writing_rules', title: 'Writing rules', hint: 'House rules for every post, email and reply: banned words and patterns, sign-off, CTA rules.' },
  { slug: 'channels', title: 'Channels', hint: 'Which accounts post what and how often, sending limits, channels to avoid.' },
] as const;
export type SectionSlug = (typeof SECTIONS)[number]['slug'];
const TYPED = new Set<string>(SECTIONS.map((s) => s.slug));

export const LOG_KINDS = ['research', 'learning', 'decision'] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export const LIMITS = {
  sectionChars: 6000,
  titleChars: 80,
  customSections: 20,
  competitors: 50,
  competitorNotes: 1000,
  logSummary: 1000,
  logTags: 8,
  digestLog: 20,
} as const;

const SLUG = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const DAY = 86400_000;

function clean(text: unknown, field: string, max: number): string {
  if (typeof text !== 'string') throw new ContextError(`${field} must be text`);
  const value = text.replace(/\r\n/g, '\n').trim();
  if (value.length > max) throw new ContextError(`${field} is ${value.length} characters; the limit is ${max}. Tighten it to the points another session needs.`);
  return value;
}

/** "acme.com" from "https://www.Acme.com/pricing". */
export function normalizeDomain(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) throw new ContextError('domain is required, e.g. "lemlist.com"');
  const raw = input.trim().toLowerCase();
  const host = raw.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) throw new ContextError(`"${input}" is not a domain. Pass the site's domain, e.g. "lemlist.com".`);
  return host;
}

function summarize(text: unknown, max = 160): string | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

// ---------------------------------------------------------------------------
// get_context
// ---------------------------------------------------------------------------

/** Open work waiting for an agent. The task queue (phase 2) adds kinds; until then, open slots. */
async function openWork(supabase: SupabaseClient, orgId: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const tasks = await supabase.from('agent_tasks').select('kind').eq('organization_id', orgId).in('status', ['open', 'claimed']).limit(1000);
  if (!tasks.error) {
    for (const t of tasks.data ?? []) out[t.kind] = (out[t.kind] ?? 0) + 1;
    return out;
  }
  // No queue yet: count open slots (one per post group).
  const { data } = await supabase.from('publish_queue').select('post_group_id').eq('organization_id', orgId).eq('status', 'open').limit(1000);
  const groups = new Set((data ?? []).map((r: any) => r.post_group_id));
  if (groups.size) out.fill_slot = groups.size;
  return out;
}

/**
 * The digest every skill reads first: the sections in full, competitors, the Brand Kit
 * (names, ids, defaults, one line each), strategy document names, the latest log entries,
 * open work, and which sections are still empty.
 */
export async function getContext(supabase: SupabaseClient, orgId: string, opts: { log_limit?: unknown } = {}) {
  const logLimit = Math.min(Math.max(Number(opts.log_limit) || LIMITS.digestLog, 0), 100);
  const [org, sections, competitors, log, settings, voices, icps, products, characters, docs, work] = await Promise.all([
    supabase.from('organizations').select('id, name').eq('id', orgId).maybeSingle(),
    supabase.from('workspace_context_sections').select('slug, title, content, is_custom, updated_by_label, updated_at').eq('organization_id', orgId),
    supabase.from('workspace_competitors').select('domain, name, notes').eq('organization_id', orgId).order('created_at'),
    logLimit
      ? supabase.from('workspace_log').select('id, kind, summary, tags, refs, created_by_label, created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(logLimit)
      : Promise.resolve({ data: [], error: null }),
    supabase.from('organization_settings').select('default_brand_voice_id, default_icp_id, default_product_id, default_character_id').eq('organization_id', orgId).maybeSingle(),
    supabase.from('library_brand_voices').select('id, name, description, tone').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(30),
    supabase.from('library_icps').select('id, name, summary, description').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(30),
    supabase.from('library_products').select('id, name, description, price, currency').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(30),
    supabase.from('library_characters').select('id, name, description').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(30),
    supabase.from('library_strategy_documents').select('id, name, document_type').eq('organization_id', orgId).eq('is_active', true).order('updated_at', { ascending: false }).limit(30),
    openWork(supabase, orgId),
  ]);
  for (const r of [sections, competitors, log]) if (r.error) throw new ContextError(r.error.message, 500);

  const defaults = (settings.data ?? {}) as Record<string, string | null>;
  const byslug = new Map(((sections.data ?? []) as any[]).map((s) => [s.slug, s]));
  const typed = SECTIONS.map((s) => {
    const row = byslug.get(s.slug);
    return { slug: s.slug, title: s.title, content: row?.content ?? '', updated_at: row?.updated_at ?? null, updated_by: row?.updated_by_label ?? null };
  });
  const custom = ((sections.data ?? []) as any[]).filter((s) => s.is_custom)
    .map((s) => ({ slug: s.slug, title: s.title ?? s.slug, content: s.content, updated_at: s.updated_at, updated_by: s.updated_by_label }));
  const kit = (rows: any[] | null, defaultId: string | null | undefined, line: (r: any) => string | null) =>
    (rows ?? []).map((r) => ({ id: r.id, name: r.name, default: r.id === defaultId, summary: line(r) }));

  return {
    organization: org.data ? { id: org.data.id, name: org.data.name } : { id: orgId },
    sections: typed,
    custom_sections: custom,
    missing_sections: typed.filter((s) => !s.content.trim()).map((s) => s.slug),
    competitors: competitors.data ?? [],
    brand_kit: {
      brand_voices: kit(voices.data, defaults.default_brand_voice_id, (r) => summarize(r.tone || r.description)),
      audiences: kit(icps.data, defaults.default_icp_id, (r) => summarize(r.summary || r.description)),
      products: kit(products.data, defaults.default_product_id, (r) => summarize([r.price ? `${r.price} ${r.currency ?? ''}`.trim() : null, r.description].filter(Boolean).join(' · '))),
      people: kit(characters.data, defaults.default_character_id, (r) => summarize(r.description)),
    },
    strategy_documents: (docs.data ?? []).map((d: any) => ({ id: d.id, name: d.name, type: d.document_type })),
    recent_log: log.data ?? [],
    open_work: work,
    how_to_use: 'Follow writing_rules as written in every piece. Before paid research, search_log for the same inputs in the last 30 days. When the user corrects a fact, update_context. After results come in, append_log a learning with the numbers.',
  };
}

// ---------------------------------------------------------------------------
// update_context
// ---------------------------------------------------------------------------

export type ContextOp =
  | { section: string; content: string; title?: string }
  | { custom_section: string; title?: string; content: string }
  | { remove_custom_section: string }
  | { add_competitors: Array<{ domain: string; name?: string; notes?: string }> }
  | { remove_competitor: string };

/** Apply patch operations in order. Each op is validated before anything is written. */
export async function updateContext(supabase: SupabaseClient, orgId: string, ops: unknown, actor: Actor) {
  const list = Array.isArray(ops) ? ops : ops && typeof ops === 'object' ? [ops] : [];
  if (!list.length) throw new ContextError('ops is required: e.g. [{ "section": "offers", "content": "..." }]');
  if (list.length > 20) throw new ContextError('At most 20 operations per call');

  // Validate everything first, so a bad op doesn't leave half the batch written.
  const plan: Array<() => Promise<string>> = [];
  const now = () => new Date().toISOString();
  for (const raw of list as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') throw new ContextError('Each op must be an object');
    if ('section' in raw) {
      const slug = String(raw.section);
      if (!TYPED.has(slug)) {
        throw new ContextError(`Unknown section "${slug}". Typed sections: ${[...TYPED].join(', ')}. For anything else use { "custom_section": "<slug>", "title", "content" }.`);
      }
      const content = clean(raw.content, `${slug} content`, LIMITS.sectionChars);
      plan.push(async () => {
        const { error } = await supabase.from('workspace_context_sections').upsert({
          organization_id: orgId, slug, title: SECTIONS.find((s) => s.slug === slug)!.title, content, is_custom: false,
          updated_by_label: actor.label, updated_by_user_id: actor.userId, updated_at: now(),
        }, { onConflict: 'organization_id,slug' });
        if (error) throw new ContextError(error.message, 500);
        return content ? `section ${slug} saved` : `section ${slug} cleared`;
      });
    } else if ('custom_section' in raw) {
      const slug = String(raw.custom_section).trim().toLowerCase();
      if (!SLUG.test(slug)) throw new ContextError(`custom_section "${slug}" must be a slug: lowercase letters, digits, - or _, 2 to 48 characters`);
      if (TYPED.has(slug)) throw new ContextError(`"${slug}" is a typed section: use { "section": "${slug}", "content" }`);
      const content = clean(raw.content, `${slug} content`, LIMITS.sectionChars);
      const title = raw.title === undefined ? slug.replace(/[-_]/g, ' ') : clean(raw.title, 'title', LIMITS.titleChars);
      plan.push(async () => {
        const { count } = await supabase.from('workspace_context_sections').select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId).eq('is_custom', true).neq('slug', slug);
        if ((count ?? 0) >= LIMITS.customSections) throw new ContextError(`This workspace has ${LIMITS.customSections} custom sections, the limit. Merge or remove one first (remove_custom_section).`, 409);
        const { error } = await supabase.from('workspace_context_sections').upsert({
          organization_id: orgId, slug, title, content, is_custom: true,
          updated_by_label: actor.label, updated_by_user_id: actor.userId, updated_at: now(),
        }, { onConflict: 'organization_id,slug' });
        if (error) throw new ContextError(error.message, 500);
        return `custom section ${slug} saved`;
      });
    } else if ('remove_custom_section' in raw) {
      const slug = String(raw.remove_custom_section);
      if (TYPED.has(slug)) throw new ContextError(`"${slug}" is a typed section: clear it with { "section": "${slug}", "content": "" }`);
      plan.push(async () => {
        const { error } = await supabase.from('workspace_context_sections').delete().eq('organization_id', orgId).eq('slug', slug).eq('is_custom', true);
        if (error) throw new ContextError(error.message, 500);
        return `custom section ${slug} removed`;
      });
    } else if ('add_competitors' in raw) {
      const items = Array.isArray(raw.add_competitors) ? raw.add_competitors : [];
      if (!items.length) throw new ContextError('add_competitors needs a list: [{ "domain": "lemlist.com", "name": "lemlist", "notes": "..." }]');
      const rows = items.map((c: any) => ({
        organization_id: orgId,
        domain: normalizeDomain(c?.domain),
        name: c?.name === undefined || c?.name === null ? null : clean(c.name, 'competitor name', LIMITS.titleChars),
        notes: c?.notes === undefined || c?.notes === null ? null : clean(c.notes, 'competitor notes', LIMITS.competitorNotes),
      }));
      plan.push(async () => {
        const { data: existing } = await supabase.from('workspace_competitors').select('id, domain').eq('organization_id', orgId);
        const have = new Map((existing ?? []).map((e: any) => [String(e.domain).toLowerCase(), e.id]));
        const fresh = rows.filter((r) => !have.has(r.domain));
        if (have.size + fresh.length > LIMITS.competitors) throw new ContextError(`At most ${LIMITS.competitors} competitors per workspace`, 409);
        for (const r of rows) {
          const id = have.get(r.domain);
          const res = id
            ? await supabase.from('workspace_competitors').update({ ...(r.name !== null ? { name: r.name } : {}), ...(r.notes !== null ? { notes: r.notes } : {}), updated_at: now() }).eq('id', id)
            : await supabase.from('workspace_competitors').insert(r);
          if (res.error) throw new ContextError(res.error.message, 500);
        }
        return `${fresh.length} competitor(s) added, ${rows.length - fresh.length} updated`;
      });
    } else if ('remove_competitor' in raw) {
      const domain = normalizeDomain(raw.remove_competitor);
      plan.push(async () => {
        const { error } = await supabase.from('workspace_competitors').delete().eq('organization_id', orgId).eq('domain', domain);
        if (error) throw new ContextError(error.message, 500);
        return `competitor ${domain} removed`;
      });
    } else {
      throw new ContextError(`Unknown op ${JSON.stringify(raw).slice(0, 80)}. Ops: section, custom_section, remove_custom_section, add_competitors, remove_competitor.`);
    }
  }
  const applied: string[] = [];
  for (const step of plan) applied.push(await step());
  return { applied };
}

// ---------------------------------------------------------------------------
// The log
// ---------------------------------------------------------------------------

function readTags(tags: unknown): string[] {
  const list = (Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : [])
    .map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  if (list.length > LIMITS.logTags) throw new ContextError(`At most ${LIMITS.logTags} tags`);
  for (const t of list) if (!SLUG.test(t)) throw new ContextError(`Tag "${t}" must be a short slug (letters, digits, - or _)`);
  return [...new Set(list)];
}

/** Add a research, learning or decision entry. Entries are never edited: add a newer one, or delete in the app. */
export async function appendLog(supabase: SupabaseClient, orgId: string, input: { kind?: unknown; summary?: unknown; tags?: unknown; refs?: unknown }, actor: Actor) {
  const kind = String(input.kind ?? '');
  if (!(LOG_KINDS as readonly string[]).includes(kind)) throw new ContextError(`kind must be one of ${LOG_KINDS.join(', ')}`);
  const summary = clean(input.summary, 'summary', LIMITS.logSummary);
  if (!summary) throw new ContextError('summary is required: what, with which inputs, and the verdict or numbers');
  const refs = input.refs === undefined || input.refs === null ? {} : input.refs;
  if (typeof refs !== 'object' || Array.isArray(refs)) throw new ContextError('refs must be an object of ids, e.g. { "campaign_id": "...", "list_id": "..." }');
  if (JSON.stringify(refs).length > 2000) throw new ContextError('refs is too large: keep ids, not data');
  const tags = readTags(input.tags);
  const { data, error } = await supabase.from('workspace_log').insert({
    organization_id: orgId, kind, summary, tags, refs,
    created_by_label: actor.label, created_by_user_id: actor.userId,
  }).select('id, kind, summary, tags, refs, created_by_label, created_at').single();
  if (error) throw new ContextError(error.message, 500);
  return { entry: data };
}

/** Text search over the log, newest first. */
export async function searchLog(supabase: SupabaseClient, orgId: string, opts: { kind?: unknown; query?: unknown; tag?: unknown; since?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 20, 1), 100);
  let q = supabase.from('workspace_log').select('id, kind, summary, tags, refs, created_by_label, created_at')
    .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(limit);
  if (opts.kind !== undefined && opts.kind !== null && opts.kind !== '') {
    const kind = String(opts.kind);
    if (!(LOG_KINDS as readonly string[]).includes(kind)) throw new ContextError(`kind must be one of ${LOG_KINDS.join(', ')}`);
    q = q.eq('kind', kind);
  }
  if (typeof opts.tag === 'string' && opts.tag.trim()) q = q.contains('tags', [opts.tag.trim().toLowerCase()]);
  if (typeof opts.query === 'string' && opts.query.trim()) {
    // Every word must appear somewhere in the summary.
    for (const word of opts.query.trim().split(/\s+/).slice(0, 6)) q = q.ilike('summary', `%${word.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
  }
  if (opts.since !== undefined && opts.since !== null && opts.since !== '') {
    const days = typeof opts.since === 'number' ? opts.since : /^\d+$/.test(String(opts.since)) ? Number(opts.since) : null;
    const since = days !== null ? new Date(Date.now() - days * DAY) : new Date(String(opts.since));
    if (!Number.isFinite(since.getTime())) throw new ContextError('since must be an ISO date or a number of days');
    q = q.gte('created_at', since.toISOString());
  }
  const { data, error } = await q;
  if (error) throw new ContextError(error.message, 500);
  return { entries: data ?? [] };
}
