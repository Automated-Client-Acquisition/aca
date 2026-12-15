import { collectArchiveAds, parseArchivePageIds } from './meta-ad-library.ts';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

Deno.test('accepts distinct advertiser IDs and validates the Ad Library URL origin', () => {
  equal(parseArchivePageIds([
    '123', 'https://www.facebook.com/ads/library/?country=GB&view_all_page_id=123',
    'https://facebook.com/ads/library/?view_all_page_id=456',
  ]), ['123', '456']);
  for (const bad of [
    'https://facebook.com.example.org/ads/library/?view_all_page_id=123',
    'https://facebook.com/ads/library/?id=123', 'https://facebook.com/not-the-library?view_all_page_id=123',
  ]) {
    let rejected = false;
    try { parseArchivePageIds([bad]); } catch { rejected = true; }
    equal(rejected, true);
  }
});

Deno.test('collects only requested Pages from Meta over a token-free URL and deduplicates results', async () => {
  const calls: URL[] = [];
  const first = { id: '90', page_id: '123', page_name: 'Example SaaS', ad_creative_bodies: [null, 'One line'], publisher_platforms: ['FACEBOOK', 'INSTAGRAM'] };
  const subscriber = await collectArchiveAds('sample-credential', ['123'], async (input, init) => {
    const url = new URL(String(input));
    equal(url.origin, 'https://graph.facebook.com');
    equal(url.searchParams.get('access_token'), null);
    equal(new Headers(init?.headers).get('Authorization'), 'Bearer sample-credential');
    calls.push(url);
    return Response.json(calls.length === 1
      ? { data: [first, { id: '95', page_id: '999' }], paging: { next: 'https://elsewhere.test/', cursors: { after: 'cursor-a' } } }
      : { data: [first, { id: '91', page_id: '123' }] });
  });
  equal(JSON.parse(calls[0].searchParams.get('search_page_ids') ?? '[]'), ['123']);
  const countries = JSON.parse(calls[0].searchParams.get('ad_reached_countries') ?? '[]');
  equal([countries.includes('GB'), countries.includes('FR'), countries.includes('US')], [true, true, false]);
  equal(calls[1].searchParams.get('after'), 'cursor-a');
  equal(subscriber.ads.map((ad) => ad.ad_archive_id), ['90', '91']);
  equal(subscriber.ads[0].body, 'One line');
  equal(subscriber.ads[0].platforms, ['facebook', 'instagram']);
  equal(subscriber.capped, false);
});

Deno.test('maps token failures without leaking Meta’s response or the credential', async () => {
  let failure: unknown;
  try {
    await collectArchiveAds('sample-credential', ['123'], async () => Response.json({
      error: { code: 190, message: 'Should not surface sample-credential' },
    }, { status: 400 }));
  } catch (error) {
    failure = error;
  }
  equal((failure as { status?: number })?.status, 403);
  equal(String(failure).includes('sample-credential'), false);
});
