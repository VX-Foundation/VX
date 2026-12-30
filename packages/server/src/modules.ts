/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { parseRequestBody, type BodyLimits, type ParsedRequestBody } from './body.js';
import { optionalTenant, scopeTagsForTenant } from './context.js';
import {
  createServiceContainer,
  dependencyId,
  toServiceDefinition,
  type ConstructableService,
  type DependencyKey,
  type ResolveDependencies,
  type ServiceContainer,
  type ServiceDefinition
} from './container.js';
import {
  createRouteEndpointHandler,
  extractCookiesRecord,
  extractHeadersRecord,
  extractSearchParamsRecord,
  type EndpointRouteHandler,
  type OpenApiStatusResponseSpec
} from './endpoints.js';
import {
  createSchemaPipe,
  executeServerPipeline,
  type ServerGuard,
  type ServerInterceptor,
  type ServerPipe
} from './guards.js';
import {
  ProblemException,
  badRequestProblem as createBadRequest,
  notFoundProblem as createNotFound,
  problemResponse,
  type ExceptionFilter
} from './problem.js';
import { json, type TypedJsonResponse } from './responses.js';
import {
  canonicalRouteSignature,
  compilePathPattern,
  createModuleRouteTrie,
  joinRoutePaths,
  normalizeRoutePrefix
} from './route-trie.js';
import { extractJsonSchema, isUniversalSchema, validateWithSchema, type UniversalSchema } from './schema.js';
import type { Awaitable, ServerRequestContext } from './types.js';

export * from './route-trie.js';

function badRequestProblem(detail: string): ProblemException {
  return createBadRequest(detail);
}

function notFoundProblem(context: ServerRequestContext): Response {
  return problemResponse(createNotFound().toProblemDetails(context));
}

function methodNotAllowedProblem(allowedMethods: readonly string[], context: ServerRequestContext): Response {
  const allow = [...new Set(allowedMethods)].join(', ');
  const exception = new ProblemException({
    status: 405,
    title: 'Method Not Allowed',
    code: 'VX_METHOD_NOT_ALLOWED',
    detail: `HTTP method '${context.request.method}' is not allowed for '${context.url.pathname}'. Allowed: ${allow}.`,
    headers: { allow }
  });
  return problemResponse(exception.toProblemDetails(context), exception.headers);
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface ControllerRouteInvocation<
  TBody = unknown,
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, string>>,
  TDeps extends readonly DependencyKey[] = readonly DependencyKey[],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>
> {
  readonly context: ServerRequestContext;
  readonly request: Request;
  readonly locals: Record<string, unknown>;
  readonly trace: ServerRequestContext['trace'];
  readonly logger: ServerRequestContext['logger'];
  readonly body: TBody;
  readonly query: TQuery;
  readonly params: TParams;
  readonly headers: THeaders;
  readonly cookies: TCookies;
  readonly deps: ResolveDependencies<TDeps>;
}

export interface ControllerRouteDefinition<
  TBody = unknown,
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, string>>,
  TOutput = unknown,
  TDeps extends readonly DependencyKey[] = readonly [],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>,
  TMethod extends HttpMethod = HttpMethod,
  TPath extends string = string
> {
  readonly id?: string;
  readonly method: TMethod;
  readonly path?: TPath;
  readonly summary?: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly deprecated?: boolean;
  readonly security?: readonly string[];
  readonly inject?: TDeps;
  readonly guards?: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors?: readonly ServerInterceptor<readonly DependencyKey[]>[];
  readonly bodyLimits?: BodyLimits;
  readonly body?: UniversalSchema<TBody>;
  readonly query?: UniversalSchema<TQuery>;
  readonly params?: UniversalSchema<TParams>;
  readonly headers?: UniversalSchema<THeaders>;
  readonly cookies?: UniversalSchema<TCookies>;
  readonly response?: UniversalSchema<TOutput>;
  readonly responses?: Readonly<Record<number, OpenApiStatusResponseSpec>>;
  readonly bodyPipe?: ServerPipe<unknown, TBody>;
  readonly pipes?: readonly ServerPipe<any, any>[];
  readonly queryPipe?: ServerPipe<Readonly<Record<string, string | readonly string[]>>, TQuery>;
  readonly paramsPipe?: ServerPipe<Readonly<Record<string, string>>, TParams>;
  readonly headersPipe?: ServerPipe<Readonly<Record<string, string>>, THeaders>;
  readonly cookiesPipe?: ServerPipe<Readonly<Record<string, string>>, TCookies>;
  readonly status?: number;
  /** Declarative VX Render Fabric cache tags invalidated when this route completes with status < 400. */
  readonly invalidateTags?:
    | readonly string[]
    | ((invocation: ControllerRouteInvocation<TBody, TQuery, TParams, TDeps, THeaders, TCookies>) => readonly string[]);
  /** Declarative VX Render Fabric query names invalidated when this route completes with status < 400. */
  readonly invalidateQueries?:
    | readonly string[]
    | ((invocation: ControllerRouteInvocation<TBody, TQuery, TParams, TDeps, THeaders, TCookies>) => readonly string[]);
  /** When true, automatically scopes `invalidateTags` and `invalidateQueries` to the active `tenant:{tenantId}:*` boundary. */
  readonly tenantScopedInvalidation?: boolean;
  readonly handler: (
    invocation: ControllerRouteInvocation<TBody, TQuery, TParams, TDeps, THeaders, TCookies>
  ) => Awaitable<TOutput | TypedJsonResponse<TOutput> | Response>;
}

export type AnyControllerRoute = ControllerRouteDefinition<any, any, any, any, any, any, any, any, any>;

export interface ServerController<
  TPrefix extends string = string,
  TRoutes extends readonly AnyControllerRoute[] = readonly (ControllerRouteDefinition<
    unknown,
    unknown,
    unknown,
    unknown,
    readonly DependencyKey[],
    unknown,
    unknown
  > & { readonly id: string })[],
  TVersion extends string | undefined = string | undefined
> {
  readonly kind: 'vx.server.controller';
  readonly id: string;
  readonly prefix: TPrefix;
  readonly version?: TVersion;
  readonly tags: readonly string[];
  readonly description?: string;
  readonly guards: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors: readonly ServerInterceptor<readonly DependencyKey[]>[];
  readonly routes: TRoutes;
}

export interface DefineControllerOptions<
  TPrefix extends string = '/',
  TRoutes extends readonly AnyControllerRoute[] = readonly AnyControllerRoute[],
  TVersion extends string | undefined = undefined
> {
  readonly id?: string;
  readonly prefix?: TPrefix;
  readonly version?: TVersion;
  readonly tags?: readonly string[];
  readonly description?: string;
  readonly guards?: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors?: readonly ServerInterceptor<readonly DependencyKey[]>[];
  readonly routes: TRoutes;
}

function sanitizeIdentifier(value: string, fallback: string): string {
  const cleaned = stripEdges(value.trim().replace(/[^A-Za-z0-9._:-]+/g, '.'), '.');
  return cleaned || fallback;
}

export function defineRoute<
  TBody = ParsedRequestBody['value'],
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, string>>,
  TOutput = unknown,
  const TDeps extends readonly DependencyKey[] = readonly [],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>,
  const TMethod extends HttpMethod = HttpMethod,
  const TPath extends string = '/'
>(
  route: ControllerRouteDefinition<TBody, TQuery, TParams, TOutput, TDeps, THeaders, TCookies, TMethod, TPath>
): ControllerRouteDefinition<TBody, TQuery, TParams, TOutput, TDeps, THeaders, TCookies, TMethod, TPath> & { readonly id: string } {
  const resolvedId = route.id ? route.id.trim() : sanitizeIdentifier(`${route.method.toLowerCase()}.${route.path ?? 'index'}`, 'route');
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(resolvedId)) {
    throw new TypeError(`Invalid VX controller route id '${String(route.id)}'.`);
  }
  return Object.freeze({
    ...route,
    id: resolvedId,
    method: route.method.toUpperCase() as TMethod
  });
}

export function defineController<
  const TPrefix extends string = '/',
  const TRoutes extends readonly AnyControllerRoute[] = readonly AnyControllerRoute[],
  const TVersion extends string | undefined = undefined
>(options: DefineControllerOptions<TPrefix, TRoutes, TVersion>): ServerController<TPrefix, TRoutes, TVersion> {
  const normalizedPrefix = normalizeRoutePrefix(options.prefix ?? '/') as TPrefix;
  const id = options.id ? options.id.trim() : sanitizeIdentifier(normalizedPrefix === '/' ? 'root.controller' : normalizedPrefix, 'controller');
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(id)) throw new TypeError(`Invalid VX controller id '${String(options.id)}'.`);
  const normalizedRoutes = options.routes.map((route, idx) => {
    const routeId = route.id ? route.id.trim() : sanitizeIdentifier(`${route.method.toLowerCase()}.${route.path ?? idx}`, `route.${idx}`);
    if (!/^[A-Za-z0-9._:-]{1,256}$/.test(routeId)) {
      throw new TypeError(`Invalid VX controller route id '${String(route.id)}'.`);
    }
    return Object.freeze({
      ...route,
      id: routeId,
      method: route.method.toUpperCase() as HttpMethod
    });
  }) as unknown as TRoutes;
  return Object.freeze({
    kind: 'vx.server.controller',
    id,
    prefix: normalizedPrefix,
    ...(options.version ? { version: options.version.trim().replace(/^v/i, '') as TVersion } : {}),
    tags: Object.freeze([...(options.tags ?? [id])]),
    ...(options.description ? { description: options.description } : {}),
    guards: Object.freeze([...(options.guards ?? [])]),
    interceptors: Object.freeze([...(options.interceptors ?? [])]),
    routes: Object.freeze(normalizedRoutes)
  });
}

export type ModuleProvider = ServiceDefinition<any, any> | ConstructableService<any, any>;
export type ModuleController = ServerController<any, any, any>;

export interface ServerModule<
  TControllers extends readonly ModuleController[] = readonly ServerController<any, any, any>[],
  TImports extends readonly ServerModule<any, any>[] = readonly ServerModule<any, any>[]
> {
  readonly kind: 'vx.server.module';
  readonly id: string;
  readonly imports: TImports;
  readonly providers: readonly ServiceDefinition<unknown, readonly DependencyKey[]>[];
  readonly controllers: TControllers;
  readonly exports: readonly string[];
  readonly guards: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors: readonly ServerInterceptor<readonly DependencyKey[]>[];
}

export interface DefineModuleOptions<
  TControllers extends readonly ModuleController[] = readonly ModuleController[],
  TImports extends readonly ServerModule<any, any>[] = readonly ServerModule<any, any>[]
> {
  readonly id?: string;
  readonly name?: string;
  readonly imports?: TImports;
  readonly providers?: readonly ModuleProvider[];
  readonly controllers?: TControllers;
  readonly exports?: readonly DependencyKey[];
  readonly guards?: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors?: readonly ServerInterceptor<readonly DependencyKey[]>[];
}

export function defineModule<
  const TControllers extends readonly ModuleController[] = readonly [],
  const TImports extends readonly ServerModule<any, any>[] = readonly []
>(options: DefineModuleOptions<TControllers, TImports>): ServerModule<TControllers, TImports> {
  const rawId = options.id ?? options.name;
  if (!rawId) throw new TypeError('VX module definition requires an id or name.');
  const id = rawId.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(id)) throw new TypeError(`Invalid VX module id '${rawId}'.`);
  const providers = (options.providers ?? []).map((provider) => toServiceDefinition(provider));
  const providerIds = new Set(providers.map((provider) => provider.id));
  const importedModules = (options.imports ?? []) as unknown as TImports;
  const exportedIds = (options.exports ?? []).map((entry) => dependencyId(entry));
  for (const exportedId of exportedIds) {
    const ReExportedFromChild = importedModules.some((child) => child.exports.includes(exportedId));
    if (!providerIds.has(exportedId) && !ReExportedFromChild) {
      throw new Error(`Module '${id}' cannot export '${exportedId}' because it is neither provided nor imported by '${id}'.`);
    }
  }
  return Object.freeze({
    kind: 'vx.server.module',
    id,
    imports: Object.freeze([...importedModules]) as unknown as TImports,
    providers: Object.freeze(providers),
    controllers: Object.freeze([...(options.controllers ?? [])]) as unknown as TControllers,
    exports: Object.freeze(exportedIds),
    guards: Object.freeze([...(options.guards ?? [])]),
    interceptors: Object.freeze([...(options.interceptors ?? [])])
  });
}

type TrimLeadingSlash<S extends string> = S extends `/${infer Rest}` ? TrimLeadingSlash<Rest> : S;
type TrimTrailingSlash<S extends string> = S extends `${infer Rest}/` ? (Rest extends '' ? '' : TrimTrailingSlash<Rest>) : S;
type NormalizeSegment<S extends string | undefined> = S extends string
  ? S extends '' | '/'
    ? ''
    : `/${TrimLeadingSlash<TrimTrailingSlash<S>>}`
  : '';
type NormalizeVersionPrefix<V extends string | undefined> = V extends undefined | ''
  ? ''
  : V extends `v${infer Num}`
    ? `/v${Num}`
    : `/v${V}`;

export type JoinControllerRoutePath<
  TPrefix extends string,
  TVersion extends string | undefined,
  TPath extends string | undefined
> = `${NormalizeVersionPrefix<TVersion>}${NormalizeSegment<TPrefix>}${NormalizeSegment<TPath>}` extends ''
  ? '/'
  : `${NormalizeVersionPrefix<TVersion>}${NormalizeSegment<TPrefix>}${NormalizeSegment<TPath>}`;

export interface TypedRouteContract<
  TMethod extends HttpMethod = HttpMethod,
  TPath extends string = string,
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown,
  TOutput = unknown
> {
  readonly method: TMethod;
  readonly path: TPath;
  readonly body: TBody;
  readonly query: TQuery;
  readonly params: TParams;
  readonly response: TOutput;
}

export type InferRouteContract<
  TPrefix extends string,
  TVersion extends string | undefined,
  TRoute
> = TRoute extends ControllerRouteDefinition<
  infer TBody,
  infer TQuery,
  infer TParams,
  infer TOutput,
  any,
  any,
  any,
  infer TMethod,
  infer TPath
>
  ? TypedRouteContract<
      TMethod,
      JoinControllerRoutePath<TPrefix, TVersion, undefined extends TPath ? '/' : TPath>,
      TBody,
      TQuery,
      TParams,
      TOutput
    >
  : never;

export type InferControllerRoutes<TController> = TController extends ServerController<
  infer TPrefix,
  infer TRoutes,
  infer TVersion
>
  ? InferRouteContract<TPrefix, TVersion, TRoutes[number]>
  : never;

type InferModuleRoutesDepth2<TMod> = TMod extends ServerModule<infer TCtrls, infer TImps>
  ? InferControllerRoutes<TCtrls[number]> | (TImps[number] extends ServerModule<infer TSubCtrls, any> ? InferControllerRoutes<TSubCtrls[number]> : never)
  : never;

export type InferModuleRoutes<TTarget> = [TTarget] extends [never]
  ? never
  : TTarget extends TypedRouteContract
    ? TTarget
    : TTarget extends ServerController<any, any, any>
      ? InferControllerRoutes<TTarget>
      : TTarget extends ServerModule<infer TControllers, infer TImports>
        ? InferControllerRoutes<TControllers[number]> | InferModuleRoutesDepth2<TImports[number]>
        : never;

export interface ModuleRouteManifestEntry {
  readonly id: string;
  readonly controllerId: string;
  readonly method: HttpMethod;
  readonly pattern: string;
  readonly summary?: string;
  readonly hasBodySchema: boolean;
  readonly hasQuerySchema: boolean;
  readonly hasParamsSchema: boolean;
  readonly hasResponseSchema: boolean;
  readonly responseSchema?: Record<string, unknown>;
}

/** Extracts a deterministic manifest of all compiled routes in a `ServerModule` for tooling and `.vx` query validation. */
export function extractModuleRouteManifest(
  rootModule: ServerModule,
  options: { readonly basePath?: string } = {}
): readonly ModuleRouteManifestEntry[] {
  const compiled = compileServerModules(rootModule, options.basePath !== undefined ? { basePath: options.basePath } : {});
  return Object.freeze(
    compiled.routes.map((entry) =>
      Object.freeze({
        id: entry.id,
        controllerId: entry.controller.id,
        method: entry.method,
        pattern: entry.pattern,
        ...(entry.route.summary ? { summary: entry.route.summary } : {}),
        hasBodySchema: isUniversalSchema(entry.route.body),
        hasQuerySchema: isUniversalSchema(entry.route.query),
        hasParamsSchema: isUniversalSchema(entry.route.params),
        hasResponseSchema: isUniversalSchema(entry.route.response),
        ...(isUniversalSchema(entry.route.response)
          ? { responseSchema: extractJsonSchema(entry.route.response) }
          : {})
      })
    )
  );
}

export interface CompiledModuleGraph {
  readonly container: ServiceContainer;
  readonly routes: readonly CompiledControllerRoute[];
  dispatch(context: ServerRequestContext): Promise<Response | undefined>;
  toEndpointHandlers(): Readonly<Record<string, EndpointRouteHandler>>;
  init(): Promise<void>;
  shutdown(): Promise<void>;
}

export interface CompiledControllerRoute {
  readonly id: string;
  readonly method: HttpMethod;
  readonly pattern: string;
  readonly controller: ServerController;
  readonly route: ControllerRouteDefinition<unknown, unknown, unknown, unknown, readonly DependencyKey[], unknown, unknown>;
  match(pathname: string): Readonly<Record<string, string>> | null;
  execute(context: ServerRequestContext, matchedParams: Readonly<Record<string, string>>): Promise<Response>;
}

export interface CompileServerModulesOptions {
  readonly basePath?: string;
  readonly exceptionFilters?: readonly ExceptionFilter[];
  /** Optional file-system endpoints checked for route/method collisions at compile time. */
  readonly existingEndpoints?: ReadonlyArray<{
    readonly id: string;
    readonly path: string;
    readonly methods: readonly string[];
  }>;
}

export function compileServerModules(
  rootModule: ServerModule,
  options: CompileServerModulesOptions = {}
): CompiledModuleGraph {
  const container = createServiceContainer();
  const visitedModules = new Set<string>();
  const globalGuards: ServerGuard<readonly DependencyKey[]>[] = [];
  const globalInterceptors: ServerInterceptor<readonly DependencyKey[]>[] = [];
  const compiledRoutes: CompiledControllerRoute[] = [];
  const basePath = options.basePath ? normalizeRoutePrefix(options.basePath) : '';
  const registeredSignatures = new Map<string, string>();

  for (const ep of options.existingEndpoints ?? []) {
    const canonical = canonicalRouteSignature(joinRoutePaths(basePath, ep.path));
    for (const method of ep.methods) {
      registeredSignatures.set(`${method.toUpperCase()} ${canonical}`, `endpoint:${ep.id}`);
    }
  }

  const verifyAndRegisterModule = (mod: ServerModule, trail: readonly string[]): void => {
    if (trail.includes(mod.id)) {
      throw new Error(`Circular module import detected: ${[...trail, mod.id].join(' -> ')}`);
    }
    if (visitedModules.has(mod.id)) return;
    visitedModules.add(mod.id);

    for (const child of mod.imports) {
      verifyAndRegisterModule(child, [...trail, mod.id]);
    }

    const visibleProviderIds = new Set<string>(mod.providers.map((p) => p.id));
    for (const child of mod.imports) {
      for (const exported of child.exports) visibleProviderIds.add(exported);
    }

    for (const provider of mod.providers) {
      for (const dep of provider.inject) {
        const depId = dependencyId(dep);
        if (!visibleProviderIds.has(depId)) {
          throw new Error(`Service '${provider.id}' in module '${mod.id}' depends on '${depId}', which is not visible in '${mod.id}' (must be in providers or exported by an imported module).`);
        }
      }
      if (!container.has(provider)) container.register(provider);
    }

    for (const guard of mod.guards) globalGuards.push(guard);
    for (const interceptor of mod.interceptors) globalInterceptors.push(interceptor);

    for (const controller of mod.controllers) {
      for (const route of controller.routes) {
        for (const dep of route.inject ?? []) {
          const depId = dependencyId(dep);
          if (!visibleProviderIds.has(depId)) {
            throw new Error(`Route '${controller.id}.${route.id}' in module '${mod.id}' depends on '${depId}', which is not visible in '${mod.id}'.`);
          }
        }
        const compiled = compileControllerRoute(
          controller,
          route,
          basePath,
          container,
          [...globalGuards, ...controller.guards, ...(route.guards ?? [])],
          [...globalInterceptors, ...controller.interceptors, ...(route.interceptors ?? [])],
          options.exceptionFilters ?? []
        );
        const signatureKey = `${compiled.method} ${canonicalRouteSignature(compiled.pattern)}`;
        const existingOwner = registeredSignatures.get(signatureKey);
        if (existingOwner) {
          throw new Error(
            `VX route collision detected for '${compiled.method} ${compiled.pattern}': route '${compiled.id}' conflicts with '${existingOwner}'.`
          );
        }
        registeredSignatures.set(signatureKey, compiled.id);
        compiledRoutes.push(compiled);
      }
    }
  };

  verifyAndRegisterModule(rootModule, []);
  const routeTrie = createModuleRouteTrie(compiledRoutes);

  return Object.freeze({
    container,
    routes: Object.freeze(compiledRoutes),
    async dispatch(context: ServerRequestContext): Promise<Response | undefined> {
      const matched = routeTrie.matchAll(context.url.pathname);
      if (matched.length === 0) return undefined;
      const allowedMethods: string[] = [];
      for (const entry of matched) {
        if (entry.route.method === context.request.method || (context.request.method === 'HEAD' && entry.route.method === 'GET')) {
          return entry.route.execute(context, entry.params);
        }
        if (!allowedMethods.includes(entry.route.method)) {
          allowedMethods.push(entry.route.method);
        }
      }
      if (allowedMethods.length > 0) {
        return methodNotAllowedProblem(allowedMethods, context);
      }
      return undefined;
    },
    toEndpointHandlers(): Readonly<Record<string, EndpointRouteHandler>> {
      const methods = new Set(compiledRoutes.map((route) => route.method));
      const handlers: Record<string, EndpointRouteHandler> = {};
      for (const method of methods) {
        const endpoint = {
          contract: { id: `${rootModule.id}.${method.toLowerCase()}`, methods: [method] },
          async handle(context: ServerRequestContext, routeContext?: { readonly params?: Readonly<Record<string, unknown>> }) {
            for (const entry of routeTrie.matchAll(context.url.pathname)) {
              if (entry.route.method === method) {
                return entry.route.execute(context, entry.params);
              }
            }
            if (routeContext?.params) {
              for (const route of compiledRoutes) {
                if (route.method !== method) continue;
                return route.execute(context, routeContext.params as Readonly<Record<string, string>>);
              }
            }
            return notFoundProblem(context);
          }
        };
        handlers[method] = createRouteEndpointHandler(endpoint);
      }
      return Object.freeze(handlers);
    },
    init: () => container.init(),
    shutdown: () => container.shutdown()
  });
}

function compileControllerRoute(
  controller: ServerController,
  route: ControllerRouteDefinition<unknown, unknown, unknown, unknown, readonly DependencyKey[], unknown, unknown>,
  basePath: string,
  container: ServiceContainer,
  guards: readonly ServerGuard<readonly DependencyKey[]>[],
  interceptors: readonly ServerInterceptor<readonly DependencyKey[]>[],
  exceptionFilters: readonly ExceptionFilter[]
): CompiledControllerRoute {
  const versionSegment = controller.version ? `/v${controller.version}` : '';
  const fullPattern = joinRoutePaths(basePath, versionSegment, controller.prefix, route.path ?? '/');
  const matcher = compilePathPattern(fullPattern);
  const effectiveQueryPipe = route.queryPipe ?? (isUniversalSchema(route.query) ? createSchemaPipe(`${controller.id}.${route.id}.query`, route.query) : undefined);
  const effectiveParamsPipe = route.paramsPipe ?? (isUniversalSchema(route.params) ? createSchemaPipe(`${controller.id}.${route.id}.params`, route.params) : undefined);
  const effectiveHeadersPipe = route.headersPipe ?? (isUniversalSchema(route.headers) ? createSchemaPipe(`${controller.id}.${route.id}.headers`, route.headers) : undefined);
  const effectiveCookiesPipe = route.cookiesPipe ?? (isUniversalSchema(route.cookies) ? createSchemaPipe(`${controller.id}.${route.id}.cookies`, route.cookies) : undefined);
  const effectiveBodyPipe = route.bodyPipe ?? (isUniversalSchema(route.body) ? createSchemaPipe(`${controller.id}.${route.id}.body`, route.body) : undefined);

  return Object.freeze({
    id: `${controller.id}.${route.id}`,
    method: route.method,
    pattern: fullPattern,
    controller,
    route,
    match: matcher,
    execute(context: ServerRequestContext, matchedParams: Readonly<Record<string, string>>) {
      return executeServerPipeline({
        context,
        params: matchedParams,
        container,
        guards,
        interceptors,
        exceptionFilters,
        handler: async () => {
          const queryRecord = extractSearchParamsRecord(context.url.searchParams);
          const query = effectiveQueryPipe
            ? await effectiveQueryPipe.transform(queryRecord, { context, source: 'query' })
            : queryRecord;
          const params = effectiveParamsPipe
            ? await effectiveParamsPipe.transform(matchedParams, { context, source: 'params' })
            : matchedParams;
          const headersRecord = extractHeadersRecord(context.request.headers);
          const headers = effectiveHeadersPipe
            ? await effectiveHeadersPipe.transform(headersRecord, { context, source: 'headers' })
            : headersRecord;
          const cookiesRecord = extractCookiesRecord(context.request);
          const cookies = effectiveCookiesPipe
            ? await effectiveCookiesPipe.transform(cookiesRecord, { context, source: 'cookies' })
            : cookiesRecord;
          let rawBody: unknown = undefined;
          if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
            try {
              const parsed = await parseRequestBody(context.request, route.bodyLimits);
              rawBody = parsed.value;
            } catch (error) {
              throw badRequestProblem(error instanceof Error ? error.message : 'Invalid request body.');
            }
          }
          let body = effectiveBodyPipe
            ? await effectiveBodyPipe.transform(rawBody, { context, source: 'body' })
            : rawBody;
          if (route.pipes?.length) {
            for (const pipe of route.pipes) {
              body = await pipe.transform(body, { context, source: 'body' });
            }
          }
          const deps = route.inject?.length
            ? await Promise.all(route.inject.map((dep) => container.resolve(dep, context)))
            : [];
          const invocation = {
            context,
            request: context.request,
            locals: context.locals,
            trace: context.trace,
            logger: context.logger,
            body,
            query,
            params,
            headers,
            cookies,
            deps: Object.freeze(deps) as ResolveDependencies<readonly DependencyKey[]>
          };
          const result = await route.handler(invocation);
          let response: Response;
          if (result instanceof Response) {
            response = result;
          } else {
            const validatedResult = isUniversalSchema(route.response)
              ? await validateWithSchema(route.response, result, { source: 'response' })
              : result;
            response = json(validatedResult, { status: route.status ?? (route.method === 'POST' ? 201 : 200) });
          }
          if (response.status < 400) {
            const activeTenant = route.tenantScopedInvalidation ? optionalTenant(context) : undefined;
            const rawTags = typeof route.invalidateTags === 'function'
              ? route.invalidateTags(invocation)
              : route.invalidateTags;
            const resolvedTags = rawTags?.length && activeTenant
              ? scopeTagsForTenant(activeTenant.id, rawTags)
              : rawTags;
            if (resolvedTags?.length) {
              context.runtime.invalidateTags(resolvedTags);
            }
            const rawQueries = typeof route.invalidateQueries === 'function'
              ? route.invalidateQueries(invocation)
              : route.invalidateQueries;
            if (rawQueries?.length) {
              for (const queryName of rawQueries) {
                const scopedQuery = activeTenant && !queryName.startsWith(`tenant:${activeTenant.id}:`)
                  ? `tenant:${activeTenant.id}:${queryName}`
                  : queryName;
                context.runtime.invalidateQuery(scopedQuery);
              }
            }
          }
          return response;
        }
      });
    }
  });
}

/** Removes every `.` from the start and from the end of a text. It reads the text once, whatever it holds. */
function stripEdges(value: string, char: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === char) start += 1;
  while (end > start && value[end - 1] === char) end -= 1;
  return value.slice(start, end);
}
