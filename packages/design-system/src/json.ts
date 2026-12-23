import type { DesignSystemIR } from '@vx-foundation/types';
import { parseDesignSystemIR } from './validate.js';

export const MAX_STRICT_JSON_DEPTH = 128;

export type DesignSystemJsonErrorCode =
  | 'VX_DESIGN_JSON_INVALID'
  | 'VX_DESIGN_JSON_DUPLICATE_KEY'
  | 'VX_DESIGN_JSON_DEPTH_EXCEEDED';

export class DesignSystemJsonError extends SyntaxError {
  readonly code: DesignSystemJsonErrorCode;
  readonly offset: number;
  readonly path: string;

  constructor(code: DesignSystemJsonErrorCode, message: string, offset: number, path: string) {
    super(`${code} at ${path} (offset ${offset}): ${message}`);
    this.name = 'DesignSystemJsonError';
    this.code = code;
    this.offset = offset;
    this.path = path;
  }
}

/** Parses arbitrary JSON while rejecting duplicate object keys and excessive nesting. No executable input is evaluated. */
export function parseStrictDesignJson(source: string): unknown {
  if (typeof source !== 'string') throw new TypeError('VX design-system JSON source must be a string.');
  new StrictJsonScanner(source).parse();
  return JSON.parse(source) as unknown;
}

/** Parses declarative Design System IR JSON while rejecting duplicate object keys and excessive nesting. */
export function parseDesignSystemJson(source: string): Readonly<DesignSystemIR> {
  return parseDesignSystemIR(parseStrictDesignJson(source));
}

class StrictJsonScanner {
  private offset = 0;
  constructor(private readonly source: string) {}

  parse(): void {
    this.skipWhitespace();
    this.parseValue('$', 0);
    this.skipWhitespace();
    if (!this.end) this.fail('VX_DESIGN_JSON_INVALID', 'Unexpected trailing content.', '$');
  }

  private parseValue(path: string, depth: number): void {
    this.skipWhitespace();
    const character = this.peek();
    if (character === '{') {
      this.assertContainerDepth(depth + 1, path);
      return this.parseObject(path, depth + 1);
    }
    if (character === '[') {
      this.assertContainerDepth(depth + 1, path);
      return this.parseArray(path, depth + 1);
    }
    if (character === '"') { this.parseString(); return; }
    if (character === '-' || this.isDigit(character)) return this.parseNumber(path);
    if (this.consumeKeyword('true') || this.consumeKeyword('false') || this.consumeKeyword('null')) return;
    this.fail('VX_DESIGN_JSON_INVALID', 'Expected a JSON value.', path);
  }

  private parseObject(path: string, depth: number): void {
    this.expect('{', path);
    const keys = new Set<string>();
    this.skipWhitespace();
    if (this.match('}')) return;
    for (;;) {
      this.skipWhitespace();
      const keyOffset = this.offset;
      if (this.peek() !== '"') this.fail('VX_DESIGN_JSON_INVALID', 'Expected a quoted object key.', path);
      const key = this.parseString();
      if (keys.has(key)) throw new DesignSystemJsonError('VX_DESIGN_JSON_DUPLICATE_KEY', `Duplicate object key '${key}'.`, keyOffset, path);
      keys.add(key);
      this.skipWhitespace();
      this.expect(':', path);
      const childPath = `${path}.${escapePathSegment(key)}`;
      this.parseValue(childPath, depth);
      this.skipWhitespace();
      if (this.match('}')) return;
      this.expect(',', path);
    }
  }

  private parseArray(path: string, depth: number): void {
    this.expect('[', path);
    this.skipWhitespace();
    if (this.match(']')) return;
    let index = 0;
    for (;;) {
      this.parseValue(`${path}[${index}]`, depth);
      index += 1;
      this.skipWhitespace();
      if (this.match(']')) return;
      this.expect(',', path);
    }
  }

  private assertContainerDepth(depth: number, path: string): void {
    if (depth > MAX_STRICT_JSON_DEPTH) {
      this.fail('VX_DESIGN_JSON_DEPTH_EXCEEDED', `JSON nesting exceeds the maximum depth of ${MAX_STRICT_JSON_DEPTH}.`, path);
    }
  }

  private parseString(): string {
    this.expect('"', '$');
    let value = '';
    while (!this.end) {
      const character = this.next();
      if (character === '"') return value;
      if (character === '\\') {
        if (this.end) this.fail('VX_DESIGN_JSON_INVALID', 'Unterminated escape sequence.', '$');
        const escape = this.next();
        const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
        if (Object.prototype.hasOwnProperty.call(simple, escape)) { value += simple[escape]!; continue; }
        if (escape !== 'u') this.fail('VX_DESIGN_JSON_INVALID', `Invalid escape sequence \\${escape}.`, '$');
        const hex = this.source.slice(this.offset, this.offset + 4);
        if (!/^[0-9a-fA-F]{4}$/u.test(hex)) this.fail('VX_DESIGN_JSON_INVALID', 'Invalid Unicode escape sequence.', '$');
        value += String.fromCharCode(Number.parseInt(hex, 16));
        this.offset += 4;
        continue;
      }
      if (character.charCodeAt(0) < 0x20) this.fail('VX_DESIGN_JSON_INVALID', 'Control characters are not allowed in JSON strings.', '$');
      value += character;
    }
    this.fail('VX_DESIGN_JSON_INVALID', 'Unterminated JSON string.', '$');
  }

  private parseNumber(path: string): void {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(this.source.slice(this.offset));
    if (!match) this.fail('VX_DESIGN_JSON_INVALID', 'Invalid JSON number.', path);
    this.offset += match[0].length;
  }

  private consumeKeyword(keyword: string): boolean {
    if (!this.source.startsWith(keyword, this.offset)) return false;
    this.offset += keyword.length;
    return true;
  }

  private expect(character: string, path: string): void {
    if (!this.match(character)) this.fail('VX_DESIGN_JSON_INVALID', `Expected '${character}'.`, path);
  }

  private match(character: string): boolean {
    if (this.peek() !== character) return false;
    this.offset += 1;
    return true;
  }

  private skipWhitespace(): void { while (/\s/u.test(this.peek())) this.offset += 1; }
  private peek(): string { return this.source[this.offset] ?? ''; }
  private next(): string { return this.source[this.offset++] ?? ''; }
  private isDigit(value: string): boolean { return value >= '0' && value <= '9'; }
  private get end(): boolean { return this.offset >= this.source.length; }
  private fail(code: DesignSystemJsonErrorCode, message: string, path: string): never { throw new DesignSystemJsonError(code, message, this.offset, path); }
}

function escapePathSegment(value: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(value) ? value : JSON.stringify(value);
}
