import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { CreativeError, text } from './creative-strategy.ts';

const ARCHIVE_ENDPOINT = 'https://graph.facebook.com/v27.0/ads_archive';
const COUNTRIES = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
  'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB'];
const MAX_PAGES = 4;
const PAGE_SIZE = 24;
const META_FIELDS = [
  'id', 'page_id', 'page_name', 'ad_creative_bodies', 'ad_creative_link_titles',
  'ad_delivery_start_time', 'ad_delivery_stop_time', 'publisher_platforms',
].join(',');
const ID = /^\d{1,32}$/;

interface ArchiveAd {
  id?: string;
  page_id?: string;
  page_name?: string;
  ad_creative_bodies?: string[];
  ad_creative_link_titles?: string[];
  ad_delivery_start_time?: string;
  ad_delivery_stop_time?: string;
  publisher_platforms?: string[];
}

interface ArchiveResponse {
  data?: ArchiveAd[];
  paging?: { next?: string; cursors?: { after?: string } };
  error?: { code?: number; is_transient?: boolean };
}

function accessToken(orgId: string): string | undefined {
  if (Deno.env.get('META_AD_LIBRARY_ORGANIZATION_ID')?.trim() !== orgId) return undefined;
  return Deno.env.get('META_AD_LIBRARY_ACCESS_TOKEN')?.trim() || undefined;
}

export function parseArchivePageIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 10) {
    throw new CreativeError('Enter one to ten advertiser page IDs or Meta Ad Library page links.');
  }
  const ids = value.map((entry) => {
    const raw = typeof entry === 'string' ? entry.trim() : '';
    if (ID.test(raw)) return raw;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new CreativeError('Enter a numeric Facebook Page ID or a Meta Ad Library advertiser link.');
    }
    const pageId = url.searchParams.get('view_all_page_id') ?? '';
    if (url.protocol !== 'https:' || !['www.facebook.com', 'facebook.com', 'business.facebook.com'].includes(url.hostname)
      || url.username || url.password || !/^\/ads\/library\/?$/.test(url.pathname) || !ID.test(pageId)) {
      throw new CreativeError('Use a Meta Ad Library advertiser link containing view_all_page_id.');
    }
    return pageId;
  });
  return [...new Set(ids)];
}

function normalizeAd(ad: ArchiveAd, requestedPages: Set<string>) {
  if (!ad || typeof ad.id !== 'string' || !ID.test(ad.id) || !ad.page_id || !requestedPages.has(ad.page_id)) return null;
  const normalizedText = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) || null : null;
  const firstText = (values: unknown, limit: number) => Array.isArray(values)
    ? values.map((value) => normalizedText(value, limit)).find(Boolean) ?? null : null;
  const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString() : null;
  return {
    ad_archive_id: ad.id,
    page_id: ad.page_id,
    page_name: normalizedText(ad.page_name, 200),
    body: firstText(ad.ad_creative_bodies, 4000),
    title: firstText(ad.ad_creative_link_titles, 400),
    started_at: date(ad.ad_delivery_start_time),
    ended_at: date(ad.ad_delivery_stop_time),
    platforms: Array.isArray(ad.publisher_platforms)
      ? [...new Set(ad.publisher_platforms.filter((item) => typeof item === 'string').map((item) => item.toLowerCase()))].slice(0, 10)
      : [],
  };
}

export async function collectArchiveAds(token: string, pageIds: string[], fetchPage: typeof fetch = fetch) {
  const params = new URLSearchParams({
    ad_type: 'ALL', ad_active_status: 'ALL',
    ad_reached_countries: JSON.stringify(COUNTRIES), search_page_ids: JSON.stringify(pageIds),
    fields: META_FIELDS, limit: '50',
    ad_delivery_date_min: new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10),
  });
  const requestedPages = new Set(pageIds);
  const ads = new Map<string, NonNullable<ReturnType<typeof normalizeAd>>>();
  const cursors = new Set<string>();
  const signal = AbortSignal.timeout(35_000);
  for (let page = 0; page < MAX_PAGES; page++) {
    let response: Response;
    let payload: ArchiveResponse;
    try {
      response = await fetchPage(`${ARCHIVE_ENDPOINT}?${params}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        redirect: 'error',
        signal,
      });
      payload = await response.json();
    } catch {
      throw new CreativeError('The Meta Ad Library could not be reached. Try again shortly.', 502);
    }
    if (!response.ok || payload?.error) {
      const rawCode = payload?.error?.code;
      const code = Number.isSafeInteger(rawCode) ? rawCode : undefined;
      if (code === 190 || response.status === 401) {
        throw new CreativeError('Meta rejected the Ad Library token. Check its expiration and app access.', 403);
      }
      if ([4, 17, 613].includes(code ?? 0) || response.status === 429) {
        throw new CreativeError('Meta rate-limited the Ad Library import. Try again later.', 429);
      }
      if (code === 10 || code === 200 || response.status === 403) {
        throw new CreativeError('The Meta user or app lacks Ad Library API access. Complete Meta’s identity and app setup.', 403);
      }
      throw new CreativeError(`Meta could not complete the Ad Library query${code ? ` (code ${code})` : ''}.`, 502);
    }
    if (!Array.isArray(payload?.data)) throw new CreativeError('Meta returned an unexpected Ad Library response.', 502);
    for (const raw of payload.data) {
      const ad = normalizeAd(raw, requestedPages);
      if (ad && !ads.has(ad.ad_archive_id)) ads.set(ad.ad_archive_id, ad);
    }
    if (!payload.paging?.next || !payload.data.length) return { ads: [...ads.values()], capped: false };
    const after = payload.paging.cursors?.after;
    if (!after || cursors.has(after)) throw new CreativeError('Meta returned an invalid Ad Library page cursor.', 502);
    cursors.add(after);
    params.set('after', after);
  }
  return { ads: [...ads.values()], capped: true };
}

export async function importMetaDiscoverAds(supabase: SupabaseClient, orgId: string, input: { page_ids?: unknown }) {
  const pageIds = parseArchivePageIds(input.page_ids);
  const token = accessToken(orgId);
  if (!token) throw new CreativeError('Meta Ad Library access is not configured for this workspace.', 503);

  const { ads, capped } = await collectArchiveAds(token, pageIds);
  if (!ads.length) return { imported: 0, capped };
  const saved = await supabase.rpc('save_meta_discover_ads', { p_org: orgId, p_ads: ads });
  if (saved.error) throw new CreativeError('Ads were found but could not be saved to the workspace.', 500);
  return { imported: Number(saved.data ?? 0), capped };
}

export async function listMetaDiscoverAds(supabase: SupabaseClient, orgId: string, input: { q?: unknown; brand?: unknown; page?: unknown }) {
  const q = text(input.q, 'q', 150);
  const brand = text(input.brand, 'brand', 32);
  if (brand && !ID.test(brand)) throw new CreativeError('brand must be a Facebook Page ID.');
  const rawPage = Number(input.page ?? 1);
  if (!Number.isSafeInteger(rawPage) || rawPage < 1 || rawPage > 10_000) throw new CreativeError('Invalid Discover page.');
  const start = (rawPage - 1) * PAGE_SIZE;
  let page = supabase.from('competitor_ads')
    .select('id, ad_archive_id, page_id, page_name, body, title, started_at, ended_at, platforms', { count: 'exact' })
    .eq('organization_id', orgId).not('meta_archive_seen_at', 'is', null);
  if (brand) page = page.eq('page_id', brand);
  if (q) page = page.ilike('discover_search_text', `%${q.replace(/[\\%_]/g, '\\$&')}%`);

  const [results, brands, lastImported] = await Promise.all([
    page.order('started_at', { ascending: false, nullsFirst: false }).order('id').range(start, start + PAGE_SIZE - 1),
    supabase.rpc('get_meta_discover_brands', { p_org: orgId }),
    supabase.from('competitor_ads').select('meta_archive_seen_at')
      .eq('organization_id', orgId).not('meta_archive_seen_at', 'is', null)
      .order('meta_archive_seen_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (results.error || brands.error || lastImported.error) throw new CreativeError('Could not load the Discover feed.', 500);
  return {
    configured: !!accessToken(orgId),
    ads: (results.data ?? []).map((ad) => ({
      ...ad, source_url: `https://www.facebook.com/ads/library/?id=${encodeURIComponent(ad.ad_archive_id)}`,
    })),
    brands: brands.data ?? [],
    total: results.count ?? 0, page: rawPage, page_size: PAGE_SIZE,
    last_imported_at: lastImported.data?.meta_archive_seen_at ?? null,
  };
}
