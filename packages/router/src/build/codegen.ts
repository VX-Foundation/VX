interface NodePath {
  relative?: (from: string, to: string) => string;
  posix?: {
    relative?: (from: string, to: string) => string;
  };
}

function getNodePath(): NodePath | null {
  try {
    if (typeof process !== 'undefined' && process.versions?.node) {
      if (typeof process.getBuiltinModule === 'function') {
        const pathMod = process.getBuiltinModule('node:path');
        if (pathMod) return pathMod as unknown as NodePath;
      }
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

const path = {
  relative: (from: string, to: string) => {
    const np = getNodePath();
    if (np?.posix?.relative) return np.posix.relative(from, to);
    if (np?.relative) return np.relative(from, to);
    const f = from.replace(/\/$/, '');
    if (to.startsWith(`${f}/`)) return to.slice(f.length + 1);
    return to;
  },
  sep: '/'
};
import type { ApplicationGraph, EndpointRecord, RouteRecord } from '../types.js';
import type { SEOConfig } from '@vx-foundation/types';

export interface GeneratedApplicationModules {
  client: string;
  endpoints: string;
  server: string;
  manifest: string;
}

export interface GenerateApplicationModulesOptions {
  /** Plugin-provided middleware modules applied before file-system middleware. */
  globalMiddleware?: readonly string[];
  /** Application-wide first-party SEO policy embedded into client and server entries. */
  seo?: SEOConfig;
}

export function generateApplicationModules(graph: ApplicationGraph, options: GenerateApplicationModulesOptions = {}): GeneratedApplicationModules {
  const globalMiddleware = (options.globalMiddleware ?? []).map(operationImport);
  const seo = JSON.stringify(options.seo ?? {});
  const clientRoutes = graph.routes.map((route) => emitRuntimeRoute(route, graph.rootDir, globalMiddleware)).join(',\n');
  const endpoints = graph.endpoints.map((endpoint) => emitRuntimeEndpoint(endpoint, graph.rootDir, globalMiddleware)).join(',\n');
  const client = [
    `import { createApplicationRouter, createRouteCatalog } from '@vx-foundation/router';`,
    `export const seo = Object.freeze(${seo});`,
    `export const routes = Object.freeze([${clientRoutes}]);`,
    `export const routeById = Object.freeze(Object.fromEntries(routes.map((route) => [route.id, route])));`,
    `export const routeCatalog = createRouteCatalog(routes);`,
    `export const route = routeCatalog.byName;`,
    `export function createVXApplication(root, options = {}) {`,
    `  return createApplicationRouter({ root, routes, seo, ...options });`,
    `}`,
    `export default async function mountVXApplication(root, options = {}) {`,
    `  const router = createVXApplication(root, options);`,
    `  await router.start();`,
    `  return () => router.dispose();`,
    `}`
  ].join('\n');
  const endpointModule = [
    `export const endpoints = Object.freeze([${endpoints}]);`,
    `export const endpointById = Object.freeze(Object.fromEntries(endpoints.map((endpoint) => [endpoint.id, endpoint])));`
  ].join('\n');
  const server = [
    `import { createServerApplication } from '@vx-foundation/router/server';`,
    `export const seo = Object.freeze(${seo});`,
    `export const routes = Object.freeze([${clientRoutes}]);`,
    `export const endpoints = Object.freeze([${endpoints}]);`,
    `export function createVXServerApplication(options = {}) {`,
    `  return createServerApplication({ routes, endpoints, seo, ...options });`,
    `}`,
    `export default createVXServerApplication;`
  ].join('\n');
  return { client, endpoints: endpointModule, server, manifest: JSON.stringify(serializableGraph(graph), null, 2) };
}

export function serializableGraph(graph: ApplicationGraph): Record<string, unknown> {
  return {
    version: graph.version,
    routes: graph.routes.map((route) => stripRoutePaths(route, graph.rootDir)),
    endpoints: graph.endpoints.map((endpoint) => stripEndpointPaths(endpoint, graph.rootDir))
  };
}

function emitRuntimeRoute(route: RouteRecord, rootDir: string, globalMiddleware: readonly string[]): string {
  const serializable = stripRoutePaths(route, rootDir);
  const slotLoaders = route.slots?.length
    ? `loadSlots: [${route.slots.map((slot) => {
        const stripped = {
          ...slot,
          ...(slot.pagePath ? { pagePath: projectPath(slot.pagePath, rootDir) } : {}),
          ...(slot.defaultPath ? { defaultPath: projectPath(slot.defaultPath, rootDir) } : {}),
          queries: slot.queries.map((q) => ({ ...q, modulePath: projectPath(q.modulePath, rootDir) })),
          actions: slot.actions.map((a) => ({ ...a, modulePath: projectPath(a.modulePath, rootDir) }))
        };
        const fns = [
          slot.pagePath ? `loadPage: () => import(${JSON.stringify(importSpecifier(slot.pagePath, rootDir))})` : '',
          slot.defaultPath ? `loadDefault: () => import(${JSON.stringify(importSpecifier(slot.defaultPath, rootDir))})` : ''
        ].filter(Boolean);
        return `{ ...${JSON.stringify(stripped)}${fns.length ? `, ${fns.join(', ')}` : ''} }`;
      }).join(', ')}]`
    : '';
  const interceptionLoaders = route.interceptions?.length
    ? `loadInterceptions: [${route.interceptions.map((interception) => {
        const stripped = {
          ...interception,
          pagePath: projectPath(interception.pagePath, rootDir),
          queries: interception.queries.map((q) => ({ ...q, modulePath: projectPath(q.modulePath, rootDir) })),
          actions: interception.actions.map((a) => ({ ...a, modulePath: projectPath(a.modulePath, rootDir) }))
        };
        return `{ ...${JSON.stringify(stripped)}, loadPage: () => import(${JSON.stringify(importSpecifier(interception.pagePath, rootDir))}) }`;
      }).join(', ')}]`
    : '';
  const loaders = [
    route.pagePath ? `loadPage: () => import(${JSON.stringify(importSpecifier(route.pagePath, rootDir))})` : '',
    `loadLayouts: [${route.layoutPaths.map((filePath) => `() => import(${JSON.stringify(importSpecifier(filePath, rootDir))})`).join(', ')}]`,
    route.loaderPaths?.length ? `loadLoaders: [${route.loaderPaths.map((entry) => `() => import(${JSON.stringify(importSpecifier(entry.modulePath, rootDir))})`).join(', ')}]` : '',
    globalMiddleware.length > 0 || route.middlewarePaths?.length
      ? `loadMiddleware: [${[...globalMiddleware, ...(route.middlewarePaths ?? []).map((entry) => `() => import(${JSON.stringify(importSpecifier(entry.modulePath, rootDir))})`)].join(', ')}]`
      : '',
    route.boundaries.loading ? `loadLoading: () => import(${JSON.stringify(importSpecifier(route.boundaries.loading, rootDir))})` : '',
    route.boundaries.error ? `loadError: () => import(${JSON.stringify(importSpecifier(route.boundaries.error, rootDir))})` : '',
    route.boundaries.notFound ? `loadNotFound: () => import(${JSON.stringify(importSpecifier(route.boundaries.notFound, rootDir))})` : '',
    slotLoaders,
    interceptionLoaders
  ].filter(Boolean);
  return `{ ...${JSON.stringify(serializable)}, ${loaders.join(', ')} }`;
}

function emitRuntimeEndpoint(endpoint: EndpointRecord, rootDir: string, globalMiddleware: readonly string[]): string {
  const serializable = stripEndpointPaths(endpoint, rootDir);
  const middleware = globalMiddleware.length > 0 || endpoint.middlewarePaths?.length
    ? `, loadMiddleware: [${[...globalMiddleware, ...(endpoint.middlewarePaths ?? []).map((entry) => `() => import(${JSON.stringify(importSpecifier(entry.modulePath, rootDir))})`)].join(', ')}]`
    : '';
  return `{ ...${JSON.stringify(serializable)}, load: () => import(${JSON.stringify(importSpecifier(endpoint.modulePath, rootDir))})${middleware} }`;
}

function stripRoutePaths(route: RouteRecord, rootDir: string): Record<string, unknown> {
  const boundaries = Object.fromEntries(Object.entries(route.boundaries).map(([name, filePath]) => [name, projectPath(filePath, rootDir)]));
  return {
    ...route,
    ...(route.pagePath ? { pagePath: projectPath(route.pagePath, rootDir) } : {}),
    layoutPaths: route.layoutPaths.map((filePath) => projectPath(filePath, rootDir)),
    ...(route.loaderPaths ? { loaderPaths: route.loaderPaths.map((entry) => ({ ...entry, modulePath: projectPath(entry.modulePath, rootDir) })) } : {}),
    ...(route.middlewarePaths ? { middlewarePaths: route.middlewarePaths.map((entry) => ({ ...entry, modulePath: projectPath(entry.modulePath, rootDir) })) } : {}),
    boundaries,
    ...(route.boundaries.loading ? { loading: boundaries['loading'] } : {}),
    ...(route.boundaries.error ? { error: boundaries['error'] } : {}),
    ...(route.boundaries.notFound ? { notFound: boundaries['notFound'] } : {}),
    dependencies: routeDependencies(route, rootDir),
    queries: route.queries.map((query) => ({ ...query, modulePath: projectPath(query.modulePath, rootDir) })),
    actions: route.actions.map((action) => ({ ...action, modulePath: projectPath(action.modulePath, rootDir) })),
    ...(route.forms ? { forms: route.forms.map((form) => ({ ...form, modulePath: projectPath(form.modulePath, rootDir) })) } : {}),
    ...(route.slots ? {
      slots: route.slots.map((slot) => ({
        ...slot,
        ...(slot.pagePath ? { pagePath: projectPath(slot.pagePath, rootDir) } : {}),
        ...(slot.defaultPath ? { defaultPath: projectPath(slot.defaultPath, rootDir) } : {}),
        queries: slot.queries.map((q) => ({ ...q, modulePath: projectPath(q.modulePath, rootDir) })),
        actions: slot.actions.map((a) => ({ ...a, modulePath: projectPath(a.modulePath, rootDir) }))
      }))
    } : {}),
    ...(route.interceptions ? {
      interceptions: route.interceptions.map((interception) => ({
        ...interception,
        pagePath: projectPath(interception.pagePath, rootDir),
        queries: interception.queries.map((q) => ({ ...q, modulePath: projectPath(q.modulePath, rootDir) })),
        actions: interception.actions.map((a) => ({ ...a, modulePath: projectPath(a.modulePath, rootDir) }))
      }))
    } : {})
  };
}

interface NodeFileSystem {
  readFileSync?: (filePath: string) => Uint8Array;
}

interface NodeHash {
  update(value: Uint8Array | string): NodeHash;
  digest(encoding: 'hex'): string;
}

interface NodeCrypto {
  createHash?: (algorithm: string) => NodeHash;
}

function routeDependencies(route: RouteRecord, rootDir: string): readonly Record<string, string>[] {
  const dependencies: Array<{ kind: string; filePath: string }> = [];
  if (route.pagePath) dependencies.push({ kind: 'page', filePath: route.pagePath });
  route.layoutPaths.forEach((filePath) => dependencies.push({ kind: 'layout', filePath }));
  route.loaderPaths?.forEach((entry) => dependencies.push({ kind: 'loader', filePath: entry.modulePath }));
  route.middlewarePaths?.forEach((entry) => dependencies.push({ kind: 'middleware', filePath: entry.modulePath }));
  for (const [kind, filePath] of Object.entries(route.boundaries)) if (filePath) dependencies.push({ kind, filePath });
  route.queries.forEach((entry) => dependencies.push({ kind: 'query', filePath: entry.modulePath }));
  route.actions.forEach((entry) => dependencies.push({ kind: 'action', filePath: entry.modulePath }));
  route.forms?.forEach((entry) => dependencies.push({ kind: 'form', filePath: entry.modulePath }));
  route.slots?.forEach((slot) => {
    if (slot.pagePath) dependencies.push({ kind: `slot:${slot.name}`, filePath: slot.pagePath });
    if (slot.defaultPath) dependencies.push({ kind: `slot-default:${slot.name}`, filePath: slot.defaultPath });
  });
  route.interceptions?.forEach((interception) => {
    dependencies.push({ kind: 'interception', filePath: interception.pagePath });
  });
  const seen = new Set<string>();
  return dependencies
    .map(({ kind, filePath }) => ({ kind, path: projectPath(filePath, rootDir), hash: dependencyHash(filePath, projectPath(filePath, rootDir)) }))
    .filter((entry) => {
      const key = `${entry.kind}:${entry.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function dependencyHash(filePath: string, portablePath: string): string {
  const crypto = getNodeModule<NodeCrypto>('node:crypto');
  const fileSystem = getNodeModule<NodeFileSystem>('node:fs');
  try {
    const content = fileSystem?.readFileSync?.(filePath);
    const createHash = crypto?.createHash;
    if (content && createHash) return `sha256-${createHash('sha256').update(content).digest('hex')}`;
  } catch {
    // A graph can be generated from virtual modules; use the portable path fallback below.
  }
  return `path-${stablePathHash(portablePath)}`;
}

function stablePathHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function getNodeModule<T>(moduleName: string): T | null {
  try {
    if (typeof process === 'undefined' || !process.versions?.node) return null;
    if (typeof process.getBuiltinModule === 'function') return process.getBuiltinModule(moduleName) as T;
    return null;
  } catch {
    return null;
  }
}

function stripEndpointPaths(endpoint: EndpointRecord, rootDir: string): Record<string, unknown> {
  return {
    ...endpoint,
    modulePath: projectPath(endpoint.modulePath, rootDir),
    ...(endpoint.middlewarePaths ? { middlewarePaths: endpoint.middlewarePaths.map((entry) => ({ ...entry, modulePath: projectPath(entry.modulePath, rootDir) })) } : {})
  };
}

function importSpecifier(filePath: string, rootDir: string): string {
  const relative = projectPath(filePath, rootDir);
  return relative.startsWith('/') ? relative : `/${relative}`;
}

function operationImport(identifier: string): string {
  if (typeof identifier !== 'string' || identifier.length === 0 || identifier.length > 2048 || /[\0\r\n\\]/.test(identifier)) throw new TypeError('VX route middleware identifier is invalid.');
  const hash = identifier.indexOf('#');
  const module = hash < 0 ? identifier : identifier.slice(0, hash);
  const exportName = hash < 0 ? 'default' : identifier.slice(hash + 1);
  if (!module || /^(?:https?|data|node|file):/i.test(module) || module.startsWith('/') || module.split('/').includes('..')) throw new TypeError(`VX route middleware module '${module}' is unsafe.`);
  if (exportName !== 'default' && !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exportName)) throw new TypeError(`VX route middleware export '${exportName}' is invalid.`);
  const specifier = module.startsWith('./') ? `/${module.slice(2)}` : module;
  return `() => import(${JSON.stringify(specifier)}).then((module) => ({ middleware: module[${JSON.stringify(exportName)}] }))`;
}

function projectPath(filePath: string, rootDir: string): string {
  return path.relative(rootDir, filePath).split(path.sep).join('/');
}
