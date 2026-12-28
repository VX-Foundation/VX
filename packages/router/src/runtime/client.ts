import type {
  NavigationSnapshot,
  RouteCatalog,
  RouteHrefOptions,
  RouteLocation,
  RouteReference,
  RuntimeRouteRecord
} from '../types.js';
import { applyRouteMetadata } from './metadata.js';
import { mergeRouteMetadata } from '../metadata-merge.js';
import { PRIVATE_ROBOTS_DIRECTIVE, resolveSEOMetadata } from '../seo.js';
import type { SEOConfig } from '@vx-foundation/types';
import type { SEOMetadata } from '@vx-foundation/types';
import { createRouteLocation, matchRoute, type MatchedRoute } from './matcher.js';
import { createRouteCatalog } from './catalog.js';
import { isRedirectResult } from './lifecycle.js';
import { decodeRouteSearch, normalizeRoutePathname } from './search.js';
import { mountBoundary, mountRouteModules, resolveMountedRouteMetadata, routeActions, tryRetainLayoutBranch, type MountedRouteBranch } from './module.js';
import { matchRouteInterception } from '../build/slots-interception.js';
import { QueryClient, StoreRegistry, createHydrationRegistry, hydrateQueryClient, installStreamingPatches, readHydrationState, type DehydratedQueryState, type HydrationRegistry } from '@vx-foundation/runtime/client';
import { createPerformanceTrace, type PerformanceTrace, type PerformanceTraceMetadata } from '@vx-foundation/runtime/client';
import type { RuntimeInvalidation, RuntimeInvalidationContext } from '@vx-foundation/runtime/client';
import { VX_RENDER_INVALIDATION_EVENT, createRenderInvalidationEnvelope } from '@vx-foundation/types';
import type { NavigationPayloadTransport } from './client-payload.js';
import { announceRouteNavigation } from './client-announcer.js';
import {
  assertActive,
  createHistoryKey,
  currentHistoryIndex,
  currentHistoryKey,
  emitClientRouteDevtools,
  ensureHistoryKey,
  interpolateRedirect,
  mountInterceptedRouteBranch,
  navigationContext,
  normalizeBasePath,
  prepareInterceptedMount,
  resolveURL,
  routeCacheKey,
  routeProps,
  selectNotFoundRoute,
  routePrefix, stripBasePath,
  withBasePath
} from './client-navigation.js';
import {
  bindRouterDomEvents,
  captureRouteSnapshot,
  commitHistoryState,
  commitRouteDOM as commitRouteDOMOperation,
  createVisibleAnchorObserver,
  emitTransactionEvent,
  initRouter,
  mountRouteErrorBoundary,
  mountRouteLoadingBoundary,
  resolvePreloadEntry,
  restoreBlockedHistoryState,
  restoreRouteNavigation,
  runNavigationBlockers,
  scheduleEagerRoutePreloads,
  type ActiveRoute,
  type CommitRouteDOMTransitionOptions,
  type PreloadEntry,
  type PreservedRoute
} from './client-dom.js';

export { initRouter };


export interface RouterConfig<T> {
  routes: T[];
  onNavigate: (match: MatchedRoute<T>) => void;
  onNotFound?: (path: string) => void;
}

export interface NavigationOptions {
  replace?: boolean | undefined;
  history?: 'push' | 'replace' | 'pop' | 'none' | undefined;
  state?: unknown;
  bypassBlockers?: boolean | undefined;
  viewTransition?: boolean | undefined;
  transitionTypes?: readonly string[] | undefined;
  optimistic?: boolean | undefined;
}

export type NavigationTransactionStatus = 'pending' | 'committed' | 'cancelled' | 'failed';

export interface NavigationTransaction {
  id: string;
  url: URL;
  options: NavigationOptions;
  signal: AbortSignal;
  status: NavigationTransactionStatus;
  startedAt: number;
}

export interface BeforeNavigationContext {
  from: RouteLocation | undefined;
  to: RouteLocation;
  signal: AbortSignal;
  kind: 'push' | 'replace' | 'pop' | 'reload';
  state?: unknown;
}

export type NavigationBlocker = (context: BeforeNavigationContext) => boolean | string | void | Promise<boolean | string | void>;

export interface ApplicationRouterConfig {
  root: Element;
  routes: readonly RuntimeRouteRecord[];
  runtime?: Readonly<Record<string, unknown>>;
  window?: Window;
  document?: Document;
  maxPreservedRoutes?: number;
  basePath?: string;
  /** Locales that may prefix a route address (`/pt-BR/products`). The prefix is kept across navigations. */
  i18n?: { readonly locales: readonly string[] };
  adoptServerDocument?: boolean;
  /** Uses server-generated data/query payloads for non-client route transitions. */
  navigationPayloads?: NavigationPayloadTransport;
  seo?: SEOConfig;
  onBeforeNavigate?: (context: BeforeNavigationContext) => boolean | void | Promise<boolean | void>;
  onAfterNavigate?: (location: RouteLocation) => void;
  onBeforeLoad?: (context: BeforeNavigationContext) => void | Promise<void>;
  onAfterLoad?: (location: RouteLocation, data: Readonly<Record<string, unknown>>) => void | Promise<void>;
  confirmNavigation?: (message: string, context: BeforeNavigationContext) => boolean | Promise<boolean>;
  onNotFound?: (url: URL) => void;
  onError?: (error: unknown, location?: RouteLocation) => void;
  /** Runs after Client Query Cache invalidation and after the Render Fabric event is emitted. */
  onInvalidation?: (invalidation: RuntimeInvalidation, context: RuntimeInvalidationContext) => void | Promise<void>;
}


export interface ApplicationRouter {
  readonly current: RouteLocation | undefined;
  readonly actions: Readonly<Record<string, unknown>>;
  readonly routes: RouteCatalog;
  readonly performance: PerformanceTrace;
  readonly currentTransaction: NavigationTransaction | undefined;
  start(): Promise<void>;
  navigate(target: string | URL, options?: NavigationOptions): Promise<void>;
  navigateRoute(route: string | RouteReference, params?: Readonly<Record<string, unknown>>, hrefOptions?: RouteHrefOptions, options?: NavigationOptions): Promise<void>;
  block(blocker: NavigationBlocker): () => void;
  preload(target: string | URL): Promise<void>;
  /**
   * Stops the router. With `preserveDOM` the page stays on screen, so that another application can
   * take its place without a blank frame; the returned function then disposes the page that was kept.
   */
  dispose(options?: { preserveDOM?: boolean }): () => void;
}


export function createApplicationRouter(config: ApplicationRouterConfig): ApplicationRouter {
  const windowTarget = config.window ?? window;
  const documentTarget = config.document ?? document;
  const hydrationState = readHydrationState(documentTarget);
  const hydration: HydrationRegistry | undefined = !config.adoptServerDocument && config.root.hasAttribute('data-vx-ssr') ? createHydrationRegistry(config.root) : undefined;
  const suppliedQueryClient = config.runtime?.['queryClient'];
  const suppliedStores = config.runtime?.['stores'];
  const queryClient = suppliedQueryClient instanceof QueryClient ? suppliedQueryClient : new QueryClient();
  const stores = suppliedStores instanceof StoreRegistry ? suppliedStores : new StoreRegistry();
  let activeHydration = hydration;
  if (hydrationState?.queries) hydrateQueryClient(queryClient, hydrationState.queries as DehydratedQueryState);
  const runtime = Object.freeze({
    ...config.runtime,
    queryClient,
    stores,
    navigate: (location: string) => navigateInternal(resolveURL(location, windowTarget), {}),
    onInvalidation: async (invalidation: RuntimeInvalidation, context: RuntimeInvalidationContext) => {
      try {
        const detail = createRenderInvalidationEnvelope({
          tags: invalidation.tags,
          queries: invalidation.queries,
          ...(context.mutationId ? { mutationId: context.mutationId } : {}),
          source: context.source
        });
        const event = documentTarget.createEvent('CustomEvent'); event.initCustomEvent(VX_RENDER_INVALIDATION_EVENT, false, false, detail); windowTarget.dispatchEvent(event);
      } catch (error) {
        config.onError?.(error, active?.location ?? adoptedLocation);
      }
      await config.onInvalidation?.(invalidation, context);
    },
    get hydration() { return activeHydration; },
    ...(hydrationState?.forms ? { formStates: hydrationState.forms } : {})
  });
  const stopStreaming = installStreamingPatches(documentTarget);
  let hydrating = Boolean(hydration);
  const maxPreservedRoutes = config.maxPreservedRoutes ?? 20;
  const basePath = normalizeBasePath(config.basePath);
  const locales = config.i18n?.locales;
  /** Base path plus the locale segment of the given address, so a route keeps the language it was opened in. */
  const prefixOf = (url: { readonly pathname: string }): string => routePrefix(url.pathname, basePath, locales);
  const catalog = createRouteCatalog(config.routes);
  const blockers = new Set<NavigationBlocker>();
  const preserved = new Map<string, PreservedRoute>();
  const snapshots = new Map<string, NavigationSnapshot>();
  const preloads = new Map<string, Promise<PreloadEntry>>();
  let active: ActiveRoute | undefined;
  let adoptedLocation: RouteLocation | undefined;
  let controller: AbortController | undefined;
  let currentTransaction: NavigationTransaction | undefined;
  let restoringBlockedHistory = false;
  let loadingDispose: (() => void) | undefined;
  let started = false;
  let disposed = false;
  let currentActions: Readonly<Record<string, unknown>> = Object.freeze({});
  let visibleObserver: { observeAll(): void; disconnect(): void } | undefined;
  let unbindDomEvents: (() => void) | undefined;
  const performanceTrace = createPerformanceTrace({ emitDevtools: true });

  function startNavigationTransaction(url: URL, options: NavigationOptions): NavigationTransaction {
    const previous = currentTransaction;
    if (previous?.status === 'pending') {
      previous.status = 'cancelled';
      emitTransactionEvent(previous, 'end', { reason: 'superseded' });
    }
    controller?.abort(new DOMException('Navigation superseded.', 'AbortError'));
    const navigation = new AbortController();
    controller = navigation;
    const transaction: NavigationTransaction = {
      id: createHistoryKey(),
      url: new URL(url.href),
      options: { ...options },
      signal: navigation.signal,
      status: 'pending',
      startedAt: Date.now()
    };
    currentTransaction = transaction;
    emitTransactionEvent(transaction, 'start', { stage: 'created' });
    return transaction;
  }

  function updateNavigationTransaction(transaction: NavigationTransaction, url: URL, options: NavigationOptions, metadata: Readonly<Record<string, unknown>> = {}): void {
    transaction.url = new URL(url.href);
    transaction.options = { ...options };
    emitTransactionEvent(transaction, 'update', metadata);
  }

  function finishNavigationTransaction(transaction: NavigationTransaction, status: 'committed' | 'cancelled' | 'failed', metadata: Readonly<Record<string, unknown>> = {}): void {
    if (transaction.status !== 'pending') return;
    transaction.status = status;
    emitTransactionEvent(transaction, 'end', metadata);
  }

  const router: ApplicationRouter = {
    get current() { return active?.location ?? adoptedLocation; },
    get actions() { return currentActions; },
    get routes() { return catalog; },
    performance: performanceTrace,
    get currentTransaction() { return currentTransaction; },
    async start() {
      if (started) return;
      assertAvailable();
      const startupSpan = performanceTrace.start('startup', 'router.start', { routeCount: config.routes.length });
      started = true;
      try {
        installListeners();
        ensureHistoryKey(windowTarget);
        if (config.adoptServerDocument) {
        const url = new URL(windowTarget.location.href);
        const matchedPath = stripBasePath(url.pathname, prefixOf(url));
        const match = matchedPath === undefined ? null : matchRoute(matchedPath, config.routes);
        if (match) { adoptedLocation = createRouteLocation(match.route, url, match.params); emitRouteDevtools(match.route, adoptedLocation, match.route.policy.metadata); }
        } else {
          await navigateInternal(new URL(windowTarget.location.href), { history: 'pop' });
        }
        scheduleConfiguredPreloads();
      } finally {
        startupSpan.end({ hydratedDocument: Boolean(hydration) });
      }
    },
    navigate(target, options = {}) {
      assertAvailable();
      return navigateInternal(resolveURL(target, windowTarget), options);
    },
    navigateRoute(route, params = {}, hrefOptions = {}, options = {}) {
      assertAvailable();
      const reference = typeof route === 'string' ? catalog.get(route) : route;
      const href = withBasePath(reference.build(params, hrefOptions), prefixOf(windowTarget.location));
      return navigateInternal(resolveURL(href, windowTarget), options);
    },
    block(blocker) {
      assertAvailable();
      blockers.add(blocker);
      return () => blockers.delete(blocker);
    },
    preload(target) {
      assertAvailable();
      return preloadURL(resolveURL(target, windowTarget));
    },
    dispose(options?: { preserveDOM?: boolean }) {
      if (disposed) return () => undefined;
      disposed = true;
      controller?.abort(new DOMException('Router disposed.', 'AbortError'));
      loadingDispose?.();
      const kept = options?.preserveDOM ? active?.mounted : undefined;
      if (!kept) active?.mounted.dispose();
      for (const entry of preserved.values()) entry.mounted.dispose();
      preserved.clear();
      preloads.clear();
      snapshots.clear();
      removeListeners();
      visibleObserver?.disconnect();
      stopStreaming();
      hydration?.dispose();
      if (!(suppliedQueryClient instanceof QueryClient)) queryClient.dispose();
      if (!(suppliedStores instanceof StoreRegistry)) stores.dispose();
      active = undefined;
      adoptedLocation = undefined;
      currentActions = Object.freeze({});
      currentTransaction = undefined;
      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        kept?.dispose();
      };
    }
  };

  return router;

  async function navigateInternal(url: URL, options: NavigationOptions, redirectDepth = 0, transaction?: NavigationTransaction): Promise<void> {
    if (redirectDepth > 10) {
      if (transaction) finishNavigationTransaction(transaction, 'failed', { reason: 'redirect-loop' });
      throw new Error('VX router detected a redirect loop.');
    }
    if (url.origin !== windowTarget.location.origin) {
      // Only web addresses may leave the application: `javascript:` and `data:` would run script in this page.
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        if (transaction) finishNavigationTransaction(transaction, 'failed', { reason: 'unsafe-protocol' });
        throw new Error(`VX router refused to navigate to a '${url.protocol}' address.`);
      }
      windowTarget.location.assign(url.href);
      return;
    }

    const navigationTransaction = transaction ?? startNavigationTransaction(url, options);
    updateNavigationTransaction(navigationTransaction, url, options, { stage: 'route-resolution' });
    const resolutionSpan = performanceTrace.start('route-resolution', 'match route', { pathname: url.pathname });
    const matchedPath = stripBasePath(url.pathname, prefixOf(url));
    const match = matchedPath === undefined ? null : matchRoute(matchedPath, config.routes);
    resolutionSpan.end({ matched: Boolean(match) });
    if (!match) {
      await showNotFound(url, options, navigationTransaction);
      return;
    }
    const route = match.route;
    const canonicalPath = normalizeRoutePathname(matchedPath!, route.policy.navigation?.trailingSlash ?? 'never');
    if (canonicalPath !== matchedPath) {
      url = new URL(url.href);
      url.pathname = withBasePath(canonicalPath, prefixOf(url));
      options = { ...options, history: 'replace', replace: true };
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'canonicalize' });
    }
    if (route.policy.redirect) {
      const redirectPath = interpolateRedirect(route.policy.redirect.to, match.params);
      const target = new URL(redirectPath.startsWith('/') ? withBasePath(redirectPath, prefixOf(url)) : redirectPath, url);
      const redirectOptions: NavigationOptions = {
        ...options,
        replace: route.policy.redirect.replace,
        ...(route.policy.redirect.replace ? { history: 'replace' as const } : options.history ? { history: options.history } : {})
      };
      updateNavigationTransaction(navigationTransaction, target, redirectOptions, { stage: 'redirect', redirectFrom: url.href });
      await navigateInternal(target, redirectOptions, redirectDepth + 1, navigationTransaction);
      return;
    }
    if (!route.pagePath || !route.loadPage) {
      finishNavigationTransaction(navigationTransaction, 'failed', { stage: 'route-resolution', reason: 'missing-page-component' });
      throw new Error(`Route '${route.path}' has no page component and does not redirect.`);
    }

    const rawLocation = createRouteLocation(route, url, match.params);
    const location: RouteLocation = Object.freeze({ ...rawLocation, searchValues: decodeRouteSearch(rawLocation.search, route.policy.search) });
    const navigationSpan = performanceTrace.start('navigation', 'navigate', {
      route: route.path,
      history: options.history ?? (options.replace ? 'replace' : 'push')
    });
    let navigationCompleted = false;
    const finishNavigation = (status: string, metadata: PerformanceTraceMetadata = {}) => {
      if (navigationCompleted) return;
      navigationCompleted = true;
      navigationSpan.end({ status, ...metadata });
    };
    let approved: boolean | void;
    try {
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'before-load' });
      const context = navigationContext(active?.location ?? adoptedLocation, location, navigationTransaction.signal, options);
      approved = await config.onBeforeNavigate?.(context);
      if (approved !== false && !options.bypassBlockers) approved = await runBlockers(context);
      if (approved !== false) await config.onBeforeLoad?.(context);
      assertActive(navigationTransaction.signal);
    } catch (error) {
      if (navigationTransaction.signal.aborted) {
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'before-load', reason: 'aborted' });
        finishNavigation('aborted');
        return;
      }
      finishNavigationTransaction(navigationTransaction, 'failed', { stage: 'before-load' });
      finishNavigation('failed', { stage: 'before-load' });
      config.onError?.(error, location);
      return;
    }
    if (approved === false) {
      if (options.history === 'pop') restoreBlockedHistory(active?.location ?? adoptedLocation);
      finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'before-load', reason: 'blocked' });
      finishNavigation('blocked');
      return;
    }

    const key = routeCacheKey(route, location);
    const restored = preserved.get(key);
    if (restored) {
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'commit', source: 'preserved-route' });
      preserveOrDisposeActive();
      hideLoading();
      preserved.delete(key);
      await commitRouteDOM(route, () => config.root.replaceChildren(restored.fragment), navigationTransaction.signal, {
        viewTransition: options.viewTransition,
        types: options.transitionTypes,
        optimistic: options.optimistic
      });
      commitHistory(url, options);
      const historyKey = currentHistoryKey(windowTarget);
      active = { key, historyKey, historyIndex: currentHistoryIndex(windowTarget) ?? 0, route, location, data: restored.data, mounted: restored.mounted, metadata: restored.metadata };
      adoptedLocation = undefined;
      currentActions = routeActions(route, restored.mounted);
      const resolvedMetadata = resolveSEOMetadata(config.seo, mergeRouteMetadata(route.policy.metadata, restored.metadata), location.url);
      applyRouteMetadata(resolvedMetadata, documentTarget);
      emitRouteDevtools(route, location, resolvedMetadata);
      announceRouteNavigation(route, location, documentTarget);
      restoreNavigation(location, historyKey, options.history === 'pop');
      observeVisibleAnchors();
      config.onAfterNavigate?.(location);
      finishNavigationTransaction(navigationTransaction, 'committed', { source: 'preserved-route' });
      finishNavigation('restored', { source: 'preserved-route' });
      return;
    }

    try {
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'load' });
      if (!hydrating) await showLoading(route, location, navigationTransaction.signal);
      const moduleSpan = performanceTrace.start('module-resolution', 'load route modules and data', { route: route.path });
      let entry: PreloadEntry;
      try {
        entry = await getPreloadEntry(route, location, navigationTransaction.signal, true);
        moduleSpan.end({ status: 'ready', data: Object.keys(entry.data).length > 0 });
      } catch (error) {
        moduleSpan.end({ status: 'failed' });
        throw error;
      }
      if (entry.data && Object.prototype.hasOwnProperty.call(entry.data, '__vxMiddlewareResult')) {
        const result = entry.data['__vxMiddlewareResult'];
        if (result === false) { hideLoading(); return; }
        if (result instanceof Response) {
          const target = result.headers.get('location');
          if (target && result.status >= 300 && result.status < 400) {
            hideLoading();
            await navigateInternal(new URL(target, url), { ...options, history: 'replace', bypassBlockers: true }, redirectDepth + 1);
            return;
          }
          throw new Error(`Client route middleware returned an unsupported Response with status ${result.status}.`);
        }
        if (isRedirectResult(result)) {
          hideLoading();
          const target = new URL(result.redirect.startsWith('/') ? withBasePath(result.redirect, prefixOf(url)) : result.redirect, url);
            const redirectOptions = { ...options, bypassBlockers: true, ...(result.replace === false ? (options.history ? { history: options.history } : {}) : { history: 'replace' as const }) };
            updateNavigationTransaction(navigationTransaction, target, redirectOptions, { stage: 'redirect', redirectFrom: url.href, source: 'middleware' });
            await navigateInternal(target, redirectOptions, redirectDepth + 1, navigationTransaction);
          return;
        }
      }
      assertActive(navigationTransaction.signal);
      hideLoading();
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'commit' });
      const props = routeProps(location, entry.data);
      let mounted: MountedRouteBranch | undefined;
      let previousFragment: DocumentFragment | undefined;
      let retainedBranch: MountedRouteBranch | null = null;
      const previousActive = active;
      const softInterception = !hydrating && options.history !== 'pop' && options.history !== 'none' && previousActive
        ? matchRouteInterception(canonicalPath, previousActive.route.loadInterceptions)
        : null;
      const interceptedBundle = softInterception && previousActive ? await prepareInterceptedMount(previousActive.route, softInterception) : null;
      const nextRoot = documentTarget.createElement('div');
      const hydrationSpan = hydrating ? performanceTrace.start('hydration', 'hydrate route', { route: route.path }) : undefined;
      const commitSpan = performanceTrace.start('navigation', 'commit route', { route: route.path });
      try {
        const isInterception = Boolean(softInterception && previousActive && interceptedBundle);
        const slotName = softInterception?.interception.slotName ?? previousActive?.interception?.slotName;
        const isDismissal = Boolean(!isInterception && previousActive?.interception);
        const transitionTypes = [
          ...(options.transitionTypes ?? []),
          ...(options.optimistic ? ['optimistic'] : [])
        ];

        await commitRouteDOM(route, () => {
          if (!hydrating && !isInterception && !isDismissal && previousActive) {
            retainedBranch = tryRetainLayoutBranch(
              previousActive.mounted,
              previousActive.route,
              previousActive.location,
              route,
              location,
              entry.loaded,
              props,
              runtime
            );
          }

          if (retainedBranch) {
            mounted = retainedBranch;
            return;
          }

          mounted = softInterception && previousActive && interceptedBundle
            ? mountInterceptedRouteBranch(nextRoot, previousActive.route, previousActive.location, previousActive.data, route, url, entry.data, softInterception, interceptedBundle, runtime)
            : mountRouteModules(nextRoot, route, entry.loaded, props, runtime);
          if (previousActive) {
            captureCurrentSnapshot(previousActive);
            previousFragment = documentTarget.createDocumentFragment();
            while (config.root.firstChild) previousFragment.appendChild(config.root.firstChild);
          }
          config.root.replaceChildren(...Array.from(nextRoot.childNodes));
          if (mounted) mounted.root = config.root;
        }, navigationTransaction.signal, {
          viewTransition: options.viewTransition,
          types: transitionTypes,
          slotName,
          isInterception,
          isDismissal,
          optimistic: options.optimistic
        });
        commitSpan.end({ status: 'ready' });
      } catch (error) {
        if (previousFragment) config.root.replaceChildren(...Array.from(previousFragment.childNodes));
        else if (!previousActive) config.root.replaceChildren();
        mounted?.dispose();
        commitSpan.end({ status: 'failed' });
        hydrationSpan?.end({ status: 'failed' });
        throw error;
      }
      if (!mounted) throw new Error(`Route '${route.path}' did not mount.`);
      if (previousActive) {
        if (retainedBranch) {
          // Layout retention preserved ancestor layout instances; old child segments were disposed.
        } else if (previousFragment && previousActive.route.policy.preserve.state) {
          preserved.set(previousActive.key, { ...previousActive, fragment: previousFragment });
          enforcePreservationLimit();
        } else {
          previousActive.mounted.dispose();
        }
        if (active === previousActive) active = undefined;
      }
      completeHydration();
      hydrationSpan?.end({ status: 'complete' });
      commitHistory(url, options);
      const historyKey = currentHistoryKey(windowTarget);
      const effectiveRoute = softInterception && previousActive ? previousActive.route : route;
      const metadata = resolveMountedRouteMetadata(effectiveRoute, entry.loaded, mounted);
      active = {
        key,
        historyKey,
        historyIndex: currentHistoryIndex(windowTarget) ?? 0,
        route: effectiveRoute,
        location,
        data: entry.data,
        mounted,
        metadata,
        ...(softInterception ? {
          interception: {
            slotName: softInterception.interception.slotName,
            targetRoute: route
          }
        } : {})
      };
      adoptedLocation = undefined;
      currentActions = routeActions(route, mounted);
      const resolvedMetadata = resolveSEOMetadata(config.seo, mergeRouteMetadata(route.policy.metadata, metadata), location.url);
      applyRouteMetadata(resolvedMetadata, documentTarget);
      emitRouteDevtools(route, location, resolvedMetadata);
      announceRouteNavigation(route, location, documentTarget);
      restoreNavigation(location, historyKey, options.history === 'pop');
      observeVisibleAnchors();
      await config.onAfterLoad?.(location, entry.data);
      config.onAfterNavigate?.(location);
      finishNavigationTransaction(navigationTransaction, 'committed', { stage: 'commit', moduleCount: entry.loaded.layouts.length + 1, data: Object.keys(entry.data).length > 0 });
      finishNavigation('committed', { moduleCount: entry.loaded.layouts.length + 1, data: Object.keys(entry.data).length > 0 });
    } catch (error) {
      if (navigationTransaction.signal.aborted) {
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'load-or-commit', reason: 'aborted' });
        finishNavigation('aborted');
        return;
      }
      hideLoading();
      await showError(route, location, error);
      finishNavigationTransaction(navigationTransaction, 'failed', { stage: 'load-or-commit', errorBoundary: Boolean(route.loadError) });
      finishNavigation('failed', { stage: 'commit', errorBoundary: Boolean(route.loadError) });
      config.onError?.(error, location);
    }
  }

  async function preloadURL(url: URL): Promise<void> {
    if (url.origin !== windowTarget.location.origin) return;
    const pathname = stripBasePath(url.pathname, prefixOf(url));
    const match = pathname === undefined ? null : matchRoute(pathname, config.routes);
    if (!match || match.route.policy.preload === 'none' || match.route.policy.redirect || !match.route.pagePath) return;
    const location = createRouteLocation(match.route, url, match.params);
    await getPreloadEntry(match.route, location, undefined, true);
  }

  function getPreloadEntry(
    route: RuntimeRouteRecord,
    location: RouteLocation,
    signal: AbortSignal | undefined,
    includeData: boolean
  ): Promise<PreloadEntry> {
    return resolvePreloadEntry({
      route,
      location,
      signal,
      includeData,
      preloads,
      navigationPayloads: config.navigationPayloads,
      windowTarget,
      queryClient,
      runtime
    });
  }

  function completeHydration(): void {
    if (!hydrating) return;
    hydrating = false;
    config.root.removeAttribute('data-vx-ssr');
    const completedHydration = activeHydration;
    activeHydration = undefined;
    completedHydration?.dispose();
  }

  function preserveOrDisposeActive(): void {
    if (!active) return;
    captureCurrentSnapshot(active);
    if (active.route.policy.preserve.state) {
      const fragment = documentTarget.createDocumentFragment();
      while (config.root.firstChild) fragment.appendChild(config.root.firstChild);
      preserved.set(active.key, { ...active, fragment });
      enforcePreservationLimit();
    } else {
      active.mounted.dispose();
    }
    active = undefined;
    currentActions = Object.freeze({});
  }

  function enforcePreservationLimit(): void {
    while (preserved.size > maxPreservedRoutes) {
      const firstKey = preserved.keys().next().value as string | undefined;
      if (!firstKey) return;
      const entry = preserved.get(firstKey);
      preserved.delete(firstKey);
      entry?.mounted.dispose();
    }
  }

  async function showLoading(route: RuntimeRouteRecord, location: RouteLocation, signal: AbortSignal): Promise<void> {
    hideLoading();
    loadingDispose = await mountRouteLoadingBoundary(config.root, documentTarget, route, location, signal, runtime);
  }

  async function showError(route: RuntimeRouteRecord, location: RouteLocation, error: unknown): Promise<void> {
    loadingDispose = await mountRouteErrorBoundary(config.root, route, location, error, runtime, config.onError);
  }

  async function showNotFound(url: URL, options: NavigationOptions, navigationTransaction: NavigationTransaction): Promise<void> {
    updateNavigationTransaction(navigationTransaction, url, options, { stage: 'not-found' });
    const logicalPath = stripBasePath(url.pathname, prefixOf(url)) ?? url.pathname;
    const location: RouteLocation = Object.freeze({
      id: '__vx_not_found__', name: 'not-found', path: logicalPath, pathname: url.pathname,
      search: url.searchParams, searchValues: Object.freeze(Object.fromEntries(url.searchParams.entries())),
      hash: url.hash, params: Object.freeze({}), url
    });
    try {
      const context = navigationContext(active?.location ?? adoptedLocation, location, navigationTransaction.signal, options);
      let approved = await config.onBeforeNavigate?.(context);
      if (approved !== false && !options.bypassBlockers) approved = await runBlockers(context);
      if (approved !== false) await config.onBeforeLoad?.(context);
      assertActive(navigationTransaction.signal);
      if (approved === false) {
        if (options.history === 'pop') restoreBlockedHistory(router.current);
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'not-found', reason: 'blocked' });
        return;
      }
      hideLoading();
      preserveOrDisposeActive();
      const boundaryRoute = selectNotFoundRoute(logicalPath, config.routes);
      if (boundaryRoute?.loadNotFound) {
        const module = await boundaryRoute.loadNotFound();
        assertActive(navigationTransaction.signal);
        loadingDispose = mountBoundary(config.root, module, { path: logicalPath, route: location, url }, runtime);
        const resolvedMetadata = resolveSEOMetadata(config.seo, { ...boundaryRoute.policy.metadata, robots: PRIVATE_ROBOTS_DIRECTIVE }, location.url);
        applyRouteMetadata(resolvedMetadata, documentTarget);
        emitRouteDevtools(boundaryRoute, location, resolvedMetadata);
        announceRouteNavigation(boundaryRoute, location, documentTarget);
      } else {
        config.root.replaceChildren();
        config.onNotFound?.(url);
      }
      assertActive(navigationTransaction.signal);
      commitHistory(url, options);
      adoptedLocation = location;
      config.onAfterNavigate?.(location);
      finishNavigationTransaction(navigationTransaction, 'committed', { stage: 'not-found' });
    } catch (error) {
      if (navigationTransaction.signal.aborted) {
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'not-found', reason: 'aborted' });
        return;
      }
      config.root.replaceChildren();
      finishNavigationTransaction(navigationTransaction, 'failed', { stage: 'not-found' });
      config.onError?.(error, location);
    }
  }

  function emitRouteDevtools(route: RuntimeRouteRecord, location: RouteLocation, metadata: SEOMetadata): void {
    emitClientRouteDevtools(route, location, metadata);
  }

  function hideLoading(): void {
    loadingDispose?.();
    loadingDispose = undefined;
  }

  function captureCurrentSnapshot(entry: ActiveRoute): void {
    captureRouteSnapshot(entry, config.root, windowTarget, documentTarget, snapshots);
  }

  function restoreNavigation(location: RouteLocation, historyKey: string, pop: boolean): void {
    restoreRouteNavigation({
      location,
      historyKey,
      pop,
      active,
      root: config.root,
      windowTarget,
      documentTarget,
      snapshots
    });
  }

  function commitHistory(url: URL, options: NavigationOptions): void {
    commitHistoryState(url, options, windowTarget);
  }

  function restoreBlockedHistory(location: RouteLocation | undefined): void {
    restoreBlockedHistoryState(location, active, windowTarget, () => {
      restoringBlockedHistory = true;
    });
  }

  function installListeners(): void {
    unbindDomEvents = bindRouterDomEvents({
      windowTarget,
      documentTarget,
      basePath,
      ...(locales ? { locales } : {}),
      routes: config.routes,
      hasBlockers: () => blockers.size > 0,
      consumeRestoringBlockedHistory: () => {
        if (restoringBlockedHistory) {
          restoringBlockedHistory = false;
          return true;
        }
        return false;
      },
      getCurrentLocation: () => active?.location ?? adoptedLocation,
      onScheduleNavigation: scheduleNavigation,
      onScheduleHashNavigation: scheduleHashNavigation,
      onSchedulePreload: schedulePreload
    });
    visibleObserver = createVisibleAnchorObserver({
      windowTarget,
      root: config.root,
      basePath,
      ...(locales ? { locales } : {}),
      routes: config.routes,
      onPreload: schedulePreload
    });
    observeVisibleAnchors();
  }

  function removeListeners(): void {
    unbindDomEvents?.();
    unbindDomEvents = undefined;
  }

  function observeVisibleAnchors(): void {
    visibleObserver?.observeAll();
  }

  function scheduleConfiguredPreloads(): void {
    scheduleEagerRoutePreloads(config.routes, prefixOf(windowTarget.location), windowTarget, schedulePreload);
  }

  function scheduleNavigation(url: URL, options: NavigationOptions): void {
    void navigateInternal(url, options).catch((error) => config.onError?.(error, active?.location));
  }

  function scheduleHashNavigation(url: URL, options: NavigationOptions): void {
    void navigateHash(url, options).catch((error) => config.onError?.(error, active?.location));
  }

  async function navigateHash(url: URL, options: NavigationOptions): Promise<void> {
    const navigationTransaction = startNavigationTransaction(url, options);
    const current = active?.location ?? adoptedLocation;
    const pathname = stripBasePath(url.pathname, prefixOf(url));
    const match = pathname === undefined ? null : matchRoute(pathname, config.routes);
    if (!match || (current && (current.pathname !== url.pathname || current.search.toString() !== url.searchParams.toString()))) {
      await navigateInternal(url, options, 0, navigationTransaction);
      return;
    }
    const rawLocation = createRouteLocation(match.route, url, match.params);
    const location: RouteLocation = Object.freeze({ ...rawLocation, searchValues: decodeRouteSearch(rawLocation.search, match.route.policy.search) });
    updateNavigationTransaction(navigationTransaction, url, options, { stage: 'before-load', kind: 'hash' });
    try {
      const context = navigationContext(current, location, navigationTransaction.signal, options);
      let approved = await config.onBeforeNavigate?.(context);
      if (approved !== false && !options.bypassBlockers) approved = await runBlockers(context);
      assertActive(navigationTransaction.signal);
      if (approved === false) {
        if (options.history === 'pop' && current) windowTarget.history.replaceState(windowTarget.history.state, '', current.url.href);
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'before-load', kind: 'hash', reason: 'blocked' });
        return;
      }
      updateNavigationTransaction(navigationTransaction, url, options, { stage: 'commit', kind: 'hash' });
      commitHistory(url, options);
      const historyKey = currentHistoryKey(windowTarget);
      if (active) active = { ...active, location, historyKey, historyIndex: currentHistoryIndex(windowTarget) ?? 0 };
      else adoptedLocation = location;
      restoreNavigation(location, historyKey, options.history === 'pop');
      config.onAfterNavigate?.(location);
      finishNavigationTransaction(navigationTransaction, 'committed', { stage: 'commit', kind: 'hash' });
    } catch (error) {
      if (navigationTransaction.signal.aborted) {
        finishNavigationTransaction(navigationTransaction, 'cancelled', { stage: 'hash', reason: 'aborted' });
        return;
      }
      finishNavigationTransaction(navigationTransaction, 'failed', { stage: 'hash' });
      throw error;
    }
  }

  function schedulePreload(url: URL): void {
    void preloadURL(url).catch((error) => config.onError?.(error, active?.location));
  }

  async function commitRouteDOM(
    route: RuntimeRouteRecord,
    operation: () => void,
    signal: AbortSignal,
    transitionOptions?: CommitRouteDOMTransitionOptions
  ): Promise<void> {
    await commitRouteDOMOperation(route, operation, signal, documentTarget, transitionOptions);
  }

  async function runBlockers(context: BeforeNavigationContext): Promise<boolean> {
    return runNavigationBlockers(blockers, context, windowTarget, config.confirmNavigation);
  }

  function assertAvailable(): void {
    if (disposed) throw new Error('VX router has been disposed.');
  }
}

