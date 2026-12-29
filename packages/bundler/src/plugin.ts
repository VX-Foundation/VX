/**
 * Vite integration for complete VX component and application graphs. Component
 * modules remain compiler-owned while virtual application entries expose the
 * convention-discovered route graph with native route-level code splitting.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  ComponentArtifact,
  Diagnostic,
  ExternalComponentDescriptor,
  SEOConfig,
  ServiceWorkerDescriptor,
  StyleConfig,
  VisualDesignSystem
} from '@vx-foundation/types';
import { compareHMRSignatures, createHMRSignature } from '@vx-foundation/tooling/hmr';
import { clearTSProgramCache, compileComponentProject, createComponentSourceCache, loadTSConfigPathAliases, type ExternalFrameworkDiagnosticHint } from '@vx-foundation/compiler/project';
import { buildApplicationGraph, generateApplicationModules, type ApplicationGraph, type GeneratedApplicationModules } from '@vx-foundation/router';
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';
import { runViewTransformers } from './operations.js';
import { discoverExternalComponents, externalWrapperModule } from './interop.js';
import { browserEntryModule, edgeEntryModule, nodeStandaloneEntryModule } from './plugin-entry-modules.js';
import {
  EDGE_MIDDLEWARE_MODULE_CANDIDATES,
  PUBLIC_COMPONENT_PREFIX,
  PUBLIC_STYLE_PREFIX,
  SERVER_APP_MODULE_CANDIDATES,
  SERVER_CONFIG_MODULE_CANDIDATES,
  augmentServerModuleWithPlatformConfig,
  buildDevelopmentManifestPayload,
  collectRouteFiles,
  currentDesignSystem,
  decodeStyleModuleId,
  devStylesheet,
  discoverEdgeMiddlewareModule,
  discoverServerAppModule,
  discoverServerConfigModule,
  foundationStylesheet,
  projectHasPackage,
  requireOptionalPackages,
  resolveFoundationSpecifier,
  rewriteArtifactImports,
  rewriteArtifactImportsBy,
  stylePublicId,
  throwFirstRouteDiagnostic,
  verifyDesignAssetSri,
  visualSourceMeta,
  withServerIconSource,
  type CachedArtifact
} from './plugin-helpers.js';
import { iconPrelude } from './icon-prelude.js';

export { discoverEdgeMiddlewareModule, discoverServerAppModule, discoverServerConfigModule };

/** A built-in widget component has no file: its source travels with the artifact. */
function artifactSource(artifact: { filePath: string; source?: string }): string {
  return artifact.source ?? fs.readFileSync(artifact.filePath, 'utf8');
}

function throwFirstDiagnostic(diagnostics: readonly Diagnostic[]): void {
  const first = diagnostics.find((diagnostic) => diagnostic.severity === 'error');
  if (first) throw diagnosticError(first);
}

function diagnosticError(first: Diagnostic): Error & { loc?: { file: string; line: number; column: number }; diagnostic?: Diagnostic } {
  const details = [
    ...(first.notes ?? []),
    ...(first.suggestion ? [`Correction: ${first.suggestion}`] : [])
  ];
  const error = new Error(`[${first.code}] ${first.message}${details.length ? `\n${details.join('\n')}` : ''}`);
  const enriched = error as Error & { loc?: { file: string; line: number; column: number }; diagnostic?: Diagnostic };
  enriched.diagnostic = first;
  enriched.loc = {
    file: first.span.filePath,
    line: first.span.start.line,
    column: first.span.start.column
  };
  return enriched;
}

const INTERNAL_COMPONENT_PREFIX = '\0vx-component:';
const PUBLIC_APP_ID = 'virtual:vx-app';
const PUBLIC_BROWSER_APP_ID = 'virtual:vx-browser-app';
const PUBLIC_SERVER_APP_ID = 'virtual:vx-server-app';
const PUBLIC_EDGE_APP_ID = 'virtual:vx-edge-app';
const PUBLIC_NODE_APP_ID = 'virtual:vx-node-app';
const PUBLIC_ENDPOINTS_ID = 'virtual:vx-endpoints';
const PUBLIC_MANIFEST_ID = 'virtual:vx-route-manifest';
const INTERNAL_APP_ID = '\0vx-app';
const INTERNAL_BROWSER_APP_ID = '\0vx-browser-app';
const INTERNAL_SERVER_APP_ID = '\0vx-server-app';
const INTERNAL_EDGE_APP_ID = '\0vx-edge-app';
const INTERNAL_NODE_APP_ID = '\0vx-node-app';
const INTERNAL_ENDPOINTS_ID = '\0vx-endpoints';
const INTERNAL_MANIFEST_ID = '\0vx-route-manifest';
const INTERNAL_STYLE_PREFIX = '\0vx-style:';
const PUBLIC_FOUNDATION_STYLES_ID = 'virtual:vx-foundation.css';
const INTERNAL_FOUNDATION_STYLES_ID = '\0vx-foundation.css';
const PUBLIC_DEV_STYLES_ID = 'virtual:vx-dev-styles.css';
const INTERNAL_DEV_STYLES_ID = '\0vx-dev-styles.css';
const PUBLIC_EXTERNAL_PREFIX = 'virtual:vx-external/';
const INTERNAL_EXTERNAL_PREFIX = '\0vx-external:';

/** Stable Vite development URLs used by SSR/static documents for VX CSS. */
export const VX_FOUNDATION_STYLES_PATH = '/@id/__x00__vx-foundation.css';
export const VX_DEV_STYLES_PATH = '/@id/__x00__vx-dev-styles.css';

export interface VXPluginOptions {
  root?: string;
  pagesDir?: string;
  frameworkVersion?: string;
  maxModules?: number;
  maxDepth?: number;
  maxFileBytes?: number;
  maxRoutes?: number;
  /** Mark convention-owned routes static when the build emits static output. */
  staticOutput?: boolean;
  styles?: StyleConfig;
  designSystem?: VisualDesignSystem | (() => VisualDesignSystem | undefined);
  viewTransformers?: readonly string[];
  routeMiddlewares?: readonly string[];
  seo?: SEOConfig;
  serviceWorkers?: readonly ServiceWorkerDescriptor[];
  externalFrameworkDiagnosticHints?: readonly ExternalFrameworkDiagnosticHint[];
}

interface ApplicationCache {
  graph: ApplicationGraph;
  modules: GeneratedApplicationModules;
  files: Set<string>;
}

export function vitePluginVX(options: VXPluginOptions = {}): Plugin {
  let config: ResolvedConfig | undefined;
  let developmentServer: ViteDevServer | undefined;
  let application: ApplicationCache | undefined;
  const artifacts = new Map<string, CachedArtifact>();
  /** Compilations whose components are being stored; a request for one of them waits here. */
  const storing = new Set<Promise<void>>();
  const sourceToComponentId = new Map<string, string>();
  // A build compiles each component once: a component shared by many pages is compiled with the first
  // page that reaches it, and the next pages only resolve it. Files do not change during a build.
  const compiledInBuild = new Set<string>();
  const sourcesOfBuild = createComponentSourceCache();
  // Dev server: what the search for external components read, kept between saves. A saved file is
  // forgotten in `handleHotUpdate`, and everything is forgotten when a file is added or removed.
  const discoveredSources = createComponentSourceCache({ parsed: true });
  const forgetDiscoveredSource = (file: string): void => {
    for (const key of new Set([file, path.resolve(file), realSourcePath(file), path.resolve(realSourcePath(file))])) {
      discoveredSources.sources.delete(key);
      discoveredSources.parsed?.delete(key);
    }
  };
  const outputFileToComponentId = new Map<string, string>();
  /** Components whose last edit did not compile: serving their previous code would hide the error. */
  const compileFailures = new Map<string, Diagnostic>();
  const sourceToEntryPath = new Map<string, string>();
  const externalDescriptors = new Map<string, ExternalComponentDescriptor>();
  let activeDesignSystem = currentDesignSystem(options);

  return {
    name: 'vite-plugin-vx',
    enforce: 'pre',

    configureServer(server) {
      developmentServer = server;
      // Pre-warm application routes in the background so navigation is instant (sub-millisecond)
      queueMicrotask(() => {
        void createDevelopmentManifest().catch(() => {});
      });

      // Watch for newly added or deleted routes / .vx files to invalidate virtual modules and reload routes
      server.watcher.on('all', (event, filePath) => {
        if (event !== 'add' && event !== 'unlink') return;
        // An import that did not resolve may resolve now, and the other way round.
        clearTSProgramCache();
        discoveredSources.sources.clear();
        discoveredSources.realPaths.clear();
        discoveredSources.parsed?.clear();
        const normalized = filePath.replace(/\\/g, '/');
        if (normalized.endsWith('.vx') || isInsidePages(filePath)) {
          application = undefined;
          sourceToComponentId.clear();
          sourceToEntryPath.clear();
          for (const virtualId of [
            INTERNAL_APP_ID,
            INTERNAL_BROWSER_APP_ID,
            INTERNAL_SERVER_APP_ID,
            INTERNAL_EDGE_APP_ID,
            INTERNAL_NODE_APP_ID,
            INTERNAL_ENDPOINTS_ID,
            INTERNAL_MANIFEST_ID,
            INTERNAL_FOUNDATION_STYLES_ID,
            INTERNAL_DEV_STYLES_ID
          ]) {
            const module = server.moduleGraph.getModuleById(virtualId);
            if (module) {
              server.moduleGraph.invalidateModule(module);
            }
          }
          queueMicrotask(() => {
            void createDevelopmentManifest().catch(() => {});
          });
          server.ws.send({ type: 'full-reload', path: '*' });
        }
      });
      server.middlewares.use(async (request, response, next) => {
        const pathname = request.url?.split('?', 1)[0];
        if (pathname === '/_vx/devtools/manifest') {
          try {
            const manifest = await createDevelopmentManifest();
            const body = JSON.stringify(manifest);
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.setHeader('X-Content-Type-Options', 'nosniff');
            response.end(body);
          } catch (error) {
            response.statusCode = 500;
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.end(JSON.stringify({ error: error instanceof Error ? error.message : 'VX DevTools manifest generation failed.' }));
          }
          return;
        }
        next();
      });
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?', 1)[0];
        if (pathname === '/vx.service-worker.json' || pathname === '/vx.pwa-security.json') {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.setHeader('Cache-Control', 'no-cache');
          response.end('{}');
          return;
        }
        next();
      });
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?', 1)[0];
        if (pathname === VX_FOUNDATION_STYLES_PATH || pathname === '/@id/__x00__vx-foundation.css') {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'text/css; charset=utf-8');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(foundationStylesheet());
          return;
        }
        if (pathname === VX_DEV_STYLES_PATH || pathname === '/@id/__x00__vx-dev-styles.css') {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'text/css; charset=utf-8');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(devStylesheet(artifacts));
          return;
        }
        next();
      });
      server.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?', 1)[0];
        if (!pathname?.startsWith('/assets/vx-design/')) return next();
        const designSystem = currentDesignSystem(options);
        const asset = Object.values(designSystem?.assets ?? {}).find((candidate) => candidate.publicPath === pathname);
        if (!asset) return next();
        try {
          const stats = fs.lstatSync(asset.sourcePath);
          if (stats.isSymbolicLink() || !stats.isFile()) throw new Error('asset source is not a regular file');
          const bytes = fs.readFileSync(asset.sourcePath);
          verifyDesignAssetSri(bytes, asset.integrity, asset.publicPath);
          response.statusCode = 200;
          response.setHeader('Content-Type', asset.mediaType ?? 'application/octet-stream');
          response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          response.setHeader('ETag', JSON.stringify(asset.integrity));
          response.end(bytes);
        } catch {
          response.statusCode = 503;
          response.end('VX design-system asset verification failed.');
        }
      });
    },

    config(viteConfig) {
      const root = path.resolve(options.root ?? viteConfig.root ?? process.cwd());
      const aliases = loadTSConfigPathAliases(root).filter((alias) => alias.replacements.length > 0).map((alias) => {
        const star = alias.pattern.indexOf('*');
        if (star < 0) return { find: alias.pattern, replacement: alias.replacements[0]! };
        const prefix = alias.pattern.slice(0, star);
        const suffix = alias.pattern.slice(star + 1);
        const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escapedSuffix = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return {
          find: new RegExp(`^${escapedPrefix}(.*)${escapedSuffix}$`),
          replacement: alias.replacements[0]!.replace('*', '$1')
        };
      });
      const foundationAliases = [
        { find: '@vx-foundation/router/server', replacement: resolveFoundationSpecifier('@vx-foundation/router/server') ?? '@vx-foundation/router/server' },
        { find: /^@vx-foundation\/router$/, replacement: resolveFoundationSpecifier('@vx-foundation/router') ?? '@vx-foundation/router' },
        { find: '@vx-foundation/runtime/server', replacement: resolveFoundationSpecifier('@vx-foundation/runtime/server') ?? '@vx-foundation/runtime/server' },
        { find: '@vx-foundation/runtime/client', replacement: resolveFoundationSpecifier('@vx-foundation/runtime/client') ?? '@vx-foundation/runtime/client' },
        { find: '@vx-foundation/runtime/devtools', replacement: resolveFoundationSpecifier('@vx-foundation/runtime/devtools') ?? '@vx-foundation/runtime/devtools' },
        { find: /^@vx-foundation\/runtime$/, replacement: resolveFoundationSpecifier('@vx-foundation/runtime') ?? '@vx-foundation/runtime' },
        { find: '@vx-foundation/server/node', replacement: resolveFoundationSpecifier('@vx-foundation/server/node') ?? '@vx-foundation/server/node' },
        { find: /^@vx-foundation\/server$/, replacement: resolveFoundationSpecifier('@vx-foundation/server') ?? '@vx-foundation/server' }
      ].filter((entry) => (typeof entry.find === 'string' ? entry.replacement !== entry.find : true));
      return {
        resolve: {
          alias: [...aliases, ...foundationAliases]
        }
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    resolveId(source, _importer) {
      if (source === PUBLIC_APP_ID) return INTERNAL_APP_ID;
      if (source === PUBLIC_BROWSER_APP_ID) return INTERNAL_BROWSER_APP_ID;
      if (source === PUBLIC_SERVER_APP_ID) return INTERNAL_SERVER_APP_ID;
      if (source === PUBLIC_EDGE_APP_ID) return INTERNAL_EDGE_APP_ID;
      if (source === PUBLIC_NODE_APP_ID) return INTERNAL_NODE_APP_ID;
      if (source === PUBLIC_ENDPOINTS_ID) return INTERNAL_ENDPOINTS_ID;
      if (source === PUBLIC_MANIFEST_ID) return INTERNAL_MANIFEST_ID;
      if (source === PUBLIC_FOUNDATION_STYLES_ID) return INTERNAL_FOUNDATION_STYLES_ID;
      if (source === PUBLIC_DEV_STYLES_ID) return INTERNAL_DEV_STYLES_ID;
      if (source.startsWith(PUBLIC_EXTERNAL_PREFIX)) return `${INTERNAL_EXTERNAL_PREFIX}${decodeURIComponent(source.slice(PUBLIC_EXTERNAL_PREFIX.length))}`;
      if (source.startsWith(PUBLIC_STYLE_PREFIX)) return `${INTERNAL_STYLE_PREFIX}${source.slice(PUBLIC_STYLE_PREFIX.length)}`;
      if (source.startsWith(PUBLIC_COMPONENT_PREFIX)) {
        return `${INTERNAL_COMPONENT_PREFIX}${source.slice(PUBLIC_COMPONENT_PREFIX.length)}`;
      }
      if (source.startsWith('@vx-foundation/')) {
        const target = resolveFoundationSpecifier(source);
        if (target) return target;
      }
      return null;
    },

    async load(id, loadOptions) {
      await synchronizeDesignSystem();
      if (id === INTERNAL_FOUNDATION_STYLES_ID) return foundationStylesheet();
      if (id.startsWith(INTERNAL_EXTERNAL_PREFIX)) {
        const moduleId = id.slice(INTERNAL_EXTERNAL_PREFIX.length);
        const descriptor = externalDescriptors.get(moduleId);
        if (!descriptor) throw new Error(`VX external island '${moduleId}' is not registered in the current component graph.`);
        this.addWatchFile(descriptor.resolvedPath);
        return externalWrapperModule(descriptor, loadOptions?.ssr === true ? 'server' : 'client');
      }
      if (id === INTERNAL_DEV_STYLES_ID) return devStylesheet(artifacts);
      if (id.startsWith(INTERNAL_STYLE_PREFIX)) {
        const moduleId = decodeStyleModuleId(id.slice(INTERNAL_STYLE_PREFIX.length));
        const cached = artifacts.get(moduleId);
        if (!cached) throw new Error(`VX virtual style '${moduleId}' is not available in the current graph.`);
        return cached.artifact.cssText ?? '';
      }
      if (id === INTERNAL_APP_ID || id === INTERNAL_BROWSER_APP_ID || id === INTERNAL_SERVER_APP_ID || id === INTERNAL_EDGE_APP_ID || id === INTERNAL_NODE_APP_ID || id === INTERNAL_ENDPOINTS_ID || id === INTERNAL_MANIFEST_ID) {
        const cached = ensureApplication();
        for (const filePath of cached.files) this.addWatchFile(filePath);
        if (id === INTERNAL_APP_ID) return cached.modules.client;
        if (id === INTERNAL_BROWSER_APP_ID) {
          const discoveredExternal = discoverExternalComponents(resolvedRoot(), options.pagesDir ?? 'src/pages', [], config?.command === 'serve' ? { graph: cached.graph, sources: discoveredSources } : {});
          for (const descriptor of discoveredExternal) externalDescriptors.set(descriptor.id, descriptor);
          return browserEntryModule(
            path.relative(resolvedRoot(), path.resolve(resolvedRoot(), options.pagesDir ?? 'src/pages')),
            options.styles?.files ?? [],
            config?.command === 'serve',
            discoveredExternal,
            options.serviceWorkers ?? [],
            {
              devtools: config?.command === 'serve' && projectHasPackage(resolvedRoot(), '@vx-foundation/devtools'),
              icons: projectHasPackage(resolvedRoot(), '@vx-foundation/icons')
            }
          );
        }
        if (id === INTERNAL_SERVER_APP_ID || id === INTERNAL_EDGE_APP_ID) {
          const server = withServerIconSource(cached.modules.server, projectHasPackage(resolvedRoot(), '@vx-foundation/icons'));
          return id === INTERNAL_EDGE_APP_ID ? edgeEntryModule(server) : server;
        }
        if (id === INTERNAL_NODE_APP_ID) return nodeStandaloneEntryModule();
        if (id === INTERNAL_ENDPOINTS_ID) return cached.modules.endpoints;
        return `export default ${cached.modules.manifest};`;
      }
      if (!id.startsWith(INTERNAL_COMPONENT_PREFIX)) return null;
      const moduleId = id.slice(INTERNAL_COMPONENT_PREFIX.length);
      const failure = compileFailures.get(moduleId);
      if (failure) throw diagnosticError(failure);
      let cached = artifacts.get(moduleId);
      // A build compiles a component once, with the first page that uses it. Another page can ask
      // for it while that page is still storing what it compiled: wait for it instead of failing.
      while (!cached && storing.size > 0) {
        await Promise.allSettled([...storing]);
        cached = artifacts.get(moduleId);
      }
      if (!cached) throw new Error(`VX virtual component '${moduleId}' is not available in the current graph.`);
      return {
        code: componentCode(cached, loadOptions?.ssr === true),
        map: null,
        ...(config?.command === 'serve' ? { meta: visualSourceMeta(cached.artifact) } : {})
      };
    },

    async transform(_code, id, transformOptions) {
      if (!id.endsWith('.vx')) return null;
      const root = resolvedRoot();
      const normalizedId = id.replace(/\\/g, '/');
      const existingComponentId = sourceToComponentId.get(normalizedId) ?? sourceToComponentId.get(id);
      if (existingComponentId) {
        // After a failed edit the cached code is the previous version: compile again instead of serving it.
        const cachedEntry = compileFailures.has(existingComponentId) ? undefined : artifacts.get(existingComponentId);
        if (cachedEntry) {
          return {
            code: componentCode(cachedEntry, transformOptions?.ssr === true),
            map: null,
            ...(config?.command === 'serve' ? { meta: visualSourceMeta(cachedEntry.artifact) } : {})
          };
        }
      }

      const designSystem = await synchronizeDesignSystem();
      const building = config?.command === 'build';
      const result = compileComponentProject(id, {
        rootDir: root,
        // The same type check runs while developing and when building, so both report the same errors.
        tsCheck: true,
        hot: config?.command === 'serve',
        ...(building ? { checkedModules: compiledInBuild, sourceCache: sourcesOfBuild } : {}),
        ...(options.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints } : {}),
        ...(designSystem ? { designSystem } : {}),
        ...(options.frameworkVersion ? { frameworkVersion: options.frameworkVersion } : {}),
        ...(options.maxModules !== undefined ? { maxModules: options.maxModules } : {}),
        ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
        ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {})
      });
      publishDevelopmentDiagnostics(result.diagnostics, id);
      throwFirstDiagnostic(result.diagnostics);

      for (const artifact of result.artifacts.values()) outputFileToComponentId.set(artifact.outputFileName, artifact.id);
      const rewrite = (code: string): string => building
        ? rewriteArtifactImportsBy(code, (outputFileName) => outputFileToComponentId.get(outputFileName))
        : rewriteArtifactImports(code, result.artifacts);
      const store = async (): Promise<void> => { for (const artifact of result.artifacts.values()) {
        compileFailures.delete(artifact.id);
        if (fs.existsSync(artifact.filePath)) this?.addWatchFile?.(artifact.filePath);
        for (const descriptor of artifact.externalImports ?? []) { externalDescriptors.set(descriptor.id, descriptor); this?.addWatchFile?.(descriptor.resolvedPath); }
        const normalized = await transformArtifactCode(root, artifact, 'client', rewrite(artifact.clientCode));
        const normalizedServer = await transformArtifactCode(root, artifact, 'server', rewrite(artifact.serverCode));
        const source = artifactSource(artifact);
        requireOptionalPackages(resolvedRoot(), artifact);
        artifacts.set(artifact.id, { artifact, clientCode: normalized, serverCode: normalizedServer, signature: createHMRSignature(source, artifact.contract) });
        sourceToComponentId.set(artifact.filePath, artifact.id);
        sourceToComponentId.set(artifact.filePath.replace(/\\/g, '/'), artifact.id);
        sourceToEntryPath.set(artifact.filePath, id);
        sourceToEntryPath.set(artifact.filePath.replace(/\\/g, '/'), id.replace(/\\/g, '/'));
      } };
      const pending = store();
      storing.add(pending);
      try { await pending; } finally { storing.delete(pending); }

      const entry = artifacts.get(result.entryId);
      if (!entry) throw new Error(`VX compiler did not emit entry component '${id}'.`);
      return {
        code: componentCode(entry, transformOptions?.ssr === true),
        map: null,
        ...(config?.command === 'serve' ? { meta: visualSourceMeta(entry.artifact) } : {})
      };
    },

    async handleHotUpdate(context) {
      forgetDiscoveredSource(context.file);
      publishDevelopmentEvent('build', 'update', 'build:hmr', { message: `Compiling ${developmentPath(context.file)}…`, file: developmentPath(context.file) });
      publishDevelopmentEvent('diagnostic', 'snapshot', 'diagnostics:clear', { clear: true });
      // The watcher reports the path with forward slashes and as the project was opened; the descriptor holds
      // it as the compiler resolved it, with the separators of the system. Both are compared the same way.
      const savedPath = realSourcePath(context.file).replace(/\\/g, '/');
      const externalDescriptor = [...externalDescriptors.values()].find((descriptor) => realSourcePath(descriptor.resolvedPath).replace(/\\/g, '/') === savedPath);
      if (externalDescriptor) {
        publishDevelopmentEvent('island', 'update', externalDescriptor.id, {
          external: true,
          framework: externalDescriptor.framework,
          source: developmentPath(externalDescriptor.resolvedPath),
          status: 'hmr-native-toolchain'
        });
        publishDevelopmentEvent('hmr', 'update', `hmr:${developmentPath(context.file)}`, {
          file: developmentPath(context.file),
          framework: externalDescriptor.framework,
          owner: 'native-toolchain'
        });
        publishDevelopmentEvent('build', 'snapshot', 'build:hmr', { message: 'Ready', file: developmentPath(context.file), owner: 'native-toolchain' });
        return undefined;
      }
      const designSystem = await synchronizeDesignSystem();
      const affected = [];
      const normalizedFile = context.file.replace(/\\/g, '/');
      // Components are recorded by real path; the watcher reports the path as the project was opened,
      // which differs when a folder above it is a symbolic link (the temporary folder on macOS, a linked workspace).
      const realFile = realSourcePath(context.file);
      const componentId = sourceToComponentId.get(normalizedFile) ?? sourceToComponentId.get(context.file) ?? sourceToComponentId.get(realFile);
      const entryPath = sourceToEntryPath.get(normalizedFile) ?? sourceToEntryPath.get(context.file) ?? sourceToEntryPath.get(realFile);

      // Only invalidate the full application router graph if a route file was newly added or removed.
      // If the file is an already-known component, only invalidate its own component module and styles!
      if (!componentId && (application?.files.has(context.file) || application?.files.has(normalizedFile) || application?.files.has(realFile) || isInsidePages(context.file))) {
        application = undefined;
        for (const virtualId of [INTERNAL_APP_ID, INTERNAL_BROWSER_APP_ID, INTERNAL_SERVER_APP_ID, INTERNAL_EDGE_APP_ID, INTERNAL_NODE_APP_ID, INTERNAL_ENDPOINTS_ID, INTERNAL_MANIFEST_ID, INTERNAL_FOUNDATION_STYLES_ID, INTERNAL_DEV_STYLES_ID]) {
          const module = context.server.moduleGraph.getModuleById(virtualId);
          if (module) {
            context.server.moduleGraph.invalidateModule(module);
            affected.push(module);
          }
        }
        context.server.ws.send({ type: 'full-reload', path: '*' });
      }
      if (componentId && entryPath) {
        const previous = artifacts.get(componentId);
        const nextBuild = compileComponentProject(entryPath, {
          rootDir: resolvedRoot(),
          tsCheck: true,
          hot: config?.command === 'serve',
          ...(options.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints } : {}),
          ...(designSystem ? { designSystem } : {}),
          ...(options.frameworkVersion ? { frameworkVersion: options.frameworkVersion } : {}),
          ...(options.maxModules !== undefined ? { maxModules: options.maxModules } : {}),
          ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
          ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {})
        });
        const compileError = nextBuild.diagnostics.find((diagnostic) => diagnostic.severity === 'error');
        publishDevelopmentDiagnostics(nextBuild.diagnostics, context.file);
        if (compileError) {
          // Keep the previous code out of reach: a reload must show this error, not the old screen.
          compileFailures.set(componentId, compileError);
          for (const module of [
            ...(context.server.moduleGraph.getModulesByFile(context.file) ?? []),
            context.server.moduleGraph.getModuleById(`${INTERNAL_COMPONENT_PREFIX}${componentId}`)
          ]) {
            if (module) context.server.moduleGraph.invalidateModule(module);
          }
          const failure = diagnosticError(compileError);
          publishDevelopmentEvent('hmr', 'error', `hmr:${developmentPath(context.file)}`, { file: developmentPath(context.file), compatible: false, preserveState: false, reasons: [failure.message] });
          context.server.ws.send({
            type: 'error',
            err: { message: failure.message, stack: '', id: context.file, plugin: 'vx', ...(failure.loc ? { loc: failure.loc } : {}) }
          });
          return [];
        }
        // A module that failed is loaded again once it compiles, even when its code is back to what it was:
        // that is what takes the error off the screen.
        const recovered = [...nextBuild.artifacts.keys()].filter((artifactId) => compileFailures.delete(artifactId));
        const nextArtifact = nextBuild.artifacts.get(componentId);
        const nextSource = nextArtifact ? artifactSource(nextArtifact) : undefined;
        const compatibility = previous && nextArtifact && nextSource
          ? compareHMRSignatures(previous.signature, createHMRSignature(nextSource, nextArtifact.contract))
          : undefined;
        context.server.ws.send({
          type: 'custom',
          event: 'vx:hmr-contract',
          data: {
            file: context.file,
            compatible: compatibility?.compatible ?? false,
            preserveState: compatibility?.preserveState ?? false,
            reasons: compatibility?.reasons ?? ['The updated component could not be compiled safely.']
          }
        });
        if (!compatibility?.compatible) {
          publishDevelopmentEvent('hmr', 'error', `hmr:${developmentPath(context.file)}`, { file: developmentPath(context.file), compatible: false, preserveState: false, reasons: compatibility?.reasons ?? [] });
          publishDevelopmentEvent('build', 'snapshot', 'build:hmr', { message: 'Full reload required', file: developmentPath(context.file) });
          context.server.ws.send({ type: 'full-reload', path: '*' });
          return [];
        }
        // The project of the page was compiled again, but only the modules whose code changed are
        // updated: the others keep running as they are.
        const changed = new Set<string>(recovered);
        for (const artifact of nextBuild.artifacts.values()) {
          for (const descriptor of artifact.externalImports ?? []) externalDescriptors.set(descriptor.id, descriptor);
          const source = artifactSource(artifact);
          const before = artifacts.get(artifact.id);
          outputFileToComponentId.set(artifact.outputFileName, artifact.id);
          const clientCode = await transformArtifactCode(resolvedRoot(), artifact, 'client', rewriteArtifactImports(artifact.clientCode, nextBuild.artifacts));
          const serverCode = await transformArtifactCode(resolvedRoot(), artifact, 'server', rewriteArtifactImports(artifact.serverCode, nextBuild.artifacts));
          if (!before || before.clientCode !== clientCode || before.serverCode !== serverCode || before.artifact.cssText !== artifact.cssText) changed.add(artifact.id);
          requireOptionalPackages(resolvedRoot(), artifact);
          artifacts.set(artifact.id, { artifact, clientCode, serverCode, signature: createHMRSignature(source, artifact.contract) });
          sourceToComponentId.set(artifact.filePath, artifact.id);
          sourceToComponentId.set(artifact.filePath.replace(/\\/g, '/'), artifact.id);
          sourceToEntryPath.set(artifact.filePath, entryPath);
          sourceToEntryPath.set(artifact.filePath.replace(/\\/g, '/'), entryPath.replace(/\\/g, '/'));
          if (!changed.has(artifact.id)) continue;
          for (const module of [
            context.server.moduleGraph.getModuleById(`${INTERNAL_COMPONENT_PREFIX}${artifact.id}`),
            ...(context.server.moduleGraph.getModulesByFile(artifact.filePath) ?? []),
            ...(context.server.moduleGraph.getModulesByFile(artifact.filePath.replace(/\\/g, '/')) ?? [])
          ]) {
            if (!module || affected.includes(module)) continue;
            context.server.moduleGraph.invalidateModule(module);
            affected.push(module);
          }
        }
        const devStyles = context.server.moduleGraph.getModuleById(INTERNAL_DEV_STYLES_ID);
        if (devStyles && !affected.includes(devStyles)) {
          context.server.moduleGraph.invalidateModule(devStyles);
          affected.push(devStyles);
        }
        const serverApp = context.server.moduleGraph.getModuleById(INTERNAL_SERVER_APP_ID);
        if (serverApp && !affected.includes(serverApp)) {
          context.server.moduleGraph.invalidateModule(serverApp);
        }
      }
      publishDevelopmentEvent('build', 'snapshot', 'build:hmr', { message: 'Ready', file: developmentPath(context.file), affectedModules: affected.length });
      return affected.length > 0 ? affected : undefined;
    }
  };

  function publishDevelopmentEvent(category: string, type: string, id: string, payload: unknown): void {
    developmentServer?.ws.send({ type: 'custom', event: 'vx:devtools-event', data: { category, type, id, payload } });
  }

  function publishDevelopmentDiagnostics(diagnostics: readonly Diagnostic[], fallbackFile: string): void {
    const relevant = diagnostics.filter((diagnostic) => diagnostic.severity === 'error' || diagnostic.severity === 'warning');
    for (const diagnostic of relevant) {
      publishDevelopmentEvent('diagnostic', diagnostic.severity === 'error' ? 'error' : 'update', `${diagnostic.code}:${diagnostic.span.start.offset}`, {
        severity: diagnostic.severity,
        code: diagnostic.code,
        message: diagnostic.message,
        file: developmentPath(diagnostic.span.filePath || fallbackFile),
        line: diagnostic.span.start.line,
        column: diagnostic.span.start.column,
        ...(diagnostic.suggestion ? { suggestion: diagnostic.suggestion } : {}),
        ...(diagnostic.notes?.length ? { notes: [...diagnostic.notes] } : {}),
        ...(diagnostic.code.startsWith('VX_EXTERNAL_') ? { scope: 'external-framework' } : {})
      });
    }
  }

  async function createDevelopmentManifest(): Promise<Record<string, unknown>> {
    const cache = ensureApplication();
    const entryPaths = new Set<string>();
    for (const route of cache.graph.routes) {
      if (route.pagePath) entryPaths.add(route.pagePath);
      for (const file of route.layoutPaths) entryPaths.add(file);
      for (const slot of route.slots ?? []) {
        if (slot.pagePath) entryPaths.add(slot.pagePath);
        if (slot.defaultPath) entryPaths.add(slot.defaultPath);
      }
      for (const interception of route.interceptions ?? []) {
        entryPaths.add(interception.pagePath);
      }
      if (route.boundaries.loading) entryPaths.add(route.boundaries.loading);
      if (route.boundaries.error) entryPaths.add(route.boundaries.error);
      if (route.boundaries.notFound) entryPaths.add(route.boundaries.notFound);
    }
    const designSystem = await synchronizeDesignSystem();
    // One pass over every route: a component shared by many pages is compiled with the first page that
    // reaches it, and a component that is already stored is not compiled again.
    const compiled = new Set([...artifacts.values()].map((cached) => cached.artifact.filePath.replace(/\\/g, '/')));
    const sourceCache = createComponentSourceCache();
    for (const entryPath of [...entryPaths].sort()) {
      if (sourceToComponentId.has(entryPath)) continue;
      const result = compileComponentProject(entryPath, {
        rootDir: resolvedRoot(),
        tsCheck: true,
        hot: config?.command === 'serve',
        checkedModules: compiled,
        sourceCache,
        ...(options.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints } : {}),
        ...(designSystem ? { designSystem } : {}),
        ...(options.frameworkVersion ? { frameworkVersion: options.frameworkVersion } : {}),
        ...(options.maxModules !== undefined ? { maxModules: options.maxModules } : {}),
        ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
        ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {})
      });
      publishDevelopmentDiagnostics(result.diagnostics, entryPath);
      if (result.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) continue;
      await storeBuildArtifacts(entryPath, result.artifacts);
    }
    return buildDevelopmentManifestPayload(
      resolvedRoot(),
      options.frameworkVersion,
      cache.graph,
      artifacts,
      externalDescriptors,
      developmentPath
    );
  }

  function developmentPath(filePath: string): string {
    const relative = path.relative(resolvedRoot(), path.resolve(filePath)).replaceAll('\\', '/');
    return relative && !relative.startsWith('../') ? relative : path.basename(filePath);
  }

  async function synchronizeDesignSystem(): Promise<VisualDesignSystem | undefined> {
    const next = currentDesignSystem(options);
    if (next === activeDesignSystem) return next;

    activeDesignSystem = next;
    application = undefined;

    const entryPaths = [...new Set(sourceToEntryPath.values())].sort();
    artifacts.clear();
    sourceToComponentId.clear();
    compiledInBuild.clear();
    outputFileToComponentId.clear();
    sourceToEntryPath.clear();
    externalDescriptors.clear();

    for (const entryPath of entryPaths) {
      const result = compileComponentProject(entryPath, {
        rootDir: resolvedRoot(),
        tsCheck: true,
        hot: config?.command === 'serve',
        ...(options.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints } : {}),
        ...(next ? { designSystem: next } : {}),
        ...(options.frameworkVersion ? { frameworkVersion: options.frameworkVersion } : {}),
        ...(options.maxModules !== undefined ? { maxModules: options.maxModules } : {}),
        ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
        ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {})
      });
      throwFirstDiagnostic(result.diagnostics);
      await storeBuildArtifacts(entryPath, result.artifacts);
    }

    return next;
  }

  async function storeBuildArtifacts(entryPath: string, buildArtifacts: ReadonlyMap<string, ComponentArtifact>): Promise<void> {
    // The graph of one compilation may leave out components that were stored before: importers find them by output file name.
    for (const artifact of buildArtifacts.values()) outputFileToComponentId.set(artifact.outputFileName, artifact.id);
    const rewrite = (code: string): string => rewriteArtifactImportsBy(code, (outputFileName) => outputFileToComponentId.get(outputFileName));
    for (const artifact of buildArtifacts.values()) {
      for (const descriptor of artifact.externalImports ?? []) externalDescriptors.set(descriptor.id, descriptor);
      const source = artifactSource(artifact);
      requireOptionalPackages(resolvedRoot(), artifact);
      artifacts.set(artifact.id, {
        artifact,
        clientCode: await transformArtifactCode(resolvedRoot(), artifact, 'client', rewrite(artifact.clientCode)),
        serverCode: await transformArtifactCode(resolvedRoot(), artifact, 'server', rewrite(artifact.serverCode)),
        signature: createHMRSignature(source, artifact.contract)
      });
      sourceToComponentId.set(artifact.filePath, artifact.id);
      sourceToComponentId.set(artifact.filePath.replace(/\\/g, '/'), artifact.id);
      sourceToEntryPath.set(artifact.filePath, entryPath);
      sourceToEntryPath.set(artifact.filePath.replace(/\\/g, '/'), entryPath.replace(/\\/g, '/'));
    }
  }

  function ensureApplication(): ApplicationCache {
    if (application) return application;
    const root = resolvedRoot();
    const pagesDir = path.resolve(root, options.pagesDir ?? 'src/pages');
    const appModuleFile = discoverServerAppModule(root);
    const serverConfigFile = discoverServerConfigModule(root);
    const middlewareFile = discoverEdgeMiddlewareModule(root);
    const graph: ApplicationGraph =
      !fs.existsSync(pagesDir) && (appModuleFile || serverConfigFile || middlewareFile)
        ? Object.freeze({ version: 1, rootDir: root, pagesDir, routes: [], endpoints: [], diagnostics: [] })
        : buildApplicationGraph({
            dir: pagesDir,
            rootDir: root,
            ...(options.maxRoutes !== undefined ? { maxRoutes: options.maxRoutes } : {}),
            ...(options.staticOutput ? { staticOutput: true } : {})
          });
    throwFirstRouteDiagnostic(graph);
    const baseModules = generateApplicationModules(graph, {
      ...(options.routeMiddlewares ? { globalMiddleware: options.routeMiddlewares } : {}),
      ...(options.seo ? { seo: options.seo } : {})
    });
    const files = collectRouteFiles(pagesDir);
    if (appModuleFile) files.add(appModuleFile);
    if (serverConfigFile) files.add(serverConfigFile);
    if (middlewareFile) files.add(middlewareFile);
    const modules: GeneratedApplicationModules = (appModuleFile || serverConfigFile || middlewareFile)
      ? {
          ...baseModules,
          server: augmentServerModuleWithPlatformConfig(baseModules.server, root, {
            ...(appModuleFile ? { appModuleFile } : {}),
            ...(serverConfigFile ? { serverConfigFile } : {}),
            ...(middlewareFile ? { middlewareFile } : {})
          })
        }
      : baseModules;
    application = { graph, modules, files };
    return application;
  }

  function resolvedRoot(): string {
    const root = options.root ?? config?.root;
    if (!root) throw new Error('VX Vite plugin requires a resolved project root.');
    return path.resolve(root);
  }

  function isInsidePages(filePath: string): boolean {
    const root = resolvedRoot();
    const resolvedFile = path.resolve(filePath);
    const pagesDir = path.resolve(root, options.pagesDir ?? 'src/pages');
    const relative = path.relative(pagesDir, resolvedFile);
    if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) return true;
    const serverDir = path.resolve(root, 'src/server');
    const serverRelative = path.relative(serverDir, resolvedFile);
    if (serverRelative === '' || (!serverRelative.startsWith('..') && !path.isAbsolute(serverRelative))) return true;
    for (const candidate of [...SERVER_APP_MODULE_CANDIDATES, ...SERVER_CONFIG_MODULE_CANDIDATES, ...EDGE_MIDDLEWARE_MODULE_CANDIDATES]) {
      if (path.resolve(root, candidate) === resolvedFile) return true;
    }
    return false;
  }

  async function transformArtifactCode(root: string, artifact: ComponentArtifact, target: 'client' | 'server', code: string): Promise<string> {
    const transformed = await runViewTransformers(root, options.viewTransformers ?? [], { code, id: artifact.id, filePath: artifact.filePath, target });
    // The server holds every icon; the browser receives the ones this view names, with its code.
    return target === 'client' ? `${await iconPrelude(root, artifact)}${transformed}` : transformed;
  }

  function componentCode(cached: CachedArtifact, ssr: boolean): string {
    if (ssr) return cached.serverCode;
    const styles = cached.artifact.cssText ? `\nimport ${JSON.stringify(stylePublicId(cached.artifact.id))};\n` : '';
    return `${cached.clientCode}${styles}${config?.command === 'serve' ? hotAcceptance(cached.clientCode) : ''}`;
  }

  /**
   * Dev server only. A saved component is replaced where it is used, so its module takes its own
   * updates. When that is not enough (the router owns the instance, or the new code failed), the
   * runtime leaves a request that the application entry answers by mounting the application again.
   * That does not go through `import.meta.hot.invalidate()`: Vite ignores it for virtual modules.
   */
  function hotAcceptance(clientCode: string): string {
    if (!clientCode.includes('export const __vxHot = ')) return '';
    return `\nif (import.meta.hot) {\n  import.meta.hot.accept();\n  __vxHot.replace();\n}\n`;
  }
}

/** The path with symbolic links resolved and forward slashes; the path itself when the file is gone. */
function realSourcePath(file: string): string {
  try { return fs.realpathSync(file).replace(/\\/g, '/'); } catch { return file.replace(/\\/g, '/'); }
}
