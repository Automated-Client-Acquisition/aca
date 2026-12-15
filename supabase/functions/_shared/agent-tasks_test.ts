import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { AgentTaskError, clampLimit, fillSlotInput, parseKinds, planMediaUpload, runnerLabel, subjectUrl, taskOut } from './agent-tasks.ts';

const ORG = '11111111-1111-1111-1111-111111111111';

Deno.test('runnerLabel: the explicit header wins, trimmed and capped', () => {
  assertEquals(runnerLabel(new Headers({ 'x-aca-runner': '  Claude Code · mbp\n', 'user-agent': 'codex' }), 'MCP'), 'Claude Code · mbp');
  assertEquals(runnerLabel(new Headers({ 'x-aca-runner': 'x'.repeat(300) }), 'MCP').length, 120);
});

Deno.test('runnerLabel: falls back to the user agent, then the surface', () => {
  assertEquals(runnerLabel(new Headers({ 'user-agent': 'claude-code/2.1.0' }), 'MCP'), 'Claude Code');
  assertEquals(runnerLabel(new Headers({ 'user-agent': 'codex_cli_rs/0.40' }), 'MCP'), 'Codex');
  assertEquals(runnerLabel(new Headers({ 'user-agent': 'Claude-User' }), 'MCP'), 'Claude');
  assertEquals(runnerLabel(new Headers({ 'user-agent': 'curl/8' }), 'API'), 'API');
});

Deno.test('parseKinds: strings, arrays, empty, unknown', () => {
  assertEquals(parseKinds('fill_slot, fill_slot'), ['fill_slot']);
  assertEquals(parseKinds(['fill_slot', 'draft_reply']), ['fill_slot', 'draft_reply']);
  assertEquals(parseKinds(undefined), null);
  assertEquals(parseKinds(''), null);
  assertThrows(() => parseKinds('write_post'), AgentTaskError, 'Unknown task kind: write_post');
});

Deno.test('clampLimit', () => {
  assertEquals(clampLimit(undefined, 3, 20), 3);
  assertEquals(clampLimit('7', 3, 20), 7);
  assertEquals(clampLimit(500, 3, 20), 20);
  assertEquals(clampLimit(-1, 3, 20), 3);
});

Deno.test('fillSlotInput: keeps the post fields, accepts { post }', () => {
  assertEquals(fillSlotInput({ caption: 'Hi', images: ['https://x/a.png'], junk: 1 }), { caption: 'Hi', images: ['https://x/a.png'] });
  assertEquals(fillSlotInput({ post: { captions: { linkedin: 'A' }, status: 'draft' } }), { captions: { linkedin: 'A' }, status: 'draft' });
});

Deno.test('fillSlotInput: refuses a result with no text', () => {
  assertThrows(() => fillSlotInput(null), AgentTaskError);
  assertThrows(() => fillSlotInput({ caption: '   ' }), AgentTaskError, 'caption');
  assertThrows(() => fillSlotInput({ captions: { linkedin: '' } }), AgentTaskError, 'caption');
});

Deno.test('planMediaUpload: path under org/month, type from extension', () => {
  const plan = planMediaUpload(ORG, { filename: '/tmp/Slide 1 (final).PNG', size: 1000 }, new Date('2026-12-01T10:00:00Z'), 'abcd1234');
  assertEquals(plan.path, `${ORG}/2026-12/abcd1234-slide-1-final.png`);
  assertEquals(plan.content_type, 'image/png');
});

Deno.test('planMediaUpload: caps 25 MB images, 200 MB videos', () => {
  const MB = 1024 * 1024;
  assertThrows(() => planMediaUpload(ORG, { filename: 'a.jpg', size: 26 * MB }), AgentTaskError, '25 MB');
  assertEquals(planMediaUpload(ORG, { filename: 'a.mp4', size: 150 * MB }).content_type, 'video/mp4');
  assertThrows(() => planMediaUpload(ORG, { filename: 'a.mov', size: 201 * MB }), AgentTaskError, '200 MB');
});

Deno.test('planMediaUpload: refuses unknown types and missing size', () => {
  assertThrows(() => planMediaUpload(ORG, { filename: 'a.exe', size: 10 }), AgentTaskError, 'Unsupported');
  assertThrows(() => planMediaUpload(ORG, { filename: 'a.png' }), AgentTaskError, 'size');
  assertThrows(() => planMediaUpload(ORG, { size: 10 }), AgentTaskError, 'filename');
  // An explicit content type wins over the extension.
  assertEquals(planMediaUpload(ORG, { filename: 'render', content_type: 'image/webp; q=1', size: 10 }).path.endsWith('-render.webp'), true);
});

Deno.test('subjectUrl and taskOut', () => {
  const t = {
    id: 't1', kind: 'fill_slot', status: 'open', title: 'X', due_at: '2026-12-02T09:00:00Z', priority: 0,
    subject_type: 'post_group', subject_id: 'g1', attempts: 1, source: 'autopilot', payload: { a: 1 },
    claimed_at: '2026-12-01T09:00:00Z', claimed_by_label: 'Claude Code', claim_expires_at: '2026-12-01T09:30:00Z',
    created_at: '2026-12-01T00:00:00Z', completed_at: null, result: null,
  };
  assertEquals(subjectUrl(t)!.endsWith('/calendar?view=week&d=2026-12-02'), true);
  const out = taskOut(t, new Date('2026-12-03T00:00:00Z').getTime());
  assertEquals(out.overdue, true);
  assertEquals(out.claim, { by: 'Claude Code', at: '2026-12-01T09:00:00Z', expires_at: null });
  assertEquals('result' in out, false);
  assertEquals(taskOut({ ...t, status: 'done' }, new Date('2026-12-03T00:00:00Z').getTime()).overdue, false);
});
