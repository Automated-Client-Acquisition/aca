/**
 * Company pages a LinkedIn account manages, cached on unipile_accounts.metadata
 * (`company_pages`: [{ id, name }], `company_pages_at`: ISO time).
 *
 * Unipile v2 rate-limits every route per connected account. On 2026-11-27 its limiter refused
 * GET /linkedin/company/pages after 100 calls ("We only allow 100 requests. Retry in 20 hours"):
 * every Scheduler load and every post create listed the pages live, and every page post listed
 * them again before publishing, so a batch of drafts spent the quota the page posts needed.
 * Listing and publishing now read this cache and go to LinkedIn only once it is a day old, or
 * when a post names a page the cache doesn't list.
 *
 * A member who lost admin rights in the last day still passes the cached check; LinkedIn itself
 * refuses to post as a page the member doesn't administer, so the post fails there instead.
 */

export const PAGE_LIST_TTL_MS = 24 * 3600 * 1000;

export interface CachedPage {
  id: string;
  name: string;
}

// deno-lint-ignore no-explicit-any
type Supabase = any;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** The cached page list and whether it is younger than PAGE_LIST_TTL_MS. Null when nothing is cached. */
export function readPageCache(metadata: unknown, now = Date.now()): { pages: CachedPage[]; fresh: boolean } | null {
  const m = record(metadata);
  if (!Array.isArray(m.company_pages)) return null;
  const at = typeof m.company_pages_at === 'string' ? Date.parse(m.company_pages_at) : NaN;
  const pages = m.company_pages.flatMap((raw) => {
    const p = record(raw);
    return typeof p.id === 'string' && /^\d+$/.test(p.id) && typeof p.name === 'string' ? [{ id: p.id, name: p.name }] : [];
  });
  const age = now - at;
  return { pages, fresh: Number.isFinite(age) && age >= 0 && age < PAGE_LIST_TTL_MS };
}

/** The metadata keys that store `pages` as the cache, stamped `now`. */
export function pageCachePatch(pages: CachedPage[], now = new Date()): Record<string, unknown> {
  return { company_pages: pages.map(({ id, name }) => ({ id, name })), company_pages_at: now.toISOString() };
}

/** Merges `patch` into unipile_accounts.metadata, re-reading first so metadata written meanwhile is kept. Best effort. */
export async function patchAccountMetadata(supabase: Supabase, accountRowId: string, patch: Record<string, unknown>): Promise<void> {
  try {
    const { data } = await supabase.from('unipile_accounts').select('metadata').eq('id', accountRowId).maybeSingle();
    const metadata = { ...record(data?.metadata), ...patch };
    await supabase.from('unipile_accounts').update({ metadata }).eq('id', accountRowId);
  } catch { /* the cache is best effort */ }
}

/**
 * Throws `missing()` unless the account manages `organizationId`. A fresh cache that lists the
 * page answers without calling LinkedIn; otherwise the live list decides and refreshes the cache.
 * Returns where the answer came from.
 */
export async function assertManagedPage(
  supabase: Supabase,
  account: { id: string; metadata?: unknown },
  organizationId: string,
  listLive: () => Promise<CachedPage[]>,
  missing: () => Error,
): Promise<'cache' | 'live'> {
  const cached = readPageCache(account.metadata);
  if (cached?.fresh && cached.pages.some((p) => p.id === organizationId)) return 'cache';
  const pages = await listLive();
  await patchAccountMetadata(supabase, account.id, pageCachePatch(pages));
  if (!pages.some((p) => p.id === organizationId)) throw missing();
  return 'live';
}
