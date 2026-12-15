import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { Buffer } from 'node:buffer';
import { assertCompanyPageAccessV2, JSON_BODY_BUDGET_BYTES, listCompanyPagesV2, publishLinkedInPostV2, V2_MAX_MEDIA_BYTES } from './posts-v2.ts';

type Call = { method: string; path: string; body?: Record<string, unknown>; form?: FormData };

function fakeClient(responses: Record<string, unknown>, calls: Call[], fail: string[] = []) {
  const handle = (method: string) => async (path: string, opts?: { body?: unknown; form?: FormData }) => {
    calls.push({ method, path, body: opts?.body as Record<string, unknown> | undefined, form: opts?.form });
    if (fail.some((f) => path.includes(f))) throw new Error('boom');
    return responses[path] ?? {};
  };
  return { get: handle('GET'), post: handle('POST') } as never;
}

const fakeDownload = (bytes = 3) => async (_url: string, kind: 'image' | 'video'): Promise<[string, Buffer]> =>
  [`${kind}.${kind === 'image' ? 'png' : 'mp4'}`, Buffer.alloc(bytes, 1)];

Deno.test('posts as the member with base64 attachments, then comments on the returned id', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { object: 'PostCreated', id: 'urn:li:share:7' } }, calls);
  let recorded = false;
  const res = await publishLinkedInPostV2(client, 'acc_1', undefined,
    { caption: 'Hello', images: ['https://cdn.example.com/a.png'], followUpComment: 'Link in here' },
    async () => { recorded = true; }, fakeDownload());
  assertEquals(res.post_id, 'urn:li:share:7');
  assertEquals(recorded, true);
  assertEquals(calls[0].path, '/acc_1/posts');
  assertEquals(calls[0].body?.text, 'Hello');
  assertEquals(calls[0].body?.post_as, undefined);
  assertEquals(calls[0].body?.attachments, [{ filename: 'image.png', content_type: 'image/png', content: 'AQEB' }]);
  assertEquals(calls[1].path, `/acc_1/posts/${encodeURIComponent('urn:li:share:7')}/comments`);
  assertEquals(calls[1].body, { text: 'Link in here' });
});

Deno.test('posts and comments as a company page', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { post_id: 'p9' } }, calls);
  await publishLinkedInPostV2(client, 'acc_1', '12345', { caption: 'Hi', followUpComment: 'c' }, async () => {}, fakeDownload());
  assertEquals(calls[0].body?.post_as, '12345');
  assertEquals(calls[1].body, { text: 'c', comment_as: '12345' });
});

Deno.test('a failed first comment is a warning, never an error (no retry, no double post)', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { id: 'p1' } }, calls, ['/comments']);
  const res = await publishLinkedInPostV2(client, 'acc_1', undefined, { caption: 'Hi', followUpComment: 'c' }, async () => {}, fakeDownload());
  assertEquals(res.post_id, 'p1');
  assertEquals(typeof res.warning, 'string');
});

Deno.test('media over the v2 cap is rejected before anything is posted', async () => {
  const calls: Call[] = [];
  const client = fakeClient({}, calls);
  await assertRejects(() => publishLinkedInPostV2(client, 'acc_1', undefined,
    { caption: 'x', videoUrl: 'https://cdn.example.com/v.mp4' }, async () => {}, fakeDownload(V2_MAX_MEDIA_BYTES + 1)));
  assertEquals(calls.length, 0);
});

Deno.test('company pages parse from items, keep numeric ids only, and gate page access', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/linkedin/company/pages': { items: [
    { id: '111', name: 'Growth Consulting' }, { id: 222, display_name: 'ACA' }, { id: 'abc', name: 'bad' }, { id: '333' },
  ] } }, calls);
  const pages = await listCompanyPagesV2(client, 'acc_1');
  assertEquals(pages.map((p) => p.id), ['111', '222']);
  await assertCompanyPageAccessV2(client, 'acc_1', '222');
  await assertRejects(() => assertCompanyPageAccessV2(client, 'acc_1', '999'));
  assertEquals(calls.some((c) => c.path.startsWith('/acc_1/linkedin/company/1') || c.path.startsWith('/acc_1/linkedin/company/2')), false);
});

Deno.test('withLogos reads each page logo from its company profile; a failed lookup keeps the page', async () => {
  const calls: Call[] = [];
  const client = fakeClient({
    '/acc_1/linkedin/company/pages': { data: [{ object: 'CompanyPage', id: '111', name: 'A' }, { object: 'CompanyPage', id: '222', name: 'B' }] },
    '/acc_1/linkedin/company/111': { public_picture_url: 'https://media.licdn.com/logo-111.png' },
  }, calls, ['/company/222']);
  const pages = await listCompanyPagesV2(client, 'acc_1', { withLogos: true });
  assertEquals(pages, [{ id: '111', name: 'A', avatar_url: 'https://media.licdn.com/logo-111.png' }, { id: '222', name: 'B' }]);
});

// A 2x3 PNG, the format carousel slides come in.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGM4IScHRAwoFABEDQYZFCZhYwAAAABJRU5ErkJggg==', 'base64');
const slides = (bytes: Buffer) => async (_url: string, kind: 'image' | 'video'): Promise<[string, Buffer]> => [`${kind}.png`, bytes];

Deno.test('a carousel posts as one PDF document named after its title (LinkedIn: several images OR one file)', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { id: 'p1' } }, calls);
  await publishLinkedInPostV2(client, 'acc_1', '12345',
    { caption: 'Hi', images: ['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png', 'https://cdn.example.com/3.png'], documentTitle: 'Seven ways' },
    async () => {}, slides(PNG));
  const attachments = calls[0].body?.attachments as Array<{ filename: string; content_type: string; content: string }>;
  assertEquals(attachments.length, 1);
  assertEquals(attachments[0].filename, 'Seven ways.pdf');
  assertEquals(attachments[0].content_type, 'application/pdf');
  assertEquals(Buffer.from(attachments[0].content, 'base64').subarray(0, 5).toString(), '%PDF-');
  assertEquals(calls[0].body?.post_as, '12345');
});

Deno.test('slides that cannot go into a PDF are posted as pictures', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { id: 'p1' } }, calls);
  await publishLinkedInPostV2(client, 'acc_1', undefined,
    { caption: 'Hi', images: ['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png'] }, async () => {}, fakeDownload());
  const attachments = calls[0].body?.attachments as Array<{ content_type: string }>;
  assertEquals(attachments.map((a) => a.content_type), ['image/png', 'image/png']);
});

Deno.test('media whose base64 body would pass the 1 MiB JSON cap goes out as multipart (a 786 KB GIF failed as JSON)', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { id: 'p1' } }, calls);
  const gif = async (): Promise<[string, Buffer]> => ['image.gif', Buffer.alloc(786 * 1024, 7)];
  await publishLinkedInPostV2(client, 'acc_1', '12345', { caption: 'Hello', images: ['https://cdn.example.com/a.gif'] }, async () => {}, gif);
  assertEquals(calls[0].body, undefined);
  const form = calls[0].form!;
  assertEquals(form.get('text'), 'Hello');
  assertEquals(form.get('post_as'), '12345');
  const file = form.get('attachments[0]') as File;
  assertEquals(file.name, 'image.gif');
  assertEquals(file.type, 'image/gif');
  assertEquals(file.size, 786 * 1024);
  assertEquals(form.get('attachments[1]'), null);
});

Deno.test('media that fits the JSON budget keeps the base64 JSON body', async () => {
  const calls: Call[] = [];
  const client = fakeClient({ '/acc_1/posts': { id: 'p1' } }, calls);
  await publishLinkedInPostV2(client, 'acc_1', undefined, { caption: 'Hi', images: ['https://cdn.example.com/a.png'] }, async () => {}, fakeDownload(Math.floor(JSON_BODY_BUDGET_BYTES * 3 / 4) - 3));
  assertEquals(calls[0].form, undefined);
  assertEquals((calls[0].body?.attachments as unknown[]).length, 1);
});
