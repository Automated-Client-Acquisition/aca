import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { assertManagedPage, PAGE_LIST_TTL_MS, pageCachePatch, readPageCache } from './linkedin-page-cache.ts';

const PAGES = [{ id: '111', name: 'Page A' }, { id: '222', name: 'Page B' }];

/** Just enough of supabase-js for patchAccountMetadata: one unipile_accounts row. */
function fakeSupabase(metadata: Record<string, unknown> = {}) {
  const row = { metadata };
  const writes: Record<string, unknown>[] = [];
  const client = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { metadata: row.metadata } }) }) }),
      update: (values: { metadata: Record<string, unknown> }) => ({
        eq: () => { row.metadata = values.metadata; writes.push(values.metadata); return Promise.resolve({ error: null }); },
      }),
    }),
  };
  return { client, row, writes };
}

Deno.test('readPageCache: fresh, stale, missing and malformed', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const at = (ms: number) => new Date(now - ms).toISOString();
  assertEquals(readPageCache({ company_pages: PAGES, company_pages_at: at(3600_000) }, now), { pages: PAGES, fresh: true });
  assertEquals(readPageCache({ company_pages: PAGES, company_pages_at: at(PAGE_LIST_TTL_MS + 1) }, now)?.fresh, false);
  assertEquals(readPageCache({ company_pages: PAGES }, now)?.fresh, false);
  assertEquals(readPageCache({}, now), null);
  assertEquals(readPageCache(null, now), null);
  // Bad entries are dropped, never trusted.
  assertEquals(readPageCache({ company_pages: [{ id: 'abc', name: 'x' }, { id: '333' }, 'junk', PAGES[0]], company_pages_at: at(0) }, now)?.pages, [PAGES[0]]);
});

Deno.test('assertManagedPage: a fresh cache listing the page makes no live call', async () => {
  const { client, writes } = fakeSupabase();
  let live = 0;
  const source = await assertManagedPage(client, { id: 'acc', metadata: pageCachePatch(PAGES) }, '222',
    () => { live++; return Promise.resolve(PAGES); }, () => new Error('missing'));
  assertEquals(source, 'cache');
  assertEquals(live, 0);
  assertEquals(writes.length, 0);
});

Deno.test('assertManagedPage: a stale cache goes live and is refreshed, keeping other metadata', async () => {
  const stale = pageCachePatch(PAGES, new Date(Date.now() - PAGE_LIST_TTL_MS - 60_000));
  const { client, row } = fakeSupabase({ ...stale, page_logos: { '111': 'https://logo' } });
  let live = 0;
  const source = await assertManagedPage(client, { id: 'acc', metadata: stale }, '111',
    () => { live++; return Promise.resolve([...PAGES, { id: '333', name: 'Page C' }]); }, () => new Error('missing'));
  assertEquals(source, 'live');
  assertEquals(live, 1);
  assertEquals(readPageCache(row.metadata)?.fresh, true);
  assertEquals(readPageCache(row.metadata)?.pages.length, 3);
  assertEquals(row.metadata.page_logos, { '111': 'https://logo' });
});

Deno.test('assertManagedPage: a page the fresh cache lacks is checked live', async () => {
  const { client } = fakeSupabase();
  let live = 0;
  const source = await assertManagedPage(client, { id: 'acc', metadata: pageCachePatch(PAGES) }, '333',
    () => { live++; return Promise.resolve([{ id: '333', name: 'New page' }]); }, () => new Error('missing'));
  assertEquals(source, 'live');
  assertEquals(live, 1);
});

Deno.test('assertManagedPage: throws when the live list lacks the page, and still saves the list', async () => {
  const { client, row } = fakeSupabase();
  await assertRejects(
    () => assertManagedPage(client, { id: 'acc', metadata: {} }, '999', () => Promise.resolve(PAGES), () => new Error('no longer manages')),
    Error, 'no longer manages');
  assertEquals(readPageCache(row.metadata)?.pages, PAGES);
});

Deno.test('assertManagedPage: a live failure propagates (no cached answer to fall back on)', async () => {
  const { client } = fakeSupabase();
  await assertRejects(
    () => assertManagedPage(client, { id: 'acc', metadata: {} }, '111', () => Promise.reject(new Error('We only allow 100 requests')), () => new Error('missing')),
    Error, 'We only allow 100 requests');
});
