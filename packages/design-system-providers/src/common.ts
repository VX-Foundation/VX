import { createHash } from 'node:crypto';
import { canonicalizeDesignSystemValue, parseDesignSystemIR, parseStrictDesignJson, validateDesignComponentMappings } from '@vx-foundation/design-system';
import type { DesignSystemIR, DesignTokenDefinition, DesignTokenInput, DesignTokenKind, DesignTokenPrimitive, DesignTokenReference } from '@vx-foundation/types';
import type { DesignSystemImportOptions, DesignSystemProviderFormat, DesignSystemProviderResult } from './types.js';

export const MAX_PROVIDER_INPUT_BYTES = 4 * 1024 * 1024;
export const MAX_EXTERNAL_TOKENS = 16_384;
export const MAX_EXTERNAL_DEPTH = 64;

export function providerDocument(input: string | unknown, label: string): unknown {
  if (typeof input !== 'string') return input;
  if (Buffer.byteLength(input, 'utf8') > MAX_PROVIDER_INPUT_BYTES) throw new Error(`${label} input exceeds ${MAX_PROVIDER_INPUT_BYTES} bytes.`);
  return parseStrictDesignJson(input);
}
const SAFE_NAME = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const SAFE_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

export function finishProviderResult(
  providerId: string,
  format: DesignSystemProviderFormat,
  systemInput: DesignSystemIR,
  options: DesignSystemImportOptions,
  warnings: readonly string[] = []
): DesignSystemProviderResult {
  validateImportOptions(options);
  const system = parseDesignSystemIR(systemInput);
  const mappings = validateDesignComponentMappings(system, options.mappings ?? []);
  const revision = `sha256-${createHash('sha256').update(canonicalizeDesignSystemValue({ system, mappings })).digest('base64')}`;
  return Object.freeze({
    metadata: Object.freeze({ id: providerId, format, deterministic: true as const, pipelineVersion: 1 as const, ...(options.source ? { source: options.source } : {}) }),
    system,
    mappings,
    revision,
    warnings: Object.freeze([...warnings])
  });
}

export function baseSystem(options: DesignSystemImportOptions, tokens: Readonly<Record<string, DesignTokenInput>>): DesignSystemIR {
  validateImportOptions(options);
  return { schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: options.name, version: options.version, tokens };
}

export function validateImportOptions(options: DesignSystemImportOptions): void {
  if (!options || typeof options !== 'object') throw new TypeError('VX design-system provider options are required.');
  if (typeof options.name !== 'string' || !SAFE_NAME.test(options.name)) throw new TypeError(`VX design-system provider name '${String(options.name)}' is invalid.`);
  if (typeof options.version !== 'string' || !SAFE_VERSION.test(options.version)) throw new TypeError(`VX design-system provider version '${String(options.version)}' is invalid.`);
  if (options.source !== undefined && (typeof options.source !== 'string' || !options.source.trim() || options.source.length > 2048 || /[\0\r\n]/u.test(options.source))) throw new TypeError('VX design-system provider source metadata is invalid.');
}

export function tokenReference(value: unknown): DesignTokenReference | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^\{([^{}]+)\}$/u.exec(value.trim());
  if (!match) return undefined;
  return { ref: normalizeTokenName(match[1]!) };
}

export function normalizeTokenName(value: string): string {
  const normalized = value.trim().replaceAll('/', '.').replace(/\s+/gu, '.').replace(/\.{2,}/gu, '.').replace(/^\.|\.$/gu, '');
  if (!normalized || normalized.length > 512 || /[{}$\0\r\n]/u.test(normalized)) throw new TypeError(`External design token name '${value}' is unsafe.`);
  return normalized;
}

export function tokenDefinition(kind: DesignTokenKind, value: DesignTokenPrimitive | DesignTokenReference, description?: string): DesignTokenDefinition {
  return { kind, value, ...(description ? { description: safeDescription(description) } : {}) };
}

export function safeDescription(value: string): string {
  if (typeof value !== 'string' || value.length > 4096 || /\0/u.test(value)) throw new TypeError('External design-token description is invalid.');
  return value;
}

export function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(Object.getOwnPropertyDescriptors(value)).every((descriptor) => !descriptor.get && !descriptor.set);
}

export function checkDepth(depth: number): void { if (depth > MAX_EXTERNAL_DEPTH) throw new Error(`External design-token document exceeds ${MAX_EXTERNAL_DEPTH} nesting levels.`); }
export function checkTokenCount(count: number): void { if (count > MAX_EXTERNAL_TOKENS) throw new Error(`External design-token document exceeds ${MAX_EXTERNAL_TOKENS} tokens.`); }


export function externalTokenPrimitive(kind: DesignTokenKind, value: unknown, label: string): DesignTokenPrimitive {
  if (kind === 'color') return colorValue(value, label);
  if (['dimension', 'font-size', 'letter-spacing', 'radius', 'border-width', 'breakpoint'].includes(kind)) return dimensionValue(value, label);
  if (kind === 'duration') return durationValue(value, label);
  if (kind === 'easing') return cubicBezierValue(value, label);
  if (kind === 'font-family') {
    if (typeof value === 'string') return value;
    if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string')) return value.join(', ');
    throw new TypeError(`${label} has an invalid font-family.`);
  }
  if (['number', 'line-height', 'opacity', 'font-weight', 'z-index'].includes(kind)) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') return value;
    throw new TypeError(`${label} has an invalid scalar value.`);
  }
  if (kind === 'shadow') {
    if (typeof value === 'string') return value;
    throw new TypeError(`${label} uses a composite shadow that must be normalized before VX import.`);
  }
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string.`);
  return value;
}

export function dimensionValue(value: unknown, label: string): string {
  if (typeof value === 'string') return value;
  if (!plainRecord(value) || typeof value['value'] !== 'number' || !Number.isFinite(value['value']) || typeof value['unit'] !== 'string' || !['px', 'rem'].includes(value['unit'])) throw new TypeError(`${label} must be a supported dimension.`);
  return `${value['value']}${value['unit']}`;
}
export function durationValue(value: unknown, label: string): string {
  if (typeof value === 'string') return value;
  if (!plainRecord(value) || typeof value['value'] !== 'number' || !Number.isFinite(value['value']) || typeof value['unit'] !== 'string' || !['ms', 's'].includes(value['unit'])) throw new TypeError(`${label} must be a supported duration.`);
  return `${value['value']}${value['unit']}`;
}
export function cubicBezierValue(value: unknown, label: string): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value) || value.length !== 4 || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) throw new TypeError(`${label} must contain four finite cubic-bezier coordinates.`);
  return `cubic-bezier(${value.join(', ')})`;
}
export function colorValue(value: unknown, label: string): string {
  if (typeof value === 'string') return value;
  if (!plainRecord(value)) throw new TypeError(`${label} must be a supported color.`);
  if (value['colorSpace'] === 'srgb' && Array.isArray(value['components']) && value['components'].length === 3 && value['components'].every((item) => typeof item === 'number' && Number.isFinite(item))) {
    const alpha = value['alpha'] === undefined ? 1 : value['alpha'];
    if (typeof alpha !== 'number' || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) throw new TypeError(`${label} has invalid alpha.`);
    return `color(srgb ${value['components'].join(' ')} / ${alpha})`;
  }
  const r = value['r'], g = value['g'], b = value['b'], a = value['a'] ?? 1;
  if ([r, g, b, a].every((item) => typeof item === 'number' && Number.isFinite(item)) && Number(a) >= 0 && Number(a) <= 1) return `color(srgb ${r} ${g} ${b} / ${a})`;
  throw new TypeError(`${label} uses an unsupported color representation.`);
}
