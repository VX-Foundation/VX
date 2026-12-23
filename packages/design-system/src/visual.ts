import type {
  DesignSystemIR,
  DesignSystemSelectionIR,
  DesignThemeIR,
  DesignTokenInput,
  DesignTokenPrimitive,
  DesignTokenKind,
  ResolvedDesignTokenIR,
  VisualDesignSystem
} from '@vx-foundation/types';
import { isTokenReference, tokenInputKind, tokenInputValue } from './value.js';
import { parseDesignSystemIR } from './validate.js';

export function toVisualDesignSystem(
  system: Readonly<DesignSystemIR>,
  selection: DesignSystemSelectionIR = {},
  preResolvedTokens?: Readonly<Record<string, ResolvedDesignTokenIR>>
): Readonly<VisualDesignSystem> {
  const normalized = parseDesignSystemIR(system as DesignSystemIR);
  const baseProjection = preResolvedTokens
    ? projectionFromResolved(preResolvedTokens)
    : resolveForProjection(normalized, selection);
  const modes: Record<string, Record<string, DesignTokenPrimitive>> = {};
  for (const themeName of Object.keys(normalized.themes ?? {}).sort()) {
    modes[themeName] = resolveForProjection(normalized, { ...selection, theme: themeName }).values;
  }
  const breakpoints = resolveBreakpoints(normalized, baseProjection.values);
  return Object.freeze({
    name: normalized.name,
    ...(normalized.roles ? { roles: normalized.roles as Record<string, typeof normalized.roles[string]> } : {}),
    tokens: Object.freeze(baseProjection.values),
    tokenKinds: Object.freeze(baseProjection.kinds),
    ...(Object.keys(modes).length > 0 ? { modes: Object.freeze(modes) } : {}),
    ...(Object.keys(breakpoints).length > 0 ? { breakpoints: Object.freeze(breakpoints) } : {})
  });
}

function resolveForProjection(
  system: Readonly<DesignSystemIR>,
  selection: DesignSystemSelectionIR
): { values: Record<string, DesignTokenPrimitive>; kinds: Record<string, DesignTokenKind> } {
  const maps: Readonly<Record<string, DesignTokenInput>>[] = [system.tokens];
  if (selection.theme) {
    const chain: Readonly<Record<string, DesignTokenInput>>[] = [];
    let current: string | undefined = selection.theme;
    while (current) {
      const theme: DesignThemeIR | undefined = system.themes?.[current];
      if (!theme) throw new TypeError(`VX design-system theme '${current}' is not declared.`);
      chain.unshift(theme.tokens);
      current = theme.extends;
    }
    maps.push(...chain);
  }
  for (const axisName of Object.keys(system.variants ?? {}).sort()) {
    const axis = system.variants![axisName]!;
    const optionName = selection.variants?.[axisName] ?? axis.default;
    const option = axis.options[optionName];
    if (!option) throw new TypeError(`VX design-system variant '${axisName}=${optionName}' is not declared.`);
    maps.push(option.tokens);
  }
  const merged = Object.assign({}, ...maps) as Record<string, DesignTokenInput>;
  for (const [alias, target] of Object.entries(system.aliases ?? {})) merged[alias] = { ref: target };
  const values: Record<string, DesignTokenPrimitive> = {};
  const kinds: Record<string, DesignTokenKind> = {};
  const active = new Set<string>();
  const visit = (name: string): { value: DesignTokenPrimitive; kind: DesignTokenKind } => {
    if (Object.prototype.hasOwnProperty.call(values, name)) return { value: values[name]!, kind: kinds[name]! };
    if (active.has(name)) throw new TypeError(`VX design-system token reference cycle contains '${name}'.`);
    const input = merged[name];
    if (input === undefined) throw new TypeError(`VX design-system token '${name}' is not declared.`);
    active.add(name);
    const raw = tokenInputValue(input);
    const target = isTokenReference(raw) ? visit(raw.ref) : undefined;
    const value = target ? target.value : raw as DesignTokenPrimitive;
    const kind = typeof input === 'object' && input !== null && !isTokenReference(input)
      ? input.kind
      : target?.kind ?? tokenInputKind(input);
    active.delete(name);
    values[name] = value;
    kinds[name] = kind;
    return { value, kind };
  };
  for (const name of Object.keys(merged).sort()) visit(name);
  return { values, kinds };
}

function projectionFromResolved(tokens: Readonly<Record<string, ResolvedDesignTokenIR>>): { values: Record<string, DesignTokenPrimitive>; kinds: Record<string, DesignTokenKind> } {
  const values: Record<string, DesignTokenPrimitive> = {};
  const kinds: Record<string, DesignTokenKind> = {};
  for (const [name, token] of Object.entries(tokens)) {
    values[name] = token.value;
    kinds[name] = token.kind;
  }
  return { values, kinds };
}

function resolveBreakpoints(system: Readonly<DesignSystemIR>, tokens: Readonly<Record<string, DesignTokenPrimitive>>): Record<string, DesignTokenPrimitive> {
  const output: Record<string, DesignTokenPrimitive> = {};
  for (const [name, input] of Object.entries(system.breakpoints ?? {})) {
    if (isTokenReference(input)) {
      const value = tokens[input.ref];
      if (value === undefined) throw new TypeError(`VX design-system breakpoint '${name}' references missing token '${input.ref}'.`);
      output[name] = value;
    } else output[name] = input;
  }
  return output;
}
