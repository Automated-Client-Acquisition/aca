import { assertEquals, assert, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { completeResearch, normalizeAgentDraft, normalizeRow, ResearchError, rowLabel, rowSchema, rulesFor } from './agent-research.ts';
import { AiConfigurationError, makeAi, promptFiller, resolveAiSpec } from './table-runners.ts';
import { encryptApiKey } from './unipile-client.ts';

const fieldsSpec = {
  use_case: 'web', categories: [],
  outputs: [
    { name: 'Pricing page', type: 'url' as const, description: 'The public pricing page' },
    { name: 'Lowest plan', type: 'number' as const },
    { name: 'Has free trial', type: 'boolean' as const },
  ],
};

Deno.test('rowSchema: strict fields object, every key required (Codex accepts it)', () => {
  const s = rowSchema(fieldsSpec) as any;
  assertEquals(s.additionalProperties, false);
  assertEquals(s.required, ['status', 'fields', 'sources', 'notes']);
  assertEquals(s.properties.fields.required, ['pricing_page', 'lowest_plan', 'has_free_trial']);
  assertEquals(s.properties.fields.properties.lowest_plan.type, ['number', 'null']);
  assertEquals(s.properties.fields.properties.has_free_trial.type, ['boolean', 'null']);
  assertEquals(s.properties.fields.additionalProperties, false);
});

Deno.test('rowSchema: classify is a value from the categories or null', () => {
  const s = rowSchema({ use_case: 'classify', categories: ['SMB', 'Mid-market', ' ', 'smb', 'N/A'], outputs: [] }) as any;
  assertEquals(s.required, ['status', 'value', 'sources', 'notes']);
  assertEquals(s.properties.value.enum, ['SMB', 'Mid-market', null]);
});

Deno.test('rulesFor: web asks to verify the company and keep sources', () => {
  const r = rulesFor({ use_case: 'web', categories: [] }).join(' ');
  assert(r.includes('namesake'));
  assert(r.includes('sources'));
});

Deno.test('normalizeRow: fields, numbers from strings, N/A to null, output columns', () => {
  const r = normalizeRow(fieldsSpec, {
    status: 'found',
    fields: { pricing_page: 'https://acme.com/pricing', lowest_plan: '1,200', has_free_trial: false },
    sources: ['https://acme.com/pricing', 'not a url'], notes: 'Read the pricing page — confirmed domain.',
  }, { 'Lowest plan': 'lowest_plan_col' });
  assertEquals(r.status, 'found');
  assertEquals(r.value, 'https://acme.com/pricing');
  assertEquals(r.fields, { 'Pricing page': 'https://acme.com/pricing', 'Lowest plan': 1200, 'Has free trial': false });
  assertEquals(r.extra, { lowest_plan_col: 1200 });
  assertEquals(r.sources, ['https://acme.com/pricing']);
  assertEquals(r.notes, 'Read the pricing page, confirmed domain.');
});

Deno.test('normalizeRow: all fields empty is not_found', () => {
  const r = normalizeRow(fieldsSpec, { status: 'found', fields: { pricing_page: 'N/A', lowest_plan: null, has_free_trial: null }, sources: [], notes: '' });
  assertEquals(r.status, 'not_found');
  assertEquals(r.value, null);
  assertEquals(r.notes, null);
});

Deno.test('normalizeRow: classify keeps only a listed category', () => {
  const spec = { use_case: 'classify', categories: ['SMB', 'Enterprise', "Owner's Office", 'U.S.'], outputs: [] };
  assertEquals(normalizeRow(spec, { value: 'enterprise.' }).value, 'Enterprise');
  assertEquals(normalizeRow(spec, { value: '"owner\'s office".' }).value, "Owner's Office");
  assertEquals(normalizeRow(spec, { value: 'u.s.' }).value, 'U.S.');
  assertEquals(normalizeRow(spec, { value: 'Government' }).status, 'not_found');
  assertEquals(normalizeRow({ ...spec, categories: [] }, { value: 'Enterprise' }).status, 'not_found');
});

Deno.test('AI prompt references survive a rename unless a current name or key takes precedence', () => {
  const company = { key: 'company', name: 'Business', aliases: ['Company name', 'Country', 'job_title'] };
  const columns = [company, { key: 'country', name: 'Country' }, { key: 'job_title', name: 'Title' }];
  const row = { company: 'Aster', country: 'France', job_title: 'Founder' };
  const prompt = promptFiller('{{Company name}} | {{Business}} | {{Country}} | {{job_title}}', {}, columns);
  assertEquals(prompt.fill(row), 'Aster | Aster | France | Founder');
  assertEquals(prompt.inputs(row)['Company name'], 'Aster');

  const ambiguous = promptFiller('{{Company name}}', {}, [...columns, { key: 'employer', name: 'Employer', aliases: ['Company name'] }]);
  assertEquals(ambiguous.fill(row), '(empty)');
});

Deno.test('AI configuration rejects classifiers without two distinct categories', async () => {
  for (const categories of [[], ['Enterprise'], ['Enterprise', ' enterprise '], ['Enterprise', 'N/A']]) {
    await assertRejects(
      () => resolveAiSpec(null, { use_case: 'classify', categories }, 'test-org'),
      AiConfigurationError,
      'Add at least two distinct categories',
    );
  }
});

Deno.test('API classify stores only a configured category', async () => {
  const encryptionKey = '2a'.repeat(32);
  const key_encrypted = await encryptApiKey('test-openrouter-key', encryptionKey);
  const keyQuery = {
    select: () => keyQuery,
    eq: () => keyQuery,
    maybeSingle: () => Promise.resolve({ data: { key_encrypted } }),
  };
  const database = { from: () => keyQuery };
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get('ENCRYPTION_KEY');
  let answer = 'Government';
  try {
    Deno.env.set('ENCRYPTION_KEY', encryptionKey);
    globalThis.fetch = () => Promise.resolve(Response.json({ choices: [{ message: { content: answer } }] }));
    const run = await makeAi(database, { key: 'segment', config: {
      use_case: 'classify', prompt: 'Classify {{Title}}', categories: ['SMB', 'Enterprise'],
    } }, [{ key: 'title', name: 'Title' }], 'test-org');
    const row = { id: 1, data: { title: 'Founder' }, cell_meta: {} };
    const unknown = await run(row);
    assertEquals(unknown.value, null);
    assertEquals(unknown.outcome, 'not_found');
    answer = 'enterprise.';
    const known = await run(row);
    assertEquals(known.value, 'Enterprise');
    assertEquals(known.outcome, 'found');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) Deno.env.delete('ENCRYPTION_KEY');
    else Deno.env.set('ENCRYPTION_KEY', originalKey);
  }
});

Deno.test('agent completion reports a run counter write failure', async () => {
  const database = createClient('https://fixture.invalid', 'test-key', {
    global: {
      fetch: (input) => {
        const url = new URL(String(input));
        switch (url.pathname.split('/').at(-1)) {
          case 'list_column_runs':
            return Promise.resolve(Response.json([{ id: 'run', status: 'running', column_id: 'col', list_id: 'list' }]));
          case 'list_columns':
            return Promise.resolve(Response.json(url.searchParams.has('id')
              ? [{ id: 'col', key: 'output', name: 'Summary', config: { use_case: 'content', prompt: 'Summarize {{Title}}' } }]
              : [{ key: 'title', name: 'Title' }]));
          case 'list_rows':
            return Promise.resolve(Response.json([{ id: 1, data: { title: 'Founder' } }]));
          case 'lead_lists':
            return Promise.resolve(Response.json([{ name: 'Test table' }]));
          case 'apply_list_cells':
            return Promise.resolve(Response.json(1));
          case 'record_agent_cells':
            return Promise.resolve(Response.json({ message: 'Counter unavailable' }, { status: 500 }));
          default:
            throw new Error(`Unexpected fixture request: ${url.pathname}`);
        }
      },
    },
  });
  await assertRejects(
    () => completeResearch(database, 'org', { id: 'task', payload: { run_id: 'run', row_ids: [1] } }, { rows: [{ row_id: 1, value: 'Founder' }] }, 'Test runner'),
    ResearchError,
    'Updating column run progress failed: Counter unavailable',
  );
});

Deno.test('normalizeAgentDraft: types, limits and no em dashes', () => {
  const d = normalizeAgentDraft({
    name: 'Pricing finder', use_case: 'nope', instructions: 'Goal — find pricing',
    inputs: [{ name: 'Domain' }, { description: 'no name' }],
    outputs: [{ name: 'Pricing page', type: 'url' }, { name: 'Score', type: 'percent' }],
  });
  assertEquals(d.use_case, 'web');
  assertEquals(d.instructions, 'Goal, find pricing');
  assertEquals(d.inputs.map((i) => i.name), ['Domain']);
  assertEquals(d.outputs.map((o) => o.type), ['url', 'text']);
});

Deno.test('rowLabel: name, company, then the first values', () => {
  assertEquals(rowLabel({ full_name: 'Ada Lovelace', company_name: 'Engines' }, 1), 'Ada Lovelace');
  assertEquals(rowLabel({ domain: 'acme.com', city: 'Paris' }, 2), 'acme.com · Paris');
  assertEquals(rowLabel({}, 3), 'Row 3');
});
