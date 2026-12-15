import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { ApiError } from './rest-api.ts';

interface LinkedInThumbnail {
  url: string;
  kind: 'image' | 'video' | 'document';
  alt: string | null;
}

const FINDINGS = 'linkedin_creative_findings';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const MAX_FINDINGS = 10;
const MAX_HTML_BYTES = 512 * 1024;
const CONCURRENCY = 4;
const HALF_DAY_MS = 12 * 60 * 60 * 1_000;
const RETRY_DELAY_MS = 10 * 60 * 1_000;

export function linkedInThumbnailEmbed(value: string | null): string | null {
  const post = value ? URL.parse(value) : null;
  if (!post || post.protocol !== 'https:' || !/^(?:[a-z]{2,3}\.)?linkedin\.com$/.test(post.hostname) ||
    post.username || post.password || post.port) return null;
  const feed = /^\/feed\/update\/(urn:li:(?:activity|share|ugcPost):\d{10,22})\/?$/.exec(post.pathname);
  const slug = /^\/posts\/[^/]*-activity-(\d{10,22})(?:-[\w-]+)?\/?$/.exec(post.pathname);
  const urn = feed?.[1] ?? (slug ? `urn:li:activity:${slug[1]}` : null);
  return urn ? `https://www.linkedin.com/embed/feed/update/${urn}?collapsed=1` : null;
}

function decodeAttribute(value: string): string {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#34|#38|#x27|#x22|#x26);/gi, (entity) => {
    switch (entity.toLowerCase()) {
      case '&lt;': return '<';
      case '&gt;': return '>';
      case '&quot;': case '&#34;': case '&#x22;': return '"';
      case '&apos;': case '&#39;': case '&#x27;': return "'";
      default: return '&';
    }
  });
}

function attributes(tag: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    values.set(match[1].toLowerCase(), decodeAttribute(match[2] ?? match[3] ?? ''));
  }
  return values;
}

/** Limit accepted assets to known creative renditions on the LinkedIn media CDN. */
function creativeAsset(value: unknown): { url: string; kind: LinkedInThumbnail['kind'] } | null {
  if (typeof value !== 'string' || value.length > 4_096) return null;
  const asset = URL.parse(value);
  if (!asset || asset.protocol !== 'https:' || asset.hostname !== 'media.licdn.com' ||
    asset.username || asset.password || asset.port || asset.hash ||
    !asset.pathname.startsWith('/dms/image/')) return null;
  if (/\/videocover[-_/]/i.test(asset.pathname)) return { url: asset.href, kind: 'video' };
  if (/\/(?:document[-_](?:cover|preview)|feedshare-document)[-_/]/i.test(asset.pathname)) {
    return { url: asset.href, kind: 'document' };
  }
  if (/\/(?:feedshare-(?:image|shrink)|image-shrink)[-_/]/i.test(asset.pathname)) {
    return { url: asset.href, kind: 'image' };
  }
  return null;
}

function meaningfulAlt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const alt = value.trim().replace(/\s+/g, ' ').slice(0, 250);
  return alt && !/^no alternative text/i.test(alt) ? alt : null;
}

/** Public embeds include an image rendition or a poster. Profile photos and brand marks do not qualify. */
export function parseLinkedInThumbnail(html: string): LinkedInThumbnail | null {
  let image: LinkedInThumbnail | null = null;
  for (const tag of html.matchAll(/<(meta|img|video)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const name = tag[1].toLowerCase();
    const attrs = attributes(tag[0]);
    if (name === 'video') {
      const asset = creativeAsset(attrs.get('poster') ?? attrs.get('data-poster-url'));
      if (asset) return { url: asset.url, kind: 'video', alt: null };
      continue;
    }

    const isPostImage = name === 'meta' && attrs.get('property') === 'og:image';
    const value = isPostImage ? attrs.get('content') : name === 'img' ? attrs.get('data-delayed-url') ?? attrs.get('src') : null;
    const asset = creativeAsset(value);
    if (!asset) continue;
    if (asset.kind === 'video') return { ...asset, alt: null };
    if (!image || (image.url === asset.url && !image.alt)) {
      image = { ...asset, alt: meaningfulAlt(attrs.get('alt')) };
    }
  }
  return image;
}

async function readLimitedHtml(response: Response): Promise<string> {
  const stream = response.body?.getReader();
  if (!stream) return '';
  const decoder = new TextDecoder();
  let total = 0;
  let html = '';
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) return html + decoder.decode();
      total += value.byteLength;
      if (total > MAX_HTML_BYTES) throw new Error('LinkedIn embed exceeds the thumbnail size limit');
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    await stream.cancel().catch(() => undefined);
    stream.releaseLock();
  }
}

const inFlight = new Map<string, Promise<LinkedInThumbnail | null>>();

function fetchLinkedInThumbnail(embed: string): Promise<LinkedInThumbnail | null> {
  const pending = inFlight.get(embed);
  if (pending) return pending;
  const lookup = (async () => {
    const response = await fetch(embed, {
      redirect: 'error',
      headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6_000),
    });
    if (response.status === 404 || response.status === 410) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      throw new Error('LinkedIn embed response is unavailable');
    }
    return parseLinkedInThumbnail(await readLimitedHtml(response));
  })().finally(() => inFlight.delete(embed));
  inFlight.set(embed, lookup);
  return lookup;
}

function cachedThumbnail(value: unknown): LinkedInThumbnail | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const asset = creativeAsset(item.url);
  if (!asset || (item.kind !== 'image' && item.kind !== 'video' && item.kind !== 'document')) return null;
  return { url: asset.url, kind: item.kind, alt: meaningfulAlt(item.alt) };
}

export async function getLinkedInFindingThumbnails(sb: SupabaseClient, org: string, value?: string) {
  const ids = [...new Set((value ?? '').split(',').map((id) => id.toLowerCase()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_FINDINGS || ids.some((id) => !UUID.test(id))) {
    throw new ApiError('Provide up to 10 LinkedIn finding IDs', 400);
  }

  const { data: rows, error } = await sb.from(FINDINGS)
    .select('id,url,thumbnail,thumbnail_expires_at').eq('organization_id', org).in('id', ids);
  if (error) throw new ApiError('Could not load LinkedIn thumbnails', 500);
  const now = Date.now();
  const thumbnails: Record<string, LinkedInThumbnail | null> = {};
  const findings = rows ?? [];
  for (let offset = 0; offset < findings.length; offset += CONCURRENCY) {
    await Promise.all(findings.slice(offset, offset + CONCURRENCY).map(async (row) => {
      const cached = cachedThumbnail(row.thumbnail);
      if (Date.parse(row.thumbnail_expires_at ?? '') > now) {
        thumbnails[row.id] = cached;
        return;
      }

      const embed = linkedInThumbnailEmbed(row.url);
      if (!embed) {
        thumbnails[row.id] = null;
        return;
      }

      let thumbnail = cached;
      let ttl = HALF_DAY_MS;
      try {
        thumbnail = await fetchLinkedInThumbnail(embed);
      } catch {
        ttl = RETRY_DELAY_MS;
      }
      thumbnails[row.id] = thumbnail;
      const { error: cacheError } = await sb.from(FINDINGS).update({
        thumbnail,
        thumbnail_expires_at: new Date(now + ttl).toISOString(),
      }).eq('organization_id', org).eq('id', row.id).eq('url', row.url);
      if (cacheError) console.warn('Could not cache LinkedIn finding thumbnail');
    }));
  }
  return { thumbnails };
}
