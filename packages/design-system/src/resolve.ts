import type {
  DesignSystemIR,
  DesignSystemSelectionIR,
  DesignTokenDefinition,
  DesignTokenInput,
  DesignTokenKind,
  DesignTokenPrimitive,
  ResolvedDesignSystemIR,
  ResolvedDesignTokenIR
} from '@vx-foundation/types';
import { parseDesignSystemIR } from './validate.js';
import { ownEntry, isTokenReference, tokenInputKind, tokenInputValue, tokenValueMatchesKind } from './value.js';
import { toVisualDesignSystem } from './visual.js';

interface PendingToken {
  input: DesignTokenInput;
  source: string;
  expectedKind: DesignTokenKind;
  description?: string;
  deprecated?: boolean;
}

export function resolveDesignSystemIR(systemInput: DesignSystemIR, selection: DesignSystemSelectionIR = {}): Readonly<ResolvedDesignSystemIR> {
  const system = parseDesignSystemIR(systemInput);
  validateSelection(system, selection);
  const pending = createPendingTokens(system);
  applyTheme(system, selection.theme, pending);
  applyVariants(system, selection, pending);
  applyAliases(system, pending);
  const tokens = resolvePendingTokens(pending);
  const normalizedSelection = freezeSelection(system, selection);
  const visual = toVisualDesignSystem(system, normalizedSelection, tokens);
  return Object.freeze({
    name: system.name,
    version: system.version,
    selection: normalizedSelection,
    tokens: Object.freeze(tokens),
    components: system.components ?? Object.freeze({}),
    assets: system.assets ?? Object.freeze({}),
    visual
  });
}

export function resolveDesignTokensIR(system: DesignSystemIR, selection: DesignSystemSelectionIR = {}): Readonly<Record<string, DesignTokenPrimitive>> {
  const resolved = resolveDesignSystemIR(system, selection);
  return Object.freeze(Object.fromEntries(Object.entries(resolved.tokens).map(([name, token]) => [name, token.value])));
}

function createPendingTokens(system: Readonly<DesignSystemIR>): Map<string, PendingToken> {
  const pending = new Map<string, PendingToken>();
  const kindCache = new Map<string, DesignTokenKind>();
  const resolveBaseKind = (name: string, active = new Set<string>()): DesignTokenKind => {
    const cached = kindCache.get(name);
    if (cached) return cached;
    if (active.has(name)) return 'string';
    active.add(name);
    const input = ownEntry(system.tokens, name);
    if (input === undefined) {
      const aliasTarget = ownEntry(system.aliases, name);
      const kind = aliasTarget ? resolveBaseKind(aliasTarget, active) : 'string';
      kindCache.set(name, kind);
      active.delete(name);
      return kind;
    }
    const value = tokenInputValue(input);
    const kind = typeof input === 'object' && input !== null && !isTokenReference(input)
      ? input.kind
      : isTokenReference(value)
        ? resolveBaseKind(value.ref, active)
        : tokenInputKind(input);
    kindCache.set(name, kind);
    active.delete(name);
    return kind;
  };
  for (const [name, input] of Object.entries(system.tokens)) {
    const expectedKind = resolveBaseKind(name);
    const metadata = tokenMetadata(input);
    pending.set(name, {
      input,
      source: `token:${name}`,
      expectedKind,
      ...(metadata.description ? { description: metadata.description } : {}),
      ...(metadata.deprecated !== undefined ? { deprecated: metadata.deprecated } : {})
    });
  }
  return pending;
}

function applyTheme(system: Readonly<DesignSystemIR>, themeName: string | undefined, pending: Map<string, PendingToken>): void {
  if (!themeName) return;
  const chain: string[] = [];
  let current: string | undefined = themeName;
  while (current) {
    chain.unshift(current);
    current = ownEntry(system.themes, current)?.extends;
  }
  for (const name of chain) {
    const theme = system.themes![name]!;
    applyOverrides(theme.tokens, `theme:${name}`, pending);
  }
}

function applyVariants(system: Readonly<DesignSystemIR>, selection: DesignSystemSelectionIR, pending: Map<string, PendingToken>): void {
  for (const axisName of Object.keys(system.variants ?? {}).sort()) {
    const axis = system.variants![axisName]!;
    const optionName = selection.variants?.[axisName] ?? axis.default;
    const option = axis.options[optionName]!;
    applyOverrides(option.tokens, `variant:${axisName}:${optionName}`, pending);
  }
}

function applyOverrides(overrides: Readonly<Record<string, DesignTokenInput>>, source: string, pending: Map<string, PendingToken>): void {
  for (const [name, input] of Object.entries(overrides)) {
    const base = pending.get(name);
    if (!base) throw new TypeError(`VX design-system override '${source}' introduces undeclared token '${name}'. Tokens must have a stable base contract.`);
    const explicitKind = explicitTokenKind(input);
    if (explicitKind && explicitKind !== base.expectedKind) throw new TypeError(`VX design-system override '${source}.${name}' changes token kind from '${base.expectedKind}' to '${explicitKind}'.`);
    const metadata = tokenMetadata(input);
    pending.set(name, {
      input,
      source: `${source}:${name}`,
      expectedKind: base.expectedKind,
      ...((metadata.description ?? base.description) ? { description: metadata.description ?? base.description } : {}),
      ...((metadata.deprecated ?? base.deprecated) !== undefined ? { deprecated: metadata.deprecated ?? base.deprecated } : {})
    });
  }
}

function applyAliases(system: Readonly<DesignSystemIR>, pending: Map<string, PendingToken>): void {
  for (const [alias, target] of Object.entries(system.aliases ?? {})) {
    const targetToken = pending.get(target);
    const expectedKind = targetToken?.expectedKind ?? 'string';
    pending.set(alias, { input: { ref: target }, source: `alias:${alias}`, expectedKind });
  }
}

function resolvePendingTokens(pending: Map<string, PendingToken>): Record<string, Readonly<ResolvedDesignTokenIR>> {
  const output = Object.create(null) as Record<string, Readonly<ResolvedDesignTokenIR>>;
  const active = new Set<string>();
  const resolveOne = (name: string): Readonly<ResolvedDesignTokenIR> => {
    const cached = output[name];
    if (cached) return cached;
    if (active.has(name)) throw new TypeError(`VX design-system token reference cycle contains '${name}'.`);
    const token = pending.get(name);
    if (!token) throw new TypeError(`VX design-system token '${name}' is not declared.`);
    active.add(name);
    const raw = tokenInputValue(token.input);
    let value: DesignTokenPrimitive;
    let kind = token.expectedKind;
    if (isTokenReference(raw)) {
      const target = resolveOne(raw.ref);
      value = target.value;
      if (token.expectedKind === 'string' && isTokenReference(token.input)) kind = target.kind;
      else if (target.kind !== token.expectedKind) throw new TypeError(`VX design-system token '${name}' expects kind '${token.expectedKind}' but references '${raw.ref}' of kind '${target.kind}'.`);
    } else {
      value = raw;
      if (!tokenValueMatchesKind(kind, value)) throw new TypeError(`VX design-system token '${name}' value does not match kind '${kind}'.`);
    }
    active.delete(name);
    const resolved: ResolvedDesignTokenIR = {
      name,
      kind,
      value,
      source: token.source,
      ...(token.description ? { description: token.description } : {}),
      ...(token.deprecated !== undefined ? { deprecated: token.deprecated } : {})
    };
    output[name] = Object.freeze(resolved);
    return output[name]!;
  };
  for (const name of [...pending.keys()].sort()) resolveOne(name);
  return output;
}

function explicitTokenKind(input: DesignTokenInput): DesignTokenKind | undefined {
  return typeof input === 'object' && input !== null && !isTokenReference(input) ? input.kind : undefined;
}

function tokenMetadata(input: DesignTokenInput): Pick<DesignTokenDefinition, 'description' | 'deprecated'> {
  if (typeof input !== 'object' || input === null || isTokenReference(input)) return {};
  return {
    ...(input.description ? { description: input.description } : {}),
    ...(input.deprecated !== undefined ? { deprecated: input.deprecated } : {})
  };
}

function validateSelection(system: Readonly<DesignSystemIR>, selection: DesignSystemSelectionIR): void {
  if (selection.theme && !system.themes?.[selection.theme]) throw new TypeError(`VX design-system theme '${selection.theme}' is not declared.`);
  for (const [axisName, optionName] of Object.entries(selection.variants ?? {})) {
    const axis = system.variants?.[axisName];
    if (!axis) throw new TypeError(`VX design-system variant axis '${axisName}' is not declared.`);
    if (!axis.options[optionName]) throw new TypeError(`VX design-system variant '${axisName}=${optionName}' is not declared.`);
  }
}

function freezeSelection(system: Readonly<DesignSystemIR>, selection: DesignSystemSelectionIR): Readonly<DesignSystemSelectionIR> {
  const variants: Record<string, string> = {};
  for (const axisName of Object.keys(system.variants ?? {}).sort()) variants[axisName] = selection.variants?.[axisName] ?? system.variants![axisName]!.default;
  return Object.freeze({
    ...(selection.theme ? { theme: selection.theme } : {}),
    ...(Object.keys(variants).length > 0 ? { variants: Object.freeze(variants) } : {})
  });
}
