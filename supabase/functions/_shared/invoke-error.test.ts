import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readInvokeError, retryAfterFromMessage } from './invoke-error.ts';

Deno.test('retryAfterFromMessage reads the wait out of rate-limit messages', () => {
  assertEquals(retryAfterFromMessage('Publish to LinkedIn failed: We only allow 100 requests. Retry in 20 hours.'), 72000);
  assertEquals(retryAfterFromMessage('We only allow 100 requests. Retry in 1 hour.'), 3600);
  assertEquals(retryAfterFromMessage('Retry in 15 minutes'), 900);
  assertEquals(retryAfterFromMessage('retry in 30 seconds'), 30);
  assertEquals(retryAfterFromMessage('Retry in 2 days'), 172800);
  assertEquals(retryAfterFromMessage('Rate limit exceeded'), null);
  assertEquals(retryAfterFromMessage('Retry later'), null);
});

Deno.test('readInvokeError returns the callee retry_after_seconds', async () => {
  const err = { message: 'Edge Function returned a non-2xx status code', context: new Response(JSON.stringify({ success: false, error: 'We only allow 100 requests. Retry in 20 hours.', retry_after_seconds: 71990 }), { status: 429 }) };
  assertEquals(await readInvokeError(err), { message: 'We only allow 100 requests. Retry in 20 hours.', status: 429, retryAfterSeconds: 71990 });
  const plain = { message: 'x', context: new Response(JSON.stringify({ error: 'Bad request' }), { status: 400 }) };
  assertEquals(await readInvokeError(plain), { message: 'Bad request', status: 400 });
});
