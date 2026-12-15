import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { UnipileV2Client, UNIPILE_V2_BASE_URL } from './v2-client.ts';
import { acceptRelationRequest, listReceivedRelationRequests } from './linkedin-v2.ts';

function scripted(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; method: string }> = [];
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, method: String(init.method) });
    const r = responses[Math.min(calls.length, responses.length) - 1];
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status ?? 200 }));
  };
  return { client: new UnipileV2Client({ apiKey: 'k', fetch, retryBaseDelayMs: 0, maxRetries: 0 }), calls };
}

Deno.test('received invitations: no cache, type=received, user ids kept', async () => {
  const { client, calls } = scripted([{ body: { data: [
    { id: 'rr1', user: { id: 'ACoAAB1', public_identifier: 'jane-doe', display_name: 'Jane Doe' } },
    { id: '', user: { id: 'ACoAAB2' } }, // no request id: dropped
    { id: 'rr3', user: {} },
  ] } }]);
  const res = await listReceivedRelationRequests(client, 'acc_1');
  assertEquals(calls.length, 1);
  assertEquals(calls[0].url, `${UNIPILE_V2_BASE_URL}/acc_1/users/me/relation-requests?type=received&offset=0&limit=100`);
  assertEquals(res, [
    { id: 'rr1', user: { id: 'ACoAAB1', public_identifier: 'jane-doe', display_name: 'Jane Doe' } },
    { id: 'rr3', user: { id: null, public_identifier: null, display_name: null } },
  ]);
});

Deno.test('accepting posts to /accept and reports failures as v1-style strings', async () => {
  const ok = scripted([{ body: { object: 'RelationRequestConfirmed' } }]);
  assertEquals(await acceptRelationRequest(ok.client, 'acc_1', 'rr1'), { success: true });
  assertEquals(ok.calls[0], { url: `${UNIPILE_V2_BASE_URL}/acc_1/users/me/relation-requests/rr1/accept`, method: 'POST' });
  const gone = scripted([{ status: 404, body: { status: 404, type: 'errors/resource_not_found', title: 'Not found' } }]);
  const res = await acceptRelationRequest(gone.client, 'acc_1', 'rr9');
  assertEquals(res.success, false);
  assertEquals(res.error?.includes('invalid_recipient'), true);
});
