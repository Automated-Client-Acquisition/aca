import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { labelToIntent, parseAddress, replyTriggerMatches } from './plusvibe-events.ts';

Deno.test('parseAddress handles PlusVibe HTML-escaped headers', () => {
  assertEquals(parseAddress('Kurt Wong &lt;Kurt@PlusVibe.ai&gt;'), { name: 'Kurt Wong', email: 'kurt@plusvibe.ai' });
  assertEquals(parseAddress('"Doe, Jane" <jane@x.com>'), { name: 'Doe, Jane', email: 'jane@x.com' });
  assertEquals(parseAddress('plain@x.com'), { name: '', email: 'plain@x.com' });
  assertEquals(parseAddress(null), { name: '', email: '' });
});

Deno.test('labelToIntent maps built-in labels and leaves custom ones alone', () => {
  assertEquals(labelToIntent('INTERESTED'), 'interested');
  assertEquals(labelToIntent('not_interested'), 'not_interested');
  assertEquals(labelToIntent('MEETING_BOOKED'), 'meeting_booked');
  assertEquals(labelToIntent('OUT_OF_OFFICE'), 'out_of_office');
  assertEquals(labelToIntent('UNSUBSCRIBED'), 'unsubscribe');
  assertEquals(labelToIntent('DO_NOT_CONTACT'), 'do_not_contact');
  assertEquals(labelToIntent('MY_CUSTOM_LABEL'), null);
  assertEquals(labelToIntent(''), null);
});

const base = { id: 't1', type: 'reply_intent', enabled: true, channel: 'any' };
const ev = { intent: 'interested', confidence: 0.9, text: 'Yes, send pricing please', sequenceId: null };

Deno.test('reply triggers: default intents and confidence', () => {
  assertEquals(replyTriggerMatches(base, ev), true);
  assertEquals(replyTriggerMatches(base, { ...ev, intent: 'neutral' }), false);
  assertEquals(replyTriggerMatches(base, { ...ev, confidence: 0.4 }), false);
  assertEquals(replyTriggerMatches({ ...base, enabled: false }, ev), false);
});

Deno.test('reply triggers: filters PlusVibe replies cannot satisfy are skipped', () => {
  assertEquals(replyTriggerMatches({ ...base, channel: 'linkedin' }, ev), false);
  assertEquals(replyTriggerMatches({ ...base, mailboxIds: ['m1'] }, ev), false);
  assertEquals(replyTriggerMatches({ ...base, stepNumbers: [1] }, ev), false);
  assertEquals(replyTriggerMatches({ ...base, sequenceIds: ['s1'] }, ev), false);
  assertEquals(replyTriggerMatches({ ...base, sequenceIds: ['s1'] }, { ...ev, sequenceId: 's1' }), true);
});

Deno.test('reply triggers: keywords match whole words', () => {
  assertEquals(replyTriggerMatches({ ...base, keywords: ['pricing'] }, ev), true);
  assertEquals(replyTriggerMatches({ ...base, keywords: ['price'] }, ev), false);
});
