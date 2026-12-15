import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import {
  buildAcaWebhookEvents,
  computePlusVibeSignature,
  verifyPlusVibeSignature,
} from './plusvibe-client.ts';

// Test vector from developer.plusvibe.ai "Webhooks - Overview".
const SECRET = 'my_webhook_secret';
const BODY = '{"webhook_event":"SYSTEM_ALERT","alert":"EMAIL_ACCOUNT_DISCONNECTED"}';
const EXPECTED = 'a927cde9781124cf8e28e8e5886e4dff6bf7c792877211fd2a3d6e9d0cc95097';

Deno.test('signature matches the PlusVibe documented vector', async () => {
  assertEquals(await computePlusVibeSignature(SECRET, BODY), EXPECTED);
});

Deno.test('verify accepts the right signature and rejects others', async () => {
  assertEquals(await verifyPlusVibeSignature(SECRET, BODY, EXPECTED), true);
  assertEquals(await verifyPlusVibeSignature(SECRET, BODY, EXPECTED.toUpperCase()), true);
  assertEquals(await verifyPlusVibeSignature(SECRET, BODY + ' ', EXPECTED), false);
  assertEquals(await verifyPlusVibeSignature('other', BODY, EXPECTED), false);
  assertEquals(await verifyPlusVibeSignature(SECRET, BODY, null), false);
});

Deno.test('webhook events include one LEAD_MARKED_AS per label', () => {
  const events = buildAcaWebhookEvents(['interested', 'HOT_LEAD']);
  assertEquals(events.includes('LEAD_MARKED_AS_INTERESTED'), true);
  assertEquals(events.includes('LEAD_MARKED_AS_HOT_LEAD'), true);
  assertEquals(events.includes('ALL_EMAIL_REPLIES'), true);
  assertEquals(buildAcaWebhookEvents([]).includes('LEAD_MARKED_AS_NOT_INTERESTED'), true);
});
