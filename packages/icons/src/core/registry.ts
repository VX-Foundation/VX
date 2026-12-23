/**
 * @file packages/icons/src/core/registry.ts
 * Global icon registry for dynamic lookup and <Icon> widget integration.
 */

import type { IconDefinition, IconProps } from './types.js';
import { renderSvgString } from './svg.js';
import { faIconsMap } from '../fa/definitions.js';
import { heroicIconsMap } from '../heroic/definitions.js';
import { lucideIconsMap } from '../lucide/definitions.js';

const registry = new Map<string, IconDefinition>();
let initialized = false;

function ensureRegistered(): void {
  if (initialized) return;
  initialized = true;
  registerProvider('fa', faIconsMap);
  registerProvider('heroic', heroicIconsMap);
  registerProvider('lucide', lucideIconsMap);
}

export function registerIcon(definition: IconDefinition): void {
  const qualifiedName = `${definition.provider}:${definition.name}`;
  registry.set(qualifiedName, definition);
  if (!registry.has(definition.name)) {
    registry.set(definition.name, definition);
  }
}

export function registerProvider(
  provider: string,
  icons: Record<string, IconDefinition> | readonly IconDefinition[]
): void {
  const entries = Array.isArray(icons) ? icons : Object.values(icons);
  for (const icon of entries) {
    registerIcon(icon);
  }
}

export function getIcon(name: string): IconDefinition | undefined {
  ensureRegistered();
  return registry.get(name);
}

export function hasIcon(name: string): boolean {
  ensureRegistered();
  return registry.has(name);
}

export function listRegisteredIcons(): string[] {
  ensureRegistered();
  return Array.from(registry.keys()).sort();
}

export function renderIconByName(name: string, props: IconProps = {}): string | null {
  ensureRegistered();
  const definition = getIcon(name);
  if (!definition) return null;
  return renderSvgString(definition, props);
}

export function clearRegistry(): void {
  registry.clear();
  initialized = false;
}
