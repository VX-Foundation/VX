import type { Diagnostic, ExpressionNode, SourcePosition } from '@vx-foundation/types';
import { createDiagnostic, DiagnosticCodes } from './errors.js';

import type { Scanner } from './scanner.js';

/**
 * Every expression captured by the VX parser is stored as raw text plus a
 * source span. Syntax-tree expression analysis, dependency resolution, and
 * client/server validation happen in the compiler. This package only locates
 * expression boundaries while preserving the original source text.
 */

const OPENERS = new Set(['(', '[', '{']);
const CLOSERS = new Set([')', ']', '}']);
const QUOTES = new Set(['"', "'", '`']);
const MAX_REGEX_PROBE = 2_048;
/** Tokens after which an expression cannot be complete, so the text that follows still belongs to it. */
const INCOMPLETE_EXPRESSION = /(?:[-+*/%&|^=<>!?:,.([{~]|\b(?:new|typeof|instanceof|in|of|await|void|delete|return))$/;

function positionAfter(start: SourcePosition, text: string): SourcePosition {
  let line = start.line;
  let column = start.column;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') { line++; column = 1; }
    else column++;
  }
  return { offset: start.offset + text.length, line, column };
}

function trimmedExpression(scanner: Scanner, raw: string, start: SourcePosition, end = scanner.position()): ExpressionNode {
  const text = raw.trim();
  if (raw !== text) {
    const leading = raw.length - raw.trimStart().length;
    if (leading) start = positionAfter(start, raw.slice(0, leading));
    if (leading + text.length < raw.length) end = positionAfter(start, text);
  }
  return { kind: 'Expression', text, span: scanner.span(start, end) };
}

/** Consumes a `"`, `'` or `` ` `` string literal (with escapes) starting at the current position. */
export function readStringLiteralRaw(scanner: Scanner): string {
  const quote = scanner.peek();
  let text = scanner.advance();

  while (!scanner.isAtEnd) {
    const char = scanner.peek();

    if (char === '\\') {
      text += scanner.advance();
      if (!scanner.isAtEnd) {
        text += scanner.advance();
      }
      continue;
    }

    if (quote === '`' && scanner.lookingAt('${')) {
      text += scanner.advance();
      const interpolation = readBraceBody(scanner);
      text += '{' + interpolation.body;
      if (interpolation.terminated) text += '}';
      continue;
    }

    if (char === quote) {
      text += scanner.advance();
      break;
    }

    text += scanner.advance();
  }

  return text;
}

function canStartRegex(scanner: Scanner): boolean {
  let previous = -1;
  while (/\s/.test(scanner.peek(previous))) previous--;
  const char = scanner.peek(previous);
  if (!char || '([{=:,;!?&|+-*%~<>'.includes(char)) return true;
  let word = '';
  while (/[\w$]/.test(scanner.peek(previous))) word = scanner.peek(previous--) + word;
  return ['return', 'throw', 'case', 'typeof', 'void', 'yield', 'await'].includes(word);
}

/** Consume a literal or comment as one unit when searching for VX delimiters. */
export function readLiteralOrComment(scanner: Scanner): string | undefined {
  if (QUOTES.has(scanner.peek())) return readStringLiteralRaw(scanner);
  if (scanner.lookingAt('//')) return scanner.readUntil('\n');
  if (scanner.match('/*')) {
    let text = '/*';
    while (!scanner.isAtEnd && !scanner.lookingAt('*/')) text += scanner.advance();
    return text + (scanner.match('*/') ? '*/' : '');
  }
  if (scanner.peek() === '/' && canStartRegex(scanner)) {
    // A slash closes the pattern only outside escapes and character classes.
    // Only the current line, bounded: probing the whole remaining source at every slash is quadratic.
    const probe = scanner.peekLine(MAX_REGEX_PROBE);
    const pattern = /^\/(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\\[\r\n])+\/[a-z]*/.exec(probe);
    if (pattern) {
      scanner.match(pattern[0]);
      return pattern[0];
    }
  }
  return undefined;
}

/** Reads the unescaped contents of a quoted string, consuming both quotes. */
export function readStringLiteralValue(scanner: Scanner): string | null {
  const quote = scanner.peek();
  if (quote !== '"' && quote !== "'") return null;

  scanner.advance();
  let value = '';

  while (!scanner.isAtEnd && scanner.peek() !== quote) {
    if (scanner.peek() === '\\') {
      scanner.advance();
      value += scanner.advance();
      continue;
    }

    value += scanner.advance();
  }

  if (scanner.peek() !== quote) return null;

  scanner.advance();
  return value;
}

/**
 * Reads an expression delimited by a matching pair of brackets (e.g. `(` … `)`),
 * respecting nested brackets and string literals. Expects the cursor to be
 * positioned at `open` and consumes through the matching `close`.
 */
export function readBracketedExpression(scanner: Scanner, open: string, close: string, diagnostics: Diagnostic[]): ExpressionNode {
  const start = scanner.position();

  if (scanner.peek() !== open) {
    return { kind: 'Expression', text: '', span: scanner.span(start) };
  }

  scanner.advance();
  const innerStart = scanner.position();
  let depth = 1;
  let text = '';

  while (!scanner.isAtEnd && depth > 0) {
    const char = scanner.peek();

    const literal = readLiteralOrComment(scanner);
    if (literal !== undefined) {
      text += literal;
      continue;
    }

    if (char === open) {
      depth += 1;
      text += scanner.advance();
      continue;
    }

    if (char === close) {
      depth -= 1;
      if (depth === 0) {
        const end = scanner.position();
        scanner.advance();
        return trimmedExpression(scanner, text, innerStart, end);
      }
      text += scanner.advance();
      continue;
    }

    text += scanner.advance();
  }

  diagnostics.push(createDiagnostic(DiagnosticCodes.ExpectedToken, `Expected '${close}' to close '${open}'.`, scanner.span(start, innerStart)));
  return trimmedExpression(scanner, text, innerStart);
}

export function readParenExpression(scanner: Scanner, diagnostics: Diagnostic[]): ExpressionNode {
  return readBracketedExpression(scanner, '(', ')', diagnostics);
}

/**
 * Reads an expression that ends at a top-level (bracket-depth-zero) newline,
 * or at one of `stopChars` when also at depth zero — used for `#script`
 * declarations such as `state count = 0` or `prop label: string`, which
 * are not wrapped in an explicit delimiter pair.
 */
export function readLineExpression(scanner: Scanner, stopChars: string[] = [], mode: 'expression' | 'type' = 'expression'): ExpressionNode {
  const start = scanner.position();
  let depth = 0;
  let text = '';

  while (!scanner.isAtEnd) {
    const char = scanner.peek();

    if (depth === 0 && char === '\n') {
      break;
    }

    // `=>` belongs to a function type; it is not the start of an initializer.
    if (depth === 0 && stopChars.includes(char) && !(char === '=' && scanner.peek(1) === '>')) {
      break;
    }

    // A trailing line comment is not part of the value; non-JavaScript consumers would keep it verbatim.
    if (depth === 0 && scanner.lookingAt('//')) {
      scanner.readUntil('\n');
      continue;
    }

    const literal = readLiteralOrComment(scanner);
    if (literal !== undefined) {
      text += literal;
      continue;
    }

    if (OPENERS.has(char) || (mode === 'type' && char === '<')) {
      depth += 1;
      text += scanner.advance();
      continue;
    }

    if (CLOSERS.has(char) || (mode === 'type' && char === '>' && scanner.peek(-1) !== '=')) {
      depth = Math.max(0, depth - 1);
      text += scanner.advance();
      continue;
    }

    text += scanner.advance();
  }

  return trimmedExpression(scanner, text, start);
}

/**
 * Reads a property value expression inside a role declaration or widget block,
 * stopping at newlines, stopChars, or when whitespace is followed by the start
 * of the next property (e.g. `propName:`), role (`@role`), child widget, or block keyword.
 */
export function readPropertyExpression(scanner: Scanner, stopChars: string[] = []): ExpressionNode {
  const start = scanner.position();
  let depth = 0;
  let ternaryDepth = 0;
  let text = '';

  while (!scanner.isAtEnd) {
    const char = scanner.peek();

    if (depth === 0 && char === '\n') {
      break;
    }

    if (depth === 0 && stopChars.includes(char)) {
      break;
    }

    if (depth === 0 && char === ',' && ternaryDepth === 0) {
      break;
    }

    if (depth === 0 && (char === ' ' || char === '\t') && ternaryDepth === 0) {
      // Never split while the expression is still open: `"Total " + String(n)` is one value.
      const written = text.trimEnd();
      if (written && !INCOMPLETE_EXPRESSION.test(written) && isNextPropertyOrBlockAhead(scanner)) {
        break;
      }
    }

    if (depth === 0 && scanner.lookingAt('//')) {
      scanner.readUntil('\n');
      continue;
    }

    const literal = readLiteralOrComment(scanner);
    if (literal !== undefined) {
      text += literal;
      continue;
    }

    if (OPENERS.has(char)) {
      depth += 1;
      text += scanner.advance();
      continue;
    }

    if (CLOSERS.has(char)) {
      depth = Math.max(0, depth - 1);
      text += scanner.advance();
      continue;
    }

    if (depth === 0) {
      if (scanner.lookingAt('??')) {
        scanner.match('??');
        text += '??';
        continue;
      }
      if (char === '?' && scanner.peek(1) !== '.') {
        ternaryDepth += 1;
      } else if (char === ':' && ternaryDepth > 0) {
        ternaryDepth -= 1;
      }
    }

    text += scanner.advance();
  }

  return trimmedExpression(scanner, text, start);
}

function isNextPropertyOrBlockAhead(scanner: Scanner): boolean {
  const rest = scanner.peekRest();
  const trimmed = rest.replace(/^[ \t]+/, '');
  if (!trimmed || trimmed.startsWith('\n') || trimmed.startsWith('}') || trimmed.startsWith(',')) {
    return false;
  }
  if (trimmed.startsWith('@')) return true;

  const idMatch = /^[A-Za-z_$][A-Za-z0-9_$-]*/.exec(trimmed);
  if (!idMatch) return false;
  const ident = idMatch[0];
  if (['when', 'content', 'part', 'keyframes', 'css', 'before', 'after', 'placeholder'].includes(ident)) {
    return true;
  }
  const afterId = trimmed.slice(ident.length).replace(/^[ \t]+/, '');
  if (afterId.startsWith(':')) return true;
  if (afterId.startsWith('=>')) return true;
  if (/^[A-Z]/.test(ident) && (/^[({\s@]/.test(afterId) || afterId === '')) {
    return true;
  }
  return false;
}

/**
 * Reads the raw body of an action, effect, or lifecycle block while
 * respecting nested braces and string literals. The compiler later parses
 * this body as TypeScript syntax for dependencies, security, and lowering.
 */
export function readBraceBody(scanner: Scanner): { body: string; contentStart: SourcePosition; terminated: boolean } {
  if (scanner.peek() !== '{') {
    return { body: '', contentStart: scanner.position(), terminated: false };
  }

  scanner.advance();
  const contentStart = scanner.position();
  let depth = 1;
  let body = '';

  while (!scanner.isAtEnd && depth > 0) {
    const char = scanner.peek();

    const literal = readLiteralOrComment(scanner);
    if (literal !== undefined) {
      body += literal;
      continue;
    }

    if (char === '{') {
      depth += 1;
      body += scanner.advance();
      continue;
    }

    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        scanner.advance();
        return { body, contentStart, terminated: true };
      }
      body += scanner.advance();
      continue;
    }

    body += scanner.advance();
  }

  return { body, contentStart, terminated: false };
}
