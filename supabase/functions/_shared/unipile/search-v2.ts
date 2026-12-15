/**
 * LinkedIn search on Unipile v2, for unipile_accounts rows with api_version = 'v2'.
 *
 * v1 had one route (`POST /api/v1/linkedin/search` with `api` + `category`). v2 splits it per product
 * (docs/planning/unipile-v2-reference.md §3.4):
 * - Search from a URL:  POST /v2/{account_id}/linkedin[/sales-navigator|/recruiter]/search  { url }
 * - People by filters:  POST /v2/{account_id}/linkedin[/sales-navigator|/recruiter]/search/people
 * - Filter parameters:  GET  /v2/{account_id}/linkedin[/sales-navigator|/recruiter]/search/parameters?type&keywords
 *
 * Lists come back as `{ data, next_cursor?, total_count? }`. Classic people search is cursor-only
 * (10 per page); Sales Navigator and Recruiter take offset/limit.
 *
 * Results are mapped back to the v1 field names the import already reads, so the rest of the
 * import (dedupe, contacts, list members) runs unchanged for both versions.
 */

import { accountPath, type UnipileV2Client } from './v2-client.ts';

export type LinkedInSearchProduct = 'classic' | 'sales_navigator' | 'recruiter';

const PRODUCT_PREFIX: Record<LinkedInSearchProduct, string> = {
  classic: '/linkedin',
  sales_navigator: '/linkedin/sales-navigator',
  recruiter: '/linkedin/recruiter',
};

interface V2List<T> {
  data?: T[];
  next_cursor?: string | null;
  total_count?: number;
}

export interface V2SearchPage {
  items: Record<string, unknown>[];
  cursor: string | null;
  total: number | null;
}

/** Path of a search route for a product, e.g. searchPath('acc_1', 'classic', '/search/people'). */
export function searchPath(accountId: string, product: LinkedInSearchProduct, suffix: string): string {
  return accountPath(accountId, `${PRODUCT_PREFIX[product] ?? PRODUCT_PREFIX.classic}${suffix}`);
}

/**
 * v1 people-search body → v2 body. `api` and `category` are gone, `company` became
 * `current_company`; Sales Navigator and Recruiter take `{ include: [...] }` objects for ID filters.
 */
export function toV2PeopleBody(
  v1Body: Record<string, unknown>,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...v1Body };
  delete body.api;
  delete body.category;
  if (body.company !== undefined && body.current_company === undefined) {
    body.current_company = body.company;
  }
  delete body.company;
  for (const key of Object.keys(body)) {
    const value = body[key];
    if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) delete body[key];
  }
  return body;
}

/** A v2 PeopleSearchResult with the v1 names the import reads added beside the v2 ones. */
export function toV1Profile(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...item };
  if (out.name === undefined && typeof item.display_name === 'string') out.name = item.display_name;
  if (out.public_profile_url === undefined && typeof item.profile_url === 'string') {
    out.public_profile_url = item.profile_url;
  }
  if (out.profile_picture_url === undefined && typeof item.public_picture_url === 'string') {
    out.profile_picture_url = item.public_picture_url;
  }
  if (out.connections_count === undefined && item.relations_count !== undefined) {
    out.connections_count = item.relations_count;
  }
  return out;
}

/**
 * One page of a LinkedIn people search. Pass `url` for "search from URL", otherwise `body`
 * (already in v2 shape, see toV2PeopleBody). Pass the previous page's `cursor` to continue.
 */
export async function searchPeopleV2(
  client: UnipileV2Client,
  accountId: string,
  product: LinkedInSearchProduct,
  request: { url?: string; body?: Record<string, unknown>; cursor?: string | null; limit?: number },
): Promise<V2SearchPage> {
  const path = searchPath(accountId, product, request.url ? '/search' : '/search/people');
  const query: Record<string, string | number | undefined> = {};
  if (request.cursor) query.cursor = request.cursor;
  // Classic people search ignores offset/limit and pages 10 at a time by cursor.
  if (product !== 'classic' && !request.cursor && request.limit) query.limit = request.limit;

  const list = await client.post<V2List<Record<string, unknown>>>(path, {
    query,
    body: request.url ? { url: request.url } : (request.body ?? {}),
  });

  return {
    items: (list?.data ?? []).map(toV1Profile),
    cursor: list?.next_cursor || null,
    total: typeof list?.total_count === 'number' ? list.total_count : null,
  };
}

/** Filter IDs (locations, industries, companies…) for a parameter type, as { id, name }. */
export async function searchParametersV2(
  client: UnipileV2Client,
  accountId: string,
  product: LinkedInSearchProduct,
  type: string,
  keywords: string,
  limit = 50,
): Promise<Array<{ id: string; name: string; urn?: string }>> {
  const list = await client.get<V2List<Record<string, unknown>> | Record<string, unknown>[]>(
    searchPath(accountId, product, '/search/parameters'),
    { query: { type, keywords, limit } },
  );
  const items = Array.isArray(list) ? list : (list?.data ?? (list as Record<string, unknown>)?.items as Record<string, unknown>[] ?? []);
  return items
    .map((p) => ({
      id: String(p.id ?? p.urn ?? p.value ?? ''),
      name: String(p.title ?? p.name ?? p.text ?? p.label ?? ''),
      ...(typeof p.urn === 'string' ? { urn: p.urn } : {}),
    }))
    .filter((p) => p.id && p.name);
}
