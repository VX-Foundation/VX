import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * The optional VX packages a project adds by a short name: `vx add icons`. The framework does not
 * install them by itself; a project installs the ones it uses.
 */
export interface OfficialExtra {
  readonly packageName: `@vx-foundation/${string}`;
  readonly summary: string;
  /** A tool of the developer's machine, not of the application that is shipped. */
  readonly development?: boolean;
}

export const OFFICIAL_EXTRAS: Readonly<Record<string, OfficialExtra>> = Object.freeze({
  icons: { packageName: '@vx-foundation/icons', summary: 'Font Awesome, Heroicons and Lucide icons, by name' },
  devtools: { packageName: '@vx-foundation/devtools', summary: 'the inspector overlay of vx dev', development: true },
  data: { packageName: '@vx-foundation/data', summary: 'data sources and collections' },
  cache: { packageName: '@vx-foundation/cache', summary: 'cache stores for server rendering' },
  pwa: { packageName: '@vx-foundation/pwa', summary: 'installable application and offline support' },
  testing: { packageName: '@vx-foundation/testing', summary: 'component test helpers', development: true },
  react: { packageName: '@vx-foundation/react', summary: 'React components inside VX pages' },
  vue: { packageName: '@vx-foundation/vue', summary: 'Vue components inside VX pages' },
  svelte: { packageName: '@vx-foundation/svelte', summary: 'Svelte components inside VX pages' }
});

export interface ResolvedExtra {
  /** What to hand to the package manager, such as `@vx-foundation/icons@^0.4.0`. */
  readonly specification: string;
  readonly extra: OfficialExtra;
}

/**
 * Turns the short name of an official extra into the package at the version of the framework
 * the project has, so every VX package of a project stays on one version. Any other
 * specification is not an extra and is returned as `undefined`.
 */
export function resolveOfficialExtra(specification: string, root: string, commandVersion: string): ResolvedExtra | undefined {
  const extra = Object.hasOwn(OFFICIAL_EXTRAS, specification) ? OFFICIAL_EXTRAS[specification] : undefined;
  if (!extra) return undefined;
  const version = installedFrameworkVersion(root) ?? commandVersion;
  return { specification: `${extra.packageName}@${version === '0.0.0' ? 'workspace:*' : `^${version}`}`, extra };
}

/** The version of `@vx-foundation/core` the project resolves, looked up the way Node does. */
export function installedFrameworkVersion(root: string): string | undefined {
  for (let directory = resolve(root); ; directory = dirname(directory)) {
    const manifest = join(directory, 'node_modules', '@vx-foundation', 'core', 'package.json');
    if (existsSync(manifest)) {
      try {
        const version = (JSON.parse(readFileSync(manifest, 'utf8')) as { version?: unknown }).version;
        if (typeof version === 'string') return version;
      } catch { /* an unreadable manifest is treated as not installed */ }
    }
    if (dirname(directory) === directory) return undefined;
  }
}
