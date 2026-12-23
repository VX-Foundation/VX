import type { DesignAssetIR, DesignSystemChange, DesignSystemIR, ResolvedDesignTokenIR } from '@vx-foundation/types';
import { canonicalizeDesignSystemValue } from './canonical.js';
import { resolveDesignSystemIR } from './resolve.js';
import { parseDesignSystemIR } from './validate.js';

export function diffDesignSystems(previousInput: DesignSystemIR, nextInput: DesignSystemIR): DesignSystemChange[] {
  const previous = parseDesignSystemIR(previousInput);
  const next = parseDesignSystemIR(nextInput);
  const before = resolveDesignSystemIR(previous);
  const after = resolveDesignSystemIR(next);
  const changes: DesignSystemChange[] = [];
  compareTokens(before.tokens, after.tokens, changes);
  compareNamed(previous.themes ?? {}, next.themes ?? {}, 'theme', changes);
  compareNamed(previous.variants ?? {}, next.variants ?? {}, 'variant', changes);
  compareComponents(previous.components ?? {}, next.components ?? {}, changes);
  compareAssets(previous.assets ?? {}, next.assets ?? {}, changes);
  return changes.sort((left, right) => left.path.localeCompare(right.path) || left.kind.localeCompare(right.kind));
}

function compareTokens(before: Readonly<Record<string, ResolvedDesignTokenIR>>, after: Readonly<Record<string, ResolvedDesignTokenIR>>, changes: DesignSystemChange[]): void {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const name of names) {
    const left = before[name];
    const right = after[name];
    if (!left) changes.push({ kind: 'token-added', path: `tokens.${name}`, breaking: false, next: right });
    else if (!right) changes.push({ kind: 'token-removed', path: `tokens.${name}`, breaking: true, previous: left });
    else if (left.kind !== right.kind) changes.push({ kind: 'token-kind-changed', path: `tokens.${name}`, breaking: true, previous: left.kind, next: right.kind });
    else if (left.value !== right.value) changes.push({ kind: 'token-value-changed', path: `tokens.${name}`, breaking: false, previous: left.value, next: right.value });
  }
}

function compareNamed(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>, prefix: 'theme' | 'variant', changes: DesignSystemChange[]): void {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const name of names) {
    if (!(name in before)) changes.push({ kind: `${prefix}-added`, path: `${prefix}s.${name}`, breaking: false, next: after[name] } as DesignSystemChange);
    else if (!(name in after)) changes.push({ kind: `${prefix}-removed`, path: `${prefix}s.${name}`, breaking: true, previous: before[name] } as DesignSystemChange);
  }
}

function compareComponents(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>, changes: DesignSystemChange[]): void {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const name of names) {
    if (!(name in before)) changes.push({ kind: 'component-added', path: `components.${name}`, breaking: false, next: after[name] });
    else if (!(name in after)) changes.push({ kind: 'component-removed', path: `components.${name}`, breaking: true, previous: before[name] });
    else if (canonicalizeDesignSystemValue(before[name]) !== canonicalizeDesignSystemValue(after[name])) changes.push({ kind: 'component-contract-changed', path: `components.${name}`, breaking: true, previous: before[name], next: after[name] });
  }
}

function compareAssets(before: Readonly<Record<string, DesignAssetIR>>, after: Readonly<Record<string, DesignAssetIR>>, changes: DesignSystemChange[]): void {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const name of names) {
    const left = before[name];
    const right = after[name];
    if (!left) changes.push({ kind: 'asset-added', path: `assets.${name}`, breaking: false, next: right });
    else if (!right) changes.push({ kind: 'asset-removed', path: `assets.${name}`, breaking: true, previous: left });
    else if (canonicalizeDesignSystemValue(left.source) !== canonicalizeDesignSystemValue(right.source)) changes.push({ kind: 'asset-source-changed', path: `assets.${name}.source`, breaking: true, previous: left.source, next: right.source });
  }
}
