import type { DesignSystemIR, DesignTokenInput, DesignTokenKind } from '@vx-foundation/types';
import { baseSystem, checkDepth, checkTokenCount, externalTokenPrimitive, finishProviderResult, normalizeTokenName, plainRecord, providerDocument, tokenDefinition, tokenReference } from './common.js';
import type { DesignSystemImportOptions, DesignSystemProviderResult } from './types.js';

const TYPE_MAP: Readonly<Record<string, DesignTokenKind>> = Object.freeze({
  color: 'color', dimension: 'dimension', fontFamily: 'font-family', fontWeight: 'font-weight', duration: 'duration', cubicBezier: 'easing', number: 'number', string: 'string'
});

export function importDtcgDesignTokens(input: string | unknown, options: DesignSystemImportOptions): DesignSystemProviderResult {
  const document = providerDocument(input, 'VX DTCG provider');
  if (!plainRecord(document)) throw new TypeError('VX DTCG provider expects a plain JSON object.');
  const tokens: Record<string, DesignTokenInput> = Object.create(null) as Record<string, DesignTokenInput>;
  let count = 0;
  walk(document, [], undefined, 0, tokens, () => { count += 1; checkTokenCount(count); });
  const system: DesignSystemIR = baseSystem(options, Object.freeze(tokens));
  return finishProviderResult('vx:dtcg', 'dtcg', system, options);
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
  const ownType = typeof node['$type'] === 'string' ? node['$type'] : inheritedType;
  if (Object.prototype.hasOwnProperty.call(node, '$value')) {
    if (path.length === 0) throw new Error('VX DTCG root cannot be a token.');
    const name = normalizeTokenName(path.join('.'));
    if (Object.prototype.hasOwnProperty.call(output, name)) throw new Error(`Duplicate external token '${name}'.`);
    const type = ownType;
    if (!type || !Object.prototype.hasOwnProperty.call(TYPE_MAP, type)) throw new Error(`DTCG token '${name}' uses unsupported or missing type '${String(type)}'.`);
    const kind = TYPE_MAP[type]!;
    const raw = node['$value']; const reference = tokenReference(raw);
    const value = reference ?? externalTokenPrimitive(kind, raw, `DTCG token '${name}'`);
    output[name] = tokenDefinition(kind, value, typeof node['$description'] === 'string' ? node['$description'] : undefined);
    counted(); return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (!plainRecord(value)) throw new TypeError(`DTCG group '${[...path, key].join('.')}' must be an object.`);
    walk(value, [...path, key], ownType, depth + 1, output, counted);
  }
}
