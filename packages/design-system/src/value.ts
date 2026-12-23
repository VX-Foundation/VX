import type { DesignTokenInput, DesignTokenKind, DesignTokenPrimitive, DesignTokenReference } from '@vx-foundation/types';
import { DESIGN_TOKEN_KINDS } from './constants.js';

export function isTokenReference(value: unknown): value is DesignTokenReference {
  if (!isPlainObject(value)) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Object.keys(descriptors);
  const ref = descriptors['ref'];
  return keys.length === 1 && ref !== undefined && !ref.get && !ref.set && 'value' in ref && typeof ref.value === 'string';
}

export function tokenInputValue(input: DesignTokenInput): DesignTokenPrimitive | DesignTokenReference {
  if (typeof input === 'string' || typeof input === 'number' || isTokenReference(input)) return input;
  return input.value;
}

export function tokenInputKind(input: DesignTokenInput, resolvedReferenceKind?: DesignTokenKind): DesignTokenKind {
  if (typeof input === 'object' && input !== null && !isTokenReference(input)) return input.kind;
  if (isTokenReference(input)) return resolvedReferenceKind ?? 'string';
  return inferTokenKind(input);
}

export function inferTokenKind(value: DesignTokenPrimitive): DesignTokenKind {
  if (typeof value === 'number') return 'number';
  if (/^(?:#(?:[0-9a-f]{3,8})|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(|transparent$|currentcolor$)/iu.test(value)) return 'color';
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|cm|mm|in|pt|pc)$/u.test(value) || value === '0') return 'dimension';
  if (/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/u.test(value)) return 'duration';
  return 'string';
}

export function isKnownTokenKind(value: unknown): value is DesignTokenKind {
  return typeof value === 'string' && DESIGN_TOKEN_KINDS.includes(value as DesignTokenKind);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function isSafeCssScalar(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (/[;{}<\\\u0000-\u001F\u007F]/u.test(value) || value.includes('/*') || value.includes('*/')) return false;
  // A value is written inside a declaration: an open quote or parenthesis would swallow the declarations after it.
  let quote = '';
  let depth = 0;
  for (const character of value) {
    if (quote) { if (character === quote) quote = ''; continue; }
    if (character === '"' || character === "'") quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')') { depth -= 1; if (depth < 0) return false; }
  }
  return quote === '' && depth === 0;
}

/** Reads a declared entry by name without reaching inherited members such as `constructor` or `toString`. */
export function ownEntry<T>(record: Readonly<Record<string, T>> | undefined, name: string): T | undefined {
  return record && Object.prototype.hasOwnProperty.call(record, name) ? record[name] : undefined;
}

export function tokenValueMatchesKind(kind: DesignTokenKind, value: DesignTokenPrimitive): boolean {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return false;
    if (kind === 'opacity') return value >= 0 && value <= 1;
    if (kind === 'z-index') return Number.isInteger(value);
    if (kind === 'font-weight') return value >= 1 && value <= 1000;
    return ['number', 'line-height', 'font-weight', 'opacity', 'z-index'].includes(kind);
  }
  if (!isSafeCssScalar(value)) return false;
  switch (kind) {
    case 'color': return /^(?:#(?:[0-9a-f]{3,8})|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([^{};]+\)|transparent|currentcolor)$/iu.test(value);
    case 'dimension':
    case 'font-size':
    case 'letter-spacing':
    case 'radius':
    case 'border-width':
    case 'breakpoint': return value === '0' || /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|cm|mm|in|pt|pc)$/u.test(value);
    case 'duration': return /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)$/u.test(value);
    case 'easing': return /^(?:linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier\([^{};]+\)|steps\([^{};]+\))$/u.test(value);
    case 'font-weight': return /^(?:normal|bold|bolder|lighter|[1-9]00)$/u.test(value);
    case 'opacity': return /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/u.test(value);
    case 'z-index': return /^-?\d+$/u.test(value);
    case 'number':
    case 'line-height': return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value);
    case 'font-family':
    case 'shadow':
    case 'string': return value.length > 0;
  }
}
