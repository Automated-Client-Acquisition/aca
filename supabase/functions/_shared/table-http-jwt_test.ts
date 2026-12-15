import assert from 'node:assert/strict';
import { makeTableHttpClient, saveHttpCredential } from './table-http-request.ts';

const workspace = 'workspace';
const credentialId = 'c0dedead-abcd-0000-0000-abcdef123456';
const origin = 'https://api.example.com';
const tokenUrl = 'https://auth.example.com/token';
type Client = Parameters<typeof makeTableHttpClient>[0];
type Transport = NonNullable<Parameters<typeof makeTableHttpClient>[3]>;

async function withJwtCredential(test: (database: Client) => Promise<void>) {
  const priorKey = Deno.env.get('ENCRYPTION_KEY');
  Deno.env.set('ENCRYPTION_KEY', 'a'.repeat(64));
  let stored: Record<string, unknown> | undefined;
  const database = {
    from(table: string) {
      assert.equal(table, 'table_http_credentials');
      return {
        insert(row: Record<string, unknown>) {
          assert.equal(row.organization_id, workspace);
          stored = row;
          return {
            select(fields: string) {
              assert.equal(fields, 'id,name,origin,header_names,kind');
              return { single: () => ({ data: { id: credentialId, kind: row.kind, header_names: row.header_names } }) };
            },
          };
        },
        select(fields: string) {
          assert.equal(fields, 'origin,kind,encrypted_value');
          return {
            eq(field: string, value: string) {
              assert.equal(field, 'organization_id');
              assert.equal(value, workspace);
              return {
                eq(field: string, value: string) {
                  assert.equal(field, 'id');
                  assert.equal(value, credentialId);
                  return { maybeSingle: () => ({ data: stored }) };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Client;
  try {
    const credential = await saveHttpCredential(database, workspace, {
      kind: 'jwt',
      name: 'Example integration',
      origin,
      jwt: {
        token_url: tokenUrl,
        headers: [{ name: 'Authorization', value: 'Basic fake-test-secret' }],
        body_type: 'form',
        body: 'grant_type=client_credentials&client_secret=synthetic-secret',
        token_path: 'data.token',
        expires_in_path: 'data.expiry',
        header_name: 'X-Auth-Token',
        token_type: '',
      },
    });
    assert.deepEqual(credential, { id: credentialId, kind: 'jwt', header_names: ['x-auth-token'] });
    assert.equal(JSON.stringify(stored).includes('synthetic-secret'), false);
    assert.equal(JSON.stringify(stored).includes(tokenUrl), false);
    await test(database);
  } finally {
    if (priorKey === undefined) Deno.env.delete('ENCRYPTION_KEY');
    else Deno.env.set('ENCRYPTION_KEY', priorKey);
  }
}

Deno.test('JWT exchange is single-flight, bound to the API origin and redacted in data responses', async () => {
  await withJwtCredential(async (database) => {
    let exchanges = 0;
    let resourceCalls = 0;
    const transport: Transport = async (request) => {
      if (request.url.href === tokenUrl) {
        exchanges += 1;
        assert.equal(request.method, 'POST');
        assert.equal(request.contentType, 'application/x-www-form-urlencoded');
        assert.equal(request.headers.authorization, 'Basic fake-test-secret');
        assert.equal(request.body, 'grant_type=client_credentials&client_secret=synthetic-secret');
        return { status: 200, text: '{"data":{"token":"opaque/ba+erer","expiry":3600}}' };
      }

      resourceCalls += 1;
      assert.equal(request.url.origin, origin);
      assert.equal(request.headers['x-auth-token'], 'opaque/ba+erer');
      assert.equal(request.headers.authorization, undefined);
      return { status: 200, text: '{"raw":"opaque/ba+erer","escaped":"opaque%2Fba%2Berer","number":42}' };
    };
    const get = await makeTableHttpClient(database, workspace, { url: origin, credentialId }, transport);
    await assert.rejects(() => get({ url: 'https://other.example.com', method: 'GET' }), /different HTTPS origin/);
    const results = await Promise.all([1, 2, 3].map((id) => get({ url: `${origin}/records/${id}`, method: 'GET' })));
    assert.equal(exchanges, 1);
    assert.equal(resourceCalls, 3);
    for (const result of results) {
      assert.deepEqual(JSON.parse(result.text), { raw: '[redacted]', escaped: '[redacted]', number: 42 });
    }
  });
});

Deno.test('JWT refreshes before the provider expiry without waiting for a 401', async () => {
  await withJwtCredential(async (database) => {
    let exchanges = 0;
    let now = 1_800_000_000_000;
    const realNow = Date.now;
    Date.now = () => now;
    try {
      const transport: Transport = async (request) => {
        if (request.url.href === tokenUrl) {
          exchanges++;
          return { status: 200, text: `{"data":{"token":"test-token-${exchanges}","expiry":20}}` };
        }
        assert.equal(request.headers['x-auth-token'], `test-token-${exchanges}`);
        return { status: 200, text: '"okay"' };
      };
      const send = await makeTableHttpClient(database, workspace, { url: origin, credentialId }, transport);
      const input = { url: origin, method: 'GET' };
      await send(input);
      now += 17_000;
      await send(input);
      assert.equal(exchanges, 1);
      now += 1_500;
      await send(input);
      assert.equal(exchanges, 2);
    } finally {
      Date.now = realNow;
    }
  });
});

Deno.test('JWT 401 refreshes once for GET and never replays a write', async () => {
  await withJwtCredential(async (database) => {
    let exchanges = 0;
    const requests: string[] = [];
    const transport: Transport = async (request) => {
      if (request.url.href === tokenUrl) {
        exchanges += 1;
        return { status: 200, text: `{"data":{"token":"token-${exchanges}","expiry":3600}}` };
      }
      requests.push(`${request.method} ${request.headers['x-auth-token']}`);
      return request.headers['x-auth-token'] === 'token-1' || request.method === 'POST'
        ? { status: 401, text: '' }
        : { status: 200, text: '"okay"' };
    };
    const send = await makeTableHttpClient(database, workspace, { url: origin, credentialId }, transport);

    assert.equal((await send({ url: origin, method: 'GET' })).status, 200);
    assert.equal((await send({ url: origin, method: 'POST' })).status, 401);
    assert.equal(exchanges, 2);
    assert.deepEqual(requests, ['GET token-1', 'GET token-2', 'POST token-2']);
    assert.equal((await send({ url: origin, method: 'GET' })).status, 200);
    assert.equal(exchanges, 3);
  });
});

Deno.test('expired JWT fails without sending any data to the API', async () => {
  await withJwtCredential(async (database) => {
    const transport: Transport = async (request) => {
      assert.equal(request.url.href, tokenUrl);
      const oldJwt = ['test', btoa(JSON.stringify({ exp: 1 })), 'signature'].join('.');
      return { status: 200, text: JSON.stringify({ data: { token: oldJwt, expiry: 3600 } }) };
    };
    const send = await makeTableHttpClient(database, workspace, { url: origin, credentialId }, transport);
    await assert.rejects(() => send({ url: origin, method: 'GET' }), /returned an expired token/);
  });
});
