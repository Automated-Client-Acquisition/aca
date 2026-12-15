/**
 * The strategist's ideas, generated in ACA (the org's own OpenRouter key).
 *
 *   angles    N new angles from the workspace's material, each with evidence, 3-5 hooks
 *             and 2-3 concepts. Optional focus ("agency owners who burned domains").
 *   hooks     more hooks for one angle, across hook types it doesn't have yet.
 *   concepts  more concepts (producible creative ideas) for one angle.
 *   brief     a full draft brief (beats, proof, CTA) from a concept + hook + platform.
 *   formats   spot reusable formats (a recurring cast, a series, a template, a trend
 *             mechanic) in outlier posts, competitors' long-running ads and our winners.
 *             Kept only with proof: 2+ unrelated creators, a 90-day competitor ad, or
 *             our own winning concept.
 *   apply     a format × angles → one on-format concept (episode) per angle.
 *
 * Grounding: the model only sees the workspace's real material, each item tagged with a
 * short ref (V12 = a customer quote, T3 = a trending post, P2 = a pulse story, L4 = a
 * learning). Angles must cite refs; an angle with no valid ref is dropped, so the
 * "evidence required" rule holds for generated angles too. Everything lands as an idea
 * or a draft: nothing is approved or launched.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey, llmChatCompletion } from './llm-client.ts';
import { resolveApiKey } from './resolve-api-key.ts';
import { normalizeDashes } from './sanitize-ai-output.ts';
import { getContext, type Actor } from './workspace-context.ts';
import {
  VOC_KINDS, addVoc, listVocSources, markMined, markReviewsMinedById, unminedReviews,
  ANGLE_KINDS, AWARENESS, CHANNELS, CreativeError, FORMATS, HOOK_TYPES, MODALITIES, OBJECTIVES, PAID_PLATFORMS, PLATFORMS,
  FORMAT_KINDS, HIT_LIFT,
  createBriefs, listPulseStories, listTrending, upsertAngles, upsertConcepts, upsertFormats, upsertHooks,
} from './creative-strategy.ts';

export const GENERATE_MODEL = 'anthropic/claude-sonnet-5.5';
export const GENERATE_MODES = ['angles', 'hooks', 'concepts', 'brief', 'voc', 'formats', 'apply'] as const;

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/** The first JSON object in a model reply (tolerates code fences and chatter). */
export function parseJsonObject(text: string): any {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* fall through */ }
  const s = t.indexOf('{');
  const e = t.lastIndexOf('}');
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch { /* fall through */ } }
  return null;
}

/** A value from a vocabulary, or the fallback when the model drifts. */
export function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const v = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export const clean = (v: unknown, max: number) => normalizeDashes(String(v ?? '').trim()).slice(0, max);

export interface RefMap { [ref: string]: { type: 'voc' | 'research_content' | 'pulse_story' | 'log' | 'competitor_ad' | 'concept'; id: string; author?: string; days?: number; url?: string; title?: string } }

/** Model citations ("V12", {ref:"T3", note}) → stored evidence; unknown refs are dropped. */
export function mapEvidence(cites: unknown, refs: RefMap): Array<{ type: string; id: string; note?: string }> {
  if (!Array.isArray(cites)) return [];
  const out: Array<{ type: string; id: string; note?: string }> = [];
  for (const c of cites) {
    const ref = String(typeof c === 'string' ? c : c?.ref ?? '').trim().toUpperCase().replace(/[[\]]/g, '');
    const hit = refs[ref];
    if (!hit || out.some((o) => o.id === hit.id)) continue;
    const note = typeof c === 'object' && c?.note ? clean(c.note, 280) : undefined;
    out.push({ type: hit.type, id: hit.id, ...(note ? { note } : {}) });
  }
  return out;
}

/**
 * A spotted format needs proof it is a format and not one lucky post: the mechanic
 * winning for 2+ different creators, a competitor ad paid for 90+ days, or one of our
 * own concepts that hit.
 */
export function formatProven(ev: Array<{ type: string; id: string }>, refs: RefMap): boolean {
  const byId = new Map(Object.values(refs).map((r) => [r.id, r]));
  const authors = new Set(ev.filter((e) => e.type === 'research_content').map((e) => (byId.get(e.id)?.author ?? e.id).toLowerCase()));
  if (authors.size >= 2) return true;
  if (ev.some((e) => e.type === 'competitor_ad' && (byId.get(e.id)?.days ?? 0) >= 90)) return true;
  return ev.some((e) => e.type === 'concept');
}

const norm = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u201c\u201d"'`]/g, '').replace(/[\s\u00a0]+/g, ' ').replace(/[.,!?;:…]+$/g, '').trim();

/** A pulled quote must appear word for word in its source (case, quote marks and spacing aside). */
export function isVerbatim(quote: string, source: string): boolean {
  const q = norm(quote);
  return q.length >= 8 && norm(source).includes(q);
}

// ---------------------------------------------------------------------------
// Workspace material
// ---------------------------------------------------------------------------

interface Material { text: string; refs: RefMap; icps: Array<{ id: string; name: string }>; products: Array<{ id: string; name: string }>; formats: Set<string> }

export async function loadMaterial(supabase: SupabaseClient, orgId: string, focusAngleId?: string | null): Promise<Material> {
  const [ctx, voc, trending, pulse, angles, learnings, icps, products] = await Promise.all([
    getContext(supabase, orgId, { log_limit: 0 }).catch(() => null),
    supabase.from('voc_snippets').select('id, quote, kind, icp_id').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(150),
    listTrending(supabase, orgId, { days: 60, min_ratio: 2, limit: 15 }).catch(() => ({ posts: [] })),
    listPulseStories(supabase, orgId, { days: 14, limit: 8 }).catch(() => ({ stories: [] as any[] })),
    supabase.from('creative_angles').select('id, code, name, thesis, kind, status').eq('organization_id', orgId).neq('status', 'retired').order('updated_at', { ascending: false }).limit(40),
    supabase.from('workspace_log').select('id, summary').eq('organization_id', orgId).eq('kind', 'learning').order('created_at', { ascending: false }).limit(12),
    supabase.from('library_icps').select('id, name, summary, pain_points, desires, objections').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(8),
    supabase.from('library_products').select('id, name, description, price, currency, key_benefits').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(8),
  ]);
  const { data: formats } = await supabase.from('creative_formats').select('code, name, kind, mechanic, rules, medium, status')
    .eq('organization_id', orgId).in('status', ['spotted', 'trial', 'proven']).order('created_at').limit(20);
  const { data: compAds } = await supabase.from('competitor_ads')
    .select('id, page_name, body, title, display_format, started_at, ended_at, is_active')
    .eq('organization_id', orgId).not('started_at', 'is', null).order('started_at', { ascending: true }).limit(60);
  const refs: RefMap = {};
  const lines: string[] = [];

  const sections = (ctx?.sections ?? []).filter((s: any) => s.content?.trim());
  if (sections.length) {
    lines.push('## The business (workspace memory)');
    for (const s of sections) lines.push(`### ${s.title}\n${String(s.content).slice(0, 1500)}`);
  }
  const brandVoices = ctx?.brand_kit.brand_voices ?? [];
  const voice = brandVoices.find((item) => item.default) ?? (brandVoices.length === 1 ? brandVoices[0] : null);
  if (voice) {
    const { data } = await supabase.from('library_brand_voices').select('name, description, tone, style_guidelines')
      .eq('organization_id', orgId).eq('id', voice.id).maybeSingle();
    if (data) {
      lines.push(`\n## Brand voice: ${data.name}`);
      for (const field of [data.description, data.tone, data.style_guidelines]) {
        if (field) lines.push(clean(typeof field === 'string' ? field : JSON.stringify(field), 1500));
      }
    }
  }
  if ((icps.data ?? []).length) {
    lines.push('\n## ICPs');
    for (const i of icps.data as any[]) {
      lines.push(`- ${i.name}: ${i.summary ?? ''}${i.pain_points?.length ? ` | pains: ${i.pain_points.slice(0, 6).join('; ')}` : ''}${i.desires?.length ? ` | desires: ${i.desires.slice(0, 5).join('; ')}` : ''}${i.objections?.length ? ` | objections: ${i.objections.slice(0, 5).join('; ')}` : ''}`);
    }
  }
  if ((products.data ?? []).length) {
    lines.push('\n## Products');
    for (const p of products.data as any[]) lines.push(`- ${p.name}${p.price ? ` (${p.price} ${p.currency ?? ''})` : ''}: ${String(p.description ?? '').slice(0, 300)}${p.key_benefits?.length ? ` | benefits: ${p.key_benefits.slice(0, 5).join('; ')}` : ''}`);
  }
  if ((voc.data ?? []).length) {
    lines.push('\n## Customer words (verbatim; cite as V#)');
    (voc.data as any[]).forEach((v, n) => { refs[`V${n + 1}`] = { type: 'voc', id: v.id }; lines.push(`V${n + 1} [${v.kind}] "${String(v.quote).slice(0, 400)}"`); });
  }
  const posts: Array<{ id: string; ratio: number; platform: string; title: string | null; url?: string; formula?: string; hook_type?: string }> = trending.posts ?? [];
  if (posts.length) {
    lines.push('\n## Outlier posts in the niche (ratio = times the author\'s usual; cite as T#)');
    posts.forEach((p, n: number) => { refs[`T${n + 1}`] = { type: 'research_content', id: p.id, url: p.url, title: clean(p.title, 200) }; lines.push(`T${n + 1} ${p.ratio.toFixed?.(1) ?? p.ratio}x ${p.platform}: ${String(p.title ?? '').slice(0, 200)}${p.formula ? ` | formula: ${String(p.formula).slice(0, 200)}` : ''}${p.hook_type ? ` | hook: ${p.hook_type}` : ''}`); });
  }
  const stories = (pulse as any).stories ?? [];
  if (stories.length) {
    lines.push('\n## What the niche is talking about this fortnight (cite as P#)');
    stories.forEach((s: any, n: number) => { refs[`P${n + 1}`] = { type: 'pulse_story', id: s.id }; lines.push(`P${n + 1} ${s.headline}: ${String(s.summary ?? '').slice(0, 240)}${s.angle ? ` | suggested angle: ${s.angle}` : ''}`); });
  }
  const longRunning = ((compAds ?? []) as any[])
    .map((a) => ({ ...a, days: Math.floor(((a.is_active === false && a.ended_at ? new Date(a.ended_at).getTime() : Date.now()) - new Date(a.started_at).getTime()) / 86400_000) }))
    .filter((a) => a.days >= 30 && (a.body || a.title))
    .sort((a, b) => b.days - a.days).slice(0, 12);
  if (longRunning.length) {
    lines.push('\n## Competitor ads that kept running (duration is a research signal; performance is unknown; cite as C#)');
    longRunning.forEach((a, n) => { refs[`C${n + 1}`] = { type: 'competitor_ad', id: a.id }; lines.push(`C${n + 1} ${a.page_name ?? 'competitor'}, ${a.days} days${a.is_active ? ', still running' : ''}, ${a.display_format ?? 'ad'}: ${String([a.title, a.body].filter(Boolean).join(' | ')).slice(0, 300)}`); });
  }
  if ((learnings.data ?? []).length) {
    lines.push('\n## What we learned from past tests (cite as L#; build on winners, avoid losers)');
    (learnings.data as any[]).forEach((l, n) => { refs[`L${n + 1}`] = { type: 'log', id: l.id }; lines.push(`L${n + 1} ${String(l.summary).slice(0, 300)}`); });
  }
  if ((formats ?? []).length) {
    lines.push('\n## Our reusable formats (a concept can be an episode of one: set creative_format to its code; proven ones first)');
    for (const f of [...(formats as any[])].sort((a, b) => Number(b.status === 'proven') - Number(a.status === 'proven'))) {
      lines.push(`${f.code} [${f.kind}, ${f.status}${f.medium ? `, ${f.medium}` : ''}] ${f.name}: ${f.mechanic}${f.rules ? ` | rules: ${String(f.rules).slice(0, 300)}` : ''}`);
    }
  }
  if ((angles.data ?? []).length) {
    lines.push('\n## Angles we already have (do not repeat them; a new angle must be meaningfully different)');
    for (const a of angles.data as any[]) lines.push(`${a.code} [${a.status}${a.id === focusAngleId ? ', THIS ONE' : ''}] ${a.name}: ${String(a.thesis).slice(0, 200)}`);
  }
  return {
    text: lines.join('\n'),
    refs,
    icps: ((icps.data ?? []) as any[]).map((i) => ({ id: i.id, name: i.name })),
    products: ((products.data ?? []) as any[]).map((p) => ({ id: p.id, name: p.name })),
    formats: new Set(((formats ?? []) as any[]).map((f) => f.code)),
  };
}

// ---------------------------------------------------------------------------
// The model call
// ---------------------------------------------------------------------------

const SYSTEM = `You are a senior creative strategist for paid ads and organic social, trained in direct response (Schwartz awareness levels, Ogilvy, modern UGC performance creative).

How you work:
- Start from what buyers actually say. Reuse their exact words in angles and hooks.
- An angle is WHY someone would care (a pain, desire, objection flipped, us vs them, proof, story, contrarian take, newsjack, or the mechanism). One angle = one idea.
- A hook is the first line, the first 3 seconds or the headline. Vary hook types. Hooks must be specific and concrete, never generic ("Struggling with X?" is banned).
- A concept is what the post or ad actually IS, producible this week: who is on screen or on the slide, what happens, what we see in the first 3 seconds. Not a theme.
- Never invent numbers, results, customers or claims. A stat hook uses a number that appears in the material, or it is not a stat hook.
- Adapt organically to the platform, objective and production format. Paid concepts need an immediate hook, credible proof when available, and a clear call to action.
- Plain words. No em dashes, no hashtags, no "game-changer", "unlock", "leverage", "in today's world".
- Reply with one JSON object only.`;

export async function openRouterKey(supabase: SupabaseClient, orgId: string): Promise<string> {
  const key = await resolveApiKey(supabase, orgId, 'openrouter');
  if (!key) throw new CreativeError('Generating ideas uses your OpenRouter key. Add one in Settings → Integrations (or ask your own Claude through the queue instead).', 402);
  return decryptApiKey(key.key_encrypted);
}

export function friendly(e: unknown): CreativeError {
  const m = e instanceof Error ? e.message : String(e);
  if (/402|credits/i.test(m)) return new CreativeError('Your OpenRouter balance is too low. Top it up and try again.', 402);
  if (/401|invalid.*key/i.test(m)) return new CreativeError('OpenRouter rejected the API key. Update it in Settings → Integrations.', 401);
  if (/timeout|abort/i.test(m)) return new CreativeError('The strategist took too long. Ask for fewer angles at a time.', 504);
  return new CreativeError(`The strategist could not finish: ${m.slice(0, 200)}`, 502);
}

export async function ask(supabase: SupabaseClient, orgId: string, user: string, maxTokens: number): Promise<any> {
  const apiKey = await openRouterKey(supabase, orgId);
  let content: string;
  try {
    const r = await llmChatCompletion({
      model: GENERATE_MODEL,
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
      temperature: 0.9, max_tokens: maxTokens, openRouterApiKey: apiKey, timeoutMs: 135_000,
      response_format: { type: 'json_object' },
    });
    content = r.content;
  } catch (e) {
    console.error('[creative.ask] model call failed:', e instanceof Error ? e.message : e);
    throw friendly(e);
  }
  const parsed = parseJsonObject(content);
  if (!parsed) console.error(`[creative.ask] unreadable reply: ${content?.length ?? 0} chars of max ${maxTokens} tokens, ends "${String(content ?? '').slice(-160)}"`);
  if (!parsed) throw new CreativeError('The strategist replied in a shape we could not read. Try again.', 502);
  return parsed;
}

const HOOK_SPEC = `{"text": "the hook, max 20 words", "type": "${HOOK_TYPES.join('|')}", "modality": "${MODALITIES.join('|')}"}`;
const CONCEPT_SPEC = `{"title": "short name", "creative_format": "F-001 when it is an episode of one of our formats, else null", "format": "${FORMATS.join('|')}", "channels": ["organic"|"paid"], "premise": "what happens, beat by beat in 2-4 sentences", "visual": "what we see in the first 3 seconds and on screen", "why": "why this works for this angle, in one sentence"}`;

async function angleRow(supabase: SupabaseClient, orgId: string, ref: unknown) {
  const v = String(ref ?? '').trim();
  if (!v) throw new CreativeError('angle (id or code like "A-003") is required');
  const q = supabase.from('creative_angles').select('id, code, name, thesis, kind, awareness, channels').eq('organization_id', orgId);
  const { data } = await (/^[0-9a-f-]{36}$/i.test(v) ? q.eq('id', v) : q.eq('code', v.toUpperCase())).maybeSingle();
  if (!data) throw new CreativeError(`angle "${v}" not found in this workspace`, 404);
  return data as any;
}

// ---------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------

export async function generate(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, actor: Actor) {
  const mode = pick(input.mode, GENERATE_MODES, 'angles');
  const by: Actor = { ...actor, label: `Strategist (${actor.label})` };
  const focus = input.focus ? clean(input.focus, 600) : '';

  if (mode === 'angles') {
    const count = Math.min(Math.max(Number(input.count) || 3, 1), 6);
    const m = await loadMaterial(supabase, orgId);
    if (!Object.keys(m.refs).length) {
      throw new CreativeError('There is nothing to build angles from yet: no customer quotes, trending posts or learnings. Mine your replies first (or add quotes from calls and reviews).', 409);
    }
    const out = await ask(supabase, orgId, `${m.text}

## Task
Propose ${count} new angles${focus ? ` with this focus: "${focus}"` : ''}. Each angle needs:
- evidence: 1-4 refs from the material above (V#, T#, P#, C#, L#) that show it is real. No ref, no angle.
- 4 hooks across at least 3 different hook types.
- 2 concepts (one organic, one paid when the angle suits paid).
${m.icps.length ? `- icp: one of ${m.icps.map((i) => `"${i.name}"`).join(', ')} (or null)` : ''}
${m.products.length ? `- product: one of ${m.products.map((p) => `"${p.name}"`).join(', ')} (or null)` : ''}

Return {"summary": "one sentence on the set and why", "angles": [{"name": "max 8 words", "thesis": "one or two sentences: who, what they feel, what we say", "kind": "${ANGLE_KINDS.join('|')}", "awareness": "${AWARENESS.join('|')}", "channels": ["organic","paid"], "icp": "name or null", "product": "name or null", "evidence": [{"ref": "V3", "note": "what it shows"}], "hooks": [${HOOK_SPEC}], "concepts": [${CONCEPT_SPEC}]}]}`, 9000);

    const created: any[] = [];
    let dropped = 0;
    for (const a of (Array.isArray(out.angles) ? out.angles : []).slice(0, count)) {
      const ev = mapEvidence(a?.evidence, m.refs);
      if (!ev.length || !a?.name || !a?.thesis) { dropped++; continue; }
      const icp = m.icps.find((i) => i.name.toLowerCase() === String(a.icp ?? '').toLowerCase());
      const product = m.products.find((p) => p.name.toLowerCase() === String(a.product ?? '').toLowerCase());
      const channels = (Array.isArray(a.channels) ? a.channels : []).map((c: unknown) => pick(c, CHANNELS, 'organic'));
      const { angles } = await upsertAngles(supabase, orgId, { angles: [{
        name: clean(a.name, 120), thesis: clean(a.thesis, 600),
        kind: pick(a.kind, ANGLE_KINDS, 'pain'), awareness: pick(a.awareness, AWARENESS, 'problem'),
        channels: channels.length ? [...new Set(channels)] : ['organic', 'paid'],
        icp_id: icp?.id ?? null, product_id: product?.id ?? null, evidence: ev, status: 'hypothesis',
      }] }, by);
      const angle = angles[0];
      const hooks = (Array.isArray(a.hooks) ? a.hooks : []).filter((h: any) => h?.text).slice(0, 5).map((h: any) => ({
        angle: angle.code, text: clean(h.text, 400), hook_type: pick(h.type ?? h.hook_type, HOOK_TYPES, 'callout'), modality: pick(h.modality, MODALITIES, 'caption'),
      }));
      const concepts = (Array.isArray(a.concepts) ? a.concepts : []).filter((c: any) => c?.title && c?.premise).slice(0, 3).map((c: any) => conceptInput(angle.code, c, m.formats));
      const h = hooks.length ? await upsertHooks(supabase, orgId, { hooks }, by) : { hooks: [] };
      const c = concepts.length ? await upsertConcepts(supabase, orgId, { concepts }, by) : { concepts: [] };
      created.push({ code: angle.code, name: angle.name, hooks: h.hooks.length, concepts: c.concepts.length });
    }
    if (!created.length) throw new CreativeError('The strategist could not ground any angle in your material this time. Add more customer quotes, or try a different focus.', 422);
    return {
      mode, summary: out.summary ? clean(out.summary, 400) : null, angles: created,
      dropped_without_evidence: dropped || undefined,
      next_step: 'They are ideas (hypothesis) until you brief them. Open an angle to turn a concept and a hook into a brief.',
    };
  }

  if (mode === 'voc') return await pullQuotes(supabase, orgId, by);
  if (mode === 'formats') return await spotFormats(supabase, orgId, input, by);
  if (mode === 'apply') return await applyFormat(supabase, orgId, input, by);

  const angle = await angleRow(supabase, orgId, input.angle ?? input.angle_id);
  const m = await loadMaterial(supabase, orgId, angle.id);
  const [{ data: hooks }, { data: concepts }] = await Promise.all([
    supabase.from('creative_hooks').select('code, text, hook_type, status').eq('angle_id', angle.id).neq('status', 'retired'),
    supabase.from('creative_concepts').select('id, code, title, format, premise, visual, channels, status').eq('angle_id', angle.id).neq('status', 'retired'),
  ]);
  const angleBlock = `## The angle (${angle.code})
${angle.name}: ${angle.thesis}
kind: ${angle.kind}, awareness: ${angle.awareness}, channels: ${(angle.channels ?? []).join(', ')}
Hooks so far:\n${(hooks ?? []).map((h: any) => `- ${h.code} [${h.hook_type}${h.status !== 'hypothesis' ? `, ${h.status}` : ''}] ${h.text}`).join('\n') || '(none)'}
Concepts so far:\n${(concepts ?? []).map((c: any) => `- ${c.code} [${c.format}] ${c.title}: ${c.premise}`).join('\n') || '(none)'}`;

  if (mode === 'hooks') {
    const count = Math.min(Math.max(Number(input.count) || 5, 1), 10);
    const out = await ask(supabase, orgId, `${m.text}\n\n${angleBlock}\n\n## Task\nWrite ${count} new hooks for this angle${focus ? ` (${focus})` : ''}. Different from the existing ones, mostly in hook types it doesn't have yet. Use the customers' own words where they fit.\nReturn {"hooks": [${HOOK_SPEC}]}`, 2500);
    const items = (Array.isArray(out.hooks) ? out.hooks : []).filter((h: any) => h?.text).slice(0, count).map((h: any) => ({
      angle: angle.code, text: clean(h.text, 400), hook_type: pick(h.type ?? h.hook_type, HOOK_TYPES, 'callout'), modality: pick(h.modality, MODALITIES, 'caption'),
    }));
    if (!items.length) throw new CreativeError('No hooks came back. Try again.', 502);
    return { mode, angle: angle.code, ...(await upsertHooks(supabase, orgId, { hooks: items }, by)) };
  }

  if (mode === 'concepts') {
    const count = Math.min(Math.max(Number(input.count) || 3, 1), 6);
    const out = await ask(supabase, orgId, `${m.text}\n\n${angleBlock}\n\n## Task\nWrite ${count} new concepts for this angle${focus ? ` (${focus})` : ''}: producible ideas, different from the existing ones and from each other in format. Borrow the structure of an outlier post (T#) when one fits, never its content.\nReturn {"concepts": [${CONCEPT_SPEC}]}`, 3500);
    const items = (Array.isArray(out.concepts) ? out.concepts : []).filter((c: any) => c?.title && c?.premise).slice(0, count).map((c: any) => conceptInput(angle.code, c, m.formats));
    if (!items.length) throw new CreativeError('No concepts came back. Try again.', 502);
    return { mode, angle: angle.code, ...(await upsertConcepts(supabase, orgId, { concepts: items }, by)) };
  }

  // brief: concept + hook + platform → a full draft brief
  const concept = (concepts ?? []).find((c: any) => c.code === String(input.concept ?? '').toUpperCase() || c.id === input.concept);
  if (!concept) throw new CreativeError('concept (code like "A-003-C1") of this angle is required');
  const hook = (hooks ?? []).find((h: any) => h.code === String(input.hook ?? '').toUpperCase());
  const channel = pick(input.channel, CHANNELS, (concept.channels ?? []).includes('paid') && !(concept.channels ?? []).includes('organic') ? 'paid' : 'organic');
  const platform = pick(input.platform, PLATFORMS, channel === 'paid' ? 'meta_ads' : 'linkedin');
  if ((channel === 'paid') !== PAID_PLATFORMS.includes(platform)) throw new CreativeError(`A ${channel} brief needs ${channel === 'paid' ? 'an ad platform' : 'a social platform'}, not ${platform}`);
  const out = await ask(supabase, orgId, `${m.text}\n\n${angleBlock}\n\n## Task
Write the production brief for concept ${concept.code} ("${concept.title}": ${concept.premise}${concept.visual ? ` Visual: ${concept.visual}` : ''}) as a ${channel} ${platform} ${concept.format ?? ''} piece${hook ? `, opening on hook ${hook.code}: "${hook.text}"` : ''}.
Beats are second marks for video ("0-3s") or slide numbers for carousels and documents. The first beat delivers the hook. Proof must come from the material, never invented.
Return {"objective": "${OBJECTIVES.join('|')}", "audience_note": "who exactly, one sentence", "beats": [{"t": "0-3s", "says": "what is said or written", "shows": "what we see"}], "proof": "the proof point and where it comes from", "cta": "${channel === 'paid' ? 'one direct call to action' : 'a native ending: a question or a save prompt, no link'}", "notes": "production notes: who films, props, length"}`, 3500);
  const { briefs } = await createBriefs(supabase, orgId, { briefs: [{
    angle: angle.code, hook: hook?.code, concept: concept.code, channel, platform,
    format: pick(concept.format, FORMATS, channel === 'paid' ? 'ugc' : 'text_post'),
    objective: pick(out.objective, OBJECTIVES, channel === 'paid' ? 'leads' : 'engagement'),
    audience_note: out.audience_note ? clean(out.audience_note, 1000) : undefined,
    beats: (Array.isArray(out.beats) ? out.beats : []).slice(0, 12).map((b: any) => ({ t: clean(b?.t, 20), says: clean(b?.says, 600), shows: clean(b?.shows, 400) })),
    proof: out.proof ? clean(out.proof, 1000) : undefined,
    cta: out.cta ? clean(out.cta, 300) : undefined,
    notes: out.notes ? clean(out.notes, 2000) : undefined,
  }] }, by);
  return { mode, brief: briefs[0], next_step: 'A draft: approve it on the Briefs board when it is right.' };
}

function conceptInput(angleCode: string, c: any, formatCodes?: Set<string>) {
  const fmt = String(c.creative_format ?? '').trim().toUpperCase();
  return {
    angle: angleCode,
    ...(fmt && formatCodes?.has(fmt) ? { creative_format: fmt } : {}), title: clean(c.title, 160), premise: clean(c.premise, 1500),
    visual: c.visual ? clean(c.visual, 1000) : undefined, why: c.why ? clean(c.why, 600) : undefined,
    format: pick(c.format, FORMATS, 'short_video'),
    channels: (Array.isArray(c.channels) && c.channels.length ? [...new Set(c.channels.map((x: unknown) => pick(x, CHANNELS, 'organic')))] : ['organic']),
  };
}

/**
 * Pull verbatim customer quotes from scraped reviews and new inbound replies. A quote is
 * kept only when it appears word for word in its source, so nothing paraphrased or
 * invented reaches voice of customer.
 */
async function pullQuotes(supabase: SupabaseClient, orgId: string, by: Actor) {
  const [reviews, src] = await Promise.all([
    unminedReviews(supabase, orgId, 40),
    listVocSources(supabase, orgId, { limit: 40 }),
  ]);
  const messages = src.messages;
  if (!reviews.length && !messages.length) throw new CreativeError('No new reviews or replies to pull quotes from. Scrape reviews first, or wait for replies.', 409);
  const sources = new Map<string, { text: string; kind: 'review' | 'inbox'; id: string; whose?: string }>();
  const lines: string[] = [];
  reviews.forEach((r, n) => {
    sources.set(`R${n + 1}`, { text: r.text, kind: 'review', id: r.review_id, whose: r.whose });
    lines.push(`R${n + 1} [${r.whose === 'own' ? 'our' : `${r.about ?? 'competitor'}'s`} ${r.platform} review, ${r.rating ?? '?'} stars${r.switched_from ? `, switched from ${r.switched_from}` : ''}] ${r.text}`);
  });
  messages.forEach((m, n) => {
    sources.set(`M${n + 1}`, { text: m.text, kind: 'inbox', id: m.message_id });
    lines.push(`M${n + 1} [reply on ${m.channel ?? 'inbox'}] ${m.text}`);
  });
  const out = await ask(supabase, orgId, `## Customer words to mine
${lines.join('\n')}

## Task
Pull the strongest verbatim quotes: the customer's exact words, copied character for character (you may cut a sentence short, never reword). Keep ones that show a pain, desire, objection, trigger, phrase buyers use, proof, or an alternative they tried. Competitors' low-star reviews are objections and alternatives; our own high-star reviews are proof. Skip pleasantries, vague praise and anything naming a private person. Usually 0-3 per source.
Return {"quotes": [{"ref": "R3", "quote": "exact words", "kind": "${VOC_KINDS.join('|')}"}]}`, 5000);

  const keep: any[] = [];
  let rejected = 0;
  for (const q of Array.isArray(out.quotes) ? out.quotes : []) {
    const s = sources.get(String(q?.ref ?? '').toUpperCase());
    const quote = String(q?.quote ?? '').trim().replace(/^["“]|["”]$/g, '');
    if (!s || !quote || !isVerbatim(quote, s.text)) { rejected++; continue; }
    keep.push({
      quote: quote.slice(0, 1000), kind: pick(q.kind, VOC_KINDS, 'phrase'), source: s.kind,
      source_ref: s.kind === 'review' ? { review_id: s.id, whose: s.whose } : { message_id: s.id, mined_until: src.mined_until },
    });
  }
  const added = keep.length ? await addVoc(supabase, orgId, { snippets: keep }, by) : { added: 0 };
  await markReviewsMinedById(supabase, orgId, reviews.map((r) => r.review_id));
  if (messages.length) await markMined(supabase, orgId, src.mined_until);
  return {
    mode: 'voc', read: { reviews: reviews.length, replies: messages.length },
    ...added, rejected_not_verbatim: rejected || undefined,
    next_step: 'New quotes are on the Voice tab. Generate angles from them next.',
  };
}

// ---------------------------------------------------------------------------
// Formats: spot reusable vehicles, then apply them to angles
// ---------------------------------------------------------------------------

const FORMAT_SPEC = `{"name": "short memorable name", "kind": "${FORMAT_KINDS.join('|')}", "mechanic": "one sentence: the rule that makes every episode work whatever the message", "rules": "3-5 short rules that keep an episode on-format (recurring elements, structure, length, what never changes)", "example": "one episode of it for OUR business, concrete", "medium": "${FORMATS.join('|')}", "channels": ["organic"|"paid"], "evidence": [{"ref": "T3", "note": "how it shows the mechanic"}], "cast": ["K1"]}`;

async function libraryCast(supabase: SupabaseClient, orgId: string) {
  const { data } = await supabase.from('library_characters').select('id, name, description, personality').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(20);
  return (data ?? []) as Array<{ id: string; name: string; description: string | null; personality: string | null }>;
}

async function spotFormats(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, by: Actor) {
  const count = Math.min(Math.max(Number(input.count) || 3, 1), 5);
  const focus = input.focus ? clean(input.focus, 600) : '';
  const since = new Date(Date.now() - 365 * 86400_000).toISOString();
  const [trending, { data: compAds }, perf, { data: existing }, cast, { data: icps }, { data: products }] = await Promise.all([
    listTrending(supabase, orgId, { days: 90, min_ratio: 2, limit: 40 }).catch(() => ({ posts: [] as any[] })),
    supabase.from('competitor_ads').select('id, page_name, body, title, display_format, started_at, ended_at, is_active').eq('organization_id', orgId).not('started_at', 'is', null).order('started_at').limit(80),
    supabase.rpc('get_creative_performance', { p_org: orgId, p_group_by: 'brief', p_since: since, p_min_posts: 1, p_min_impressions: 0 }),
    supabase.from('creative_formats').select('code, name, mechanic, status').eq('organization_id', orgId).neq('status', 'retired'),
    libraryCast(supabase, orgId),
    supabase.from('library_icps').select('name, summary').eq('organization_id', orgId).limit(5),
    supabase.from('library_products').select('name, description').eq('organization_id', orgId).limit(5),
  ]);
  const refs: RefMap = {};
  const lines: string[] = [];
  if ((icps ?? []).length || (products ?? []).length) {
    lines.push('## Who we sell to and what');
    for (const i of (icps ?? []) as any[]) lines.push(`- ICP ${i.name}: ${String(i.summary ?? '').slice(0, 200)}`);
    for (const p of (products ?? []) as any[]) lines.push(`- Product ${p.name}: ${String(p.description ?? '').slice(0, 200)}`);
  }
  const posts = (trending as any).posts ?? [];
  if (posts.length) {
    lines.push('\n## Outlier posts (ratio = times that creator\'s usual; cite as T#; a format needs the same mechanic from 2+ different creators)');
    posts.forEach((p: any, n: number) => {
      refs[`T${n + 1}`] = { type: 'research_content', id: p.id, author: String(p.author ?? p.id) };
      lines.push(`T${n + 1} ${Number(p.ratio).toFixed(1)}x ${p.platform} by @${p.author ?? '?'}${p.format ? `, ${p.format}` : ''}${p.hook_type ? `, ${p.hook_type} hook` : ''}: ${String(p.title ?? '').slice(0, 220)}${p.formula ? ` | formula: ${String(p.formula).slice(0, 260)}` : ''}`);
    });
  }
  const ads = ((compAds ?? []) as any[])
    .map((a) => ({ ...a, days: Math.floor(((a.is_active === false && a.ended_at ? new Date(a.ended_at).getTime() : Date.now()) - new Date(a.started_at).getTime()) / 86400_000) }))
    .filter((a) => a.days >= 30 && (a.body || a.title)).sort((a, b) => b.days - a.days).slice(0, 15);
  if (ads.length) {
    lines.push('\n## Competitor ads they kept paying for (cite as C#; 90+ days counts as proof on its own)');
    ads.forEach((a, n) => { refs[`C${n + 1}`] = { type: 'competitor_ad', id: a.id, days: a.days }; lines.push(`C${n + 1} ${a.page_name ?? 'competitor'}, ${a.days} days, ${a.display_format ?? 'ad'}: ${String([a.title, a.body].filter(Boolean).join(' | ')).slice(0, 300)}`); });
  }
  const winners = ((perf as any).data ?? []).filter((r: any) => Number(r.avg_lift) >= HIT_LIFT).map((r: any) => r.group_id);
  if (winners.length) {
    const { data: wb } = await supabase.from('creative_briefs').select('id, code, concept_id').in('id', winners).not('concept_id', 'is', null);
    const cids = [...new Set((wb ?? []).map((b: any) => b.concept_id))];
    const { data: wc } = cids.length ? await supabase.from('creative_concepts').select('id, code, title, premise, format, format_id').in('id', cids).is('format_id', null) : { data: [] };
    if ((wc ?? []).length) {
      lines.push(`\n## Our own concepts that hit (${HIT_LIFT}x+ our usual; cite as W#; a winner we can repeat is a format)`);
      (wc as any[]).forEach((c, n) => { refs[`W${n + 1}`] = { type: 'concept', id: c.id }; lines.push(`W${n + 1} ${c.code} [${c.format}] ${c.title}: ${String(c.premise).slice(0, 260)}`); });
    }
  }
  if (!Object.keys(refs).length) {
    throw new CreativeError('Nothing to spot formats in yet: no outlier posts, competitor ads or winning concepts. Track creators on Ideas → Trending, or scrape a competitor\'s ads on the Research tab.', 409);
  }
  if (cast.length) {
    lines.push('\n## Characters already in our library (cite as K# in cast when one fits a character format)');
    cast.forEach((c, n) => lines.push(`K${n + 1} ${c.name}: ${String(c.description ?? c.personality ?? '').slice(0, 200)}`));
  }
  if ((existing ?? []).length) {
    lines.push('\n## Formats we already have (do not repeat them)');
    for (const f of existing as any[]) lines.push(`${f.code} [${f.status}] ${f.name}: ${f.mechanic}`);
  }

  const out = await ask(supabase, orgId, `${lines.join('\n')}

## Task
Spot up to ${count} reusable FORMATS${focus ? ` (focus: "${focus}")` : ''}. A format is not a topic and not one post: it is a vehicle you can run again and again with a different message each time, like a recurring cast of characters (anthropomorphised objects on a reality show), a named series with episodes, a fixed template structure, or a trend mechanic. Look for the same mechanic winning across DIFFERENT creators, competitor ads paid for months, and our own winners.
Each format needs evidence refs that prove it: 2+ T# from different creators, or a C# that ran 90+ days, or a W#. Unproven candidates: leave them out.
The example must be an episode for OUR business and buyers, not a copy of the source. Borrow the mechanic, never the content.
Return {"summary": "one sentence", "formats": [${FORMAT_SPEC}]}`, 6000);

  const made: any[] = [];
  let dropped = 0;
  for (const f of (Array.isArray(out.formats) ? out.formats : []).slice(0, count)) {
    const ev = mapEvidence(f?.evidence, refs);
    if (!f?.name || !f?.mechanic || !formatProven(ev, refs)) { dropped++; continue; }
    const castIds = (Array.isArray(f.cast) ? f.cast : []).map((k: unknown) => cast[Number(String(k).replace(/\D/g, '')) - 1]?.id).filter(Boolean);
    const winner = ev.find((e) => e.type === 'concept');
    const { formats } = await upsertFormats(supabase, orgId, { formats: [{
      name: clean(f.name, 120), kind: pick(f.kind, FORMAT_KINDS, 'template'), mechanic: clean(f.mechanic, 800),
      rules: f.rules ? clean(f.rules, 2000) : undefined, example: f.example ? clean(f.example, 1000) : undefined,
      medium: pick(f.medium, FORMATS, 'short_video'),
      channels: [...new Set((Array.isArray(f.channels) && f.channels.length ? f.channels : ['organic']).map((c: unknown) => pick(c, CHANNELS, 'organic')))],
      character_ids: castIds.length ? castIds : undefined,
      evidence: ev.filter((e) => e.type !== 'concept'),
      ...(winner ? { from_concept: winner.id } : {}),
    }] }, by);
    made.push({ code: formats[0].code, name: formats[0].name, kind: formats[0].kind, status: formats[0].status });
  }
  if (!made.length) throw new CreativeError('No format had enough proof this time (2+ creators, a 90-day competitor ad or one of our winners). Track more creators or scrape competitor ads, then try again.', 422);
  return { mode: 'formats', summary: out.summary ? clean(out.summary, 400) : null, formats: made, dropped_without_proof: dropped || undefined, next_step: 'Spotted, not proven: apply one to 2-3 angles, brief the episodes and let the scoreboard decide.' };
}

async function applyFormat(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, by: Actor) {
  const ref = String(input.creative_format ?? input.format_id ?? '').trim();
  if (!ref) throw new CreativeError('creative_format (code like "F-001") is required');
  const fq = supabase.from('creative_formats').select('id, code, name, kind, mechanic, rules, example, medium, channels, character_ids, status').eq('organization_id', orgId);
  const { data: fmt } = await (/^[0-9a-f-]{36}$/i.test(ref) ? fq.eq('id', ref) : fq.eq('code', ref.toUpperCase())).maybeSingle();
  if (!fmt) throw new CreativeError(`format "${ref}" not found in this workspace`, 404);
  if (fmt.status === 'retired') throw new CreativeError(`${fmt.code} is retired. Set it back to trial to use it again.`, 409);

  const wanted = (Array.isArray(input.angles) ? input.angles : input.angles ? String(input.angles).split(',') : input.angle ? [input.angle] : []).map((a) => String(a).trim().toUpperCase()).filter(Boolean).slice(0, 5);
  let angles: any[];
  if (wanted.length) {
    const { data } = await supabase.from('creative_angles').select('id, code, name, thesis, kind, awareness, channels').eq('organization_id', orgId).in('code', wanted);
    angles = data ?? [];
    const missing = wanted.filter((w) => !angles.some((a) => a.code === w));
    if (missing.length) throw new CreativeError(`angle not found in this workspace: ${missing.join(', ')}`, 404);
  } else {
    const [{ data: all }, { data: done }] = await Promise.all([
      supabase.from('creative_angles').select('id, code, name, thesis, kind, awareness, channels, status').eq('organization_id', orgId).in('status', ['winner', 'testing', 'hypothesis']).order('updated_at', { ascending: false }).limit(30),
      supabase.from('creative_concepts').select('angle_id').eq('format_id', fmt.id),
    ]);
    const has = new Set((done ?? []).map((c: any) => c.angle_id));
    const rank: Record<string, number> = { winner: 0, testing: 1, hypothesis: 2 };
    angles = ((all ?? []) as any[]).filter((a) => !has.has(a.id)).sort((a, b) => rank[a.status] - rank[b.status]).slice(0, 3);
    if (!angles.length) throw new CreativeError(`Every active angle already has a ${fmt.code} episode. Name angles to make more.`, 409);
  }

  const m = await loadMaterial(supabase, orgId);
  const castRows = (fmt.character_ids ?? []).length
    ? ((await supabase.from('library_characters').select('name, description, personality').in('id', fmt.character_ids)).data ?? []) as any[]
    : [];
  const { data: episodes } = await supabase.from('creative_concepts').select('code, title, premise').eq('format_id', fmt.id).order('created_at', { ascending: false }).limit(6);
  const out = await ask(supabase, orgId, `${m.text}

## The format (${fmt.code}, ${fmt.kind}): ${fmt.name}
Mechanic: ${fmt.mechanic}
${fmt.rules ? `Rules: ${fmt.rules}\n` : ''}${fmt.example ? `Example episode: ${fmt.example}\n` : ''}${castRows.length ? `Cast (same characters every episode): ${castRows.map((c) => `${c.name} (${String(c.description ?? c.personality ?? '').slice(0, 160)})`).join('; ')}\n` : ''}${(episodes ?? []).length ? `Episodes so far (do not repeat them):\n${(episodes as any[]).map((e) => `- ${e.code} ${e.title}: ${String(e.premise).slice(0, 200)}`).join('\n')}` : ''}

## Angles to carry
${angles.map((a) => `${a.code} [${a.kind}, ${a.awareness}] ${a.name}: ${a.thesis}`).join('\n')}

## Task
Write one episode of ${fmt.code} for each angle above. Stay strictly on format (its mechanic, rules and cast); the angle is the message the episode delivers. Use the customers' own words where they fit. Concrete and producible this week.
Return {"concepts": [{"angle": "A-001", ${CONCEPT_SPEC.slice(1)}]}`, 4500);

  const items = (Array.isArray(out.concepts) ? out.concepts : [])
    .filter((c: any) => c?.title && c?.premise && angles.some((a) => a.code === String(c.angle ?? '').toUpperCase()))
    .slice(0, angles.length)
    .map((c: any) => ({ ...conceptInput(String(c.angle).toUpperCase(), { ...c, format: c.format ?? fmt.medium }), creative_format: fmt.code }));
  if (!items.length) throw new CreativeError('No episodes came back. Try again.', 502);
  const res = await upsertConcepts(supabase, orgId, { concepts: items }, by);
  if (fmt.status === 'spotted') await supabase.from('creative_formats').update({ status: 'trial' }).eq('id', fmt.id);
  return { mode: 'apply', creative_format: fmt.code, ...res, next_step: 'Brief the episodes (concept + hook + platform). After 2+ hits on different angles, mark the format proven.' };
}
