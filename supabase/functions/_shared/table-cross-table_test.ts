import assert from 'node:assert/strict';
import { mapRouteActionRow, TableCrossTableConfigurationError } from './table-cross-table.ts';

Deno.test('route mappings preserve values including null, false, and zero', () => {
  const values = mapRouteActionRow({ input: false, value: 0, optional: null }, null, [
    ['enabled', 'input'], ['amount', 'value'], ['note', 'optional'], ['missing', 'absent'],
  ]);
  assert.deepEqual(values, [{ enabled: false, amount: 0, note: null }]);
});

Deno.test('fan out uses exact item keys and ignores items with no mapped values', () => {
  const array = [{ 'a.b': 'literal', a: { b: 'nested' } }, { a: {} }, { 'a.b': 'other' }];
  const values = mapRouteActionRow({ payload: array }, 'payload', [['label', 'a.b']]);
  assert.deepEqual(values, [{ label: 'literal' }, { label: 'other' }]);
  assert.deepEqual(mapRouteActionRow({}, 'payload', [['label', 'a.b']]), []);
});

Deno.test('fan out validates the whole batch before yielding any writes', () => {
  const mapping: Array<[string, string]> = [['text', 'value']];
  assert.throws(() => mapRouteActionRow({ results: [{ value: 'ready' }, false] }, 'results', mapping), TableCrossTableConfigurationError);
  assert.throws(() => mapRouteActionRow({ results: {} }, 'results', mapping), TableCrossTableConfigurationError);
  assert.throws(() => mapRouteActionRow({ results: Array.from({ length: 101 }, () => ({ value: 'x' })) }, 'results', mapping), /up to 100/);
  assert.throws(() => mapRouteActionRow({ value: 'x'.repeat(256_000) }, null, mapping), /256 KB/);
});
