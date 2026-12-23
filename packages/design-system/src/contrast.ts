import type { DesignSystemContrastCheckConfig, DesignSystemIR } from '@vx-foundation/types';
import { resolveDesignSystemIR } from './resolve.js';

export interface DesignSystemContrastResult {
  foreground: string;
  background: string;
  ratio: number;
  minimumRatio: number;
}

const LEVEL_RATIO = Object.freeze({ 'aa-large': 3, aa: 4.5, aaa: 7 } as const);

/** Validates configured contrast pairs against fully resolved design-token values. */
export function validateDesignSystemContrast(system: DesignSystemIR, checks: readonly DesignSystemContrastCheckConfig[] = []): readonly Readonly<DesignSystemContrastResult>[] {
  if (!Array.isArray(checks)) throw new TypeError('VX design-system contrast checks must be an array.');
  if (checks.length > 512) throw new Error('VX design-system contrast checks exceed 512 entries.');
  if (checks.length === 0) return Object.freeze([]);
  const resolved = resolveDesignSystemIR(system);
  const results: DesignSystemContrastResult[] = [];
  const failures: string[] = [];
  for (let index = 0; index < checks.length; index += 1) {
    const check = validateCheck(checks[index], index);
    const foreground = resolved.tokens[check.foreground];
    const background = resolved.tokens[check.background];
    if (!foreground) throw new Error(`VX_DESIGN_CONTRAST_TOKEN_MISSING: Foreground token '${check.foreground}' is not declared.`);
    if (!background) throw new Error(`VX_DESIGN_CONTRAST_TOKEN_MISSING: Background token '${check.background}' is not declared.`);
    if (foreground.kind !== 'color') throw new Error(`VX_DESIGN_CONTRAST_TOKEN_KIND: Foreground token '${check.foreground}' resolves as '${foreground.kind}', not 'color'.`);
    if (background.kind !== 'color') throw new Error(`VX_DESIGN_CONTRAST_TOKEN_KIND: Background token '${check.background}' resolves as '${background.kind}', not 'color'.`);
    const foregroundRgb = parseOpaqueColor(foreground.value, check.foreground);
    const backgroundRgb = parseOpaqueColor(background.value, check.background);
    const ratio = contrastRatio(foregroundRgb, backgroundRgb);
    results.push(Object.freeze({ foreground: check.foreground, background: check.background, ratio, minimumRatio: check.minimumRatio }));
    if (ratio + Number.EPSILON < check.minimumRatio) failures.push(`${check.foreground} on ${check.background}: ${ratio.toFixed(2)}:1 < ${check.minimumRatio}:1`);
  }
  if (failures.length > 0) throw new Error(`VX_DESIGN_CONTRAST_FAILED: ${failures.join('; ')}`);
  return Object.freeze(results);
}

function validateCheck(input: DesignSystemContrastCheckConfig | undefined, index: number): Required<Pick<DesignSystemContrastCheckConfig, 'foreground' | 'background'>> & { minimumRatio: number } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError(`VX design-system contrast check ${index} must be a plain object.`);
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError(`VX design-system contrast check ${index} must use a plain object prototype.`);
  const descriptors = Object.getOwnPropertyDescriptors(input);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (descriptor.get || descriptor.set || !['foreground', 'background', 'level', 'minimumRatio'].includes(key)) throw new TypeError(`VX design-system contrast check ${index} field '${key}' is invalid.`);
  }
  if (typeof input.foreground !== 'string' || !input.foreground.trim()) throw new TypeError(`VX design-system contrast check ${index}.foreground must name a token.`);
  if (typeof input.background !== 'string' || !input.background.trim()) throw new TypeError(`VX design-system contrast check ${index}.background must name a token.`);
  if (input.level !== undefined && input.minimumRatio !== undefined) throw new TypeError(`VX design-system contrast check ${index} cannot declare both level and minimumRatio.`);
  if (input.level !== undefined && !Object.prototype.hasOwnProperty.call(LEVEL_RATIO, input.level)) throw new TypeError(`VX design-system contrast check ${index}.level '${String(input.level)}' is unsupported.`);
  if (input.minimumRatio !== undefined && (typeof input.minimumRatio !== 'number' || !Number.isFinite(input.minimumRatio) || input.minimumRatio < 1 || input.minimumRatio > 21)) throw new TypeError(`VX design-system contrast check ${index}.minimumRatio must be between 1 and 21.`);
  return { foreground: input.foreground, background: input.background, minimumRatio: input.minimumRatio ?? LEVEL_RATIO[input.level ?? 'aa'] };
}

type Rgb = readonly [number, number, number];
function parseOpaqueColor(value: string | number, token: string): Rgb {
  if (typeof value !== 'string') throw new TypeError(`VX_DESIGN_CONTRAST_COLOR_UNSUPPORTED: Token '${token}' is not a CSS color string.`);
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/u.exec(text);
  if (hex) {
    const digits = hex[1]!;
    if (digits.length === 8 && digits.slice(6) !== 'ff') throw new TypeError(`VX_DESIGN_CONTRAST_ALPHA_UNSUPPORTED: Token '${token}' must resolve to an opaque color.`);
    const full = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits.slice(0, 6);
    return [Number.parseInt(full.slice(0, 2), 16) / 255, Number.parseInt(full.slice(2, 4), 16) / 255, Number.parseInt(full.slice(4, 6), 16) / 255];
  }
  const srgb = /^color\(srgb\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*\/\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)))?\)$/u.exec(text);
  if (srgb) {
    const alpha = srgb[4] === undefined ? 1 : Number(srgb[4]);
    if (alpha !== 1) throw new TypeError(`VX_DESIGN_CONTRAST_ALPHA_UNSUPPORTED: Token '${token}' must resolve to an opaque color.`);
    return normalizeRgb([Number(srgb[1]), Number(srgb[2]), Number(srgb[3])], token);
  }
  const rgb = /^rgba?\(\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)%?)\s*[, ]\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)%?)\s*[, ]\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)%?)(?:\s*[,/]\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)%?))?\s*\)$/u.exec(text);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : component(rgb[4], 1);
    if (alpha !== 1) throw new TypeError(`VX_DESIGN_CONTRAST_ALPHA_UNSUPPORTED: Token '${token}' must resolve to an opaque color.`);
    return normalizeRgb([component(rgb[1]!, 255), component(rgb[2]!, 255), component(rgb[3]!, 255)], token);
  }
  throw new TypeError(`VX_DESIGN_CONTRAST_COLOR_UNSUPPORTED: Token '${token}' uses unsupported color '${value}'. Use opaque hex, rgb(), or color(srgb ...).`);
}

function component(value: string, scale: number): number { return value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value) / scale; }
function normalizeRgb(input: readonly number[], token: string): Rgb {
  if (input.some((item) => !Number.isFinite(item) || item < 0 || item > 1)) throw new TypeError(`VX_DESIGN_CONTRAST_COLOR_UNSUPPORTED: Token '${token}' has out-of-range color components.`);
  return [input[0]!, input[1]!, input[2]!];
}
function contrastRatio(left: Rgb, right: Rgb): number {
  const a = luminance(left); const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function luminance(rgb: Rgb): number {
  const linear = rgb.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}
