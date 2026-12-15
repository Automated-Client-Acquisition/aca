import { assert, assertEquals, assertThrows } from 'jsr:@std/assert@1';
import { combineTableWaterfall } from './table-custom-waterfall.ts';
import { getNativeHttpRunConfig, makeNativeTableIntegration } from './table-native-integrations.ts';
import type { CellResult } from './table-runners.ts';

type Client = Parameters<typeof makeNativeTableIntegration>[0];
type Connect = NonNullable<Parameters<typeof makeNativeTableIntegration>[4]>;
type Request = Parameters<Awaited<ReturnType<Connect>>>[0];

const orgId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const credentialId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const runId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const listId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const salesforce = 'https://acme.my.salesforce.com';
const sheets = 'https://sheets.googleapis.com';
const snowflake = 'https://acme.snowflakecomputing.com';
const column = (config: Record<string, unknown>) => ({
  type: 'enrichment', config: { kind: 'native_integration', credential_id: credentialId, ...config },
});
const row = (key: unknown, id = 1) => ({ id, data: { key, name: '=Formula', enabled: false }, cell_meta: {} });

function mockTransport(responses: Array<{ status: number; body: unknown }>) {
  const requests: Request[] = [];
  const connect: Connect = async (_supabase, org, config) => {
    assertEquals(org, orgId);
    assertEquals(config.credentialId, credentialId);
    return async (request) => {
      requests.push(request);
      assertEquals(new URL(request.url).origin, config.url);
      const response = responses.shift();
      assert(response);
      return { status: response.status, text: response.body == null ? '' : JSON.stringify(response.body) };
    };
  };
  return { connect, requests };
}

Deno.test('Salesforce find uses the configured fields and escapes a scalar in SOQL', async () => {
  const mock = mockTransport([{ status: 200, body: { records: [{ Id: '0001', Name: 'A & B', attributes: { type: 'Account' } }] } }]);
  const runner = await makeNativeTableIntegration({} as Client, column({
    action: 'salesforce_find', origin: salesforce, object: 'Account', match_field: 'External_Id__c',
    match_column: 'key', return_fields: ['Id', 'Name'], result_field: 'name',
  }), orgId, undefined, mock.connect);
  assertEquals((await runner(row("O'Reilly\\Group"))).value, 'A & B');
  const request = mock.requests[0];
  const url = new URL(request.url);
  assertEquals(request.method, 'GET');
  assert(url.pathname.endsWith('/query'));
  assertEquals(url.searchParams.get('q'), "SELECT Id, Name FROM Account WHERE External_Id__c = 'O\\'Reilly\\\\Group' LIMIT 1");
});

Deno.test('Salesforce upsert and Sheets append only write through durable claims and replay the recorded result', async () => {
  for (const [config, status, response] of [
    [{ action: 'salesforce_upsert', origin: salesforce, object: 'Account', match_field: 'Ext__c', match_column: 'key',
      mappings: [{ field: 'Name', column: 'name' }] }, 204, null],
    [{ action: 'sheets_append', origin: sheets, spreadsheet_id: 'spreadsheet_fixture', range: 'Data!A:B',
      columns: ['name', 'enabled'] }, 200, { updates: { updatedRows: 1, updatedRange: 'Data!A4:B4' } }],
  ] as const) {
    let persisted: CellResult | undefined;
    const client = {
      async rpc(name: string, args: { p_result?: CellResult; p_run_id: string; p_row_id: number }) {
        assertEquals(args.p_run_id, runId);
        assertEquals(args.p_row_id, 1);
        if (name === 'claim_table_http_attempt') {
          return { data: persisted ? { status: 'previous', result: persisted } : { status: 'claimed' } };
        }
        assertEquals(name, 'finish_table_http_attempt');
        persisted = args.p_result;
        return {};
      },
    } as unknown as Client;
    const mock = mockTransport([{ status, body: response }]);
    const preview = await makeNativeTableIntegration(client, column(config), orgId, undefined, mock.connect);
    assertEquals((await preview(row('abc/def'))).outcome, 'error');
    assertEquals(mock.requests.length, 0);
    const runner = await makeNativeTableIntegration(client, column(config), orgId, runId, mock.connect);
    const first = await runner(row('abc/def'));
    assertEquals(first.outcome, 'found');
    assertEquals(await runner(row('abc/def')), first);
    assertEquals(mock.requests.length, 1);
    const request = mock.requests[0];
    assertEquals(request.idempotencyKey, `aca-${runId}-1`);
    if (config.action === 'sheets_append') {
      assertEquals(request.method, 'POST');
      assertEquals(new URL(request.url).searchParams.get('valueInputOption'), 'RAW');
      assertEquals(JSON.parse(request.body!), { values: [['=Formula', false]] });
    } else {
      assertEquals(request.method, 'PATCH');
      assert(new URL(request.url).pathname.endsWith('/Account/Ext__c/abc%2Fdef'));
      assertEquals(JSON.parse(request.body!), { Name: '=Formula' });
    }
  }
});

Deno.test('Sheets lookup reuses a range and keeps the first match and zero or false results', async () => {
  const mock = mockTransport([{ status: 200, body: { values: [['unused', 'a', 0], ['unused', 'a', 9], ['unused', 'b', false]] } }]);
  const config = column({
    action: 'sheets_lookup', origin: sheets, spreadsheet_id: 'spreadsheet_fixture', range: 'Data!A:C',
    match_column: 'key', sheet_match_position: 2, sheet_value_position: 3,
  });
  const snapshot = getNativeHttpRunConfig(config.config);
  assertEquals(getNativeHttpRunConfig(snapshot), snapshot);
  const runner = await makeNativeTableIntegration({} as Client, { ...config, config: snapshot }, orgId, undefined, mock.connect);
  assertEquals((await runner(row('a'))).value, 0);
  assertEquals((await runner(row('b', 2))).value, false);
  assertEquals((await runner(row('c', 3))).outcome, 'not_found');
  assertEquals(mock.requests.length, 1);
});

Deno.test('Snowflake lookup binds the key in a SELECT and polls only the fixed account endpoint', async () => {
  const key = "Ada's Team";
  const mock = mockTransport([{ status: 202, body: { statementHandle: listId } }, { status: 200, body: { data: [['Ada']] } }]);
  const config = column({
    action: 'snowflake_lookup', origin: snowflake, relation: 'db.public.contacts', warehouse: 'aca_wh',
    match_column: 'key', match_field: 'external_key', return_fields: ['name'], result_field: 'NAME',
  });
  const runner = await makeNativeTableIntegration({} as Client, config, orgId, undefined, mock.connect);
  assertEquals((await runner(row(key))).value, 'Ada');
  const [query, poll] = mock.requests;
  assertEquals(query.method, 'POST');
  assertEquals(JSON.parse(query.body!), {
    statement: 'SELECT NAME FROM DB.PUBLIC.CONTACTS WHERE EXTERNAL_KEY = ? LIMIT 1',
    timeout: 8, bindings: { '1': { type: 'TEXT', value: key } }, warehouse: 'ACA_WH',
  });
  assertEquals(poll.method, 'GET');
  assertEquals(poll.url, `${snowflake}/api/v2/statements/${listId}`);
  assertThrows(() => getNativeHttpRunConfig({ ...config.config, origin: 'https://snowflakecomputing.com.example.test' }));
});

Deno.test('custom waterfall stops at the first usable result and respects stop on error', async () => {
  const visited: string[] = [];
  const step = (name: string, outcome: CellResult['outcome'], value: unknown, credits: number) => ({
    column: { id: name, key: name, name, type: 'waterfall', config: {} },
    run: async () => {
      visited.push(name);
      return { outcome, value, credits, meta: outcome === 'error' ? { error: 'Request failed.' } : {} };
    },
  });
  const steps = [step('empty', 'found', '', 1), step('failed', 'error', null, 2), step('match', 'found', false, 3), step('unused', 'found', 'ignored', 4)];
  const result = await combineTableWaterfall(steps)(row('a'));
  assertEquals(visited, ['empty', 'failed', 'match']);
  assertEquals(result.value, false);
  assertEquals(result.credits, 6);
  assertEquals(result.outcome, 'found');
  visited.length = 0;
  assertEquals((await combineTableWaterfall(steps, true)(row('a'))).outcome, 'error');
  assertEquals(visited, ['empty', 'failed']);
});
