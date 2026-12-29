/**
 * Helper utilities, style emitters, DevTools manifest builder, and server
 * convention discovery for the VX Vite plugin.
 */
import * as fs from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ComponentArtifact,
  Diagnostic,
  ExternalComponentDescriptor,
  VisualDesignSystem
} from '@vx-foundation/types';
import type { HMRSignature } from '@vx-foundation/tooling/hmr';
import type { ApplicationGraph } from '@vx-foundation/router';
import { HOST_VX_VERSION, describeExternalFrameworkForDevtools } from './interop.js';
import type { VXPluginOptions } from './plugin.js';

export const PUBLIC_COMPONENT_PREFIX = 'virtual:vx-component/';
export const PUBLIC_STYLE_PREFIX = 'virtual:vx-style/';

export interface CachedArtifact {
  artifact: ComponentArtifact;
  clientCode: string;
  serverCode: string;
  signature: HMRSignature;
}

const resolveRequire = createRequire(import.meta.url);

/**
 * Vite identifies modules by forward-slash paths; a backslash path is a second identity for the same file on Windows,
 * which bundles the module (and its module-level state) twice.
 */
export function resolveFoundationSpecifier(specifier: string): string | null {
  const resolved = resolveFoundationSpecifierPath(specifier);
  return resolved !== null && path.isAbsolute(resolved) ? resolved.replaceAll('\\', '/') : resolved;
}

function resolveFoundationSpecifierPath(specifier: string): string | null {
  try {
    if (typeof import.meta.resolve === 'function') {
      const resolved = import.meta.resolve(specifier);
      if (resolved.startsWith('file:')) return fileURLToPath(resolved);
      return resolved;
    }
  } catch { /* fallback */ }
  try {
    return resolveRequire.resolve(specifier);
  } catch {
    const match = /^(@vx-foundation\/[^/]+)(?:\/(.+))?$/.exec(specifier);
    if (match) {
      const pkgName = match[1]!;
      const subpath = match[2];
      try {
        const pkgJson = resolveRequire.resolve(`${pkgName}/package.json`);
        const pkgDir = path.dirname(pkgJson);
        if (subpath) return path.resolve(pkgDir, 'dist', `${subpath}.js`);
        return path.resolve(pkgDir, 'dist', 'index.js');
      } catch { /* fallback */ }
    }
    return null;
  }
}

type DescribedComponent = Record<string, unknown> & { file: string };
const describedComponents = new WeakMap<(filePath: string) => string, WeakMap<ComponentArtifact, DescribedComponent>>();

function describeComponent(artifact: ComponentArtifact, developmentPath: (filePath: string) => string): DescribedComponent {
  return {
    id: artifact.id,
    name: artifact.contract.name,
    file: developmentPath(artifact.filePath),
    kind: artifact.contract.kind,
    interactive: artifact.render?.interactive ?? false,
    sourceBytes: safeFileSize(artifact.filePath),
    cssBytes: Buffer.byteLength(artifact.cssText ?? ''),
    dependencies: (artifact.render?.componentDependencies ?? []).map((dependency) =>
      dependency.startsWith('fragment:') ? dependency.slice('fragment:'.length) : dependency
    ),
    queries: (artifact.render?.queryDependencies ?? []).map((query) => ({ name: query.name, tags: [...query.tags] })),
    ...(artifact.render?.cache ? { cache: { ...artifact.render.cache, tags: [...artifact.render.cache.tags] } } : {}),
    sources: artifact.viewSourceMap.map((source) => ({
      id: source.id,
      kind: source.kind,
      source: {
        file: developmentPath(source.span.filePath),
        start: { line: source.span.start.line, column: source.span.start.column, offset: source.span.start.offset },
        end: { line: source.span.end.line, column: source.span.end.column, offset: source.span.end.offset }
      },
      generated: { ...source.generated }
    }))
  };
}

export function buildDevelopmentManifestPayload(
  root: string,
  frameworkVersion: string | undefined,
  graph: ApplicationGraph,
  artifacts: ReadonlyMap<string, CachedArtifact>,
  externalDescriptors: ReadonlyMap<string, ExternalComponentDescriptor>,
  developmentPath: (filePath: string) => string
): Record<string, unknown> {
  // The devtools ask for the manifest after every save. A component whose compiled artifact is the
  // same object as last time has the same entry, so only what was compiled again is described again.
  let described = describedComponents.get(developmentPath);
  if (!described) describedComponents.set(developmentPath, described = new WeakMap());
  const entries = described;
  const components: Array<Record<string, unknown> & { file: string }> = [...artifacts.values()].map(({ artifact }) => {
    const kept = entries.get(artifact);
    if (kept) return kept;
    const entry = describeComponent(artifact, developmentPath);
    entries.set(artifact, entry);
    return entry;
  });
  for (const descriptor of [...externalDescriptors.values()].sort((left, right) => left.resolvedPath.localeCompare(right.resolvedPath))) {
    components.push({
      id: descriptor.id,
      name: path.basename(descriptor.resolvedPath, path.extname(descriptor.resolvedPath)),
      file: developmentPath(descriptor.resolvedPath),
      kind: 'interop',
      interactive: true,
      sourceBytes: safeFileSize(descriptor.resolvedPath),
      cssBytes: 0,
      dependencies: [],
      queries: [],
      sources: [],
      external: { framework: descriptor.framework, owner: 'native-toolchain' }
    });
  }
  components.sort((left, right) => left.file.localeCompare(right.file));
  const routes = graph.routes.map((route) => ({
    id: route.id,
    ...(route.name ? { name: route.name } : {}),
    path: route.path,
    segments: route.segments,
    parameters: route.parameters,
    ...(route.policy.navigation ? { policy: { navigation: { caseSensitive: route.policy.navigation.caseSensitive } } } : {}),
    ...(route.pagePath ? { page: developmentPath(route.pagePath) } : {}),
    layouts: route.layoutPaths.map(developmentPath),
    ...(route.boundaries.loading ? { loading: developmentPath(route.boundaries.loading) } : {}),
    ...(route.boundaries.error ? { error: developmentPath(route.boundaries.error) } : {}),
    ...(route.boundaries.notFound ? { notFound: developmentPath(route.boundaries.notFound) } : {}),
    render: route.policy.render,
    hydration: route.policy.hydration,
    streaming: route.policy.streaming,
    preload: route.policy.preload,
    generation: route.policy.generation.mode,
    ...(route.policy.generation.revalidateSeconds !== undefined
      ? { revalidateSeconds: route.policy.generation.revalidateSeconds }
      : {}),
    ...(route.slots?.length
      ? {
          slots: route.slots.map((slot) => ({
            name: slot.name,
            ...(slot.pagePath ? { page: developmentPath(slot.pagePath) } : {}),
            ...(slot.defaultPath ? { defaultPage: developmentPath(slot.defaultPath) } : {}),
            layoutIndex: slot.layoutIndex
          }))
        }
      : {}),
    ...(route.interceptions?.length
      ? {
          interceptions: route.interceptions.map((interception) => ({
            convention: interception.convention,
            targetPath: interception.targetPath,
            page: developmentPath(interception.pagePath),
            ...(interception.slotName ? { slotName: interception.slotName } : {}),
            layoutIndex: interception.layoutIndex
          }))
        }
      : {}),
    ...(route.policy.cache ? { cache: { strategy: route.policy.cache.strategy, scope: route.policy.cache.scope, tags: [...route.policy.cache.tags], vary: [...route.policy.cache.vary] } } : {}),
    queries: route.queries.map((query) => ({ name: query.name, side: query.side, module: developmentPath(query.modulePath) })),
    actions: route.actions.map((action) => ({ name: action.name, side: action.side, module: developmentPath(action.modulePath) })),
    metadata: route.policy.metadata
  }));
  const middlewareFile = discoverEdgeMiddlewareModule(root);
  return {
    version: 1,
    generatedAt: Date.now(),
    applicationId: `vx:${createHash('sha256').update(root).digest('hex').slice(0, 12)}`,
    edgeMiddleware: middlewareFile
      ? { configured: true, file: developmentPath(middlewareFile) }
      : { configured: false },
    externalFramework: describeExternalFrameworkForDevtools(root, frameworkVersion ?? HOST_VX_VERSION),
    components,
    routes
  };
}

/**
 * Whether the project itself can load a package. Optional packages are found from the project,
 * not from the framework: the framework does not depend on them. The folders are walked the way
 * the bundler resolves an import written in the project, so the answer does not depend on
 * `NODE_PATH`, which a package manager fills with packages the project never asked for.
 */
export function projectHasPackage(root: string, packageName: string): boolean {
  for (let directory = path.resolve(root); ; directory = path.dirname(directory)) {
    if (fs.existsSync(path.join(directory, 'node_modules', packageName, 'package.json'))) return true;
    if (path.dirname(directory) === directory) return false;
  }
}

/**
 * Gives the server application the icon renderer of the package the project installed. Server
 * rendering answers at once, so every icon set is loaded here; the browser loads them on demand.
 */
export function withServerIconSource(serverCode: string, iconsInstalled: boolean): string {
  if (!iconsInstalled) return serverCode;
  return [
    `import { setIconSource as __vxSetIconSource } from '@vx-foundation/runtime/server';`,
    `import { renderIconByName as __vxRenderIcon } from '@vx-foundation/icons/register';`,
    `__vxSetIconSource({ render: __vxRenderIcon });`,
    serverCode
  ].join('\n');
}

/**
 * Stops with the name of the package to install when a file needs an optional package the
 * project does not have. Without this the page would be built and shown with the feature missing.
 */
export function requireOptionalPackages(root: string, artifact: ComponentArtifact): void {
  for (const packageName of artifact.optionalPackages ?? []) {
    if (projectHasPackage(root, packageName)) continue;
    const shortName = packageName.replace('@vx-foundation/', '');
    throw new Error(`VX_OPTIONAL_PACKAGE_REQUIRED: ${path.relative(root, artifact.filePath).replaceAll('\\', '/')} shows an icon by name, and the project does not have ${packageName}. Run 'vx add ${shortName}'.`);
  }
}

export function safeFileSize(filePath: string): number {
  try { return fs.statSync(filePath).size; } catch { return 0; }
}

export function stylePublicId(moduleId: string): string {
  return `${PUBLIC_STYLE_PREFIX}${encodeURIComponent(moduleId)}.css`;
}

export function decodeStyleModuleId(value: string): string {
  if (!value.endsWith('.css')) throw new TypeError(`Invalid VX virtual style id '${value}'.`);
  return decodeURIComponent(value.slice(0, -'.css'.length));
}

export function foundationStylesheet(): string {
  return [
    ':root { font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #ffffff; font-synthesis: none; text-rendering: optimizeLegibility; }',
    '*, *::before, *::after { box-sizing: border-box; }',
    'html { min-width: 320px; min-height: 100%; background: #ffffff; overflow-x: hidden; }',
    'body { margin: 0; min-width: 320px; min-height: 100%; background: inherit; color: inherit; overflow-x: clip; }',
    '#vx-app { min-height: 100dvh; }',
    '#vx-app { overflow-x: clip; }',
    'h1, h2, h3, h4, h5, h6, p, figure, blockquote, dl, dd { margin: 0; }',
    'ul, ol { margin: 0; padding: 0; }',
    ':where(a) { color: inherit; }',
    ':where(button, input, textarea, select) { font: inherit; color: inherit; }',
    '@keyframes vx-spin { to { transform: rotate(360deg); } }',
    '@keyframes vx-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }',
    'img, svg, video, canvas { display: block; max-width: 100%; }',
    '.vx-icon { display: inline-block; overflow: visible; box-sizing: content-box; vertical-align: middle; }',
    '[data-icon] { display: inline-flex; align-items: center; justify-content: center; line-height: 1; flex-shrink: 0; vertical-align: middle; }',
    '[data-icon] > svg.vx-icon { display: block; vertical-align: middle; margin: auto; }',
    // The drawing always fills the icon box: the box (the Icon size) is the single source of the size,
    // so an icon never overflows it and stays centred next to text.
    ':where([data-icon]:not([data-vx-btn-icon]):not(svg)) { width: 1.5rem; height: 1.5rem; }',
    '[data-icon]:not([data-vx-btn-icon]) > svg.vx-icon { width: 100%; height: 100%; max-width: none; }',
    'img[data-vx-image-placeholder="blur"][data-vx-image-status="loading"] { background-image: var(--vx-image-placeholder-image); background-size: cover; background-position: center; filter: blur(12px); }',
    'img[data-vx-image-placeholder="blur"] { transition: filter 160ms ease-out; }'
  ].join('\n');
}

export function devStylesheet(artifacts: ReadonlyMap<string, CachedArtifact>): string {
  return [...artifacts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, cached]) => cached.artifact.cssText?.trim() ?? '')
    .filter(Boolean)
    .join('\n');
}

export function collectRouteFiles(directory: string): Set<string> {
  const files = new Set<string>();
  if (!fs.existsSync(directory)) return files;
  const stack = [directory];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(fullPath);
      else if (entry.isFile()) files.add(fullPath);
    }
  }
  return files;
}

export function visualSourceMeta(artifact: ComponentArtifact): Record<string, unknown> {
  return { vx: { sourceFile: artifact.filePath, viewSourceMap: artifact.viewSourceMap } };
}

export function rewriteArtifactImports(code: string, graph: ReadonlyMap<string, ComponentArtifact>): string {
  let output = code;
  for (const artifact of graph.values()) {
    const relativeSpecifier = `./${artifact.outputFileName}`;
    const virtualSpecifier = `${PUBLIC_COMPONENT_PREFIX}${artifact.id}`;
    output = output.replaceAll(JSON.stringify(relativeSpecifier), JSON.stringify(virtualSpecifier));
  }
  return output;
}

/**
 * The same rewrite for a build, where a component compiled for an earlier page is not compiled
 * again: the importer finds it by its output file name instead of in the graph of one compilation.
 */
export function rewriteArtifactImportsBy(code: string, componentId: (outputFileName: string) => string | undefined): string {
  return code.replace(/"\.\/([^"\\\n]+)"/g, (match, outputFileName: string) => {
    const id = componentId(outputFileName);
    return id === undefined ? match : JSON.stringify(`${PUBLIC_COMPONENT_PREFIX}${id}`);
  });
}

export function throwFirstRouteDiagnostic(graph: ApplicationGraph): void {
  const first = graph.diagnostics.find((diagnostic) => diagnostic.severity === 'error');
  if (!first) return;
  const details = [
    ...(first.suggestion ? [`Correction: ${first.suggestion}`] : [])
  ];
  const error = new Error(`[${first.code}] ${first.message}${details.length ? `\n${details.join('\n')}` : ''}`);
  const enriched = error as Error & { loc?: { file: string; line: number; column: number }; diagnostic?: Diagnostic };
  enriched.diagnostic = {
    code: first.code,
    severity: first.severity,
    message: first.message,
    span: { filePath: first.filePath, start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 1, offset: 0 } },
    ...(first.suggestion ? { suggestion: first.suggestion } : {})
  };
  enriched.loc = {
    file: first.filePath,
    line: 1,
    column: 1
  };
  throw error;
}

export function currentDesignSystem(options: VXPluginOptions): VisualDesignSystem | undefined {
  return typeof options.designSystem === 'function' ? options.designSystem() : options.designSystem;
}

export function verifyDesignAssetSri(bytes: Uint8Array, integrity: string, label: string): void {
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/u.exec(integrity);
  if (!match) throw new Error(`VX design-system asset '${label}' has invalid integrity metadata.`);
  const expected = Buffer.from(match[2]!, 'base64');
  const actual = createHash(match[1]!).update(bytes).digest();
  if (expected.byteLength !== actual.byteLength || !timingSafeEqual(expected, actual)) {
    throw new Error(`VX design-system asset '${label}' failed integrity verification.`);
  }
}

export const SERVER_APP_MODULE_CANDIDATES = [
  'src/server/app.module.ts',
  'src/server/app.module.js',
  'src/server/app.module.mjs',
  'src/app.module.ts',
  'src/app.module.js',
  'src/app.module.mjs'
] as const;

export const SERVER_CONFIG_MODULE_CANDIDATES = [
  'src/server.ts',
  'src/server.js',
  'src/server.mjs',
  'src/server/index.ts',
  'src/server/index.js',
  'src/server/index.mjs'
] as const;

export const EDGE_MIDDLEWARE_MODULE_CANDIDATES = [
  'src/middleware.ts',
  'src/middleware.js',
  'src/middleware.mjs',
  'src/server/middleware.ts',
  'src/server/middleware.js',
  'src/server/middleware.mjs'
] as const;

export function discoverServerAppModule(rootDir: string): string | null {
  for (const relativeCandidate of SERVER_APP_MODULE_CANDIDATES) {
    const candidatePath = path.resolve(rootDir, relativeCandidate);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      return candidatePath;
    }
  }
  return null;
}

export function discoverServerConfigModule(rootDir: string): string | null {
  for (const relativeCandidate of SERVER_CONFIG_MODULE_CANDIDATES) {
    const candidatePath = path.resolve(rootDir, relativeCandidate);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      return candidatePath;
    }
  }
  return null;
}

export function discoverEdgeMiddlewareModule(rootDir: string): string | null {
  for (const relativeCandidate of EDGE_MIDDLEWARE_MODULE_CANDIDATES) {
    const candidatePath = path.resolve(rootDir, relativeCandidate);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      return candidatePath;
    }
  }
  return null;
}

function toRootSpecifier(rootDir: string, targetFile: string): string {
  const relative = path.relative(rootDir, targetFile).split(path.sep).join('/');
  return relative.startsWith('/') ? relative : `/${relative}`;
}

export function augmentServerModuleWithPlatformConfig(
  serverCode: string,
  rootDir: string,
  discovered: {
    readonly appModuleFile?: string;
    readonly serverConfigFile?: string;
    readonly middlewareFile?: string;
  }
): string {
  const imports = [`import { createServerApplication } from '@vx-foundation/server';`];
  // Every export of these files is optional. They are read from a plain copy of the module, where a
  // missing one is `undefined`: read from the namespace, the bundler reports it as an export that
  // does not exist, and a new project showed that warning on its first build.
  const optionalExports: string[] = [];
  if (discovered.appModuleFile) {
    imports.push(`import * as __vxAppModule from ${JSON.stringify(toRootSpecifier(rootDir, discovered.appModuleFile))};`);
    optionalExports.push(`const __vxAppExports = { ...__vxAppModule };`);
  }
  if (discovered.serverConfigFile) {
    imports.push(`import * as __vxServerConfigModule from ${JSON.stringify(toRootSpecifier(rootDir, discovered.serverConfigFile))};`);
    optionalExports.push(`const __vxServerConfigExports = { ...__vxServerConfigModule };`);
  }
  if (discovered.middlewareFile) {
    imports.push(`import * as __vxEdgeMiddlewareModule from ${JSON.stringify(toRootSpecifier(rootDir, discovered.middlewareFile))};`);
    optionalExports.push(`const __vxEdgeMiddlewareExports = { ...__vxEdgeMiddlewareModule };`);
  }
  const configExpr = discovered.serverConfigFile
    ? `(__vxServerConfigExports.serverConfig ?? __vxServerConfigExports.default ?? {})`
    : `{}`;
  const moduleExpr = discovered.appModuleFile
    ? `(__resolvedConfig.module ?? __vxAppExports.AppModule ?? __vxAppExports.default)`
    : `__resolvedConfig.module`;
  const openApiExpr = discovered.appModuleFile
    ? `(__resolvedConfig.openapi ?? __vxAppExports.openapi ?? (__resolvedModule ? true : undefined))`
    : `__resolvedConfig.openapi`;
  const middlewareExpr = discovered.middlewareFile
    ? `(__resolvedConfig.middleware ?? ((__vxEdgeMiddlewareExports.middleware ?? __vxEdgeMiddlewareExports.default) ? { handler: __vxEdgeMiddlewareExports.middleware ?? __vxEdgeMiddlewareExports.default, ...(__vxEdgeMiddlewareExports.config ? { config: __vxEdgeMiddlewareExports.config } : {}) } : undefined))`
    : `__resolvedConfig.middleware`;

  return serverCode
    .replace(
      `import { createServerApplication } from '@vx-foundation/router/server';`,
      [...imports, ...optionalExports].join('\n')
    )
    .replace(
      `return createServerApplication({ routes, endpoints, seo, ...options });`,
      `const __resolvedConfig = ${configExpr};\n  const __resolvedModule = ${moduleExpr};\n  const __resolvedOpenApi = ${openApiExpr};\n  const __resolvedMiddleware = ${middlewareExpr};\n  return createServerApplication({ routes, endpoints, seo, ...__resolvedConfig, ...(__resolvedModule ? { module: __resolvedModule } : {}), ...(__resolvedOpenApi !== undefined ? { openapi: __resolvedOpenApi } : {}), ...(__resolvedMiddleware ? { middleware: __resolvedMiddleware } : {}), ...options });`
    );
}
