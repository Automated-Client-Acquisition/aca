import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { searchParametersV2, searchPeopleV2, toV1Profile, toV2PeopleBody } from './search-v2.ts';
import { UnipileV2Client } from './v2-client.ts';

function fakeClient(reply: unknown, seen: { url?: string; init?: RequestInit }[]) {
  return new UnipileV2Client({
    apiKey: 'k',
    maxRetries: 0,
    fetch: (input, init) => {
      seen.push({ url: input, init });
      return Promise.resolve(new Response(JSON.stringify(reply), { status: 200 }));
    },
  });
}

Deno.test('toV2PeopleBody drops api/category and renames company', () => {
  assertEquals(
    toV2PeopleBody({ api: 'classic', category: 'people', keywords: 'head of sales', company: ['1'], location: [], industry: ['4'] }),
    { keywords: 'head of sales', current_company: ['1'], industry: ['4'] },
  );
});

Deno.test('toV1Profile adds the v1 names beside the v2 ones', () => {
  const p = toV1Profile({ id: 'ACo1', display_name: 'Jane Doe', profile_url: 'https://linkedin.com/in/jane', public_picture_url: 'pic', relations_count: 500 });
  assertEquals(p.name, 'Jane Doe');
  assertEquals(p.public_profile_url, 'https://linkedin.com/in/jane');
  assertEquals(p.profile_picture_url, 'pic');
  assertEquals(p.connections_count, 500);
  assertEquals(p.display_name, 'Jane Doe');
});

Deno.test('searchPeopleV2 posts a URL search to the classic route and reads the v2 envelope', async () => {
  const seen: { url?: string; init?: RequestInit }[] = [];
  const client = fakeClient({ data: [{ id: 'ACo1', display_name: 'Jane Doe' }], next_cursor: 'c2', total_count: 120 }, seen);
  const page = await searchPeopleV2(client, 'acc_1', 'classic', { url: 'https://www.linkedin.com/search/results/people/?keywords=x', cursor: 'c1', limit: 50 });
  assertEquals(seen[0].url, 'https://api.unipile.com/v2/acc_1/linkedin/search?cursor=c1');
  assertEquals(JSON.parse(String(seen[0].init?.body)), { url: 'https://www.linkedin.com/search/results/people/?keywords=x' });
  assertEquals(page.items[0].name, 'Jane Doe');
  assertEquals(page.cursor, 'c2');
  assertEquals(page.total, 120);
});

Deno.test('searchPeopleV2 uses the Sales Navigator people route with a limit on the first page', async () => {
  const seen: { url?: string; init?: RequestInit }[] = [];
  const client = fakeClient({ data: [] }, seen);
  const page = await searchPeopleV2(client, 'acc_1', 'sales_navigator', { body: { keywords: 'cfo' }, limit: 50 });
  assertEquals(seen[0].url, 'https://api.unipile.com/v2/acc_1/linkedin/sales-navigator/search/people?limit=50');
  assertEquals(page.cursor, null);
  assertEquals(page.total, null);
});

Deno.test('searchParametersV2 reads data[] into id/name pairs', async () => {
  const seen: { url?: string; init?: RequestInit }[] = [];
  const client = fakeClient({ data: [{ id: '103644278', title: 'United States' }, { id: '', title: 'x' }] }, seen);
  const params = await searchParametersV2(client, 'acc_1', 'classic', 'LOCATION', 'United States');
  assertEquals(seen[0].url, 'https://api.unipile.com/v2/acc_1/linkedin/search/parameters?type=LOCATION&keywords=United+States&limit=50');
  assertEquals(params, [{ id: '103644278', name: 'United States' }]);
});
