import type { DesignSystemIR, DesignTokenInput, DesignTokenKind } from '@vx-foundation/types';
import { baseSystem, checkDepth, checkTokenCount, externalTokenPrimitive, finishProviderResult, normalizeTokenName, plainRecord, providerDocument, tokenDefinition, tokenReference } from './common.js';
import type { DesignSystemImportOptions, DesignSystemProviderResult } from './types.js';

const LEGACY_TYPE_MAP: Readonly<Record<string, DesignTokenKind>> = Object.freeze({
  color: 'color', dimension: 'dimension', sizing: 'dimension', spacing: 'dimension', borderRadius: 'radius', borderWidth: 'border-width',
  fontFamilies: 'font-family', fontFamily: 'font-family', fontSizes: 'font-size', fontSize: 'font-size', fontWeights: 'font-weight', fontWeight: 'font-weight',
  lineHeights: 'line-height', lineHeight: 'line-height', letterSpacing: 'letter-spacing', opacity: 'opacity', number: 'number', duration: 'duration',
  cubicBezier: 'easing', boxShadow: 'shadow', string: 'string'
});

export type TokensStudioFormat = 'auto' | 'legacy' | 'dtcg';
export interface TokensStudioImportOptions extends DesignSystemImportOptions { format?: TokensStudioFormat; }

export function importTokensStudio(input: string | unknown, options: TokensStudioImportOptions): DesignSystemProviderResult {
  const document = providerDocument(input, 'VX Tokens Studio provider');
  if (!plainRecord(document)) throw new TypeError('VX Tokens Studio provider expects a plain JSON object.');
  const format = options.format === 'legacy' || options.format === 'dtcg' ? options.format : detectFormat(document);
  const tokens: Record<string, DesignTokenInput> = Object.create(null) as Record<string, DesignTokenInput>;
  let count = 0;
  walk(document, [], undefined, format, 0, tokens, () => { count += 1; checkTokenCount(count); });
  const system: DesignSystemIR = baseSystem(options, Object.freeze(tokens));
  return finishProviderResult('vx:tokens-studio', format === 'dtcg' ? 'tokens-studio-dtcg' : 'tokens-studio-legacy', system, options);
}

function detectFormat(input: Record<string, unknown>): 'legacy' | 'dtcg' {
  let sawDtcg = false; let sawLegacy = false;
  const inspect = (node: Record<string, unknown>, depth: number): void => {
    checkDepth(depth);
    if (Object.prototype.hasOwnProperty.call(node, '$value')) sawDtcg = true;
    if (Object.prototype.hasOwnProperty.call(node, 'value')) sawLegacy = true;
    for (const [key, value] of Object.entries(node)) if (!key.startsWith('$') && key !== 'value' && key !== 'type' && plainRecord(value)) inspect(value, depth + 1);
  };
  inspect(input, 0);
  if (sawDtcg && sawLegacy) throw new Error('VX Tokens Studio provider refuses mixed DTCG and legacy token formats in one document.');
  return sawDtcg ? 'dtcg' : 'legacy';
}

function walk(node: Record<string, unknown>, path: readonly string[], inheritedType: string | undefined, format: 'legacy' | 'dtcg', depth: number, output: Record<string, DesignTokenInput>, counted: () => void): void {
  checkDepth(depth);
  const valueKey = format === 'dtcg' ? '$value' : 'value';
  const typeKey = format === 'dtcg' ? '$type' : 'type';
  const descriptionKey = format === 'dtcg' ? '$description' : 'description';
  const ownType = typeof node[typeKey] === 'string' ? node[typeKey] as string : inheritedType;
  if (Object.prototype.hasOwnProperty.call(node, valueKey)) {
    if (path.length === 0) throw new Error('VX Tokens Studio root cannot be a token.');
    const name = normalizeTokenName(path.join('.'));
    if (Object.prototype.hasOwnProperty.call(output, name)) throw new Error(`Duplicate external token '${name}'.`);
    if (!ownType || !Object.prototype.hasOwnProperty.call(LEGACY_TYPE_MAP, ownType)) throw new Error(`Tokens Studio token '${name}' uses unsupported or missing type '${String(ownType)}'.`);
    const kind = LEGACY_TYPE_MAP[ownType]!;
    const raw = node[valueKey]; const reference = tokenReference(raw);
    const value = reference ?? externalTokenPrimitive(kind, raw, `Tokens Studio token '${name}'`);
    output[name] = tokenDefinition(kind, value, typeof node[descriptionKey] === 'string' ? node[descriptionKey] as string : undefined);
    counted(); return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('$') || ['value', 'type', 'description'].includes(key)) continue;
    if (!plainRecord(value)) throw new TypeError(`Tokens Studio field '${[...path, key].join('.')}' must be a token/group object or recognized metadata.`);
    walk(value, [...path, key], ownType, format, depth + 1, output, counted);
  }
}
