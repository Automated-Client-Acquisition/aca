import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { importMetaFormLeads, listMetaLeadForms } from './meta-lead-import.ts';
import { ApiError } from './rest-api.ts';

const PAGE_ID = '12345';
const FORM_ID = '67890';
const WORKSPACE_ID = 'workspace-fixture';
const PAGE_TOKEN = 'fake-page-token';

function mockGraph(responses: Array<{ edge: string; after?: string; body: Record<string, unknown>; status?: number }>): typeof fetch {
  return (input, init) => {
    const expected = responses.shift();
    if (!expected) throw new Error('Unexpected request');
    const url = new URL(String(input));
    assertEquals(url.origin, 'https://graph.facebook.com');
    assertEquals(url.pathname.replace(/^\/v[\d.]+\//, ''), expected.edge);
    assertEquals(url.searchParams.get('after'), expected.after ?? null);
    assertEquals(url.searchParams.has('access_token'), false);
    assertEquals(new Headers(init?.headers).get('authorization'), `Bearer ${PAGE_TOKEN}`);
    assertEquals(init?.redirect, 'error');
    return Promise.resolve(Response.json(expected.body, { status: expected.status ?? 200 }));
  };
}

Deno.test('lists Facebook instant forms by cursor without following the response URL', async () => {
  const request = mockGraph([
    {
      edge: `${PAGE_ID}/leadgen_forms`,
      body: {
        data: [{ id: FORM_ID, name: 'Form A', status: 'ACTIVE' }],
        paging: { next: 'https://untrusted.invalid/?access_token=secret', cursors: { after: 'second_page' } },
      },
    },
    { edge: `${PAGE_ID}/leadgen_forms`, after: 'second_page', body: { data: [{ id: '67891', name: 'Form B' }] } },
  ]);
  assertEquals(await listMetaLeadForms(PAGE_ID, PAGE_TOKEN, request), {
    forms: [{ id: FORM_ID, name: 'Form A', status: 'ACTIVE' }, { id: '67891', name: 'Form B', status: null }],
  });
});

Deno.test('imports only approved contact fields and keeps retry and pagination counts', async () => {
  const request = mockGraph([
    {
      edge: `${PAGE_ID}/leadgen_forms`,
      body: { data: [{ id: FORM_ID, questions: [{ key: 'your_work_email', type: 'WORK_EMAIL' }] }] },
    },
    {
      edge: `${FORM_ID}/leads`,
      after: 'previous_page',
      body: {
        data: [
          {
            id: '80001',
            form_id: FORM_ID,
            created_time: '2026-12-10T09:00:00+0000',
            field_data: [
              { name: 'full_name', values: ['Test Person'] },
              { name: 'your_work_email', values: ['TEST@EXAMPLE.ORG'] },
              { name: 'social_security_number', values: ['fixture-excluded'] },
            ],
          },
          { id: '80002', form_id: FORM_ID, field_data: [{ name: 'phone_number', values: ['+1 202 555 0147'] }] },
          { id: '80003', form_id: '77777', field_data: [{ name: 'full_name', values: ['Unrelated'] }] },
          { id: '80004', field_data: [{ name: 'private_message', values: ['fixture-excluded'] }] },
        ],
        paging: { next: 'blocked URL', cursors: { after: 'next_page' } },
      },
    },
  ]);
  type Database = Parameters<typeof importMetaFormLeads>[0];
  const database = {
    rpc(name: string, args: { p_organization_id: string; p_rows: Array<Record<string, unknown>> }) {
      assertEquals(name, 'import_meta_form_lead_batch');
      assertEquals(args.p_organization_id, WORKSPACE_ID);
      assertEquals(args.p_rows.map(({ meta_lead_id, display_name, primary_email, primary_phone }) => ({
        meta_lead_id, display_name, primary_email, primary_phone,
      })), [
        { meta_lead_id: '80001', display_name: 'Test Person', primary_email: 'test@example.org', primary_phone: undefined },
        { meta_lead_id: '80002', display_name: '+12025550147', primary_email: undefined, primary_phone: '+12025550147' },
      ]);
      assertEquals(JSON.stringify(args).includes('fixture-excluded'), false);
      return Promise.resolve({ data: { created: 1, matched: 0, alreadyImported: 1, skipped: 0 }, error: null });
    },
  } as unknown as Database;

  assertEquals(await importMetaFormLeads(database, WORKSPACE_ID, PAGE_ID, PAGE_TOKEN, FORM_ID, {
    after: 'previous_page',
  }, request), { scanned: 4, created: 1, matched: 0, alreadyImported: 1, skipped: 2, nextCursor: 'next_page' });
});

Deno.test('refuses another Page’s form and hides Meta error payloads', async () => {
  const database = {} as Parameters<typeof importMetaFormLeads>[0];
  const denied = await assertRejects(() => importMetaFormLeads(database, WORKSPACE_ID, PAGE_ID, PAGE_TOKEN, FORM_ID, {},
    mockGraph([{ edge: `${PAGE_ID}/leadgen_forms`, body: { data: [{ id: '78900' }] } }])), ApiError, 'not found');
  assertEquals((denied as ApiError).status, 404);

  const error = await assertRejects(() => listMetaLeadForms(PAGE_ID, PAGE_TOKEN, mockGraph([{
    edge: `${PAGE_ID}/leadgen_forms`,
    status: 403,
    body: { error: { code: 200, message: `provider error exposing ${PAGE_TOKEN}` } },
  }])), ApiError, 'Facebook denied lead access');
  assertEquals(error.message.includes(PAGE_TOKEN), false);
});

Deno.test('demo mode retrieves a Meta test submission and labels the CRM contact', async () => {
  const request = mockGraph([
    { edge: `${PAGE_ID}/leadgen_forms`, body: { data: [{ id: FORM_ID }] } },
    { edge: `${FORM_ID}/test_leads`, body: { data: [{ id: '80009' }] } },
    {
      edge: '80009',
      body: { id: '80009', form_id: FORM_ID, field_data: [{ name: 'full_name', values: ['Demo Person'] }] },
    },
  ]);
  const database = {
    rpc(_name: string, args: { p_rows: Array<Record<string, unknown>> }) {
      assertEquals(args.p_rows.map(({ source, display_name }) => ({ source, display_name })), [
        { source: 'facebook_test_lead', display_name: 'Demo Person' },
      ]);
      return Promise.resolve({ data: { created: 1, matched: 0, alreadyImported: 0, skipped: 0 }, error: null });
    },
  } as unknown as Parameters<typeof importMetaFormLeads>[0];

  assertEquals(await importMetaFormLeads(database, WORKSPACE_ID, PAGE_ID, PAGE_TOKEN, FORM_ID, { test: true }, request), {
    scanned: 1, created: 1, matched: 0, alreadyImported: 0, skipped: 0, nextCursor: null,
  });
});
