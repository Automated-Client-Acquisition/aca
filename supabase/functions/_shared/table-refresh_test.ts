import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isSchedulableTableColumn } from './table-refresh.ts';

Deno.test('scheduled and input-dependent runs accept read-only actions', () => {
  for (const type of ['signal', 'ai', 'waterfall', 'formula']) {
    assertEquals(isSchedulableTableColumn({ type }), true, type);
  }
  for (const kind of ['table_lookup', 'investors']) {
    assertEquals(isSchedulableTableColumn({ type: 'enrichment', config: { kind } }), true, kind);
  }
  assertEquals(isSchedulableTableColumn({ type: 'enrichment', config: { kind: 'http_request', method: 'GET' } }), true);
});

Deno.test('a pending scheduled run cannot become a write action after an edit', () => {
  for (const kind of ['table_route', 'automation', 'people']) {
    assertEquals(isSchedulableTableColumn({ type: 'enrichment', config: { kind } }), false, kind);
  }
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', undefined]) {
    assertEquals(isSchedulableTableColumn({ type: 'enrichment', config: { kind: 'http_request', method } }), false, method);
  }
  assertEquals(isSchedulableTableColumn(null), false);
});
