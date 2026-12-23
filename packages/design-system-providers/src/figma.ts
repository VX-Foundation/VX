import type { DesignSystemIR, DesignThemeIR, DesignTokenInput, DesignTokenKind, DesignTokenPrimitive, DesignTokenReference } from '@vx-foundation/types';
import { baseSystem, checkTokenCount, colorValue, finishProviderResult, normalizeTokenName, plainRecord, providerDocument, tokenDefinition } from './common.js';
import type { DesignSystemImportOptions, DesignSystemProviderResult } from './types.js';

export interface FigmaVariablesImportOptions extends DesignSystemImportOptions {
  collection?: string;
  includeCollectionPrefix?: boolean;
}

export function importFigmaVariables(input: string | unknown, options: FigmaVariablesImportOptions): DesignSystemProviderResult {
  const document = providerDocument(input, 'VX Figma Variables provider');
  if (!plainRecord(document) || !plainRecord(document['meta']) || !plainRecord(document['meta']['variables']) || !plainRecord(document['meta']['variableCollections'])) {
    throw new TypeError('VX Figma provider expects a Variables REST API response with meta.variables and meta.variableCollections.');
  }
  const variables = document['meta']['variables'] as Record<string, unknown>;
  const collections = document['meta']['variableCollections'] as Record<string, unknown>;
  if (Object.keys(collections).length > 512) throw new Error('Figma payload exceeds 512 variable collections.');
  if (Object.keys(variables).length > 32_768) throw new Error('Figma payload exceeds 32768 variables before collection filtering.');
  const collection = selectCollection(collections, options.collection);
  const collectionId = String(collection['id']);
  const modes = parseModes(collection);
  const selected = Object.values(variables).filter((value) => plainRecord(value) && value['variableCollectionId'] === collectionId) as Record<string, unknown>[];
  checkTokenCount(selected.length);
  const byId = new Map<string, string>();
  const tokenNames = new Set<string>();
  for (const variable of selected) {
    if (typeof variable['id'] !== 'string' || typeof variable['name'] !== 'string') throw new TypeError('Figma variable is missing id/name.');
    const tokenName = figmaTokenName(variable['name'], collection, options.includeCollectionPrefix === true);
    if (tokenNames.has(tokenName)) throw new Error(`Figma variables normalize to duplicate token '${tokenName}'.`);
    tokenNames.add(tokenName);
    byId.set(variable['id'], tokenName);
  }
  const defaultMode = modes[0];
  if (!defaultMode) throw new Error('Figma variable collection has no modes.');
  const tokens: Record<string, DesignTokenInput> = Object.create(null) as Record<string, DesignTokenInput>;
  const themes: Record<string, DesignThemeIR> = Object.create(null) as Record<string, DesignThemeIR>;
  const themeNames = new Set<string>();
  for (const mode of modes.slice(1)) {
    const themeName = normalizeThemeName(mode.name);
    if (themeNames.has(themeName)) throw new Error(`Figma modes normalize to duplicate theme '${themeName}'.`);
    themeNames.add(themeName);
    themes[themeName] = { tokens: Object.create(null) as Record<string, DesignTokenInput>, description: `Figma mode ${mode.name}` };
  }
  for (const variable of selected) {
    const name = byId.get(String(variable['id']))!;
    const kind = figmaKind(variable);
    const values = variable['valuesByMode'];
    if (!plainRecord(values)) throw new TypeError(`Figma variable '${name}' has invalid valuesByMode.`);
    const description = typeof variable['description'] === 'string' && variable['description'] ? variable['description'] : undefined;
    const base = figmaValue(values[defaultMode.id], kind, byId, `Figma variable '${name}'`);
    tokens[name] = tokenDefinition(kind, base, description);
    for (const mode of modes.slice(1)) {
      if (!Object.prototype.hasOwnProperty.call(values, mode.id)) continue;
      (themes[normalizeThemeName(mode.name)]!.tokens as Record<string, DesignTokenInput>)[name] = tokenDefinition(kind, figmaValue(values[mode.id], kind, byId, `Figma variable '${name}' mode '${mode.name}'`), description);
    }
  }
  const base = baseSystem(options, Object.freeze(tokens));
  const system: DesignSystemIR = { ...base, ...(Object.keys(themes).length ? { themes: Object.freeze(themes) } : {}) };
  return finishProviderResult('vx:figma-variables', 'figma-variables', system, options, Object.freeze(['Figma Variables import is payload-only; remote authentication and acquisition are intentionally outside this provider.']));
}

function selectCollection(collections: Record<string, unknown>, requested: string | undefined): Record<string, unknown> {
  const values = Object.values(collections).filter(plainRecord);
  const ids = new Set<string>();
  for (const value of values) {
    if (typeof value['id'] !== 'string' || !value['id'] || typeof value['name'] !== 'string' || !value['name'].trim()) throw new TypeError('Figma variable collection is missing a valid id/name.');
    if (ids.has(value['id'])) throw new Error(`Figma variable collection id '${value['id']}' is duplicated.`);
    ids.add(value['id']);
  }
  if (requested) {
    const matches = values.filter((value) => value['id'] === requested || value['name'] === requested);
    if (matches.length === 0) throw new Error(`Figma variable collection '${requested}' was not found.`);
    if (matches.length > 1) throw new Error(`Figma variable collection '${requested}' is ambiguous; select its unique id.`);
    return matches[0]!;
  }
  if (values.length !== 1) throw new Error(`Figma payload contains ${values.length} variable collections; specify exactly one collection.`);
  return values[0]!;
}
function parseModes(collection: Record<string, unknown>): { id: string; name: string }[] {
  if (!Array.isArray(collection['modes']) || collection['modes'].length === 0 || collection['modes'].length > 40) throw new Error('Figma variable collection has invalid modes.');
  const names = new Set<string>(); const ids = new Set<string>();
  return collection['modes'].map((value) => {
    if (!plainRecord(value) || typeof value['modeId'] !== 'string' || typeof value['name'] !== 'string' || !value['name'].trim()) throw new TypeError('Figma variable mode is invalid.');
    const name = value['name'].trim(); if (names.has(name)) throw new Error(`Figma variable mode '${name}' is duplicated.`); names.add(name);
    const id = value['modeId']; if (ids.has(id)) throw new Error(`Figma variable mode id '${id}' is duplicated.`); ids.add(id);
    return { id, name };
  });
}
function figmaKind(variable: Record<string, unknown>): DesignTokenKind {
  const type = variable['resolvedType'];
  if (type === 'COLOR') return 'color';
  if (type === 'FLOAT') return 'number';
  if (type === 'STRING') return 'string';
  if (type === 'BOOLEAN') throw new Error(`Figma variable '${String(variable['name'])}' is BOOLEAN; VX Design System IR v1 has no boolean token kind.`);
  throw new Error(`Figma variable '${String(variable['name'])}' has unsupported resolvedType '${String(type)}'.`);
}
function figmaValue(value: unknown, kind: DesignTokenKind, byId: ReadonlyMap<string, string>, label: string): DesignTokenPrimitive | DesignTokenReference {
  if (plainRecord(value) && value['type'] === 'VARIABLE_ALIAS' && typeof value['id'] === 'string') {
    const target = byId.get(value['id']); if (!target) throw new Error(`${label} aliases a variable outside the selected collection.`); return { ref: target };
  }
  if (kind === 'color') return colorValue(value, label);
  if (kind === 'number') { if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} must be a finite number.`); return value; }
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string.`); return value;
}
function figmaTokenName(name: string, collection: Record<string, unknown>, prefix: boolean): string {
  const token = normalizeTokenName(name); if (!prefix) return token;
  if (typeof collection['name'] !== 'string') throw new TypeError('Figma collection name is invalid.');
  return normalizeTokenName(`${collection['name']}.${token}`);
}
function normalizeThemeName(name: string): string { return normalizeTokenName(name).replaceAll('.', '-'); }
