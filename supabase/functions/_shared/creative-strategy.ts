/**
 * Creative strategist (tasks/creative-strategist-spec.md): one implementation behind
 * the MCP tools, /v1/creative (api-creative), `aca creative` and the agent task kinds
 * mine_voc and review_performance.
 *
 *   voice of customer → angles (with evidence) → hooks → briefs (organic | paid)
 *     → ideas / slots / ads → results (get_creative_performance) → tests decided
 *     → learnings in workspace_log
 *
 * ACA stores; the user's own agent thinks. Nothing here calls a model.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { appendLog, type Actor } from './workspace-context.ts';
import { APP_URL } from './site-config.ts';

export class CreativeError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'CreativeError';
  }
}

// ---------------------------------------------------------------------------
// Vocabulary (mirrored in src/lib/creative-strategy.ts; keep in sync)
// ---------------------------------------------------------------------------

export const VOC_KINDS = ['pain', 'desire', 'objection', 'trigger', 'phrase', 'proof', 'alternative'] as const;
export const VOC_SOURCES = ['inbox', 'comment', 'review', 'call', 'survey', 'reddit', 'ad_comment', 'social', 'manual'] as const;
export const ANGLE_KINDS = ['pain', 'desire', 'objection_flip', 'us_vs_them', 'proof', 'story', 'contrarian', 'newsjack', 'mechanism'] as const;
export const AWARENESS = ['unaware', 'problem', 'solution', 'product', 'most_aware'] as const;
export const STATUSES = ['hypothesis', 'testing', 'winner', 'loser', 'retired'] as const;
export const HOOK_TYPES = ['question', 'stat', 'callout', 'contrarian', 'story', 'pattern_interrupt', 'demo', 'before_after', 'promise', 'curiosity'] as const;
export const MODALITIES = ['spoken', 'on_screen', 'caption', 'headline', 'visual'] as const;
export const CHANNELS = ['organic', 'paid'] as const;
export const PLATFORMS = ['linkedin', 'instagram', 'tiktok', 'x', 'facebook', 'youtube', 'threads', 'meta_ads', 'tiktok_ads', 'google_ads', 'linkedin_ads', 'youtube_ads'] as const;
export const PAID_PLATFORMS = ['meta_ads', 'tiktok_ads', 'google_ads', 'linkedin_ads', 'youtube_ads'];
export const FORMATS = ['text_post', 'image', 'carousel', 'ugc', 'talking_head', 'demo', 'founder_story', 'listicle', 'meme', 'static', 'vsl', 'short_video', 'thread', 'document'] as const;
export const OBJECTIVES = ['reach', 'engagement', 'followers', 'leads', 'sales', 'retargeting'] as const;
export const BRIEF_STATUSES = ['draft', 'approved', 'in_production', 'live', 'done', 'killed'] as const;
export const TEST_VARIABLES = ['hook', 'angle', 'format', 'persona', 'offer', 'cta', 'visual'] as const;
export const TEST_METRICS = ['engagement_lift', 'engagement_rate', 'saves', 'comments', 'clicks', 'leads', 'hook_rate', 'hold_rate', 'ctr', 'cpa', 'roas'] as const;
export const GROUP_BY = ['angle', 'hook', 'hook_type', 'angle_kind', 'awareness', 'format', 'platform', 'icp', 'brief'] as const;
const EVIDENCE_TYPES = ['voc', 'research_content', 'pulse_story', 'log', 'url', 'competitor_ad', 'post', 'review', 'concept'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BULK = 50;

// ---------------------------------------------------------------------------
// Input helpers (pure; tested in creative-strategy_test.ts)
// ---------------------------------------------------------------------------

export function text(value: unknown, field: string, max: number, opts: { required?: boolean } = {}): string | null {
  if (value === undefined || value === null || value === '') {
    if (opts.required) throw new CreativeError(`${field} is required`);
    return null;
  }
  if (typeof value !== 'string') throw new CreativeError(`${field} must be text`);
  const v = value.replace(/\r\n/g, '\n').trim();
  if (!v && opts.required) throw new CreativeError(`${field} is required`);
  if (v.length > max) throw new CreativeError(`${field} is ${v.length} characters; the limit is ${max}`);
  return v || null;
}

export function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[], fallback?: T): T {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  const v = String(value ?? '').trim().toLowerCase();
  if (!(allowed as readonly string[]).includes(v)) throw new CreativeError(`${field} must be one of: ${allowed.join(', ')}${value ? ` (got "${value}")` : ''}`);
  return v as T;
}

export function uuidOrNull(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !UUID.test(value)) throw new CreativeError(`${field} must be an id (UUID)`);
  return value;
}

export function list<T = unknown>(value: unknown, field: string, max = MAX_BULK): T[] {
  if (!Array.isArray(value) || !value.length) throw new CreativeError(`${field} must be a non-empty array`);
  if (value.length > max) throw new CreativeError(`${field} has ${value.length} items; send at most ${max} per call`);
  return value as T[];
}

export function tags(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(arr.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 8).map((t) => t.slice(0, 40));
}

/** Evidence: [{type, id?, url?, note?}]. Every angle needs at least one piece. */
export function evidence(value: unknown, required: boolean): Array<Record<string, string>> {
  if (value === undefined || value === null) {
    if (required) throw new CreativeError('evidence is required: cite at least one {type: voc|research_content|pulse_story|log|url|competitor_ad|post, id or url, note?}. An angle without evidence is a guess.');
    return [];
  }
  if (!Array.isArray(value)) throw new CreativeError('evidence must be an array of {type, id|url, note?}');
  if (required && !value.length) throw new CreativeError('evidence needs at least one item');
  return value.slice(0, 20).map((e: any, i) => {
    if (!e || typeof e !== 'object') throw new CreativeError(`evidence[${i}] must be an object`);
    const type = oneOf(e.type, `evidence[${i}].type`, EVIDENCE_TYPES);
    const out: Record<string, string> = { type };
    if (e.id) out.id = String(e.id).slice(0, 100);
    if (e.url) out.url = String(e.url).slice(0, 500);
    if (e.note) out.note = String(e.note).slice(0, 300);
    if (!out.id && !out.url) throw new CreativeError(`evidence[${i}] needs an id or a url`);
    return out;
  });
}

/** Brief beats: [{t?, says?, shows?}] (t = second mark or slide number). */
export function beats(value: unknown): Array<Record<string, string>> {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new CreativeError('beats must be an array of {t?, says?, shows?}');
  return value.slice(0, 30).map((b: any, i) => {
    if (typeof b === 'string') return { says: b.slice(0, 600) };
    if (!b || typeof b !== 'object') throw new CreativeError(`beats[${i}] must be an object or text`);
    const out: Record<string, string> = {};
    for (const k of ['t', 'says', 'shows']) if (b[k] !== undefined && b[k] !== null) out[k] = String(b[k]).slice(0, 600);
    if (!out.says && !out.shows) throw new CreativeError(`beats[${i}] needs says or shows`);
    return out;
  });
}

export const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** The ad name a paid brief's ad must carry so results map back (phase 2 sync parses it). */
export function adName(brief: { code: string; format?: string }, hookCode?: string | null): string {
  return [brief.code, hookCode, brief.format].filter(Boolean).join(' | ');
}

/** Codes found in an ad name: "B-0142 | A-001-H3 | ugc" → { brief: B-0142, hook: A-001-H3, angle: A-001 }. */
export function parseAdName(name: string): { brief: string | null; hook: string | null; angle: string | null } {
  const brief = name.match(/\bB-\d{3,}\b/i)?.[0]?.toUpperCase() ?? null;
  const hook = name.match(/\bA-\d{3,}-H\d+\b/i)?.[0]?.toUpperCase() ?? null;
  const angle = hook ? hook.replace(/-H\d+$/i, '') : name.match(/\bA-\d{3,}\b/i)?.[0]?.toUpperCase() ?? null;
  return { brief, hook, angle };
}

async function nextNumber(supabase: SupabaseClient, orgId: string, scope: string): Promise<number> {
  const { data, error } = await supabase.rpc('next_creative_number', { p_org: orgId, p_scope: scope });
  if (error) throw new CreativeError(error.message, 500);
  return Number(data);
}

/** A Strategy view (/strategy, /strategy/winners…); 'board' and 'concepts' are the bare path. */
export function boardUrl(view?: string) {
  return `${APP_URL}/strategy${view && view !== 'board' && view !== 'concepts' ? `/${view}` : ''}`;
}

/** Ids in a list that belong to the org (validates cross-references). */
async function ownIds(supabase: SupabaseClient, table: string, orgId: string, ids: (string | null)[]): Promise<Set<string>> {
  const want = [...new Set(ids.filter(Boolean))] as string[];
  if (!want.length) return new Set();
  const { data, error } = await supabase.from(table).select('id').eq('organization_id', orgId).in('id', want);
  if (error) throw new CreativeError(error.message, 500);
  return new Set((data ?? []).map((r: any) => r.id));
}

async function assertOwned(supabase: SupabaseClient, table: string, orgId: string, ids: (string | null)[], field: string) {
  const found = await ownIds(supabase, table, orgId, ids);
  const missing = [...new Set(ids.filter(Boolean))].filter((id) => !found.has(id as string));
  if (missing.length) throw new CreativeError(`${field} not found in this workspace: ${missing.join(', ')}`, 404);
}

/** Angle/hook/brief references accept an id or a code ("A-003", "A-003-H2", "B-0012"). */
async function resolveRef(supabase: SupabaseClient, table: string, orgId: string, ref: unknown, field: string): Promise<string | null> {
  if (ref === undefined || ref === null || ref === '') return null;
  const v = String(ref).trim();
  const q = supabase.from(table).select('id').eq('organization_id', orgId);
  const { data, error } = await (UUID.test(v) ? q.eq('id', v) : q.eq('code', v.toUpperCase())).maybeSingle();
  if (error) throw new CreativeError(error.message, 500);
  if (!data) throw new CreativeError(`${field} "${v}" not found in this workspace`, 404);
  return data.id;
}

// ---------------------------------------------------------------------------
// Board: the one call a strategist session starts with
// ---------------------------------------------------------------------------

export async function getStrategyBoard(supabase: SupabaseClient, orgId: string) {
  const [icps, products, voc, angles, hooks, briefs, tests, learnings, perf] = await Promise.all([
    supabase.from('library_icps').select('id, name, summary, pain_points, desires, objections').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(10),
    supabase.from('library_products').select('id, name, description, price, currency, key_benefits').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(10),
    supabase.from('voc_snippets').select('id, quote, kind, source, icp_id').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(300),
    supabase.from('creative_angles').select('id, code, name, thesis, kind, awareness, icp_id, product_id, channels, status, evidence, updated_at').eq('organization_id', orgId).neq('status', 'retired').order('updated_at', { ascending: false }).limit(60),
    supabase.from('creative_hooks').select('id, code, angle_id, text, hook_type, modality, status').eq('organization_id', orgId).neq('status', 'retired').order('created_at', { ascending: false }).limit(200),
    supabase.from('creative_briefs').select('id, code, angle_id, hook_id, channel, platform, format, status, test_id, content_idea_id, updated_at').eq('organization_id', orgId).in('status', ['draft', 'approved', 'in_production', 'live']).order('updated_at', { ascending: false }).limit(100),
    supabase.from('creative_tests').select('id, code, hypothesis, variable, channel, primary_metric, min_sample, status').eq('organization_id', orgId).in('status', ['planned', 'running']).order('created_at', { ascending: false }).limit(30),
    supabase.from('workspace_log').select('id, summary, tags, created_at').eq('organization_id', orgId).eq('kind', 'learning').order('created_at', { ascending: false }).limit(10),
    supabase.rpc('get_creative_performance', { p_org: orgId, p_group_by: 'angle' }),
  ]);
  const [paidPerf, concepts, formats, linkedin] = await Promise.all([
    supabase.rpc('get_creative_paid_performance', { p_org: orgId, p_group_by: 'angle' }),
    supabase.from('creative_concepts').select(CONCEPT_SELECT).eq('organization_id', orgId).neq('status', 'retired').order('created_at', { ascending: false }).limit(300),
    supabase.from('creative_formats').select('id, code, name, kind, mechanic, medium, status').eq('organization_id', orgId).neq('status', 'retired').order('created_at').limit(60),
    supabase.from('linkedin_creative_findings').select('kind,title,url,reason,action,detected_at').eq('organization_id', orgId)
      .gte('detected_at', new Date(Date.now() - 7 * 86400_000).toISOString()).order('detected_at', { ascending: false }).limit(10),
  ]);
  const formatCode = new Map<string, string>((formats.data ?? []).map((f: any) => [f.id, f.code]));
  const conceptsByAngle = new Map<string, any[]>();
  for (const c of concepts.data ?? []) if ((c as any).angle_id) conceptsByAngle.set((c as any).angle_id, [...(conceptsByAngle.get((c as any).angle_id) ?? []), c]);
  const paidByAngle = new Map<string, any>((paidPerf.data ?? []).map((p: any) => [p.group_id, p]));
  for (const r of [angles, hooks, briefs, tests, voc, concepts, formats]) if (r.error) throw new CreativeError(r.error.message, 500);

  // Top quotes per kind (newest first), so the agent sees the customer's words without paging.
  const vocByKind: Record<string, Array<{ id: string; quote: string; source: string }>> = {};
  const vocCounts: Record<string, number> = {};
  for (const v of voc.data ?? []) {
    vocCounts[v.kind] = (vocCounts[v.kind] ?? 0) + 1;
    const arr = (vocByKind[v.kind] ??= []);
    if (arr.length < 8) arr.push({ id: v.id, quote: v.quote, source: v.source });
  }

  const perfByAngle = new Map<string, any>((perf.data ?? []).map((p: any) => [p.group_id, p]));
  const hooksByAngle = new Map<string, any[]>();
  for (const h of hooks.data ?? []) hooksByAngle.set(h.angle_id, [...(hooksByAngle.get(h.angle_id) ?? []), h]);
  const briefsByAngle = new Map<string, any[]>();
  for (const b of briefs.data ?? []) briefsByAngle.set(b.angle_id, [...(briefsByAngle.get(b.angle_id) ?? []), b]);

  const angleOut = (angles.data ?? []).map((a: any) => {
    const p = perfByAngle.get(a.id);
    return {
      id: a.id, code: a.code, name: a.name, thesis: a.thesis, kind: a.kind, awareness: a.awareness,
      icp_id: a.icp_id, product_id: a.product_id, channels: a.channels, status: a.status,
      evidence_count: (a.evidence ?? []).length,
      hooks: (hooksByAngle.get(a.id) ?? []).map((h) => ({ id: h.id, code: h.code, text: h.text, type: h.hook_type, status: h.status })),
      concepts: (conceptsByAngle.get(a.id) ?? []).map((c: any) => ({ id: c.id, code: c.code, title: c.title, format: c.format, creative_format: c.format_id ? formatCode.get(c.format_id) ?? null : null, channels: c.channels, premise: c.premise, visual: c.visual, why: c.why, status: c.status })),
      live_briefs: (briefsByAngle.get(a.id) ?? []).map((b) => `${b.code} ${b.channel}/${b.platform}/${b.format} (${b.status})`),
      organic: p ? { posts: p.posts, avg_lift: p.avg_lift, best_lift: p.best_lift, confident: p.confident } : null,
      paid: paidByAngle.has(a.id) ? (({ ads, impressions, spend, hook_rate, hold_rate, ctr, cpa, roas, conversions, event, currency, confident }) => ({ ads, impressions, spend, hook_rate, hold_rate, ctr, cpa, roas, conversions, event, currency, confident }))(paidByAngle.get(a.id)) : null,
    };
  });

  const counts = {
    voc: (voc.data ?? []).length,
    angles: angleOut.length,
    briefs_by_status: (briefs.data ?? []).reduce((acc: Record<string, number>, b: any) => ({ ...acc, [b.status]: (acc[b.status] ?? 0) + 1 }), {}),
    open_tests: (tests.data ?? []).length,
    concepts_by_status: (concepts.data ?? []).reduce((acc: Record<string, number>, c: any) => ({ ...acc, [c.status]: (acc[c.status] ?? 0) + 1 }), {}),
  };

  const next = ['Start with the audience and objective. Review list_winners, relevant customer words and recent learnings. Save a hypothesis when evidence is thin.'];
  const conceptRows = concepts.data ?? [];
  const waiting = conceptRows.filter((c) => c.status === 'idea' || c.status === 'briefed');
  if (!waiting.length) next.push('Create concepts for the requested channel. Organic can be a text post, image, carousel or video. Include an audience, insight, hypothesis and success metric.');
  if (waiting.length) next.push('Review the selected concept with get_concept_handoff. Choose the production format, then hand it off as an organic draft, production idea or paid brief.');
  if (conceptRows.some((c) => c.status === 'launched')) next.push('Read results with list_concepts. Record the observation and next experiment with record_concept_learning. Use platform results when ACA has no measurement.');
  if ((tests.data ?? []).length) next.push('For existing formal tests, check get_creative_performance and decide_creative_test once the sample is sufficient.');
  if (linkedin.data?.length) next.push('Review recent_linkedin_findings for follow-up tests. Treat linked public posts as research evidence.');
  const fmts = (formats.data ?? []) as any[];

  return {
    icps: (icps.data ?? []).map((i: any) => ({ id: i.id, name: i.name, summary: i.summary, pains: (i.pain_points ?? []).slice(0, 6), desires: (i.desires ?? []).slice(0, 6), objections: (i.objections ?? []).slice(0, 6) })),
    products: (products.data ?? []).map((p: any) => ({ id: p.id, name: p.name, description: p.description, price: p.price, currency: p.currency, benefits: (p.key_benefits ?? []).slice(0, 6) })),
    voice_of_customer: { counts: vocCounts, top: vocByKind },
    angles: angleOut,
    formats: fmts.map((f) => ({ ...f, concepts: (concepts.data ?? []).filter((c: any) => c.format_id === f.id).length })),
    concepts_waiting: waiting.slice(0, 12).map((c) => ({ code: c.code, title: c.title, channels: c.channels, platform: c.platform, hook: c.hook, has_visual: !!c.visual_url, change: c.change })),
    running_tests: tests.data ?? [],
    recent_learnings: learnings.data ?? [],
    ...(linkedin.data?.length ? { recent_linkedin_findings: linkedin.data } : {}),
    counts,
    next_steps: next,
    app_url: boardUrl(),
  };
}

// ---------------------------------------------------------------------------
// Voice of customer
// ---------------------------------------------------------------------------

export async function addVoc(supabase: SupabaseClient, orgId: string, input: { snippets?: unknown }, actor: Actor) {
  const items = list<any>(input.snippets ?? input, 'snippets', 200);
  const rows = items.map((s, i) => ({
    organization_id: orgId,
    quote: text(s?.quote, `snippets[${i}].quote`, 1000, { required: true }) as string,
    kind: oneOf(s?.kind, `snippets[${i}].kind`, VOC_KINDS),
    source: oneOf(s?.source, `snippets[${i}].source`, VOC_SOURCES, 'manual'),
    source_ref: s?.source_ref && typeof s.source_ref === 'object' && !Array.isArray(s.source_ref) ? s.source_ref : {},
    icp_id: uuidOrNull(s?.icp_id, `snippets[${i}].icp_id`),
    product_id: uuidOrNull(s?.product_id, `snippets[${i}].product_id`),
    tags: tags(s?.tags),
    created_by_label: actor.label,
  }));
  if (rows.some((r) => r.quote.length < 3)) throw new CreativeError('A quote must be at least 3 characters');
  await assertOwned(supabase, 'library_icps', orgId, rows.map((r) => r.icp_id), 'icp_id');
  await assertOwned(supabase, 'library_products', orgId, rows.map((r) => r.product_id), 'product_id');
  // Same quote twice (re-mining) is skipped by the unique index on md5(lower(quote)).
  const seen = new Set<string>();
  const unique = rows.filter((r) => { const k = r.quote.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const until = rows.map((r) => (r.source_ref as any)?.mined_until).filter(Boolean).sort().pop();
  if (until) await markMined(supabase, orgId, until);
  const reviewIds = [...new Set(rows.map((r) => (r.source_ref as any)?.review_id).filter((x) => typeof x === 'string' && UUID.test(x)))] as string[];
  if (reviewIds.length) await markReviewsMinedById(supabase, orgId, reviewIds);
  // The unique index is on md5(lower(quote)), which PostgREST can't target with on_conflict:
  // insert the batch, and on a duplicate fall back to one row at a time, skipping repeats.
  const batch = await supabase.from('voc_snippets').insert(unique).select('id');
  if (!batch.error) return { added: (batch.data ?? []).length, skipped_duplicates: rows.length - unique.length };
  if (batch.error.code !== '23505') throw new CreativeError(batch.error.message, 500);
  let added = 0;
  for (const r of unique) {
    const res = await supabase.from('voc_snippets').insert(r);
    if (!res.error) added++;
    else if (res.error.code !== '23505') throw new CreativeError(res.error.message, 500);
  }
  return { added, skipped_duplicates: rows.length - added };
}

export async function listVoc(supabase: SupabaseClient, orgId: string, opts: { kind?: unknown; source?: unknown; icp_id?: unknown; query?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
  let q = supabase.from('voc_snippets').select('id, quote, kind, source, source_ref, icp_id, product_id, tags, created_by_label, created_at', { count: 'exact' })
    .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(limit);
  if (opts.kind) q = q.eq('kind', oneOf(opts.kind, 'kind', VOC_KINDS));
  if (opts.source) q = q.eq('source', oneOf(opts.source, 'source', VOC_SOURCES));
  if (opts.icp_id) q = q.eq('icp_id', uuidOrNull(opts.icp_id, 'icp_id'));
  if (typeof opts.query === 'string' && opts.query.trim()) q = q.ilike('quote', `%${opts.query.trim().replace(/[%_]/g, '')}%`);
  const { data, error, count } = await q;
  if (error) throw new CreativeError(error.message, 500);
  return { total: count ?? (data ?? []).length, snippets: data ?? [] };
}

export async function deleteVoc(supabase: SupabaseClient, orgId: string, ids: unknown) {
  const arr = list<string>(ids, 'ids', 200).map((id, i) => uuidOrNull(id, `ids[${i}]`) as string);
  const { data, error } = await supabase.from('voc_snippets').delete().eq('organization_id', orgId).in('id', arr).select('id');
  if (error) throw new CreativeError(error.message, 500);
  return { deleted: (data ?? []).length };
}

/** The inbox watermark: messages after it haven't been mined yet (default: the last 30 days). */
async function lastMinedAt(supabase: SupabaseClient, orgId: string): Promise<string> {
  const { data } = await supabase.from('creative_settings').select('voc_mined_until').eq('organization_id', orgId).maybeSingle();
  return data?.voc_mined_until ?? new Date(Date.now() - 30 * 86400_000).toISOString();
}

/** Move the watermark forward (never back). */
export async function markMined(supabase: SupabaseClient, orgId: string, until: unknown) {
  const at = new Date(String(until ?? ''));
  if (!Number.isFinite(at.getTime())) return;
  const current = await lastMinedAt(supabase, orgId);
  if (new Date(current).getTime() >= at.getTime()) return;
  await supabase.from('creative_settings').upsert({ organization_id: orgId, voc_mined_until: at.toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'organization_id' });
}

/**
 * Raw customer words not mined yet: inbound replies across channels since the last
 * mine (or since), longest first, automated messages left out. The agent reads them
 * and calls add_voc with verbatim quotes, source "inbox", source_ref {message_id, mined_until}.
 */
export async function listVocSources(supabase: SupabaseClient, orgId: string, opts: { since?: unknown; limit?: unknown; channel?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 60, 1), 200);
  let since: string;
  if (opts.since) {
    const d = new Date(String(opts.since));
    if (!Number.isFinite(d.getTime())) throw new CreativeError('since must be an ISO 8601 time');
    since = d.toISOString();
  } else {
    since = await lastMinedAt(supabase, orgId);
  }
  let q = supabase.from('crm_messages')
    .select('id, conversation_id, content, email_subject, created_at, crm_conversations!inner(channel, lead_intent, is_system)')
    .eq('organization_id', orgId).eq('direction', 'inbound').gt('created_at', since)
    .eq('crm_conversations.is_system', false)
    .order('created_at', { ascending: true }).limit(limit * 3);
  if (opts.channel) q = q.eq('crm_conversations.channel', String(opts.channel));
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const AUTO = /out of (the )?office|auto(matic)?[- ]?reply|unsubscribe|delivery status|undeliverable|absence|en congé|je suis absent/i;
  const messages = (data ?? [])
    .map((m: any) => ({ ...m, body: String(m.content ?? '').replace(/\n>.*$/gs, '').replace(/\s+/g, ' ').trim() }))
    .filter((m: any) => m.body.length >= 25 && !AUTO.test(m.body) && !AUTO.test(m.email_subject ?? ''))
    .slice(0, limit)
    .map((m: any) => ({
      message_id: m.id, conversation_id: m.conversation_id, channel: m.crm_conversations?.channel,
      intent: m.crm_conversations?.lead_intent ?? null, at: m.created_at,
      text: m.body.length > 1500 ? `${m.body.slice(0, 1499)}…` : m.body,
    }));
  const minedUntil = messages.length ? messages[messages.length - 1].at : since;
  const reviews = await unminedReviews(supabase, orgId, 60);
  return {
    since,
    messages,
    mined_until: minedUntil,
    reviews,
    how: 'Pull verbatim quotes (the customer\'s exact words, not a paraphrase) that show a pain, desire, objection, trigger, phrase, proof or alternative they tried. add_voc { snippets: [{quote, kind, source: "inbox", source_ref: {message_id, mined_until}}] }; from reviews use source "review" and source_ref {review_id}. Competitors\' low-star reviews are objections and alternatives; your own high-star reviews are proof. Skip pleasantries and anything that names a private person.',
  };
}

// ---------------------------------------------------------------------------
// Angles and hooks
// ---------------------------------------------------------------------------

const ANGLE_SELECT = 'id, code, name, thesis, kind, awareness, icp_id, product_id, channels, evidence, status, notes, created_by_label, created_at, updated_at';

export async function listAngles(supabase: SupabaseClient, orgId: string, opts: { status?: unknown; icp_id?: unknown; include_hooks?: unknown } = {}) {
  let q = supabase.from('creative_angles').select(ANGLE_SELECT).eq('organization_id', orgId).order('code');
  if (opts.status) q = q.in('status', String(opts.status).split(',').map((s) => oneOf(s, 'status', STATUSES)));
  else q = q.neq('status', 'retired');
  if (opts.icp_id) q = q.eq('icp_id', uuidOrNull(opts.icp_id, 'icp_id'));
  const { data, error } = await q.limit(200);
  if (error) throw new CreativeError(error.message, 500);
  if (opts.include_hooks === false || opts.include_hooks === 'false') return { angles: data ?? [] };
  const ids = (data ?? []).map((a: any) => a.id);
  const { data: hooks } = ids.length
    ? await supabase.from('creative_hooks').select('id, code, angle_id, text, hook_type, modality, status').in('angle_id', ids).order('code')
    : { data: [] as any[] };
  const by = new Map<string, any[]>();
  for (const h of hooks ?? []) by.set(h.angle_id, [...(by.get(h.angle_id) ?? []), h]);
  return { angles: (data ?? []).map((a: any) => ({ ...a, hooks: by.get(a.id) ?? [] })) };
}

/** Create or update angles. An item with id or code updates that angle; without, creates one. */
export async function upsertAngles(supabase: SupabaseClient, orgId: string, input: { angles?: unknown }, actor: Actor) {
  const items = list<any>(input.angles ?? input, 'angles');
  const out: any[] = [];
  for (const [i, a] of items.entries()) {
    const ref = a?.id ?? a?.code;
    const existingId = ref ? await resolveRef(supabase, 'creative_angles', orgId, ref, `angles[${i}]`) : null;
    const patch: Record<string, unknown> = {};
    const set = (k: string, v: unknown) => { if (v !== undefined) patch[k] = v; };
    set('name', a.name === undefined ? undefined : text(a.name, `angles[${i}].name`, 120, { required: true }));
    set('thesis', a.thesis === undefined ? undefined : text(a.thesis, `angles[${i}].thesis`, 600, { required: true }));
    set('kind', a.kind === undefined ? undefined : oneOf(a.kind, `angles[${i}].kind`, ANGLE_KINDS));
    set('awareness', a.awareness === undefined ? undefined : oneOf(a.awareness, `angles[${i}].awareness`, AWARENESS));
    set('status', a.status === undefined ? undefined : oneOf(a.status, `angles[${i}].status`, STATUSES));
    set('icp_id', a.icp_id === undefined ? undefined : uuidOrNull(a.icp_id, `angles[${i}].icp_id`));
    set('product_id', a.product_id === undefined ? undefined : uuidOrNull(a.product_id, `angles[${i}].product_id`));
    set('notes', a.notes === undefined ? undefined : text(a.notes, `angles[${i}].notes`, 2000));
    if (a.channels !== undefined) {
      const ch = (Array.isArray(a.channels) ? a.channels : String(a.channels).split(',')).map((c: unknown) => oneOf(c, `angles[${i}].channels`, CHANNELS));
      if (!ch.length) throw new CreativeError(`angles[${i}].channels needs organic and/or paid`);
      patch.channels = [...new Set(ch)];
    }
    if (a.evidence !== undefined) patch.evidence = evidence(a.evidence, !existingId);
    if (patch.icp_id) await assertOwned(supabase, 'library_icps', orgId, [patch.icp_id as string], 'icp_id');
    if (patch.product_id) await assertOwned(supabase, 'library_products', orgId, [patch.product_id as string], 'product_id');

    if (existingId) {
      if (a.add_evidence !== undefined) {
        const { data: cur } = await supabase.from('creative_angles').select('evidence').eq('id', existingId).single();
        patch.evidence = [...((patch.evidence as any[]) ?? cur?.evidence ?? []), ...evidence(a.add_evidence, true)].slice(0, 40);
      }
      if (!Object.keys(patch).length) throw new CreativeError(`angles[${i}] has nothing to change`);
      const { data, error } = await supabase.from('creative_angles').update(patch).eq('id', existingId).select(ANGLE_SELECT).single();
      if (error) throw new CreativeError(error.message, 500);
      out.push({ ...data, created: false });
    } else {
      for (const k of ['name', 'thesis', 'kind']) if (patch[k] === undefined) throw new CreativeError(`angles[${i}].${k} is required for a new angle`);
      if (patch.evidence === undefined) evidence(undefined, true);
      const code = `A-${pad(await nextNumber(supabase, orgId, 'angle'), 3)}`;
      const { data, error } = await supabase.from('creative_angles')
        .insert({ organization_id: orgId, code, created_by_label: actor.label, ...patch })
        .select(ANGLE_SELECT).single();
      if (error) throw new CreativeError(error.message, 500);
      out.push({ ...data, created: true });
    }
  }
  return { angles: out, app_url: boardUrl('board') };
}

export async function upsertHooks(supabase: SupabaseClient, orgId: string, input: { hooks?: unknown }, actor: Actor) {
  const items = list<any>(input.hooks ?? input, 'hooks');
  const out: any[] = [];
  for (const [i, h] of items.entries()) {
    if (h?.id || (h?.code && /-H\d+$/i.test(String(h.code)))) {
      const id = await resolveRef(supabase, 'creative_hooks', orgId, h.id ?? h.code, `hooks[${i}]`);
      const patch: Record<string, unknown> = {};
      if (h.text !== undefined) patch.text = text(h.text, `hooks[${i}].text`, 400, { required: true });
      if (h.hook_type !== undefined || h.type !== undefined) patch.hook_type = oneOf(h.hook_type ?? h.type, `hooks[${i}].hook_type`, HOOK_TYPES);
      if (h.modality !== undefined) patch.modality = oneOf(h.modality, `hooks[${i}].modality`, MODALITIES);
      if (h.status !== undefined) patch.status = oneOf(h.status, `hooks[${i}].status`, STATUSES);
      if (!Object.keys(patch).length) throw new CreativeError(`hooks[${i}] has nothing to change`);
      const { data, error } = await supabase.from('creative_hooks').update(patch).eq('id', id).select('id, code, angle_id, text, hook_type, modality, status').single();
      if (error) throw new CreativeError(error.message, 500);
      out.push({ ...data, created: false });
      continue;
    }
    const angleId = await resolveRef(supabase, 'creative_angles', orgId, h?.angle_id ?? h?.angle, `hooks[${i}].angle`);
    if (!angleId) throw new CreativeError(`hooks[${i}].angle (id or code like "A-003") is required for a new hook`);
    const { data: angle } = await supabase.from('creative_angles').select('code').eq('id', angleId).single();
    const code = `${angle!.code}-H${await nextNumber(supabase, orgId, `hook:${angleId}`)}`;
    const { data, error } = await supabase.from('creative_hooks').insert({
      organization_id: orgId, angle_id: angleId, code,
      text: text(h.text, `hooks[${i}].text`, 400, { required: true }),
      hook_type: oneOf(h.hook_type ?? h.type, `hooks[${i}].hook_type`, HOOK_TYPES),
      modality: oneOf(h.modality, `hooks[${i}].modality`, MODALITIES, 'caption'),
      created_by_label: actor.label,
    }).select('id, code, angle_id, text, hook_type, modality, status').single();
    if (error) throw new CreativeError(error.message, 500);
    out.push({ ...data, created: true });
  }
  return { hooks: out };
}

// ---------------------------------------------------------------------------
// Briefs
// ---------------------------------------------------------------------------

const BRIEF_SELECT = 'id, code, angle_id, hook_id, test_id, concept_id, channel, platform, format, objective, audience_note, beats, proof, cta, destination_url, notes, status, content_idea_id, created_by_label, approved_at, created_at, updated_at';

async function briefsOut(supabase: SupabaseClient, rows: any[]) {
  const angleIds = [...new Set(rows.map((b) => b.angle_id))];
  const hookIds = [...new Set(rows.map((b) => b.hook_id).filter(Boolean))];
  const briefIds = rows.map((b) => b.id);
  const [angles, hooks, assets] = await Promise.all([
    angleIds.length ? supabase.from('creative_angles').select('id, code, name, thesis, kind, awareness, icp_id, product_id').in('id', angleIds) : { data: [] },
    hookIds.length ? supabase.from('creative_hooks').select('id, code, text, hook_type, modality').in('id', hookIds) : { data: [] },
    briefIds.length ? supabase.from('creative_assets').select('brief_id, channel, platform, publish_queue_id, external_ad_id, external_ad_name').in('brief_id', briefIds) : { data: [] },
  ]);
  const A = new Map(((angles as any).data ?? []).map((a: any) => [a.id, a]));
  const H = new Map(((hooks as any).data ?? []).map((h: any) => [h.id, h]));
  const S = new Map<string, any[]>();
  for (const s of (assets as any).data ?? []) S.set(s.brief_id, [...(S.get(s.brief_id) ?? []), s]);
  return rows.map((b) => {
    const hook: any = b.hook_id ? H.get(b.hook_id) : null;
    return {
      ...b,
      angle: A.get(b.angle_id) ?? null,
      hook: hook ?? null,
      assets: S.get(b.id) ?? [],
      ...(b.channel === 'paid' ? { ad_name: adName(b, hook?.code) } : {}),
    };
  });
}

export async function listBriefs(supabase: SupabaseClient, orgId: string, opts: { status?: unknown; channel?: unknown; angle?: unknown; test_id?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 50, 1), 200);
  let q = supabase.from('creative_briefs').select(BRIEF_SELECT, { count: 'exact' }).eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(limit);
  if (opts.status) q = q.in('status', String(opts.status).split(',').map((s) => oneOf(s, 'status', BRIEF_STATUSES)));
  if (opts.channel) q = q.eq('channel', oneOf(opts.channel, 'channel', CHANNELS));
  if (opts.angle) q = q.eq('angle_id', await resolveRef(supabase, 'creative_angles', orgId, opts.angle, 'angle'));
  if (opts.test_id) q = q.eq('test_id', uuidOrNull(opts.test_id, 'test_id'));
  const { data, error, count } = await q;
  if (error) throw new CreativeError(error.message, 500);
  return { total: count ?? 0, briefs: await briefsOut(supabase, data ?? []) };
}

export async function getBrief(supabase: SupabaseClient, orgId: string, ref: unknown) {
  const id = await resolveRef(supabase, 'creative_briefs', orgId, ref, 'brief');
  if (!id) throw new CreativeError('brief (id or code like "B-0012") is required');
  const { data, error } = await supabase.from('creative_briefs').select(BRIEF_SELECT).eq('id', id).single();
  if (error) throw new CreativeError(error.message, 500);
  const [out] = await briefsOut(supabase, [data]);
  const { data: angle } = await supabase.from('creative_angles').select('evidence').eq('id', data.angle_id).single();
  return { brief: { ...out, angle: { ...out.angle, evidence: angle?.evidence ?? [] } }, app_url: `${boardUrl('briefs')}&brief=${out.code}` };
}

function briefFields(b: any, i: number, creating: boolean): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const f = `briefs[${i}]`;
  if (b.channel !== undefined || creating) p.channel = oneOf(b.channel, `${f}.channel`, CHANNELS);
  if (b.platform !== undefined || creating) p.platform = oneOf(b.platform, `${f}.platform`, PLATFORMS);
  if (b.format !== undefined || creating) p.format = oneOf(b.format, `${f}.format`, FORMATS);
  if (b.objective !== undefined) p.objective = oneOf(b.objective, `${f}.objective`, OBJECTIVES);
  else if (creating) p.objective = p.channel === 'paid' ? 'leads' : 'engagement';
  if (b.audience_note !== undefined) p.audience_note = text(b.audience_note, `${f}.audience_note`, 1000);
  if (b.beats !== undefined) p.beats = beats(b.beats);
  if (b.proof !== undefined) p.proof = text(b.proof, `${f}.proof`, 1000);
  if (b.cta !== undefined) p.cta = text(b.cta, `${f}.cta`, 300);
  if (b.destination_url !== undefined) {
    const u = text(b.destination_url, `${f}.destination_url`, 500);
    if (u && !/^https?:\/\//i.test(u)) throw new CreativeError(`${f}.destination_url must start with http(s)://`);
    p.destination_url = u;
  }
  if (b.notes !== undefined) p.notes = text(b.notes, `${f}.notes`, 2000);
  if (b.status !== undefined) {
    p.status = oneOf(b.status, `${f}.status`, BRIEF_STATUSES);
    if (p.status === 'approved') p.approved_at = new Date().toISOString();
  }
  if (p.channel && p.platform) {
    const paidPlatform = PAID_PLATFORMS.includes(p.platform as string);
    if (p.channel === 'paid' && !paidPlatform) throw new CreativeError(`${f}: a paid brief's platform is an ad platform (${PAID_PLATFORMS.join(', ')})`);
    if (p.channel === 'organic' && paidPlatform) throw new CreativeError(`${f}: an organic brief's platform is a social network, not ${p.platform}`);
  }
  return p;
}

export async function createBriefs(supabase: SupabaseClient, orgId: string, input: { briefs?: unknown }, actor: Actor) {
  const items = list<any>(input.briefs ?? input, 'briefs');
  const out: any[] = [];
  for (const [i, b] of items.entries()) {
    const fields = briefFields(b, i, true);
    let angleId = await resolveRef(supabase, 'creative_angles', orgId, b?.angle_id ?? b?.angle, `briefs[${i}].angle`);
    const hookId = await resolveRef(supabase, 'creative_hooks', orgId, b?.hook_id ?? b?.hook, `briefs[${i}].hook`);
    if (hookId) {
      const { data: h } = await supabase.from('creative_hooks').select('angle_id').eq('id', hookId).single();
      if (angleId && h!.angle_id !== angleId) throw new CreativeError(`briefs[${i}]: the hook belongs to another angle`);
      angleId = h!.angle_id;
    }
    if (!angleId) throw new CreativeError(`briefs[${i}].angle or .hook is required: a brief tests one angle (and one hook)`);
    const testId = uuidOrNull(b?.test_id, `briefs[${i}].test_id`);
    if (testId) await assertOwned(supabase, 'creative_tests', orgId, [testId], 'test_id');
    const conceptId = await resolveRef(supabase, 'creative_concepts', orgId, b?.concept_id ?? b?.concept, `briefs[${i}].concept`);
    if (conceptId) {
      const { data: cc } = await supabase.from('creative_concepts').select('angle_id').eq('id', conceptId).single();
      if (cc!.angle_id !== angleId) throw new CreativeError(`briefs[${i}]: the concept belongs to another angle`);
    }
    const code = `B-${pad(await nextNumber(supabase, orgId, 'brief'), 4)}`;
    const { data, error } = await supabase.from('creative_briefs').insert({
      organization_id: orgId, code, angle_id: angleId, hook_id: hookId, test_id: testId, concept_id: conceptId,
      created_by_label: actor.label, ...fields,
    }).select(BRIEF_SELECT).single();
    if (error) throw new CreativeError(error.message, 500);
    out.push(data);
  }
  const usedConcepts = [...new Set(out.map((b) => b.concept_id).filter(Boolean))];
  if (usedConcepts.length) await supabase.from('creative_concepts').update({ status: 'briefed' }).in('id', usedConcepts).in('status', ['idea', 'approved']);
  // A brief makes its angle "testing" (unless it was already judged).
  await supabase.from('creative_angles').update({ status: 'testing' })
    .in('id', [...new Set(out.map((b) => b.angle_id))]).eq('status', 'hypothesis');
  return { briefs: await briefsOut(supabase, out), app_url: boardUrl('briefs') };
}

export async function updateBrief(supabase: SupabaseClient, orgId: string, ref: unknown, input: Record<string, unknown>) {
  const id = await resolveRef(supabase, 'creative_briefs', orgId, ref, 'brief');
  if (!id) throw new CreativeError('brief (id or code) is required');
  const patch = briefFields(input, 0, false);
  if (input.hook !== undefined || input.hook_id !== undefined) patch.hook_id = await resolveRef(supabase, 'creative_hooks', orgId, input.hook_id ?? input.hook, 'hook');
  if (input.test_id !== undefined) {
    patch.test_id = uuidOrNull(input.test_id, 'test_id');
    if (patch.test_id) await assertOwned(supabase, 'creative_tests', orgId, [patch.test_id as string], 'test_id');
  }
  if (!Object.keys(patch).length) throw new CreativeError('Nothing to change');
  const { data, error } = await supabase.from('creative_briefs').update(patch).eq('id', id).select(BRIEF_SELECT).single();
  if (error) throw new CreativeError(error.message, 500);
  const [out] = await briefsOut(supabase, [data]);
  return { brief: out };
}

/**
 * An organic brief becomes a content idea the existing pipeline runs (autopilot pools,
 * slots, blueprints). The idea keeps creative_brief_id, so its posts roll up to the
 * brief's angle and hook.
 */
export async function briefToIdea(supabase: SupabaseClient, orgId: string, ref: unknown, opts: { autopilot_id?: unknown } = {}) {
  const { brief } = await getBrief(supabase, orgId, ref);
  if (brief.channel !== 'organic') throw new CreativeError(`${brief.code} is a paid brief: hand it to whoever makes the ads (ad name "${brief.ad_name}"). Only organic briefs become ideas.`);
  if (brief.content_idea_id) {
    return { idea_id: brief.content_idea_id, brief_code: brief.code, already: true, note: 'This brief already has an idea.' };
  }
  const angle: any = brief.angle;
  const hook: any = brief.hook;
  const talking = (brief.beats ?? []).map((b: any) => [b.says, b.shows ? `(show: ${b.shows})` : ''].filter(Boolean).join(' ')).filter(Boolean);
  const { data: idea, error } = await supabase.from('content_ideas').insert({
    organization_id: orgId,
    title: `${brief.code} · ${angle?.name ?? 'Brief'}`.slice(0, 200),
    free_text: [
      `Angle (${angle?.code}): ${angle?.thesis}`,
      hook ? `Hook (${hook.code}, open with this): ${hook.text}` : null,
      brief.proof ? `Proof to show: ${brief.proof}` : null,
      brief.audience_note ? `Audience: ${brief.audience_note}` : null,
      `Format: ${brief.format} on ${brief.platform}.`,
      brief.notes,
    ].filter(Boolean).join('\n'),
    product_id: angle?.product_id ?? null,
    creative_brief_id: brief.id,
    ai_analysis: {
      hooks: hook ? [{ text: hook.text, type: hook.hook_type }] : [],
      talking_points: talking,
      ctas: brief.cta ? [brief.cta] : [],
      target_audience: brief.audience_note ?? null,
      source: 'creative_brief',
    },
  }).select('id, title').single();
  if (error) throw new CreativeError(error.message, 500);
  await supabase.from('creative_briefs').update({ content_idea_id: idea.id, status: 'in_production' }).eq('id', brief.id);

  let pooled: string | null = null;
  const autopilotId = uuidOrNull(opts.autopilot_id, 'autopilot_id');
  if (autopilotId) {
    const { data: ap } = await supabase.from('autopilots').select('id').eq('organization_id', orgId).eq('id', autopilotId).maybeSingle();
    if (!ap) throw new CreativeError('autopilot_id not found in this workspace', 404);
    const { error: pe } = await supabase.from('autopilot_idea_pools').insert({ organization_id: orgId, autopilot_id: autopilotId, idea_id: idea.id, status: 'available', priority: 10, added_by: 'api', metadata: { creative_brief_id: brief.id } });
    pooled = pe ? `Not added to the pool: ${pe.message}. Use add_ideas_to_pool.` : autopilotId;
  }
  return {
    idea_id: idea.id, idea_title: idea.title, brief_code: brief.code,
    autopilot_pool: pooled,
    next_step: pooled ? 'Queued in the autopilot pool; its posts will roll up to this brief.' : 'Add it to an autopilot with add_ideas_to_pool, or fill an open slot with it. Posts made from this idea roll up to the brief automatically.',
  };
}

/** Link a live post (or, phase 2, an ad) to a brief when it wasn't made from the brief's idea. */
export async function linkAsset(supabase: SupabaseClient, orgId: string, input: { brief?: unknown; brief_id?: unknown; post_id?: unknown; publish_queue_id?: unknown; external_ad_id?: unknown; ad_name?: unknown }, actor: Actor) {
  const briefId = await resolveRef(supabase, 'creative_briefs', orgId, input.brief_id ?? input.brief, 'brief');
  if (!briefId) throw new CreativeError('brief (id or code) is required');
  const { data: brief } = await supabase.from('creative_briefs').select('channel, platform').eq('id', briefId).single();
  const postId = uuidOrNull(input.publish_queue_id ?? input.post_id, 'post_id');
  const adId = text(input.external_ad_id, 'external_ad_id', 100);
  if (!postId && !adId) throw new CreativeError('post_id (a Scheduler post id) or external_ad_id is required');
  const rows: any[] = [];
  if (postId) {
    // A Scheduler post id is a post group: link every platform row in it.
    const { data: pq } = await supabase.from('publish_queue').select('id, platform').eq('organization_id', orgId).or(`id.eq.${postId},post_group_id.eq.${postId}`);
    if (!pq?.length) throw new CreativeError('post_id not found in this workspace', 404);
    for (const r of pq) rows.push({ organization_id: orgId, brief_id: briefId, channel: 'organic', platform: r.platform, publish_queue_id: r.id, created_by_label: actor.label });
  } else {
    if (brief!.channel !== 'paid') throw new CreativeError('An ad links to a paid brief; this brief is organic');
    rows.push({ organization_id: orgId, brief_id: briefId, channel: 'paid', platform: brief!.platform, external_ad_id: adId, external_ad_name: text(input.ad_name, 'ad_name', 300), created_by_label: actor.label });
  }
  const { data, error } = await supabase.from('creative_assets').upsert(rows, { onConflict: postId ? 'publish_queue_id' : 'organization_id,external_ad_id' }).select('id, channel, platform, publish_queue_id, external_ad_id');
  if (error) throw new CreativeError(error.message, 500);
  await supabase.from('creative_briefs').update({ status: 'live' }).eq('id', briefId).in('status', ['draft', 'approved', 'in_production']);
  return { linked: data ?? [] };
}

// ---------------------------------------------------------------------------
// Tests and performance
// ---------------------------------------------------------------------------

export async function createTest(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, actor: Actor) {
  const channel = oneOf(input.channel, 'channel', CHANNELS, 'organic');
  const minSample = input.min_sample && typeof input.min_sample === 'object' && !Array.isArray(input.min_sample)
    ? input.min_sample
    : channel === 'organic' ? { posts_per_variant: 3, impressions_per_variant: 1000 } : { impressions_per_variant: 3000, spend_per_variant: 100 };
  const code = `T-${pad(await nextNumber(supabase, orgId, 'test'), 3)}`;
  const { data, error } = await supabase.from('creative_tests').insert({
    organization_id: orgId, code,
    hypothesis: text(input.hypothesis, 'hypothesis', 600, { required: true }),
    variable: oneOf(input.variable, 'variable', TEST_VARIABLES),
    channel,
    primary_metric: oneOf(input.primary_metric ?? input.metric, 'primary_metric', TEST_METRICS, channel === 'organic' ? 'engagement_lift' : 'cpa'),
    min_sample: minSample,
    status: 'running',
    created_by_label: actor.label,
  }).select('*').single();
  if (error) throw new CreativeError(error.message, 500);
  let attached = 0;
  if (input.briefs !== undefined) {
    const refs = list<unknown>(input.briefs, 'briefs', 10);
    const ids: string[] = [];
    for (const r of refs) ids.push((await resolveRef(supabase, 'creative_briefs', orgId, r, 'briefs[]'))!);
    const { data: chans } = await supabase.from('creative_briefs').select('code, channel').in('id', ids);
    const wrong = (chans ?? []).filter((b: any) => b.channel !== channel).map((b: any) => b.code);
    if (wrong.length) {
      await supabase.from('creative_tests').delete().eq('id', data.id);
      throw new CreativeError(`A ${channel} test only compares ${channel} briefs; ${wrong.join(', ')} ${wrong.length > 1 ? 'are' : 'is'} not. Organic and paid results aren't comparable.`);
    }
    const { data: upd } = await supabase.from('creative_briefs').update({ test_id: data.id }).in('id', ids).select('id');
    attached = (upd ?? []).length;
  }
  return { test: data, briefs_attached: attached, note: attached < 2 ? 'A test needs at least two briefs (variants) that differ only in its variable: create_briefs with test_id, or update_brief.' : undefined };
}

export async function listTests(supabase: SupabaseClient, orgId: string, opts: { status?: unknown } = {}) {
  let q = supabase.from('creative_tests').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100);
  if (opts.status) q = q.in('status', String(opts.status).split(','));
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const ids = (data ?? []).map((t: any) => t.id);
  const { data: briefs } = ids.length ? await supabase.from('creative_briefs').select('id, code, test_id, status').in('test_id', ids) : { data: [] as any[] };
  const perf = ids.length ? await supabase.rpc('get_creative_performance', { p_org: orgId, p_group_by: 'brief', p_since: new Date(Date.now() - 365 * 86400_000).toISOString() }) : { data: [] };
  const P = new Map(((perf as any).data ?? []).map((p: any) => [p.group_id, p]));
  const paid = (data ?? []).some((t: any) => t.channel === 'paid')
    ? await supabase.rpc('get_creative_paid_performance', { p_org: orgId, p_group_by: 'brief', p_since: new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10) })
    : { data: [] };
  const PP = new Map(((paid as any).data ?? []).map((p: any) => [p.group_id, p]));
  return {
    tests: (data ?? []).map((t: any) => ({
      ...t,
      variants: (briefs ?? []).filter((b: any) => b.test_id === t.id).map((b: any) => {
        const p: any = P.get(b.id);
        const pp: any = PP.get(b.id);
        return {
          brief_id: b.id, code: b.code, status: b.status,
          organic: p ? { posts: p.posts, impressions: p.impressions, avg_lift: p.avg_lift, avg_engagement_rate: p.avg_engagement_rate, confident: p.confident } : null,
          paid: pp ? { ads: pp.ads, impressions: pp.impressions, spend: pp.spend, hook_rate: pp.hook_rate, hold_rate: pp.hold_rate, ctr: pp.ctr, cpc: pp.cpc, cpa: pp.cpa, roas: pp.roas, conversions: pp.conversions, event: pp.event, currency: pp.currency, confident: pp.confident } : null,
        };
      }),
    })),
  };
}

/**
 * Close a test: the winner (or inconclusive), the decision in one or two sentences, and a
 * learning in the workspace log so every later session starts from it. Statuses follow:
 * winner brief's angle/hook → winner, the other variants' → loser (for the tested variable).
 */
export async function decideTest(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, actor: Actor) {
  const testId = await resolveRef(supabase, 'creative_tests', orgId, input.test_id ?? input.test, 'test');
  if (!testId) throw new CreativeError('test (id or code like "T-004") is required');
  const decision = text(input.decision, 'decision', 600, { required: true }) as string;
  const inconclusive = input.inconclusive === true || input.inconclusive === 'true';
  const winnerId = inconclusive ? null : await resolveRef(supabase, 'creative_briefs', orgId, input.winner_brief_id ?? input.winner, 'winner');
  if (!inconclusive && !winnerId) throw new CreativeError('winner (brief id or code) is required, or pass inconclusive: true');
  const { data: test } = await supabase.from('creative_tests').select('*').eq('id', testId).single();
  if (test!.status === 'decided' || test!.status === 'inconclusive') throw new CreativeError(`${test!.code} is already ${test!.status}`, 409);
  const { data: variants } = await supabase.from('creative_briefs').select('id, code, angle_id, hook_id').eq('test_id', testId);
  if (winnerId && !(variants ?? []).some((v: any) => v.id === winnerId)) throw new CreativeError('The winner must be one of the test\'s briefs');

  const log = await appendLog(supabase, orgId, {
    kind: 'learning',
    summary: `${test!.code} (${test!.variable}, ${test!.channel}, ${test!.primary_metric}): ${decision}`.slice(0, 1000),
    tags: ['creative', test!.variable, test!.channel],
    refs: { creative_test_id: testId, winner_brief_id: winnerId },
  }, actor);

  const { data, error } = await supabase.from('creative_tests').update({
    status: inconclusive ? 'inconclusive' : 'decided', winner_brief_id: winnerId, decision, decided_at: new Date().toISOString(), log_id: log.entry.id,
  }).eq('id', testId).select('*').single();
  if (error) throw new CreativeError(error.message, 500);

  if (winnerId) {
    const win = variants!.find((v: any) => v.id === winnerId)!;
    const losers = variants!.filter((v: any) => v.id !== winnerId);
    if (test!.variable === 'hook') {
      if (win.hook_id) await supabase.from('creative_hooks').update({ status: 'winner' }).eq('id', win.hook_id);
      const lh = losers.map((v: any) => v.hook_id).filter((h: string | null) => h && h !== win.hook_id);
      if (lh.length) await supabase.from('creative_hooks').update({ status: 'loser' }).in('id', lh);
    } else if (test!.variable === 'angle') {
      await supabase.from('creative_angles').update({ status: 'winner' }).eq('id', win.angle_id);
      const la = losers.map((v: any) => v.angle_id).filter((a: string) => a !== win.angle_id);
      if (la.length) await supabase.from('creative_angles').update({ status: 'loser' }).in('id', la).neq('status', 'winner');
    }
  }
  await supabase.from('creative_briefs').update({ status: 'done' }).eq('test_id', testId).in('status', ['live', 'in_production']);
  return { test: data, learning: log.entry };
}


export const PAID_EVENTS = ['auto', 'purchase', 'lead', 'complete_registration'] as const;
export const PAID_HOW_TO_READ = 'Rates are on sums over the window. hook_rate = 3-second video views / impressions (video ads; 25-30%+ is strong), hold_rate = ThruPlays / 3-second views, ctr = link clicks / impressions, cpa = spend / conversions of `event`, roas = conversion value / spend. Judge only confident rows (enough impressions); CPA and ROAS also need about 20+ conversions per row before you call a winner. Spend is in the ad account currency.';

async function paidSettings(supabase: SupabaseClient, orgId: string) {
  const { data } = await supabase.from('creative_settings').select('paid_conversion_event, paid_min_impressions').eq('organization_id', orgId).maybeSingle();
  return { event: (data as any)?.paid_conversion_event ?? 'auto', minImpressions: (data as any)?.paid_min_impressions ?? 3000 };
}

/** Paid rollup (Meta Ads): one row per group with hook/hold rate, CTR, CPC, CPA, ROAS. */
export async function getPaidPerformance(supabase: SupabaseClient, orgId: string, opts: { group_by?: unknown; since?: unknown; days?: unknown; min_impressions?: unknown; event?: unknown } = {}) {
  const groupBy = oneOf(opts.group_by, 'group_by', GROUP_BY, 'angle');
  const s = await paidSettings(supabase, orgId);
  const event = oneOf(opts.event, 'event', PAID_EVENTS, s.event);
  const days = Number(opts.days) || 30;
  const since = opts.since ? new Date(String(opts.since)) : new Date(Date.now() - days * 86400_000);
  if (!Number.isFinite(since.getTime())) throw new CreativeError('since must be an ISO 8601 date');
  const { data, error } = await supabase.rpc('get_creative_paid_performance', {
    p_org: orgId, p_group_by: groupBy, p_since: since.toISOString().slice(0, 10),
    p_min_impressions: Math.max(Number(opts.min_impressions) || s.minImpressions, 0), p_event: event,
  });
  if (error) throw new CreativeError(error.message, 500);
  const { count: accounts } = await supabase.from('ad_accounts').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).eq('enabled', true);
  return {
    channel: 'paid', group_by: groupBy, since: since.toISOString().slice(0, 10),
    rows: data ?? [],
    how_to_read: PAID_HOW_TO_READ,
    note: !accounts
      ? 'No Meta ad account is connected and enabled: connect Meta Ads on the Strategy page (Paid tab), then results sync every 6 hours.'
      : !(data ?? []).length ? 'No linked ads with results in this window. Ads link by the brief code in their name; list_ads { unlinked: true } shows the rest.' : undefined,
  };
}

export async function getPerformance(supabase: SupabaseClient, orgId: string, opts: { group_by?: unknown; since?: unknown; days?: unknown; min_posts?: unknown; min_impressions?: unknown; channel?: unknown } = {}) {
  const groupBy = oneOf(opts.group_by, 'group_by', GROUP_BY, 'angle');
  const channel = oneOf(opts.channel, 'channel', CHANNELS, 'organic');
  if (channel === 'paid') return getPaidPerformance(supabase, orgId, { ...opts, group_by: groupBy });
  const days = Number(opts.days) || 90;
  const since = opts.since ? new Date(String(opts.since)) : new Date(Date.now() - days * 86400_000);
  if (!Number.isFinite(since.getTime())) throw new CreativeError('since must be an ISO 8601 time');
  const { data, error } = await supabase.rpc('get_creative_performance', {
    p_org: orgId, p_group_by: groupBy, p_since: since.toISOString(),
    p_min_posts: Math.max(Number(opts.min_posts) || 3, 1), p_min_impressions: Math.max(Number(opts.min_impressions) || 1000, 0),
  });
  if (error) throw new CreativeError(error.message, 500);
  return {
    channel, group_by: groupBy, since: since.toISOString(),
    rows: data ?? [],
    how_to_read: 'avg_lift = engagement rate / that account\'s 90-day median (1.0 = usual, 2.0 = twice as good). Judge only rows with confident = true; below the sample, it is noise.',
  };
}

// ---------------------------------------------------------------------------
// Research the app already collects, opened to agents
// ---------------------------------------------------------------------------

export async function listTrending(supabase: SupabaseClient, orgId: string, opts: { platform?: unknown; days?: unknown; min_ratio?: unknown; limit?: unknown } = {}) {
  const { data, error } = await supabase.rpc('get_trending_content', {
    p_org: orgId, p_platform: opts.platform ? String(opts.platform) : null,
    p_days: Math.min(Math.max(Number(opts.days) || 30, 1), 180),
    p_min_ratio: Number(opts.min_ratio) || 2,
    p_limit: Math.min(Math.max(Number(opts.limit) || 30, 1), 90),
    p_only_unanalyzed: false,
  });
  if (error) throw new CreativeError(error.message, 500);
  return {
    posts: (data ?? []).map((p: any) => ({
      id: p.id, platform: p.platform, url: p.url, title: p.title, author: p.author_handle ?? p.author_name,
      published_at: p.published_at, ratio: Number(p.ratio), baseline_basis: p.baseline_basis,
      fit_score: p.fit_score === null ? null : Number(p.fit_score), fit_reason: p.fit_reason,
      format: p.format, hook_type: p.hook_type, formula: p.formula, analyzed: p.analyzed,
    })),
    how_to_read: 'ratio = how many times the author\'s (or platform\'s) usual engagement this post got. get_teardown { id } for why it worked. Cite it as evidence {type: "research_content", id}.',
  };
}

export async function getTeardown(supabase: SupabaseClient, orgId: string, id: unknown) {
  if (typeof id !== 'string' || !id) throw new CreativeError('id (a trending post id) is required');
  const { data, error } = await supabase.from('research_content')
    .select('id, platform, url, title, description, author_name, author_handle, engagement, published_at, transcript_preview, ai_analysis, analyzed_at')
    .eq('organization_id', orgId).eq('id', id).maybeSingle();
  if (error) throw new CreativeError(error.message, 500);
  if (!data) throw new CreativeError('Post not found', 404);
  return { post: data, note: data.ai_analysis ? undefined : 'Not torn down yet: read the title, description and transcript_preview yourself.' };
}

export async function listPulseStories(supabase: SupabaseClient, orgId: string, opts: { days?: unknown; actionable?: unknown; limit?: unknown } = {}) {
  const since = new Date(Date.now() - (Number(opts.days) || 7) * 86400_000).toISOString();
  let q = supabase.from('pulse_stories').select('id, headline, summary, angle, actionable, fit_score, fit_reason, terms, peak_accounts, first_post_at, last_post_at, idea_id')
    .eq('organization_id', orgId).eq('dismissed', false).gte('last_post_at', since)
    .order('fit_score', { ascending: false, nullsFirst: false }).limit(Math.min(Number(opts.limit) || 20, 60));
  if (opts.actionable === true || opts.actionable === 'true') q = q.eq('actionable', true);
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  return { stories: data ?? [], how_to_use: 'Newsjack angles come from here: cite {type: "pulse_story", id}.' };
}

// ---------------------------------------------------------------------------
// Agent task kinds: mine_voc, review_performance
// ---------------------------------------------------------------------------

/** mine_voc context: the messages to mine. */
/** Scraped reviews not mined yet (oldest first), with the text that matters. */
export async function unminedReviews(supabase: SupabaseClient, orgId: string, limit: number) {
  const { data } = await supabase.from('customer_reviews')
    .select('id, platform, whose, subject, rating, title, body, pros, cons, problems_solved, switched_from, published_at')
    .eq('organization_id', orgId).is('mined_at', null).order('created_at').limit(limit);
  return (data ?? []).map((r: any) => ({
    review_id: r.id, platform: r.platform, whose: r.whose, about: r.subject, rating: r.rating, switched_from: r.switched_from,
    text: [r.title, r.body].filter(Boolean).join('. ').slice(0, 1500),
  }));
}

export async function markReviewsMinedById(supabase: SupabaseClient, orgId: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    await supabase.from('customer_reviews').update({ mined_at: new Date().toISOString() }).eq('organization_id', orgId).in('id', ids.slice(i, i + 200)).is('mined_at', null);
  }
}

export async function mineVocContext(supabase: SupabaseClient, orgId: string, payload: Record<string, unknown>) {
  const src = await listVocSources(supabase, orgId, { since: payload.since, limit: 80 });
  const { data: icps } = await supabase.from('library_icps').select('id, name').eq('organization_id', orgId).limit(20);
  return { ...src, icps: icps ?? [] };
}

/** mine_voc result: { snippets: [...] } (empty is fine). The watermark moves either way. */
export async function completeMineVoc(supabase: SupabaseClient, orgId: string, result: unknown, since: string | null, actor: Actor) {
  const r = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
  const { mined_until, reviews } = await listVocSources(supabase, orgId, { since: since ?? undefined, limit: 80 });
  const snippets = Array.isArray(r.snippets) ? r.snippets : [];
  // The reviews this task showed were read: don't hand them out again.
  await markReviewsMinedById(supabase, orgId, reviews.map((x) => x.review_id));
  if (!snippets.length) {
    await markMined(supabase, orgId, mined_until);
    return { added: 0, mined_until, note: 'Nothing worth keeping in this batch.' };
  }
  const stamped = snippets.map((s: any) => ({ source: 'inbox', ...s, source_ref: { ...(s?.source_ref ?? {}), mined_until } }));
  return { ...(await addVoc(supabase, orgId, { snippets: stamped }, actor)), mined_until };
}

/** review_performance context: the rollups and the running tests. */
export async function reviewContext(supabase: SupabaseClient, orgId: string) {
  const [byAngle, byHook, byFormat, paidAngle, paidHook, paidFormat, tests, board] = await Promise.all([
    getPerformance(supabase, orgId, { group_by: 'angle' }),
    getPerformance(supabase, orgId, { group_by: 'hook' }),
    getPerformance(supabase, orgId, { group_by: 'format' }),
    getPaidPerformance(supabase, orgId, { group_by: 'angle' }),
    getPaidPerformance(supabase, orgId, { group_by: 'hook' }),
    getPaidPerformance(supabase, orgId, { group_by: 'format' }),
    listTests(supabase, orgId, { status: 'running' }),
    supabase.from('workspace_log').select('summary, created_at').eq('organization_id', orgId).eq('kind', 'learning').order('created_at', { ascending: false }).limit(15),
  ]);
  return {
    by_angle: byAngle.rows, by_hook: byHook.rows, by_format: byFormat.rows,
    paid: { by_angle: paidAngle.rows, by_hook: paidHook.rows, by_format: paidFormat.rows, how_to_read: PAID_HOW_TO_READ, note: paidAngle.note },
    running_tests: tests.tests,
    past_learnings: board.data ?? [],
    how_to_read: byAngle.how_to_read,
  };
}

/**
 * review_performance result:
 *   { decisions?: [{ test, winner? | inconclusive: true, decision }],
 *     angles?: [{ angle, status, notes? }], learnings?: [string], next?: string }
 */
export async function completeReview(supabase: SupabaseClient, orgId: string, result: unknown, actor: Actor) {
  const r = (result && typeof result === 'object' ? result : {}) as Record<string, any>;
  const decided: string[] = [];
  for (const d of Array.isArray(r.decisions) ? r.decisions : []) {
    const out = await decideTest(supabase, orgId, d, actor);
    decided.push(out.test.code);
  }
  let anglesUpdated = 0;
  if (Array.isArray(r.angles) && r.angles.length) {
    const res = await upsertAngles(supabase, orgId, { angles: r.angles.map((a: any) => ({ code: a.angle ?? a.code, id: a.id, status: a.status, notes: a.notes })) }, actor);
    anglesUpdated = res.angles.length;
  }
  const logged: string[] = [];
  for (const l of (Array.isArray(r.learnings) ? r.learnings : []).slice(0, 10)) {
    const e = await appendLog(supabase, orgId, { kind: 'learning', summary: String(l), tags: ['creative', 'weekly_review'] }, actor);
    logged.push(e.entry.id);
  }
  if (!decided.length && !anglesUpdated && !logged.length && !r.next) {
    throw new CreativeError('result is empty: decide at least one test, update angle statuses, log a learning, or say in "next" why nothing changed');
  }
  if (r.next) await appendLog(supabase, orgId, { kind: 'decision', summary: `Creative next step: ${String(r.next)}`.slice(0, 1000), tags: ['creative'] }, actor);
  return { tests_decided: decided, angles_updated: anglesUpdated, learnings_logged: logged.length };
}

// ---------------------------------------------------------------------------
// Requests: work the Strategy page queues for the user's own agent
// ---------------------------------------------------------------------------

const REQUEST_KINDS = ['mine_voc', 'review_performance', 'strategy_request'] as const;

/**
 * Queue work for the org's agent from the app. kind strategy_request needs an instruction;
 * mine_voc and review_performance queue the same tasks the hourly job would, now.
 */
export async function queueRequest(supabase: SupabaseClient, orgId: string, input: { kind?: unknown; instruction?: unknown }, actor: Actor) {
  const kind = oneOf(input.kind, 'kind', REQUEST_KINDS, 'strategy_request');
  if (kind !== 'strategy_request') {
    const { data: live } = await supabase.from('agent_tasks').select('id, status').eq('organization_id', orgId).eq('kind', kind).in('status', ['open', 'claimed']).limit(1);
    if (live?.length) return { task_id: live[0].id, already_queued: true };
  }
  const instruction = kind === 'strategy_request' ? text(input.instruction, 'instruction', 2000, { required: true }) : null;
  let payload: Record<string, unknown> = {};
  if (kind === 'mine_voc') {
    const { data: s } = await supabase.from('creative_settings').select('voc_mined_until').eq('organization_id', orgId).maybeSingle();
    payload = { since: (s as any)?.voc_mined_until ?? new Date(Date.now() - 30 * 86400_000).toISOString() };
  }
  if (instruction) payload = { instruction, asked_by: actor.label };
  const title = kind === 'mine_voc' ? 'Mine new customer replies for voice-of-customer quotes'
    : kind === 'review_performance' ? 'Creative review: decide tests, log learnings'
    : `Strategy: ${instruction!.replace(/\s+/g, ' ').slice(0, 120)}`;
  const { data, error } = await supabase.from('agent_tasks').insert({
    organization_id: orgId, kind, status: 'open',
    subject_type: kind === 'strategy_request' ? 'strategy_request' : 'organization',
    subject_id: kind === 'strategy_request' ? crypto.randomUUID() : orgId,
    title, due_at: new Date(Date.now() + 86400_000).toISOString(), priority: 8, payload, source: 'user',
  }).select('id').single();
  if (error) {
    if (error.code === '23505') return { already_queued: true };
    throw new CreativeError(error.message, 500);
  }
  return { task_id: data.id, queued: true, next_step: 'Your agent picks it up from the work queue (next_tasks in Claude, or aca work next).' };
}

/** Recent strategist work in the queue, newest first, with each result's summary. */
export async function listRequests(supabase: SupabaseClient, orgId: string, opts: { limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 10, 1), 50);
  const { data, error } = await supabase.from('agent_tasks')
    .select('id, kind, status, title, payload, result, claimed_by_label, created_at, completed_at')
    .eq('organization_id', orgId).in('kind', [...REQUEST_KINDS])
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw new CreativeError(error.message, 500);
  return {
    requests: (data ?? []).map((t: any) => ({
      id: t.id, kind: t.kind, status: t.status, title: t.title,
      instruction: t.payload?.instruction ?? null,
      summary: t.result?.summary ?? t.result?.next ?? null,
      next: t.result?.next ?? null,
      by: t.claimed_by_label, created_at: t.created_at, completed_at: t.completed_at,
    })),
  };
}

export async function requestContext(supabase: SupabaseClient, orgId: string, payload: Record<string, unknown>) {
  return { instruction: payload.instruction ?? null, asked_by: payload.asked_by ?? null, board: await getStrategyBoard(supabase, orgId) };
}

export async function completeRequest(supabase: SupabaseClient, orgId: string, payload: Record<string, unknown>, result: unknown, actor: Actor) {
  const r = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
  const summary = text(r.summary, 'summary', 2000, { required: true }) as string;
  const next = text(r.next, 'next', 600);
  await appendLog(supabase, orgId, {
    kind: 'decision',
    summary: `Strategy request "${String(payload.instruction ?? '').slice(0, 120)}": ${summary}`.slice(0, 1000),
    tags: ['creative', 'request'],
  }, actor);
  return { summary, next };
}

// ---------------------------------------------------------------------------
// Concepts: the creative idea under an angle (what the post or ad actually is)
// ---------------------------------------------------------------------------

export const CONCEPT_STATUSES = ['idea', 'approved', 'launched', 'briefed', 'retired'] as const;
export const CONCEPT_CHANGES = ['new', 'hook', 'angle', 'visual', 'format', 'audience'] as const;
export const INSPIRED_BY_TYPES = ['post', 'research_content', 'competitor_ad', 'ad', 'concept'] as const;
export const CONCEPT_SELECT = 'id, code, angle_id, format_id, title, format, channels, platform, hook, body, cta, premise, visual, visual_prompt, visual_url, visual_status, visual_error, inspired_by, change, why, status, content_idea_id, post_group_id, launched_at, created_by_label, created_at, updated_at, strategy, learning';

/** What a concept builds on: [{type, id, note?}] (a winner from list_winners, or another concept). */
export function inspiredBy(value: unknown, field: string): Array<Record<string, string>> {
  const items = value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];
  return items.slice(0, 6).map((e: any, i) => {
    const type = oneOf(e?.type, `${field}[${i}].type`, INSPIRED_BY_TYPES);
    const id = text(e?.id, `${field}[${i}].id`, 200, { required: true })!;
    const note = text(e?.note, `${field}[${i}].note`, 300);
    const title = text(e?.title, `${field}[${i}].title`, 200);
    return { type, id, ...(note ? { note } : {}), ...(title ? { title } : {}) };
  });
}

export const CONCEPT_EVIDENCE_TYPES = [...INSPIRED_BY_TYPES, 'voc', 'pulse_story', 'log', 'url'] as const;
const STRATEGY_FIELDS = { audience: 600, objective: 300, insight: 1000, hypothesis: 1000, success_metric: 300, production_notes: 3000 };

export function conceptStrategy(value: unknown): Record<string, unknown> {
  if (value === null) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CreativeError('strategy must be an object');
  const input = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [field, max] of Object.entries(STRATEGY_FIELDS)) {
    const fieldValue = text(input[field], `strategy.${field}`, max);
    if (fieldValue) out[field] = fieldValue;
  }
  if (input.evidence !== undefined) {
    if (!Array.isArray(input.evidence) || input.evidence.length > 12) throw new CreativeError('strategy.evidence must be an array of up to 12 references');
    out.evidence = input.evidence.map((entry, i) => {
      const field = `strategy.evidence[${i}]`;
      const type = oneOf(entry?.type, `${field}.type`, CONCEPT_EVIDENCE_TYPES);
      const id = text(entry?.id, `${field}.id`, type === 'url' ? 1000 : 200, { required: true })!;
      const sourceUrl = type === 'url' ? id : text(entry?.url, `${field}.url`, 1000);
      if (sourceUrl) {
        try {
          const url = new URL(sourceUrl);
          if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
        } catch { throw new CreativeError(`${field} needs a valid HTTPS source URL`); }
      }
      const note = text(entry?.note, `${field}.note`, 300);
      const title = text(entry?.title, `${field}.title`, 200);
      return { type, id, ...(sourceUrl ? { url: sourceUrl } : {}), ...(note ? { note } : {}), ...(title ? { title } : {}) };
    });
  }
  return out;
}

/**
 * Create or update concepts. A concept is one launchable post or ad: hook, copy, visual.
 * Create with title + premise (+ channels, platform, hook, body, cta, visual, visual_prompt,
 * visual_url, inspired_by, change, why). angle is optional: with one the code is A-003-C2,
 * without it C-014. Update by id or code.
 */
export async function upsertConcepts(supabase: SupabaseClient, orgId: string, input: { concepts?: unknown }, actor: Actor) {
  const items = list<any>(input.concepts ?? input, 'concepts');
  const out: any[] = [];
  for (const [i, c] of items.entries()) {
    const f = `concepts[${i}]`;
    const patch: Record<string, unknown> = {};
    if (c.strategy !== undefined || c.evidence !== undefined) {
      const strategy = conceptStrategy(c.strategy ?? {});
      if (c.evidence !== undefined && strategy.evidence === undefined) {
        strategy.evidence = conceptStrategy({ evidence: c.evidence }).evidence;
      }
      patch.strategy = strategy;
    }
    if (c.title !== undefined) patch.title = text(c.title, `${f}.title`, 160, { required: true });
    if (c.premise !== undefined) patch.premise = text(c.premise, `${f}.premise`, 1500, { required: true });
    if (c.visual !== undefined) patch.visual = text(c.visual, `${f}.visual`, 1000);
    if (c.why !== undefined) patch.why = text(c.why, `${f}.why`, 600);
    if (c.hook !== undefined) patch.hook = text(c.hook, `${f}.hook`, 400);
    if (c.body !== undefined) patch.body = text(c.body, `${f}.body`, 5000);
    if (c.cta !== undefined) patch.cta = text(c.cta, `${f}.cta`, 300);
    if (c.visual_prompt !== undefined) patch.visual_prompt = text(c.visual_prompt, `${f}.visual_prompt`, 2000);
    if (c.visual_url !== undefined) {
      const url = text(c.visual_url, `${f}.visual_url`, 2000);
      if (url && !/^https:\/\//i.test(url)) throw new CreativeError(`${f}.visual_url must be a public https URL (upload_media returns one)`);
      patch.visual_url = url;
      patch.visual_status = url ? 'ready' : 'none';
      patch.visual_error = null;
    }
    if (c.platform !== undefined) patch.platform = c.platform === null || c.platform === '' ? null : oneOf(c.platform, `${f}.platform`, PLATFORMS);
    if (c.change !== undefined) patch.change = c.change === null || c.change === '' ? null : oneOf(c.change, `${f}.change`, CONCEPT_CHANGES);
    if (c.inspired_by !== undefined) patch.inspired_by = inspiredBy(c.inspired_by, `${f}.inspired_by`);
    // A reusable format (F-001) is `creative_format`; `format` is the medium (ugc, carousel…).
    // Agents often put the F-code in `format`: accept it there too.
    const fmtRef = c.creative_format ?? c.format_id ?? (typeof c.format === 'string' && /^F-\d+$/i.test(c.format.trim()) ? c.format : undefined);
    if (fmtRef !== undefined) patch.format_id = fmtRef === null || fmtRef === '' ? null : await resolveRef(supabase, 'creative_formats', orgId, fmtRef, `${f}.creative_format`);
    if (c.format !== undefined && c.format !== fmtRef) patch.format = oneOf(c.format, `${f}.format`, FORMATS);
    if (c.status !== undefined) patch.status = oneOf(c.status, `${f}.status`, CONCEPT_STATUSES);
    const channelsIn = c.channels ?? c.channel;
    if (channelsIn !== undefined) patch.channels = [...new Set((Array.isArray(channelsIn) ? channelsIn : String(channelsIn).split(',')).map((x: unknown) => oneOf(String(x).trim(), `${f}.channels`, CHANNELS)))];
    if (c.id || (c.code && /^(C-\d+|.+-C\d+)$/i.test(String(c.code)))) {
      const id = await resolveRef(supabase, 'creative_concepts', orgId, c.id ?? c.code, f);
      if (!Object.keys(patch).length) throw new CreativeError(`${f} has nothing to change`);
      const { data, error } = await supabase.from('creative_concepts').update(patch).eq('id', id).select(CONCEPT_SELECT).single();
      if (error) throw new CreativeError(error.message, 500);
      out.push({ ...data, created: false });
      continue;
    }
    if (!patch.title || !patch.premise) throw new CreativeError(`${f} needs a title and a premise (what happens in the post or ad)`);
    const angleId = await resolveRef(supabase, 'creative_angles', orgId, c.angle_id ?? c.angle, `${f}.angle`);
    let code: string;
    let channels = patch.channels as string[] | undefined;
    if (angleId) {
      const { data: angle } = await supabase.from('creative_angles').select('code, channels').eq('id', angleId).single();
      code = `${angle!.code}-C${await nextNumber(supabase, orgId, `concept:${angleId}`)}`;
      channels ??= angle!.channels ?? [];
    } else {
      code = `C-${String(await nextNumber(supabase, orgId, 'concept')).padStart(3, '0')}`;
      const paid = typeof patch.platform === 'string' && PAID_PLATFORMS.includes(patch.platform);
      channels ??= [paid ? 'paid' : 'organic'];
    }
    const { data, error } = await supabase.from('creative_concepts').insert({
      organization_id: orgId, angle_id: angleId, code, created_by_label: actor.label, ...patch, channels,
    }).select(CONCEPT_SELECT).single();
    if (error) throw new CreativeError(error.message, 500);
    out.push({ ...data, created: true });
  }
  return { concepts: out };
}

export async function listConcepts(supabase: SupabaseClient, orgId: string, opts: { concept?: unknown; angle?: unknown; status?: unknown; creative_format?: unknown; channel?: unknown; limit?: unknown } = {}) {
  let q = supabase.from('creative_concepts').select(CONCEPT_SELECT).eq('organization_id', orgId).order('created_at', { ascending: false }).limit(Math.min(Math.max(Number(opts.limit) || 200, 1), 400));
  const conceptId = await resolveRef(supabase, 'creative_concepts', orgId, opts.concept, 'concept');
  if (conceptId) q = q.eq('id', conceptId);
  const angleId = await resolveRef(supabase, 'creative_angles', orgId, opts.angle, 'angle');
  if (angleId) q = q.eq('angle_id', angleId);
  const formatId = await resolveRef(supabase, 'creative_formats', orgId, opts.creative_format, 'creative_format');
  if (formatId) q = q.eq('format_id', formatId);
  if (opts.status) q = q.in('status', String(opts.status).split(','));
  else if (!conceptId) q = q.neq('status', 'retired');
  if (opts.channel) q = q.contains('channels', [oneOf(opts.channel, 'channel', CHANNELS)]);
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const rows = (data ?? []) as any[];
  const angleIds = [...new Set(rows.map((r) => r.angle_id).filter(Boolean))];
  const { data: angles } = angleIds.length
    ? await supabase.from('creative_angles').select('id, code, name').in('id', angleIds)
    : { data: [] as any[] };
  const angleOf = new Map((angles ?? []).map((a: any) => [a.id, { code: a.code, name: a.name }]));
  const { data: board, error: resultError } = rows.some((r) => r.status === 'launched')
    ? await supabase.rpc('get_concept_scoreboard', { p_org: orgId })
    : { data: [], error: null };
  if (resultError) console.error('[creative scoreboard]', resultError.message);
  const resultOf = new Map((board ?? []).map((b: any) => [b.concept_id, b]));
  return {
    concepts: rows.map((r) => {
      const res: any = resultOf.get(r.id);
      return {
        ...r,
        angle: r.angle_id ? angleOf.get(r.angle_id) ?? null : null,
        measurement_state: r.status !== 'launched' ? 'not_handed_off'
          : (PAID_PLATFORMS.includes(r.platform) || r.channels?.includes('paid') && !r.channels?.includes('organic')) ? 'external'
          : resultError ? 'unavailable'
          : !res?.published ? 'awaiting_publication'
          : res.avg_engagement_rate === null ? 'unmeasured' : 'measured',
        result: res ? {
          posts: res.posts, published: res.published, impressions: Number(res.impressions), engagements: Number(res.engagements),
          engagement_rate: res.avg_engagement_rate === null ? null : Number(res.avg_engagement_rate),
          avg_lift: res.avg_lift === null ? null : Number(res.avg_lift), best_lift: res.best_lift === null ? null : Number(res.best_lift),
        } : null,
      };
    }),
    how_to_read: 'result.avg_lift = engagement rate / that account\'s 90-day median (1.0 = usual). Compare the metric to the concept objective and review the sample before deciding what to repeat.',
  };
}

// ---------------------------------------------------------------------------
// Formats: the reusable vehicle above concepts (a recurring cast, a series, a
// template structure, a trend mechanic). format × angle → concept → brief.
// ---------------------------------------------------------------------------

export const FORMAT_KINDS = ['character', 'series', 'template', 'trend'] as const;
export const FORMAT_STATUSES = ['spotted', 'trial', 'proven', 'worn_out', 'retired'] as const;
const FORMAT_SELECT = 'id, code, name, kind, mechanic, rules, example, medium, channels, character_ids, blueprint_id, evidence, status, notes, created_by_label, created_at, updated_at';

/** A brief "hits" when its posts beat the account's usual by half (organic lift ≥ 1.5). */
export const HIT_LIFT = 1.5;

/**
 * Fatigue from per-episode lifts in the order they were made: worn when the last three
 * average under 1.0 (below the account's usual), or under 60% of the earlier episodes.
 * Pure; tested in creative-formats_test.ts.
 */
export function formatTrend(lifts: number[]): { trend: 'rising' | 'steady' | 'falling' | 'worn' | null; recent: number | null; earlier: number | null } {
  const xs = lifts.filter((x) => Number.isFinite(x));
  if (xs.length < 4) return { trend: null, recent: null, earlier: null };
  const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const recent = avg(xs.slice(-3));
  const earlier = avg(xs.slice(0, -3));
  const r = (n: number) => Math.round(n * 100) / 100;
  const trend = recent < 1 || recent < earlier * 0.6 ? 'worn' : recent < earlier * 0.85 ? 'falling' : recent > earlier * 1.15 ? 'rising' : 'steady';
  return { trend, recent: r(recent), earlier: r(earlier) };
}

function formatFields(f: any, i: number): Record<string, unknown> {
  const p = `formats[${i}]`;
  const patch: Record<string, unknown> = {};
  if (f.name !== undefined) patch.name = text(f.name, `${p}.name`, 120, { required: true });
  if (f.kind !== undefined) patch.kind = oneOf(f.kind, `${p}.kind`, FORMAT_KINDS);
  if (f.mechanic !== undefined) patch.mechanic = text(f.mechanic, `${p}.mechanic`, 800, { required: true });
  if (f.rules !== undefined) patch.rules = text(f.rules, `${p}.rules`, 2000);
  if (f.example !== undefined) patch.example = text(f.example, `${p}.example`, 1000);
  if (f.medium !== undefined) patch.medium = f.medium === null || f.medium === '' ? null : oneOf(f.medium, `${p}.medium`, FORMATS);
  if (f.status !== undefined) patch.status = oneOf(f.status, `${p}.status`, FORMAT_STATUSES);
  if (f.notes !== undefined) patch.notes = text(f.notes, `${p}.notes`, 2000);
  if (f.blueprint_id !== undefined) patch.blueprint_id = uuidOrNull(f.blueprint_id, `${p}.blueprint_id`);
  if (f.character_ids !== undefined) {
    const ids = (Array.isArray(f.character_ids) ? f.character_ids : String(f.character_ids).split(',')).map((x: unknown) => String(x).trim()).filter(Boolean);
    patch.character_ids = [...new Set(ids.map((x: string, n: number) => uuidOrNull(x, `${p}.character_ids[${n}]`)))].slice(0, 12);
  }
  if (f.channels !== undefined) patch.channels = [...new Set((Array.isArray(f.channels) ? f.channels : String(f.channels).split(',')).map((c: unknown) => oneOf(c, `${p}.channels`, CHANNELS)))];
  return patch;
}

/**
 * Create (name + kind + mechanic + evidence) or update (id or code "F-002") formats.
 * from_concept ("A-003-C2") promotes our own concept: it becomes the format's first
 * episode and its evidence.
 */
export async function upsertFormats(supabase: SupabaseClient, orgId: string, input: { formats?: unknown }, actor: Actor) {
  const items = list<any>(input.formats ?? input, 'formats');
  const out: any[] = [];
  for (const [i, f] of items.entries()) {
    const patch = formatFields(f, i);
    if (patch.blueprint_id) await assertOwned(supabase, 'blueprints', orgId, [patch.blueprint_id as string], `formats[${i}].blueprint_id`);
    if ((patch.character_ids as string[] | undefined)?.length) await assertOwned(supabase, 'library_characters', orgId, patch.character_ids as string[], `formats[${i}].character_ids`);
    const ref = f.id ?? f.code;
    const existingId = ref ? await resolveRef(supabase, 'creative_formats', orgId, ref, `formats[${i}]`) : null;

    let concept: any = null;
    if (f.from_concept) {
      const cid = await resolveRef(supabase, 'creative_concepts', orgId, f.from_concept, `formats[${i}].from_concept`);
      ({ data: concept } = await supabase.from('creative_concepts').select('id, code, title, premise, format, channels').eq('id', cid).single());
    }
    const extra = concept ? [{ type: 'concept', id: concept.id, note: `our ${concept.code}` }] : [];
    if (f.evidence !== undefined || extra.length) patch.evidence = [...(f.evidence !== undefined ? evidence(f.evidence, false) : []), ...extra];

    let row: any;
    if (existingId) {
      if (f.add_evidence !== undefined || (extra.length && f.evidence === undefined)) {
        const { data: cur } = await supabase.from('creative_formats').select('evidence').eq('id', existingId).single();
        const base = f.evidence !== undefined ? (patch.evidence as any[]) : [...(cur?.evidence ?? []), ...extra];
        patch.evidence = [...base, ...(f.add_evidence !== undefined ? evidence(f.add_evidence, true) : [])].slice(0, 40);
      }
      if (!Object.keys(patch).length) throw new CreativeError(`formats[${i}] has nothing to change`);
      const { data, error } = await supabase.from('creative_formats').update(patch).eq('id', existingId).select(FORMAT_SELECT).single();
      if (error) throw new CreativeError(error.message, 500);
      row = { ...data, created: false };
    } else {
      if (concept) {
        patch.name ??= concept.title;
        patch.medium ??= concept.format;
        if (!(patch.channels as string[] | undefined)?.length) patch.channels = concept.channels ?? [];
      }
      for (const k of ['name', 'mechanic']) if (!patch[k]) throw new CreativeError(`formats[${i}].${k} is required for a new format${k === 'mechanic' ? ' (one sentence: the rule that makes every episode work, whatever the message)' : ''}`);
      if (!(patch.evidence as any[] | undefined)?.length) throw new CreativeError(`formats[${i}].evidence is required: where it was seen working (research_content, competitor_ad, url) or from_concept for our own winner. A format nobody proved is just an idea.`);
      const code = `F-${pad(await nextNumber(supabase, orgId, 'format'), 3)}`;
      const { data, error } = await supabase.from('creative_formats')
        .insert({ organization_id: orgId, code, kind: 'template', status: concept ? 'trial' : 'spotted', created_by_label: actor.label, ...patch })
        .select(FORMAT_SELECT).single();
      if (error) throw new CreativeError(error.message, 500);
      row = { ...data, created: true };
    }
    if (concept) await supabase.from('creative_concepts').update({ format_id: row.id }).eq('id', concept.id).is('format_id', null);
    out.push(row);
  }
  return { formats: out, app_url: boardUrl('formats') };
}

/**
 * Per-format scoreboard from the per-brief result rows: how many angles it carried,
 * the organic hit rate (briefs with lift ≥ 1.5 / briefs with confident-enough results),
 * lift per episode in order, fatigue, and paid totals (spend, weighted hook rate).
 */
async function formatScoreboard(supabase: SupabaseClient, orgId: string, formatIds: string[]) {
  const board = new Map<string, any>();
  if (!formatIds.length) return board;
  const { data: concepts } = await supabase.from('creative_concepts').select('id, angle_id, format_id').eq('organization_id', orgId).in('format_id', formatIds);
  const conceptFormat = new Map<string, string>((concepts ?? []).map((c: any) => [c.id, c.format_id]));
  const conceptIds = [...conceptFormat.keys()];
  const { data: briefs } = conceptIds.length
    ? await supabase.from('creative_briefs').select('id, code, concept_id, status, created_at').eq('organization_id', orgId).in('concept_id', conceptIds).order('created_at')
    : { data: [] as any[] };
  const [organic, paid] = (briefs ?? []).length ? await Promise.all([
    supabase.rpc('get_creative_performance', { p_org: orgId, p_group_by: 'brief', p_since: new Date(Date.now() - 365 * 86400_000).toISOString(), p_min_posts: 1, p_min_impressions: 0 }),
    supabase.rpc('get_creative_paid_performance', { p_org: orgId, p_group_by: 'brief', p_since: new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10), p_min_impressions: 0 }),
  ]) : [{ data: [] }, { data: [] }];
  const org = new Map<string, any>(((organic as any).data ?? []).map((r: any) => [r.group_id, r]));
  const pd = new Map<string, any>(((paid as any).data ?? []).map((r: any) => [r.group_id, r]));

  for (const id of formatIds) {
    const cs = (concepts ?? []).filter((c: any) => c.format_id === id);
    const bs = (briefs ?? []).filter((b: any) => conceptFormat.get(b.concept_id) === id && b.status !== 'killed');
    const withOrganic = bs.filter((b: any) => org.get(b.id)?.avg_lift != null);
    const lifts = withOrganic.map((b: any) => Number(org.get(b.id).avg_lift));
    const hits = lifts.filter((l) => l >= HIT_LIFT).length;
    const paidRows = bs.map((b: any) => pd.get(b.id)).filter(Boolean);
    const imp = paidRows.reduce((s: number, r: any) => s + Number(r.impressions ?? 0), 0);
    const v3 = paidRows.reduce((s: number, r: any) => s + Number(r.video_3s_views ?? 0), 0);
    board.set(id, {
      angles: new Set(cs.map((c: any) => c.angle_id)).size,
      concepts: cs.length,
      briefs: bs.length,
      organic: withOrganic.length ? {
        briefs_with_results: withOrganic.length, posts: withOrganic.reduce((s: number, b: any) => s + Number(org.get(b.id).posts ?? 0), 0),
        hits, hit_rate: Math.round((hits / withOrganic.length) * 100), avg_lift: Math.round((lifts.reduce((s, x) => s + x, 0) / lifts.length) * 100) / 100,
        episodes: withOrganic.map((b: any, n: number) => ({ brief: b.code, lift: lifts[n] })),
        ...formatTrend(lifts),
      } : null,
      paid: paidRows.length ? {
        ads: paidRows.reduce((s: number, r: any) => s + Number(r.ads ?? 0), 0), impressions: imp,
        spend: Math.round(paidRows.reduce((s: number, r: any) => s + Number(r.spend ?? 0), 0) * 100) / 100,
        hook_rate: imp ? Math.round((v3 / imp) * 10000) / 100 : null,
        currency: paidRows.find((r: any) => r.currency)?.currency ?? null,
      } : null,
    });
  }
  return board;
}

export async function listFormats(supabase: SupabaseClient, orgId: string, opts: { status?: unknown; kind?: unknown } = {}) {
  let q = supabase.from('creative_formats').select(FORMAT_SELECT).eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100);
  q = opts.status ? q.in('status', String(opts.status).split(',')) : q.neq('status', 'retired');
  if (opts.kind) q = q.eq('kind', oneOf(opts.kind, 'kind', FORMAT_KINDS));
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const rows = (data ?? []) as any[];
  const charIds = [...new Set(rows.flatMap((f) => f.character_ids ?? []))];
  const bpIds = [...new Set(rows.map((f) => f.blueprint_id).filter(Boolean))];
  const [score, chars, bps] = await Promise.all([
    formatScoreboard(supabase, orgId, rows.map((f) => f.id)),
    charIds.length ? supabase.from('library_characters').select('id, name').in('id', charIds) : Promise.resolve({ data: [] as any[] }),
    bpIds.length ? supabase.from('blueprints').select('id, name').in('id', bpIds) : Promise.resolve({ data: [] as any[] }),
  ]);
  const charName = new Map<string, string>(((chars as any).data ?? []).map((c: any) => [c.id, c.name]));
  const bpName = new Map<string, string>(((bps as any).data ?? []).map((b: any) => [b.id, b.name]));
  return {
    formats: rows.map((f) => ({
      ...f,
      cast: (f.character_ids ?? []).map((id: string) => ({ id, name: charName.get(id) ?? null })),
      blueprint: f.blueprint_id ? { id: f.blueprint_id, name: bpName.get(f.blueprint_id) ?? null } : null,
      scoreboard: score.get(f.id) ?? null,
    })),
    how_to_read: `A format is a reusable vehicle; each concept made with it is an episode. hit_rate = briefs whose posts got ${HIT_LIFT}x+ the account's usual engagement / briefs with results. trend compares the last 3 episodes with the earlier ones: "worn" (under 1.0x or down 40%+) means retire it or change the twist. Move a format to proven after 2+ hits on different angles.`,
    app_url: boardUrl('formats'),
  };
}
