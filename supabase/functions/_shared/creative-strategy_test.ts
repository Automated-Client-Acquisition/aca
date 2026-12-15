import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { adName, beats, CreativeError, evidence, oneOf, pad, parseAdName, tags, text } from './creative-strategy.ts';

Deno.test('ad names carry the codes and parse back', () => {
  const name = adName({ code: 'B-0142', format: 'ugc' }, 'A-001-H3');
  assertEquals(name, 'B-0142 | A-001-H3 | ugc');
  assertEquals(parseAdName(name), { brief: 'B-0142', hook: 'A-001-H3', angle: 'A-001' });
  assertEquals(parseAdName('spring promo b-0007 a-012 static'), { brief: 'B-0007', hook: null, angle: 'A-012' });
  assertEquals(parseAdName('no codes here'), { brief: null, hook: null, angle: null });
});

Deno.test('evidence is required on create and validated', () => {
  assertThrows(() => evidence(undefined, true), CreativeError);
  assertThrows(() => evidence([], true), CreativeError);
  assertThrows(() => evidence([{ type: 'voc' }], true), CreativeError, 'id or a url');
  assertThrows(() => evidence([{ type: 'vibes', id: 'x' }], true), CreativeError);
  assertEquals(evidence([{ type: 'voc', id: 'abc', note: 'n', extra: 1 }], true), [{ type: 'voc', id: 'abc', note: 'n' }]);
  assertEquals(evidence(undefined, false), []);
});

Deno.test('beats accept text or objects', () => {
  assertEquals(beats(['Open on the bill']), [{ says: 'Open on the bill' }]);
  assertEquals(beats([{ t: 0, shows: 'phone screen' }]), [{ t: '0', shows: 'phone screen' }]);
  assertThrows(() => beats([{ t: 1 }]), CreativeError);
});

Deno.test('small helpers', () => {
  assertEquals(pad(7, 4), '0007');
  assertEquals(oneOf('Paid', 'channel', ['organic', 'paid'] as const), 'paid');
  assertEquals(oneOf(undefined, 'channel', ['organic', 'paid'] as const, 'organic'), 'organic');
  assertThrows(() => oneOf('tv', 'channel', ['organic', 'paid'] as const), CreativeError);
  assertEquals(tags('A, b,a'), ['a', 'b']);
  assertEquals(text('  hi  ', 'x', 10), 'hi');
  assertThrows(() => text('x'.repeat(11), 'x', 10), CreativeError);
  assertThrows(() => text('', 'x', 10, { required: true }), CreativeError);
});
