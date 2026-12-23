import {
  createRequestRuntime,
  createServerRenderContext,
  dehydrateQueryClient,
  serializeServerValue,
  runWithServerRequest,
  type ServerRenderContext
} from '@vx-foundation/runtime/server';
import type { RuntimeServerRouteRecord, RouteLocation } from '../types.js';
import { createRouteLocation, matchRoute } from './matcher.js';
import { executeEdgeMiddleware } from './edge-middleware.js';
import { executeRoutePipeline, isRedirectResult } from './lifecycle.js';
import { decodeRouteSearch, normalizeRoutePathname } from './search.js';
import { loadServerRouteModules, renderServerRouteBranch, routeProps } from './server-rendering.js';
import { resolveDraftModeStatus } from './draft-mode.js';
import { resolveRequestLocale, type ResolvedRequestLocale } from './i18n.js';
import { resolveRouteCachePolicy } from './cache.js';
import type { RenderFragmentCacheStore } from './fragment-cache.js';
import {
  canServeNavigationPayloadStaleOnError,
  createNavigationPayloadCacheEntry,
  navigationPayloadCacheState,
  type NavigationPayload,
  type NavigationPayloadCacheEntry,
  type NavigationPayloadCacheStatus,
  type NavigationPayloadCacheStore,
  type NavigationPayloadRedirect
} from './navigation-payload.js';
import type { ServerApplicationOptions } from './server-contract.js';
import { authenticatingSessionId, evaluateRouteAccess } from './server-access.js';
import { interpolateRedirect, requestId, securityHeaders, stripBasePath } from './server-http.js';
import type { RenderFabricDiagnostics } from './observability.js';
import { renderFabricCacheKeyFingerprint } from './observability.js';
import { createFragmentCacheObserver } from './server-observability.js';

interface NavigationPayloadHandlerOptions {
  routes: readonly RuntimeServerRouteRecord[];
  basePath: string;
  application: ServerApplicationOptions;
  payloadCache: NavigationPayloadCacheStore;
  fragmentCache: RenderFragmentCacheStore;
  bindRouteDependencies(routeId: string, tags: readonly string[], fragmentIds: readonly string[]): void;
  bindPayloadDependency(routeId: string, tags: readonly string[]): void;
  diagnostics: RenderFabricDiagnostics;
  reportError(error: unknown, request: Request): void;
}

export function createNavigationPayloadHandler(options: NavigationPayloadHandlerOptions): (request: Request, url: URL) => Promise<Response> {
  const revalidations = new Map<string, Promise<void>>();

  /** The language a document request for this page would render in: its prefix, else the visitor's cookie or headers. */
  function payloadLocale(request: Request, pageURL: URL): ResolvedRequestLocale | undefined {
    const i18n = options.application.i18n;
    if (!i18n) return undefined;
    const logicalPath = stripBasePath(pageURL.pathname, options.basePath);
    return logicalPath === undefined ? undefined : resolveRequestLocale(request, pageURL, i18n, logicalPath, options.basePath);
  }

  return async function handleNavigationPayload(request: Request, url: URL): Promise<Response> {
    const diagnosticRequestId = requestId();
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: securityHeaders({ allow: 'GET, HEAD', 'cache-control': 'no-store' }) });
    }
    const target = resolvePayloadTarget(url);
    if (!target) return payloadError(400, 'VX_NAVIGATION_TARGET', 'Navigation payload requires a same-origin relative href.');
    const targetLocale = payloadLocale(request, target);
    const matchedPath = targetLocale ? targetLocale.pathnameWithoutLocale : stripBasePath(target.pathname, options.basePath);
    const match = matchedPath === undefined ? null : matchRoute(matchedPath, options.routes);
    if (!match) return payloadError(404, 'VX_NAVIGATION_ROUTE', 'Navigation route was not found.');
    const route = match.route;
    if (!route.pagePath || !route.loadPage) return payloadError(404, 'VX_NAVIGATION_PAGE', 'Navigation route does not provide a page.');
    if ((route.forms?.length ?? 0) > 0) return payloadError(409, 'VX_NAVIGATION_FORM_ROUTE', 'Routes with server forms currently require document navigation.');

    const canonicalPath = normalizeRoutePathname(matchedPath!, route.policy.navigation?.trailingSlash ?? 'never');
    if (canonicalPath !== matchedPath) {
      const localizedPath = targetLocale?.hasExplicitLocalePrefix ? `/${targetLocale.locale}${canonicalPath === '/' ? '' : canonicalPath}` : canonicalPath;
      target.pathname = options.basePath ? `${options.basePath}${localizedPath === '/' ? '' : localizedPath}` || '/' : localizedPath;
    }
    let location: RouteLocation;
    try {
      const raw = createRouteLocation(route, target, match.params);
      location = Object.freeze({ ...raw, searchValues: decodeRouteSearch(raw.search, route.policy.search) });
    } catch (error) {
      return payloadError(400, 'VX_NAVIGATION_SEARCH', error instanceof Error ? error.message : 'Invalid route search parameters.');
    }

    // The payload carries the same page a document request would, so the application middleware must see the page URL:
    // otherwise a guard on `/admin` is skipped by asking for `/_vx/navigation?href=/admin`.
    if (options.application.middleware) {
      const guarded = await executeEdgeMiddleware(options.application.middleware, {
        request: createNavigationRouteRequest(request, location.url),
        url: location.url,
        basePath: options.basePath,
        signal: request.signal,
        waitUntil: (promise) => {
          const task = Promise.resolve(promise).then(() => undefined, () => undefined);
          try { options.application.scheduleBackgroundTask?.(task); } catch (error) { options.reportError(error, request); }
        }
      });
      if (guarded.kind === 'respond' && guarded.response) {
        const redirectLocation = guarded.response.headers.get('location');
        if (redirectLocation && guarded.response.status >= 300 && guarded.response.status < 400) {
          const destination = new URL(redirectLocation, location.url);
          const redirect: NavigationPayloadRedirect = Object.freeze({
            redirect: destination.origin === location.url.origin ? `${destination.pathname}${destination.search}${destination.hash}` : destination.href,
            status: guarded.response.status
          });
          return payloadResponse(serializeServerValue(createPayload(route.id, location, Object.freeze({}), emptyQueries(), [], [], redirect)), request.method === 'HEAD', 'bypass');
        }
        return payloadError(guarded.response.status >= 400 ? guarded.response.status : 409, 'VX_NAVIGATION_MIDDLEWARE', 'The application middleware answered this navigation; it requires document navigation.');
      }
      if (guarded.kind === 'rewrite') return payloadError(409, 'VX_NAVIGATION_MIDDLEWARE', 'The application middleware rewrites this navigation; it requires document navigation.');
    }

    if (route.policy.redirect) {
      const redirect: NavigationPayloadRedirect = Object.freeze({
        redirect: interpolateRedirect(route.policy.redirect.to, match.params),
        status: route.policy.redirect.status,
        replace: route.policy.redirect.replace
      });
      return payloadResponse(serializeServerValue(createPayload(route.id, location, Object.freeze({}), emptyQueries(), [], [], redirect)), request.method === 'HEAD', 'bypass');
    }

    const routeRequest = createNavigationRouteRequest(request, location.url);
    const sessionId = await options.application.resolveSessionId?.(routeRequest);
    const baseLocals = await options.application.createLocals?.(routeRequest) ?? Object.freeze({});
    const accessResponse = evaluateRouteAccess({
      access: route.policy.access,
      request: routeRequest,
      url: location.url,
      basePath: options.basePath,
      sessionId: authenticatingSessionId(sessionId, options.application.anonymousSessions),
      locals: baseLocals
    });
    if (accessResponse) {
      const redirectLocation = accessResponse.headers.get('location');
      if (redirectLocation) {
        const redirect: NavigationPayloadRedirect = Object.freeze({
          redirect: redirectLocation,
          status: accessResponse.status,
          replace: true
        });
        return payloadResponse(serializeServerValue(createPayload(route.id, location, Object.freeze({}), emptyQueries(), [], [], redirect)), request.method === 'HEAD', 'bypass');
      }
      return payloadError(accessResponse.status, accessResponse.status === 401 ? 'VX_UNAUTHORIZED' : 'VX_FORBIDDEN', 'Access denied by route access policy.');
    }

    const draftStatus = resolveDraftModeStatus(routeRequest, options.application.draftMode);
    const policy = resolveRouteCachePolicy(route.policy);
    const cacheKey = draftStatus.isEnabled ? undefined : await resolvePayloadCacheKey(routeRequest, route, location, sessionId);
    const cached = cacheKey ? await options.payloadCache.get(cacheKey) : undefined;
    const state = cached ? navigationPayloadCacheState(cached, policy) : undefined;
    const cacheKeyFingerprint = cacheKey ? renderFabricCacheKeyFingerprint(cacheKey) : undefined;
    if (!cacheKey) options.diagnostics.emit({ scope: 'navigation-payload', action: 'bypass', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, reason: draftStatus.isEnabled ? 'draft-mode' : payloadCacheBypassReason(route, policy, sessionId, routeRequest) });
    else if (!cached) options.diagnostics.emit({ scope: 'navigation-payload', action: 'miss', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint });
    if (cached && state === 'fresh') {
      options.diagnostics.emit({ scope: 'navigation-payload', action: 'hit', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: cached.version });
      return cachedPayloadResponse(cached, request.method === 'HEAD', 'hit');
    }
    if (cached && state === 'stale' && cacheKey) {
      options.diagnostics.emit({ scope: 'navigation-payload', action: 'stale', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: cached.version });
      scheduleRevalidation(routeRequest, route, location, sessionId, cacheKey, cached);
      return cachedPayloadResponse(cached, request.method === 'HEAD', 'stale');
    }

    const regenerationLease = cacheKey && options.payloadCache.tryAcquireLease
      ? await options.payloadCache.tryAcquireLease(cacheKey, cacheLeaseTtlMs())
      : undefined;
    if (cacheKey && options.payloadCache.tryAcquireLease) options.diagnostics.emit({ scope: 'navigation-payload', action: regenerationLease ? 'lease-acquired' : 'lease-contended', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, ...(cached ? { cacheVersion: cached.version } : {}) });
    if (cacheKey && options.payloadCache.tryAcquireLease && !regenerationLease) {
      const replacement = await options.payloadCache.waitForEntry?.(cacheKey, cached?.version ?? 0, cacheLeaseWaitMs());
      if (replacement && navigationPayloadCacheState(replacement, policy) !== 'expired') {
        options.diagnostics.emit({ scope: 'navigation-payload', action: 'lease-wait-hit', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: replacement.version });
        options.diagnostics.emit({ scope: 'navigation-payload', action: 'revalidated', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: replacement.version });
        return cachedPayloadResponse(replacement, request.method === 'HEAD', 'revalidated');
      }
    }
    try {
      let generated: GeneratedPayload;
      try {
        generated = await generatePayload(routeRequest, route, location, sessionId, diagnosticRequestId);
      } catch (error) {
        options.reportError(error, routeRequest);
        if (cached && canServeNavigationPayloadStaleOnError(cached, policy)) {
          options.diagnostics.emit({ scope: 'navigation-payload', action: 'stale-if-error', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: cached.version });
          return cachedPayloadResponse(cached, request.method === 'HEAD', 'stale-if-error');
        }
        return payloadError(500, 'VX_NAVIGATION_RENDER', 'Navigation payload generation failed.');
      }

      const body = serializeServerValue(generated.payload);
      if (!cacheKey || policy.strategy === 'none' || generated.middlewareResultUnsupported) {
        return payloadResponse(body, request.method === 'HEAD', 'bypass');
      }
      const entry = createNavigationPayloadCacheEntry({
        key: cacheKey,
        routeId: route.id,
        pathname: location.url.pathname,
        body,
        createdAt: Date.now(),
        tags: [...policy.tags, ...generated.payload.tags],
        version: (cached?.version ?? 0) + 1
      });
      await options.payloadCache.set(cacheKey, entry);
      options.diagnostics.emit({ scope: 'navigation-payload', action: 'write', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: entry.version, tags: entry.tags });
      if (cached) options.diagnostics.emit({ scope: 'navigation-payload', action: 'revalidated', requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint, cacheVersion: entry.version });
      return cachedPayloadResponse(entry, request.method === 'HEAD', cached ? 'revalidated' : 'miss');
    } finally {
      await regenerationLease?.release();
    }
  };

  async function generatePayload(
    request: Request,
    route: RuntimeServerRouteRecord,
    location: RouteLocation,
    sessionId: string | undefined,
    diagnosticRequestId: string
  ): Promise<GeneratedPayload> {
    const resolvedLocale = payloadLocale(request, location.url);
    const locals = Object.freeze({
      ...(await options.application.createLocals?.(request) ?? {}),
      ...(resolvedLocale ? { locale: resolvedLocale.locale, defaultLocale: resolvedLocale.defaultLocale } : {})
    });
    const runtime = createRequestRuntime({
      requestId: diagnosticRequestId,
      applicationId: options.application.applicationId ?? 'vx-application',
      ...(sessionId ? { sessionId } : {}),
      routeId: route.id
    });
    const fragmentCachePartition = await options.application.resolveFragmentCachePartition?.(request, route, location);
    const context = createServerRenderContext({
      runtime,
      routeId: route.id,
      requestURL: location.url,
      hydration: route.policy.render === 'client' ? 'full' : route.policy.hydration,
      streaming: 'blocking',
      signal: request.signal,
      fragmentCache: options.fragmentCache,
      ...(fragmentCachePartition ? { fragmentCachePartition } : {}),
      ...(options.application.scheduleBackgroundTask ? { scheduleBackgroundTask: options.application.scheduleBackgroundTask } : {}),
      ...(options.application.cacheLeaseTtlMs !== undefined ? { fragmentCacheLeaseTtlMs: options.application.cacheLeaseTtlMs } : {}),
      ...(options.application.cacheLeaseWaitMs !== undefined ? { fragmentCacheLeaseWaitMs: options.application.cacheLeaseWaitMs } : {}),
      onFragmentCacheError: (error) => options.reportError(error, request),
      onFragmentCacheEvent: createFragmentCacheObserver(options.diagnostics, diagnosticRequestId, route.id, location.url.pathname)
    });
    try {
      let data: Readonly<Record<string, unknown>> = Object.freeze({});
      let middlewareResult: false | NavigationPayloadRedirect | undefined;
      let middlewareResultUnsupported = false;
      await runWithServerRequest(
        { request, runtime, routeId: route.id, params: location.params, locals, signal: request.signal },
        async () => {
          const pipeline = await executeRoutePipeline({ route, location, signal: request.signal, request, locals, runtime });
          data = pipeline.data;
          if (pipeline.middlewareResult !== undefined) {
            const normalized = normalizeMiddlewareResult(pipeline.middlewareResult, location.url);
            middlewareResult = normalized.result;
            middlewareResultUnsupported = normalized.unsupported;
            if (middlewareResult || middlewareResultUnsupported) return;
          }
          const props = routeProps(location, data);
          const modules = await loadServerRouteModules(route, request.signal);
          if (route.policy.render !== 'client') {
            await renderServerRouteBranch(modules, props, context);
          }
        }
      );
      const queries = dehydrateQueryClient(runtime.queryClient);
      const queryTags = queries.queries.flatMap((entry) => entry.tags ?? []);
      const fragmentIds = context.fragmentIds();
      const tags = Object.freeze([...new Set([...context.fragmentTags(), ...queryTags].map((tag) => tag.trim()).filter(Boolean))].sort());
      options.bindRouteDependencies(route.id, resolveRouteCachePolicy(route.policy).tags, fragmentIds);
      options.bindPayloadDependency(route.id, tags);
      return {
        payload: createPayload(route.id, location, data, queries, fragmentIds, tags, middlewareResult),
        middlewareResultUnsupported
      };
    } finally {
      disposeContext(context, runtime, request);
    }
  }

  async function resolvePayloadCacheKey(
    request: Request,
    route: RuntimeServerRouteRecord,
    location: RouteLocation,
    sessionId: string | undefined
  ): Promise<string | undefined> {
    const policy = resolveRouteCachePolicy(route.policy);
    if (policy.strategy === 'none') return undefined;
    if (policy.scope === 'public' && (sessionId || request.headers.has('authorization') || request.headers.has('cookie'))) return undefined;
    if (options.application.resolveCacheKey) {
      const resolved = await options.application.resolveCacheKey(request, route, location);
      return resolved ? `vxp:${resolved}` : undefined;
    }
    if (policy.scope !== 'public') return undefined;
    const locale = payloadLocale(request, location.url)?.locale;
    return `vxp:${route.id}:${location.url.host}:${locale ? `${locale}:` : ''}${location.url.pathname}${location.url.search}`;
  }

  function cacheLeaseTtlMs(): number { return Math.max(1_000, options.application.cacheLeaseTtlMs ?? 30_000); }
  function cacheLeaseWaitMs(): number { return Math.max(1, options.application.cacheLeaseWaitMs ?? 5_000); }

  function scheduleRevalidation(
    request: Request,
    route: RuntimeServerRouteRecord,
    location: RouteLocation,
    sessionId: string | undefined,
    key: string,
    previous: NavigationPayloadCacheEntry
  ): void {
    if (revalidations.has(key)) return;
    options.diagnostics.emit({ scope: 'navigation-payload', action: 'revalidation-scheduled', routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint: renderFabricCacheKeyFingerprint(key), cacheVersion: previous.version });
    const task = (async () => {
      const lease = await options.payloadCache.tryAcquireLease?.(key, cacheLeaseTtlMs());
      if (options.payloadCache.tryAcquireLease) options.diagnostics.emit({ scope: 'navigation-payload', action: lease ? 'lease-acquired' : 'lease-contended', routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint: renderFabricCacheKeyFingerprint(key), cacheVersion: previous.version });
      if (options.payloadCache.tryAcquireLease && !lease) return;
      try {
        const generated = await generatePayload(createNavigationRouteRequest(request, location.url), route, location, sessionId, requestId());
        if (generated.middlewareResultUnsupported) return;
        const body = serializeServerValue(generated.payload);
        const entry = createNavigationPayloadCacheEntry({
          key,
          routeId: route.id,
          pathname: location.url.pathname,
          body,
          createdAt: Date.now(),
          tags: [...resolveRouteCachePolicy(route.policy).tags, ...generated.payload.tags],
          version: previous.version + 1
        });
        await options.payloadCache.set(key, entry);
        options.diagnostics.emit({ scope: 'navigation-payload', action: 'write', routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint: renderFabricCacheKeyFingerprint(key), cacheVersion: entry.version, tags: entry.tags });
        options.diagnostics.emit({ scope: 'navigation-payload', action: 'revalidated', routeId: route.id, pathname: location.url.pathname, cacheKeyFingerprint: renderFabricCacheKeyFingerprint(key), cacheVersion: entry.version });
      } finally {
        await lease?.release();
      }
    })()
      .catch((error: unknown) => options.reportError(error, request))
      .finally(() => revalidations.delete(key));
    revalidations.set(key, task);
    if (options.application.scheduleBackgroundTask) {
      try { options.application.scheduleBackgroundTask(task); } catch (error) { options.reportError(error, request); }
    } else void task;
  }
}

interface GeneratedPayload {
  payload: NavigationPayload;
  middlewareResultUnsupported: boolean;
}

function createPayload(
  routeId: string,
  location: RouteLocation,
  data: Readonly<Record<string, unknown>>,
  queries: ReturnType<typeof dehydrateQueryClient>,
  fragmentIds: readonly string[],
  tags: readonly string[],
  middlewareResult?: false | NavigationPayloadRedirect
): NavigationPayload {
  return Object.freeze({
    version: 1,
    routeId,
    href: location.url.pathname + location.url.search,
    data,
    queries,
    fragmentIds: Object.freeze([...fragmentIds]),
    tags: Object.freeze([...tags]),
    ...(middlewareResult !== undefined ? { middlewareResult } : {})
  });
}

function createNavigationRouteRequest(incoming: Request, target: URL): Request {
  return new Request(target, {
    method: 'GET',
    headers: incoming.headers,
    signal: incoming.signal
  });
}

function payloadCacheBypassReason(
  route: RuntimeServerRouteRecord,
  policy: ReturnType<typeof resolveRouteCachePolicy>,
  sessionId: string | undefined,
  request: Request
): string {
  if (policy.strategy === 'none') return 'cache-disabled';
  if (policy.scope === 'public' && (sessionId || request.headers.has('authorization') || request.headers.has('cookie'))) return 'request-private';
  if (policy.scope !== 'public') return 'partition-key-unavailable';
  if ((route.forms?.length ?? 0) > 0) return 'server-form-route';
  return 'cache-key-unavailable';
}

function resolvePayloadTarget(url: URL): URL | undefined {
  const href = url.searchParams.get('href');
  if (!href || href.length > 8_192 || !href.startsWith('/') || href.startsWith('//')) return undefined;
  try {
    const target = new URL(href, url.origin);
    return target.origin === url.origin ? target : undefined;
  } catch { return undefined; }
}

function normalizeMiddlewareResult(value: unknown, currentURL: URL): { result?: false | NavigationPayloadRedirect; unsupported: boolean } {
  if (value === false) return { result: false, unsupported: false };
  if (isRedirectResult(value)) {
    return { result: Object.freeze({ redirect: value.redirect, ...(value.status ? { status: value.status } : {}), ...(value.replace !== undefined ? { replace: value.replace } : {}) }), unsupported: false };
  }
  if (value instanceof Response) {
    const location = value.headers.get('location');
    if (location && value.status >= 300 && value.status < 400) {
      const resolved = new URL(location, currentURL);
      return { result: Object.freeze({ redirect: resolved.pathname + resolved.search + resolved.hash, status: value.status, replace: true }), unsupported: false };
    }
  }
  return { unsupported: value !== undefined };
}

function payloadResponse(body: string, head: boolean, status: NavigationPayloadCacheStatus): Response {
  return new Response(head ? null : body, {
    status: 200,
    headers: securityHeaders({
      'content-type': 'application/vnd.vx.navigation+json; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-vx-payload-cache': status
    })
  });
}

function cachedPayloadResponse(entry: NavigationPayloadCacheEntry, head: boolean, status: NavigationPayloadCacheStatus): Response {
  return payloadResponse(entry.body, head, status);
}

function payloadError(status: number, code: string, message: string): Response {
  return new Response(serializeServerValue({ ok: false, error: { code, message } }), {
    status,
    headers: securityHeaders({
      'content-type': 'application/vnd.vx.navigation+json; charset=utf-8',
      'cache-control': 'no-store'
    })
  });
}

function emptyQueries(): ReturnType<typeof dehydrateQueryClient> {
  return { version: 1, queries: [] };
}

function disposeContext(
  context: ServerRenderContext,
  runtime: ReturnType<typeof createRequestRuntime>,
  request: Request
): void {
  const errors: unknown[] = [];
  try { context.dispose(); } catch (error) { errors.push(error); }
  try { runtime.dispose(); } catch (error) { errors.push(error); }
  if (errors.length > 0) {
    // Cleanup errors are surfaced to the caller through the outer request error boundary.
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Failed to dispose VX navigation payload runtime.');
  }
  void request;
}
