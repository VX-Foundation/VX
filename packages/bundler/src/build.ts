import fs from 'node:fs';
import { containsProcessEnvReference } from './build/client-secrets.js';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { build as viteBuild, type LibraryFormats, type PluginOption, type UserConfig } from 'vite';
import { buildApplicationGraph, generateApplicationModules, type ApplicationGraph } from '@vx-foundation/router';
import { runAssetPipeline } from './assets/pipeline.js';
import { discoverResponsiveImageRequests } from './assets/image-discovery.js';
import { adapterCapabilities, runDeploymentAdapter } from './adapters/registry.js';
import { analyzeAdapterCompatibility, assertAdapterCompatibility } from './adapters/capabilities.js';
import type { DeploymentContext, DeploymentResult } from './adapters/types.js';
import { analyzeBuild, writeBundleAnalysis } from './build/analysis.js';
import { consumeBrowserAssetGraph, type BrowserAssetGraph } from './build/browser-manifest.js';
import { readBuildCache, writeBuildCache, writeBuildMetadata } from './build/cache.js';
import { artifactFingerprint, dependencyFingerprint, externalSourceFingerprint, sourceFingerprint } from './build/fingerprint.js';
import { loadTSConfigPathAliases } from '@vx-foundation/compiler/project';
import { normalizeBuildOptions } from './build/options.js';
import { normalizeLibraryEntries, normalizeLibraryFileName } from './build/library.js';
import type { BuildMetadata, BuildOptions, BuildResult, BuildTimings, NormalizedBuildOptions } from './build/types.js';
import type { ResponsiveImageRequest } from './assets/types.js';
import type { ServiceWorkerPrecacheManifest } from './service-workers.js';
import type { ServiceWorkerRuntimeCacheManifest } from './runtime-cache.js';
import type { ServiceWorkerOfflineManifest } from './offline.js';
import type { ServiceWorkerUpdateManifest } from './updates.js';
import type { ServiceWorkerSecurityManifest } from './pwa-security.js';
import type { PWADeploymentManifest } from './pwa-deployment.js';
import { discoverServerAppModule, discoverServerConfigModule, vitePluginVX } from './plugin.js';
import { HOST_VX_VERSION, loadExternalFrameworkPlugins } from './interop.js';
import { writeSiteIconManifest } from './site-icons.js';
import { writeDocumentLinkManifest } from './document-links.js';
import { writeServiceWorkerArtifacts } from './service-workers.js';
import { writePWADeploymentManifest } from './pwa-deployment.js';
import { measureDevtools } from '@vx-foundation/runtime/devtools';

export type { BuildOptions, BuildResult, LibraryBuildOptions } from './build/types.js';

/** Orchestrates deterministic application, edge, static, and library builds. */
export async function build(
  input: BuildOptions,
  lifecycle: Readonly<{ beforeDeployment?: (result: BuildResult) => void | Promise<void> }> = {}
): Promise<BuildResult> {
  const options = normalizeBuildOptions(input);
  const buildStartedAt = performance.now();
  const sourceStartedAt = performance.now();
  const sourceHash = sourceFingerprint(options.root, { configuration: sourceConfiguration(options), environment: publicEnvironment(), dependencies: options.incremental ? dependencyFingerprint(options.root) : undefined, external: options.incremental ? externalSourceFingerprint(options.root, loadTSConfigPathAliases(options.root).flatMap((alias) => alias.replacements)) : undefined }, [options.outDir]);
  const sourceFingerprintMs = Math.max(0, performance.now() - sourceStartedAt);
  const cached = options.incremental ? readBuildCache(options.root) : undefined;
  const reused = reuseCachedBuild(options, cached, sourceHash);
  if (reused) {
    const timings = Object.freeze({ ...(reused.timings ?? {}), totalMs: Math.max(0, performance.now() - buildStartedAt), sourceFingerprintMs });
    measureDevtools('vx.build.reused', timings.totalMs, 'ms', { cache: 'build', routes: timings.routes ?? 0 });
    if (lifecycle.beforeDeployment) {
      await lifecycle.beforeDeployment(reused);
      const replayHash = artifactFingerprint(options.outDir);
      if (replayHash !== cached!.artifactFingerprint) {
        throw new Error(`VX_BUILD_CACHE_REPLAY_DRIFT: Build lifecycle outputs changed a reused deterministic build from ${cached!.artifactFingerprint} to ${replayHash}.`);
      }
    }
    return { ...reused, timings };
  }

  const previousSourceMatch = (cached?.sourceFingerprint === sourceHash && fs.existsSync(options.outDir) && artifactFingerprint(options.outDir) === cached.artifactFingerprint) ? cached.artifactFingerprint : undefined;
  fs.rmSync(options.outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  fs.mkdirSync(options.outDir, { recursive: true });

  const previousEpoch = process.env['SOURCE_DATE_EPOCH'];
  if (options.deterministic && previousEpoch === undefined) process.env['SOURCE_DATE_EPOCH'] = '1704067200';
  try {
    const prepared = options.targets.includes('library')
      ? await buildLibrary(options)
      : await buildApplication(options);

    if (lifecycle.beforeDeployment) {
      const provisionalHash = artifactFingerprint(options.outDir);
      const provisionalMetadata: BuildMetadata = Object.freeze({
        version: 1,
        mode: options.mode,
        adapter: options.adapter.name,
        targets: options.targets,
        sourceFingerprint: sourceHash,
        artifactFingerprint: provisionalHash,
        deterministic: options.deterministic,
        reproducible: options.reproducible,
        timings: Object.freeze({ ...(prepared.timings ?? {}), totalMs: Math.max(0, performance.now() - buildStartedAt), sourceFingerprintMs })
      });
      const provisionalMetadataPath = writeBuildMetadata(options.outDir, provisionalMetadata);
      await lifecycle.beforeDeployment({ ...prepared, metadata: provisionalMetadataPath, reused: false });
    }

    const result = options.targets.includes('library')
      ? prepared
      : await finalizeApplicationDeployment(options, prepared);
    const timings = Object.freeze({ ...(result.timings ?? {}), totalMs: Math.max(0, performance.now() - buildStartedAt), sourceFingerprintMs });
    measureDevtools('vx.build.total', timings.totalMs, 'ms', { routes: timings.routes ?? 0, cache: 'miss' });
    const analysis = options.bundleAnalysis ? await analyzeBuild(options) : undefined;
    const analysisPath = analysis ? writeBundleAnalysis(options.outDir, analysis) : undefined;
    const outputHash = artifactFingerprint(options.outDir);
    if (options.reproducible && previousSourceMatch && previousSourceMatch !== outputHash) {
      throw new Error(`Reproducible build violation: identical sources produced ${outputHash} instead of ${previousSourceMatch}.`);
    }
    const metadata: BuildMetadata = Object.freeze({
      version: 1,
      mode: options.mode,
      adapter: result.adapter,
      targets: options.targets,
      sourceFingerprint: sourceHash,
      artifactFingerprint: outputHash,
      deterministic: options.deterministic,
      reproducible: options.reproducible,
      timings
    });
    const metadataPath = writeBuildMetadata(options.outDir, metadata);
    const completed: BuildResult = {
      ...result,
      ...(analysisPath ? { analysis: analysisPath } : {}),
      metadata: metadataPath,
      reused: false,
      timings
    };
    if (options.incremental) writeBuildCache(options.root, { sourceFingerprint: sourceHash, artifactFingerprint: outputHash, result: serializableResult(completed) });
    return completed;
  } finally {
    if (previousEpoch === undefined) delete process.env['SOURCE_DATE_EPOCH'];
    else process.env['SOURCE_DATE_EPOCH'] = previousEpoch;
  }
}

async function buildApplication(options: NormalizedBuildOptions): Promise<Omit<BuildResult, 'metadata' | 'reused' | 'analysis'>> {
  const buildApplicationStartedAt = performance.now();
  const timings: Partial<BuildTimings> = {};
  const discoveryStartedAt = performance.now();
  const pagesDir = path.join(options.root, options.pagesDir);
  const graph: ApplicationGraph =
    !fs.existsSync(pagesDir) && (discoverServerAppModule(options.root) || discoverServerConfigModule(options.root))
      ? Object.freeze({ version: 1, rootDir: options.root, pagesDir, routes: [], endpoints: [], diagnostics: [] })
      : buildApplicationGraph({
          dir: pagesDir,
          rootDir: options.root,
          ...(options.targets.includes('static') ? { staticOutput: true } : {})
        });
  timings.routeDiscoveryMs = Math.max(0, performance.now() - discoveryStartedAt);
  measureDevtools('vx.build.route-discovery', timings.routeDiscoveryMs, 'ms', { routes: graph.routes.length, endpoints: graph.endpoints.length });
  const routeError = graph.diagnostics.find((diagnostic) => diagnostic.severity === 'error');
  if (routeError) throw new Error(`[${routeError.code}] ${routeError.message}`);
  const capabilityReport = analyzeAdapterCompatibility(adapterCapabilities(options.adapter.name), graph, options.adapter);
  assertAdapterCompatibility(capabilityReport);
  const capabilityManifest = path.join(options.outDir, 'vx.capabilities.json');
  fs.writeFileSync(capabilityManifest, `${JSON.stringify(capabilityReport, null, 2)}
`);
  const plugin = () => vitePluginVX({
    root: options.root,
    pagesDir: options.pagesDir,
    styles: options.styles,
    viewTransformers: options.viewTransformers,
    routeMiddlewares: options.routeMiddlewares,
    seo: options.seo,
    serviceWorkers: options.serviceWorkers,
    externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints,
    ...(options.targets.includes('static') ? { staticOutput: true } : {}),
    ...(options.designSystem ? { designSystem: options.designSystem } : {})
  });

  const externalPlugins = await loadExternalFrameworkPlugins(options.root, options.srcDir, HOST_VX_VERSION, options.externalFrameworkDiagnosticHints);
  let browserGraph: BrowserAssetGraph | undefined;
  const bundlerStartedAt = performance.now();
  if (options.targets.includes('browser')) {
    const clientOutput = path.join(options.outDir, 'client');
    await viteBuild(browserConfig(options, plugin(), externalPlugins));
    if (options.sourceMaps === 'hidden') relocateHiddenBrowserSourceMaps(clientOutput, path.join(options.outDir, 'maps', 'browser'));
    browserGraph = consumeBrowserAssetGraph(clientOutput);
  }
  if (options.targets.includes('server')) await viteBuild(serverConfig(options, plugin(), externalPlugins));
  if (options.targets.includes('edge')) await viteBuild(edgeConfig(options, plugin(), externalPlugins));
  timings.bundlerMs = Math.max(0, performance.now() - bundlerStartedAt);
  measureDevtools('vx.build.bundler', timings.bundlerMs, 'ms', { targets: options.targets });

  const manifestStartedAt = performance.now();
  const routeManifest = path.join(options.outDir, 'vx.routes.json');
  fs.writeFileSync(routeManifest, `${generateApplicationModules(graph, { seo: options.seo }).manifest}\n`);
  timings.manifestMs = Math.max(0, performance.now() - manifestStartedAt);
  measureDevtools('vx.build.manifest', timings.manifestMs, 'ms', { routes: graph.routes.length });
  const clientDir = path.join(options.outDir, 'client');
  const clientEntry = browserGraph?.clientEntry;
  const serverEntry = options.targets.includes('server') ? path.join(options.outDir, 'server', 'vx-server.mjs') : undefined;
  const edgeEntry = options.targets.includes('edge') ? path.join(options.outDir, 'edge', 'vx-edge.mjs') : undefined;
  if (edgeEntry) runEdgeCompatibilityReport(path.dirname(edgeEntry));

  let assetResult: Awaited<ReturnType<typeof runAssetPipeline>> | undefined;
  const assetsStartedAt = performance.now();
  if (options.targets.includes('browser')) {
    assetResult = await runAssetPipeline({
      root: options.root,
      clientDir,
      publicDir: options.publicDir,
      publicAssetMode: options.assets.publicAssetMode,
      integrity: options.assets.integrity,
      optimize: options.assets.optimize,
      preload: options.assets.preload,
      prefetch: options.assets.prefetch,
      criticalAssets: browserGraph?.criticalAssets ?? Object.freeze([]),
      ...(options.designSystem?.assets ? { designSystemAssets: Object.values(options.designSystem.assets) } : {}),
      responsiveImages: mergeResponsiveImageRequests(
        discoverResponsiveImageRequests({ root: options.root, srcDir: options.srcDir, publicDir: options.publicDir }),
        options.assets.responsiveImages.map((request) => ({
          sourcePath: request.source,
          widths: request.widths,
          ...(request.formats ? { formats: request.formats } : {}),
          ...(request.quality !== undefined ? { quality: request.quality } : {})
        }))
      )
    });
  }

  timings.assetsMs = Math.max(0, performance.now() - assetsStartedAt);
  if (options.targets.includes('browser')) measureDevtools('vx.build.assets', timings.assetsMs, 'ms', { assets: assetResult?.manifest ? Object.keys(assetResult.manifest).length : 0 });

  const iconManifest = assetResult
    ? writeSiteIconManifest(clientDir, { root: options.root, publicDir: options.publicDir, ...(options.favicon !== undefined ? { favicon: options.favicon } : {}), assetManifest: assetResult.manifest })
    : undefined;

  const documentLinkManifest = options.targets.includes('browser') ? writeDocumentLinkManifest(clientDir, options.documentLinks) : undefined;

  const serviceWorkerArtifacts = options.targets.includes('browser')
    ? writeServiceWorkerArtifacts(clientDir, options.serviceWorkers, assetResult?.manifest, graph)
    : undefined;

  if (options.targets.includes('browser')) runClientSecurityReport(clientDir);

  return {
    outDir: options.outDir,
    adapter: options.adapter.name,
    targets: options.targets,
    routeManifest,
    capabilities: capabilityManifest,
    ...(serverEntry ? { serverEntry } : {}),
    ...(edgeEntry ? { edgeEntry } : {}),
    ...(clientEntry ? { clientEntry } : {}),
    ...(assetResult ? { assetManifest: assetResult.manifestPath, resourceHints: assetResult.hintsPath, assets: assetResult.manifest, hints: assetResult.hints } : {}),
    ...(iconManifest ? { iconManifest } : {}),
    ...(documentLinkManifest ? { documentLinkManifest } : {}),
    ...(serviceWorkerArtifacts ? {
      serviceWorkerScript: serviceWorkerArtifacts.scriptPath,
      serviceWorkerManifest: serviceWorkerArtifacts.manifestPath,
      serviceWorkerEffectiveRevision: serviceWorkerArtifacts.effectiveRevision,
      ...(serviceWorkerArtifacts.precacheManifestPath ? { precacheManifest: serviceWorkerArtifacts.precacheManifestPath } : {}),
      ...(serviceWorkerArtifacts.precache ? { precache: serviceWorkerArtifacts.precache } : {}),
      ...(serviceWorkerArtifacts.runtimeCacheManifestPath ? { runtimeCacheManifest: serviceWorkerArtifacts.runtimeCacheManifestPath } : {}),
      ...(serviceWorkerArtifacts.runtimeCache ? { runtimeCache: serviceWorkerArtifacts.runtimeCache } : {}),
      ...(serviceWorkerArtifacts.offlineManifestPath ? { offlineManifest: serviceWorkerArtifacts.offlineManifestPath } : {}),
      ...(serviceWorkerArtifacts.offline ? { offline: serviceWorkerArtifacts.offline } : {}),
      ...(serviceWorkerArtifacts.updatesManifestPath ? { updatesManifest: serviceWorkerArtifacts.updatesManifestPath } : {}),
      ...(serviceWorkerArtifacts.updates ? { updates: serviceWorkerArtifacts.updates } : {}),
      pwaSecurityManifest: serviceWorkerArtifacts.securityManifestPath,
      pwaSecurity: serviceWorkerArtifacts.security
    } : {}),
    timings: Object.freeze({ ...timings, totalMs: Math.max(0, performance.now() - buildApplicationStartedAt), routes: graph.routes.length })
  };
}


async function finalizeApplicationDeployment(
  options: NormalizedBuildOptions,
  prepared: Omit<BuildResult, 'metadata' | 'reused' | 'analysis'>
): Promise<Omit<BuildResult, 'metadata' | 'reused' | 'analysis'>> {
  const clientDir = path.join(options.outDir, 'client');
  const pwaDeployment = options.targets.includes('browser')
    ? writePWADeploymentManifest(options.adapter.name, clientDir, prepared.assets)
    : undefined;
  const deployment = await runConfiguredAdapter(options, {
    outDir: options.outDir,
    clientDir,
    ...(prepared.serverEntry ? { serverEntry: prepared.serverEntry } : {}),
    ...(prepared.edgeEntry ? { edgeEntry: prepared.edgeEntry } : {}),
    clientEntry: prepared.clientEntry ?? '/assets/vx-client.js',
    options: options.adapter.options ?? Object.freeze({})
  });
  return {
    ...prepared,
    adapter: deployment.name,
    ...(pwaDeployment ? { pwaDeploymentManifest: pwaDeployment.path, pwaDeployment: pwaDeployment.manifest } : {})
  };
}

function mergeResponsiveImageRequests(
  discovered: readonly ResponsiveImageRequest[],
  configured: readonly ResponsiveImageRequest[]
): readonly ResponsiveImageRequest[] {
  const merged = new Map<string, ResponsiveImageRequest>();
  for (const request of discovered) merged.set(request.sourcePath, request);
  for (const request of configured) merged.set(request.sourcePath, request);
  return Object.freeze([...merged.values()].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath)));
}

async function buildLibrary(options: NormalizedBuildOptions): Promise<Omit<BuildResult, 'metadata' | 'reused' | 'analysis'>> {
  const library = options.library ?? {};
  const entry = normalizeLibraryEntries(options.root, library.entry ?? path.join(options.srcDir, 'index.ts'));
  const formats = (library.formats?.length ? [...library.formats] : ['es']) as LibraryFormats[];
  await viteBuild({
    root: options.root,
    publicDir: false,
    mode: options.mode,
    plugins: [vitePluginVX({
      root: options.root,
      styles: options.styles,
      viewTransformers: options.viewTransformers,
      routeMiddlewares: options.routeMiddlewares,
      seo: options.seo,
      externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints,
      ...(options.designSystem ? { designSystem: options.designSystem } : {})
    })],
    build: {
      outDir: path.join(options.outDir, 'library'),
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: viteSourceMap(options.sourceMaps),
      minify: options.mode === 'production' ? 'esbuild' : false,
      lib: {
        entry,
        ...(library.name ? { name: library.name } : {}),
        formats,
        fileName: normalizeLibraryFileName(entry, library.fileName)
      },
      rollupOptions: { external: [...(library.external ?? [])] }
    }
  });
  return { outDir: options.outDir, adapter: 'library', targets: options.targets };
}

function browserConfig(options: NormalizedBuildOptions, plugin: ReturnType<typeof vitePluginVX>, externalPlugins: readonly PluginOption[] = []): UserConfig {
  return {
    root: options.root,
    publicDir: false,
    mode: options.mode,
    plugins: [...externalPlugins, plugin],
    optimizeDeps: dependencyOptimization(options),
    build: {
      outDir: path.join(options.outDir, 'client'),
      manifest: '.vx/manifest.json',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: viteSourceMap(options.sourceMaps),
      minify: options.mode === 'production' ? 'esbuild' : false,
      // Hydration-none routes cannot rely on a dynamic client route chunk to fetch visual CSS.
      // Keep one deterministic application stylesheet and attach it from the rendered document.
      cssCodeSplit: false,
      assetsInlineLimit: options.assets.inlineLimitBytes,
      rollupOptions: {
        input: 'virtual:vx-browser-app',
        output: {
          entryFileNames: 'assets/vx-client-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
          manualChunks: stableManualChunks,
          experimentalMinChunkSize: options.chunkPolicy.minimumSharedBytes
        }
      }
    }
  };
}

function serverConfig(options: NormalizedBuildOptions, plugin: ReturnType<typeof vitePluginVX>, externalPlugins: readonly PluginOption[] = []): UserConfig {
  return {
    root: options.root,
    publicDir: false,
    mode: options.mode,
    plugins: [...externalPlugins, plugin],
    ssr: { noExternal: true },
    build: {
      outDir: path.join(options.outDir, 'server'),
      ssr: true,
      emptyOutDir: true,
      target: 'node20',
      sourcemap: viteSourceMap(options.sourceMaps),
      minify: options.mode === 'production' ? 'esbuild' : false,
      rollupOptions: {
        input: { 'vx-server': 'virtual:vx-server-app', server: 'virtual:vx-node-app' },
        output: { format: 'es', entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs', assetFileNames: 'assets/[name]-[hash][extname]' }
      }
    }
  };
}

function edgeConfig(options: NormalizedBuildOptions, plugin: ReturnType<typeof vitePluginVX>, externalPlugins: readonly PluginOption[] = []): UserConfig {
  return {
    root: options.root,
    publicDir: false,
    mode: options.mode,
    plugins: [...externalPlugins, plugin],
    ssr: { noExternal: true },
    define: { 'process.env.NODE_ENV': JSON.stringify(options.mode) },
    build: {
      outDir: path.join(options.outDir, 'edge'),
      ssr: 'virtual:vx-edge-app',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: viteSourceMap(options.sourceMaps),
      minify: options.mode === 'production' ? 'esbuild' : false,
      rollupOptions: {
        input: 'virtual:vx-edge-app',
        output: { format: 'es', entryFileNames: 'vx-edge.mjs', chunkFileNames: 'chunks/[name]-[hash].mjs', assetFileNames: 'assets/[name]-[hash][extname]' }
      }
    }
  };
}

async function runConfiguredAdapter(options: NormalizedBuildOptions, context: DeploymentContext): Promise<DeploymentResult> {
  const moduleReference = options.adapter.options?.['module'];
  let result: DeploymentResult;
  if (typeof moduleReference !== 'string') result = await runDeploymentAdapter(options.adapter.name, context);
  else {
    const specifier = moduleReference.startsWith('.') || path.isAbsolute(moduleReference)
      ? pathToFileURL(path.resolve(options.root, moduleReference)).href
      : moduleReference;
    const loaded: unknown = await import(specifier);
    const candidate = (loaded as Record<string, unknown>)['default'] ?? loaded;
    if (typeof candidate === 'function') result = await candidate(context) as DeploymentResult;
    else if (candidate && typeof candidate === 'object' && typeof (candidate as Record<string, unknown>)['deploy'] === 'function') {
      result = await ((candidate as { deploy(context: DeploymentContext): Promise<DeploymentResult> | DeploymentResult }).deploy(context));
    } else throw new TypeError(`Custom adapter '${moduleReference}' must export a deployment function or an object with deploy().`);
  }
  return validateDeploymentResult(result, options.outDir);
}

function validateDeploymentResult(result: DeploymentResult, outDir: string): DeploymentResult {
  if (!result || typeof result !== 'object' || typeof result.name !== 'string' || result.name.trim().length === 0 || !Array.isArray(result.files)) {
    throw new TypeError('VX deployment adapter returned an invalid result.');
  }
  const root = path.resolve(outDir);
  const files = result.files.map((entry) => {
    if (typeof entry !== 'string' || entry.length === 0) throw new TypeError(`Adapter '${result.name}' returned an invalid file path.`);
    const filePath = path.resolve(root, entry);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) throw new Error(`Adapter '${result.name}' emitted outside the build output: '${entry}'.`);
    if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) throw new Error(`Adapter '${result.name}' did not emit a regular artifact: '${entry}'.`);
    return filePath;
  });
  const primaryEntry = result.primaryEntry === undefined ? undefined : path.resolve(root, result.primaryEntry);
  if (primaryEntry && primaryEntry !== root && !primaryEntry.startsWith(`${root}${path.sep}`)) throw new Error(`Adapter '${result.name}' primary entry escapes the build output.`);
  return Object.freeze({ name: result.name, ...(primaryEntry ? { primaryEntry } : {}), files: Object.freeze(files) });
}

function dependencyOptimization(options: NormalizedBuildOptions): NonNullable<UserConfig['optimizeDeps']> {
  if (!options.dependencyOptimization.enabled) return { noDiscovery: true, include: [] } as NonNullable<UserConfig['optimizeDeps']>;
  return {
    include: [...options.dependencyOptimization.include],
    exclude: [...options.dependencyOptimization.exclude],
    force: options.dependencyOptimization.force
  };
}

/**
 * Names the chunk of a module so the files of a build keep their names between builds: one chunk
 * for each installed package.
 *
 * A file that a package loads on demand keeps a chunk of its own. `@vx-foundation/icons` loads one
 * icon set at a time; with the whole package in one chunk, a page that shows one icon downloaded
 * the three sets.
 */
export function stableManualChunks(id: string, graph?: Readonly<{ getModuleInfo(id: string): Readonly<{ importers: readonly string[]; dynamicImporters: readonly string[] }> | null }>): string | undefined {
  const normalized = id.replaceAll('\\', '/');
  if (normalized.includes('/@vx-foundation/runtime/')) return 'vx-runtime';
  if (normalized.includes('/@vx-foundation/router/')) return 'vx-router';
  const marker = normalized.lastIndexOf('/node_modules/');
  if (marker < 0) return undefined;
  const dependency = normalized.slice(marker + '/node_modules/'.length).split('/');
  const scoped = dependency[0]?.startsWith('@') === true;
  const name = scoped ? `${dependency[0]}-${dependency[1] ?? 'package'}` : dependency[0] ?? 'vendor';
  const chunk = `vendor-${name.replace(/[^A-Za-z0-9_-]+/g, '-')}`;
  const info = graph?.getModuleInfo(id);
  if (!info || info.dynamicImporters.length === 0 || info.importers.length > 0) return chunk;
  // Loaded on demand and by nothing else: named after its own file inside the package.
  const file = dependency.slice(scoped ? 2 : 1).join('/').split('?')[0]!.replace(/\.[A-Za-z0-9]+$/u, '').replace(/^(?:dist|lib|esm|build)\//u, '');
  return `${chunk}-${file.replace(/[^A-Za-z0-9_-]+/g, '-')}`;
}

function viteSourceMap(value: NormalizedBuildOptions['sourceMaps']): boolean | 'inline' | 'hidden' {
  if (value === false) return false;
  if (value === 'inline') return 'inline';
  if (value === 'hidden') return 'hidden';
  return true;
}

function relocateHiddenBrowserSourceMaps(clientDir: string, mapsDir: string): void {
  for (const filePath of walkFiles(clientDir)) {
    if (!filePath.endsWith('.map')) continue;
    const relative = path.relative(clientDir, filePath);
    const target = path.join(mapsDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(filePath, target);
  }
}

function runClientSecurityReport(clientDir: string): void {
  for (const filePath of walkFiles(clientDir)) {
    if (!/\.(?:m?js)$/.test(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    if (containsProcessEnvReference(content)) throw new Error(`SECURITY VIOLATION: process.env leaked into client chunk -> ${path.relative(clientDir, filePath)}`);
  }
}

/** Variables Vite inlines into the client bundle: a build made with other values must not be reused. */
function publicEnvironment(): Readonly<Record<string, string>> {
  const output: Record<string, string> = {};
  for (const name of Object.keys(process.env).sort()) {
    if (name.startsWith('VITE_') || name === 'NODE_ENV') output[name] = process.env[name] ?? '';
  }
  return output;
}

function runEdgeCompatibilityReport(edgeDir: string): void {
  const violations: string[] = [];
  for (const filePath of walkFiles(edgeDir)) {
    if (!/\.(?:m?js)$/.test(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    const match = content.match(/(?:from\s*|import\s*\()(['"])node:[^'"]+\1/);
    if (match) violations.push(`${path.relative(edgeDir, filePath)} imports ${match[0]}.`);
    if (/\b(?:Buffer|process\.env|__dirname|require\s*\()/.test(content)) violations.push(`${path.relative(edgeDir, filePath)} contains a Node-only global.`);
  }
  if (violations.length) throw new AggregateError(violations.map((message) => new Error(message)), 'VX edge compatibility verification failed.');
}

function reuseCachedBuild(options: NormalizedBuildOptions, cached: ReturnType<typeof readBuildCache>, sourceHash: string): BuildResult | undefined {
  if (!cached || cached.sourceFingerprint !== sourceHash || !fs.existsSync(options.outDir)) return undefined;
  if (artifactFingerprint(options.outDir) !== cached.artifactFingerprint) return undefined;
  const result = cached.result;
  const metadata = path.join(options.outDir, 'vx.build.json');
  if (!fs.existsSync(metadata)) return undefined;
  const assetManifest = stringField(result, 'assetManifest');
  const resourceHints = stringField(result, 'resourceHints');
  const assets = assetManifest ? readJsonFile(assetManifest) : undefined;
  const hints = resourceHints ? readJsonFile(resourceHints) : undefined;
  return {
    outDir: String(result['outDir'] ?? options.outDir),
    adapter: String(result['adapter'] ?? options.adapter.name),
    targets: options.targets,
    ...(stringField(result, 'routeManifest') ? { routeManifest: stringField(result, 'routeManifest')! } : {}),
    ...(stringField(result, 'capabilities') ? { capabilities: stringField(result, 'capabilities')! } : {}),
    ...(stringField(result, 'serverEntry') ? { serverEntry: stringField(result, 'serverEntry')! } : {}),
    ...(stringField(result, 'edgeEntry') ? { edgeEntry: stringField(result, 'edgeEntry')! } : {}),
    ...(stringField(result, 'clientEntry') ? { clientEntry: stringField(result, 'clientEntry')! } : {}),
    ...(assetManifest ? { assetManifest } : {}),
    ...(resourceHints ? { resourceHints } : {}),
    ...(stringField(result, 'iconManifest') ? { iconManifest: stringField(result, 'iconManifest')! } : {}),
    ...(stringField(result, 'serviceWorkerScript') ? { serviceWorkerScript: stringField(result, 'serviceWorkerScript')! } : {}),
    ...(stringField(result, 'serviceWorkerManifest') ? { serviceWorkerManifest: stringField(result, 'serviceWorkerManifest')! } : {}),
    ...(stringField(result, 'serviceWorkerEffectiveRevision') ? { serviceWorkerEffectiveRevision: stringField(result, 'serviceWorkerEffectiveRevision')! } : {}),
    ...(stringField(result, 'precacheManifest') ? { precacheManifest: stringField(result, 'precacheManifest')! } : {}),
    ...(stringField(result, 'runtimeCacheManifest') ? { runtimeCacheManifest: stringField(result, 'runtimeCacheManifest')! } : {}),
    ...(stringField(result, 'offlineManifest') ? { offlineManifest: stringField(result, 'offlineManifest')! } : {}),
    ...(stringField(result, 'updatesManifest') ? { updatesManifest: stringField(result, 'updatesManifest')! } : {}),
    ...(stringField(result, 'pwaSecurityManifest') ? { pwaSecurityManifest: stringField(result, 'pwaSecurityManifest')! } : {}),
    ...(stringField(result, 'pwaDeploymentManifest') ? { pwaDeploymentManifest: stringField(result, 'pwaDeploymentManifest')! } : {}),
    ...(result['precache'] && typeof result['precache'] === 'object' ? { precache: result['precache'] as ServiceWorkerPrecacheManifest } : {}),
    ...(result['runtimeCache'] && typeof result['runtimeCache'] === 'object' ? { runtimeCache: result['runtimeCache'] as ServiceWorkerRuntimeCacheManifest } : {}),
    ...(result['offline'] && typeof result['offline'] === 'object' ? { offline: result['offline'] as ServiceWorkerOfflineManifest } : {}),
    ...(result['updates'] && typeof result['updates'] === 'object' ? { updates: result['updates'] as ServiceWorkerUpdateManifest } : {}),
    ...(result['pwaSecurity'] && typeof result['pwaSecurity'] === 'object' ? { pwaSecurity: result['pwaSecurity'] as ServiceWorkerSecurityManifest } : {}),
    ...(result['pwaDeployment'] && typeof result['pwaDeployment'] === 'object' ? { pwaDeployment: result['pwaDeployment'] as PWADeploymentManifest } : {}),
    ...(stringField(result, 'analysis') ? { analysis: stringField(result, 'analysis')! } : {}),
    metadata,
    reused: true,
    ...(assets && assets['version'] === 1 ? { assets: assets as unknown as NonNullable<BuildResult['assets']> } : {}),
    ...(hints && hints['version'] === 1 ? { hints: hints as unknown as NonNullable<BuildResult['hints']> } : {})
  };
}

function readJsonFile(filePath: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

function serializableResult(result: BuildResult): Readonly<Record<string, unknown>> {
  const { assets: _assets, hints: _hints, reused: _reused, ...serializable } = result;
  return Object.freeze(serializable);
}
function stringField(value: Readonly<Record<string, unknown>>, key: string): string | undefined { return typeof value[key] === 'string' ? value[key] : undefined; }
function sourceConfiguration(options: NormalizedBuildOptions): unknown {
  return { adapter: options.adapter, mode: options.mode, targets: options.targets, sourceMaps: options.sourceMaps, deterministic: options.deterministic, reproducible: options.reproducible, chunkPolicy: options.chunkPolicy, dependencyOptimization: options.dependencyOptimization, assets: options.assets, favicon: options.favicon, library: options.library, styles: options.styles, designSystem: options.designSystem, viewTransformers: options.viewTransformers, routeMiddlewares: options.routeMiddlewares, seo: options.seo, documentLinks: options.documentLinks, serviceWorkers: options.serviceWorkers };
}
function walkFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  const output: string[] = [], stack = [directory];
  while (stack.length) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full); else if (entry.isFile()) output.push(full);
    }
  }
  return output.sort();
}
