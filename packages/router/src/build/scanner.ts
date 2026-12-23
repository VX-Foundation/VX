import type * as fs from 'node:fs';

interface NodePath {
  join?: (...args: string[]) => string;
  resolve?: (...args: string[]) => string;
  dirname?: (p: string) => string;
  extname?: (p: string) => string;
  basename?: (p: string, ext?: string) => string;
  posix?: {
    join?: (...args: string[]) => string;
    resolve?: (...args: string[]) => string;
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
  join: (...args: string[]) => getNodePath()?.join?.(...args) ?? args.join('/').replace(/\/+/g, '/'),
  resolve: (...args: string[]) => getNodePath()?.resolve?.(...args) ?? args.join('/').replace(/\/+/g, '/'),
  dirname: (p: string) => getNodePath()?.dirname?.(p) ?? (p.substring(0, p.lastIndexOf('/')) || '.'),
  extname: (p: string) => getNodePath()?.extname?.(p) ?? (p.includes('.') ? p.slice(p.lastIndexOf('.')) : ''),
  basename: (p: string, ext?: string) => {
    const np = getNodePath();
    if (np?.basename) return np.basename(p, ext);
    let base = p.slice(p.lastIndexOf('/') + 1);
    if (ext && base.endsWith(ext)) base = base.slice(0, -ext.length);
    return base;
  },
  posix: {
    join: (...args: string[]) => getNodePath()?.posix?.join?.(...args) ?? args.join('/').replace(/\/+/g, '/'),
    resolve: (...args: string[]) => getNodePath()?.posix?.resolve?.(...args) ?? args.join('/').replace(/\/+/g, '/')
  }
};
import type {
  ApplicationGraph,
  EndpointMethod,
  EndpointRecord,
  RouteBoundaryPaths,
  RouteDiagnostic,
  RouteLoaderDeclaration,
  RouteMiddlewareDeclaration,
  RoutePolicy,
  RouteRecord
} from '../types.js';
import { DEFAULT_ROUTE_POLICY, mergeMetadata, mergeRoutePolicy, readRouteConfig } from './config.js';
import { compareRouteSpecificity } from './segments.js';
import {
  analyzeLayout,
  analyzeVXModule,
  createFileSystem,
  detectEndpointConflicts,
  detectRouteConflicts,
  detectRouteNameConflicts,
  emptyData,
  exclusiveReservedFile,
  isRouteGroup,
  mergeModuleData,
  message,
  readSource,
  reserveGraphEntry,
  routeId,
  routeName,
  safeParsePath,
  validateRouteActionNames,
  validateServerPolicies,
  validateUtilityModule,
  type ModuleData
} from './scanner-analysis.js';

import {
  bindSlotsAndInterceptionsToRoutes,
  extractSlotName,
  parseInterceptPrefix,
  type DiscoveredInterceptEntry,
  type DiscoveredSlotEntry
} from './slots-interception.js';
import type { RouteInterceptionConvention } from '../types.js';

export interface RouteDef {
  path: string;
  componentPath: string;
  isDynamic: boolean;
  isCatchAll: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface ScannerFileSystem {
  readdirSync(path: fs.PathLike, options?: any): any;
  statSync(path: fs.PathLike, options?: any): any;
  readFileSync(path: fs.PathOrFileDescriptor, options?: any): any;
  realpathSync(path: fs.PathLike, options?: any): any;
}

export interface ScannerOptions {
  dir: string;
  rootDir?: string;
  extensions?: string[];
  fsModule?: Partial<ScannerFileSystem>;
  maxRoutes?: number;
  maxDepth?: number;
  /** Treat convention-owned pages as static when the consuming build targets static output. */
  staticOutput?: boolean;
}

interface WalkContext {
  routeParts: string[];
  layouts: string[];
  loaders: RouteLoaderDeclaration[];
  middleware: RouteMiddlewareDeclaration[];
  boundaries: RouteBoundaryPaths;
  policy: RoutePolicy;
  depth: number;
}

const BOUNDARY_NAMES = new Map<string, keyof RouteBoundaryPaths>([
  ['loading.vx', 'loading'], ['_loading.vx', 'loading'], ['+loading.vx', 'loading'],
  ['error.vx', 'error'], ['_error.vx', 'error'], ['+error.vx', 'error'],
  ['not-found.vx', 'notFound'], ['_not-found.vx', 'notFound'], ['+not-found.vx', 'notFound']
]);
const LAYOUT_NAMES = new Set(['layout.vx', '_layout.vx', '+layout.vx']);
const PAGE_NAMES = new Set(['page.vx']);
const ROUTE_CONFIG_NAMES = ['route.json', '_route.json', '+route.json'];
const LOADER_NAMES = ['loader.ts', 'loader.js', 'loader.mjs', '_loader.ts', '_loader.js', '_loader.mjs', '+loader.ts', '+loader.js', '+loader.mjs'];
const MIDDLEWARE_NAMES = ['middleware.ts', 'middleware.js', 'middleware.mjs', '_middleware.ts', '_middleware.js', '_middleware.mjs', '+middleware.ts', '+middleware.js', '+middleware.mjs'];
const RESERVED_VX_NAMES = new Set([...LAYOUT_NAMES, ...PAGE_NAMES, ...BOUNDARY_NAMES.keys()]);
const ENDPOINT_PATTERN = /^(.*)\.endpoint\.(?:ts|js|mjs)$/;
const DIRECTORY_ENDPOINTS = new Set(['endpoint.ts', 'endpoint.js', 'endpoint.mjs', '_endpoint.ts', '_endpoint.js', '_endpoint.mjs', '+endpoint.ts', '+endpoint.js', '+endpoint.mjs']);
const HTTP_METHODS: EndpointMethod[] = ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'];

/** Builds the complete convention-owned application graph. */
export function buildApplicationGraph(options: ScannerOptions): ApplicationGraph {
  const resolveDir = (p: string) => {
    try {
      const real = fileSystem.realpathSync(p) as string;
      return typeof real === 'string' ? real.replace(/\\/g, '/') : p.replace(/\\/g, '/');
    } catch {
      return (p.startsWith('/') && !p.match(/^[a-zA-Z]:/) ? path.posix.resolve(p) : path.resolve(p).replace(/\\/g, '/'));
    }
  };
  const joinPath = (dir: string, file: string) => (dir.startsWith('/') ? path.posix.join(dir, file) : path.join(dir, file)).replace(/\\/g, '/');
  const rootDir = resolveDir(options.rootDir ?? path.dirname(path.dirname(options.dir)));
  const pagesDir = resolveDir(options.dir);
  const diagnostics: RouteDiagnostic[] = [];
  const routes: RouteRecord[] = [];
  const endpoints: EndpointRecord[] = [];
  const fileSystem = createFileSystem(options.fsModule);
  const maxRoutes = options.maxRoutes ?? 5000;
  const maxDepth = options.maxDepth ?? 64;
  const extensions = new Set(options.extensions ?? ['.vx']);
  const layoutDataCache = new Map<string, ModuleData>();
  const validatedUtilityModules = new Set<string>();
  const visitedDirectories = new Set<string>();
  const slotEntries: DiscoveredSlotEntry[] = [];
  const interceptEntries: DiscoveredInterceptEntry[] = [];

  const initialPolicy = options.staticOutput ? mergeRoutePolicy(DEFAULT_ROUTE_POLICY, { render: 'static' }) : DEFAULT_ROUTE_POLICY;
  walkDirectory(pagesDir, { routeParts: [], layouts: [], loaders: [], middleware: [], boundaries: {}, policy: initialPolicy, depth: 0 });
  bindSlotsAndInterceptionsToRoutes(routes, slotEntries, interceptEntries, diagnostics);
  detectRouteConflicts(routes, diagnostics);
  detectEndpointConflicts(endpoints, diagnostics);
  detectRouteNameConflicts(routes, diagnostics);
  validateServerPolicies(routes, diagnostics);
  routes.sort(compareRouteSpecificity);
  endpoints.sort(compareRouteSpecificity);

  return { version: 1, rootDir, pagesDir, routes, endpoints, diagnostics };

  function walkDirectory(directory: string, parent: WalkContext): void {
    let canonicalDirectory: string;
    try { canonicalDirectory = fileSystem.realpathSync(directory) as string; }
    catch (cause) {
      diagnostics.push({ code: 'VX_ROUTE_DIRECTORY_READ', severity: 'error', message: `Unable to resolve route directory: ${message(cause)}`, filePath: directory });
      return;
    }
    if (visitedDirectories.has(canonicalDirectory)) {
      diagnostics.push({
        code: 'VX_ROUTE_DIRECTORY_CYCLE', severity: 'error',
        message: 'Route directory resolves to an already visited location, which indicates a symbolic-link cycle or duplicate route root.',
        filePath: directory
      });
      return;
    }
    visitedDirectories.add(canonicalDirectory);
    if (parent.depth > maxDepth) {
      diagnostics.push({ code: 'VX_ROUTE_GRAPH_DEPTH', severity: 'error', message: `Route directory depth exceeds ${maxDepth}.`, filePath: directory });
      return;
    }

    let names: string[];
    try {
      names = (fileSystem.readdirSync(directory) as Array<string | Buffer>).map(String).sort();
    } catch (cause) {
      diagnostics.push({ code: 'VX_ROUTE_DIRECTORY_READ', severity: 'error', message: `Unable to read route directory: ${message(cause)}`, filePath: directory });
      return;
    }

    const nameSet = new Set(names);
    const directoryConfigPath = exclusiveReservedFile(nameSet, directory, ROUTE_CONFIG_NAMES, 'VX_ROUTE_CONFIG_COLLISION', diagnostics);
    const directoryConfig = directoryConfigPath ? readRouteConfig(directoryConfigPath, fileSystem, diagnostics) : undefined;
    const policy = mergeRoutePolicy(parent.policy, directoryConfig);
    const layoutPath = exclusiveReservedFile(nameSet, directory, [...LAYOUT_NAMES], 'VX_ROUTE_LAYOUT_COLLISION', diagnostics);
    const layouts = layoutPath ? [...parent.layouts, layoutPath] : parent.layouts;
    const loaderPath = exclusiveReservedFile(nameSet, directory, LOADER_NAMES, 'VX_ROUTE_LOADER_COLLISION', diagnostics);
    if (loaderPath) validateUtilityModule(loaderPath, 'loader', fileSystem, diagnostics, validatedUtilityModules);
    const loaders = loaderPath ? [...parent.loaders, { modulePath: loaderPath, scope: 'layout' as const }] : parent.loaders;
    const middlewarePath = exclusiveReservedFile(nameSet, directory, MIDDLEWARE_NAMES, 'VX_ROUTE_MIDDLEWARE_COLLISION', diagnostics);
    if (middlewarePath) validateUtilityModule(middlewarePath, 'middleware', fileSystem, diagnostics, validatedUtilityModules);
    const middleware = middlewarePath ? [...parent.middleware, { modulePath: middlewarePath, scope: parent.depth === 0 ? 'application' as const : 'group' as const }] : parent.middleware;
    const boundaries = { ...parent.boundaries };

    for (const [fileName, boundaryName] of BOUNDARY_NAMES) {
      if (!nameSet.has(fileName)) continue;
      if (boundaries[boundaryName] && path.dirname(boundaries[boundaryName]!) === directory) {
        diagnostics.push({ code: 'VX_ROUTE_BOUNDARY_COLLISION', severity: 'error', message: `Directory defines more than one ${boundaryName} boundary.`, filePath: joinPath(directory, fileName) });
      } else {
        boundaries[boundaryName] = joinPath(directory, fileName);
      }
    }

    const pageBases = new Set<string>();
    if (nameSet.has('page.vx') && [...extensions].some((extension) => nameSet.has(`index${extension}`))) {
      diagnostics.push({ code: 'VX_ROUTE_PAGE_COLLISION', severity: 'error', message: 'Directory defines both canonical page.vx and legacy index.vx.', filePath: directory, suggestion: 'Keep only page.vx or index.vx for the directory route.' });
    }
    for (const name of names) {
      const fullPath = joinPath(directory, name);
      let stat: fs.Stats;
      try { stat = fileSystem.statSync(fullPath) as fs.Stats; }
      catch (cause) {
        diagnostics.push({ code: 'VX_ROUTE_ENTRY_STAT', severity: 'error', message: `Unable to inspect route entry: ${message(cause)}`, filePath: fullPath });
        continue;
      }
      if (!stat.isFile()) continue;

      const extension = path.extname(name);
      if (PAGE_NAMES.has(name)) {
        pageBases.add('index');
        addPage(fullPath, 'index', policy, layouts, loaders, middleware, boundaries, parent.routeParts, nameSet, directory, directoryConfig?.name);
        continue;
      }
      if (extensions.has(extension) && !RESERVED_VX_NAMES.has(name)) {
        const base = path.basename(name, extension);
        if (base.startsWith('_') || base.startsWith('+')) continue;
        const interceptFile = parseInterceptPrefix(base);
        if (interceptFile) {
          const remParts = interceptFile.remainder === 'index' || interceptFile.remainder === 'page' ? [] : [interceptFile.remainder];
          addInterceptFile(fullPath, interceptFile.convention, parent.routeParts, remParts, undefined, undefined);
          continue;
        }
        pageBases.add(base);
        addPage(fullPath, base, policy, layouts, loaders, middleware, boundaries, parent.routeParts, nameSet, directory);
        continue;
      }

      const endpointMatch = name.match(ENDPOINT_PATTERN);
      if (endpointMatch) {
        addEndpoint(fullPath, endpointMatch[1]!, parent.routeParts, middleware, policy, layouts);
      } else if (DIRECTORY_ENDPOINTS.has(name)) {
        addEndpoint(fullPath, 'index', parent.routeParts, middleware, policy, layouts);
      }
    }

    addRedirectOnlyRoutes(directory, names, pageBases, policy, layouts, loaders, middleware, boundaries, parent.routeParts);

    for (const name of names) {
      const fullPath = joinPath(directory, name);
      let stat: fs.Stats;
      try { stat = fileSystem.statSync(fullPath) as fs.Stats; } catch { continue; }
      if (!stat.isDirectory() || name.startsWith('.') || name.startsWith('_')) continue;
      const slotName = extractSlotName(name);
      if (slotName) {
        if (layouts.length === 0) {
          diagnostics.push({
            code: 'VX_ROUTE_SLOT_REQUIRES_LAYOUT',
            severity: 'error',
            message: `Parallel route slot '@${slotName}' requires an enclosing route layout.`,
            filePath: fullPath,
            suggestion: 'Create a _layout.vx in the same directory or an ancestor directory.'
          });
          continue;
        }
        walkSlotDirectory(fullPath, slotName, layouts.length - 1, layouts[layouts.length - 1], parent.routeParts, [], parent.depth + 1);
        continue;
      }
      const interceptDir = parseInterceptPrefix(name);
      if (interceptDir) {
        walkInterceptDirectory(fullPath, interceptDir.convention, parent.routeParts, [interceptDir.remainder], undefined, undefined, parent.depth + 1);
        continue;
      }
      const routeParts = isRouteGroup(name) ? parent.routeParts : [...parent.routeParts, name];
      walkDirectory(fullPath, { routeParts, layouts, loaders, middleware, boundaries, policy, depth: parent.depth + 1 });
    }
  }

  function walkSlotDirectory(
    directory: string,
    slotName: string,
    layoutIndex: number,
    layoutFilePath: string | undefined,
    ownerRouteParts: readonly string[],
    relativeParts: readonly string[],
    depth: number
  ): void {
    if (depth > maxDepth) return;
    let names: string[];
    try { names = (fileSystem.readdirSync(directory) as Array<string | Buffer>).map(String).sort(); } catch { return; }
    for (const name of names) {
      const fullPath = joinPath(directory, name);
      let stat: fs.Stats;
      try { stat = fileSystem.statSync(fullPath) as fs.Stats; } catch { continue; }
      if (stat.isFile()) {
        const ext = path.extname(name);
        if (!extensions.has(ext)) continue;
        const base = path.basename(name, ext);
        const isDefault = base === '_default' || base === 'default' || base === '+default';
        if (!isDefault && (base.startsWith('_') || base.startsWith('+'))) continue;
        const interceptFile = !isDefault ? parseInterceptPrefix(base) : undefined;
        if (interceptFile) {
          const rem = interceptFile.remainder === 'index' || interceptFile.remainder === 'page' ? [] : [interceptFile.remainder];
          addInterceptFile(fullPath, interceptFile.convention, [...ownerRouteParts, ...relativeParts], rem, slotName, layoutIndex);
          continue;
        }
        const entryRelative = isDefault || base === 'index' || base === 'page' ? relativeParts : [...relativeParts, base];
        const source = readSource(fullPath, fileSystem, diagnostics);
        const moduleData = source === undefined ? emptyData() : analyzeVXModule(fullPath, source, [], true, diagnostics);
        slotEntries.push({
          slotName,
          layoutIndex,
          ...(layoutFilePath ? { layoutFilePath } : {}),
          ownerRouteParts,
          relativeParts: entryRelative,
          filePath: fullPath,
          isDefault,
          queries: moduleData.queries,
          actions: moduleData.actions
        });
      } else if (stat.isDirectory() && !name.startsWith('.') && !name.startsWith('_')) {
        const interceptDir = parseInterceptPrefix(name);
        if (interceptDir) {
          walkInterceptDirectory(fullPath, interceptDir.convention, [...ownerRouteParts, ...relativeParts], [interceptDir.remainder], slotName, layoutIndex, depth + 1);
          continue;
        }
        const nextRelative = isRouteGroup(name) ? relativeParts : [...relativeParts, name];
        walkSlotDirectory(fullPath, slotName, layoutIndex, layoutFilePath, ownerRouteParts, nextRelative, depth + 1);
      }
    }
  }

  function walkInterceptDirectory(
    directory: string,
    convention: RouteInterceptionConvention,
    sourceRouteParts: readonly string[],
    interceptParts: readonly string[],
    slotName: string | undefined,
    layoutIndex: number | undefined,
    depth: number
  ): void {
    if (depth > maxDepth) return;
    let names: string[];
    try { names = (fileSystem.readdirSync(directory) as Array<string | Buffer>).map(String).sort(); } catch { return; }
    for (const name of names) {
      const fullPath = joinPath(directory, name);
      let stat: fs.Stats;
      try { stat = fileSystem.statSync(fullPath) as fs.Stats; } catch { continue; }
      if (stat.isFile()) {
        const ext = path.extname(name);
        if (!extensions.has(ext) || RESERVED_VX_NAMES.has(name) && !PAGE_NAMES.has(name)) continue;
        const base = path.basename(name, ext);
        if (base.startsWith('_') || base.startsWith('+')) continue;
        const nextIntercept = base === 'index' || base === 'page' ? interceptParts : [...interceptParts, base];
        addInterceptFile(fullPath, convention, sourceRouteParts, nextIntercept, slotName, layoutIndex);
      } else if (stat.isDirectory() && !name.startsWith('.') && !name.startsWith('_')) {
        const nextIntercept = isRouteGroup(name) ? interceptParts : [...interceptParts, name];
        walkInterceptDirectory(fullPath, convention, sourceRouteParts, nextIntercept, slotName, layoutIndex, depth + 1);
      }
    }
  }

  function addInterceptFile(
    filePath: string,
    convention: RouteInterceptionConvention,
    sourceRouteParts: readonly string[],
    interceptParts: readonly string[],
    slotName: string | undefined,
    layoutIndex: number | undefined
  ): void {
    const source = readSource(filePath, fileSystem, diagnostics);
    const moduleData = source === undefined ? emptyData() : analyzeVXModule(filePath, source, [], true, diagnostics);
    interceptEntries.push({
      convention,
      sourceRouteParts,
      interceptParts,
      filePath,
      ...(slotName ? { slotName } : {}),
      ...(layoutIndex !== undefined ? { layoutIndex } : {}),
      queries: moduleData.queries,
      actions: moduleData.actions
    });
  }

  function addPage(
    filePath: string,
    base: string,
    inheritedPolicy: RoutePolicy,
    layouts: string[],
    inheritedLoaders: RouteLoaderDeclaration[],
    inheritedMiddleware: RouteMiddlewareDeclaration[],
    boundaries: RouteBoundaryPaths,
    parentParts: string[],
    names: Set<string>,
    directory: string,
    directoryRouteName?: string
  ): void {
    if (!reserveGraphEntry(routes.length, maxRoutes, 'routes', filePath, diagnostics)) return;
    const routeParts = base === 'index' ? parentParts : [...parentParts, base];
    const parsed = safeParsePath(routeParts, filePath, diagnostics);
    if (!parsed) return;
    const configCandidates = base === 'index' ? ['page.route.json', 'index.route.json'] : [`${base}.route.json`];
    const configPath = exclusiveReservedFile(names, directory, configCandidates, 'VX_ROUTE_PAGE_CONFIG_COLLISION', diagnostics);
    const localConfig = configPath ? readRouteConfig(configPath, fileSystem, diagnostics) : undefined;
    const loaderCandidates = base === 'index'
      ? ['page.loader.ts', 'page.loader.js', 'page.loader.mjs', 'index.loader.ts', 'index.loader.js', 'index.loader.mjs']
      : [`${base}.loader.ts`, `${base}.loader.js`, `${base}.loader.mjs`];
    const pageLoaderPath = exclusiveReservedFile(names, directory, loaderCandidates, 'VX_ROUTE_PAGE_LOADER_COLLISION', diagnostics);
    if (pageLoaderPath) validateUtilityModule(pageLoaderPath, 'loader', fileSystem, diagnostics, validatedUtilityModules);
    const loaderPaths = pageLoaderPath ? [...inheritedLoaders, { modulePath: pageLoaderPath, scope: 'page' as const }] : [...inheritedLoaders];
    const middlewareCandidates = base === 'index'
      ? ['page.middleware.ts', 'page.middleware.js', 'page.middleware.mjs', 'index.middleware.ts', 'index.middleware.js', 'index.middleware.mjs']
      : [`${base}.middleware.ts`, `${base}.middleware.js`, `${base}.middleware.mjs`];
    const pageMiddlewarePath = exclusiveReservedFile(names, directory, middlewareCandidates, 'VX_ROUTE_PAGE_MIDDLEWARE_COLLISION', diagnostics);
    if (pageMiddlewarePath) validateUtilityModule(pageMiddlewarePath, 'middleware', fileSystem, diagnostics, validatedUtilityModules);
    const middlewarePaths = pageMiddlewarePath ? [...inheritedMiddleware, { modulePath: pageMiddlewarePath, scope: 'route' as const }] : [...inheritedMiddleware];
    const policy = mergeRoutePolicy(inheritedPolicy, localConfig);
    const source = readSource(filePath, fileSystem, diagnostics);
    const pageData = source === undefined ? emptyData() : analyzeVXModule(filePath, source, parsed.parameters, false, diagnostics);
    const layoutData = layouts.map((layout) => analyzeLayout(layout, fileSystem, diagnostics, layoutDataCache));
    const data = mergeModuleData([...layoutData, pageData]);
    // A rule declared in the page refines the inherited one field by field; it must not drop the rest of it
    // (a page that only sets `redirectTo` still requires the sign-in its folder configuration asks for).
    const effectiveAccess = data.access || policy.access ? { ...policy.access, ...data.access } : undefined;
    const policyWithMetadata = {
      ...policy,
      metadata: mergeMetadata(policy.metadata, data.metadata),
      ...(effectiveAccess ? { access: effectiveAccess } : {})
    };
    validateRouteActionNames(data.actions, filePath, diagnostics);
    routes.push({
      id: routeId(parsed.path),
      name: localConfig?.name ?? (base === 'index' ? directoryRouteName : undefined) ?? routeName(parsed.path),
      path: parsed.path,
      segments: parsed.segments,
      parameters: parsed.parameters,
      pagePath: filePath,
      layoutPaths: [...layouts],
      loaderPaths,
      middlewarePaths,
      boundaries: { ...boundaries },
      policy: policyWithMetadata,
      queries: data.queries,
      actions: data.actions,
      forms: data.forms,
      score: parsed.score
    });
  }

  function addEndpoint(filePath: string, base: string, parentParts: string[], middleware: RouteMiddlewareDeclaration[], policy: RoutePolicy, layouts: readonly string[]): void {
    if (!reserveGraphEntry(endpoints.length, maxRoutes, 'endpoints', filePath, diagnostics)) return;
    const routeParts = base === 'index' || base === '' ? parentParts : [...parentParts, base];
    const parsed = safeParsePath(routeParts, filePath, diagnostics);
    if (!parsed) return;
    const source = readSource(filePath, fileSystem, diagnostics) ?? '';
    const methods = HTTP_METHODS.filter((method) =>
      new RegExp(
        `(?:\\bexport\\s+(?:async\\s+)?(?:function|const|let|var)\\s+${method}\\b|\\bexport\\s+(?:const|let|var)\\s*\\{[^}]*\\b${method}\\b[^}]*\\})`,
      ).test(source)
    );
    if (methods.length === 0) {
      diagnostics.push({
        code: 'VX_ROUTE_ENDPOINT_EMPTY', severity: 'error',
        message: 'Endpoint module does not export a supported HTTP method.', filePath,
        suggestion: `Export one or more of ${HTTP_METHODS.join(', ')}.`
      });
    }
    // An endpoint is data of the same area as the pages beside it: the folder's sign-in, role and permission rule covers it too.
    const layoutAccess = mergeModuleData(layouts.map((layout) => analyzeLayout(layout, fileSystem, diagnostics, layoutDataCache))).access;
    const access = policy.access || layoutAccess ? { ...policy.access, ...layoutAccess } : undefined;
    endpoints.push({ id: `endpoint:${parsed.path}`, path: parsed.path, segments: parsed.segments, parameters: parsed.parameters, modulePath: filePath, middlewarePaths: [...middleware], ...(access ? { access } : {}), methods, score: parsed.score });
  }

  function addRedirectOnlyRoutes(
    directory: string,
    names: string[],
    pageBases: Set<string>,
    inheritedPolicy: RoutePolicy,
    layouts: string[],
    loaders: RouteLoaderDeclaration[],
    middleware: RouteMiddlewareDeclaration[],
    boundaries: RouteBoundaryPaths,
    parentParts: string[]
  ): void {
    for (const name of names) {
      if (!name.endsWith('.route.json') || ROUTE_CONFIG_NAMES.includes(name)) continue;
      const base = name.slice(0, -'.route.json'.length);
      if (pageBases.has(base)) continue;
      const filePath = joinPath(directory, name);
      if (!reserveGraphEntry(routes.length, maxRoutes, 'routes', filePath, diagnostics)) continue;
      const config = readRouteConfig(filePath, fileSystem, diagnostics);
      if (!config?.redirect) continue;
      const routeParts = base === 'index' || base === 'page' ? parentParts : [...parentParts, base];
      const parsed = safeParsePath(routeParts, filePath, diagnostics);
      if (!parsed) continue;
      routes.push({
        id: routeId(parsed.path), name: config.name ?? routeName(parsed.path), path: parsed.path, segments: parsed.segments, parameters: parsed.parameters,
        layoutPaths: [...layouts], loaderPaths: [...loaders], middlewarePaths: [...middleware], boundaries: { ...boundaries }, policy: mergeRoutePolicy(inheritedPolicy, config),
        queries: [], actions: [], forms: [], score: parsed.score
      });
    }
  }
}

/** Compatibility API retained for packages that only need page path matching. */
export function scanRoutes(options: ScannerOptions): RouteDef[] {
  return buildApplicationGraph(options).routes
    .filter((route): route is RouteRecord & { pagePath: string } => Boolean(route.pagePath))
    .map((route) => ({
      path: route.path,
      componentPath: route.pagePath,
      isDynamic: route.parameters.length > 0,
      isCatchAll: route.parameters.some((parameter) => parameter.catchAll)
    }));
}
