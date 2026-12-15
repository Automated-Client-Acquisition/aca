import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { createTableColumn, listDataTables, listTableColumns, listTableRows, updateTableColumn } from './table-column-api.ts';
import { ApiError } from './rest-api.ts';

const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ORG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TABLE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const COLUMN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OTHER_COLUMN = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const REVISION = '2026-12-07T18:00:00.000+00:00';

const existing = {
  id: COLUMN,
  list_id: TABLE,
  type: 'ai',
  key: 'classification',
  name: 'Classifier',
  updated_at: REVISION,
  created_at: REVISION,
  position: 0,
  width: 150,
  hidden: false,
  config: {
    prompt: 'Classify {{Company}}',
    use_case: 'classify',
    categories: ['A', 'B'],
    input_map: { Name: 'company', Domain: 'company_url' },
    output_columns: { Score: 'score' },
    schedule: 'weekly',
    auto_run: true,
  },
};

function fixture(options: { stale?: boolean; conflict?: boolean } = {}) {
  const requests: Array<{ method: string; url: URL; body: Record<string, unknown> | null }> = [];
  const supabase = createClient('https://database.invalid', 'test-key', {
    global: {
      fetch: async (input, init) => {
        const req = new Request(input, init);
        const url = new URL(req.url);
        const body = req.body ? await req.json() : null;
        requests.push({ method: req.method, url, body });
        if (url.pathname.endsWith('/lead_lists')) {
          assertEquals(url.searchParams.get('source_type'), 'eq.table');
          const data = url.searchParams.get('organization_id') === `eq.${ORG}` ? [{ id: TABLE }] : [];
          return Response.json(data);
        }
        const query = url.searchParams;
        if (req.method === 'POST') {
          assertEquals(body.organization_id, ORG);
          assertEquals(body.list_id, TABLE);
          if (options.conflict) return Response.json({ code: '23505', message: 'duplicate' }, { status: 409 });
          return Response.json({ id: COLUMN, ...body });
        }
        assertEquals(query.get('organization_id'), `eq.${ORG}`);
        assertEquals(query.get('list_id'), `eq.${TABLE}`);
        if (url.pathname.endsWith('/list_rows')) {
          assertEquals(query.get('data'), 'cs.{"classification":false}');
          assertEquals(query.get('order'), 'id.asc');
          const rows = [
            { id: 12, data: { classification: false, another: 'omitted' }, created_at: REVISION, updated_at: REVISION },
            { id: 14, data: { classification: false }, created_at: REVISION, updated_at: REVISION },
          ];
          return Response.json(query.get('id') === 'gt.12' ? rows.slice(1) : rows);
        }
        if (req.method === 'PATCH') {
          assertEquals(query.get('id'), `eq.${COLUMN}`);
          assertEquals(query.get('updated_at'), `eq.${REVISION}`);
          if (options.stale) {
            return Response.json({ code: 'PGRST116', message: 'Cannot coerce to a single JSON object', details: 'The result contains 0 rows' }, { status: 406 });
          }
          return Response.json({ ...existing, ...body });
        }
        if (query.get('select') === 'position') return Response.json([{ position: 4 }]);
        return Response.json(query.get('id') === `eq.${OTHER_COLUMN}` ? [] : [existing]);
      },
    },
  });
  return { supabase, requests };
}

Deno.test('table reads are scoped, and a column cannot be read through another table', async () => {
  const { supabase, requests } = fixture();
  const result = await listDataTables(supabase, ORG, { limit: 1 });
  assertEquals(result.data.map((table) => table.id), [TABLE]);
  assertEquals(requests[0].url.searchParams.get('limit'), '2');
  assertEquals(await listTableColumns(supabase, ORG, TABLE), [existing]);
  assertEquals(requests.at(-1)?.url.searchParams.get('order'), 'position.asc,id.asc');
  await assertRejects(() => listTableColumns(supabase, OTHER_ORG, TABLE), ApiError, 'Table not found');
  assert(requests.at(-1)?.url.pathname.endsWith('/lead_lists'));
  await assertRejects(() => listTableColumns(supabase, ORG, TABLE, OTHER_COLUMN), ApiError, 'Column not found');
});

Deno.test('row queries paginate within the table and project only requested data', async () => {
  const { supabase, requests } = fixture();
  const url = new URL(`https://api.example.invalid/rows?table_id=${TABLE}&limit=1&fields=classification`);
  url.searchParams.set('filters', JSON.stringify({ classification: false }));
  const first = await listTableRows(supabase, ORG, url);
  assertEquals(first.data, [{ id: 12, data: { classification: false }, created_at: REVISION, updated_at: REVISION }]);
  assert(first.next_cursor);
  url.searchParams.set('cursor', first.next_cursor);
  assertEquals(await listTableRows(supabase, ORG, url), {
    data: [{ id: 14, data: { classification: false }, created_at: REVISION, updated_at: REVISION }],
    has_more: false, next_cursor: null,
  });
  await assertRejects(() => listTableRows(supabase, OTHER_ORG, url), ApiError, 'Table not found');
  assert(requests.at(-1)?.url.pathname.endsWith('/lead_lists'));
  url.searchParams.set('cursor', btoa(TABLE));
  await assertRejects(() => listTableRows(supabase, ORG, url), ApiError, 'pagination cursor');
});

Deno.test('column creation uses the workspace and appends to display order', async () => {
  const { supabase, requests } = fixture();
  const result = await createTableColumn(supabase, ORG, TABLE, {
    name: ' Research ',
    type: 'ai',
    config: { use_case: 'web', prompt: 'Find the price at {{Domain}}.' },
  });
  assertEquals(result.name, 'Research');
  assertEquals(result.position, 5);
  assert(/^c_[a-f0-9]+$/.test(result.key));
  assertEquals(result.config.use_case, 'web');
  assertEquals(requests.at(-1)?.method, 'POST');
  const duplicate = fixture({ conflict: true });
  await assertRejects(
    () => createTableColumn(duplicate.supabase, ORG, TABLE, { name: 'Status', type: 'text', key: 'existing' }),
    ApiError, 'already uses that key',
  );
});

Deno.test('patch preserves immutable fields and unrelated nested config', async () => {
  const { supabase, requests } = fixture();
  const result = await updateTableColumn(supabase, ORG, TABLE, COLUMN, {
    name: 'Company size',
    hidden: false,
    width: null,
    config: { categories: ['Small', 'Large'], input_map: { Name: null, Website: 'website' }, schedule: null },
  });
  assertEquals(result.type, 'ai');
  assertEquals(result.key, 'classification');
  assertEquals(result.config, {
    prompt: existing.config.prompt, use_case: 'classify', categories: ['Small', 'Large'],
    input_map: { Domain: 'company_url', Website: 'website' },
    output_columns: { Score: 'score' }, auto_run: true, name_aliases: ['Classifier'],
  });
  assertEquals(result.hidden, false);
  assertEquals(result.width, null);
  const numberOfRequests = requests.length;
  for (const field of ['key', 'type', 'list_id', 'organization_id']) {
    await assertRejects(() => updateTableColumn(supabase, ORG, TABLE, COLUMN, { [field]: 'x' }), ApiError, 'cannot be edited');
  }
  assertEquals(requests.length, numberOfRequests);
});

Deno.test('column edits return a conflict on concurrent changes', async () => {
  const { supabase } = fixture({ stale: true });
  const result = await assertRejects(() => updateTableColumn(supabase, ORG, TABLE, COLUMN, { hidden: true }), ApiError);
  assertEquals(result.status, 409);
});
