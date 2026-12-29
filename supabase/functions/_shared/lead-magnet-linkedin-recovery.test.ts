import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { leadMagnetRetrySeconds, verifiedConnectionRecipient, hasSameSenderFirstDegreeEvidence } from './lead-magnet-linkedin-recovery.ts';
import { renderCanaryMessage } from './lead-magnet-canary.ts';

Deno.test('rate-limited LinkedIn actions honor the provider cooldown without replaying unknown outcomes', () => {
  assertEquals(leadMagnetRetrySeconds(new Error('429: api/too_many_requests Retry in 47 seconds')), 60);
  assertEquals(leadMagnetRetrySeconds(new Error('The comment reply failed: Comment reply API 429: Retry in 2 minutes')), 122);
  assertEquals(leadMagnetRetrySeconds({ status: 429, retryAfterSeconds: 180 }), 182);
  assertEquals(leadMagnetRetrySeconds(new Error('404: invalid_recipient')), null);
  assertEquals(leadMagnetRetrySeconds(new Error('network timeout')), null);
});

Deno.test('same-sender reconnect delivery rejects unrelated or non-first-degree profiles', () => {
  const match = { id: 'canonical-member', public_identifier: 'requested-person', specifics: { network_distance: 'DISTANCE_1' } };
  assertEquals(verifiedConnectionRecipient(match, 'requested-person', 'stale-member'), 'canonical-member');
  assertEquals(verifiedConnectionRecipient(match, 'another-person', 'stale-member'), null);
  assertEquals(verifiedConnectionRecipient(match, '', 'stale-member'), null);
  assertEquals(verifiedConnectionRecipient(match, '', 'canonical-member'), 'canonical-member');
  assertEquals(verifiedConnectionRecipient({ ...match, specifics: { network_distance: 'DISTANCE_2' } }, 'requested-person', 'canonical-member'), null);
});

Deno.test('the one-person test renders the approved resource and refuses a hand-swapped link', () => {
  const url = 'https://example.test/kit';
  const approved = `Hey {first name}, here’s the kit: ${url}\n\nHow are you finding clients?`;
  assertEquals(renderCanaryMessage(approved, 'Pat', url), approved.replace('{first name}', 'Pat'));
  assertThrows(() => renderCanaryMessage(approved.replace(url, 'https://example.test/other'), 'Pat', url));
  assertThrows(() => renderCanaryMessage(approved.replace(/\?$/, '!'), 'Pat', url));
});

Deno.test('fresh comment degree and accepted invites are useful only on their exact sending member', () => {
  const now = Date.parse('2026-12-22T10:12:18Z');
  const observed = '2026-12-21T15:57:13.997Z';
  const base = { is_connected: true, sender_account_id: 'sender-a', commenter_id: 'ACoExample',
    connection_checked_at: observed, captured_at: '2026-12-21T15:57:14.025Z' };
  const yes = (lead: typeof base & {connection_source?: string; connection_detected_at?: string}, sender = 'sender-a', recipient = 'ACoExample', at = now) =>
    hasSameSenderFirstDegreeEvidence(lead, sender, recipient, at);
  assertEquals(yes(base), true);
  assertEquals(yes({ ...base, connection_source: 'comment_payload' }), true);
  assertEquals(yes({ ...base, connection_source: 'auto_accept', connection_detected_at: observed }), true);
  assertEquals(yes({ ...base, connection_source: 'poll' }), false);
  assertEquals(yes({ ...base, connection_checked_at: '2026-12-21T15:58:00Z' }), false);
  assertEquals(yes(base, 'sender-b'), false);
  assertEquals(yes(base, 'sender-a', 'ACoSomeoneElse'), false);
  assertEquals(yes(base, 'sender-a', 'ACoExample', now + 24 * 60 * 60 * 1000), false);
  assertEquals(yes({ ...base, is_connected: false }), false);
});
