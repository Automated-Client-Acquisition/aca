/**
 * Creative strategist, phase 3: competitor ads and reviews through Apify.
 *
 * Every scrape is two steps. quoteScrape stores a row with the estimated cost; nothing
 * runs. confirmScrape starts the Apify run capped at that quote (maxTotalChargeUsd),
 * because Apify spend is the customer's money and a cap is not consent. finishScrape
 * (the creative-scrapes cron, or a GET of the run) ingests the dataset when it's done.
 *
 *   meta_ad_library  curious_coder/facebook-ads-library-scraper  $0.00075/ad
 *   trustpilot       automation-lab/trustpilot                   $0.0005/review + $0.005/run
 *   g2               automation-lab/g2-scraper                   $0.005/review  + $0.01/run
 *   google_maps      compass/Google-Maps-Reviews-Scraper         $0.00045/review
 *
 * Competitor ads that ran 90+ days are "proven": somebody kept paying for them, so the
 * angle works. They're evidence {type: competitor_ad} for angles and feed generation.
 * Reviews become customer quotes (voc_snippets, source "review") through mine_voc or
 * the in-app "Pull quotes" generation, which keeps only quotes found verbatim.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey } from './unipile-client.ts';
import { CreativeError } from './creative-strategy.ts';
import type { Actor } from './workspace-context.ts';

const APIFY = 'https://api.apify.com/v2';
const QUOTE_TTL_MS = 60 * 60_000;
export const PROVEN_DAYS = 90;

export type Source = 'meta_ad_library' | 'trustpilot' | 'g2' | 'google_maps';
export const SOURCES: Source[] = ['meta_ad_library', 'trustpilot', 'g2', 'google_maps'];

interface SourceSpec {
  kind: 'competitor_ads' | 'reviews';
  actor: string;
  label: string;
  perItem: number;
  perRun: number;
  /** Items the actor may return beyond the limit (curious_coder: "up to 30"). */
  overshoot: number;
  defaultMax: number;
  maxMax: number;
  target: string;
}

export const SPECS: Record<Source, SourceSpec> = {
  meta_ad_library: {
    kind: 'competitor_ads', actor: 'curious_coder~facebook-ads-library-scraper', label: 'Meta Ad Library',
    perItem: 0.00075, perRun: 0.0005, overshoot: 30, defaultMax: 100, maxMax: 1000,
    target: 'a Facebook page URL (best) or the brand name to search',
  },
  trustpilot: {
    kind: 'reviews', actor: 'automation-lab~trustpilot', label: 'Trustpilot',
    perItem: 0.0005, perRun: 0.005, overshoot: 0, defaultMax: 200, maxMax: 2000,
    target: 'the company domain (example.com) or its Trustpilot URL',
  },
  g2: {
    kind: 'reviews', actor: 'automation-lab~g2-scraper', label: 'G2',
    perItem: 0.005, perRun: 0.01, overshoot: 0, defaultMax: 100, maxMax: 1000,
    target: 'the G2 product URL or slug (g2.com/products/<slug>/reviews)',
  },
  google_maps: {
    kind: 'reviews', actor: 'compass~Google-Maps-Reviews-Scraper', label: 'Google reviews',
    perItem: 0.00045, perRun: 0.0005, overshoot: 0, defaultMax: 200, maxMax: 2000,
    target: 'the Google Maps place URL',
  },
};

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/** What a run can cost at most: the run fee plus every item up to the limit, rounded up to a cent. */
export function quoteFor(source: Source, maxItems: number): number {
  const s = SPECS[source];
  return Math.ceil((s.perRun + s.perItem * (maxItems + s.overshoot)) * 100) / 100;
}

/** The actor input for a target. focus "complaints" asks for 1-3 star reviews where the actor can filter. */
export function actorInput(source: Source, target: string, maxItems: number, focus: 'all' | 'complaints' | 'praise' = 'all'): Record<string, unknown> {
  const t = target.trim();
  if (source === 'meta_ad_library') {
    const url = /^https?:\/\//i.test(t)
      ? t
      : `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&q=${encodeURIComponent(t)}&search_type=keyword_unordered&media_type=all`;
    return {
      urls: [{ url }], count: maxItems, limitPerSource: maxItems,
      'scrapePageAds.activeStatus': 'all', 'scrapePageAds.sortBy': 'impressions_desc', 'scrapePageAds.countryCode': 'ALL',
    };
  }
  if (source === 'trustpilot') {
    return {
      companyUrls: [t], maxReviewsPerCompany: maxItems, languages: ['en'], sort: 'recency', includeCompanyInfo: false,
      ...(focus === 'complaints' ? { stars: ['1', '2', '3'] } : focus === 'praise' ? { stars: ['4', '5'] } : {}),
    };
  }
  if (source === 'g2') {
    return {
      mode: 'product_reviews', productUrls: [t], maxReviews: maxItems, sortReviews: 'newest',
      ...(focus === 'complaints' ? { maxStarRating: 3 } : focus === 'praise' ? { minStarRating: 4 } : {}),
    };
  }
  if (!/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(t)) throw new CreativeError('Google reviews need the Google Maps place URL');
  return {
    startUrls: [{ url: t }], maxReviews: maxItems, language: 'en', personalData: false,
    reviewsSort: focus === 'complaints' ? 'lowestRanking' : focus === 'praise' ? 'highestRanking' : 'newest',
  };
}

const str = (v: unknown, max = 4000): string | null => {
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  return s ? s.slice(0, max) : null;
};
const when = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  const d = Number.isFinite(n) && n > 1e9 ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

/** One Ad Library item → a competitor_ads row (tolerates snake_case and camelCase field names). */
export function adRow(item: any): Record<string, unknown> | null {
  const id = str(item?.ad_archive_id ?? item?.adArchiveID ?? item?.adArchiveId ?? item?.id, 100);
  if (!id) return null;
  const snap = item?.snapshot ?? {};
  const card = Array.isArray(snap.cards) ? snap.cards[0] ?? {} : {};
  const video = Array.isArray(snap.videos) ? snap.videos[0] ?? {} : {};
  const image = Array.isArray(snap.images) ? snap.images[0] ?? {} : {};
  const bodyRaw = snap.body?.text ?? snap.body?.markup?.__html ?? (typeof snap.body === 'string' ? snap.body : null) ?? card.body ?? item?.ad_creative_body ?? item?.body;
  const started = when(item?.start_date ?? item?.startDate ?? item?.start_date_formatted);
  const ended = when(item?.end_date ?? item?.endDate ?? item?.end_date_formatted);
  const platforms = item?.publisher_platform ?? item?.publisherPlatform ?? [];
  return {
    ad_archive_id: id,
    page_name: str(item?.page_name ?? item?.pageName ?? snap.page_name, 200),
    page_id: str(item?.page_id ?? item?.pageId ?? snap.page_id, 100),
    body: str(typeof bodyRaw === 'string' ? bodyRaw.replace(/<[^>]+>/g, '') : null, 4000),
    title: str(snap.title ?? card.title, 400),
    cta: str(snap.cta_text ?? card.cta_text, 100),
    link_url: str(snap.link_url ?? card.link_url, 1000),
    display_format: str(snap.display_format, 40),
    media_url: str(video.video_hd_url ?? video.video_sd_url ?? image.original_image_url ?? card.original_image_url, 2000),
    thumbnail_url: str(video.video_preview_image_url ?? image.resized_image_url ?? image.original_image_url ?? card.resized_image_url ?? card.original_image_url, 2000),
    platforms: Array.isArray(platforms) ? platforms.map((p: unknown) => String(p).toLowerCase()).slice(0, 8) : [],
    variants: Number.isFinite(Number(item?.collation_count)) ? Number(item.collation_count) : null,
    started_at: started,
    ended_at: ended,
    is_active: typeof item?.is_active === 'boolean' ? item.is_active : typeof item?.isActive === 'boolean' ? item.isActive : null,
  };
}

/** Days an ad ran (until now when still active). */
export function daysRunning(ad: { started_at?: string | null; ended_at?: string | null; is_active?: boolean | null }, now = Date.now()): number | null {
  if (!ad.started_at) return null;
  const end = ad.is_active === false && ad.ended_at ? new Date(ad.ended_at).getTime() : now;
  return Math.max(0, Math.floor((end - new Date(ad.started_at).getTime()) / 86400_000));
}

/** One review item of a source → a customer_reviews row. */
export function reviewRow(source: Source, item: any): Record<string, unknown> | null {
  if (source === 'trustpilot') {
    const body = str(item?.text, 6000);
    const id = str(item?.reviewId ?? item?.id ?? item?.reviewUrl, 200);
    if (!body || !id) return null;
    return { external_id: id, rating: num(item?.rating), title: str(item?.title, 400), body, url: str(item?.reviewUrl, 1000), published_at: when(item?.publishedDate) };
  }
  if (source === 'g2') {
    const parts = [item?.pros && `Likes: ${item.pros}`, item?.cons && `Dislikes: ${item.cons}`, item?.problemsSolved && `Problems solved: ${item.problemsSolved}`].filter(Boolean).join('\n');
    const body = str(item?.reviewText ?? parts, 6000) ?? str(parts, 6000);
    const id = str(item?.reviewId, 200);
    if (!body || !id) return null;
    return {
      external_id: id, rating: num(item?.starRating), title: str(item?.title, 400), body,
      pros: str(item?.pros, 3000), cons: str(item?.cons, 3000), problems_solved: str(item?.problemsSolved, 3000),
      switched_from: str(item?.switchedFromOtherProduct ?? (Array.isArray(item?.switchedFromProducts) ? item.switchedFromProducts.map((p: any) => p?.name).filter(Boolean).join(', ') : null), 300),
      reviewer_role: str(item?.companySegmentLabel, 100),
      url: str(item?.url, 1000), published_at: when(item?.publishedAt ?? item?.submittedAt),
    };
  }
  if (source === 'google_maps') {
    const body = str(item?.textTranslated ?? item?.text, 6000);
    const id = str(item?.reviewId ?? item?.reviewUrl, 200);
    if (!body || !id) return null;
    return { external_id: id, rating: num(item?.stars), title: null, body, url: str(item?.reviewUrl, 1000), published_at: when(item?.publishedAtDate) };
  }
  return null;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n;
}

// ---------------------------------------------------------------------------
// Apify
// ---------------------------------------------------------------------------

/** The org's own Apify key, else the platform key (same order as the other Apify features). */
async function apifyToken(supabase: SupabaseClient, orgId: string): Promise<string> {
  const enc = Deno.env.get('ENCRYPTION_KEY');
  if (enc) {
    const { data } = await supabase.from('api_keys').select('key_encrypted').eq('organization_id', orgId).eq('provider', 'apify').eq('is_valid', true).maybeSingle();
    if (data?.key_encrypted) {
      try { return await decryptApiKey(data.key_encrypted, enc); } catch { /* fall through to the platform key */ }
    }
  }
  const t = Deno.env.get('APIFY_TOKEN') || Deno.env.get('APIFY_API_TOKEN');
  if (!t) throw new CreativeError('No Apify key: add yours in Settings → Integrations.', 402);
  return t;
}

async function apify(path: string, token: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${APIFY}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const type = body?.error?.type ?? '';
    const msg = body?.error?.message ?? `Apify error ${res.status}`;
    if (type === 'platform-feature-disabled' || /usage hard limit/i.test(msg)) throw new CreativeError('Apify\'s monthly usage limit is reached on this account. Raise it in Apify, then try again.', 402);
    if (res.status === 401) throw new CreativeError('Apify rejected the API key. Update it in Settings → Integrations.', 401);
    if (type === 'concurrent-runs-limit-exceeded') throw new CreativeError('Too many Apify runs at once. Try again in a few minutes.', 429);
    throw new CreativeError(msg, res.status >= 500 ? 502 : 400);
  }
  return body?.data ?? body;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

const SCRAPE_SELECT = 'id, kind, source, target, target_label, whose, competitor_id, max_items, quote_usd, status, items_ingested, cost_usd, error, created_by_label, confirmed_by_label, created_at, confirmed_at, finished_at';

async function competitorRow(supabase: SupabaseClient, orgId: string, ref: unknown) {
  if (!ref) return null;
  const v = String(ref).trim();
  const base = () => supabase.from('workspace_competitors').select('id, name, domain').eq('organization_id', orgId);
  let data: any = null;
  if (/^[0-9a-f-]{36}$/i.test(v)) data = (await base().eq('id', v).maybeSingle()).data;
  else {
    data = (await base().ilike('domain', v.replace(/^https?:\/\//, '').replace(/\/.*$/, '')).limit(1).maybeSingle()).data
      ?? (await base().ilike('name', v).limit(1).maybeSingle()).data;
  }
  if (!data) throw new CreativeError(`competitor "${v}" isn't in this workspace's competitor list (add it to workspace memory first)`, 404);
  return data as { id: string; name: string | null; domain: string };
}

/** Remembered targets: settings.research_sources.{own|competitors[id]}[source]. */
async function rememberedTarget(supabase: SupabaseClient, orgId: string, source: Source, competitorId: string | null): Promise<string | null> {
  const { data } = await supabase.from('creative_settings').select('research_sources').eq('organization_id', orgId).maybeSingle();
  const rs = (data as any)?.research_sources ?? {};
  return (competitorId ? rs.competitors?.[competitorId]?.[source] : rs.own?.[source]) ?? null;
}

async function rememberTarget(supabase: SupabaseClient, orgId: string, source: Source, competitorId: string | null, target: string) {
  const { data } = await supabase.from('creative_settings').select('research_sources').eq('organization_id', orgId).maybeSingle();
  const rs = { ...((data as any)?.research_sources ?? {}) };
  if (competitorId) rs.competitors = { ...(rs.competitors ?? {}), [competitorId]: { ...(rs.competitors?.[competitorId] ?? {}), [source]: target } };
  else rs.own = { ...(rs.own ?? {}), [source]: target };
  await supabase.from('creative_settings').upsert({ organization_id: orgId, research_sources: rs }, { onConflict: 'organization_id' });
}

/**
 * Step 1: the quote. Nothing runs and nothing is charged.
 * input: { source, competitor? (id, name or domain; omit for your own reviews), target?, max_items?, focus? }
 */
export async function quoteScrape(supabase: SupabaseClient, orgId: string, input: Record<string, unknown>, actor: Actor) {
  const source = String(input.source ?? '') as Source;
  if (!SOURCES.includes(source)) throw new CreativeError(`source must be one of ${SOURCES.join(', ')}`);
  const spec = SPECS[source];
  const competitor = await competitorRow(supabase, orgId, input.competitor ?? input.competitor_id);
  const whose = competitor ? 'competitor' : 'own';
  if (spec.kind === 'competitor_ads' && !competitor) throw new CreativeError('Competitor ads need a competitor (id, name or domain)');
  let target = String(input.target ?? '').trim() || (await rememberedTarget(supabase, orgId, source, competitor?.id ?? null)) || '';
  if (!target && competitor) target = source === 'meta_ad_library' ? (competitor.name ?? competitor.domain) : source === 'trustpilot' ? competitor.domain : '';
  if (!target) throw new CreativeError(`target is required: ${spec.target}`);
  const maxItems = Math.min(Math.max(Math.round(Number(input.max_items) || spec.defaultMax), 10), spec.maxMax);
  const focus = (['complaints', 'praise'].includes(String(input.focus)) ? input.focus : 'all') as 'all' | 'complaints' | 'praise';
  const actorIn = actorInput(source, target, maxItems, focus);
  const quote = quoteFor(source, maxItems);
  const { data, error } = await supabase.from('creative_scrapes').insert({
    organization_id: orgId, kind: spec.kind, source, target: target.slice(0, 500),
    target_label: competitor ? (competitor.name ?? competitor.domain) : 'Us', whose, competitor_id: competitor?.id ?? null,
    actor: spec.actor, input: actorIn, max_items: maxItems, quote_usd: quote, status: 'quoted', created_by_label: actor.label,
  }).select(SCRAPE_SELECT).single();
  if (error) throw new CreativeError(error.message, 500);
  return {
    scrape: data,
    quote_usd: quote,
    what: `${spec.label}: up to ${maxItems} ${spec.kind === 'competitor_ads' ? 'ads' : 'reviews'} from ${target}${focus !== 'all' ? ` (${focus})` : ''}.`,
    price: `$${spec.perItem} per ${spec.kind === 'competitor_ads' ? 'ad' : 'review'}${spec.perRun ? ` + $${spec.perRun} per run` : ''}; the run is capped at the quote.`,
    next_step: 'Nothing runs until it is confirmed: confirm_scrape { id } (the quote expires in an hour).',
  };
}

/** Step 2: start the run, capped at the quote. */
export async function confirmScrape(supabase: SupabaseClient, orgId: string, id: unknown, actor: Actor) {
  const { data: s } = await supabase.from('creative_scrapes').select('*').eq('organization_id', orgId).eq('id', String(id ?? '')).maybeSingle();
  if (!s) throw new CreativeError('scrape not found in this workspace', 404);
  if (s.status !== 'quoted') throw new CreativeError(`This scrape is already ${s.status}`, 409);
  if (Date.now() - new Date(s.created_at).getTime() > QUOTE_TTL_MS) {
    await supabase.from('creative_scrapes').update({ status: 'expired' }).eq('id', s.id);
    throw new CreativeError('The quote expired (older than an hour). Ask for a new one.', 409);
  }
  const token = await apifyToken(supabase, orgId);
  const spec = SPECS[s.source as Source];
  const run = await apify(`/acts/${spec.actor}/runs?maxItems=${s.max_items + spec.overshoot}&maxTotalChargeUsd=${Number(s.quote_usd)}`, token, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s.input),
  });
  const { data, error } = await supabase.from('creative_scrapes').update({
    status: 'running', apify_run_id: run.id, dataset_id: run.defaultDatasetId, confirmed_at: new Date().toISOString(), confirmed_by_label: actor.label,
  }).eq('id', s.id).eq('status', 'quoted').select(SCRAPE_SELECT).single();
  if (error) throw new CreativeError(error.message, 500);
  await rememberTarget(supabase, orgId, s.source as Source, s.competitor_id, s.target);
  return { scrape: data, next_step: 'It runs on Apify now (usually 1 to 5 minutes); results land on their own.' };
}

export async function cancelScrape(supabase: SupabaseClient, orgId: string, id: unknown) {
  const { data: s } = await supabase.from('creative_scrapes').select('*').eq('organization_id', orgId).eq('id', String(id ?? '')).maybeSingle();
  if (!s) throw new CreativeError('scrape not found in this workspace', 404);
  if (s.status === 'running' && s.apify_run_id) {
    try { await apify(`/actor-runs/${s.apify_run_id}/abort`, await apifyToken(supabase, orgId), { method: 'POST' }); } catch { /* finishScrape picks up whatever it got */ }
    return { cancelled: true, note: 'Asked Apify to stop; anything it already collected is still saved.' };
  }
  if (s.status !== 'quoted') throw new CreativeError(`This scrape is already ${s.status}`, 409);
  await supabase.from('creative_scrapes').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', s.id);
  return { cancelled: true };
}

/** If the Apify run is done, ingest its dataset and close the scrape. Returns the scrape. */
export async function finishScrape(supabase: SupabaseClient, scrape: any) {
  if (scrape.status !== 'running' || !scrape.apify_run_id) return scrape;
  const token = await apifyToken(supabase, scrape.organization_id);
  const run = await apify(`/actor-runs/${scrape.apify_run_id}`, token);
  const done = ['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(run.status);
  if (!done) return scrape;
  const items: any[] = [];
  for (let offset = 0; offset < 5000; offset += 1000) {
    const page = await apify(`/datasets/${scrape.dataset_id ?? run.defaultDatasetId}/items?clean=true&format=json&limit=1000&offset=${offset}`, token);
    const arr = Array.isArray(page) ? page : [];
    items.push(...arr);
    if (arr.length < 1000) break;
  }
  const source = scrape.source as Source;
  let ingested = 0;
  if (SPECS[source].kind === 'competitor_ads') {
    const rows = items.map(adRow).filter(Boolean).map((r) => ({
      ...r, organization_id: scrape.organization_id, competitor_id: scrape.competitor_id, scrape_id: scrape.id, last_seen_at: new Date().toISOString(),
    }));
    const seen = new Set<string>();
    const unique = rows.filter((r: any) => !seen.has(r.ad_archive_id) && seen.add(r.ad_archive_id));
    for (let i = 0; i < unique.length; i += 500) {
      const { error } = await supabase.from('competitor_ads').upsert(unique.slice(i, i + 500), { onConflict: 'organization_id,ad_archive_id' });
      if (error) throw new CreativeError(error.message, 500);
    }
    ingested = unique.length;
  } else {
    const rows = items.map((it) => reviewRow(source, it)).filter(Boolean).map((r) => ({
      ...r, organization_id: scrape.organization_id, competitor_id: scrape.competitor_id, scrape_id: scrape.id,
      platform: source, whose: scrape.whose, subject: scrape.target_label,
    }));
    const seen = new Set<string>();
    const unique = rows.filter((r: any) => !seen.has(r.external_id) && seen.add(r.external_id));
    for (let i = 0; i < unique.length; i += 500) {
      const { error } = await supabase.from('customer_reviews').upsert(unique.slice(i, i + 500), { onConflict: 'organization_id,platform,external_id', ignoreDuplicates: true });
      if (error) throw new CreativeError(error.message, 500);
    }
    ingested = unique.length;
  }
  const cost = Number(run.usageTotalUsd);
  const ok = run.status === 'SUCCEEDED' || ingested > 0;
  const { data } = await supabase.from('creative_scrapes').update({
    status: ok ? 'succeeded' : 'failed', items_ingested: ingested, cost_usd: Number.isFinite(cost) ? Math.round(cost * 10000) / 10000 : null,
    error: ok ? (run.status === 'SUCCEEDED' ? null : `Apify run ${run.status.toLowerCase()} after ${ingested} items`) : `Apify run ${run.status.toLowerCase()}${run.statusMessage ? `: ${run.statusMessage}` : ''}`.slice(0, 500),
    finished_at: new Date().toISOString(),
  }).eq('id', scrape.id).eq('status', 'running').select(SCRAPE_SELECT).single();
  return data ?? scrape;
}

/** Cron: finish every running scrape whose run is done. */
export async function tickScrapes(supabase: SupabaseClient) {
  const { data } = await supabase.from('creative_scrapes').select('*').eq('status', 'running').order('confirmed_at').limit(25);
  const out: any[] = [];
  for (const s of data ?? []) {
    try {
      const r = await finishScrape(supabase, s);
      out.push({ id: s.id, status: r.status, items: r.items_ingested });
    } catch (e) {
      out.push({ id: s.id, error: e instanceof Error ? e.message : String(e) });
      // A run Apify can't find any more (or a run older than a day) won't finish: close it.
      if (Date.now() - new Date(s.confirmed_at ?? s.created_at).getTime() > 86400_000) {
        await supabase.from('creative_scrapes').update({ status: 'failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 500), finished_at: new Date().toISOString() }).eq('id', s.id);
      }
    }
  }
  return { checked: out.length, results: out };
}

/** Scrapes, newest first; running ones are checked (and finished) on the way. */
export async function listScrapes(supabase: SupabaseClient, orgId: string, opts: { limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 20, 1), 100);
  const { data, error } = await supabase.from('creative_scrapes').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(limit);
  if (error) throw new CreativeError(error.message, 500);
  const rows = [];
  for (const s of data ?? []) {
    let r = s;
    if (s.status === 'running' && Date.now() - new Date(s.confirmed_at ?? s.created_at).getTime() > 30_000) {
      try { r = { ...s, ...(await finishScrape(supabase, s)) }; } catch { /* the cron retries */ }
    }
    if (r.status === 'quoted' && Date.now() - new Date(r.created_at).getTime() > QUOTE_TTL_MS) r = { ...r, status: 'expired' };
    const { input: _input, apify_run_id: _run, dataset_id: _ds, organization_id: _org, actor: _actor, ...pub } = r;
    rows.push(pub);
  }
  const spend = rows.filter((r: any) => r.cost_usd !== null).reduce((n: number, r: any) => n + Number(r.cost_usd), 0);
  const [{ data: comps }, { data: settings }] = await Promise.all([
    supabase.from('workspace_competitors').select('id, name, domain').eq('organization_id', orgId).order('created_at'),
    supabase.from('creative_settings').select('research_sources').eq('organization_id', orgId).maybeSingle(),
  ]);
  return {
    scrapes: rows, spend_usd_shown: Math.round(spend * 100) / 100,
    competitors: comps ?? [], remembered_targets: (settings as any)?.research_sources ?? {},
    sources: Object.fromEntries(SOURCES.map((s) => [s, { label: SPECS[s].label, kind: SPECS[s].kind, target: SPECS[s].target, per_item_usd: SPECS[s].perItem, default_max: SPECS[s].defaultMax }])) };
}

/** Competitor ads, longest-running first; proven = ran PROVEN_DAYS+ days. */
export async function listCompetitorAds(supabase: SupabaseClient, orgId: string, opts: { competitor?: unknown; proven?: unknown; active?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 60, 1), 300);
  let q = supabase.from('competitor_ads').select('id, competitor_id, ad_archive_id, page_name, body, title, cta, link_url, display_format, thumbnail_url, media_url, platforms, variants, started_at, ended_at, is_active, last_seen_at')
    .eq('organization_id', orgId).order('started_at', { ascending: true, nullsFirst: false }).limit(1000);
  if (opts.competitor) q = q.eq('competitor_id', (await competitorRow(supabase, orgId, opts.competitor))!.id);
  if (opts.active === true || opts.active === 'true') q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const { data: comps } = await supabase.from('workspace_competitors').select('id, name, domain').eq('organization_id', orgId);
  const nameOf = new Map((comps ?? []).map((c: any) => [c.id, c.name ?? c.domain]));
  let ads = (data ?? []).map((a: any) => {
    const days = daysRunning(a);
    return { ...a, competitor: nameOf.get(a.competitor_id) ?? a.page_name, days_running: days, proven: days !== null && days >= PROVEN_DAYS };
  });
  if (opts.proven === true || opts.proven === 'true') ads = ads.filter((a) => a.proven);
  ads.sort((a, b) => (b.days_running ?? -1) - (a.days_running ?? -1));
  return {
    ads: ads.slice(0, limit),
    proven: ads.filter((a) => a.proven).length,
    total: ads.length,
    how_to_use: `An ad that ran ${PROVEN_DAYS}+ days is one the competitor kept paying for: its angle and hook work. Cite it as evidence {type: "competitor_ad", id: <ad id>} and borrow the structure, never the words.`,
  };
}

export async function listReviews(supabase: SupabaseClient, orgId: string, opts: { whose?: unknown; unmined?: unknown; platform?: unknown; max_rating?: unknown; limit?: unknown } = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
  let q = supabase.from('customer_reviews').select('id, platform, whose, subject, rating, title, body, pros, cons, problems_solved, switched_from, reviewer_role, url, published_at, mined_at')
    .eq('organization_id', orgId).order('published_at', { ascending: false, nullsFirst: false }).limit(limit);
  if (opts.whose === 'own' || opts.whose === 'competitor') q = q.eq('whose', opts.whose);
  if (opts.platform) q = q.eq('platform', String(opts.platform));
  if (opts.unmined === true || opts.unmined === 'true') q = q.is('mined_at', null);
  if (opts.max_rating) q = q.lte('rating', Number(opts.max_rating));
  const { data, error } = await q;
  if (error) throw new CreativeError(error.message, 500);
  const { count: unmined } = await supabase.from('customer_reviews').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).is('mined_at', null);
  return {
    reviews: data ?? [],
    unmined: unmined ?? 0,
    how_to_use: 'Pull verbatim quotes into voice of customer (add_voc with source "review" and source_ref {review_id}). Competitors\' 1-3 star reviews are objections and alternatives you can flip; your own 5-star reviews are proof.',
  };
}

export async function markReviewsMined(supabase: SupabaseClient, orgId: string, ids: string[]) {
  if (!ids.length) return;
  for (let i = 0; i < ids.length; i += 200) {
    await supabase.from('customer_reviews').update({ mined_at: new Date().toISOString() }).eq('organization_id', orgId).in('id', ids.slice(i, i + 200));
  }
}
