/**
 * The agent task queue as an API (tasks/aca-agent-layer-spec.md, Part B): one
 * implementation behind the MCP tools (next_tasks, get_task, complete_task,
 * skip_task, release_task, upload_media), /v1/agent (api-agent-tasks) and `aca work`.
 *
 * A task points at work that lives elsewhere (a slot in publish_queue…). Its context
 * is built on read, per kind, from the same functions the kind's own tools use, and
 * completing it goes through that kind's existing write path:
 *   fill_slot           context = listSchedulerSlots (that slot)   complete = fillSchedulerSlot
 *   mine_voc            context = new inbound messages             complete = addVoc
 *   review_performance  context = creative rollups + running tests complete = decideTest / learnings
 *   strategy_request    context = the ask + the strategy board        complete = a summary of what was done
 *
 * Rows are opened and closed by _shared/agent-task-store.ts.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { APP_URL } from './site-config.ts';
import { closeSubjectTasks, LIVE, TASK_KINDS, type TaskKind } from './agent-task-store.ts';
import { fillSchedulerSlot, listSchedulerSlots, releaseSlotIdea, SchedulerError } from './scheduler-api.ts';
import { completeMineVoc, completeRequest, completeReview, CreativeError, listConcepts, mineVocContext, requestContext, reviewContext } from './creative-strategy.ts';
import { findContext, FIND_HOW, finishRun, loadList, writeHits } from './signal-agent.ts';
import { completeResearch, draftContext, DRAFT_HOW, normalizeAgentDraft, researchContext, RESEARCH_HOW, ResearchError, skipResearch, touchRunner } from './agent-research.ts';

export class AgentTaskError extends Error {
  constructor(message: string, readonly status = 400, readonly details?: unknown) {
    super(message);
    this.name = 'AgentTaskError';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_SELECT = 'id, organization_id, kind, status, subject_type, subject_id, title, due_at, priority, payload, result, claimed_by_label, claimed_by_user_id, claimed_at, claim_expires_at, attempts, source, created_at, completed_at';

export interface Runner { label: string; userId: string | null }
type Task = Record<string, any>;

// ---------------------------------------------------------------------------
// Pure helpers (tested in agent-tasks_test.ts)
// ---------------------------------------------------------------------------

/**
 * Who is working, from the request (never from the model): the X-ACA-Runner header the
 * CLI sends ("Claude Code · demo-laptop"), else the client's User-Agent, else the surface.
 */
export function runnerLabel(headers: Headers, fallback: string): string {
  // Header values are ASCII: the CLI sends the label URI-encoded ("Claude Code · mbp" has a middle dot).
  let raw = headers.get('x-aca-runner') ?? '';
  try { raw = decodeURIComponent(raw); } catch { /* an older client sent it raw */ }
  const explicit = raw.replace(/[\r\n\t]+/g, ' ').trim();
  if (explicit) return explicit.slice(0, 120);
  const ua = headers.get('user-agent') ?? '';
  if (/claude-code|claude code/i.test(ua)) return 'Claude Code';
  if (/codex/i.test(ua)) return 'Codex';
  if (/claude/i.test(ua)) return 'Claude';
  if (/aca-cli/i.test(ua) || (headers.get('x-aca-client') ?? '').toLowerCase().startsWith('aca-cli')) return 'aca CLI';
  if (/n8n/i.test(ua)) return 'n8n';
  return fallback;
}

/** kinds: "fill_slot", "fill_slot,draft_reply" or an array → known kinds, or null for all. */
export function parseKinds(value: unknown): TaskKind[] | null {
  const list = (Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [])
    .map((k) => String(k).trim()).filter(Boolean);
  if (!list.length) return null;
  const unknown = list.filter((k) => !(TASK_KINDS as readonly string[]).includes(k));
  if (unknown.length) throw new AgentTaskError(`Unknown task kind: ${unknown.join(', ')}. Kinds: ${TASK_KINDS.join(', ')}`);
  return [...new Set(list)] as TaskKind[];
}

export function clampLimit(value: unknown, fallback: number, max: number): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}

/** Where the user sees a task's subject in the app. */
export function subjectUrl(task: { subject_type?: string; subject_id?: string; due_at?: string | null; payload?: unknown }): string | null {
  if (task.subject_type === 'post_group') {
    const day = task.due_at ? String(task.due_at).slice(0, 10) : '';
    return `${APP_URL}/calendar?view=week${day ? `&d=${day}` : ''}`;
  }
  if (task.subject_type === 'conversation') return `${APP_URL}/inbox?conversation=${task.subject_id}`;
  if (task.subject_type === 'organization' || task.subject_type === 'strategy_request') return `${APP_URL}/strategy`;
  const p = (task as { payload?: Record<string, any> }).payload ?? {};
  if (task.subject_type === 'table_rows' && p.list_id) return `${APP_URL}/tables/${p.list_id}`;
  if (task.subject_type === 'workflow_run') return `${APP_URL}/workflows`;
  return null;
}

/** A row as callers see it (no org id, the claim as one object). */
export function taskOut(t: Task, now = Date.now()) {
  return {
    id: t.id,
    kind: t.kind,
    status: t.status,
    title: t.title,
    due_at: t.due_at,
    overdue: !!t.due_at && ['open', 'claimed'].includes(t.status) && new Date(t.due_at).getTime() < now,
    priority: t.priority,
    subject: { type: t.subject_type, id: t.subject_id, url: subjectUrl(t) },
    attempts: t.attempts,
    source: t.source,
    claim: t.claimed_at ? { by: t.claimed_by_label, at: t.claimed_at, expires_at: t.status === 'claimed' ? t.claim_expires_at : null } : null,
    payload: t.payload ?? {},
    ...(t.result ? { result: t.result } : {}),
    created_at: t.created_at,
    completed_at: t.completed_at,
  };
}

/** A fill_slot result → the fill_slot input. Accepts the post itself or { post: {...} }. */
export function fillSlotInput(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new AgentTaskError('result must be an object: { caption | captions, images | video, first_comment?, status? }');
  }
  const r = (('post' in result) && (result as any).post && typeof (result as any).post === 'object' ? (result as any).post : result) as Record<string, unknown>;
  const hasCaption = typeof r.caption === 'string' && r.caption.trim() !== '';
  const hasCaptions = !!r.captions && typeof r.captions === 'object' && Object.values(r.captions as object).some((v) => typeof v === 'string' && v.trim());
  if (!hasCaption && !hasCaptions) throw new AgentTaskError('result.caption (or result.captions per platform) is required for fill_slot');
  const out: Record<string, unknown> = {};
  for (const k of ['caption', 'captions', 'images', 'video', 'first_comment', 'format', 'status']) if (r[k] !== undefined) out[k] = r[k];
  return out;
}

// --- upload_media ----------------------------------------------------------

export const MEDIA_BUCKET = 'agent-media';
const MB = 1024 * 1024;
const MEDIA_TYPES: Record<string, { ext: string; max: number }> = {
  'image/png': { ext: 'png', max: 25 * MB },
  'image/jpeg': { ext: 'jpg', max: 25 * MB },
  'image/webp': { ext: 'webp', max: 25 * MB },
  'image/gif': { ext: 'gif', max: 25 * MB },
  'application/pdf': { ext: 'pdf', max: 25 * MB },
  'video/mp4': { ext: 'mp4', max: 200 * MB },
  'video/quicktime': { ext: 'mov', max: 200 * MB },
  'video/webm': { ext: 'webm', max: 200 * MB },
};
const EXT_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
};

/** Where an upload goes and whether it's allowed: agent-media/{org}/{yyyy-mm}/{random}-{name}. */
export function planMediaUpload(orgId: string, input: { filename?: unknown; content_type?: unknown; size?: unknown }, now = new Date(), rand = crypto.randomUUID().slice(0, 8)) {
  const filename = typeof input.filename === 'string' ? input.filename.split(/[\\/]/).pop()!.trim() : '';
  if (!filename) throw new AgentTaskError('filename is required, e.g. "slide-1.png"');
  const ext = (filename.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
  const contentType = typeof input.content_type === 'string' && input.content_type ? input.content_type.toLowerCase().split(';')[0].trim() : EXT_TYPES[ext];
  const type = contentType ? MEDIA_TYPES[contentType] : undefined;
  if (!type) throw new AgentTaskError(`Unsupported file type ${contentType ?? `.${ext}`}. Upload png, jpg, webp, gif, pdf, mp4, mov or webm.`, 415);
  const size = Number(input.size);
  if (!Number.isFinite(size) || size <= 0) throw new AgentTaskError('size (bytes) is required');
  if (size > type.max) {
    throw new AgentTaskError(`${filename} is ${(size / MB).toFixed(1)} MB; the limit for ${contentType} is ${type.max / MB} MB. Compress it (images: export as jpg or webp) and upload again.`, 413);
  }
  const base = filename.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  const month = now.toISOString().slice(0, 7);
  return { path: `${orgId}/${month}/${rand}-${base}.${type.ext}`, content_type: contentType!, max_bytes: type.max };
}

/** A signed upload URL in agent-media/{org}/{yyyy-mm}/ and the public URL the file will have. */
export async function createMediaUpload(supabase: SupabaseClient, orgId: string, input: { filename?: unknown; content_type?: unknown; size?: unknown }) {
  const plan = planMediaUpload(orgId, input);
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(plan.path);
  if (error || !data) throw new AgentTaskError(`Could not prepare the upload: ${error?.message ?? 'no URL'}`, 500);
  const { data: pub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(plan.path);
  return {
    upload_url: data.signedUrl,
    method: 'PUT',
    headers: { 'Content-Type': plan.content_type },
    public_url: pub.publicUrl,
    path: `${MEDIA_BUCKET}/${plan.path}`,
    max_bytes: plan.max_bytes,
    expires_in_seconds: 7200,
    how: `PUT the file's bytes to upload_url with Content-Type ${plan.content_type}, e.g. curl -X PUT -H "Content-Type: ${plan.content_type}" --data-binary @file "<upload_url>". Then use public_url in fill_slot / complete_task. The aca CLI does both: aca media upload <file>.`,
  };
}

// ---------------------------------------------------------------------------
// Kinds: how each builds its context and applies its result
// ---------------------------------------------------------------------------

interface KindHandler {
  /** Context per task id; a task whose subject is gone maps to null. */
  context(supabase: SupabaseClient, orgId: string, tasks: Task[]): Promise<Map<string, unknown | null>>;
  complete(supabase: SupabaseClient, orgId: string, task: Task, result: unknown, runner: Runner): Promise<Record<string, unknown>>;
  /** What skipping does to the subject (the task row itself is closed by skipTask). */
  skip(supabase: SupabaseClient, orgId: string, task: Task, reason: string, runner: Runner): Promise<void>;
  how_to_complete: string;
}

const KINDS: Partial<Record<TaskKind, KindHandler>> = {
  fill_slot: {
    async context(supabase, orgId, tasks) {
      const ids = tasks.map((t) => t.subject_id);
      const { slots } = await listSchedulerSlots(supabase, orgId, { ids, limit: ids.length });
      const bySlot = new Map(slots.map((s) => [s.id, s]));
      return new Map(tasks.map((t) => [t.id, bySlot.get(t.subject_id) ?? null]));
    },
    async complete(supabase, orgId, task, result) {
      const filled = await fillSchedulerSlot(supabase, orgId, task.subject_id, fillSlotInput(result));
      const post = filled.post as Record<string, any>;
      return { post_id: post.id, post_status: post.status, scheduled_for: post.scheduled_for, issues: filled.issues, keyword_campaigns: filled.keyword_campaigns };
    },
    async skip(supabase, orgId, task, reason, runner) {
      // The slot won't be written: mark it skipped now (not 30 min after its time) and free its idea.
      const { data } = await supabase.from('publish_queue')
        .update({ status: 'skipped', last_error: `Skipped by ${runner.label}: ${reason}`.slice(0, 500) })
        .eq('organization_id', orgId).eq('post_group_id', task.subject_id).eq('status', 'open').select('id');
      if (data?.length) await releaseSlotIdea(supabase, task.subject_id);
    },
    how_to_complete: 'Write the post from context.format.prompt (as written) about context.idea in the context.brand_kit voice. For image/carousel formats make the pictures and upload each with upload_media. Then complete_task { id, result: { caption | captions, images | video, first_comment?, status? } }. Not worth writing? skip_task { id, reason }.',
  },
  // Creative strategist (_shared/creative-strategy.ts). Subject = the organization itself.
  mine_voc: {
    async context(supabase, orgId, tasks) {
      const out = new Map<string, unknown | null>();
      for (const t of tasks) out.set(t.id, await mineVocContext(supabase, orgId, t.payload ?? {}));
      return out;
    },
    async complete(supabase, orgId, task, result) {
      return await completeMineVoc(supabase, orgId, result, (task.payload?.since as string) ?? null, { label: String(task.claimed_by_label ?? 'Agent'), userId: task.claimed_by_user_id ?? null });
    },
    async skip() {},
    how_to_complete: 'Read context.messages and context.reviews. Keep verbatim words that show a pain, desire, objection, trigger, phrase, proof or alternative. Tag icp_id when clear. complete_task { id, result: { snippets: [{ quote, kind, source: "inbox" | "review", source_ref: { message_id | review_id } }] } }. An empty snippets array is fine when nothing is worth keeping.',
  },
  review_performance: {
    async context(supabase, orgId, tasks) {
      const [rollups, { concepts, how_to_read }] = await Promise.all([
        reviewContext(supabase, orgId),
        listConcepts(supabase, orgId, { channel: 'organic', status: 'launched', limit: 15 }),
      ]);
      const ctx = {
        ...rollups,
        organic_concepts: concepts.map(({ code, title, platform, post_group_id, strategy, learning, measurement_state, result }) => ({
          code, title, platform, post_group_id, success_metric: strategy?.success_metric ?? null, measurement_state, learning, result,
        })),
        how_to_read_concepts: how_to_read,
      };
      return new Map(tasks.map((t) => [t.id, ctx]));
    },
    async complete(supabase, orgId, task, result) {
      return await completeReview(supabase, orgId, result, { label: String(task.claimed_by_label ?? 'Agent'), userId: task.claimed_by_user_id ?? null });
    },
    async skip() {},
    how_to_complete: 'Review organic_concepts and any relevant rollups or tests. Check the planned metric, sample and baseline before judging performance. Save concept-level findings with record_concept_learning { concept, observation, next_step }. Then complete_task { id, result: { decisions?: [{ test: "T-003", winner: "B-0012" | inconclusive: true, decision: "decision with the numbers" }], angles?: [{ angle: "A-002", status: winner|loser|retired|testing, notes? }], learnings?: ["workspace-level patterns with numbers"], next?: "the next action or when to review an undersampled concept" } }.',
  },
};

// A free-text ask from the Strategy page ("Propose 5 angles for agency owners"). The agent does the
// work with the creative tools, then completes with a summary the page shows.
KINDS.strategy_request = {
  async context(supabase, orgId, tasks) {
    const out = new Map<string, unknown | null>();
    for (const t of tasks) out.set(t.id, await requestContext(supabase, orgId, t.payload ?? {}));
    return out;
  },
  async complete(supabase, orgId, task, result) {
    return await completeRequest(supabase, orgId, task.payload ?? {}, result, { label: String(task.claimed_by_label ?? 'Agent'), userId: task.claimed_by_user_id ?? null });
  },
  async skip() {},
  how_to_complete: 'Follow context.instruction and use context.board for workspace evidence and past learnings. get_help { topic: "creative" } documents the tools. Match the requested channel, defaulting to organic. Save concepts with their objective, audience, hypothesis, evidence and success metric. Use get_concept_handoff when production needs a brief. Keep work in review unless the user authorized approval or distribution. Then complete_task { id, result: { summary: "what you did, naming the saved codes, e.g. C-014", next?: "the next action" } }.',
};

// AI agents, AI columns and workflow AI steps (_shared/agent-research.ts): the agent researches rows.
KINDS.research_rows = {
  async context(supabase, orgId, tasks) {
    const out = new Map<string, unknown | null>();
    for (const t of tasks) out.set(t.id, await researchContext(supabase, orgId, t));
    return out;
  },
  async complete(supabase, orgId, task, result, runner) {
    return await completeResearch(supabase, orgId, task as { id: string; payload?: Record<string, any> }, result, String(task.claimed_by_label ?? runner.label));
  },
  async skip(supabase, orgId, task, reason, runner) {
    await skipResearch(supabase, orgId, task, reason, String(task.claimed_by_label ?? runner.label));
  },
  how_to_complete: RESEARCH_HOW,
};

// "Describe it" / "change it" on the agent page: the agent designs the agent.
KINDS.draft_agent = {
  async context(_supabase, _orgId, tasks) {
    return new Map(tasks.map((t) => [t.id, draftContext(t)]));
  },
  async complete(_supabase, _orgId, _task, result) {
    const r = result as any;
    const draft = normalizeAgentDraft(r?.draft ?? r);
    if (!draft.instructions.trim()) throw new AgentTaskError('result.draft.instructions is empty: write the instructions (see context.instructions_shape)');
    return { draft };
  },
  async skip() {},
  how_to_complete: DRAFT_HOW,
};

// AI signal agents (_shared/signal-agent.ts): the agent searches the web and adds new rows to a table.
KINDS.find_rows = {
  async context(supabase, orgId, tasks) {
    const out = new Map<string, unknown | null>();
    for (const t of tasks) {
      const list = await loadList(supabase, String(t.payload?.list_id ?? ''), orgId);
      out.set(t.id, list ? await findContext(supabase, list) : null);
    }
    return out;
  },
  async complete(supabase, orgId, task, result, runner) {
    const list = await loadList(supabase, String(task.payload?.list_id ?? ''), orgId);
    if (!list) throw new AgentTaskError('The table this task fills is gone', 410);
    const label = String(task.claimed_by_label ?? runner.label);
    const added = await writeHits(supabase, list, result, label);
    await finishRun(supabase, list, { added, engine: label });
    return { added, table_url: `${APP_URL}/tables/${list.id}` };
  },
  async skip(supabase, orgId, task, reason, runner) {
    const list = await loadList(supabase, String(task.payload?.list_id ?? ''), orgId);
    if (list) await finishRun(supabase, list, { added: 0, error: reason || 'Skipped by the agent', engine: String(task.claimed_by_label ?? runner.label) });
  },
  how_to_complete: FIND_HOW,
};

function handlerFor(kind: string): KindHandler {
  const h = KINDS[kind as TaskKind];
  if (!h) throw new AgentTaskError(`Tasks of kind ${kind} can't be worked through the queue yet`, 501);
  return h;
}

/** Context for tasks, grouped by kind. Tasks whose subject is gone are cancelled and left out. */
async function withContext(supabase: SupabaseClient, orgId: string, tasks: Task[]) {
  const byKind = new Map<string, Task[]>();
  for (const t of tasks) byKind.set(t.kind, [...(byKind.get(t.kind) ?? []), t]);
  const contexts = new Map<string, unknown | null>();
  for (const [kind, list] of byKind) {
    const h = KINDS[kind as TaskKind];
    if (!h) continue;
    for (const [id, ctx] of await h.context(supabase, orgId, list)) contexts.set(id, ctx);
  }
  const live: Array<ReturnType<typeof taskOut> & { context: unknown; how_to_complete: string }> = [];
  const gone: Task[] = [];
  for (const t of tasks) {
    const h = KINDS[t.kind as TaskKind];
    const ctx = contexts.get(t.id);
    if (h && ctx === null) { gone.push(t); continue; }
    live.push({ ...taskOut(t), context: ctx ?? null, how_to_complete: h?.how_to_complete ?? '' });
  }
  for (const t of gone) {
    await supabase.from('agent_tasks')
      .update({ status: 'cancelled', result: { reason: 'Its subject is gone (filled, skipped or removed elsewhere)' }, completed_at: new Date().toISOString(), claim_expires_at: null })
      .eq('id', t.id).in('status', LIVE);
  }
  return { tasks: live, dropped: gone.length };
}

async function loadTask(supabase: SupabaseClient, orgId: string, id: unknown): Promise<Task> {
  if (typeof id !== 'string' || !UUID.test(id)) throw new AgentTaskError('id must be a task id (UUID) from next_tasks');
  const { data, error } = await supabase.from('agent_tasks').select(TASK_SELECT).eq('organization_id', orgId).eq('id', id).maybeSingle();
  if (error) throw new AgentTaskError(error.message, 500);
  if (!data) throw new AgentTaskError('Task not found', 404);
  return data as Task;
}

function assertLive(task: Task, runner: Runner | null, verb: string) {
  if (!LIVE.includes(task.status)) {
    throw new AgentTaskError(`This task is already ${task.status}${task.claimed_by_label ? ` (by ${task.claimed_by_label})` : ''}; nothing to ${verb}. Take the next one with next_tasks.`, 409);
  }
  const leaseLive = task.status === 'claimed' && task.claim_expires_at && new Date(task.claim_expires_at).getTime() > Date.now();
  // Someone else's live lease blocks; the same user may claim on the CLI and complete over MCP.
  const otherUser = task.claimed_by_user_id && runner?.userId ? task.claimed_by_user_id !== runner.userId : task.claimed_by_label !== runner?.label;
  if (runner && leaseLive && task.claimed_by_label && otherUser) {
    throw new AgentTaskError(`${task.claimed_by_label} claimed this task until ${task.claim_expires_at}. Take another with next_tasks, or wait for the lease to end.`, 409);
  }
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/** The queue without context (aca work, the app): open and claimed by default, due first. */
export async function listTasks(supabase: SupabaseClient, orgId: string, opts: { status?: unknown; kinds?: unknown; limit?: unknown } = {}) {
  await supabase.rpc('release_expired_agent_tasks', { p_org: orgId });
  const kinds = parseKinds(opts.kinds);
  const statuses = typeof opts.status === 'string' && opts.status
    ? (opts.status === 'all' ? null : opts.status.split(','))
    : LIVE;
  const limit = clampLimit(opts.limit, 50, 200);
  let q = supabase.from('agent_tasks').select(TASK_SELECT, { count: 'exact' }).eq('organization_id', orgId)
    .order('due_at', { ascending: true, nullsFirst: false }).order('priority', { ascending: false }).limit(limit);
  if (statuses) q = q.in('status', statuses);
  if (kinds) q = q.in('kind', kinds);
  const { data, error, count } = await q;
  if (error) throw new AgentTaskError(error.message, 500);
  const { data: last } = await supabase.from('agent_tasks').select('claimed_by_label, claimed_at')
    .eq('organization_id', orgId).not('claimed_at', 'is', null).order('claimed_at', { ascending: false }).limit(1).maybeSingle();
  return {
    total: count ?? (data ?? []).length,
    tasks: (data ?? []).map((t) => taskOut(t)),
    last_claim: last ? { by: last.claimed_by_label, at: last.claimed_at } : null,
  };
}

/**
 * The next tasks, due first, each with everything needed to do it. claim: true (the
 * default) takes them for 30 minutes so no other runner gets them.
 */
export async function nextTasks(supabase: SupabaseClient, orgId: string, opts: { kinds?: unknown; limit?: unknown; claim?: unknown; due_before?: unknown }, runner: Runner) {
  const kinds = parseKinds(opts.kinds);
  const limit = clampLimit(opts.limit, 3, 20);
  const claim = opts.claim !== false && opts.claim !== 'false';
  let dueBefore: string | null = null;
  if (opts.due_before !== undefined && opts.due_before !== null && opts.due_before !== '') {
    const at = new Date(String(opts.due_before));
    if (!Number.isFinite(at.getTime())) throw new AgentTaskError('due_before must be an ISO 8601 time');
    dueBefore = at.toISOString();
  }
  let rows: Task[];
  if (claim) {
    const { data, error } = await supabase.rpc('claim_agent_tasks', {
      p_org: orgId, p_kinds: kinds, p_limit: limit, p_label: runner.label, p_user: runner.userId, p_task_ids: null, p_due_before: dueBefore,
    });
    if (error) throw new AgentTaskError(error.message, 500);
    rows = ((data ?? []) as Task[]).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || b.priority - a.priority);
  } else {
    await supabase.rpc('release_expired_agent_tasks', { p_org: orgId });
    let q = supabase.from('agent_tasks').select(TASK_SELECT).eq('organization_id', orgId).eq('status', 'open')
      .order('due_at', { ascending: true, nullsFirst: false }).order('priority', { ascending: false }).limit(limit);
    if (kinds) q = q.in('kind', kinds);
    if (dueBefore) q = q.lte('due_at', dueBefore);
    const { data, error } = await q;
    if (error) throw new AgentTaskError(error.message, 500);
    rows = (data ?? []) as Task[];
  }
  await touchRunner(supabase, orgId, runner, kinds, claim ? rows.length : 0);
  const { tasks, dropped } = await withContext(supabase, orgId, rows);
  return {
    claimed: claim,
    claimed_by: claim ? runner.label : null,
    lease_minutes: claim ? 30 : null,
    tasks,
    ...(dropped ? { note: `${dropped} task(s) were cancelled because their subject is gone.` } : {}),
    next_step: tasks.length
      ? 'Do each task, then complete_task { id, result } or skip_task { id, reason }. If you stop, release_task { id } so another runner can take it.'
      : 'Nothing to do right now.',
  };
}

export async function nextGeminiTasks(supabase: SupabaseClient, orgId: string, limit: unknown, runner: Runner) {
  if (!runner.userId) throw new AgentTaskError('Sign in to ACA with your personal user session.', 403);
  const { data, error } = await supabase.rpc('claim_gemini_agent_tasks_v1', {
    p_org: orgId, p_user: runner.userId, p_label: runner.label, p_limit: clampLimit(limit, 1, 5),
  });
  if (error) throw new AgentTaskError(error.code === '42501' ? 'You are not a current member of this workspace.' : 'The owner-only Gemini queue is unavailable.', error.code === '42501' ? 403 : 503);
  const rows = (data ?? []) as Task[];
  if (rows.some((row) => row.organization_id !== orgId || row.subscription_owner_id !== runner.userId || row.claimed_by_user_id !== runner.userId)) {
    throw new AgentTaskError('The Gemini queue returned a task outside the signed-in user scope.', 500);
  }
  await touchRunner(supabase, orgId, runner, ['research_rows', 'draft_agent'], rows.length);
  const { tasks } = await withContext(supabase, orgId, rows);
  return { scope: 'personal-gemini-v1', tasks };
}

export async function assertGeminiTaskLease(supabase: SupabaseClient, orgId: string, id: string, runner: Runner) {
  if (!runner.userId || !UUID.test(id)) throw new AgentTaskError('Task not found', 404);
  const { data: task, error } = await supabase.from('agent_tasks')
    .select('claim_expires_at').eq('id', id).eq('organization_id', orgId)
    .eq('subscription_owner_id', runner.userId).eq('claimed_by_user_id', runner.userId)
    .eq('claimed_by_label', runner.label).eq('status', 'claimed').maybeSingle();
  if (error) throw new AgentTaskError('Could not verify the personal task lease.', 503);
  if (!task || !task.claim_expires_at || !(Date.parse(task.claim_expires_at) > Date.now())) {
    throw new AgentTaskError('No active personal lease for this task.', 409);
  }
}

export async function getTask(supabase: SupabaseClient, orgId: string, id: unknown) {
  const task = await loadTask(supabase, orgId, id);
  if (!LIVE.includes(task.status)) return { ...taskOut(task), context: null };
  const { tasks } = await withContext(supabase, orgId, [task]);
  return tasks[0] ?? { ...taskOut({ ...task, status: 'cancelled' }), context: null, note: 'Its subject is gone, so the task was cancelled.' };
}

export async function completeTask(supabase: SupabaseClient, orgId: string, id: unknown, result: unknown, runner: Runner) {
  const task = await loadTask(supabase, orgId, id);
  assertLive(task, runner, 'complete');
  const h = handlerFor(task.kind);
  let outcome: Record<string, unknown>;
  try {
    outcome = await h.complete(supabase, orgId, task, result, runner);
  } catch (e) {
    if (e instanceof SchedulerError && e.status === 409) {
      await closeSubjectTasks(supabase, orgId, task.kind, task.subject_type, [task.subject_id], 'cancelled', { reason: e.message });
      throw new AgentTaskError(`${e.message}. The task is closed; take the next one with next_tasks.`, 409);
    }
    if (e instanceof SchedulerError) throw new AgentTaskError(e.message, e.status, e.details);
    if (e instanceof CreativeError) throw new AgentTaskError(e.message, e.status);
    if (e instanceof ResearchError) throw new AgentTaskError(e.message, e.status);
    throw e;
  }
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('agent_tasks').update({
    status: 'done',
    result: { ...outcome, done_by: runner.label },
    completed_at: now,
    claim_expires_at: null,
    ...(task.claimed_by_label ? {} : { claimed_by_label: runner.label, claimed_by_user_id: runner.userId, claimed_at: now }),
  }).eq('id', task.id).select(TASK_SELECT).single();
  if (error) throw new AgentTaskError(error.message, 500);
  return { task: taskOut(data as Task), ...outcome };
}

export async function skipTask(supabase: SupabaseClient, orgId: string, id: unknown, reason: unknown, runner: Runner) {
  const why = typeof reason === 'string' ? reason.trim() : '';
  if (!why) throw new AgentTaskError('reason is required: say why this task is not worth doing (it is kept, and is a good learning to log)');
  const task = await loadTask(supabase, orgId, id);
  assertLive(task, runner, 'skip');
  await handlerFor(task.kind).skip(supabase, orgId, task, why.slice(0, 1000), runner);
  const now = new Date().toISOString();
  const { data, error } = await supabase.from('agent_tasks').update({
    status: 'skipped',
    result: { reason: why.slice(0, 1000), skipped_by: runner.label },
    completed_at: now,
    claim_expires_at: null,
    ...(task.claimed_by_label ? {} : { claimed_by_label: runner.label, claimed_by_user_id: runner.userId, claimed_at: now }),
  }).eq('id', task.id).in('status', LIVE).select(TASK_SELECT).maybeSingle();
  if (error) throw new AgentTaskError(error.message, 500);
  return { task: taskOut((data ?? { ...task, status: 'skipped' }) as Task) };
}

/** Give a claimed task back (the runner is stopping): open again at once, attempts unchanged. */
export async function releaseTask(supabase: SupabaseClient, orgId: string, id: unknown, runner: Runner) {
  const task = await loadTask(supabase, orgId, id);
  if (task.status === 'open') return { task: taskOut(task), note: 'Already open.' };
  assertLive(task, runner, 'release');
  const { data, error } = await supabase.from('agent_tasks').update({ status: 'open', claim_expires_at: null })
    .eq('id', task.id).eq('status', 'claimed').select(TASK_SELECT).maybeSingle();
  if (error) throw new AgentTaskError(error.message, 500);
  return { task: taskOut((data ?? task) as Task) };
}
