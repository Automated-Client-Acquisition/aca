import assert from 'node:assert/strict';
import { compileTableFormula, makeTableFormula, TableFormulaConfigurationError } from './table-formula.ts';

const columns = ['price', 'quantity', 'active', 'company', 'website', 'api_response'].map((key) => ({ key }));
const calculate = (expression: string, data: Record<string, unknown> = {}) =>
  compileTableFormula({ expression }, columns).evaluate(data);
const row = (data: Record<string, unknown>) => ({ id: 1, data, cell_meta: {} });

Deno.test('formula honors precedence and handles numeric columns imported as text', () => {
  const data = { price: '12.25', quantity: 3 };
  assert.equal(calculate('={{price}} * ({{quantity}} + 1) - 3 % 2', data), 48);
  assert.equal(calculate('ROUND(1.005, 2)'), 1.01);
  assert.equal(calculate('ROUND(-1.005, 2)'), -1.01);
  assert.equal(calculate('ABS(-2e1) / 4'), 5);
  assert.equal(calculate('MAX(2, 4, MIN(12, 8))'), 8);
});

Deno.test('formula uses short-circuit conditions and preserves boolean results', () => {
  const data = { quantity: '60', active: true };
  assert.equal(calculate('IF({{quantity}} >= 50 && {{active}}, "Qualified", 1 / 0)', data), 'Qualified');
  assert.equal(calculate('{{active}} ? "Active" : 1 / 0', data), 'Active');
  assert.equal(calculate('FALSE && 1 / 0'), false);
  assert.equal(calculate('TRUE || 1 / 0'), true);
  assert.equal(calculate('OR(NOT({{active}}), AND(TRUE, FALSE))', data), false);
});

Deno.test('formula handles blanks, zero, text and escaped strings', () => {
  assert.equal(calculate('COALESCE({{website}}, {{price}}, 20)', { price: 0 }), 0);
  assert.equal(calculate('COALESCE({{website}}, {{active}}, true)', { active: false }), false);
  assert.equal(calculate('ISBLANK({{website}})'), true);
  assert.equal(calculate('{{price}} + {{quantity}}', { price: 2 }), null);
  assert.equal(calculate('{{quantity}} > 0'), false);
  assert.equal(calculate('TRIM(CONCAT(UPPER({{company}}), " ", {{website}}))', { company: 'Acme' }), 'ACME');
  assert.equal(calculate(String.raw`CONCAT('one\'s', "\nrecord")`), "one's\nrecord");
});

Deno.test('only actual column references become dependencies', () => {
  const formula = compileTableFormula({ expression: 'IF({{active}}, CONCAT("{{missing}}", {{company}}), {{company}})' }, columns);
  assert.deepEqual(formula.referencedKeys, ['active', 'company']);
  assert.equal(formula.evaluate({ active: true, company: 'Acme' }), '{{missing}}Acme');
  const inherited = Object.create({ company: 'Inherited value' });
  assert.equal(calculate('{{company}}', inherited), null);
});

Deno.test('invalid syntax and operations outside the formula language fail at compile time', () => {
  for (const expression of [
    'IF(TRUE, 1, {{missing}})',
    'IF(1, 2)',
    'UPPER("first", "second")',
    'Math.random()',
    'constructor("return 1")',
    '{{api_response}}.status',
    '[1, 2]',
    '1; 2',
    '1 +',
    '"unclosed',
    '{{price',
    '1e999',
    '${() => {}}',
  ]) {
    assert.throws(() => calculate(expression), TableFormulaConfigurationError, expression);
  }
  assert.throws(() => calculate('('.repeat(40) + '1' + ')'.repeat(40)), /nested too deeply/);
  assert.throws(() => calculate('1+'.repeat(130) + '1'), /too many operations/);
  assert.throws(() => calculate('1 '.repeat(2_049)), /exceeds/);
});

Deno.test('formula runner records missing, error, and false outputs independently', async () => {
  const divide = makeTableFormula({ expression: '{{price}} / {{quantity}}' }, columns);
  const missing = await divide(row({ price: 1 }));
  assert.equal(missing.outcome, 'not_found');
  assert.equal(missing.value, null);
  assert.equal(missing.meta.status, 'not_found');

  const failed = await divide(row({ price: 1, quantity: 0 }));
  assert.equal(failed.outcome, 'error');
  assert.equal(failed.meta.error, 'Cannot divide by zero.');
  assert.equal(failed.credits, 0);

  const result = await makeTableFormula({ expression: '{{active}}' }, columns)(row({ active: false }));
  assert.equal(result.outcome, 'found');
  assert.equal(result.value, false);
  assert.equal(result.credits, 0);
});

Deno.test('formula caps text and rejects non-scalar values', async () => {
  const concat = makeTableFormula({ expression: 'CONCAT({{company}}, {{company}})' }, columns);
  const completed = await concat(row({ company: 'a'.repeat(8_000) }));
  assert.equal(completed.outcome, 'found');
  const tooLarge = await concat(row({ company: 'a'.repeat(8_001) }));
  assert.equal(tooLarge.outcome, 'error');
  assert.match(String(tooLarge.meta.error), /character limit/);
  const structured = await makeTableFormula({ expression: '{{api_response}}' }, columns)(row({ api_response: { status: 200 } }));
  assert.equal(structured.outcome, 'error');
  assert.match(String(structured.meta.error), /structured column data/);
});

Deno.test('Function steps expose their results in order and track only table dependencies', () => {
  const expression = 'STEPS\nNUMBER({{price}}) * {{quantity}}\nROUND({{__step_1}}, 2)\nCONCAT("Total: ", {{__step_2}})';
  const compiled = compileTableFormula({ expression }, columns);
  assert.deepEqual(compiled.referencedKeys, ['price', 'quantity']);
  assert.equal(compiled.evaluate({ price: '12.125', quantity: 3 }), 'Total: 36.38');
});

Deno.test('Function steps reject forward references, missing inputs, and collisions', () => {
  assert.throws(() => calculate('STEPS\n{{__step_2}}\n4'), /Unknown column/);
  assert.throws(() => calculate('STEPS\n{{missing}}\n4'), /Unknown column/);
  assert.throws(() => calculate('STEPS\n2'), /between 2 and 8/);
  const colliding = [...columns, { key: '__step_1' }];
  assert.throws(() => compileTableFormula({ expression: 'STEPS\n1\n2' }, colliding), /reserved/);
});
