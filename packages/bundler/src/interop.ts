import { createRequire } from 'node:module';
import { realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createComponentSourceCache, resolveComponentProject, type ComponentSourceCache, type ExternalFrameworkDiagnosticHint } from '@vx-foundation/compiler';
import { discoverExternalFrameworkApplicationState } from '@vx-foundation/interop/external-framework-state';
import { assertOfficialOptionalLibraryResolvedEntrypoint, type RegisteredOfficialOptionalLibrary } from '@vx-foundation/interop/optional-library-registry';
import { assertInstalledExternalFrameworkPackageSecurity } from '@vx-foundation/interop/optional-library-security';
import { validateExternalFrameworkAdapter, type ExternalFrameworkAdapter } from '@vx-foundation/interop/adapter';
import { buildApplicationGraph, type ApplicationGraph } from '@vx-foundation/router';
import type { ExternalComponentDescriptor } from '@vx-foundation/types';
import type { PluginOption } from 'vite';
import { nativeCommonJsDependencies } from './native-commonjs.js';

/**
 * The version of the framework that is running, read from this package: every VX package of a
 * release has the same version. An optional library declares the versions it supports and is
 * checked against this one.
 */
export const HOST_VX_VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

export type ExternalFrameworkUsage = Readonly<{
  activeAdapterId?: string;
  reachableComponents: number;
}>;


export type ExternalFrameworkDevtoolsManifest = Readonly<{
  mode: 'none' | 'active';
  adapterId?: string;
  integrationVersion?: string;
  adapterAbiVersion?: number;
  extensions?: readonly string[];
}>;

export type AuthoritativeExternalFrameworkHost = Readonly<{
  adapter: ExternalFrameworkAdapter;
  library: RegisteredOfficialOptionalLibrary;
}>;

/** Loads and validates the single adapter control-plane before delegated executors can run. */
export async function loadAuthoritativeExternalFrameworkHost(root: string, hostVXVersion = HOST_VX_VERSION): Promise<AuthoritativeExternalFrameworkHost | undefined> {
  const canonicalRoot = realpathSync(resolve(root));
  const state = discoverExternalFrameworkApplicationState({ root: canonicalRoot, hostVXVersion });
  if (state.mode === 'pure-vx') return undefined;
  assertInstalledExternalFrameworkPackageSecurity(state.externalFramework);
  const projectBaseURL = pathToFileURL(join(canonicalRoot, 'package.json')).href;
  const adapterSubpath = state.externalFramework.metadata.adapter?.entrypoint;
  if (!adapterSubpath) throw new Error(`VX_EXTERNAL_ADAPTER_ENTRYPOINT_MISSING: '${state.externalFramework.id}' has no authoritative adapter entrypoint.`);
  const entrypoint = `${state.externalFramework.id}${adapterSubpath.slice(1)}`;
  const module = await importProjectModule(projectBaseURL, entrypoint, adapterSubpath, state.externalFramework);
  const candidate = (module['default'] ?? Object.values(module).find((value) => value && typeof value === 'object' && 'abiVersion' in (value as object))) as ExternalFrameworkAdapter | undefined;
  if (!candidate) throw new Error(`VX_EXTERNAL_ADAPTER_INVALID: '${entrypoint}' did not export an ExternalFrameworkAdapter.`);
  const errors = validateExternalFrameworkAdapter(candidate).filter((entry) => entry.severity === 'error');
  if (errors.length) throw new Error(`VX_EXTERNAL_ADAPTER_INVALID: ${errors.map((entry) => `[${entry.code}] ${entry.message}`).join(' ')}`);
  if (candidate.id !== state.externalFramework.id || candidate.version !== state.externalFramework.packageVersion) throw new Error(`VX_EXTERNAL_ADAPTER_IDENTITY_MISMATCH: loaded adapter '${candidate.id}@${candidate.version}' does not match registry '${state.externalFramework.id}@${state.externalFramework.packageVersion}'.`);
  const declaredExtensions = [...(state.externalFramework.metadata.adapter?.extensions ?? [])].sort();
  const runtimeExtensions = [...candidate.extensions].sort();
  if (JSON.stringify(declaredExtensions) !== JSON.stringify(runtimeExtensions)) throw new Error(`VX_EXTERNAL_ADAPTER_EXTENSION_MISMATCH: registry and runtime adapter extension ownership differ for '${candidate.id}'.`);
  return Object.freeze({ adapter: candidate, library: state.externalFramework });
}

/** Metadata-only description used by the development inspector. It never imports the adapter implementation. */
export function describeExternalFrameworkForDevtools(root: string, hostVXVersion = HOST_VX_VERSION): ExternalFrameworkDevtoolsManifest {
  const state = discoverExternalFrameworkApplicationState({ root: resolve(root), hostVXVersion });
  if (state.mode === 'pure-vx') return Object.freeze({ mode: 'none' });
  const adapter = state.externalFramework.metadata.adapter;
  return Object.freeze({
    mode: 'active',
    adapterId: state.externalFramework.id,
    integrationVersion: state.externalFramework.packageVersion,
    ...(adapter ? { adapterAbiVersion: adapter.abiVersion } : {}),
    ...(adapter?.extensions ? { extensions: Object.freeze([...adapter.extensions]) } : {})
  });
}

/** Resolves only external components reachable from route-owned VX graphs. */
/** What a caller that searches again and again already has, so the project is not read from disk on every call. */
export interface ExternalComponentDiscoveryReuse {
  /** The route graph, when the caller keeps one that is current. */
  readonly graph?: ApplicationGraph;
  /** What an earlier call read and parsed. The caller must forget a file when the file changes. */
  readonly sources?: ComponentSourceCache;
}

export function discoverExternalComponents(root: string, pagesDir = 'src/pages', externalFrameworkDiagnosticHints: readonly ExternalFrameworkDiagnosticHint[] = [], reuse: ExternalComponentDiscoveryReuse = {}): readonly ExternalComponentDescriptor[] {
  const canonicalRoot = realpathSync(resolve(root));
  const graph = reuse.graph ?? buildApplicationGraph({ dir: resolve(canonicalRoot, pagesDir), rootDir: canonicalRoot });
  const entries = new Set<string>();
  for (const route of graph.routes) {
    if (route.pagePath) entries.add(route.pagePath);
    for (const layout of route.layoutPaths) entries.add(layout);
    for (const slot of route.slots ?? []) {
      if (slot.pagePath) entries.add(slot.pagePath);
      if (slot.defaultPath) entries.add(slot.defaultPath);
    }
    for (const interception of route.interceptions ?? []) {
      entries.add(interception.pagePath);
    }
    if (route.boundaries.loading) entries.add(route.boundaries.loading);
    if (route.boundaries.error) entries.add(route.boundaries.error);
    if (route.boundaries.notFound) entries.add(route.boundaries.notFound);
  }

  const external = new Map<string, ExternalComponentDescriptor>();
  const visitedModules = new Set<string>();
  // One pass over every route: a component shared by many pages is read and parsed once.
  const sourceCache = reuse.sources ?? createComponentSourceCache({ parsed: true });
  for (const entry of [...entries].sort()) {
    const resolved = resolveComponentProject(entry, { rootDir: canonicalRoot, externalFrameworkDiagnosticHints, sourceCache });
    for (const module of resolved.project?.modules.values() ?? []) {
      if (visitedModules.has(module.id)) continue;
      visitedModules.add(module.id);
      for (const imported of module.imports) if (imported.external) external.set(imported.external.id, imported.external);
    }
  }
  return Object.freeze([...external.values()].sort((left, right) => left.resolvedPath.localeCompare(right.resolvedPath)));
}

/** Returns generic reachable external-framework usage without a framework taxonomy. */
export function detectExternalFrameworkUsage(root: string, srcDir = 'src', externalFrameworkDiagnosticHints: readonly ExternalFrameworkDiagnosticHint[] = []): ExternalFrameworkUsage {
  const descriptors = discoverExternalComponents(root, join(srcDir, 'pages'), externalFrameworkDiagnosticHints);
  const adapterIds = new Set(descriptors.map((descriptor) => descriptor.framework));
  if (adapterIds.size > 1) {
    throw new Error(`VX_EXTERNAL_FRAMEWORK_CONFLICT: reachable external components reference multiple adapter identities: ${[...adapterIds].sort().join(', ')}.`);
  }
  const activeAdapterId = adapterIds.values().next().value as string | undefined;
  return Object.freeze({ ...(activeAdapterId ? { activeAdapterId } : {}), reachableComponents: descriptors.length });
}

/**
 * Loads the Vite toolchain exported by the single active Official Optional Library.
 * Pure VX and applications with no reachable external islands load no external toolchain.
 */
export async function loadExternalFrameworkPlugins(root: string, srcDir = 'src', hostVXVersion = HOST_VX_VERSION, externalFrameworkDiagnosticHints: readonly ExternalFrameworkDiagnosticHint[] = []): Promise<readonly PluginOption[]> {
  const applicationState = discoverExternalFrameworkApplicationState({ root: resolve(root), hostVXVersion });
  if (applicationState.mode === 'pure-vx') return Object.freeze([]);
  const descriptors = discoverExternalComponents(root, join(srcDir, 'pages'), externalFrameworkDiagnosticHints);
  if (descriptors.length === 0) return Object.freeze([]);

  const adapterIds = new Set(descriptors.map((descriptor) => descriptor.framework));
  if (adapterIds.size !== 1) {
    throw new Error(`VX_EXTERNAL_FRAMEWORK_CONFLICT: reachable external components must be owned by exactly one adapter; found ${[...adapterIds].sort().join(', ')}.`);
  }
  const adapterId = [...adapterIds][0]!;
  let host: AuthoritativeExternalFrameworkHost | undefined;
  try {
    host = await loadAuthoritativeExternalFrameworkHost(root, hostVXVersion);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`VX_EXTERNAL_TOOLCHAIN_SECURITY_VIOLATION: ${message}`);
  }
  if (!host) throw new Error(`VX_EXTERNAL_FRAMEWORK_NOT_ENABLED: external components require adapter '${adapterId}', but the application is Pure VX.`);
  if (host.adapter.id !== adapterId) throw new Error(`VX_EXTERNAL_FRAMEWORK_CONFLICT: reachable external components are owned by '${adapterId}', but the authoritative adapter is '${host.adapter.id}'.`);
  for (const descriptor of descriptors) {
    const extension = descriptor.resolvedPath.slice(descriptor.resolvedPath.lastIndexOf('.')).toLowerCase();
    if (!host.adapter.extensions.includes(extension)) throw new Error(`VX_EXTERNAL_ADAPTER_OWNERSHIP_VIOLATION: '${host.adapter.id}' does not own reachable source '${descriptor.resolvedPath}'.`);
  }
  const projectBaseURL = pathToFileURL(join(resolve(root), 'package.json')).href;
  const entrypoint = `${host.adapter.id}/vite`;
  const module = await importProjectModule(projectBaseURL, entrypoint, './vite', host.library);
  const factory = callable(module['createExternalFrameworkVitePlugin']);
  if (!factory) {
    throw new Error(`VX_EXTERNAL_TOOLCHAIN_INVALID: '${entrypoint}' must export createExternalFrameworkVitePlugin().`);
  }
  return Object.freeze([nativeCommonJsDependencies(), factory()]);
}

async function importProjectModule(
  projectBaseURL: string,
  entrypoint: string,
  exportSubpath: string,
  library: RegisteredOfficialOptionalLibrary
): Promise<Record<string, unknown>> {
  let entry: string;
  try {
    entry = fileURLToPath(import.meta.resolve(entrypoint, projectBaseURL));
  } catch {
    if (library.manifestPath) {
      const packageRoot = dirname(library.manifestPath);
      const subpathFile = exportSubpath === '.' ? 'index.js' : `${exportSubpath.replace(/^\.\//, '')}.js`;
      entry = resolve(packageRoot, 'dist', subpathFile);
    } else {
      throw new Error(`VX_EXTERNAL_FRAMEWORK_NOT_ENABLED: adapter '${library.id}' is active but its '${entrypoint}' entrypoint is not installed or exported.`);
    }
  }
  let canonical: string;
  try {
    canonical = assertOfficialOptionalLibraryResolvedEntrypoint(library, exportSubpath, entry);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`VX_EXTERNAL_TOOLCHAIN_CONFINEMENT_VIOLATION: ${message}`);
  }
  if (!statSync(canonical).isFile()) throw new Error(`VX_EXTERNAL_TOOLCHAIN_INVALID: '${entrypoint}' did not resolve to a regular file.`);
  return await import(pathToFileURL(canonical).href) as Record<string, unknown>;
}

function callable(value: unknown): ((...args: unknown[]) => PluginOption) | undefined {
  return typeof value === 'function' ? value as (...args: unknown[]) => PluginOption : undefined;
}

/** Generates the virtual External Island wrapper through standardized optional-library entrypoints. */
export function externalWrapperModule(descriptor: ExternalComponentDescriptor, target: 'client' | 'server' = 'client'): string {
  const source = `/@fs/${descriptor.resolvedPath.replaceAll('\\', '/')}`;
  const publicDescriptor = JSON.stringify({ id: descriptor.id, framework: descriptor.framework, source: descriptor.source, exportName: 'default' });
  if (target === 'server') {
    const serverEntrypoint = `${descriptor.framework}/server`;
    return [
      `import Component from ${JSON.stringify(source)};`,
      `import { renderExternal as __vxRenderExternalComponent } from ${JSON.stringify(serverEntrypoint)};`,
      `export const __vxExternal = Object.freeze(${publicDescriptor});`,
      `export async function renderExternal(props = {}) { const html = await __vxRenderExternalComponent(Component, props); if (typeof html !== "string") throw new TypeError("VX_EXTERNAL_SSR_RESULT_INVALID: optional-library server renderer must return an HTML string."); return html; }`
    ].join('\n');
  }
  const clientEntrypoint = `${descriptor.framework}/client`;
  return [
    `import Component from ${JSON.stringify(source)};`,
    `import { createExternalIsland } from ${JSON.stringify(clientEntrypoint)};`,
    `const island = createExternalIsland(Component);`,
    `export const __vxExternal = Object.freeze(${publicDescriptor});`,
    `export function mountExternal(target, props = {}, options = {}) { return island.mount(target, props, typeof options.onError === 'function' ? { hydrate: options.hydrate === true, onError: options.onError } : { hydrate: options.hydrate === true }); }`
  ].join('\n');
}
