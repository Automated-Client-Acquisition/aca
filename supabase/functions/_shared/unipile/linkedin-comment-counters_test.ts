import { isHotCommentPlace, placeCheckInterval, placeDue } from './linkedin-comment-counters.ts';

const hour = 3600_000;
const day = 24 * hour;
function assert(ok: boolean, message: string): void {
  if (!ok) throw new Error(message);
}
Deno.test('a viral profile is still hot alongside nine pages after one day', () => {
  assert(isHotCommentPlace([{ comments_counter_seen: 77, comments_count: 77 }]), '77 comments should stay hot');
  assert(!isHotCommentPlace([{ comments_counter_seen: 3, comments_count: 3 }]), 'quiet page should not be hot');
  assert(placeCheckInterval(5 * day, 10, 1, true) === 40 * 60_000, 'hot profile should check every forty minutes');
  assert(placeCheckInterval(5 * day, 10, 1, false) === 6 * hour, 'quiet pages retain daily coverage');
  const now = Date.parse('2026-12-22T15:55:00Z');
  assert(placeDue(5 * day, '2026-12-21T17:31:02Z', now, 0, 10, 1, true), 'old observation must be due');
  assert(!placeDue(5 * day, new Date(now - 39 * 60_000).toISOString(), now, 0, 10, 1, true), 'avoid rapid recheck');
  assert(!placeDue(5 * day, new Date(now - 40 * 60_000).toISOString(), now, 60_000, 10, 1, true), 'jitter should not accelerate quota');
});
Deno.test('shared listing budget remains at most 84 calls per 24 hours', () => {
  for (let count = 1; count <= 60; count++) {
    for (let hot = 0; hot <= count; hot++) {
      const hotCalls = hot ? hot * day / placeCheckInterval(0, count, hot, true) : 0;
      const coldCalls = count > hot ? (count - hot) * day / placeCheckInterval(0, count, hot, false) : 0;
      assert(hotCalls + coldCalls <= 84.00001, `budget exceeded for ${count} places, ${hot} hot`);
    }
  }
});
