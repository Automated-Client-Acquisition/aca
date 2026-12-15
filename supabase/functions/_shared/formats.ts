/**
 * Formats: blueprints as Claude reads them (tasks/content-claude-native-plan.md).
 *
 * A format is the prompt the user wrote (used as written: no copy layer on top),
 * what kind of piece it makes, how that piece is rendered, and the Brand Kit
 * elements it writes with. Claude reads a format, writes the post on its own
 * subscription, and fills a slot or schedules it. Nothing here calls a model.
 *
 * Shared by the MCP servers, /v1 and the slot API (_shared/slots.ts).
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { KIND_TABLE, loadWorkspaceDefaults, type BlueprintContext, type LibraryKind } from './library-defaults.ts';
import { APP_URL } from './site-config.ts';

export type FormatKind = 'text' | 'image' | 'carousel' | 'video' | 'article';

const VIDEO = new Set([
  'video', 'presenter_video', 'video_remix', 'generative_video_oneshot', 'ugc_video',
  'ugc_heygen', 'ugc_heygen_template', 'storyboard_video_longform', 'video_director',
]);

/** Mirror of the backfill in migration 20261201150000_content_slots.sql. */
export function formatKindFor(bp: { format_kind?: string | null; pipeline?: string | null; skip_image_generation?: boolean | null; model_config?: any }): FormatKind {
  if (bp.format_kind) return bp.format_kind as FormatKind;
  const p = String(bp.pipeline || '');
  const mc = bp.model_config || {};
  if (p === 'rich_article') return 'article';
  if (VIDEO.has(p)) return 'video';
  if (p === 'instagram_carousel' || p === 'instagram_carousel_ai') return 'carousel';
  if (p === 'image_only') return 'image';
  if (p === 'social_media_post') {
    if (bp.skip_image_generation || mc.content_type === 'text') return 'text';
    return 'carousel_template' in mc ? 'carousel' : 'image';
  }
  return 'text';
}

/** What a format's pieces carry, in platform-fit's words (which accounts can take it). */
export function mediaKindForFormat(kind: FormatKind): 'text' | 'image' | 'video' | 'article' {
  return kind === 'carousel' ? 'image' : kind;
}

const FORMAT_SELECT = 'id, organization_id, name, description, pipeline, format_kind, master_prompt, image_prompt, model_config, skip_image_generation, context, tags, updated_at';

// Library columns Claude never needs (ids of other rows, bookkeeping, vectors).
const DROP_COLUMNS = /^(organization_id|created_by|created_at|updated_at|is_demo|folder_id|embedding.*|.*_embedding|search_vector)$/;

function slim(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([k, v]) => !DROP_COLUMNS.test(k) && v !== null && v !== ''));
}

async function loadElement(supabase: SupabaseClient, orgId: string, table: string, ids: Array<string | null | undefined>): Promise<Record<string, unknown> | null> {
  for (const id of [...new Set(ids.filter(Boolean))] as string[]) {
    const { data } = await supabase.from(table).select('*').eq('id', id).eq('organization_id', orgId).maybeSingle();
    if (data) return data as Record<string, unknown>;
  }
  const { data } = await supabase.from(table).select('*').eq('organization_id', orgId).order('updated_at', { ascending: false }).limit(1);
  return (data?.[0] as Record<string, unknown> | undefined) ?? null;
}

/**
 * The Brand Kit a format writes with: per kind, the format's pin, else the idea's link,
 * else the workspace default, else the latest element. A kind the format turned off is left out.
 */
export async function resolveFormatBrandKit(
  supabase: SupabaseClient,
  orgId: string,
  context: BlueprintContext | null | undefined,
  idea: { brand_voice_id?: string | null; product_id?: string | null } | null = null,
): Promise<Partial<Record<LibraryKind, Record<string, unknown>>>> {
  const defaults = await loadWorkspaceDefaults(supabase, orgId);
  const ideaLink: Partial<Record<LibraryKind, string | null | undefined>> = { brand: idea?.brand_voice_id, product: idea?.product_id };
  const out: Partial<Record<LibraryKind, Record<string, unknown>>> = {};
  for (const kind of Object.keys(KIND_TABLE) as LibraryKind[]) {
    const entry = context?.[kind];
    if (entry?.mode === 'off') continue;
    const row = slim(await loadElement(supabase, orgId, KIND_TABLE[kind], [entry?.element_id, ideaLink[kind], defaults[kind]]));
    if (row) out[kind] = { ...row, ...(entry?.mode ? { use: entry.mode } : {}) };
  }
  return out;
}

function pick(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> | null {
  const out = Object.fromEntries(keys.filter((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '').map((k) => [k, obj[k]]));
  return Object.keys(out).length ? out : null;
}

/** A format as Claude reads it: the prompt, the kind, how to render it. */
export function toFormat(bp: Record<string, any>) {
  const mc = (bp.model_config || {}) as Record<string, unknown>;
  const kind = formatKindFor(bp);
  return {
    id: bp.id as string,
    name: bp.name as string,
    description: (bp.description as string) || null,
    kind,
    prompt: (bp.master_prompt as string) || '',
    image_prompt: (bp.image_prompt as string) || null,
    image: kind === 'text' ? null : pick(mc, ['image_style', 'image_style_direction', 'image_looks', 'look_mode', 'look_fixed_id', 'image_template_name', 'quality']),
    carousel: kind === 'carousel' ? pick(mc, ['carousel_template', 'carousel_slide_count', 'carousel_cta_text', 'carousel_handle']) : null,
    image_references: Array.isArray(mc.image_references) ? mc.image_references : [],
    tags: bp.tags ?? [],
    updated_at: bp.updated_at,
    url: `${APP_URL}/blueprints/${bp.id}`,
  };
}

export type Format = ReturnType<typeof toFormat>;

export class FormatError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'FormatError';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The org's formats, newest first. Prompts are left out: get_format has them. */
export async function listFormats(supabase: SupabaseClient, orgId: string, opts: { kind?: unknown; search?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 50, 1), 200);
  let q = supabase.from('blueprints').select(FORMAT_SELECT)
    .eq('organization_id', orgId).eq('is_active', true)
    .order('updated_at', { ascending: false }).limit(500);
  if (typeof opts.search === 'string' && opts.search.trim()) q = q.ilike('name', `%${opts.search.trim()}%`);
  const { data, error } = await q;
  if (error) throw new FormatError(error.message, 500);
  const kind = typeof opts.kind === 'string' ? opts.kind : null;
  const formats = (data ?? []).map(toFormat).filter((f) => !kind || f.kind === kind);
  return {
    total: formats.length,
    formats: formats.slice(0, limit).map(({ prompt, image_prompt, ...f }) => ({ ...f, prompt_preview: prompt.slice(0, 200) })),
  };
}

/** One format with its prompt, render settings and resolved Brand Kit. */
export async function getFormat(supabase: SupabaseClient, orgId: string, id: unknown) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new FormatError('id must be a format id (UUID) from list_formats');
  const { data, error } = await supabase.from('blueprints').select(FORMAT_SELECT).eq('id', id).eq('organization_id', orgId).maybeSingle();
  if (error) throw new FormatError(error.message, 500);
  if (!data) throw new FormatError('Format not found', 404);
  return { ...toFormat(data), brand_kit: await resolveFormatBrandKit(supabase, orgId, data.context as BlueprintContext) };
}
