import assert from 'node:assert/strict';
import {
  HttpRequestConfigurationError, isPublicHttpAddress, makeHttpRequest, prepareTableHttpRequest,
} from './table-http-request.ts';

Deno.test('HTTP row mapping preserves JSON types and encodes URL inputs', () => {
  const request = prepareTableHttpRequest({
    method: 'POST',
    url: 'https://api.example.com/contacts/{{id}}?search={{name}}',
    body: '{"name":"{{name}}","active":"{{active}}","summary":"Lead: {{name}}","score":"{{score}}"}',
    headers: [{ name: 'X-Request-Id', value: 'row-{{id}}' }],
  });
  const result = request.forRow({ name: 'Anne & "Bob"', active: false, id: 'a/b', score: 0 });
  assert.equal(result.url.pathname, '/contacts/a%2Fb');
  assert.equal(result.url.searchParams.get('search'), 'Anne & "Bob"');
  assert.deepEqual(result.headers, { 'x-request-id': 'row-a/b' });
  assert.deepEqual(JSON.parse(result.body!), {
    name: 'Anne & "Bob"', active: false, summary: 'Lead: Anne & "Bob"', score: 0,
  });
});

Deno.test('HTTP requests require fixed public HTTPS authority and keep secrets out of ordinary headers', () => {
  for (const url of [
    'http://api.example.com', 'https://{{hostname}}/users', 'https://127.0.0.1',
    'https://api.example.com:8443', 'https://user:password@api.example.com',
  ]) {
    assert.throws(() => prepareTableHttpRequest({ method: 'GET', url }), HttpRequestConfigurationError);
  }
  assert.throws(() => prepareTableHttpRequest({
    method: 'GET', url: 'https://api.example.com', headers: [{ name: 'Authorization', value: 'test-token' }],
  }), /encrypted credential/);
  const request = prepareTableHttpRequest({
    method: 'GET', url: 'https://api.example.com', headers: [{ name: 'X-Request-Id', value: '{{id}}' }],
  });
  assert.throws(() => request.forRow({ id: 'one\r\ntwo' }), /header/);
  assert.throws(() => request.forRow({}), /Missing row value/);
  assert.equal(isPublicHttpAddress('1.1.1.1'), true);
  assert.equal(isPublicHttpAddress('8.8.8.8'), true);
  for (const nonPublic of ['0.0.0.0', '10.0.0.5', '100.64.5.1', '127.0.0.1', '169.254.169.254',
    '172.16.0.1', '192.168.1.1', '198.18.0.1', '203.0.113.1', '239.0.0.1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicHttpAddress(nonPublic), false, nonPublic);
  }
});

Deno.test('HTTP output paths project typed values from the same raw response as the main value', () => {
  const active = 'out_000000000000000000000001';
  const score = 'out_000000000000000000000002';
  const absent = 'out_000000000000000000000003';
  const config = {
    method: 'GET', url: 'https://api.example.com/contact', response_path: 'contacts.0.name',
    response_outputs: [
      { key: active, path: 'contacts.0.active' },
      { key: score, path: 'contacts.0.score' },
      { key: absent, path: 'contacts.0.missing' },
    ],
  };
  assert.deepEqual(prepareTableHttpRequest(config).forResponse({
    contacts: [{ name: 'Ada', active: false, score: 0 }],
  }), { value: 'Ada', extra: { [active]: false, [score]: 0, [absent]: null } });
  assert.throws(() => prepareTableHttpRequest({
    ...config, response_outputs: [...config.response_outputs, config.response_outputs[0]],
  }), /distinct/);
});

Deno.test('replayed or interrupted writes never issue another HTTP request', async () => {
  type DatabaseClient = Parameters<typeof makeHttpRequest>[0];
  const stored = { value: 'saved response', outcome: 'found', credits: 0, meta: { status: 'found' } };
  const config = { method: 'POST', url: 'https://api.example.com/{{missing}}' };
  const input = { id: 5, data: {}, cell_meta: {} };
  const fromReceipt = await makeHttpRequest({
    rpc: async () => ({ data: { status: 'previous', result: stored } }),
  } as unknown as DatabaseClient, 'workspace', config, { id: 'run' });
  assert.deepEqual(await fromReceipt(input), stored);

  const calls: string[] = [];
  const interrupted = await makeHttpRequest({
    rpc: async (name: string) => {
      calls.push(name);
      return name === 'claim_table_http_attempt' ? { data: { status: 'previous', result: null } } : {};
    },
  } as unknown as DatabaseClient, 'workspace', config, { id: 'run' });
  assert.match(String((await interrupted(input)).meta.error), /previous request was interrupted/);
  assert.deepEqual(calls, ['claim_table_http_attempt', 'finish_table_http_attempt']);
});
