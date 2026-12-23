import {
  createCsrfToken,
  createRequestRuntime,
  createServerRenderContext,
  optionalServerRequest,
  renderDocument,
  runWithServerRequest,
  type ServerRenderContext
} from '@vx-foundation/runtime/server';
import type { FormFlashStore } from '@vx-foundation/forms/server';
import type { RouteLocation, RuntimeServerEndpointRecord, RuntimeServerRouteRecord } from '../types.js';
import { createRouteLocation, matchRoute } from './matcher.js';
import { authenticatingSessionId, evaluateRouteAccess, withoutSignInRedirect } from './server-access.js';
import { composeMiddleware, isRedirectResult } from './lifecycle.js';
import { renderRobotsTxt, renderSitemapXml, resolveSEOMetadata, searchEngineHeaders, type SitemapEntry } from '@vx-foundation/seo';
import type { SEOMetadata } from '@vx-foundation/types';
import { buildRoutePath } from './params.js';
import type { RenderFragmentCacheStore } from './fragment-cache.js';
import type { RenderInvalidationCoordinator } from './invalidation.js';
import type { RenderFabricDiagnostics } from './observability.js';
import { createFragmentCacheObserver } from './server-observability.js';
import type { ServerApplicationOptions, ServerEndpointContext } from './server-contract.js';
import { createDraftModeController } from './draft-mode.js';
import { renderModule, routeProps } from './server-rendering.js';
import {
  CSRF_BINDING_COOKIE,
  FORM_FLASH_COOKIE,
  csrfBindingCookie,
  defaultContentSecurityPolicy,
  methodNotAllowed,
  normalizeEndpointResponse,
  publicRouteError,
  requestCookie,
  requestId,
  resolveRedirect,
  securityHeaders,
  selectNotFoundRoute,
  stripBasePath,
  withBasePath,
  withCookie,
  withSecurityHeaders
} from './server-http.js';

export type ResolvedCsrfContext = Readonly<{ token?: string; binding?: string; setCookie?: string }>;

export interface ServerHandlersEnvironment {
  readonly options: ServerApplicationOptions;
  readonly basePath: string;
  readonly fragmentCache: RenderFragmentCacheStore;
  readonly invalidationCoordinator: RenderInvalidationCoordinator;
  readonly formFlashStore: FormFlashStore;
  readonly diagnostics: RenderFabricDiagnostics;
  readonly scheduleBackgroundTask: (task: Promise<void>) => void;
  readonly reportError: (error: unknown, request: Request) => void;
  readonly disposeRenderContext: (context: ServerRenderContext, request: Request) => void;
  readonly disposeRequestRuntime: (runtime: ReturnType<typeof createRequestRuntime>, request: Request) => void;
}

export async function resolveServerCsrfContext(
  env: Pick<ServerHandlersEnvironment, 'options' | 'basePath'>,
  request: Request,
  route: Pick<RuntimeServerRouteRecord, 'forms'>,
  sessionId: string | undefined,
  url: URL
): Promise<ResolvedCsrfContext> {
  if (!env.options.csrfSecret) return Object.freeze({});
  const requiresAnonymousBinding = !sessionId && (route.forms?.length ?? 0) > 0;
  if (!sessionId && !requiresAnonymousBinding) return Object.freeze({});
  const existingBinding = sessionId ?? requestCookie(request, CSRF_BINDING_COOKIE);
  const binding = existingBinding ?? requestId();
  const token = await createCsrfToken({ secret: env.options.csrfSecret, binding });
  return Object.freeze({
    token,
    binding,
    ...(!sessionId && !existingBinding ? { setCookie: csrfBindingCookie(binding, url, env.basePath) } : {})
  });
}

export function buildServerDocumentHeaders(
  options: ServerApplicationOptions,
  nonce?: string,
  metadata?: SEOMetadata
): Headers {
  const headers = securityHeaders(metadata ? searchEngineHeaders(metadata) : {});
  const policy = options.contentSecurityPolicy;
  if (policy !== false) {
    headers.set('content-security-policy', typeof policy === 'string' ? policy : defaultContentSecurityPolicy(nonce));
  }
  return headers;
}

export async function consumeServerFormFlash(
  formFlashStore: FormFlashStore,
  request: Request,
  sessionId?: string
): Promise<{ states: Readonly<Record<string, unknown>>; clearCookie: boolean }> {
  const token = requestCookie(request, FORM_FLASH_COOKIE);
  if (!token) return { states: Object.freeze({}), clearCookie: false };
  const state = await formFlashStore.take(token);
  if (!state || state.binding !== sessionId) return { states: Object.freeze({}), clearCookie: true };
  return {
    states: Object.freeze({
      [state.formId]: Object.freeze({
        values: state.values,
        fieldErrors: state.fieldErrors,
        ...(state.formError ? { formError: state.formError } : {}),
        submitted: true,
        submitCount: 1
      })
    }),
    clearCookie: true
  };
}

export function resolveFormReturnURL(
  routes: readonly RuntimeServerRouteRecord[],
  basePath: string,
  request: Request,
  current: URL
): URL | undefined {
  const source = current.searchParams.get('__vx_return') ?? request.headers.get('referer');
  if (!source || /^\/[/\\]/.test(source) || /[\r\n\0]/.test(source)) return undefined;
  try {
    const target = new URL(source, current);
    if (target.origin !== current.origin || /^\/[/\\]/.test(target.pathname)) return undefined;
    const pathname = stripBasePath(target.pathname, basePath);
    if (pathname === undefined || !matchRoute(pathname, routes)) return undefined;
    return target;
  } catch {
    return undefined;
  }
}

const SAFE_ENDPOINT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Detects a browser-issued state-changing request that comes from another site. Browsers
 * attach cookies to such requests, so without this check any page could act on behalf of a
 * signed-in visitor. Non-browser clients send neither header and are not affected. Hosts are
 * compared rather than full origins so a TLS-terminating proxy does not cause false rejections.
 */
export function isCrossOriginMutation(request: Request, url: URL, trustedOrigins: readonly string[] | undefined): boolean {
  if (SAFE_ENDPOINT_METHODS.has(request.method)) return false;
  const origin = request.headers.get('origin');
  if (origin === null) return request.headers.get('sec-fetch-site') === 'cross-site';
  if (trustedOrigins?.includes(origin)) return false;
  try {
    return new URL(origin).host !== url.host;
  } catch {
    return true;
  }
}

export async function handleServerEndpoint(
  env: ServerHandlersEnvironment,
  request: Request,
  url: URL,
  endpoint: RuntimeServerEndpointRecord,
  params: Readonly<Record<string, unknown>>
): Promise<Response> {
  const { options, basePath, invalidationCoordinator, reportError, disposeRequestRuntime } = env;
  if (!endpoint.methods.includes(request.method as never)) return methodNotAllowed(endpoint.methods.join(', '));
  const module = await endpoint.load();
  const handler = module[request.method];
  if (typeof handler !== 'function') return methodNotAllowed(endpoint.methods.join(', '));
  if (options.endpointOriginCheck !== false && isCrossOriginMutation(request, url, options.trustedOrigins)) {
    return new Response('Forbidden', {
      status: 403,
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    });
  }
  const sessionId = await options.resolveSessionId?.(request);
  const locals = (await options.createLocals?.(request)) ?? Object.freeze({});
  if (endpoint.access) {
    // A data request is answered with a status, never sent to the sign-in page.
    const denied = evaluateRouteAccess({ access: withoutSignInRedirect(endpoint.access), request, url, basePath, sessionId: authenticatingSessionId(sessionId, options.anonymousSessions), locals });
    if (denied) return denied;
  }
  const parentRequest = optionalServerRequest();
  const ownsRuntime = !parentRequest?.runtime;
  const runtime =
    parentRequest?.runtime ??
    createRequestRuntime({
      requestId: requestId(),
      applicationId: options.applicationId ?? 'vx-application',
      ...(sessionId ? { sessionId } : {}),
      routeId: endpoint.id
    });
  const draftMode = createDraftModeController(request, options.draftMode);
  const context: ServerEndpointContext = { request, params, runtime, locals, signal: request.signal, draftMode };
  const location = createRouteLocation(endpoint, url, params);
  try {
    const middleware = await Promise.all((endpoint.loadMiddleware ?? []).map((load) => load()));
    const result = await runWithServerRequest(
      { request, runtime, routeId: endpoint.id, params, locals, signal: request.signal },
      () =>
        composeMiddleware(middleware, { request, location, params, locals, runtime, signal: request.signal }, async () => {
          const value = await (handler as (request: Request, context: ServerEndpointContext) => unknown)(request, context);
          return normalizeEndpointResponse(value);
        })
    );
    let response: Response;
    if (result instanceof Response) {
      response = withSecurityHeaders(result);
    } else if (isRedirectResult(result)) {
      response = new Response(null, {
        status: result.status ?? 307,
        headers: securityHeaders({ location: resolveRedirect(result.redirect, url, basePath) })
      });
    } else if (result === false) {
      return new Response('Forbidden', { status: 403, headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' }) });
    } else {
      response = normalizeEndpointResponse(result);
    }
    const headers = new Headers(response.headers);
    draftMode.applyToHeaders(headers);
    if (headers.has('set-cookie') !== response.headers.has('set-cookie') || headers.get('set-cookie') !== response.headers.get('set-cookie') || headers.get('cache-control') !== response.headers.get('cache-control')) {
      response = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    if (response.status < 400) {
      const collected = runtime.invalidationSnapshot();
      if (collected.tags.length > 0 || collected.queries.length > 0 || (collected.paths?.length ?? 0) > 0) {
        try {
          await invalidationCoordinator.invalidateRuntimeResolved(collected);
        } catch (error) {
          reportError(error, request);
        }
      }
    }
    return response;
  } finally {
    if (ownsRuntime) disposeRequestRuntime(runtime, request);
  }
}

export async function renderServerRouteError(
  env: ServerHandlersEnvironment,
  request: Request,
  route: RuntimeServerRouteRecord,
  location: RouteLocation,
  error: unknown,
  runtime: ReturnType<typeof createRequestRuntime>,
  locals: Readonly<Record<string, unknown>>,
  sessionId?: string,
  formStates: Readonly<Record<string, unknown>> = Object.freeze({})
): Promise<Response> {
  const { options, fragmentCache, diagnostics, scheduleBackgroundTask, reportError, disposeRenderContext, disposeRequestRuntime } = env;
  let errorContext: ServerRenderContext | undefined;
  try {
    if (!route.loadError) throw error;
    const module = await route.loadError();
    const csrf = await resolveServerCsrfContext(env, request, route, sessionId, location.url);
    const csrfToken = csrf.token;
    const fragmentCachePartition = await options.resolveFragmentCachePartition?.(request, route, location);
    errorContext = createServerRenderContext({
      runtime,
      routeId: route.id,
      requestURL: location.url,
      hydration: route.policy.render === 'client' ? 'full' : route.policy.hydration,
      streaming: 'blocking',
      ...(csrfToken ? { csrfToken } : {}),
      formStates,
      signal: request.signal,
      fragmentCache,
      ...(fragmentCachePartition ? { fragmentCachePartition } : {}),
      scheduleBackgroundTask,
      ...(options.cacheLeaseTtlMs !== undefined ? { fragmentCacheLeaseTtlMs: options.cacheLeaseTtlMs } : {}),
      ...(options.cacheLeaseWaitMs !== undefined ? { fragmentCacheLeaseWaitMs: options.cacheLeaseWaitMs } : {}),
      onFragmentCacheError: (cacheError) => reportError(cacheError, request),
      onFragmentCacheEvent: createFragmentCacheObserver(diagnostics, runtime.requestId, route.id, location.url.pathname)
    });
    const html = await runWithServerRequest(
      { request, runtime, routeId: route.id, params: location.params, locals, signal: request.signal },
      () => renderModule(module, { ...routeProps(location), error: publicRouteError(error) }, errorContext!, {})
    );
    const document = renderDocument({
      context: errorContext,
      html,
      status: 500,
      title: 'Error',
      ...(csrfToken ? { csrfToken } : {}),
      ...(options.clientEntry ? { clientEntry: options.clientEntry } : {}),
      ...(options.clientEntryIntegrity ? { clientEntryIntegrity: options.clientEntryIntegrity } : {}),
      ...(options.styles ? { styles: options.styles } : {}),
      ...(options.styleAssets ? { styleAssets: options.styleAssets } : {}),
      ...(options.icons ? { icons: options.icons } : {}),
      ...(options.documentLinks ? { documentLinks: options.documentLinks } : {}),
      ...(options.resourceHints ? { resourceHints: options.resourceHints } : {}),
      headers: buildServerDocumentHeaders(options)
    });
    return withCookie(
      new Response(request.method === 'HEAD' ? null : document.html, { status: 500, headers: document.headers }),
      csrf.setCookie
    );
  } catch (boundaryError) {
    reportError(boundaryError, request);
    return new Response(request.method === 'HEAD' ? null : 'Internal Server Error', {
      status: 500,
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' })
    });
  } finally {
    if (errorContext) disposeRenderContext(errorContext, request);
    disposeRequestRuntime(runtime, request);
  }
}

export async function renderServerNotFound(
  env: ServerHandlersEnvironment,
  request: Request,
  url: URL
): Promise<Response> {
  const { options, basePath, fragmentCache, scheduleBackgroundTask, reportError, disposeRenderContext, disposeRequestRuntime } = env;
  const logicalPath = stripBasePath(url.pathname, basePath) ?? url.pathname;
  const route = selectNotFoundRoute(logicalPath, options.routes);
  if (!route?.loadNotFound) {
    return new Response(request.method === 'HEAD' ? null : 'Not Found', {
      status: 404,
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' })
    });
  }
  const logicalURL = new URL(url);
  logicalURL.pathname = logicalPath;
  const sessionId = await options.resolveSessionId?.(request);
  const locals = (await options.createLocals?.(request)) ?? Object.freeze({});
  const runtime = createRequestRuntime({
    requestId: requestId(),
    applicationId: options.applicationId ?? 'vx-application',
    ...(sessionId ? { sessionId } : {}),
    routeId: route.id
  });
  const csrf = await resolveServerCsrfContext(env, request, route, sessionId, url);
  const csrfToken = csrf.token;
  const context = createServerRenderContext({
    runtime,
    routeId: route.id,
    requestURL: url,
    hydration: route.policy.render === 'client' ? 'full' : route.policy.hydration,
    streaming: 'blocking',
    ...(csrfToken ? { csrfToken } : {}),
    signal: request.signal,
    fragmentCache,
    scheduleBackgroundTask,
    ...(options.cacheLeaseTtlMs !== undefined ? { fragmentCacheLeaseTtlMs: options.cacheLeaseTtlMs } : {}),
    ...(options.cacheLeaseWaitMs !== undefined ? { fragmentCacheLeaseWaitMs: options.cacheLeaseWaitMs } : {}),
    onFragmentCacheError: (cacheError) => reportError(cacheError, request)
  });
  try {
    const module = await route.loadNotFound();
    const html = await runWithServerRequest(
      { request, runtime, routeId: route.id, params: Object.freeze({}), locals, signal: request.signal },
      () => renderModule(module, { path: logicalPath, url: logicalURL }, context, {})
    );
    const document = renderDocument({
      context,
      html,
      status: 404,
      title: 'Not Found',
      ...(csrfToken ? { csrfToken } : {}),
      ...(options.clientEntry ? { clientEntry: options.clientEntry } : {}),
      ...(options.clientEntryIntegrity ? { clientEntryIntegrity: options.clientEntryIntegrity } : {}),
      ...(options.styles ? { styles: options.styles } : {}),
      ...(options.styleAssets ? { styleAssets: options.styleAssets } : {}),
      ...(options.icons ? { icons: options.icons } : {}),
      ...(options.documentLinks ? { documentLinks: options.documentLinks } : {}),
      ...(options.resourceHints ? { resourceHints: options.resourceHints } : {}),
      headers: buildServerDocumentHeaders(options)
    });
    return withCookie(
      new Response(request.method === 'HEAD' ? null : document.html, { status: 404, headers: document.headers }),
      csrf.setCookie
    );
  } finally {
    disposeRenderContext(context, request);
    disposeRequestRuntime(runtime, request);
  }
}

export function handleServerRobots(options: ServerApplicationOptions, request: Request, url: URL): Response {
  const body = renderRobotsTxt(options.seo, url);
  if (body === undefined) {
    return new Response(request.method === 'HEAD' ? null : 'Not Found', {
      status: 404,
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' })
    });
  }
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' })
  });
}

export function handleServerSitemap(
  options: ServerApplicationOptions,
  basePath: string,
  request: Request,
  url: URL
): Response {
  const body = renderSitemapXml(collectSitemapEntries(options, basePath, url), options.seo, url);
  if (body === undefined) {
    return new Response(request.method === 'HEAD' ? null : 'Not Found', {
      status: 404,
      headers: securityHeaders({ 'content-type': 'text/plain; charset=utf-8' })
    });
  }
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: securityHeaders({ 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' })
  });
}

function collectSitemapEntries(options: ServerApplicationOptions, basePath: string, url: URL): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const route of options.routes) {
    if (!route.pagePath || route.policy.redirect) continue;
    const paths =
      route.parameters.length === 0
        ? [route.path]
        : route.policy.generation.entries.map((params) => buildRoutePath(route, params));
    for (const pathname of paths) {
      const publicPath = withBasePath(pathname, basePath);
      const metadata = resolveSEOMetadata(options.seo, route.policy.metadata, new URL(publicPath, url));
      if (metadata.robots?.split(',').some((directive) => directive.trim().toLowerCase() === 'noindex')) continue;
      entries.push({ pathname: publicPath });
    }
  }
  return entries;
}
