import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { UnipileV2Client } from './v2-client.ts';
import { activityKey, commentsCounterOf, listPlaceCounters, needsCommentRead, placeCheckInterval, placeDue } from './linkedin-comment-counters.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const POST = 'WyJhY3Rpdml0eTo3NTMzOTA4NTc3NzQ1NDA4MDAxIl0='; // ["activity:7533908577745408001"]

Deno.test('activityKey reads the activity number from every post id form', () => {
  assertEquals(activityKey(POST), '7533908577745408001');
  assertEquals(activityKey('urn:li:activity:7533908577745408001'), '7533908577745408001');
  assertEquals(activityKey('https://www.linkedin.com/posts/x_goodbye-activity-7533908577745408001-WVlo'), '7533908577745408001');
  assertEquals(activityKey(null), null);
  assertEquals(activityKey('nonsense'), null);
});

Deno.test('a place is checked every 30 min while it has a fresh post, then less often', () => {
  assertEquals(placeCheckInterval(1 * HOUR), 30 * MIN);
  assertEquals(placeCheckInterval(10 * HOUR), 2 * HOUR);
  assertEquals(placeCheckInterval(40 * HOUR), 6 * HOUR);
  const now = Date.parse('2026-12-03T10:00:00Z');
  assertEquals(placeDue(HOUR, null, now), true);
  assertEquals(placeDue(HOUR, '2026-12-03T09:45:00Z', now), false);
  assertEquals(placeDue(HOUR, '2026-12-03T09:29:00Z', now), true);
  assertEquals(placeDue(HOUR, '2026-12-03T09:33:00Z', now, 5 * MIN), false);
  assertEquals(placeDue(HOUR, '2026-12-03T09:25:00Z', now, 5 * MIN), true);
});

Deno.test('a read is due only while the seen counter is ahead of the last read', () => {
  assertEquals(needsCommentRead({ comments_counter_seen: 3, comments_count: null }), true);
  assertEquals(needsCommentRead({ comments_counter_seen: 3, comments_count: 3 }), false);
  assertEquals(needsCommentRead({ comments_counter_seen: 0, comments_count: null }), false);
  assertEquals(needsCommentRead({}), false);
});

Deno.test('listPlaceCounters maps each listed post to its counter, by activity number', async () => {
  const calls: string[] = [];
  const fetch = (url: string): Promise<Response> => {
    calls.push(url);
    return Promise.resolve(new Response(JSON.stringify({
      data: [
        { id: POST, comments_counter: 7 },
        { id: 'urn:li:activity:7533000000000000001', comment_counter: 2 },
        { id: 'WyJhY3Rpdml0eTo3NTMzMDAwMDAwMDAwMDAwMDAyIl0=' },
      ],
    }), { status: 200 }));
  };
  const client = new UnipileV2Client({ apiKey: 'k', fetch, retryBaseDelayMs: 0, maxRetries: 0 });
  const { counters, items } = await listPlaceCounters(client, 'acc_1', 'ACoAAD');
  assertEquals(items, 3);
  assertEquals(counters.get('7533908577745408001'), 7);
  assertEquals(counters.get('7533000000000000001'), 2);
  assertEquals(counters.has('7533000000000000002'), false);
  assertEquals(calls[0].includes('/acc_1/users/ACoAAD/posts'), true);
  assertEquals(commentsCounterOf({ comments_counter: '4' }), 4);
});

Deno.test('placeCheckInterval scales up when an account watches many company pages', () => {
  assertEquals(placeCheckInterval(2 * HOUR, 1), 30 * MIN);
  // Ordinary places share the daily budget of 84 list requests.
  const interval = (pages: number) => Math.ceil(24 * HOUR * pages / 84);
  assertEquals(placeCheckInterval(2 * HOUR, 3), interval(3));
  assertEquals(placeCheckInterval(2 * HOUR, 13), interval(13));
  assertEquals(placeCheckInterval(12 * HOUR, 13), interval(13));
  assertEquals(placeDue(2 * HOUR, null, 1000, 0, 13), true);
  assertEquals(placeDue(2 * HOUR, new Date(1000).toISOString(), 1000 + 60 * MIN, 0, 13), false);
  assertEquals(placeDue(2 * HOUR, new Date(1000).toISOString(), 1000 + interval(13) - 1, 0, 13), false);
  assertEquals(placeDue(2 * HOUR, new Date(1000).toISOString(), 1000 + interval(13), 0, 13), true);
});
