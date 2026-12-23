import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { IntegrationRef, PluginManifest } from '@vx-foundation/types';
import { validatePluginManifest } from './policy.js';

export type PluginCandidateOrigin = 'explicit' | 'installed' | 'workspace' | 'official';
export type PluginCandidateAvailability = 'resolvable' | 'catalog-only';

export interface PluginCandidate {
  moduleSpecifier: string;
  origin: PluginCandidateOrigin;
  availability: PluginCandidateAvailability;
  explicit: boolean;
  packageVersion?: string;
  manifest?: PluginManifest;
}

export interface PluginDiscoveryOptions {
  references?: readonly IntegrationRef[];
  includeInstalled?: boolean;
  includeOfficial?: boolean;
}

interface OfficialCatalogEntry {
  module: string;
  apiVersion: string;
  framework: string;
  description: string;
}

const OFFICIAL_CATALOG: Readonly<Record<string, OfficialCatalogEntry>> = Object.freeze({
  sitemap: Object.freeze({
    module: '@vx-foundation/plugins/sitemap',
    apiVersion: '1',
    framework: '>=0.2.0 <2.0.0',
    description: 'Generate a deterministic sitemap.xml from the VX route manifest'
  }),
  pwa: Object.freeze({
    module: '@vx-foundation/pwa',
    apiVersion: '1',
    framework: '>=0.2.0 <2.0.0',
    description: 'Optional policy-driven Progressive Web App integration for VX'
  })
});

export function officialPluginCatalog(): Readonly<Record<string, OfficialCatalogEntry>> {
  return OFFICIAL_CATALOG;
}

/**
 * Metadata-only discovery. This function never imports or executes plugin code.
 * Discovery is not authorization: candidates still need Kernel resolution and
 * the Phase 0 security grant before activation.
 */
export function discoverPluginCandidates(rootInput: string, options: PluginDiscoveryOptions = {}): readonly PluginCandidate[] {
  const root = canonicalRoot(rootInput);
  const candidates = new Map<string, PluginCandidate>();
  for (const reference of options.references ?? []) {
    validateModuleSpecifier(reference.name);
    candidates.set(reference.name, Object.freeze({
      moduleSpecifier: reference.name,
      origin: 'explicit',
      availability: isResolvable(root, reference.name) ? 'resolvable' : 'catalog-only',
      explicit: true
    }));
  }

  if (options.includeInstalled ?? true) {
    for (const name of dependencyNames(root)) {
      const packageRoot = packageRootFor(root, name);
      if (!packageRoot) continue;
      const manifest = detachedManifest(packageRoot);
      if (!manifest) continue;
      if (manifest.name !== name) throw new Error(`VX_PLUGIN_DISCOVERY_IDENTITY_MISMATCH: Package '${name}' detached manifest claims '${manifest.name}'.`);
      const discoveredVersion = packageVersion(packageRoot);
      if (discoveredVersion && manifest.version !== discoveredVersion) throw new Error(`VX_PLUGIN_DISCOVERY_VERSION_MISMATCH: Package '${name}@${discoveredVersion}' detached manifest declares '${manifest.version}'.`);
      const realRoot = realpathSync(packageRoot);
      const workspace = within(realRoot, root) && !realRoot.includes(`${sep}node_modules${sep}`);
      mergeCandidate(candidates, {
        moduleSpecifier: name,
        origin: workspace ? 'workspace' : 'installed',
        availability: 'resolvable',
        explicit: candidates.get(name)?.explicit ?? false,
        ...(discoveredVersion ? { packageVersion: discoveredVersion } : {}),
        manifest
      });
    }
  }

  if (options.includeOfficial ?? true) {
    for (const entry of Object.values(OFFICIAL_CATALOG)) {
      if (candidates.has(entry.module)) continue;
      candidates.set(entry.module, Object.freeze({
        moduleSpecifier: entry.module,
        origin: 'official',
        availability: isResolvable(root, entry.module) ? 'resolvable' : 'catalog-only',
        explicit: false
      }));
    }
  }
  return Object.freeze([...candidates.values()].sort((a, b) => a.moduleSpecifier.localeCompare(b.moduleSpecifier)));
}

function mergeCandidate(target: Map<string, PluginCandidate>, candidate: PluginCandidate): void {
  const existing = target.get(candidate.moduleSpecifier);
  if (existing?.explicit) {
    target.set(candidate.moduleSpecifier, Object.freeze({ ...candidate, origin: 'explicit', explicit: true }));
    return;
  }
  target.set(candidate.moduleSpecifier, Object.freeze(candidate));
}

function dependencyNames(root: string): string[] {
  const path = resolve(root, 'package.json');
  if (!existsSync(path)) return [];
  const manifest = readRecord(path);
  const names = new Set<string>();
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const group = manifest[field];
    if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
    for (const name of Object.keys(group)) names.add(name);
  }
  return [...names].sort();
}

function packageRootFor(root: string, packageName: string): string | undefined {
  const candidate = resolve(root, 'node_modules', ...packageName.split('/'));
  const manifest = resolve(candidate, 'package.json');
  if (!existsSync(manifest) || !lstatSync(manifest).isFile()) return undefined;
  return candidate;
}

function detachedManifest(packageRoot: string): PluginManifest | undefined {
  const path = resolve(packageRoot, 'vx.plugin.json');
  if (!existsSync(path)) return undefined;
  const stats = lstatSync(path);
  if (stats.isSymbolicLink() || !stats.isFile() || stats.size > 1024 * 1024) throw new Error(`VX_PLUGIN_DISCOVERY_MANIFEST_INVALID: '${path}' is not a safe detached manifest.`);
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`VX_PLUGIN_DISCOVERY_MANIFEST_INVALID: '${path}' must contain an object.`);
  validatePluginManifest(value as PluginManifest);
  if (!(value as PluginManifest).integrity) throw new Error(`VX_PLUGIN_DISCOVERY_INTEGRITY_REQUIRED: Detached manifest '${path}' must pin source integrity.`);
  return freezeManifest(value as PluginManifest);
}

function packageVersion(packageRoot: string): string | undefined {
  const value = readRecord(resolve(packageRoot, 'package.json'))['version'];
  return typeof value === 'string' ? value : undefined;
}

function isResolvable(root: string, specifier: string): boolean {
  if (specifier.startsWith('./')) return existsSync(resolve(root, specifier));
  const packageName = basePackageName(specifier);
  return Boolean(packageRootFor(root, packageName));
}

function basePackageName(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]!;
}

function validateModuleSpecifier(value: string): void {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\0\r\n\\]/.test(value) || value.startsWith('/') || /^(?:https?|data|file):/i.test(value)) throw new TypeError(`Invalid VX plugin module specifier '${String(value)}'.`);
  if (value.startsWith('./')) {
    if (value.split('/').includes('..')) throw new TypeError(`Unsafe local VX plugin module specifier '${value}'.`);
    return;
  }
  if (!/^(?:@[a-z0-9._-]+\/[a-z0-9._-]+|[a-z0-9][a-z0-9._-]*)(?:\/[A-Za-z0-9._/-]+)?$/i.test(value) || value.split('/').includes('..')) throw new TypeError(`Invalid VX plugin package specifier '${value}'.`);
}

function readRecord(path: string): Record<string, unknown> {
  const stats = statSync(path);
  if (!stats.isFile() || stats.size > 1024 * 1024) throw new Error(`VX plugin metadata '${path}' is invalid.`);
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`VX plugin metadata '${path}' must contain an object.`);
  return value as Record<string, unknown>;
}

function canonicalRoot(root: string): string { const resolved = resolve(root); return existsSync(resolved) ? realpathSync(resolved) : resolved; }
function within(path: string, root: string): boolean { return path === root || path.startsWith(`${root}${sep}`); }
function freezeManifest(manifest: PluginManifest): PluginManifest { return Object.freeze({ ...manifest, ...(manifest.requires ? { requires: Object.freeze({ ...manifest.requires }) } : {}), capabilities: Object.freeze([...manifest.capabilities]), permissions: Object.freeze([...manifest.permissions]) }); }
