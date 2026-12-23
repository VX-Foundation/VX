/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { createServerApplication as createRouterApplication, type ServerApplication, type ServerApplicationOptions } from '@vx-foundation/router/server';
import { verifyCsrfToken } from '@vx-foundation/runtime/server';
import { authorizeServerRequest, resolveRequestPrincipal } from './authorization.js';
import { createApiClient, type ApiClient, type ApiClientOptions } from './client.js';
import type { ServiceContainer } from './container.js';
import { optionalServerContext, runWithServerApplicationScope, type RenderFabricInvalidationInput, type ServerApplicationScope } from './context.js';
import { executeServerPipeline } from './guards.js';
import { createCronScheduler, createJobQueue, type CronScheduleDefinition, type CronScheduler, type EnqueueJobOptions, type JobDefinition, type JobQueue } from './events.js';
import { compileServerModules, type CompiledModuleGraph, type ServerModule } from './modules.js';
import { createOpenApiHandler, type OpenApiHandlerOptions } from './openapi.js';
import type { ExceptionFilter } from './problem.js';
import { createServerPlatform, type ServerPlatformApplication, type ServerPlatformOptions } from './platform.js';

export type VXServerOpenApiOptions = Partial<OpenApiHandlerOptions>;

export interface VXServerApplicationOptions<
  TLocals extends Record<string, unknown> = Record<string, unknown>,
  TSession extends Record<string, unknown> = Record<string, unknown>,
  TModule extends ServerModule<any, any> = ServerModule<any, any>
> extends Omit<ServerApplicationOptions, 'routes'> {
  /** Optional UI route records (`.vx` pages/layouts). Omit for standalone API / microservice applications. */
  routes?: ServerApplicationOptions['routes'];
  platform?: ServerPlatformOptions<TLocals, TSession>;
  /** Optional root domain module (controllers, DI services, guards, interceptors) mounted on the server platform. */
  module?: TModule;
  /** Optional standalone DI service container exposed to `.vx` `@query`/`@action`, `loader.ts`, and `endpoint.ts`. */
  container?: ServiceContainer;
  /** Optional exception filters applied to modular controller routes. */
  exceptionFilters?: readonly ExceptionFilter[];
  /** Optional OpenAPI 3.1 spec + interactive Explorer (`/api/openapi.json` and `/api/docs`). */
  openapi?: boolean | VXServerOpenApiOptions;
  /** Optional observer invoked whenever Render Fabric cache tags or queries are invalidated. */
  onInvalidate?: (invalidation: RenderFabricInvalidationInput) => unknown;
  /** Optional background jobs registered with the application job queue. */
  jobs?: readonly JobDefinition<any, any>[];
  /** Optional custom job queue instance for this server application. */
  jobQueue?: JobQueue;
  /** Optional cron schedules registered with the application cron scheduler. */
  schedules?: readonly CronScheduleDefinition[];
  /** Alias for `schedules` (`defineCron` definitions). */
  crons?: readonly CronScheduleDefinition[];
  /** Optional custom cron scheduler instance for this server application. */
  cronScheduler?: CronScheduler;
}

export interface VXServerApplication<TModule extends ServerModule<any, any> = never> extends ServerApplication {
  readonly moduleGraph?: CompiledModuleGraph;
  readonly container?: ServiceContainer;
  readonly jobQueue: JobQueue;
  readonly cronScheduler: CronScheduler;
  /** Creates an in-process `ApiClient` bound directly to this server application and typed to its root `module`. */
  createApiClient<TContract = TModule>(options?: Partial<ApiClientOptions>): ApiClient<TContract>;
  waitForBackgroundWork(): Promise<void>;
  shutdown?(): Promise<void>;
}

/** Defines a typed server configuration that can be exported from `src/server.ts`. */
export function defineServerConfig<
  TLocals extends Record<string, unknown> = Record<string, unknown>,
  TSession extends Record<string, unknown> = Record<string, unknown>,
  TModule extends ServerModule<any, any> = ServerModule<any, any>
>(config: Partial<VXServerApplicationOptions<TLocals, TSession, TModule>>): Partial<VXServerApplicationOptions<TLocals, TSession, TModule>> {
  return Object.freeze({ ...config });
}

export function createServerApplication<
  TLocals extends Record<string, unknown> = Record<string, unknown>,
  TSession extends Record<string, unknown> = Record<string, unknown>,
  TModule extends ServerModule<any, any> = never
>(
  options: VXServerApplicationOptions<TLocals, TSession, TModule>
): VXServerApplication<TModule> {
  const {
    platform: platformOptions,
    module: rootModule,
    container: explicitContainer,
    exceptionFilters,
    openapi,
    onInvalidate,
    jobs: registeredJobs,
    jobQueue: explicitJobQueue,
    schedules: registeredSchedules,
    crons: registeredCrons,
    cronScheduler: explicitCronScheduler,
    ...routerOptions
  } = options;
  const compiledModules = rootModule
    ? compileServerModules(rootModule, {
      ...(routerOptions.basePath ? { basePath: routerOptions.basePath } : {}),
      ...(exceptionFilters ? { exceptionFilters } : {}),
      ...(routerOptions.endpoints?.length
        ? {
          existingEndpoints: routerOptions.endpoints.map((endpoint) => ({
            id: endpoint.id,
            path: endpoint.path,
            methods: endpoint.methods,
            source: `endpoint:${endpoint.id}`
          }))
        }
        : {})
    })
    : undefined;
  const activeContainer = explicitContainer ?? compiledModules?.container;
  const openApiConfig: VXServerOpenApiOptions | undefined = openapi === true ? {} : openapi || undefined;
  const openApiHandler = openApiConfig && (compiledModules || openApiConfig.endpoints?.length || routerOptions.endpoints?.length)
    ? createOpenApiHandler(compiledModules, {
      title: openApiConfig.title ?? 'VX Server API',
      version: openApiConfig.version ?? '1.0.0',
      ...(openApiConfig.description ? { description: openApiConfig.description } : {}),
      ...(openApiConfig.termsOfService ? { termsOfService: openApiConfig.termsOfService } : {}),
      ...(openApiConfig.contact ? { contact: openApiConfig.contact } : {}),
      ...(openApiConfig.license ? { license: openApiConfig.license } : {}),
      ...(openApiConfig.basePath ? { basePath: openApiConfig.basePath } : routerOptions.basePath ? { basePath: routerOptions.basePath } : {}),
      ...(openApiConfig.servers ? { servers: openApiConfig.servers } : {}),
      ...(openApiConfig.tags ? { tags: openApiConfig.tags } : {}),
      ...(openApiConfig.securitySchemes ? { securitySchemes: openApiConfig.securitySchemes } : {}),
      ...(openApiConfig.security ? { security: openApiConfig.security } : {}),
      ...(openApiConfig.endpoints ? { endpoints: openApiConfig.endpoints } : {}),
      ...(openApiConfig.runtimeEndpoints
        ? { runtimeEndpoints: openApiConfig.runtimeEndpoints }
        : routerOptions.endpoints?.length
          ? { runtimeEndpoints: routerOptions.endpoints }
          : {}),
      ...(openApiConfig.specPath ? { specPath: openApiConfig.specPath } : {}),
      ...(openApiConfig.docsPath ? { docsPath: openApiConfig.docsPath } : {}),
      ...(openApiConfig.ui ? { ui: openApiConfig.ui } : {})
    })
    : undefined;

  let initializedPromise: Promise<void> | undefined;
  const ensureInitialized = (): Promise<void> | undefined => {
    if (!activeContainer) return undefined;
    initializedPromise ??= activeContainer.init();
    return initializedPromise;
  };

  const router = createRouterApplication({
    ...routerOptions,
    routes: routerOptions.routes ?? [],
    resolveSessionId: routerOptions.resolveSessionId ?? (() => optionalServerContext()?.session?.id),
    createLocals: async (request) => {
      const resolved = routerOptions.createLocals
        ? await routerOptions.createLocals(request)
        : (optionalServerContext()?.locals ?? ({} as TLocals));
      if (resolved && typeof resolved === 'object') {
        const clone = Object.assign({}, resolved);
        Object.defineProperty(clone, '__vxDispatchRequest', {
          value: (req: Request) => handleRequest(req),
          enumerable: true,
          configurable: true
        });
        return Object.freeze(clone) as TLocals;
      }
      return resolved;
    },
    scheduleBackgroundTask: routerOptions.scheduleBackgroundTask ?? ((task) => optionalServerContext()?.waitUntil(task)),
    authorizeAction:
      routerOptions.authorizeAction ??
      (async ({ action }) => {
        if (action.authorization === 'public') return true;
        const ctx = optionalServerContext();
        if (!ctx) return false;
        return authorizeServerRequest(ctx, {
          authenticated: true,
          ...(action.roles?.length ? { roles: action.roles } : {}),
          ...(action.permissions?.length ? { permissions: action.permissions } : {})
        });
      }),
    authorizeForm:
      routerOptions.authorizeForm ??
      (() => {
        const ctx = optionalServerContext();
        if (!ctx) return false;
        return Boolean(resolveRequestPrincipal(ctx));
      }),
    ...(routerOptions.verifyActionCsrf
      ? { verifyActionCsrf: routerOptions.verifyActionCsrf }
      : routerOptions.csrfSecret
        ? {
            verifyActionCsrf: (incoming, action) => {
              if (action.csrf !== 'required') return true;
              const token = incoming.headers.get('x-vx-csrf-token') ?? incoming.headers.get('x-vx-csrf');
              if (!token) return false;
              const ctx = optionalServerContext();
              const binding = ctx?.session?.id ?? (ctx ? resolveRequestPrincipal(ctx)?.id : undefined);
              if (!binding) return false;
              return verifyCsrfToken(token, {
                secret: routerOptions.csrfSecret!,
                binding
              });
            }
          }
        : {}),
    onError(error, request) {
      optionalServerContext()?.logger.error('VX router request failed.', error, { url: request.url });
      routerOptions.onError?.(error, request);
    }
  });

  const dispatchInvalidateCache = async (invalidation: RenderFabricInvalidationInput) => {
    await onInvalidate?.(invalidation);
    let total = 0;
    if (invalidation.tags?.length || invalidation.queries?.length || invalidation.path) {
      total += await router.invalidateCache({
        ...(invalidation.path ? { path: invalidation.path } : {}),
        ...(invalidation.tags?.length ? { tags: invalidation.tags } : {}),
        ...(invalidation.queries?.length ? { queries: invalidation.queries } : {})
      });
    }
    if (invalidation.paths?.length) {
      for (const entry of invalidation.paths) {
        const pathValue = typeof entry === 'string' ? entry : entry.path;
        total += await router.invalidateCache({ path: pathValue });
      }
    }
    return total;
  };

  const activeJobQueue = explicitJobQueue ?? createJobQueue({ onInvalidate: dispatchInvalidateCache });
  for (const job of registeredJobs ?? []) {
    activeJobQueue.register(job);
  }

  const activeCronScheduler =
    explicitCronScheduler ??
    createCronScheduler({
      schedules: [...(registeredSchedules ?? []), ...(registeredCrons ?? [])],
      onInvalidate: dispatchInvalidateCache
    });
  if (explicitCronScheduler) {
    for (const schedule of [...(registeredSchedules ?? []), ...(registeredCrons ?? [])]) {
      activeCronScheduler.register(schedule);
    }
  }

  let handleRequest: (request: Request) => Promise<Response>;

  const applicationScope: ServerApplicationScope = Object.freeze({
    ...(activeContainer ? { container: activeContainer } : {}),
    invalidateCache: dispatchInvalidateCache,
    dispatchRequest: (request: Request) => handleRequest(request),
    enqueueJob: (job: unknown, payload: unknown, enqueueOptions?: unknown) =>
      activeJobQueue.enqueue(
        job as JobDefinition<any, any> | string,
        payload,
        enqueueOptions as EnqueueJobOptions | undefined
      )
  });

  const createBoundApiClient = <TContract = TModule>(clientOptions: Partial<ApiClientOptions> = {}): ApiClient<TContract> =>
    createApiClient<TContract>({
      baseUrl: clientOptions.baseUrl ?? 'http://vx.local',
      ...(clientOptions.defaultHeaders ? { defaultHeaders: clientOptions.defaultHeaders } : {}),
      ...(clientOptions.throwOnError !== undefined ? { throwOnError: clientOptions.throwOnError } : {}),
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const req = input instanceof Request ? input : new Request(String(input), init);
        return handleRequest(req);
      }
    });

  if (!platformOptions && !compiledModules && !openApiHandler && !activeContainer) {
    handleRequest = (request) => runWithServerApplicationScope(applicationScope, () => router.handle(request));
    return {
      ...router,
      jobQueue: activeJobQueue,
      cronScheduler: activeCronScheduler,
      invalidateCache: dispatchInvalidateCache,
      createApiClient: createBoundApiClient,
      handle: handleRequest,
      render(path, init = {}) {
        const url = new URL(path, 'http://vx.local');
        return handleRequest(new Request(url, init));
      },
      async waitForBackgroundWork() {
        await Promise.all([router.waitForBackgroundWork(), activeJobQueue.drain()]);
      },
      async shutdown() {
        await activeCronScheduler.stop();
        await Promise.all([router.waitForBackgroundWork(), activeJobQueue.drain()]);
      }
    };
  }

  const platform: ServerPlatformApplication<TLocals, TSession> = createServerPlatform(
    async (context) =>
      runWithServerApplicationScope(applicationScope, async () => {
        if (openApiHandler) {
          const docsResponse = await openApiHandler.dispatch(context);
          if (docsResponse) return docsResponse;
        }
        await ensureInitialized();
        if (compiledModules) {
          const moduleResponse = await compiledModules.dispatch(context);
          if (moduleResponse) {
            if (moduleResponse.status < 400) {
              const collected = context.runtime.invalidationSnapshot();
              if (collected.tags.length > 0 || collected.queries.length > 0 || collected.paths?.length) {
                await dispatchInvalidateCache({
                  ...(collected.tags.length ? { tags: collected.tags } : {}),
                  ...(collected.queries.length ? { queries: collected.queries } : {}),
                  ...(collected.paths?.length ? { paths: collected.paths } : {})
                });
              }
            }
            return moduleResponse;
          }
        }
        const hasRootPipeline = Boolean(
          rootModule?.guards?.length || rootModule?.interceptors?.length || exceptionFilters?.length
        );
        const executeRouterRequest = () => router.handle(context.request);
        const routerResponse = hasRootPipeline
          ? await executeServerPipeline({
              context,
              params: Object.freeze({}),
              ...(activeContainer ? { container: activeContainer } : {}),
              guards: rootModule?.guards ?? [],
              interceptors: rootModule?.interceptors ?? [],
              exceptionFilters: exceptionFilters ?? [],
              handler: executeRouterRequest
            })
          : await executeRouterRequest();
        if (routerResponse.status < 400) {
          const collected = context.runtime.invalidationSnapshot();
          if (collected.tags.length > 0 || collected.queries.length > 0 || collected.paths?.length) {
            await dispatchInvalidateCache({
              ...(collected.tags.length ? { tags: collected.tags } : {}),
              ...(collected.queries.length ? { queries: collected.queries } : {}),
              ...(collected.paths?.length ? { paths: collected.paths } : {})
            });
          }
        }
        return routerResponse;
      }),
    platformOptions ?? {}
  );

  handleRequest = (request) => platform.handle(request);

  return {
    ...(compiledModules ? { moduleGraph: compiledModules } : {}),
    ...(activeContainer ? { container: activeContainer } : {}),
    jobQueue: activeJobQueue,
    cronScheduler: activeCronScheduler,
    createApiClient: createBoundApiClient,
    handle: handleRequest,
    render(path, init = {}) {
      const url = new URL(path, 'http://vx.local');
      return handleRequest(new Request(url, init));
    },
    clearIncrementalCache: (path) => router.clearIncrementalCache(path),
    invalidateCache: dispatchInvalidateCache,
    renderDependencySnapshot: () => router.renderDependencySnapshot(),
    renderDiagnosticsSnapshot: () => router.renderDiagnosticsSnapshot(),
    renderDiagnosticsSummary: () => router.renderDiagnosticsSummary(),
    clearRenderDiagnostics: () => router.clearRenderDiagnostics(),
    renderInspectorSnapshot: (sinceSequence) => router.renderInspectorSnapshot(sinceSequence),
    async waitForBackgroundWork() {
      await Promise.all([platform.waitForBackgroundWork(), router.waitForBackgroundWork(), activeJobQueue.drain()]);
    },
    async shutdown() {
      await activeCronScheduler.stop();
      await Promise.all([platform.waitForBackgroundWork(), router.waitForBackgroundWork(), activeJobQueue.drain()]);
      if (activeContainer) await activeContainer.shutdown();
    }
  };
}
