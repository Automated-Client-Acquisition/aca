/**
 * REST resource: /v1/creative (creative strategist, tasks/creative-strategist-spec.md)
 *
 *   GET    /v1/creative/board                    the digest a strategist session starts with
 *   GET    /v1/creative/voc                      ?kind&source&icp_id&query&limit
 *   POST   /v1/creative/voc                      { snippets: [...] }
 *   DELETE /v1/creative/voc                      { ids: [...] }
 *   GET    /v1/creative/voc-sources              ?since&limit&channel   (replies not mined yet)
 *   GET    /v1/creative/angles                   ?status&icp_id
 *   POST   /v1/creative/angles                   { angles: [...] }  create or update (id/code)
 *   POST   /v1/creative/hooks                    { hooks: [...] }   create or update (id/code)
 *   GET    /v1/creative/briefs                   ?status&channel&angle&test_id&limit
 *   POST   /v1/creative/briefs                   { briefs: [...] }
 *   GET    /v1/creative/briefs/:id               id or code (B-0012)
 *   PATCH  /v1/creative/briefs/:id               fields, hook, test_id, status
 *   POST   /v1/creative/briefs/:id/to-idea       { autopilot_id? }
 *   POST   /v1/creative/briefs/:id/link          { post_id | external_ad_id, ad_name? }
 *   GET    /v1/creative/tests                    ?status
 *   POST   /v1/creative/tests                    { hypothesis, variable, channel?, primary_metric?, min_sample?, briefs? }
 *   POST   /v1/creative/tests/:id/decide         { winner | inconclusive, decision }
 *   GET    /v1/creative/performance              ?group_by&days&channel&min_posts&min_impressions
 *   GET    /v1/creative/trending                 ?platform&days&min_ratio&limit
 *   GET    /v1/creative/trending/:id             the teardown
 *   GET    /v1/creative/pulse                    ?days&actionable&limit
 *
 * Paid (Meta Ads, read-only; logic in _shared/meta-ads.ts):
 *   GET    /v1/creative/ad-connection            status, ad accounts, setup steps (never the token)
 *   POST   /v1/creative/ad-connection            { method: "token", token, ad_account_ids? }
 *                                                | { method: "oauth", app_id, app_secret, return_url? } → { url }
 *   DELETE /v1/creative/ad-connection            forget the connection, accounts, ads and metrics
 *   POST   /v1/creative/ad-accounts              { enabled?: [act_…], disabled?: [act_…], refresh?: true }
 *   GET    /v1/creative/ads                      ?unlinked&days&limit   ads with spend, linked brief, hook rate, CTR
 *   POST   /v1/creative/ads/:id/link             { brief }   link a Meta ad id to a paid brief
 *   POST   /v1/creative/ads-sync                 sync now (otherwise every 6 hours)
 *   Connecting, disconnecting and choosing accounts need an owner or admin.
 *
 * Concepts and generation (the strategist's ideas in ACA, on the org's OpenRouter key):
 *   GET    /v1/creative/concepts                 ?angle&status
 *   POST   /v1/creative/concepts                 { concepts: [...] }  create (angle) or update (id/code A-003-C1)
 *   POST   /v1/creative/generate                 { mode: angles, count?, focus? } | { mode: hooks|concepts, angle, count?, focus? }
 *                                                | { mode: brief, angle, concept, hook?, channel?, platform? }
 *                                                | { mode: formats, count?, focus? }   spot reusable formats (proof required)
 *                                                | { mode: apply, creative_format, angles? }   one episode per angle
 *   GET    /v1/creative/formats                  ?status&kind   formats with their scoreboard (hit rate, fatigue)
 *   POST   /v1/creative/formats                  { formats: [...] }  create (name, kind, mechanic, evidence | from_concept) or update (id/code F-001)
 *
 * Research (Apify, on demand: quote first, run only once confirmed, capped at the quote):
 *   GET    /v1/creative/scrapes                  recent scrapes (running ones are finished on the way), competitors, remembered targets
 *   POST   /v1/creative/scrapes                  { source: meta_ad_library|trustpilot|g2|google_maps, competitor?, target?, max_items?, focus? } → quote
 *   POST   /v1/creative/scrapes/:id/confirm      start the run (owner or admin)
 *   POST   /v1/creative/scrapes/:id/cancel
 *   GET    /v1/creative/competitor-ads           ?competitor&proven&active&limit   longest-running first
 *   GET    /v1/creative/reviews                  ?whose=own|competitor&unmined&platform&max_rating&limit
 *
 * Requests (work queued for the org's own agent from the Strategy page):
 *   GET    /v1/creative/requests                 ?limit   recent strategist tasks with their summaries
 *   POST   /v1/creative/requests                 { instruction } | { kind: "mine_voc" | "review_performance" }
 *
 * Vercel rewrites turn the paths into ?resource=…&id=…&action=…; the logic is
 * _shared/creative-strategy.ts, shared with the MCP and the CLI. Free: no credits, no model calls.
 */
import { ApiError, createResource, json, type Handler } from '../_shared/rest-api.ts';
import type { Actor } from '../_shared/workspace-context.ts';
import { runnerLabel } from '../_shared/agent-tasks.ts';
import * as c from '../_shared/creative-strategy.ts';
import * as meta from '../_shared/meta-ads.ts';
import * as campaigns from '../_shared/meta-campaigns.ts';
import * as comments from '../_shared/meta-page-comments.ts';
import { importMetaFormLeads, listMetaLeadForms } from '../_shared/meta-lead-import.ts';
import * as concepts from '../_shared/creative-concepts.ts';
import * as research from '../_shared/creative-research.ts';
import { importMetaDiscoverAds, listMetaDiscoverAds } from '../_shared/meta-ad-library.ts';
import { configureLinkedInCreativeScan, getLinkedInCreativeScan, queueLinkedInCreativeScan } from '../_shared/linkedin-creative-scan.ts';
import { getLinkedInFindingThumbnails } from '../_shared/linkedin-finding-thumbnails.ts';

type Ctx = Parameters<Handler>[0];

function actorOf(ctx: Ctx): Actor {
  const client = (ctx.req.headers.get('x-aca-client') ?? '').toLowerCase();
  const fallback = client.startsWith('aca-cli') ? 'ACA CLI' : client === 'app' ? 'ACA app' : ctx.caller.auth_method === 'api_token' ? 'API' : 'ACA app';
  return { label: runnerLabel(ctx.req.headers, fallback), userId: ctx.caller.user_id ?? null };
}

const q = (ctx: Ctx, key: string) => ctx.url.searchParams.get(key) ?? undefined;
const query = (ctx: Ctx) => Object.fromEntries(ctx.url.searchParams.entries());

async function run(ctx: Ctx, fn: (orgId: string) => Promise<unknown>, status = 200): Promise<Response> {
  const orgId = ctx.caller.organization_id;
  if (!orgId) throw new ApiError('This endpoint acts on an organization: call it with a user session or an API token', 403);
  try {
    return json({ success: true, data: await fn(orgId) }, status);
  } catch (error) {
    if (error instanceof c.CreativeError) return json({ success: false, error: error.message }, error.status);
    if (error instanceof meta.MetaError) return json({ success: false, error: error.message, kind: error.kind }, error.status);
    throw error;
  }
}

/** Ad connections hold the org's ad-account access: owners and admins only (super_admin is staff). */
async function assertManager(ctx: Ctx, message = 'Only an owner or admin can do this (ad accounts, paid scrapes)') {
  if (ctx.caller.auth_method !== 'jwt' && ctx.caller.auth_method !== 'api_token') return;
  const { data: role } = await ctx.supabase.rpc('get_user_org_role', { p_user_id: ctx.caller.user_id, p_organization_id: ctx.caller.organization_id });
  if (!['owner', 'admin', 'super_admin'].includes(String(role))) throw new ApiError(message, 403);
}

function notFound(ctx: Ctx): never {
  throw new ApiError(`No route for ${ctx.req.method} /v1/creative/${[q(ctx, 'resource'), q(ctx, 'id'), q(ctx, 'action')].filter(Boolean).join('/')}`, 404);
}

Deno.serve(createResource({
  GET: async (ctx) => {
    const sb = ctx.supabase;
    const id = q(ctx, 'id');
    switch (q(ctx, 'resource')) {
      case 'board': return run(ctx, (org) => c.getStrategyBoard(sb, org));
      case 'discover': return run(ctx, (org) => listMetaDiscoverAds(sb, org, query(ctx)));
      case 'linkedin-scan': return run(ctx, (org) => getLinkedInCreativeScan(sb, org));
      case 'linkedin-scan-thumbnails': return run(ctx, (org) => getLinkedInFindingThumbnails(sb, org, q(ctx, 'ids')));
      case 'voc': return run(ctx, (org) => c.listVoc(sb, org, query(ctx)));
      case 'voc-sources': return run(ctx, (org) => c.listVocSources(sb, org, query(ctx)));
      case 'angles': return run(ctx, (org) => c.listAngles(sb, org, query(ctx)));
      case 'briefs': return run(ctx, (org) => id ? c.getBrief(sb, org, id) : c.listBriefs(sb, org, query(ctx)));
      case 'tests': return run(ctx, (org) => c.listTests(sb, org, query(ctx)));
      case 'performance': return run(ctx, (org) => c.getPerformance(sb, org, query(ctx)));
      case 'trending': return run(ctx, (org) => id ? c.getTeardown(sb, org, id) : c.listTrending(sb, org, query(ctx)));
      case 'pulse': return run(ctx, (org) => c.listPulseStories(sb, org, query(ctx)));
      case 'ad-connection': return run(ctx, (org) => meta.getStatus(sb, org));
      case 'meta-operations':
        await assertManager(ctx);
        return run(ctx, (org) => meta.metaOperationsStatus(sb, org));
      case 'meta-campaigns': {
        await assertManager(ctx);
        const action = q(ctx, 'action');
        const after = q(ctx, 'after');
        if (action === 'pages') return run(ctx, (org) => meta.listMetaOperationPages(sb, org, 'campaigns'));
        if (action === 'posts') return run(ctx, async (org) => comments.listPagePosts(
          await meta.getMetaOperationPage(sb, org, 'campaigns', q(ctx, 'page')), { after },
        ));
        return run(ctx, async (org) => {
          const ad = await meta.metaCampaignAccess(sb, org, q(ctx, 'account'));
          if (action === 'adsets') return campaigns.listMetaAdSets(ad.id, ad.token, { after });
          if (action === 'page-ads') {
            const page = await meta.getMetaOperationPage(sb, org, 'campaigns', q(ctx, 'page'));
            return campaigns.listMetaPageAds(ad.id, ad.token, page.id, { after, adset_id: q(ctx, 'adset') });
          }
          return campaigns.listMetaCampaigns(ad.id, ad.token, { after });
        });
      }
      case 'meta-leads': {
        await assertManager(ctx);
        const action = q(ctx, 'action');
        if (action === 'pages') return run(ctx, (org) => meta.listMetaOperationPages(sb, org, 'leads'));
        if (action !== 'forms') return notFound(ctx);
        return run(ctx, async (org) => {
          const page = await meta.getMetaOperationPage(sb, org, 'leads', q(ctx, 'page'));
          return listMetaLeadForms(page.id, page.accessToken);
        });
      }
      case 'meta-comments': {
        await assertManager(ctx);
        const action = q(ctx, 'action');
        if (action === 'pages') return run(ctx, (org) => meta.listMetaOperationPages(sb, org, 'comments'));
        return run(ctx, async (org) => {
          const page = await meta.getMetaOperationPage(sb, org, 'comments', q(ctx, 'page'));
          const cursor = { after: q(ctx, 'after') };
          return action === 'comments' ? comments.listPageComments(page, q(ctx, 'post'), cursor) :
            comments.listPagePosts(page, cursor);
        });
      }
      case 'ads': return run(ctx, (org) => meta.listAds(sb, org, query(ctx)));
      case 'requests': return run(ctx, (org) => c.listRequests(sb, org, query(ctx)));
      case 'concepts':
        if (id && q(ctx, 'action') === 'handoff') return run(ctx, (org) => concepts.getConceptHandoff(sb, org, id));
        return run(ctx, (org) => c.listConcepts(sb, org, { ...query(ctx), concept: id ?? q(ctx, 'concept') }));
      case 'winners': return run(ctx, (org) => concepts.listWinners(sb, org, query(ctx)));
      case 'formats': return run(ctx, (org) => c.listFormats(sb, org, query(ctx)));
      case 'scrapes': return run(ctx, (org) => research.listScrapes(sb, org, query(ctx)));
      case 'competitor-ads': return run(ctx, (org) => research.listCompetitorAds(sb, org, query(ctx)));
      case 'reviews': return run(ctx, (org) => research.listReviews(sb, org, query(ctx)));
      default: notFound(ctx);
    }
  },
  POST: async (ctx) => {
    const sb = ctx.supabase;
    const id = q(ctx, 'id');
    const action = q(ctx, 'action');
    const body = ctx.body ?? {};
    const actor = actorOf(ctx);
    switch (q(ctx, 'resource')) {
      case 'discover':
        await assertManager(ctx);
        return run(ctx, (org) => importMetaDiscoverAds(sb, org, body));
      case 'linkedin-scan':
        await assertManager(ctx, 'Only a workspace owner or admin can manage the LinkedIn scan');
        if (body.action === 'configure') return run(ctx, (org) => configureLinkedInCreativeScan(sb, org, body));
        if (body.action === 'run') return run(ctx, (org) => queueLinkedInCreativeScan(sb, org), 202);
        throw new ApiError('Choose configure or run', 400);
      case 'voc': return run(ctx, (org) => c.addVoc(sb, org, body, actor), 201);
      case 'angles': return run(ctx, (org) => c.upsertAngles(sb, org, body, actor));
      case 'hooks': return run(ctx, (org) => c.upsertHooks(sb, org, body, actor));
      case 'briefs':
        if (!id) return run(ctx, (org) => c.createBriefs(sb, org, body, actor), 201);
        if (action === 'to-idea') return run(ctx, (org) => c.briefToIdea(sb, org, id, body), 201);
        if (action === 'link') return run(ctx, (org) => c.linkAsset(sb, org, { ...body, brief: id }, actor));
        return notFound(ctx);
      case 'tests':
        if (!id) return run(ctx, (org) => c.createTest(sb, org, body, actor), 201);
        if (action === 'decide') return run(ctx, (org) => c.decideTest(sb, org, { ...body, test: id }, actor));
        return notFound(ctx);
      case 'ad-connection':
        await assertManager(ctx);
        if (body.method === 'managed_oauth') return run(ctx, (org) => meta.startManagedOAuth(sb, org, ctx.caller.user_id ?? null));
        if (body.method === 'oauth') return run(ctx, (org) => meta.startOAuth(sb, org, body, ctx.caller.user_id ?? null));
        if (body.method === 'token' || body.token) return run(ctx, (org) => meta.connectWithToken(sb, org, body, ctx.caller.user_id ?? null));
        throw new ApiError('method must be "token" (with token) or "oauth" (with app_id and app_secret)', 400);
      case 'meta-operations': {
        await assertManager(ctx);
        const capability = body.capability;
        if (!meta.isMetaOperation(capability)) throw new ApiError('Choose a Meta feature to connect.', 400);
        if (action === 'connect') return run(ctx, (org) => meta.startManagedOAuth(sb, org, ctx.caller.user_id ?? null, capability));
        if (action === 'disconnect' && capability !== 'campaigns') return run(ctx, (org) => meta.disconnectMetaPages(sb, org, capability));
        return notFound(ctx);
      }
      case 'meta-campaigns': {
        await assertManager(ctx);
        return run(ctx, async (org) => {
          const ad = await meta.metaCampaignAccess(sb, org, body.account);
          if (action === 'create') return campaigns.createMetaCampaign(ad.id, ad.token, body);
          if (action === 'update') return campaigns.updateMetaCampaign(ad.id, ad.token, id ?? '', body);
          if (action === 'update-adset') return campaigns.updateMetaAdSet(ad.id, ad.token, id ?? '', body);
          if (action === 'create-adset' || action === 'create-page-ad' || action === 'update-page-ad') {
            const page = await meta.getMetaOperationPage(sb, org, 'campaigns', body.page);
            if (action === 'create-adset') return campaigns.createMetaPageAdSet(ad.id, ad.token, page.id, body);
            if (action === 'update-page-ad') return campaigns.updateMetaPageAd(ad.id, ad.token, page.id, id ?? '', body);
            return campaigns.createMetaPageAd(ad.id, ad.token, page.id, page.accessToken, body);
          }
          return notFound(ctx);
        });
      }
      case 'meta-leads': {
        await assertManager(ctx);
        const form = body.form;
        if (action !== 'import' || typeof form !== 'string') return notFound(ctx);
        return run(ctx, async (org) => {
          const page = await meta.getMetaOperationPage(sb, org, 'leads', body.page);
          const after = typeof body.after === 'string' ? body.after : undefined;
          return importMetaFormLeads(sb, org, page.id, page.accessToken, form, { after, test: body.test === true });
        });
      }
      case 'meta-comments': {
        await assertManager(ctx);
        return run(ctx, async (org) => {
          const page = await meta.getMetaOperationPage(sb, org, 'comments', body.page);
          const target = { postId: body.post, commentId: body.comment, after: body.after };
          if (action === 'publish') return comments.publishPageComment(page, { ...target, message: body.message, parentCommentId: body.parent });
          if (action === 'edit') return comments.editPageComment(page, { ...target, message: body.message });
          if (action === 'delete') return comments.deletePageComment(page, { ...target, confirm: body.confirm });
          if (action === 'visibility') return comments.setPageCommentHidden(page, { ...target, hidden: body.hidden });
          return notFound(ctx);
        });
      }
      case 'ad-accounts':
        await assertManager(ctx);
        return run(ctx, (org) => meta.setAccounts(sb, org, body));
      case 'ads':
        if (id && action === 'link') {
          return run(ctx, async (org) => {
            const { data: ad } = await sb.from('ads').select('name').eq('organization_id', org).eq('external_ad_id', id).maybeSingle();
            return c.linkAsset(sb, org, { brief: body.brief ?? body.brief_id, external_ad_id: id, ad_name: body.ad_name ?? ad?.name }, actor);
          });
        }
        return notFound(ctx);
      case 'ads-sync': return run(ctx, (org) => meta.syncOrg(sb, org));
      case 'requests': return run(ctx, (org) => c.queueRequest(sb, org, body, actor), 201);
      case 'concepts':
        if (!id) return run(ctx, (org) => c.upsertConcepts(sb, org, body, actor));
        if (action === 'handoff') return run(ctx, (org) => concepts.getConceptHandoff(sb, org, id));
        if (action === 'learning') return run(ctx, (org) => concepts.recordConceptLearning(sb, org, id, body));
        if (action === 'visual') return run(ctx, (org) => concepts.generateConceptVisual(sb, org, { ...body, concept: id }));
        if (action === 'launch') return run(ctx, (org) => concepts.launchConcept(sb, org, { ...body, concept: id }, actor), 201);
        return notFound(ctx);
      case 'formats': return run(ctx, (org) => c.upsertFormats(sb, org, body, actor));
      case 'generate': return run(ctx, (org) => concepts.generateAny(sb, org, body, actor), 201);
      case 'scrapes':
        if (!id) return run(ctx, (org) => research.quoteScrape(sb, org, body, actor), 201);
        if (action === 'confirm') {
          await assertManager(ctx);
          return run(ctx, (org) => research.confirmScrape(sb, org, id, actor));
        }
        if (action === 'cancel') return run(ctx, (org) => research.cancelScrape(sb, org, id));
        return notFound(ctx);
      default: notFound(ctx);
    }
  },
  PATCH: async (ctx) => {
    if (q(ctx, 'resource') !== 'briefs' || !q(ctx, 'id')) notFound(ctx);
    return run(ctx, (org) => c.updateBrief(ctx.supabase, org, q(ctx, 'id'), ctx.body ?? {}));
  },
  DELETE: async (ctx) => {
    if (q(ctx, 'resource') === 'ad-connection') {
      await assertManager(ctx);
      return run(ctx, (org) => meta.disconnect(ctx.supabase, org));
    }
    if (q(ctx, 'resource') !== 'voc') notFound(ctx);
    return run(ctx, (org) => c.deleteVoc(ctx.supabase, org, (ctx.body ?? {}).ids));
  },
}));
