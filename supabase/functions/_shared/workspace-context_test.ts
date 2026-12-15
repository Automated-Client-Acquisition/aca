// Run: deno test --allow-env supabase/functions/_shared/workspace-context_test.ts
import { assertEquals, assertRejects, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { appendLog, ContextError, normalizeDomain, SECTIONS, updateContext } from './workspace-context.ts';

// Validation runs before any write, so a client that fails on use proves nothing was written.
const noDb = new Proxy({}, { get() { throw new Error('touched the database'); } }) as any;
const actor = { label: 'test', userId: null };

Deno.test('normalizeDomain: URLs and www collapse to the bare domain', () => {
  assertEquals(normalizeDomain('https://www.Lemlist.com/pricing?x=1'), 'lemlist.com');
  assertEquals(normalizeDomain('instantly.ai'), 'instantly.ai');
  assertThrows(() => normalizeDomain('not a domain'), ContextError);
  assertThrows(() => normalizeDomain(''), ContextError);
});

Deno.test('SECTIONS: the six typed sections', () => {
  assertEquals(SECTIONS.map((s) => s.slug), ['business_overview', 'offers', 'positioning', 'current_goal', 'writing_rules', 'channels']);
});

Deno.test('updateContext: refuses before writing anything', async () => {
  await assertRejects(() => updateContext(noDb, 'org', [], actor), ContextError, 'ops is required');
  await assertRejects(() => updateContext(noDb, 'org', [{ section: 'mission', content: 'x' }], actor), ContextError, 'Unknown section');
  await assertRejects(() => updateContext(noDb, 'org', [{ section: 'offers', content: 'x'.repeat(6001) }], actor), ContextError, 'the limit is 6000');
  await assertRejects(() => updateContext(noDb, 'org', [{ custom_section: 'Bad Slug!', content: 'x' }], actor), ContextError, 'must be a slug');
  await assertRejects(() => updateContext(noDb, 'org', [{ custom_section: 'offers', content: 'x' }], actor), ContextError, 'typed section');
  await assertRejects(() => updateContext(noDb, 'org', [{ add_competitors: [{ domain: 'nope' }] }], actor), ContextError, 'not a domain');
  // A bad op later in the batch stops the good one before it from being written.
  await assertRejects(() => updateContext(noDb, 'org', [{ section: 'offers', content: 'ok' }, { wat: 1 }], actor), ContextError, 'Unknown op');
});

Deno.test('appendLog: validates kind, summary, tags and refs', async () => {
  await assertRejects(() => appendLog(noDb, 'org', { kind: 'note', summary: 'x' }, actor), ContextError, 'kind must be one of');
  await assertRejects(() => appendLog(noDb, 'org', { kind: 'learning', summary: '   ' }, actor), ContextError, 'summary is required');
  await assertRejects(() => appendLog(noDb, 'org', { kind: 'learning', summary: 'x'.repeat(1001) }, actor), ContextError, 'the limit is 1000');
  await assertRejects(() => appendLog(noDb, 'org', { kind: 'research', summary: 'x', tags: ['has space'] }, actor), ContextError, 'short slug');
  await assertRejects(() => appendLog(noDb, 'org', { kind: 'decision', summary: 'x', refs: ['a'] }, actor), ContextError, 'refs must be an object');
});
