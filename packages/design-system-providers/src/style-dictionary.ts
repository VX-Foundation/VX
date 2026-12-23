import type { DesignSystemIR, DesignTokenInput, DesignTokenKind } from '@vx-foundation/types';
import {
  baseSystem,
  checkDepth,
  checkTokenCount,
  externalTokenPrimitive,
  finishProviderResult,
  normalizeTokenName,
  plainRecord,
  providerDocument,
  tokenDefinition,
  tokenReference
} from './common.js';
import type { DesignSystemImportOptions, DesignSystemProviderResult } from './types.js';

/** Traditional Style Dictionary token types plus the VX/DTCG equivalents commonly emitted by transforms. */
const TYPE_MAP: Readonly<Record<string, DesignTokenKind>> = Object.freeze({
  color: 'color',
  dimension: 'dimension',
  sizing: 'dimension',
  spacing: 'dimension',
  fontFamily: 'font-family',
  fontFamilies: 'font-family',
  fontSize: 'font-size',
  fontSizes: 'font-size',
  fontWeight: 'font-weight',
  fontWeights: 'font-weight',
  lineHeight: 'line-height',
  lineHeights: 'line-height',
  letterSpacing: 'letter-spacing',
  duration: 'duration',
  cubicBezier: 'easing',
  easing: 'easing',
  shadow: 'shadow',
  boxShadow: 'shadow',
  radius: 'radius',
  borderRadius: 'radius',
  borderWidth: 'border-width',
  opacity: 'opacity',
  zIndex: 'z-index',
  breakpoint: 'breakpoint',
  number: 'number',
  string: 'string'
});

const TOKEN_METADATA = new Set(['value', 'type', 'description', 'comment', 'attributes', 'name', 'path', 'original', 'filePath', 'isSource']);

/**
 * Imports Style Dictionary source-token JSON directly. This is intentionally a data importer:
 * VX never executes Style Dictionary transforms, formatters, JavaScript config, or arbitrary hooks.
 */
export function importStyleDictionary(input: string | unknown, options: DesignSystemImportOptions): DesignSystemProviderResult {
  const document = providerDocument(input, 'VX Style Dictionary provider');
  if (!plainRecord(document)) throw new TypeError('VX Style Dictionary provider expects a plain JSON object.');
  const tokens: Record<string, DesignTokenInput> = Object.create(null) as Record<string, DesignTokenInput>;
  let count = 0;
  walk(document, [], undefined, 0, tokens, () => { count += 1; checkTokenCount(count); });
  const system: DesignSystemIR = baseSystem(options, Object.freeze(tokens));
  return finishProviderResult('vx:style-dictionary', 'style-dictionary', system, options);
}

function walk(
  node: Record<string, unknown>,
  path: readonly string[],
  inheritedType: string | undefined,
  depth: number,
  output: Record<string, DesignTokenInput>,
  counted: () => void
): void {
  checkDepth(depth);
  const ownType = typeof node['type'] === 'string' ? node['type'] : inheritedType;
  if (Object.prototype.hasOwnProperty.call(node, 'value')) {
    if (path.length === 0) throw new Error('VX Style Dictionary root cannot be a token.');
    const name = normalizeTokenName(path.join('.'));
    if (Object.prototype.hasOwnProperty.call(output, name)) throw new Error(`Duplicate external token '${name}'.`);
    const raw = node['value'];
    const reference = tokenReference(raw);
    const description = typeof node['description'] === 'string' ? node['description'] : typeof node['comment'] === 'string' ? node['comment'] : undefined;
    if (ownType !== undefined) {
      const kind = TYPE_MAP[ownType];
      if (!kind) throw new Error(`Style Dictionary token '${name}' uses unsupported type '${ownType}'.`);
      output[name] = tokenDefinition(kind, reference ?? externalTokenPrimitive(kind, raw, `Style Dictionary token '${name}'`), description);
    } else if (reference) {
      output[name] = reference;
    } else if (typeof raw === 'string' || (typeof raw === 'number' && Number.isFinite(raw))) {
      // Type-less Style Dictionary source files are common. VX safely infers primitive/color/dimension kinds during IR resolution.
      output[name] = raw;
    } else {
      throw new TypeError(`Style Dictionary token '${name}' must declare a supported type for composite values.`);
    }
    counted();
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('$') || TOKEN_METADATA.has(key)) continue;
    if (!plainRecord(value)) throw new TypeError(`Style Dictionary group '${[...path, key].join('.')}' must be an object.`);
    walk(value, [...path, key], ownType, depth + 1, output, counted);
  }
}
