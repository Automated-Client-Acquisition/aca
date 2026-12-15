import assert from 'node:assert/strict';
import { prepareTableHttpImport } from './table-http-import.ts';

Deno.test('query pagination maps page numbers, record offset and response cursors', () => {
  const plan = prepareTableHttpImport({
    method: 'GET', url: 'https://api.example.com/records?cursor=initial&limit=2', records_path: 'items.records',
    pagination: { mode: 'query', parameters: [
      { key: 'current', value: '$page' }, { key: 'index', value: '$pageZeroIndex' },
      { key: 'skip', value: '$offset' }, { key: 'cursor', value: 'items.next' },
    ] },
  });
  const first = plan.request(0, 0, {});
  assert.deepEqual(Object.fromEntries(first.url.searchParams), {
    cursor: 'initial', limit: '2', current: '1', index: '0', skip: '0',
  });
  const page = plan.page({ items: { records: [{ name: 'one' }, { name: 'two' }], next: 'a/b ?' } }, first.url, 0);
  assert.deepEqual(page.records, [{ name: 'one' }, { name: 'two' }]);
  assert.ok(page.next);
  const second = plan.request(1, 2, page.next);
  assert.deepEqual(Object.fromEntries(second.url.searchParams), {
    cursor: 'a/b ?', limit: '2', current: '2', index: '1', skip: '2',
  });
  assert.equal(plan.page({ items: { records: [{ name: 'three' }], next: null } }, second.url, 1).next, null);
});

Deno.test('body pagination preserves nested JSON and stops at response limits', () => {
  const plan = prepareTableHttpImport({
    method: 'POST', url: 'https://api.example.com/search', body: '{"filters":{"industries":["saas"]},"pagination":{"cursor":"initial"}}', records_path: 'results',
    pagination: { mode: 'body', parameters: [
      { key: 'pagination.offset', value: '$offset' },
      { key: 'pagination.cursor', value: 'paging.next' },
      { key: 'pagination.pages.0.page', value: '$page' },
    ], total_pages_path: 'paging.total', continue_path: 'paging.more' },
  });
  const first = plan.request(0, 0, {});
  assert.deepEqual(JSON.parse(first.body!), {
    filters: { industries: ['saas'] }, pagination: { cursor: 'initial', offset: 0, pages: [{ page: 1 }] },
  });
  const page = plan.page({ results: [false, 0], paging: { total: 2, next: 'second', more: true } }, first.url, 0);
  assert.deepEqual(page.records, [{ value: false }, { value: 0 }]);
  assert.ok(page.next);
  const second = plan.request(1, 2, page.next);
  assert.deepEqual(JSON.parse(second.body!).pagination, { cursor: 'second', offset: 2, pages: [{ page: 2 }] });
  assert.equal(plan.page({ results: [3], paging: { total: 2, next: 'ignored', more: true } }, second.url, 1).next, null);
  assert.equal(plan.page({ results: [3], paging: { total: 10, next: 'ignored', more: false } }, second.url, 1).next, null);
  assert.throws(() => prepareTableHttpImport({
    method: 'POST', url: first.url.href, pagination: { mode: 'body', parameters: [{ key: '__proto__.page', value: '$page' }] },
  }), /supported body/);
});

Deno.test('next-page links resolve against the last page and stay on the original HTTPS origin', () => {
  const plan = prepareTableHttpImport({
    method: 'GET', url: 'https://api.example.com/v1/list?initial=yes', records_path: 'data',
    pagination: { mode: 'next_url', next_path: 'links.next' },
  });
  const first = plan.request(0, 0, {});
  const page = plan.page({ data: [1], links: { next: './page/2?limit=1' } }, first.url, 0);
  assert.ok(page.next);
  assert.equal(plan.request(1, 1, page.next).url.href, 'https://api.example.com/v1/page/2?limit=1');
  for (const link of ['https://other.example.com/2', '//other.example.com/2', 'http://api.example.com/2']) {
    assert.throws(() => plan.page({ data: [1], links: { next: link } }, first.url, 0), /origin|invalid next-page/);
  }
  assert.equal(plan.page({ data: [], links: { next: './page/3' } }, first.url, 0).next, null);
  assert.throws(() => plan.page({ data: {} }, first.url, 0), /JSON array/);
});

Deno.test('unpaginated sources accept root arrays and body methods remain read-only by intent', () => {
  const plan = prepareTableHttpImport({ method: 'GET', url: 'https://api.example.com/data' });
  assert.deepEqual(plan.page([1, { name: 'one', count: 2 }], new URL(plan.config.url), 0), {
    records: [{ value: 1 }, { name: 'one', count: 2 }],
    next: null,
  });
  assert.throws(() => prepareTableHttpImport({
    method: 'GET', url: plan.config.url, pagination: { mode: 'body', parameters: [{ key: 'page', value: '$page' }] },
  }), /method with a request body/);
  assert.throws(() => prepareTableHttpImport({ method: 'DELETE', url: plan.config.url }), /Choose GET/);
});

Deno.test('Google Sheets ranges use the first row as headers and preserve typed values', () => {
  const plan = prepareTableHttpImport({
    method: 'GET', url: 'https://sheets.googleapis.com/v4/spreadsheets/example/values/Accounts',
    records_path: 'values', record_layout: 'header_row',
  });
  assert.deepEqual(plan.page({ values: [
    ['Account', 'Active', 'Score'],
    ['Ada', false, 0],
    [],
    ['Bob', true],
  ] }, new URL(plan.config.url), 0).records, [
    { Account: 'Ada', Active: false, Score: 0 },
    { Account: 'Bob', Active: true, Score: null },
  ]);
  assert.throws(() => plan.page({ values: [['Name', 'Name'], ['Ada', 'Bob']] }, new URL(plan.config.url), 0), /distinct/);
});

Deno.test('Snowflake sources preserve result columns across GET partitions after a read-only query', () => {
  const handle = '00000000-0000-4000-8000-000000000001';
  const config = {
    method: 'POST', url: 'https://account.snowflakecomputing.com/api/v2/statements',
    body: '{"statement":"SELECT ID, SCORE FROM DB.CRM.ACCOUNTS LIMIT 50000","timeout":10}',
    record_layout: 'snowflake',
  };
  const plan = prepareTableHttpImport(config);
  const first = plan.request(0, 0, {});
  assert.equal(first.method, 'POST');
  assert.match(JSON.parse(plan.request(0, 0, {}, 5).body!).statement, / LIMIT 5$/);
  const partition = plan.page({
    statementHandle: handle,
    resultSetMetaData: { rowType: [{ name: 'ID' }, { name: 'SCORE' }], partitionInfo: [{}, {}] },
    data: [['a', '5']],
  }, first.url, 0);
  assert.deepEqual(partition.records, [{ ID: 'a', SCORE: '5' }]);
  assert.ok(partition.next);
  const second = plan.request(1, 1, partition.next);
  assert.equal(second.url.pathname, `/api/v2/statements/${handle}`);
  assert.equal(second.url.searchParams.get('partition'), '1');
  assert.equal(second.method, 'GET');
  assert.deepEqual(plan.page({ data: [['b', null]] }, second.url, 1, partition.next), {
    records: [{ ID: 'b', SCORE: null }], next: null,
  });
  assert.throws(() => prepareTableHttpImport({
    ...config, body: '{"statement":"DELETE FROM DB.CRM.ACCOUNTS"}',
  }), /Choose columns/);
});
