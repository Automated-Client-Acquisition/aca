/**
 * REST resource: /v1/agent (the agent task queue and media uploads)
 *
 *   GET  /v1/agent/tasks                   ?status=open,claimed|all&kind&limit  the queue, no context
 *   POST /v1/agent/tasks/next              { kinds?, limit?, claim? = true, due_before? }  next tasks with context
 *   GET  /v1/agent/tasks/{id}              one task with its context
 *   POST /v1/agent/tasks/{id}/complete     { result }  apply the result (fill_slot: the post)
 *   POST /v1/agent/tasks/{id}/skip         { reason }
 *   POST /v1/agent/tasks/{id}/release      give a claimed task back
 *   POST /v1/agent/media                   { filename, content_type?, size }  signed upload URL + public URL
 *
 * Who is working comes from the X-ACA-Runner header (the CLI sends it) or the User-Agent.
 * Vercel rewrites turn the paths into ?resource=…&id=…&action=… (see vercel.json). The
 * logic is _shared/agent-tasks.ts, shared with the MCP tools.
 */
import { ApiError, createResource, json, type Handler } from '../_shared/rest-api.ts';
import {
  AgentTaskError,
  completeTask,
  createMediaUpload,
  getTask,
  listTasks,
  nextTasks,
  nextGeminiTasks,
  assertGeminiTaskLease,
  releaseTask,
  runnerLabel,
  skipTask,
  type Runner,
} from '../_shared/agent-tasks.ts';

type Ctx = Parameters<Handler>[0];

function runnerOf(ctx: Ctx): Runner {
  return { label: runnerLabel(ctx.req.headers, 'API'), userId: (ctx.caller as { user_id?: string | null }).user_id ?? null };
}

function route(fn: (ctx: Ctx, orgId: string) => Promise<unknown>, status = 200) {
  return async (ctx: Ctx): Promise<Response> => {
    const orgId = ctx.caller.organization_id;
    if (!orgId) throw new ApiError('This endpoint acts on an organization: call it with a user session or an API token', 403);
    try {
      return json({ success: true, data: await fn(ctx, orgId) }, status);
    } catch (error) {
      if (error instanceof AgentTaskError) {
        const details = error.details && typeof error.details === 'object' ? error.details : {};
        return json({ success: false, error: error.message, ...details }, error.status);
      }
      throw error;
    }
  };
}

const q = (ctx: Ctx, key: string) => ctx.url.searchParams.get(key) ?? undefined;
const unknownRoute = (ctx: Ctx) => {
  throw new ApiError(`No such agent endpoint: ${ctx.req.method} ${q(ctx, 'resource') ?? ''} ${q(ctx, 'action') ?? ''}`.trim(), 404);
};

Deno.serve(createResource({
  GET: async (ctx) => {
    const resource = q(ctx, 'resource') ?? 'tasks';
    const id = q(ctx, 'id');
    if (resource === 'tasks' && id) return route((_c, org) => getTask(ctx.supabase, org, id))(ctx);
    if (resource === 'tasks') {
      return route((_c, org) => listTasks(ctx.supabase, org, { status: q(ctx, 'status'), kinds: q(ctx, 'kind'), limit: q(ctx, 'limit') }))(ctx);
    }
    return unknownRoute(ctx);
  },

  POST: async (ctx) => {
    const resource = q(ctx, 'resource') ?? 'tasks';
    const id = q(ctx, 'id');
    const action = q(ctx, 'action');
    const runner = runnerOf(ctx);
    if (resource === 'media') return route((_c, org) => createMediaUpload(ctx.supabase, org, ctx.body), 201)(ctx);
    if (resource === 'tasks' && ['next-gemini-v1', 'complete-gemini-v1', 'release-gemini-v1'].includes(action ?? '')) {
      if (ctx.caller.auth_method !== 'jwt' || !runner.userId) {
        throw new ApiError('Sign in with aca login. API tokens cannot use the personal Gemini queue.', 403);
      }
      const personal = { ...runner, label: /^gemini\b/i.test(runner.label) ? runner.label : `Gemini · ${runner.label}`.slice(0, 120) };
      return route(async (_c, org) => {
        if (action === 'next-gemini-v1') return nextGeminiTasks(ctx.supabase, org, ctx.body.limit, personal);
        if (!id) throw new ApiError('A task ID is required.', 400);
        await assertGeminiTaskLease(ctx.supabase, org, id, personal);
        return action === 'complete-gemini-v1'
          ? completeTask(ctx.supabase, org, id, ctx.body.result, personal)
          : releaseTask(ctx.supabase, org, id, personal);
      })(ctx);
    }
    if (resource === 'tasks' && action === 'next') {
      return route((_c, org) => nextTasks(ctx.supabase, org, { kinds: ctx.body.kinds, limit: ctx.body.limit, claim: ctx.body.claim, due_before: ctx.body.due_before }, runner))(ctx);
    }
    if (resource === 'tasks' && id && action === 'complete') return route((_c, org) => completeTask(ctx.supabase, org, id, ctx.body.result, runner))(ctx);
    if (resource === 'tasks' && id && action === 'skip') return route((_c, org) => skipTask(ctx.supabase, org, id, ctx.body.reason, runner))(ctx);
    if (resource === 'tasks' && id && action === 'release') return route((_c, org) => releaseTask(ctx.supabase, org, id, runner))(ctx);
    return unknownRoute(ctx);
  },
}));
