import { AsyncLocalStorage } from 'node:async_hooks';
import { optionalServerRequest, runWithServerRequest, type RequestRuntime } from '@vx-foundation/runtime/server';
import { resolveActiveTenant, type ServerTenantContext } from './authorization.js';
import { createApiClient, type ApiClient, type ApiClientOptions } from './client.js';
import type { DependencyKey, InferDependency, ServiceContainer } from './container.js';
import type { ServerRequestContext } from './types.js';

export interface RenderFabricInvalidationInput {
  readonly path?: string;
  readonly paths?: readonly (string | { readonly path: string; readonly scope?: 'page' | 'layout' })[];
  readonly tags?: readonly string[];
  readonly queries?: readonly string[];
}

export interface ServerApplicationScope {
  readonly container?: ServiceContainer;
  readonly invalidateCache?: (invalidation: RenderFabricInvalidationInput) => Promise<number>;
  readonly dispatchRequest?: (request: Request) => Promise<Response>;
  readonly enqueueJob?: (job: unknown, payload: unknown, options?: unknown) => string;
}

const contextStorage = new AsyncLocalStorage<ServerRequestContext>();
const applicationScopeStorage = new AsyncLocalStorage<ServerApplicationScope>();

export function runWithServerContext<T>(context: ServerRequestContext, operation: () => T): T {
  return contextStorage.run(context, () => {
    const existing = optionalServerRequest();
    if (existing?.runtime === context.runtime) {
      return operation();
    }
    return runWithServerRequest(
      {
        request: context.request,
        runtime: context.runtime,
        params: Object.freeze({}),
        locals: context.locals as Record<string, unknown>,
        signal: context.signal
      },
      operation
    );
  });
}

export function currentServerContext(): ServerRequestContext {
  const context = contextStorage.getStore();
  if (!context) throw new Error('No active VX server platform context.');
  return context;
}

export function optionalServerContext(): ServerRequestContext | undefined {
  return contextStorage.getStore();
}

export function runWithServerApplicationScope<T>(scope: ServerApplicationScope, operation: () => T): T {
  const parent = applicationScopeStorage.getStore();
  const merged: ServerApplicationScope = parent
    ? Object.freeze({
        ...(parent.container ? { container: parent.container } : {}),
        ...(parent.invalidateCache ? { invalidateCache: parent.invalidateCache } : {}),
        ...(parent.dispatchRequest ? { dispatchRequest: parent.dispatchRequest } : {}),
        ...(parent.enqueueJob ? { enqueueJob: parent.enqueueJob } : {}),
        ...(scope.container ? { container: scope.container } : {}),
        ...(scope.invalidateCache ? { invalidateCache: scope.invalidateCache } : {}),
        ...(scope.dispatchRequest ? { dispatchRequest: scope.dispatchRequest } : {}),
        ...(scope.enqueueJob ? { enqueueJob: scope.enqueueJob } : {})
      })
    : Object.freeze({ ...scope });
  return applicationScopeStorage.run(merged, operation);
}

export function optionalServerApplicationScope(): ServerApplicationScope | undefined {
  return applicationScopeStorage.getStore();
}

export function optionalServiceContainer(): ServiceContainer | undefined {
  return applicationScopeStorage.getStore()?.container;
}

export function currentServiceContainer(): ServiceContainer {
  const container = optionalServiceContainer();
  if (!container) {
    throw new Error('No active VX service container in the current server execution scope.');
  }
  return container;
}

/**
 * Resolves a service from the active VX application container inside any `.vx` `@query`,
 * `@action`, `loader.ts`, `middleware.ts`, `endpoint.ts`, or modular controller route.
 */
export async function resolveService<TKey extends DependencyKey>(key: TKey): Promise<InferDependency<TKey>> {
  const container = currentServiceContainer();
  return container.resolve(key, optionalServerContext());
}

export const useService = resolveService;

const FORWARDED_INTERNAL_HEADERS = [
  'authorization',
  'cookie',
  'x-api-key',
  'x-tenant-id',
  'x-vx-csrf-token',
  'x-vx-csrf',
  'traceparent',
  'origin'
] as const;

/**
 * Returns an in-process `ApiClient` that dispatches directly to the active VX server's
 * `Controller` and `Endpoint` routes without TCP/HTTP network overhead while preserving the
 * full Backend pipeline (Guards, Pipes, Interceptors, Tenant isolation, and Render Fabric invalidations).
 * Ideal for calling Backend API routes from Full-Stack `.vx` `@server query`, `@server action`, and `loader.ts`.
 */
export function useApiClient<TContract = never>(options: Partial<ApiClientOptions> = {}): ApiClient<TContract> {
  const scope = applicationScopeStorage.getStore();
  if (!scope?.dispatchRequest) {
    throw new Error('No active VX server application dispatch scope available for useApiClient().');
  }
  const activeContext = optionalServerContext();
  const sourceRequest = activeContext?.request ?? optionalServerRequest()?.request;
  const baseUrl = options.baseUrl ?? (sourceRequest ? new URL(sourceRequest.url).origin : 'http://vx.local');

  return createApiClient<TContract>({
    baseUrl,
    ...(options.throwOnError !== undefined ? { throwOnError: options.throwOnError } : {}),
    defaultHeaders: async () => {
      const merged = new Headers();
      if (sourceRequest) {
        for (const headerName of FORWARDED_INTERNAL_HEADERS) {
          const val = sourceRequest.headers.get(headerName);
          if (val) merged.set(headerName, val);
        }
      }
      if (options.defaultHeaders) {
        const extra = new Headers(
          typeof options.defaultHeaders === 'function' ? await options.defaultHeaders() : options.defaultHeaders
        );
        extra.forEach((v, k) => merged.set(k, v));
      }
      return merged;
    },
    fetch: (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      return scope.dispatchRequest!(req);
    }
  });
}

/**
 * Returns the active `RequestRuntime` from either `@vx-foundation/server` or `@vx-foundation/runtime/server`
 * (`.vx` `@query`, `@action`, `loader.ts`, `middleware.ts`, `endpoint.ts`).
 */
export function activeRequestRuntime(): RequestRuntime | undefined {
  return optionalServerContext()?.runtime ?? optionalServerRequest()?.runtime;
}

/**
 * Invalidates VX Render Fabric cache entries by `tags`, `queries`, or `path` from any server
 * service, endpoint, `@action`, or controller route.
 */
export async function invalidateRenderCache(invalidation: RenderFabricInvalidationInput): Promise<number> {
  const runtime = activeRequestRuntime();
  if (runtime) {
    if (invalidation.tags?.length) {
      runtime.invalidateTags(invalidation.tags);
    }
    if (invalidation.queries?.length) {
      for (const queryName of invalidation.queries) {
        runtime.invalidateQuery(queryName);
      }
    }
    if (invalidation.path) {
      runtime.invalidatePath(invalidation.path, 'page');
    }
    if (invalidation.paths?.length) {
      for (const entry of invalidation.paths) {
        if (typeof entry === 'string') {
          runtime.invalidatePath(entry, 'page');
        } else {
          runtime.invalidatePath(entry.path, entry.scope ?? 'page');
        }
      }
    }
  }
  const coordinator = applicationScopeStorage.getStore()?.invalidateCache;
  if (coordinator) {
    let total = 0;
    if (invalidation.tags?.length || invalidation.queries?.length || invalidation.path) {
      total += await coordinator({
        ...(invalidation.path ? { path: invalidation.path } : {}),
        ...(invalidation.tags?.length ? { tags: invalidation.tags } : {}),
        ...(invalidation.queries?.length ? { queries: invalidation.queries } : {})
      });
    }
    if (invalidation.paths?.length) {
      for (const entry of invalidation.paths) {
        const pathValue = typeof entry === 'string' ? entry : entry.path;
        total += await coordinator({ path: pathValue });
      }
    }
    return total;
  }
  return 0;
}

/**
 * Returns the active `ServerTenantContext` from the current request execution scope if one was
 * resolved by `createTenantGuard`.
 */
export function optionalTenant(context?: Pick<ServerRequestContext, 'locals'>): ServerTenantContext | undefined {
  const target = context ?? optionalServerContext();
  return target ? resolveActiveTenant(target) : undefined;
}

/**
 * Returns the active `ServerTenantContext` or throws if the request is not executing inside a
 * tenant boundary.
 */
export function currentTenant(context?: Pick<ServerRequestContext, 'locals'>): ServerTenantContext {
  const tenant = optionalTenant(context);
  if (!tenant) {
    throw new Error('No active VX tenant context in the current server execution scope.');
  }
  return tenant;
}

/**
 * Prefixes Render Fabric cache tags with `tenant:{tenantId}:` so SSR page and fragment caches
 * are deterministically isolated per tenant.
 */
export function scopeTagsForTenant(tenantId: string, tags: readonly string[]): readonly string[] {
  const cleanTenant = tenantId.trim();
  if (!cleanTenant) throw new TypeError('Tenant ID cannot be empty when scoping Render Fabric cache tags.');
  const prefix = `tenant:${cleanTenant}:`;
  return Object.freeze(tags.map((tag) => (tag.startsWith(prefix) ? tag : `${prefix}${tag}`)));
}

/**
 * Invalidates VX Render Fabric cache tags and queries scoped exclusively to the given `tenantId`
 * (or the currently active request tenant when `tenantId` is omitted), preventing cross-tenant
 * cache stampedes in multi-tenant SaaS applications.
 */
export async function invalidateTenantRenderCache(
  invalidation: RenderFabricInvalidationInput,
  tenantId?: string
): Promise<number> {
  const resolvedTenantId = tenantId ?? currentTenant().id;
  const scopedTags = invalidation.tags?.length
    ? scopeTagsForTenant(resolvedTenantId, invalidation.tags)
    : undefined;
  const scopedQueries = invalidation.queries?.length
    ? invalidation.queries.map((q) => (q.startsWith(`tenant:${resolvedTenantId}:`) ? q : `tenant:${resolvedTenantId}:${q}`))
    : undefined;
  return invalidateRenderCache({
    ...(invalidation.path ? { path: invalidation.path } : {}),
    ...(scopedTags ? { tags: scopedTags } : {}),
    ...(scopedQueries ? { queries: scopedQueries } : {})
  });
}
