/**
 * Oxylabs, on the organization's own account. Two products, picked by what the org saved:
 *
 * Web API (an API key, the default; https://developers.oxylabs.io/products/web-api):
 *   POST https://webapi.oxylabs.io/v1/scrape, Authorization: Bearer <key>
 *     { url, output: ['html'], run_js? }                   → results[0].html
 *   POST https://webapi.oxylabs.io/v1/search
 *     { query, max_results (1-20) }                         → results[] { url, title, outline[] }
 *
 * Web Scraper API (older accounts: API username + password, HTTP Basic auth):
 *   POST https://realtime.oxylabs.io/v1/queries
 *   { source: 'universal', url, render?: 'html' }          → results[0].content = the page HTML
 *   { source: 'google_search', query, parse: true, … }     → results[0].content.results.organic[]
 *
 * Credentials live in api_keys (provider 'oxylabs'). A key alone is a Web API key. A key with a
 * password in metadata.secondary_key_encrypted (the Porkbun pattern) is a Web Scraper API
 * username + password. Agency children inherit them.
 *
 * Only public pages are fetched: fund websites and funding announcements. Callers must not point
 * this at sites whose terms forbid scraping (LinkedIn, Crunchbase, PitchBook): see BLOCKED_HOSTS.
 */
import { decryptApiKey } from './llm-client.ts';
import { resolveApiKey } from './resolve-api-key.ts';

const SCRAPER_ENDPOINT = 'https://realtime.oxylabs.io/v1/queries';
const WEB_API = 'https://webapi.oxylabs.io/v1';
/** Oxylabs recommends a long client timeout; rendered pages can take a minute. */
const DEFAULT_TIMEOUT_MS = 90_000;

/** Never fetched through this client, even when a search result points there. */
export const BLOCKED_HOSTS = [
  'linkedin.com', 'crunchbase.com', 'pitchbook.com', 'cbinsights.com', 'tracxn.com', 'dealroom.co',
  'facebook.com', 'instagram.com', 'x.com', 'twitter.com',
];

export type OxylabsCreds =
  | { kind: 'web_api'; apiKey: string }
  | { kind: 'scraper'; username: string; password: string };

export class OxylabsError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export class OxylabsMissingKeyError extends OxylabsError {
  constructor() { super('Add your Oxylabs API key in Settings > Integrations.'); }
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

export function isBlockedUrl(url: string): boolean {
  const h = hostOf(url);
  return !h || BLOCKED_HOSTS.some((b) => h === b || h.endsWith(`.${b}`));
}

export async function oxylabsCreds(supabase: any, organizationId: string): Promise<OxylabsCreds> {
  const key = await resolveApiKey(supabase, organizationId, 'oxylabs');
  if (!key?.key_encrypted) throw new OxylabsMissingKeyError();
  const first = await decryptApiKey(key.key_encrypted);
  const secret = key.metadata?.secondary_key_encrypted;
  return secret
    ? { kind: 'scraper', username: first, password: await decryptApiKey(secret) }
    : { kind: 'web_api', apiKey: first };
}

/** The Authorization header for either product. */
export function authHeader(creds: OxylabsCreds): string {
  return creds.kind === 'web_api' ? `Bearer ${creds.apiKey}` : `Basic ${btoa(`${creds.username}:${creds.password}`)}`;
}

async function query(creds: OxylabsCreds, url: string, body: Record<string, unknown>, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader(creds) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new OxylabsError(`Oxylabs did not answer in time (${(e as Error).name === 'TimeoutError' ? 'timeout' : (e as Error).message}).`);
  }
  if (res.status === 401 || res.status === 403) throw new OxylabsError('Oxylabs rejected the API key. Check it in Settings > Integrations.', res.status);
  if (res.status === 429) throw new OxylabsError('Oxylabs is rate limiting this account, or its monthly quota is used up. The job will retry.', 429);
  if (!res.ok) throw new OxylabsError(`Oxylabs answered ${res.status}: ${(await res.text()).slice(0, 200)}`, res.status);
  return await res.json();
}

/** Fetch a page's HTML. render=true runs JavaScript (slower, needed for most fund sites). */
export async function fetchPage(creds: OxylabsCreds, url: string, opts: { render?: boolean; timeoutMs?: number } = {}): Promise<{ html: string; status: number | null }> {
  if (isBlockedUrl(url)) throw new OxylabsError(`Not fetching ${hostOf(url) || url}: that site is excluded.`);
  if (creds.kind === 'web_api') {
    const data = await query(creds, `${WEB_API}/scrape`, { url, output: ['html'], ...(opts.render ? { run_js: true } : {}) }, opts.timeoutMs);
    const html = data?.results?.[0]?.html;
    return { html: typeof html === 'string' ? html : '', status: typeof data?.status === 'number' ? data.status : null };
  }
  const data = await query(creds, SCRAPER_ENDPOINT, { source: 'universal', url, ...(opts.render ? { render: 'html' } : {}) }, opts.timeoutMs);
  const r = data?.results?.[0];
  const content = r?.content;
  return { html: typeof content === 'string' ? content : '', status: typeof r?.status_code === 'number' ? r.status_code : null };
}

export type SerpResult = { url: string; title: string; desc: string };

/** Web search results, best first. Field names are read defensively. */
export async function googleSearch(creds: OxylabsCreds, q: string, opts: { limit?: number; timeoutMs?: number } = {}): Promise<SerpResult[]> {
  const limit = opts.limit ?? 10;
  if (creds.kind === 'web_api') {
    const data = await query(creds, `${WEB_API}/search`, { query: q.slice(0, 2048), max_results: Math.min(20, Math.max(1, limit)) }, opts.timeoutMs ?? 60_000);
    const items: any[] = Array.isArray(data?.results) ? data.results : [];
    return items
      .map((o) => ({ url: String(o?.url ?? ''), title: String(o?.title ?? ''), desc: Array.isArray(o?.outline) ? o.outline.join(' ') : String(o?.outline ?? o?.snippet ?? '') }))
      .filter((o) => /^https?:\/\//.test(o.url))
      .slice(0, limit);
  }
  const data = await query(creds, SCRAPER_ENDPOINT, { source: 'google_search', query: q, parse: true }, opts.timeoutMs ?? 60_000);
  const content = data?.results?.[0]?.content;
  const organic: any[] = content?.results?.organic ?? content?.organic ?? [];
  return organic
    .map((o) => ({ url: String(o?.url ?? o?.link ?? ''), title: String(o?.title ?? ''), desc: String(o?.desc ?? o?.description ?? o?.snippet ?? '') }))
    .filter((o) => /^https?:\/\//.test(o.url))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// HTML → text and links (no DOM library in the edge runtime; good enough for LLM extraction)

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e] ?? (e.startsWith('#') ? String.fromCharCode(Number(e.slice(1).replace(/^x/i, '0x')) || 32) : m));

export function htmlToText(html: string, max = 40_000): string {
  return decode(html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/section|\/article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, max);
}

export type PageLink = { href: string; text: string };

/** Absolute http(s) links with their visible text (or img alt / aria-label / title). */
export function extractLinks(html: string, baseUrl: string, max = 1500): PageLink[] {
  const out: PageLink[] = [];
  const seen = new Set<string>();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const attrs = m[1];
    const hrefM = attrs.match(/href\s*=\s*["']([^"'#][^"']*)["']/i);
    if (!hrefM) continue;
    let href: string;
    try { href = new URL(decode(hrefM[1]), baseUrl).toString(); } catch { continue; }
    if (!/^https?:\/\//.test(href)) continue;
    const inner = m[2];
    const alt = inner.match(/alt\s*=\s*["']([^"']+)["']/i)?.[1] ?? attrs.match(/(?:aria-label|title)\s*=\s*["']([^"']+)["']/i)?.[1] ?? '';
    const text = (htmlToText(inner, 200) || decode(alt)).replace(/\s+/g, ' ').trim();
    const k = `${href}|${text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ href, text });
  }
  return out;
}
