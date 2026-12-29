import { loadConfig } from './config.js';
import { runIntegrations } from './integration.js';
import type { DevServerOptions } from '@vx-foundation/bundler/dev-server';
import type { BuildOptions } from '@vx-foundation/bundler';
import type { StyleConfig, VXConfig } from '@vx-foundation/types';
import { startPreview, type PreviewOptions } from './preview.js';
import { loadDesignSystemProviderAsync, resolveActiveDesignSystem, watchConfiguredDesignSystem } from './design-system-provider.js';

export { defineConfig, loadConfig } from './config.js';
// The type of a configuration, named from the package a project installs. A library project emits
// declarations, and TypeScript could not name the type of its `vx.config.ts` through a package the
// project does not list (TS2742).
export type { StyleConfig, VXConfig } from '@vx-foundation/types';
export { loadDesignSystemProvider, loadDesignSystemProviderAsync, loadDesignSystemProviderWithSource, materializePluginDesignSystemPublication, resolveActiveDesignSystem, validateDesignSystemProviderConfig } from './design-system-provider.js';
export type { DesignSystemImportCacheMode, LoadedDesignSystemProvider, LoadedPluginDesignSystemPublication } from './design-system-provider.js';
export { Context, runIntegrations } from './integration.js';
export type { RunIntegrationsOptions } from './integration.js';
// `packageLibrary` is exported by `@vx-foundation/core/package`. It is not exported here because it
// loads the compiler, and this module is imported by every `vx.config.ts`.
export type { PackageLibraryOptions } from './package.js';
export * from './external-framework-adapter.js';
export * from './optional-library-registry.js';

export type DevOverrides = Pick<DevServerOptions, 'externalFrameworkDiagnosticHints'>;

export async function dev(root: string = process.cwd(), overrides: DevOverrides = {}) {
  const config = await loadConfig(root);
  const styles = normalizeStyles(config.styles);
  const context = await runIntegrations(config);
  let closed = false;
  const closeContext = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await context.runHook('close', { root: config.root, outDir: config.outDir, mode: 'development' });
  };
  try {
    await context.runHook('configResolved', { root: config.root, outDir: config.outDir, mode: 'development', metadata: { config } });
    await context.runHook('devServerStart', { root: config.root, outDir: config.outDir, mode: 'development' });
    const fileProvider = config.designSystemProvider ? await loadDesignSystemProviderAsync(config.root, config.designSystemProvider, config.designSystemSecurity) : undefined;
    let activeDesignSystem = resolveActiveDesignSystem(config.designSystem, fileProvider, context.designSystems, config.designSystemSecurity, config.root);
    // The bundler is loaded here, not with this module: `defineConfig` is imported by every command.
    const { startDevServer } = await import('@vx-foundation/bundler/dev-server');
    const server = await startDevServer({
      root: config.root,
      srcDir: config.srcDir,
      ...(config.server?.port !== undefined ? { port: config.server.port } : {}),
      ...(config.server?.host !== undefined ? { host: config.server.host } : {}),
      ...(config.server?.strictPort !== undefined ? { strictPort: config.server.strictPort } : {}),
      ...(config.server?.https !== undefined ? { https: config.server.https } : {}),
      styles,
      publicDir: config.build?.assets?.publicDir ?? 'public',
      ...(config.favicon !== undefined ? { favicon: config.favicon } : {}),
      ...(activeDesignSystem ? { designSystem: () => activeDesignSystem } : {}),
      viewTransformers: context.viewTransformers,
      routeMiddlewares: context.routeMiddlewares,
      documentLinks: context.documentLinks,
      ...(config.seo ? { seo: config.seo } : {}),
      ...(overrides.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: overrides.externalFrameworkDiagnosticHints } : {})
    });
    const designWatcher = config.designSystemProvider ? await watchConfiguredDesignSystem(config.root, config.designSystemProvider, async (system) => {
      const previousDesignSystem = activeDesignSystem;
      try {
        server.moduleGraph.invalidateAll();
        activeDesignSystem = system;
        server.ws.send({ type: 'full-reload', path: '*' });
      } catch (cause) {
        activeDesignSystem = previousDesignSystem;
        throw cause;
      }
    }, undefined, config.designSystemSecurity) : undefined;
    const closeServer = server.close.bind(server);
    server.close = async () => { try { designWatcher?.close(); await closeServer(); } finally { await closeContext(); } };
    server.httpServer?.once('close', () => { void closeContext(); });
    return { config, context, server };
  } catch (cause) {
    await closeContext().catch(() => undefined);
    throw cause;
  }
}

export type BuildOverrides = Partial<Omit<BuildOptions, 'root' | 'outDir' | 'srcDir'>>;

export async function build(root: string = process.cwd(), overrides: BuildOverrides = {}) {
  const config = await loadConfig(root);
  const styles = normalizeStyles(config.styles);
  const context = await runIntegrations(config);
  const configuredAdapter = context.adapter
    ? { name: context.adapter.name, options: { module: context.adapter.module } }
    : config.adapter;
  const mode = overrides.mode ?? config.build?.['mode'] ?? 'production';
  const targets = overrides.targets ?? config.build?.['targets'];
  const adapterName = typeof configuredAdapter === 'string' ? configuredAdapter : configuredAdapter.name;
  await context.runHook('configResolved', { root: config.root, outDir: config.outDir, mode, ...(targets ? { targets } : {}), adapter: adapterName, metadata: { config } });
  await context.runHook('buildStart', { root: config.root, outDir: config.outDir, mode, ...(targets ? { targets } : {}), adapter: adapterName });
  const fileProvider = config.designSystemProvider ? await loadDesignSystemProviderAsync(config.root, config.designSystemProvider, config.designSystemSecurity) : undefined;
  const activeDesignSystem = resolveActiveDesignSystem(config.designSystem, fileProvider, context.designSystems, config.designSystemSecurity, config.root);
  try {
    const { build: bundlerBuild } = await import('@vx-foundation/bundler');
    const result = await bundlerBuild({
      root: config.root,
      outDir: config.outDir,
      srcDir: config.srcDir,
      adapter: configuredAdapter,
      styles,
      ...(config.favicon !== undefined ? { favicon: config.favicon } : {}),
      ...(activeDesignSystem ? { designSystem: activeDesignSystem } : {}),
      viewTransformers: context.viewTransformers,
      routeMiddlewares: context.routeMiddlewares,
      documentLinks: context.documentLinks,
      serviceWorkers: context.serviceWorkers,
      ...(config.seo ? { seo: config.seo } : {}),
      ...config.build,
      ...overrides
    }, {
      beforeDeployment: async (prepared) => {
        await context.runHook('buildEnd', { root: config.root, outDir: config.outDir, mode, targets: prepared.targets, adapter: prepared.adapter, metadata: { result: prepared } });
      }
    });
    return { config, context, result };
  } finally {
    await context.runHook('close', { root: config.root, outDir: config.outDir, mode, ...(targets ? { targets } : {}), adapter: adapterName });
  }
}

function normalizeStyles(value: VXConfig['styles']): StyleConfig {
  if (Array.isArray(value)) return { mode: 'static', files: value };
  return value ? value as StyleConfig : { mode: 'static', files: [] };
}

export async function preview(root: string = process.cwd(), options: Partial<Omit<PreviewOptions, 'root' | 'outDir'>> = {}) {
  const config = await loadConfig(root);
  return startPreview({ root: config.root, outDir: config.outDir, ...options });
}
