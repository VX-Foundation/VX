import { createRequestRuntime, createServerRenderContext, dehydrateQueryClient, dispatchServerAction, dispatchServerStream, optionalServerRequest, verifyCsrfToken, renderDocument, runWithServerRequest, type ServerActionContract, type ServerStreamContract, type ServerRenderContext } from '@vx-foundation/runtime/server';
import { createMemoryFormFlashStore, executeRegisteredServerForm, type FormFlashState } from '@vx-foundation/forms/server';
import type { RouteLocation, RuntimeServerRouteRecord } from '../types.js';
import { createRouteLocation, matchEndpoint, matchRoute } from './matcher.js';
import { executeRoutePipeline, isRedirectResult } from './lifecycle.js';
import { decodeRouteSearch, normalizeRoutePathname } from './search.js';
import { renderRouteMetadata } from './metadata.js';
import { mergeRouteMetadata } from '../metadata-merge.js';
import { resolveSEOMetadata } from '@vx-foundation/seo';
import type { SEOMetadata } from '@vx-foundation/types';
import { MemoryRenderCacheStore, canServeStaleOnError, createRenderCacheEntry, renderCacheState, resolveRouteCachePolicy } from './cache.js';
import { RenderDependencyGraph } from './dependency-graph.js';
import { createServerDependencyBindings } from './server-dependencies.js';
import { MemoryRenderFragmentCacheStore } from './fragment-cache.js';
import { RenderInvalidationCoordinator } from './invalidation.js';
import { MemoryNavigationPayloadCacheStore } from './navigation-payload.js';
import { createNavigationPayloadHandler } from './server-navigation.js';
import { acquireCacheRegeneration, createBackgroundTaskCoordinator } from './cache-coordination.js';
import { createRenderFabricDiagnostics, renderFabricCacheKeyFingerprint } from './observability.js';
import { createCacheTrace, createFragmentCacheObserver, errorMessage, routeCacheBypassReason } from './server-observability.js';
import { createRouteRevalidationScheduler } from './server-route-revalidation.js';
import { createRenderFabricInspectorSnapshot, renderFabricInspectorResponse } from './server-devtools.js';
import type { ServerApplication, ServerApplicationOptions } from './server-contract.js';
export type { ServerApplication, ServerApplicationOptions, ServerEndpointContext } from './server-contract.js';
import { loadServerRouteModules, renderServerRouteBranch, resolveServerRouteMetadata, routeProps } from './server-rendering.js';
import { VX_DRAFT_HEADER_NAME, resolveDraftModeStatus } from './draft-mode.js';
import { executeEdgeMiddleware } from './edge-middleware.js';
import { VX_LOCALE_HEADER_NAME, buildI18nAlternates, resolveRequestLocale } from './i18n.js';
import { authenticatingSessionId, evaluateOperationAccess, evaluateRouteAccess, hasAuthenticatedPrincipal } from './server-access.js';
import { createImageOptimizerHandler } from './image-optimizer.js';
import { createMemoryMutationLedger } from '@vx-foundation/shared';
import { CSRF_BINDING_COOKIE, acceptsHtml, cachedResponse, createNonce, formFlashCookie, formFlashValues, interpolateRedirect, methodNotAllowed, normalizeBasePath, requestCookie, requestId, resolveRedirect, securityHeaders, stripBasePath, withBasePath, withClearedFormFlashCookie, withCookie, withSecurityHeaders } from './server-http.js';
import {
  buildServerDocumentHeaders,
  consumeServerFormFlash,
  handleServerEndpoint,
  handleServerRobots,
  handleServerSitemap,
  renderServerNotFound,
  renderServerRouteError,
  resolveFormReturnURL,
  resolveServerCsrfContext,
  type ServerHandlersEnvironment
} from './server-handlers.js';

export function createServerApplication(options: ServerApplicationOptions): ServerApplication {
  const endpoints = options.endpoints ?? [];
  const basePath = normalizeBasePath(options.basePath);
  const cache = options.cacheStore ?? new MemoryRenderCacheStore();
  const dependencyGraph = options.dependencyGraph ?? new RenderDependencyGraph();
  if (options.renderManifest) dependencyGraph.loadManifest(options.renderManifest);
  const fragmentCache = options.fragmentCacheStore ?? new MemoryRenderFragmentCacheStore();
  const navigationPayloadCache = options.navigationPayloadCacheStore ?? new MemoryNavigationPayloadCacheStore();
  const diagnostics = createRenderFabricDiagnostics(options.observability);
  const devtools = typeof options.devtools === 'boolean' ? { enabled: options.devtools } : options.devtools;
  const applicationId = options.applicationId ?? 'vx-application';
  const invalidationCoordinator = new RenderInvalidationCoordinator({
    graph: dependencyGraph,
    routeCache: cache,
    fragmentCache,
    payloadCache: navigationPayloadCache,
    ...(options.platformCacheBridge ? { platformCache: options.platformCacheBridge } : {}),
    diagnostics
  });
  const { bindRouteDependencies, bindPayloadDependency } = createServerDependencyBindings({
    graph: dependencyGraph,
    routes: options.routes,
    ...(options.renderManifest ? { manifest: options.renderManifest } : {}),
    diagnostics
  });
  const backgroundWork = createBackgroundTaskCoordinator(options.scheduleBackgroundTask);
  const scheduleBackgroundTask = backgroundWork.schedule;
  const runtimeApplicationOptions: ServerApplicationOptions = Object.freeze({ ...options, scheduleBackgroundTask });
  const handleNavigationPayload = createNavigationPayloadHandler({
    routes: options.routes,
    basePath,
    application: runtimeApplicationOptions,
    payloadCache: navigationPayloadCache,
    fragmentCache,
    bindRouteDependencies,
    bindPayloadDependency,
    diagnostics,
    reportError
  });
  const responseRenderMetadata = new WeakMap<Response, Readonly<{ tags: readonly string[]; fragmentIds: readonly string[] }>>();
  const scheduleRouteRevalidation = createRouteRevalidationScheduler({
    cache, diagnostics,
    ...(options.cacheLeaseTtlMs !== undefined ? { cacheLeaseTtlMs: options.cacheLeaseTtlMs } : {}),
    scheduleBackgroundTask,
    render: (request, route, location, sessionId) => renderMatchedRoute(request, route, location, 200, sessionId, Object.freeze({}), requestId()),
    renderTags: (response) => responseRenderMetadata.get(response)?.tags ?? [],
    reportError
  });
  const formFlashStore = options.formFlashStore ?? createMemoryFormFlashStore();
  const mutationLedger = options.mutationLedger ?? createMemoryMutationLedger();
  const handleImageOptimization = createImageOptimizerHandler(options.images);
  const handlersEnv: ServerHandlersEnvironment = {
    options,
    basePath,
    fragmentCache,
    invalidationCoordinator,
    formFlashStore,
    diagnostics,
    scheduleBackgroundTask,
    reportError,
    disposeRenderContext,
    disposeRequestRuntime
  };

  return {
    handle,
    render(path, init = {}) {
      const url = new URL(path, 'http://vx.local');
      return handle(new Request(url, init));
    },
    clearIncrementalCache(path) {
      if (!path) scheduleStoreOperation(invalidationCoordinator.clear());
      else scheduleStoreOperation(invalidationCoordinator.invalidate({ path }));
    },
    invalidateCache(invalidation) {
      return invalidationCoordinator.invalidate(invalidation);
    },
    renderDependencySnapshot() {
      return dependencyGraph.snapshot();
    },
    waitForBackgroundWork: backgroundWork.wait,
    renderDiagnosticsSnapshot: diagnostics.snapshot.bind(diagnostics),
    renderDiagnosticsSummary: diagnostics.summary.bind(diagnostics),
    clearRenderDiagnostics: diagnostics.clear.bind(diagnostics),
    renderInspectorSnapshot(sinceSequence = 0) {
      return createRenderFabricInspectorSnapshot({ applicationId, diagnostics, graph: dependencyGraph, sinceSequence, ...(devtools?.capabilities ? { capabilities: devtools.capabilities } : {}) });
    }
  };

  async function handle(request: Request): Promise<Response> {
    try {
      let activeRequest = request;
      let url = new URL(request.url);
      let middlewareHeaders: Headers | undefined;
      if (options.middleware) {
        const edgeResult = await executeEdgeMiddleware(options.middleware, {
          request: activeRequest,
          url,
          basePath,
          signal: activeRequest.signal,
          waitUntil: (promise) => {
            scheduleBackgroundTask(Promise.resolve(promise).then(() => undefined));
          }
        });
        diagnostics.emit({
          scope: 'edge-middleware',
          action: edgeResult.kind === 'respond' ? 'complete' : 'start',
          pathname: url.pathname,
          reason: edgeResult.kind
        });
        if (edgeResult.kind === 'respond' && edgeResult.response) {
          return withSecurityHeaders(edgeResult.response);
        }
        activeRequest = edgeResult.request;
        url = edgeResult.url;
        middlewareHeaders = edgeResult.responseHeaders;
      }
      const applyMiddlewareHeaders = (response: Response): Response => {
        if (!middlewareHeaders || [...middlewareHeaders.keys()].length === 0) return response;
        const merged = new Headers(response.headers);
        middlewareHeaders.forEach((value, key) => merged.set(key, value));
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
      };
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && url.pathname === '/robots.txt') return applyMiddlewareHeaders(await handleServerRobots(options, activeRequest, url));
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && url.pathname === '/sitemap.xml') return applyMiddlewareHeaders(await handleServerSitemap(options, basePath, activeRequest, url));
      const matchedPath = stripBasePath(url.pathname, basePath);
      if (matchedPath === undefined) return applyMiddlewareHeaders(new Response(activeRequest.method === 'HEAD' ? null : 'Not Found', { status: 404, headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }) }));
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && matchedPath === '/robots.txt') return applyMiddlewareHeaders(await handleServerRobots(options, activeRequest, url));
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && matchedPath === '/sitemap.xml') return applyMiddlewareHeaders(await handleServerSitemap(options, basePath, activeRequest, url));
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && matchedPath === '/_vx/image') {
        const imageResponse = await handleImageOptimization(activeRequest, url);
        diagnostics.emit({
          scope: 'image-optimizer',
          action: imageResponse.status === 304 ? 'hit' : imageResponse.ok ? 'complete' : 'error',
          pathname: url.pathname,
          reason: imageResponse.headers.get('x-vx-image-cache') ?? String(imageResponse.status)
        });
        return applyMiddlewareHeaders(imageResponse);
      }
      if ((activeRequest.method === 'GET' || activeRequest.method === 'HEAD') && matchedPath === '/_vx/devtools/render-fabric') {
        if (devtools?.enabled !== true) return new Response(null, { status: 404, headers: securityHeaders({ 'cache-control': 'no-store' }) });
        const since = Number.parseInt(url.searchParams.get('since') ?? '0', 10);
        return applyMiddlewareHeaders(withSecurityHeaders(renderFabricInspectorResponse(createRenderFabricInspectorSnapshot({
          applicationId, diagnostics, graph: dependencyGraph, sinceSequence: Number.isSafeInteger(since) ? since : 0,
          ...(devtools.capabilities ? { capabilities: devtools.capabilities } : {})
        }), activeRequest.method)));
      }
      if (matchedPath === '/_vx/navigation') return applyMiddlewareHeaders(await handleNavigationPayload(activeRequest, url));
      if (matchedPath.startsWith('/_vx/rpc/')) return applyMiddlewareHeaders(await handleAction(activeRequest));
      if (matchedPath.startsWith('/_vx/stream/')) return applyMiddlewareHeaders(await handleStream(activeRequest));
      if (matchedPath.startsWith('/_vx/form/')) return applyMiddlewareHeaders(await handleForm(activeRequest, url));
      const endpoint = matchEndpoint(matchedPath, endpoints);
      // An endpoint that only writes (POST, PUT...) shares its address with the page that reads: the page answers GET.
      const readRequest = activeRequest.method === 'GET' || activeRequest.method === 'HEAD';
      const endpointReads = endpoint ? endpoint.route.methods.some((method) => method === 'GET' || method === 'HEAD') : false;
      const pageAtSameAddress = endpoint && readRequest && !endpointReads ? Boolean(matchRoute(matchedPath, options.routes)?.route.pagePath) : false;
      if (endpoint && !pageAtSameAddress) return applyMiddlewareHeaders(await handleServerEndpoint(handlersEnv, activeRequest, url, endpoint.route, endpoint.params));
      if (activeRequest.method !== 'GET' && activeRequest.method !== 'HEAD') return applyMiddlewareHeaders(methodNotAllowed('GET, HEAD'));
      return applyMiddlewareHeaders(await handleRoute(activeRequest, url));
    } catch (error) {
      reportError(error, request);
      return new Response(request.method === 'HEAD' ? null : 'Internal Server Error', { status: 500, headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }) });
    }
  }

  async function handleForm(request: Request, url: URL): Promise<Response> {
    const routeId = await ensureActionModules(request);
    const rawMatchedPath = stripBasePath(url.pathname, basePath) ?? url.pathname;
    let formId: string;
    try { formId = decodeURIComponent(rawMatchedPath.slice('/_vx/form/'.length)); }
    catch { return new Response(request.method === 'HEAD' ? null : 'Bad Request', { status: 400, headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }) }); }
    const sessionId = await options.resolveSessionId?.(request);
    const baseLocals = await options.createLocals?.(request) ?? Object.freeze({});
    const draftStatus = resolveDraftModeStatus(request, options.draftMode);
    const resolvedLocale = options.i18n ? resolveRequestLocale(request, url, options.i18n, rawMatchedPath, basePath) : undefined;
    const locals = Object.freeze({
      ...baseLocals,
      ...(draftStatus.isEnabled ? { draftMode: draftStatus } : {}),
      ...(resolvedLocale ? { locale: resolvedLocale.locale, defaultLocale: resolvedLocale.defaultLocale } : {})
    });
    const formDenied = operationDenied('form', formId, routeId, request, url, sessionId, locals);
    if (formDenied) return withSecurityHeaders(formDenied);
    const csrfBinding = sessionId ?? requestCookie(request, CSRF_BINDING_COOKIE);
    const parentRequest = optionalServerRequest();
    const ownsRuntime = !parentRequest?.runtime;
    const runtime =
      parentRequest?.runtime ??
      createRequestRuntime({ requestId: requestId(), applicationId, ...(sessionId ? { sessionId } : {}), ...(routeId ? { routeId } : {}) });
    let execution: Awaited<ReturnType<typeof executeRegisteredServerForm>>;
    try {
      const mutationScope = await options.resolveMutationScope?.(request) ?? sessionId ?? csrfBinding ?? 'anonymous';
      execution = await runWithServerRequest({ request, runtime, ...(routeId ? { routeId } : {}), params: Object.freeze({}), locals, signal: request.signal }, () => executeRegisteredServerForm(request, {
        formId,
        expectedOrigin: url.origin,
        maxBodyBytes: options.maxFormBodyBytes ?? 16 * 1024 * 1024,
        applicationId,
        mutationLedger,
        mutationScope,
        ...(options.mutationTtlMs !== undefined ? { mutationTtlMs: options.mutationTtlMs } : {}),
        ...(options.mutationWaitMs !== undefined ? { mutationWaitMs: options.mutationWaitMs } : {}),
        authorize: options.authorizeForm ?? (() => options.anonymousSessions ? hasAuthenticatedPrincipal(locals) : Boolean(sessionId)),
        ...(options.verifyFormCsrf ? { verifyCsrf: options.verifyFormCsrf } : options.csrfSecret && csrfBinding ? {
          verifyCsrf: async (_incoming: Request, token: string | undefined) => Boolean(token) && verifyCsrfToken(token!, { secret: options.csrfSecret!, binding: csrfBinding })
        } : {}),
        finalizeSuccess: async (result) => {
          const collected = runtime.invalidationSnapshot();
          const declared = result.invalidation;
          const tags = [...new Set([...(declared?.tags ?? []), ...collected.tags])].sort();
          const queries = [...new Set([...(declared?.queries ?? []), ...collected.queries])].sort();
          const paths = [...(collected.paths ?? [])];
          if (!tags.length && !queries.length && !paths.length) return result;
          const invalidation = Object.freeze({
            tags: Object.freeze(tags),
            queries: Object.freeze(queries),
            ...(paths.length > 0 ? { paths: Object.freeze(paths) } : {})
          });
          try {
            const resolved = await invalidationCoordinator.invalidateRuntimeResolved(invalidation);
            return { ...result, invalidation: resolved.invalidation };
          } catch (error) {
            reportError(error, request);
            return { ...result, invalidation };
          }
        }
      }));
    } finally {
      if (ownsRuntime) runtime.dispose();
    }
    const returnURL = resolveFormReturnURL(options.routes, basePath, request, url);
    if (
      !execution.result.ok
      && execution.result.status !== 403
      && execution.result.status !== 404
      && execution.result.status !== 405
      && execution.rawValues
      && returnURL
      && acceptsHtml(request)
    ) {
      const token = requestId();
      const state: FormFlashState = {
        formId,
        values: formFlashValues(execution.rawValues),
        fieldErrors: execution.result.fieldErrors,
        ...(execution.result.formError ? { formError: execution.result.formError } : {}),
        ...(sessionId ? { binding: sessionId } : {})
      };
      await formFlashStore.put(token, state, options.formFlashTtlMs ?? 5 * 60_000);
      return new Response(null, {
        status: 303,
        headers: securityHeaders({
          location: returnURL.pathname + returnURL.search + returnURL.hash,
          'cache-control': 'no-store',
          'set-cookie': formFlashCookie(token, url, basePath, options.formFlashTtlMs ?? 5 * 60_000)
        })
      });
    }
    return withSecurityHeaders(execution.response);
  }

  async function handleAction(request: Request): Promise<Response> {
    const routeId = await ensureActionModules(request);
    const sessionId = await options.resolveSessionId?.(request);
    const actionUrl = new URL(request.url);
    const baseLocals = await options.createLocals?.(request) ?? Object.freeze({});
    const draftStatus = resolveDraftModeStatus(request, options.draftMode);
    const rawMatchedPath = stripBasePath(actionUrl.pathname, basePath) ?? actionUrl.pathname;
    const resolvedLocale = options.i18n ? resolveRequestLocale(request, actionUrl, options.i18n, rawMatchedPath, basePath) : undefined;
    const locals = Object.freeze({
      ...baseLocals,
      ...(draftStatus.isEnabled ? { draftMode: draftStatus } : {}),
      ...(resolvedLocale ? { locale: resolvedLocale.locale, defaultLocale: resolvedLocale.defaultLocale } : {})
    });
    const denied = operationDenied('action', rawMatchedPath.slice(rawMatchedPath.indexOf('/_vx/rpc/') + '/_vx/rpc/'.length), routeId, request, actionUrl, sessionId, locals);
    if (denied) return withSecurityHeaders(denied);
    const response = await dispatchServerAction(request, {
      applicationId: options.applicationId ?? 'vx-application',
      ...(sessionId ? { sessionId } : {}),
      ...(routeId ? { routeId } : {}),
      locals,
      maxBodyBytes: options.maxActionBodyBytes ?? 64 * 1024,
      expectedOrigin: new URL(request.url).origin,
      ...(options.authorizeAction
        ? { authorize: options.authorizeAction }
        : options.anonymousSessions ? { authorize: ({ locals: actionLocals }) => hasAuthenticatedPrincipal(actionLocals) } : {}),
      ...(options.verifyActionCsrf ? { verifyCsrf: options.verifyActionCsrf } : options.csrfSecret && sessionId ? {
        verifyCsrf: async (incoming: Request, action: ServerActionContract) => {
          const token = incoming.headers.get('x-vx-csrf-token') ?? incoming.headers.get('x-vx-csrf');
          if (!token || action.csrf !== 'required') return action.csrf !== 'required';
          const { verifyCsrfToken } = await import('@vx-foundation/runtime/server');
          return verifyCsrfToken(token, { secret: options.csrfSecret!, binding: sessionId });
        }
      } : {}),
      mutationLedger,
      mutationScope: await options.resolveMutationScope?.(request) ?? sessionId ?? 'anonymous',
      ...(options.mutationTtlMs !== undefined ? { mutationTtlMs: options.mutationTtlMs } : {}),
      ...(options.mutationWaitMs !== undefined ? { mutationWaitMs: options.mutationWaitMs } : {}),
      onInvalidate: async (invalidation) => (await invalidationCoordinator.invalidateRuntimeResolved(invalidation)).invalidation,
      onInvalidationError: (error) => reportError(error, request)
    });
    return withSecurityHeaders(response);
  }

  async function handleStream(request: Request): Promise<Response> {
    const routeId = await ensureActionModules(request);
    const sessionId = await options.resolveSessionId?.(request);
    const streamUrl = new URL(request.url);
    const baseLocals = await options.createLocals?.(request) ?? Object.freeze({});
    const draftStatus = resolveDraftModeStatus(request, options.draftMode);
    const rawMatchedPath = stripBasePath(streamUrl.pathname, basePath) ?? streamUrl.pathname;
    const resolvedLocale = options.i18n ? resolveRequestLocale(request, streamUrl, options.i18n, rawMatchedPath, basePath) : undefined;
    const locals = Object.freeze({
      ...baseLocals,
      ...(draftStatus.isEnabled ? { draftMode: draftStatus } : {}),
      ...(resolvedLocale ? { locale: resolvedLocale.locale, defaultLocale: resolvedLocale.defaultLocale } : {})
    });
    const denied = operationDenied('action', rawMatchedPath.slice(rawMatchedPath.indexOf('/_vx/stream/') + '/_vx/stream/'.length), routeId, request, streamUrl, sessionId, locals);
    if (denied) return withSecurityHeaders(denied);
    const response = await dispatchServerStream(request, {
      applicationId: options.applicationId ?? 'vx-application',
      ...(sessionId ? { sessionId } : {}),
      ...(routeId ? { routeId } : {}),
      locals,
      maxBodyBytes: options.maxActionBodyBytes ?? 64 * 1024,
      expectedOrigin: new URL(request.url).origin,
      ...(options.authorizeAction
        ? {
            authorize: ({ request: req, stream, locals: reqLocals }) =>
              options.authorizeAction!({ request: req, action: stream, locals: reqLocals })
          }
        : options.anonymousSessions ? { authorize: ({ locals: streamLocals }) => hasAuthenticatedPrincipal(streamLocals) } : {}),
      ...(options.verifyActionCsrf
        ? {
            verifyCsrf: (incoming: Request, stream: ServerStreamContract) =>
              options.verifyActionCsrf!(incoming, stream)
          }
        : options.csrfSecret && sessionId
          ? {
              verifyCsrf: async (incoming: Request, stream: ServerStreamContract) => {
                const token = incoming.headers.get('x-vx-csrf-token') ?? incoming.headers.get('x-vx-csrf');
                if (!token || stream.csrf !== 'required') return stream.csrf !== 'required';
                return verifyCsrfToken(token, { secret: options.csrfSecret!, binding: sessionId });
              }
            }
          : {}),
      onInvalidate: async (invalidation) => (await invalidationCoordinator.invalidateRuntimeResolved(invalidation)).invalidation,
      onInvalidationError: (error) => reportError(error, request)
    });
    return withSecurityHeaders(response);
  }

  /** Applies the access rule of the routes that declare a server action, stream or form. */
  function operationDenied(
    kind: 'action' | 'form', encodedId: string, routeId: string | undefined, request: Request, url: URL,
    sessionId: string | undefined, locals: Readonly<Record<string, unknown>>
  ): Response | undefined {
    let operationId = encodedId;
    try { operationId = decodeURIComponent(encodedId); } catch { /* an undecodable id names no declared operation */ }
    return evaluateOperationAccess({
      routes: options.routes, kind, operationId, hintedRouteId: routeId, request, url, basePath,
      sessionId: authenticatingSessionId(sessionId, options.anonymousSessions), locals
    });
  }

  async function ensureActionModules(request: Request): Promise<string | undefined> {
    const requestURL = new URL(request.url);
    const routeHint = request.headers.get('x-vx-route') ?? requestURL.searchParams.get('__vx_return') ?? request.headers.get('referer');
    if (!routeHint) return undefined;
    let pathname: string;
    try { pathname = new URL(routeHint, request.url).pathname; } catch { return undefined; }
    const matchedPath = stripBasePath(pathname, basePath);
    const match = matchedPath === undefined ? null : matchRoute(matchedPath, options.routes);
    if (!match) return undefined;
    const route = match.route;
    const loads: Array<Promise<unknown>> = route.loadLayouts.map((load) => load());
    if (route.loadPage) loads.push(route.loadPage());
    await Promise.all(loads);
    return route.id;
  }

  async function handleRoute(request: Request, url: URL): Promise<Response> {
    const rawMatchedPath = stripBasePath(url.pathname, basePath);
    if (rawMatchedPath === undefined) return renderServerNotFound(handlersEnv, request, url);
    const resolvedLocale = options.i18n ? resolveRequestLocale(request, url, options.i18n, rawMatchedPath, basePath) : undefined;
    if (resolvedLocale?.redirectTo) {
      return new Response(null, { status: 307, headers: securityHeaders({ location: resolvedLocale.redirectTo, [VX_LOCALE_HEADER_NAME]: resolvedLocale.locale }) });
    }
    const matchedPath = resolvedLocale ? resolvedLocale.pathnameWithoutLocale : rawMatchedPath;
    const match = matchRoute(matchedPath, options.routes);
    if (!match) return renderServerNotFound(handlersEnv, request, url);
    const route = match.route;
    const diagnosticRequestId = requestId();
    const canonicalPath = normalizeRoutePathname(matchedPath, route.policy.navigation?.trailingSlash ?? 'never');
    if (canonicalPath !== matchedPath) {
      const target = new URL(request.url);
      const targetLogical = resolvedLocale?.hasExplicitLocalePrefix ? `/${resolvedLocale.locale}${canonicalPath === '/' ? '' : canonicalPath}` : canonicalPath;
      target.pathname = withBasePath(targetLogical, basePath);
      return new Response(null, { status: 308, headers: securityHeaders({ location: target.pathname + target.search + target.hash }) });
    }
    if (route.policy.redirect) {
      const location = resolveRedirect(interpolateRedirect(route.policy.redirect.to, match.params), url, basePath);
      return new Response(null, { status: route.policy.redirect.status, headers: securityHeaders({ location }) });
    }
    if (!route.pagePath || !route.loadPage) return new Response('Route has no page.', { status: 500 });

    const rawLocation = createRouteLocation(route, url, match.params);
    let location: RouteLocation;
    try {
      location = Object.freeze({ ...rawLocation, searchValues: decodeRouteSearch(rawLocation.search, route.policy.search) });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid route search parameters.';
      return new Response(request.method === 'HEAD' ? null : message, {
        status: 400,
        headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' })
      });
    }
    const sessionId = await options.resolveSessionId?.(request);
    const baseLocals = await options.createLocals?.(request) ?? Object.freeze({});
    const accessResponse = evaluateRouteAccess({
      access: route.policy.access,
      request,
      url,
      basePath,
      sessionId: authenticatingSessionId(sessionId, options.anonymousSessions),
      locals: baseLocals
    });
    if (accessResponse) return accessResponse;

    const draftStatus = resolveDraftModeStatus(request, options.draftMode);
    const flash = await consumeServerFormFlash(formFlashStore, request, sessionId);
    const cachePolicy = resolveRouteCachePolicy(route.policy);
    const cacheKey = draftStatus.isEnabled
      || cachePolicy.strategy === 'none'
      || route.policy.streaming === 'stream'
      || (route.forms?.length ?? 0) > 0
      || flash.clearCookie
      || Object.keys(flash.states).length > 0
      || (cachePolicy.scope === 'public' && Boolean(sessionId))
      ? undefined
      : await resolveGeneratedCacheKey(request, route, location, cachePolicy.scope, resolvedLocale?.locale);
    const cached = cacheKey ? await cache.get(cacheKey) : undefined;
    const state = cached ? renderCacheState(cached, cachePolicy) : undefined;
    const cacheKeyFingerprint = cacheKey ? renderFabricCacheKeyFingerprint(cacheKey) : undefined;
    const cacheTrace = createCacheTrace(diagnostics, 'route-cache', { requestId: diagnosticRequestId, routeId: route.id, pathname: location.url.pathname, ...(cacheKeyFingerprint ? { cacheKeyFingerprint } : {}) });
    if (!cacheKey) cacheTrace.emit('bypass', { reason: routeCacheBypassReason(route, cachePolicy, sessionId, flash.clearCookie, flash.states, draftStatus.isEnabled) });
    else if (!cached) cacheTrace.emit('miss');
    if (cached && state === 'fresh') {
      cacheTrace.emit('hit', { cacheVersion: cached.version });
      return decoratePlatformCacheResponse(cachedResponse(cached, request.method === 'HEAD', 'hit'), route, location.url.pathname, cached.tags, cachePolicy);
    }
    if (cached && state === 'stale' && cacheKey) {
      cacheTrace.emit('stale', { cacheVersion: cached.version });
      scheduleRouteRevalidation(request, route, location, sessionId, cacheKey, cachePolicy, cached);
      return decoratePlatformCacheResponse(cachedResponse(cached, request.method === 'HEAD', 'stale'), route, location.url.pathname, cached.tags, cachePolicy);
    }

    const regeneration = cacheKey
      ? await acquireCacheRegeneration(cache, cacheKey, cached?.version ?? 0, { ttlMs: options.cacheLeaseTtlMs, waitMs: options.cacheLeaseWaitMs })
      : Object.freeze({ lease: undefined, replacement: undefined });
    if (cacheKey && cache.tryAcquireLease) cacheTrace.emit(regeneration.lease ? 'lease-acquired' : 'lease-contended', cached ? { cacheVersion: cached.version } : undefined);
    if (regeneration.replacement && renderCacheState(regeneration.replacement, cachePolicy) !== 'expired') {
      cacheTrace.emit('lease-wait-hit', { cacheVersion: regeneration.replacement.version });
      cacheTrace.emit('revalidated', { cacheVersion: regeneration.replacement.version });
      return decoratePlatformCacheResponse(cachedResponse(regeneration.replacement, request.method === 'HEAD', 'revalidated'), route, location.url.pathname, regeneration.replacement.tags, cachePolicy);
    }
    try {
      let response = await renderMatchedRoute(request, route, location, 200, sessionId, flash.states, diagnosticRequestId, baseLocals);
      if (flash.clearCookie) response = withClearedFormFlashCookie(response, url, basePath);
      if (cacheKey && cached && !response.ok && canServeStaleOnError(cached, cachePolicy)) {
        cacheTrace.emit('stale-if-error', { cacheVersion: cached.version });
        return decoratePlatformCacheResponse(cachedResponse(cached, request.method === 'HEAD', 'stale-if-error'), route, location.url.pathname, cached.tags, cachePolicy);
      }
      if (!response.body || route.policy.streaming === 'stream') {
        const tags = [...cachePolicy.tags, ...(responseRenderMetadata.get(response)?.tags ?? [])];
        return decoratePlatformCacheResponse(response, route, location.url.pathname, tags, cachePolicy);
      }
      if (cacheKey && response.ok) {
        const body = await response.text();
        const entry = createRenderCacheEntry({
          key: cacheKey,
          pathname: location.url.pathname,
          routeId: route.id,
          body,
          status: response.status,
          headers: [...response.headers.entries()],
          createdAt: Date.now(),
          tags: [...cachePolicy.tags, ...(responseRenderMetadata.get(response)?.tags ?? [])],
          version: (cached?.version ?? 0) + 1
        });
        await cache.set(cacheKey, entry);
        cacheTrace.emit('write', { cacheVersion: entry.version, tags: entry.tags });
        if (cached) cacheTrace.emit('revalidated', { cacheVersion: entry.version });
        return decoratePlatformCacheResponse(cachedResponse(entry, request.method === 'HEAD', cached ? 'revalidated' : 'miss'), route, location.url.pathname, entry.tags, cachePolicy);
      }
      const tags = [...cachePolicy.tags, ...(responseRenderMetadata.get(response)?.tags ?? [])];
      if (draftStatus.isEnabled) {
        const headers = new Headers(response.headers);
        headers.set(VX_DRAFT_HEADER_NAME, 'active');
        headers.set('cache-control', 'private, no-store, no-cache, must-revalidate');
        response = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (request.method === 'HEAD') response = new Response(null, { status: response.status, headers: response.headers });
      return decoratePlatformCacheResponse(response, route, location.url.pathname, tags, cachePolicy);
    } finally {
      await regeneration.lease?.release();
    }
  }

  async function renderMatchedRoute(
    request: Request,
    route: RuntimeServerRouteRecord,
    location: RouteLocation,
    status: number,
    sessionId?: string,
    formStates: Readonly<Record<string, unknown>> = Object.freeze({}),
    diagnosticRequestId: string = requestId(),
    precomputedBaseLocals?: Readonly<Record<string, unknown>>
  ): Promise<Response> {
    const baseLocals = precomputedBaseLocals ?? (await options.createLocals?.(request)) ?? Object.freeze({});
    const draftStatus = resolveDraftModeStatus(request, options.draftMode);
    const rawMatchedPath = stripBasePath(location.url.pathname, basePath) ?? location.url.pathname;
    const resolvedLocale = options.i18n ? resolveRequestLocale(request, location.url, options.i18n, rawMatchedPath, basePath) : undefined;
    const locals = Object.freeze({
      ...baseLocals,
      ...(draftStatus.isEnabled ? { draftMode: draftStatus } : {}),
      ...(resolvedLocale ? { locale: resolvedLocale.locale, defaultLocale: resolvedLocale.defaultLocale } : {})
    });
    const runtime = createRequestRuntime({
      requestId: diagnosticRequestId,
      applicationId: options.applicationId ?? 'vx-application',
      ...(sessionId ? { sessionId } : {}),
      routeId: route.id
    });
    const nonce = route.policy.streaming === 'stream' ? createNonce() : undefined;
    const csrf = await resolveServerCsrfContext(handlersEnv, request, route, sessionId, location.url);
    const csrfToken = csrf.token;
    const fragmentCachePartition = await options.resolveFragmentCachePartition?.(request, route, location);
    const renderContext = createServerRenderContext({
      runtime,
      routeId: route.id,
      requestURL: location.url,
      hydration: route.policy.render === 'client' ? 'full' : route.policy.hydration,
      streaming: route.policy.streaming,
      ...(nonce ? { nonce } : {}),
      ...(csrfToken ? { csrfToken } : {}),
      formStates,
      signal: request.signal,
      fragmentCache,
      ...(fragmentCachePartition ? { fragmentCachePartition } : {}),
      scheduleBackgroundTask,
      ...(options.cacheLeaseTtlMs !== undefined ? { fragmentCacheLeaseTtlMs: options.cacheLeaseTtlMs } : {}),
      ...(options.cacheLeaseWaitMs !== undefined ? { fragmentCacheLeaseWaitMs: options.cacheLeaseWaitMs } : {}),
      onFragmentCacheError: (error) => reportError(error, request),
      onFragmentCacheEvent: createFragmentCacheObserver(diagnostics, diagnosticRequestId, route.id, location.url.pathname)
    });
    let streamTransferred = false;
    let moduleMetadata: SEOMetadata = {};
    try {
      const renderedResult = await runWithServerRequest(
        { request, runtime, routeId: route.id, params: location.params, locals, signal: request.signal },
        async () => {
          const pipeline = await executeRoutePipeline({ route, location, signal: request.signal, request, locals, runtime });
          if (pipeline.middlewareResult !== undefined) return pipeline.middlewareResult;
          const routeProperties = routeProps(location, pipeline.data);
          const modules = await loadServerRouteModules(route, request.signal);
          moduleMetadata = await resolveServerRouteMetadata(route, modules, routeProperties, renderContext);
          let rendered = '';
          if (route.policy.render !== 'client') {
            rendered = await renderServerRouteBranch(modules, routeProperties, renderContext);
          }
          return rendered;
        }
      );
      if (renderedResult instanceof Response) { disposeRenderContext(renderContext, request); return withSecurityHeaders(renderedResult); }
      if (isRedirectResult(renderedResult)) {
        disposeRenderContext(renderContext, request);
        return new Response(null, { status: renderedResult.status ?? 307, headers: securityHeaders({ location: resolveRedirect(renderedResult.redirect, location.url, basePath) }) });
      }
      if (renderedResult === false) { disposeRenderContext(renderContext, request); return new Response('Forbidden', { status: 403, headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }) }); }
      const html = typeof renderedResult === 'string' ? renderedResult : '';
      const i18nMetadata: SEOMetadata = resolvedLocale && options.i18n
        ? {
            language: resolvedLocale.locale,
            alternates: buildI18nAlternates(resolvedLocale.pathnameWithoutLocale, location.url, options.i18n, basePath)
          }
        : {};
      const metadata = resolveSEOMetadata(options.seo, mergeRouteMetadata(mergeRouteMetadata(i18nMetadata, route.policy.metadata), moduleMetadata), location.url);
      const docHeaders = buildServerDocumentHeaders(options, nonce, metadata);
      if (resolvedLocale) docHeaders.set(VX_LOCALE_HEADER_NAME, resolvedLocale.locale);
      const document = renderDocument({
        context: renderContext,
        html,
        status,
        ...(metadata.language ? { language: metadata.language } : {}),
        ...(route.policy.streaming === 'stream' ? { onComplete: () => {
          bindRouteDependencies(route.id, resolveRouteCachePolicy(route.policy).tags, renderContext.fragmentIds());
          disposeRenderContext(renderContext, request);
          disposeRequestRuntime(runtime, request);
        } } : {}),
        ...(csrfToken ? { csrfToken } : {}),
        ...(options.clientEntry ? { clientEntry: options.clientEntry } : {}),
        ...(options.clientEntryIntegrity ? { clientEntryIntegrity: options.clientEntryIntegrity } : {}),
        ...(options.styles ? { styles: options.styles } : {}),
        ...(options.styleAssets ? { styleAssets: options.styleAssets } : {}),
        ...(options.icons ? { icons: options.icons } : {}),
        ...(options.documentLinks ? { documentLinks: options.documentLinks } : {}),
        ...(options.resourceHints ? { resourceHints: options.resourceHints } : {}),
        head: renderRouteMetadata(metadata),
        headers: docHeaders
      });
      if (document.stream) {
        if (request.method === 'HEAD') {
          await document.stream.cancel();
          return new Response(null, { status: document.status, headers: document.headers });
        }
        streamTransferred = true;
        return withCookie(new Response(document.stream, { status: document.status, headers: document.headers }), csrf.setCookie);
      }
      const response = withCookie(new Response(request.method === 'HEAD' ? null : document.html, { status: document.status, headers: document.headers }), csrf.setCookie);
      const queryTags = dehydrateQueryClient(runtime.queryClient).queries.flatMap((entry) => entry.tags ?? []);
      const renderMetadata = Object.freeze({
        tags: Object.freeze([...new Set([...renderContext.fragmentTags(), ...queryTags])].sort()),
        fragmentIds: renderContext.fragmentIds()
      });
      responseRenderMetadata.set(response, renderMetadata);
      bindRouteDependencies(route.id, resolveRouteCachePolicy(route.policy).tags, renderMetadata.fragmentIds);
      disposeRenderContext(renderContext, request);
      return response;
    } catch (error) {
      reportError(error, request);
      disposeRenderContext(renderContext, request);
      return await renderServerRouteError(handlersEnv, request, route, location, error, runtime, locals, sessionId, formStates);
    } finally {
      if (!streamTransferred) disposeRequestRuntime(runtime, request);
    }
  }

  async function resolveGeneratedCacheKey(
    request: Request,
    route: RuntimeServerRouteRecord,
    location: RouteLocation,
    scope: 'public' | 'private' | 'partitioned',
    locale?: string
  ): Promise<string | undefined> {
    if (options.resolveCacheKey) return options.resolveCacheKey(request, route, location);
    if (scope !== 'public') return undefined;
    if (request.headers.has('authorization') || request.headers.has('cookie')) return undefined;
    // The host is part of the key: rendered documents embed request-derived absolute URLs
    // (state, canonical, og:url), so one host must never be served another host's entry.
    // So is the language: without a locale prefix it is negotiated from the request, and the same address renders differently.
    return `${route.id}:${location.url.host}:${locale ? `${locale}:` : ''}${location.url.pathname}${location.url.search}`;
  }

  function scheduleStoreOperation(operation: unknown | Promise<unknown>): void {
    void Promise.resolve(operation).catch(() => { /* legacy synchronous invalidation cannot surface async store failures */ });
  }

  function reportError(error: unknown, request: Request): void {
    diagnostics.emit({ scope: 'request', action: 'error', pathname: new URL(request.url).pathname, message: errorMessage(error) });
    try { options.onError?.(error, request); } catch { /* application error reporting must not break request cleanup */ }
  }

  function disposeRenderContext(context: ServerRenderContext, request: Request): void {
    try { context.dispose(); } catch (error) { reportError(error, request); }
  }

  function disposeRequestRuntime(runtime: ReturnType<typeof createRequestRuntime>, request: Request): void {
    try { runtime.dispose(); } catch (error) { reportError(error, request); }
  }

  async function decoratePlatformCacheResponse(
    response: Response,
    route: RuntimeServerRouteRecord,
    pathname: string,
    tags: readonly string[],
    cachePolicy: ReturnType<typeof resolveRouteCachePolicy>
  ): Promise<Response> {
    const normalizedTags = Object.freeze([...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].sort());
    const publicCache = cachePolicy.scope === 'public' && cachePolicy.strategy !== 'none';
    let decorated = response;
    if (publicCache && !response.headers.has('set-cookie')) {
      const cacheControl = (response.headers.get('cache-control') ?? '').toLowerCase();
      const privateDirective = /(?:^|,)\s*(?:private|no-store|no-cache)(?:\s|,|=|$)/.test(cacheControl);
      const encodedTags = normalizedTags.length <= 64 ? normalizedTags.map((tag) => encodeURIComponent(tag)).join(',') : '';
      if (!privateDirective && normalizedTags.length <= 64 && encodedTags.length <= 4096 && normalizedTags.every((tag) => tag.length <= 128 && !/[\r\n\0]/.test(tag))) {
        const headers = new Headers(response.headers);
        headers.set('x-vx-pwa-cache', 'public');
        if (normalizedTags.length > 0) headers.set('x-vx-render-tags', encodedTags);
        if (!cacheControl) headers.set('cache-control', 'public, max-age=0');
        decorated = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
    }
    const bridge = options.platformCacheBridge;
    if (!bridge?.decorateResponse) return decorated;
    return bridge.decorateResponse(decorated, { pathname, routeId: route.id, tags: normalizedTags, publicCache });
  }
}

