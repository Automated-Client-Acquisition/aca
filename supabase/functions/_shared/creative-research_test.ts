import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { actorInput, adRow, daysRunning, quoteFor, reviewRow } from './creative-research.ts';
import { isVerbatim } from './creative-generate.ts';

Deno.test('quotes are the most a run can cost, rounded up to a cent', () => {
  // 100 ads + the "up to 30 extra" the actor may return, at $0.00075, + run fee
  assertEquals(quoteFor('meta_ad_library', 100), 0.1);
  assertEquals(quoteFor('trustpilot', 200), 0.11);   // 0.005 + 200 × 0.0005
  assertEquals(quoteFor('g2', 100), 0.51);           // 0.01 + 100 × 0.005
  assertEquals(quoteFor('google_maps', 200), 0.1);   // 0.0005 + 200 × 0.00045 = 0.0905
});

Deno.test('actor inputs: ad library search URL from a name, star filters for complaints', () => {
  const ads = actorInput('meta_ad_library', 'Clay', 50) as any;
  assertEquals(ads.urls[0].url.includes('q=Clay'), true);
  assertEquals(ads.count, 50);
  assertEquals((actorInput('meta_ad_library', 'https://www.facebook.com/clayhq', 50) as any).urls[0].url, 'https://www.facebook.com/clayhq');
  assertEquals((actorInput('trustpilot', 'clay.com', 100, 'complaints') as any).stars, ['1', '2', '3']);
  assertEquals((actorInput('g2', 'clay', 100, 'praise') as any).minStarRating, 4);
  assertEquals((actorInput('google_maps', 'https://www.google.com/maps/place/X', 50, 'complaints') as any).reviewsSort, 'lowestRanking');
  assertThrows(() => actorInput('google_maps', 'clay.com', 50));
});

Deno.test('adRow reads an Ad Library item; daysRunning measures how long it was paid for', () => {
  const row = adRow({
    ad_archive_id: '123', page_name: 'Clay', is_active: true, start_date: 1756684800, publisher_platform: ['FACEBOOK', 'INSTAGRAM'],
    collation_count: 4,
    snapshot: { body: { text: 'Stop <b>guessing</b> who to email.' }, title: 'Clay', cta_text: 'Learn more', display_format: 'VIDEO',
      videos: [{ video_hd_url: 'https://v/1.mp4', video_preview_image_url: 'https://v/1.jpg' }] },
  })!;
  assertEquals(row.ad_archive_id, '123');
  assertEquals(row.body, 'Stop guessing who to email.');
  assertEquals(row.thumbnail_url, 'https://v/1.jpg');
  assertEquals(row.platforms, ['facebook', 'instagram']);
  assertEquals(row.started_at, '2025-09-01T00:00:00.000Z');
  assertEquals(adRow({ snapshot: {} }), null);
  const now = Date.parse('2025-12-01T00:00:00Z');
  assertEquals(daysRunning({ started_at: '2025-09-01T00:00:00Z', is_active: true }, now), 91);
  assertEquals(daysRunning({ started_at: '2025-09-01T00:00:00Z', ended_at: '2025-09-11T00:00:00Z', is_active: false }, now), 10);
  assertEquals(daysRunning({ started_at: null }, now), null);
});

Deno.test('reviewRow maps each platform and skips empty reviews', () => {
  assertEquals(reviewRow('trustpilot', { reviewId: 'a', text: 'Support never answered.', rating: 1, publishedDate: '2026-01-15T12:00:00Z' })!.rating, 1);
  const g2 = reviewRow('g2', { reviewId: 'g', pros: 'Waterfall enrichment', cons: 'Credits run out fast', starRating: 3, switchedFromProducts: [{ name: 'Apollo' }] })!;
  assertEquals(g2.cons, 'Credits run out fast');
  assertEquals(g2.switched_from, 'Apollo');
  assertEquals(String(g2.body).includes('Dislikes: Credits run out fast'), true);
  assertEquals(reviewRow('google_maps', { reviewId: 'm', text: null, textTranslated: null }), null);
});

Deno.test('isVerbatim keeps exact quotes and rejects paraphrases', () => {
  const src = 'Honestly the credits run out way too fast and support takes 3 days to reply.';
  assertEquals(isVerbatim('the credits run out way too fast', src), true);
  assertEquals(isVerbatim('“The credits run out WAY too fast.”', src), true);
  assertEquals(isVerbatim('credits are used up too quickly', src), false);
  assertEquals(isVerbatim('fast', src), false); // too short to be a quote
});
