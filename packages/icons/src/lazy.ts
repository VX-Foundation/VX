/**
 * @file packages/icons/src/lazy.ts
 * On-demand icon resolution for browser runtimes.
 *
 * The synchronous registry statically imports every provider (about 4,700 icons). Client
 * code that only needs to resolve an icon by name must not pay for that up front, so this
 * entry loads one provider at a time through dynamic imports that bundlers split into
 * separate chunks.
 */

import type { IconDefinition, IconProps } from './core/types.js';
import { renderSvgString } from './core/svg.js';

export type LazyIconProvider = 'fa' | 'heroic' | 'lucide';

type IconMap = Readonly<Record<string, IconDefinition>>;

/** Lookup order for unqualified names; matches the synchronous registry precedence. */
const PROVIDER_ORDER: readonly LazyIconProvider[] = Object.freeze(['fa', 'heroic', 'lucide']);

const loaders: Readonly<Record<LazyIconProvider, () => Promise<IconMap>>> = Object.freeze({
  fa: () => import('./fa/definitions.js').then((module) => module.faIconsMap),
  heroic: () => import('./heroic/definitions.js').then((module) => module.heroicIconsMap),
  lucide: () => import('./lucide/definitions.js').then((module) => module.lucideIconsMap)
});

const loaded = new Map<LazyIconProvider, Promise<IconMap>>();

function loadProvider(provider: LazyIconProvider): Promise<IconMap> {
  let pending = loaded.get(provider);
  if (!pending) {
    pending = loaders[provider]();
    // A failed chunk load must not be cached, otherwise the provider stays broken until reload.
    pending.catch(() => loaded.delete(provider));
    loaded.set(provider, pending);
  }
  return pending;
}

function isProvider(value: string): value is LazyIconProvider {
  return value === 'fa' || value === 'heroic' || value === 'lucide';
}

/**
 * Resolves an icon definition by `provider:name` or by bare name, loading only the
 * providers that are needed to answer.
 */
export async function loadIconDefinition(name: string): Promise<IconDefinition | undefined> {
  const separator = name.indexOf(':');
  if (separator > 0) {
    const provider = name.slice(0, separator);
    if (!isProvider(provider)) return undefined;
    const icons = await loadProvider(provider);
    const key = name.slice(separator + 1);
    return Object.hasOwn(icons, key) ? icons[key] : undefined;
  }
  for (const provider of PROVIDER_ORDER) {
    const icons = await loadProvider(provider);
    if (Object.hasOwn(icons, name)) return icons[name];
  }
  return undefined;
}

/** Renders an icon to an SVG string, or `null` when the name is unknown. */
export async function renderIconLazy(name: string, props: IconProps = {}): Promise<string | null> {
  const definition = await loadIconDefinition(name);
  return definition ? renderSvgString(definition, props) : null;
}
