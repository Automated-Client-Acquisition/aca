import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { mapEvidence, parseJsonObject, pick } from './creative-generate.ts';

const REFS = {
  V1: { type: 'voc' as const, id: 'voc-1' },
  V2: { type: 'voc' as const, id: 'voc-2' },
  T1: { type: 'research_content' as const, id: 'post-1' },
};

Deno.test('mapEvidence keeps only refs that exist in the material, once each', () => {
  const ev = mapEvidence([{ ref: 'V1', note: 'says it twice' }, 'v2', '[T1]', { ref: 'V99' }, 'V1', { ref: 'X1' }], REFS);
  assertEquals(ev, [
    { type: 'voc', id: 'voc-1', note: 'says it twice' },
    { type: 'voc', id: 'voc-2' },
    { type: 'research_content', id: 'post-1' },
  ]);
  assertEquals(mapEvidence('V1', REFS), []);
  assertEquals(mapEvidence([{ ref: 'V42' }], REFS), []); // invented ref → no evidence → angle dropped
});

Deno.test('pick falls back when the model drifts from the vocabulary', () => {
  assertEquals(pick('Objection Flip', ['pain', 'objection_flip'] as const, 'pain'), 'objection_flip');
  assertEquals(pick('pattern-interrupt', ['question', 'pattern_interrupt'] as const, 'question'), 'pattern_interrupt');
  assertEquals(pick('vibes', ['pain', 'desire'] as const, 'pain'), 'pain');
  assertEquals(pick(undefined, ['pain'] as const, 'pain'), 'pain');
});

Deno.test('parseJsonObject reads fenced or chatty replies', () => {
  assertEquals(parseJsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assertEquals(parseJsonObject('Here you go: {"angles": []} hope it helps'), { angles: [] });
  assertEquals(parseJsonObject('nope'), null);
});
