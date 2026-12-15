import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { formatTrend } from './creative-strategy.ts';
import { formatProven, type RefMap } from './creative-generate.ts';

const refs: RefMap = {
  T1: { type: 'research_content', id: 'p1', author: 'alice' },
  T2: { type: 'research_content', id: 'p2', author: 'Alice' },
  T3: { type: 'research_content', id: 'p3', author: 'bob' },
  C1: { type: 'competitor_ad', id: 'ad1', days: 120 },
  C2: { type: 'competitor_ad', id: 'ad2', days: 45 },
  W1: { type: 'concept', id: 'c1' },
};

Deno.test('formatProven: one creator twice is not a format', () => {
  assertEquals(formatProven([{ type: 'research_content', id: 'p1' }, { type: 'research_content', id: 'p2' }], refs), false);
});

Deno.test('formatProven: two different creators is', () => {
  assertEquals(formatProven([{ type: 'research_content', id: 'p1' }, { type: 'research_content', id: 'p3' }], refs), true);
});

Deno.test('formatProven: a competitor ad needs 90+ days on its own', () => {
  assertEquals(formatProven([{ type: 'competitor_ad', id: 'ad2' }], refs), false);
  assertEquals(formatProven([{ type: 'competitor_ad', id: 'ad1' }], refs), true);
});

Deno.test('formatProven: our own winning concept counts', () => {
  assertEquals(formatProven([{ type: 'concept', id: 'c1' }], refs), true);
  assertEquals(formatProven([], refs), false);
});

Deno.test('formatTrend: needs 4 episodes', () => {
  assertEquals(formatTrend([2, 2, 2]).trend, null);
});

Deno.test('formatTrend: worn when the last 3 drop under the usual', () => {
  const t = formatTrend([2.4, 2.1, 0.9, 0.8, 0.7]);
  assertEquals(t.trend, 'worn');
  assertEquals(t.recent, 0.8);
});

Deno.test('formatTrend: worn when down 40%+ even above 1.0', () => {
  assertEquals(formatTrend([4, 4, 1.8, 1.9, 2]).trend, 'worn');
});

Deno.test('formatTrend: falling, steady, rising', () => {
  assertEquals(formatTrend([2, 2, 1.6, 1.6, 1.6]).trend, 'falling');
  assertEquals(formatTrend([2, 2, 2, 2.1, 1.9]).trend, 'steady');
  assert(formatTrend([1.5, 1.5, 2, 2.2, 2.4]).trend === 'rising');
});
