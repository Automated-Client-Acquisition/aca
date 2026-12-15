import type { CellResult, Row } from './table-runners.ts';

const MAX_EXPRESSION_LENGTH = 2_048;
const MAX_TOKENS = 256;
const MAX_DEPTH = 32;
const MAX_TEXT_LENGTH = 16_000;

type Value = string | number | boolean | null;
type Token = {
  kind: 'number' | 'string' | 'reference' | 'identifier' | 'symbol' | 'end';
  value: string;
  offset: number;
};
type Expression =
  | { kind: 'literal'; value: Value }
  | { kind: 'reference'; key: string }
  | { kind: 'unary'; operator: string; operand: Expression }
  | { kind: 'binary'; operator: string; left: Expression; right: Expression }
  | { kind: 'conditional'; condition: Expression; yes: Expression; no: Expression }
  | { kind: 'call'; name: string; args: Expression[] };

const OPERATORS = new Map([
  ['||', 1], ['&&', 2],
  ['=', 3], ['==', 3], ['===', 3], ['!=', 3], ['!==', 3],
  ['<', 4], ['<=', 4], ['>', 4], ['>=', 4],
  ['+', 5], ['-', 5], ['*', 6], ['/', 6], ['%', 6],
]);
const FUNCTION_ARITY = new Map<string, [number, number]>([
  ['IF', [3, 3]], ['COALESCE', [1, 16]], ['CONCAT', [1, 16]],
  ['AND', [1, 16]], ['OR', [1, 16]], ['NOT', [1, 1]], ['ISBLANK', [1, 1]],
  ['UPPER', [1, 1]], ['LOWER', [1, 1]], ['TRIM', [1, 1]], ['LEN', [1, 1]],
  ['NUMBER', [1, 1]], ['TEXT', [1, 1]], ['ABS', [1, 1]], ['ROUND', [1, 2]],
  ['MIN', [1, 16]], ['MAX', [1, 16]],
]);
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

export class TableFormulaConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TableFormulaConfigurationError';
  }
}

function syntaxError(message: string, offset: number): never {
  throw new TableFormulaConfigurationError(`${message} at character ${offset + 1}.`);
}

function readString(source: string, start: number): { value: string; end: number } {
  const quote = source[start];
  let value = '';
  for (let index = start + 1; index < source.length; index++) {
    const character = source[index];
    if (character === quote) return { value, end: index + 1 };
    if (character === '\n' || character === '\r') syntaxError('Unclosed quoted text', start);
    if (character !== '\\') {
      value += character;
      continue;
    }
    const escaped = source[++index];
    if (escaped === 'n') value += '\n';
    else if (escaped === 'r') value += '\r';
    else if (escaped === 't') value += '\t';
    else if (escaped === '\\' || escaped === '"' || escaped === "'") value += escaped;
    else syntaxError('Invalid text escape', index - 1);
  }
  return syntaxError('Unclosed quoted text', start);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  for (let offset = 0; offset < source.length;) {
    const rest = source.slice(offset);
    const space = /^\s+/.exec(rest);
    if (space) {
      offset += space[0].length;
      continue;
    }
    if (tokens.length >= MAX_TOKENS) {
      throw new TableFormulaConfigurationError('The formula has too many operations.');
    }
    if (rest.startsWith('{{')) {
      const end = source.indexOf('}}', offset + 2);
      if (end === -1) syntaxError('Unclosed column reference', offset);
      const value = source.slice(offset + 2, end).trim();
      if (!value || /[{}\r\n]/.test(value)) syntaxError('Invalid column reference', offset);
      tokens.push({ kind: 'reference', value, offset });
      offset = end + 2;
      continue;
    }
    if (rest[0] === '"' || rest[0] === "'") {
      const { value, end } = readString(source, offset);
      tokens.push({ kind: 'string', value, offset });
      offset = end;
      continue;
    }
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(rest)?.[0];
    const identifier = /^[a-z][a-z0-9_]*/i.exec(rest)?.[0];
    const symbol = /^(?:===|!==|==|!=|<=|>=|&&|\|\||[()+\-*/%=!<>,?:])/.exec(rest)?.[0];
    if (number) {
      tokens.push({ kind: 'number', value: number, offset });
      offset += number.length;
    } else if (identifier) {
      tokens.push({ kind: 'identifier', value: identifier, offset });
      offset += identifier.length;
    } else if (symbol) {
      tokens.push({ kind: 'symbol', value: symbol, offset });
      offset += symbol.length;
    } else {
      syntaxError('Unexpected token', offset);
    }
  }
  tokens.push({ kind: 'end', value: '', offset: source.length });
  return tokens;
}

class FormulaParser {
  private index = 0;
  readonly referencedKeys = new Set<string>();

  constructor(private readonly tokens: Token[], private readonly columnKeys: Set<string>) {}

  private peek(): Token {
    return this.tokens[this.index];
  }

  private accept(symbol: string): boolean {
    const token = this.peek();
    if (token.kind !== 'symbol' || token.value !== symbol) return false;
    this.index++;
    return true;
  }

  private require(symbol: string): void {
    if (!this.accept(symbol)) syntaxError(`Expected "${symbol}"`, this.peek().offset);
  }

  parse(): Expression {
    this.accept('=');
    const result = this.expression(0, 0);
    if (this.peek().kind !== 'end') syntaxError('Unexpected token', this.peek().offset);
    return result;
  }

  private expression(minimum: number, depth: number): Expression {
    if (depth > MAX_DEPTH) {
      throw new TableFormulaConfigurationError('The formula is nested too deeply.');
    }
    let left = this.prefix(depth);
    while (true) {
      const token = this.peek();
      if (token.kind !== 'symbol') break;
      const precedence = OPERATORS.get(token.value);
      if (precedence === undefined || precedence < minimum) break;
      this.index++;
      left = { kind: 'binary', operator: token.value, left, right: this.expression(precedence + 1, depth + 1) };
    }
    if (minimum === 0 && this.accept('?')) {
      const yes = this.expression(0, depth + 1);
      this.require(':');
      return { kind: 'conditional', condition: left, yes, no: this.expression(0, depth + 1) };
    }
    return left;
  }

  private prefix(depth: number): Expression {
    const token = this.peek();
    this.index++;
    if (token.kind === 'reference') {
      if (!this.columnKeys.has(token.value)) syntaxError(`Unknown column "${token.value.slice(0, 80)}"`, token.offset);
      this.referencedKeys.add(token.value);
      return { kind: 'reference', key: token.value };
    }
    if (token.kind === 'string') return { kind: 'literal', value: token.value };
    if (token.kind === 'number') {
      const value = Number(token.value);
      if (!Number.isFinite(value)) syntaxError('Number is out of range', token.offset);
      return { kind: 'literal', value };
    }
    if (token.kind === 'identifier') {
      const name = token.value.toUpperCase();
      if (name === 'NULL') return { kind: 'literal', value: null };
      if (name === 'TRUE' || name === 'FALSE') return { kind: 'literal', value: name === 'TRUE' };
      const arity = FUNCTION_ARITY.get(name);
      if (!arity) syntaxError(`Unknown function "${token.value.slice(0, 80)}"`, token.offset);
      this.require('(');
      const args: Expression[] = [];
      if (!this.accept(')')) {
        do {
          args.push(this.expression(0, depth + 1));
          if (args.length > arity[1]) syntaxError(`${name} has too many arguments`, token.offset);
        } while (this.accept(','));
        this.require(')');
      }
      if (args.length < arity[0]) syntaxError(`${name} needs at least ${arity[0]} arguments`, token.offset);
      return { kind: 'call', name, args };
    }
    if (token.kind === 'symbol') {
      if (token.value === '(') {
        const inner = this.expression(0, depth + 1);
        this.require(')');
        return inner;
      }
      if (['!', '+', '-'].includes(token.value)) {
        return { kind: 'unary', operator: token.value, operand: this.expression(7, depth + 1) };
      }
    }
    return syntaxError('Expected a value, column reference, or function', token.offset);
  }
}

class FormulaValueError extends Error {}

function bounded(value: Value): Value {
  if (typeof value === 'string' && value.length > MAX_TEXT_LENGTH) {
    throw new FormulaValueError('Formula text exceeds the character limit.');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new FormulaValueError('Formula number is out of range.');
  }
  return value;
}

const isBlank = (value: Value) => value === null || (typeof value === 'string' && !value.trim());
const truthy = (value: Value) => !isBlank(value) && Boolean(value);
const text = (value: Value) => value === null ? '' : String(value);

function numeric(value: Value): number | null {
  if (isBlank(value)) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && DECIMAL.test(value.trim())) return bounded(Number(value)) as number;
  throw new FormulaValueError('A numeric operation received a nonnumeric value.');
}

function reference(data: Row['data'], key: string): Value {
  const value = Object.hasOwn(data, key) ? data[key] : null;
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return bounded(value);
  throw new FormulaValueError('Formulas require text, numbers, or checkboxes. Select a field from structured column data first.');
}

function evaluateBinary(expression: Extract<Expression, { kind: 'binary' }>, data: Row['data']): Value {
  const left = evaluate(expression.left, data);
  const { operator } = expression;
  if (operator === '&&') return truthy(left) && truthy(evaluate(expression.right, data));
  if (operator === '||') return truthy(left) || truthy(evaluate(expression.right, data));
  const right = evaluate(expression.right, data);
  if (['=', '==', '==='].includes(operator)) return left === right;
  if (operator === '!=' || operator === '!==') return left !== right;
  const a = numeric(left);
  const b = numeric(right);
  if (operator === '<') return a !== null && b !== null && a < b;
  if (operator === '<=') return a !== null && b !== null && a <= b;
  if (operator === '>') return a !== null && b !== null && a > b;
  if (operator === '>=') return a !== null && b !== null && a >= b;
  if (a === null || b === null) return null;
  if ((operator === '/' || operator === '%') && b === 0) throw new FormulaValueError('Cannot divide by zero.');
  switch (operator) {
    case '+': return bounded(a + b);
    case '-': return bounded(a - b);
    case '*': return bounded(a * b);
    case '/': return bounded(a / b);
    case '%': return bounded(a % b);
    default: throw new FormulaValueError('Unsupported formula operator.');
  }
}

function round(value: number, digits: number): Value {
  if (!Number.isInteger(digits) || Math.abs(digits) > 10) {
    throw new FormulaValueError('ROUND precision must be an integer between -10 and 10.');
  }
  // Shifting the decimal exponent avoids the common 1.005 * 100 rounding error.
  const [mantissa, exponent = '0'] = String(Math.abs(value)).split('e');
  const shifted = Number(`${mantissa}e${Number(exponent) + digits}`);
  if (!Number.isFinite(shifted)) return value;
  const rounded = Math.round(shifted);
  const [result, resultExponent = '0'] = String(rounded).split('e');
  return bounded(Math.sign(value) * Number(`${result}e${Number(resultExponent) - digits}`));
}

function evaluateCall(expression: Extract<Expression, { kind: 'call' }>, data: Row['data']): Value {
  const { name, args } = expression;
  const get = (index: number) => evaluate(args[index], data);
  if (name === 'IF') return get(truthy(get(0)) ? 1 : 2);
  if (name === 'AND') return args.every((arg) => truthy(evaluate(arg, data)));
  if (name === 'OR') return args.some((arg) => truthy(evaluate(arg, data)));
  if (name === 'COALESCE') {
    for (const arg of args) {
      const value = evaluate(arg, data);
      if (!isBlank(value)) return value;
    }
    return null;
  }
  if (name === 'CONCAT') {
    let joined = '';
    for (const arg of args) {
      joined += text(evaluate(arg, data));
      bounded(joined);
    }
    return joined;
  }
  if (name === 'MIN' || name === 'MAX') {
    const values = args.map((arg) => numeric(evaluate(arg, data))).filter((value) => value !== null);
    return values.length ? (name === 'MIN' ? Math.min(...values) : Math.max(...values)) : null;
  }
  const value = get(0);
  switch (name) {
    case 'NOT': return !truthy(value);
    case 'ISBLANK': return isBlank(value);
    case 'UPPER': return bounded(text(value).toUpperCase());
    case 'LOWER': return bounded(text(value).toLowerCase());
    case 'TRIM': return text(value).trim();
    case 'LEN': return text(value).length;
    case 'NUMBER': return numeric(value);
    case 'TEXT': return text(value);
    case 'ABS': {
      const number = numeric(value);
      return number === null ? null : Math.abs(number);
    }
    case 'ROUND': {
      const number = numeric(value);
      return number === null ? null : round(number, args.length > 1 ? numeric(get(1)) ?? 0 : 0);
    }
    default: throw new FormulaValueError('Unsupported formula function.');
  }
}

function evaluate(expression: Expression, data: Row['data']): Value {
  switch (expression.kind) {
    case 'literal': return expression.value;
    case 'reference': return reference(data, expression.key);
    case 'conditional': return evaluate(truthy(evaluate(expression.condition, data)) ? expression.yes : expression.no, data);
    case 'binary': return evaluateBinary(expression, data);
    case 'call': return evaluateCall(expression, data);
    case 'unary': {
      const value = evaluate(expression.operand, data);
      if (expression.operator === '!') return !truthy(value);
      const number = numeric(value);
      return number === null || expression.operator === '+' ? number : -number;
    }
  }
}

export function compileTableFormula(config: unknown, columns: { key: string }[]) {
  const expression = config && typeof config === 'object' && Object.hasOwn(config, 'expression')
    ? (config as Record<string, unknown>).expression
    : undefined;
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new TableFormulaConfigurationError('Enter a formula expression.');
  }
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new TableFormulaConfigurationError(`The formula exceeds ${MAX_EXPRESSION_LENGTH} characters.`);
  }
  const keys = new Set(columns.map((column) => column.key));
  if (!expression.startsWith('STEPS\n')) {
    const parser = new FormulaParser(tokenize(expression), keys);
    const tree = parser.parse();
    return { referencedKeys: [...parser.referencedKeys], evaluate: (data: Row['data']) => evaluate(tree, data) };
  }

  const expressions = expression.slice(6).split('\n').map((step) => step.trim()).filter(Boolean);
  if (expressions.length < 2 || expressions.length > 8) {
    throw new TableFormulaConfigurationError('Add between 2 and 8 Function steps.');
  }
  const referenceKeys = new Set<string>();
  const steps = expressions.map((step, index) => {
    const key = `__step_${index + 1}`;
    if (keys.has(key)) throw new TableFormulaConfigurationError(`The column key "${key}" is reserved for Function steps.`);
    const parser = new FormulaParser(tokenize(step), keys);
    const tree = parser.parse();
    for (const reference of parser.referencedKeys) if (!/^__step_[1-8]$/.test(reference)) referenceKeys.add(reference);
    keys.add(key);
    return { key, tree };
  });
  return {
    referencedKeys: [...referenceKeys],
    evaluate: (data: Row['data']) => {
      const values = { ...data };
      let latest: Value = null;
      for (const step of steps) {
        latest = evaluate(step.tree, values);
        values[step.key] = latest;
      }
      return latest;
    },
  };
}

export function makeTableFormula(config: unknown, columns: { key: string }[]): (row: Row) => Promise<CellResult> {
  const formula = compileTableFormula(config, columns);
  return (row) => {
    const meta = { provider: 'formula', at: new Date().toISOString() };
    try {
      const value = formula.evaluate(row.data);
      const outcome = value === null ? 'not_found' : 'found';
      return Promise.resolve({ value, credits: 0, outcome, meta: { ...meta, status: outcome } });
    } catch (error) {
      const message = error instanceof FormulaValueError ? error.message : 'The formula could not be calculated.';
      return Promise.resolve({ value: null, credits: 0, outcome: 'error', meta: { ...meta, status: 'error', error: message } });
    }
  };
}
