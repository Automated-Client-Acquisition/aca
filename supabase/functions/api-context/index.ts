/**
 * REST resource: /v1/context (workspace memory, tasks/aca-agent-layer-spec.md Part A)
 *
 *   GET    /v1/context            the digest every agent reads first (?log_limit=20)
 *   PATCH  /v1/context            { ops: [...] } sections, custom sections, competitors
 *   GET    /v1/context/log        ?kind&query&tag&since&limit
 *   POST   /v1/context/log        { kind, summary, tags?, refs? }
 *
 * Vercel rewrites turn the paths into ?resource=…; the logic is _shared/workspace-context.ts,
 * shared with the MCP and the app. Free: nothing here spends credits or calls a model.
 */
import { ApiError, createResource, json, type Handler } from '../_shared/rest-api.ts';
import { appendLog, ContextError, getContext, searchLog, updateContext, type Actor } from '../_shared/workspace-context.ts';

type Ctx = Parameters<Handler>[0];

/** The client that made the change, from the request, never from the model. */
function actorOf(ctx: Ctx): Actor {
  const client = (ctx.req.headers.get('x-aca-client') ?? '').toLowerCase();
  const label = client.startsWith('aca-cli') ? 'ACA CLI'
    : client === 'app' ? 'ACA app'
    : ctx.caller.auth_method === 'api_token' ? 'API' : 'ACA app';
  return { label, userId: ctx.caller.user_id ?? null };
}

function route(fn: (ctx: Ctx, orgId: string) => Promise<unknown>, status = 200) {
  return async (ctx: Ctx): Promise<Response> => {
    const orgId = ctx.caller.organization_id;
    if (!orgId) throw new ApiError('This endpoint acts on an organization: call it with a user session or an API token', 403);
    try {
      return json({ success: true, data: await fn(ctx, orgId) }, status);
    } catch (error) {
      if (error instanceof ContextError) return json({ success: false, error: error.message }, error.status);
      throw error;
    }
  };
}

const q = (ctx: Ctx, key: string) => ctx.url.searchParams.get(key) ?? undefined;

Deno.serve(createResource({
  GET: async (ctx) => {
    if (q(ctx, 'resource') === 'log') {
      return route((_c, org) => searchLog(ctx.supabase, org, {
        kind: q(ctx, 'kind'), query: q(ctx, 'query'), tag: q(ctx, 'tag'), since: q(ctx, 'since'), limit: q(ctx, 'limit'),
      }))(ctx);
    }
    return route((_c, org) => getContext(ctx.supabase, org, { log_limit: q(ctx, 'log_limit') }))(ctx);
  },
  POST: async (ctx) => {
    if (q(ctx, 'resource') !== 'log') throw new ApiError('POST goes to /v1/context/log. To change sections use PATCH /v1/context', 404);
    return route((_c, org) => appendLog(ctx.supabase, org, ctx.body, actorOf(ctx)), 201)(ctx);
  },
  PATCH: async (ctx) => route((_c, org) => updateContext(ctx.supabase, org, ctx.body.ops ?? ctx.body, actorOf(ctx)))(ctx),
}));
