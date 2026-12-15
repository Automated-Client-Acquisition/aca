import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { UnipileV2Client, UNIPILE_V2_BASE_URL } from './v2-client.ts';
import { isLinkedInComment } from '../unipile-client.ts';
import { LINKEDIN_COMMENTS_PAGE, linkedInV2PollPlan, listLinkedInComments, replyToLinkedInComment, toV1LinkedInComment } from './linkedin-comments-v2.ts';

function scripted(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = responses[Math.min(calls.length, responses.length) - 1];
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status ?? 200 }));
  };
  return { client: new UnipileV2Client({ apiKey: 'k', fetch, retryBaseDelayMs: 0, maxRetries: 0 }), calls };
}

const POST = 'WyJhY3Rpdml0eTo3NTMzMDc3OTAyNjYyMjU4Njg4Il0=';
const v2Comment = {
  object: 'Comment',
  id: '7533099000000000001',
  text: 'CLAY please',
  created_at: '2026-11-30T15:10:00Z',
  reactions_counter: 2,
  replies_counter: 0,
  author: {
    id: 'ACoAAB12345',
    public_identifier: 'jane-doe',
    display_name: 'Jane Doe',
    headline: 'Head of Growth at Acme',
    public_picture_url: 'https://media.licdn.com/jane.jpg',
    specifics: { network_distance: 'DISTANCE_2' },
  },
};

Deno.test('a v2 comment maps to the v1 LinkedIn shape the poller parses', () => {
  const c = toV1LinkedInComment(v2Comment, POST);
  assertEquals(isLinkedInComment(c), true);
  assertEquals(c.id, '7533099000000000001');
  assertEquals(c.author, 'Jane Doe');
  assertEquals(c.author_details.id, 'ACoAAB12345');
  assertEquals(c.author_details.headline, 'Head of Growth at Acme');
  assertEquals(c.author_details.network_distance, 'DISTANCE_2' as never);
  assertEquals(c.author_details.public_identifier, 'jane-doe');
  assertEquals(c.author_details.profile_url, 'https://www.linkedin.com/in/jane-doe');
  assertEquals(c.date, '2026-11-30T15:10:00Z');
  assertEquals(c.text, 'CLAY please');
  assertEquals(c.reaction_counter, 2);
});

Deno.test('a sparse author still yields a name and no invented ids', () => {
  const c = toV1LinkedInComment({ id: 'x1', text: 'hi', author: { first_name: 'Sam', last_name: 'Hale' } }, POST);
  assertEquals(c.author, 'Sam Hale');
  assertEquals(c.author_details.id, null);
  assertEquals(c.author_details.profile_url, null);
  assertEquals(c.author_details.network_distance, null);
});

Deno.test('comments are read by offset, no cache, and stop on a short page', async () => {
  const full = Array.from({ length: LINKEDIN_COMMENTS_PAGE }, (_, i) => ({ ...v2Comment, id: `c${i}` }));
  const { client, calls } = scripted([{ body: { data: full } }, { body: { data: [v2Comment] } }]);
  const res = await listLinkedInComments(client, 'acc_1', POST, 3);
  assertEquals(res.comments.length, LINKEDIN_COMMENTS_PAGE + 1);
  assertEquals(res.lastCursor, null);
  assertEquals(calls.length, 2);
  assertEquals(calls[0].url, `${UNIPILE_V2_BASE_URL}/acc_1/posts/${encodeURIComponent(POST)}/comments?offset=0&limit=100&sort_by=MOST_RECENT`);
  assertEquals(calls[1].url.includes('offset=100'), true);
});

Deno.test('one short page costs one request', async () => {
  const { client, calls } = scripted([{ body: { data: [v2Comment, { id: '' }] } }]);
  const res = await listLinkedInComments(client, 'acc_1', POST);
  assertEquals(calls.length, 1);
  assertEquals(res.comments.map((c) => c.id), ['7533099000000000001']); // a comment without id is dropped
});

Deno.test('a reply goes under the comment, as plain text', async () => {
  const { client, calls } = scripted([{ status: 201, body: { object: 'Comment', id: 'r1' } }]);
  const res = await replyToLinkedInComment(client, 'acc_1', POST, '7533099000000000001', 'Hey Jane! Connect with me and I will send it.');
  assertEquals(res, { success: true, externalId: 'r1' });
  assertEquals(calls[0].method, 'POST');
  assertEquals(calls[0].url, `${UNIPILE_V2_BASE_URL}/acc_1/posts/${encodeURIComponent(POST)}/comments/7533099000000000001`);
  assertEquals(calls[0].body, { text: 'Hey Jane! Connect with me and I will send it.' });
});

Deno.test('a failed reply returns the v1-style error string instead of throwing', async () => {
  const { client } = scripted([{ status: 429, body: { status: 429, type: 'api/too_many_requests', title: 'Too many requests', detail: 'We only allow 100 requests. Retry in 20 hours.' } }]);
  const res = await replyToLinkedInComment(client, 'acc_1', POST, 'c1', 'hi');
  assertEquals(res.success, false);
  assertEquals(res.error?.includes('429'), true);
});

Deno.test('poll cadence: 15 min on day one, hourly to day 3, then expired', () => {
  const now = Date.parse('2026-11-30T16:00:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60_000, H = 60 * MIN, D = 24 * H;
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(10 * MIN), last_polled_at: null }, now), 'due');
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(2 * H), last_polled_at: ago(10 * MIN) }, now), 'wait');
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(2 * H), last_polled_at: ago(16 * MIN) }, now), 'due');
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(2 * D), last_polled_at: ago(30 * MIN) }, now), 'wait');
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(2 * D), last_polled_at: ago(61 * MIN) }, now), 'due');
  assertEquals(linkedInV2PollPlan({ post_created_at: ago(4 * D), last_polled_at: null }, now), 'expired');
  assertEquals(linkedInV2PollPlan({ created_at: ago(5 * MIN) }, now), 'due'); // falls back to created_at
});

Deno.test('pages read scale with new comments, capped', async () => {
  const { commentPagesFor } = await import('./linkedin-comments-v2.ts');
  assertEquals(commentPagesFor(0), 1);
  assertEquals(commentPagesFor(1), 1);
  assertEquals(commentPagesFor(100), 1);
  assertEquals(commentPagesFor(101), 2);
  assertEquals(commentPagesFor(5000), 10);
});
