import type {
  NavigationSnapshot,
  RouteLocation,
  RuntimeRouteRecord
} from '../types.js';
import type { SEOMetadata } from '@vx-foundation/types';
import { matchRoute } from './matcher.js';
import { executeRoutePipeline } from './lifecycle.js';
import { decodeRouteSearch } from './search.js';
import {
  loadRouteModules,
  mountBoundary,
  preloadRouteData,
  type LoadedRouteModules,
  type MountedRouteBranch
} from './module.js';
import {
  hydrateQueryClient,
  runRouteTransition,
  type QueryClient
} from '@vx-foundation/runtime/client';
import { emitDevtoolsEvent } from '@vx-foundation/runtime/devtools';
import { fetchNavigationPayload, type NavigationPayloadTransport } from './client-payload.js';
import {
  HISTORY_INDEX_KEY,
  HISTORY_KEY,
  assertActive,
  closestAnchor,
  createHistoryKey,
  currentHistoryIndex,
  currentHistoryKey,
  findFocusTarget,
  focusElement,
  focusIdentity,
  focusRouteStart,
  isRecord,
  isTextControl,
  routeCacheKey,
  routeProps,
  safeDecodeHash,
  shouldHandleAnchor,
  routePrefix, stripBasePath,
  withBasePath
} from './client-navigation.js';
import type {
  BeforeNavigationContext,
  NavigationBlocker,
  NavigationOptions,
  NavigationTransaction,
  RouterConfig
} from './client.js';

export interface ActiveRoute {
  key: string;
  data: Readonly<Record<string, unknown>>;
  historyKey: string;
  route: RuntimeRouteRecord;
  location: RouteLocation;
  mounted: MountedRouteBranch;
  metadata: SEOMetadata;
  historyIndex?: number | undefined;
  interception?: {
    slotName?: string | undefined;
    targetRoute?: RuntimeRouteRecord | undefined;
  } | undefined;
}

export interface PreservedRoute extends ActiveRoute {
  fragment: DocumentFragment;
}

export interface PreloadEntry {
  loaded: LoadedRouteModules;
  data: Readonly<Record<string, unknown>>;
  completed: boolean;
}

export function emitTransactionEvent(
  transaction: NavigationTransaction,
  phase: 'start' | 'update' | 'end',
  metadata: Readonly<Record<string, unknown>> = {}
): void {
  emitDevtoolsEvent('navigation', phase === 'start' ? 'register' : 'update', `navigation:${transaction.id}`, {
    id: transaction.id,
    category: 'navigation',
    name: 'navigation transaction',
    status: transaction.status,
    value: {
      href: transaction.url.href,
      pathname: transaction.url.pathname,
      search: transaction.url.search,
      hash: transaction.url.hash
    },
    metadata: { phase, startedAt: transaction.startedAt, ...metadata },
    createdAt: transaction.startedAt,
    updatedAt: Date.now()
  });
}

/** How long a prefetched entry (hover, viewport) may wait for the navigation that consumes it. */
const PRELOAD_FRESH_MS = 30_000;
const preloadOwners = new WeakMap<Promise<PreloadEntry>, { readonly signal: AbortSignal | undefined; readonly createdAt: number }>();

function reusablePreload(preloads: Map<string, Promise<PreloadEntry>>, key: string): Promise<PreloadEntry> | undefined {
  const existing = preloads.get(key);
  if (!existing) return undefined;
  const owner = preloadOwners.get(existing);
  // A task owned by a superseded navigation rejects with that navigation's abort reason, and a
  // prefetch that nobody consumed in time holds loader data that is no longer current.
  if (owner && (owner.signal?.aborted || Date.now() - owner.createdAt > PRELOAD_FRESH_MS)) {
    preloads.delete(key);
    return undefined;
  }
  return existing;
}

export function resolvePreloadEntry(options: {
  readonly route: RuntimeRouteRecord;
  readonly location: RouteLocation;
  readonly signal: AbortSignal | undefined;
  readonly includeData: boolean;
  readonly preloads: Map<string, Promise<PreloadEntry>>;
  readonly navigationPayloads: NavigationPayloadTransport | undefined;
  readonly windowTarget: Window;
  readonly queryClient: QueryClient;
  readonly runtime: Readonly<Record<string, unknown>>;
}): Promise<PreloadEntry> {
  const { route, location, signal, includeData, preloads, navigationPayloads, windowTarget, queryClient, runtime } = options;
  const preparedLocation: RouteLocation = location.searchValues
    ? location
    : Object.freeze({ ...location, searchValues: decodeRouteSearch(location.search, route.policy.search) });
  const key = routeCacheKey(route, preparedLocation);
  const forget = (task: Promise<PreloadEntry>): void => {
    if (preloads.get(key) === task) preloads.delete(key);
  };
  const existing = reusablePreload(preloads, key);
  if (existing) {
    return existing.then((entry) => {
      assertActive(signal);
      // A navigation consumes the entry: the next visit must load its data again.
      if (signal && entry.completed) forget(existing);
      return entry;
    });
  }
  const task = (async () => {
    const payloadTask = includeData
      ? fetchNavigationPayload({
          transport: navigationPayloads,
          route,
          location: preparedLocation,
          window: windowTarget,
          ...(signal ? { signal } : {})
        })
      : Promise.resolve(undefined);
    const [loaded, payload] = await Promise.all([loadRouteModules(route, undefined), payloadTask]);
    assertActive(signal);
    let data: Readonly<Record<string, unknown>> = Object.freeze({});
    if (includeData) {
      if (payload) {
        hydrateQueryClient(queryClient, payload.queries);
        data =
          payload.middlewareResult === undefined
            ? payload.data
            : Object.freeze({ ...payload.data, __vxMiddlewareResult: payload.middlewareResult });
      } else {
        const pipelineController = signal ? undefined : new AbortController();
        const activeSignal = signal ?? pipelineController!.signal;
        const pipeline = await executeRoutePipeline({ route, location: preparedLocation, signal: activeSignal, runtime });
        data =
          pipeline.middlewareResult === undefined
            ? pipeline.data
            : Object.freeze({ ...pipeline.data, __vxMiddlewareResult: pipeline.middlewareResult });
        await preloadRouteData(route, loaded, routeProps(preparedLocation, data), runtime, signal);
      }
    }
    return { loaded, data, completed: includeData };
  })();
  preloadOwners.set(task, { signal, createdAt: Date.now() });
  preloads.set(key, task);
  task.then((entry) => { if (signal && entry.completed) forget(task); }, () => forget(task));
  return task;
}

export async function mountRouteLoadingBoundary(
  root: Element,
  documentTarget: Document,
  route: RuntimeRouteRecord,
  location: RouteLocation,
  signal: AbortSignal,
  runtime: Readonly<Record<string, unknown>>
): Promise<(() => void) | undefined> {
  if (!route.loadLoading) return undefined;
  const module = await route.loadLoading();
  assertActive(signal);
  const host = documentTarget.createElement('div');
  host.dataset['vxRouteLoading'] = 'true';
  host.setAttribute('aria-live', 'polite');
  root.appendChild(host);
  try {
    const disposeBoundary = mountBoundary(host, module, routeProps(location), runtime);
    return () => {
      disposeBoundary();
      host.remove();
    };
  } catch (error) {
    host.remove();
    throw error;
  }
}

export async function mountRouteErrorBoundary(
  root: Element,
  route: RuntimeRouteRecord,
  location: RouteLocation,
  error: unknown,
  runtime: Readonly<Record<string, unknown>>,
  onError?: (error: unknown, location?: RouteLocation) => void
): Promise<(() => void) | undefined> {
  if (!route.loadError) return undefined;
  try {
    const module = await route.loadError();
    return mountBoundary(root, module, { ...routeProps(location), error }, runtime);
  } catch (boundaryError) {
    onError?.(boundaryError, location);
    return undefined;
  }
}

export function captureRouteSnapshot(
  entry: ActiveRoute,
  root: Element,
  windowTarget: Window,
  documentTarget: Document,
  snapshots: Map<string, NavigationSnapshot>
): void {
  const historyKey = entry.historyKey;
  const activeElement = documentTarget.activeElement;
  const snapshot: NavigationSnapshot = {
    key: historyKey,
    scrollX: windowTarget.scrollX,
    scrollY: windowTarget.scrollY
  };
  if (entry.route.policy.preserve.focus && activeElement instanceof HTMLElement && root.contains(activeElement)) {
    snapshot.focusedId = focusIdentity(activeElement);
    if (isTextControl(activeElement)) {
      if (activeElement.selectionStart !== null) snapshot.selectionStart = activeElement.selectionStart;
      if (activeElement.selectionEnd !== null) snapshot.selectionEnd = activeElement.selectionEnd;
    }
  }
  snapshots.set(historyKey, snapshot);
}

export function restoreRouteNavigation(options: {
  readonly location: RouteLocation;
  readonly historyKey: string;
  readonly pop: boolean;
  readonly active: ActiveRoute | undefined;
  readonly root: Element;
  readonly windowTarget: Window;
  readonly documentTarget: Document;
  readonly snapshots: ReadonlyMap<string, NavigationSnapshot>;
}): void {
  const { location, historyKey, pop, active, root, windowTarget, documentTarget, snapshots } = options;
  queueMicrotask(() => {
    if (location.hash) {
      const target = documentTarget.getElementById(safeDecodeHash(location.hash));
      target?.scrollIntoView();
      focusElement(target);
      return;
    }
    const snapshot = pop ? snapshots.get(historyKey) : undefined;
    if (snapshot && active?.route.policy.preserve.scroll) windowTarget.scrollTo(snapshot.scrollX, snapshot.scrollY);
    else windowTarget.scrollTo(0, 0);
    if (snapshot?.focusedId && active?.route.policy.preserve.focus) {
      const target = findFocusTarget(snapshot.focusedId, documentTarget);
      focusElement(target);
      if (isTextControl(target) && snapshot.selectionStart !== undefined && snapshot.selectionEnd !== undefined) {
        target.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
      }
    } else if (active?.route.policy.preserve.focus) {
      focusRouteStart(root);
    }
  });
}

export function commitHistoryState(url: URL, options: NavigationOptions, windowTarget: Window): void {
  const mode = options.history ?? (options.replace ? 'replace' : 'push');
  if (mode === 'none' || mode === 'pop') return;
  const currentIndex = currentHistoryIndex(windowTarget) ?? 0;
  const historyIndex = mode === 'replace' ? currentIndex : currentIndex + 1;
  const state = {
    ...(isRecord(options.state) ? options.state : {}),
    [HISTORY_KEY]: createHistoryKey(),
    [HISTORY_INDEX_KEY]: historyIndex
  };
  if (mode === 'replace') windowTarget.history.replaceState(state, '', url.href);
  else windowTarget.history.pushState(state, '', url.href);
}

export function restoreBlockedHistoryState(
  location: RouteLocation | undefined,
  active: ActiveRoute | undefined,
  windowTarget: Window,
  onRestoringGo: () => void
): void {
  if (!location) return;
  const currentIndex = currentHistoryIndex(windowTarget);
  const activeIndex = active?.historyIndex;
  if (currentIndex !== undefined && activeIndex !== undefined && currentIndex !== activeIndex) {
    onRestoringGo();
    windowTarget.history.go(activeIndex - currentIndex);
    return;
  }
  const state = isRecord(windowTarget.history.state) ? windowTarget.history.state : {};
  windowTarget.history.replaceState(
    {
      ...state,
      [HISTORY_KEY]: active?.historyKey ?? currentHistoryKey(windowTarget),
      [HISTORY_INDEX_KEY]: activeIndex ?? currentIndex ?? 0
    },
    '',
    location.url.href
  );
}

export interface CommitRouteDOMTransitionOptions {
  readonly name?: string | undefined;
  readonly types?: readonly string[] | undefined;
  readonly slotName?: string | undefined;
  readonly isInterception?: boolean | undefined;
  readonly isDismissal?: boolean | undefined;
  readonly optimistic?: boolean | undefined;
  readonly viewTransition?: boolean | undefined;
}

export async function commitRouteDOM(
  route: RuntimeRouteRecord,
  operation: () => void,
  signal: AbortSignal,
  documentTarget: Document,
  transitionOptions?: CommitRouteDOMTransitionOptions
): Promise<void> {
  const transitionTypes = [
    ...(transitionOptions?.types ?? []),
    ...(transitionOptions?.isInterception ? ['slot-open', `slot-${transitionOptions.slotName ?? 'parallel'}`] : []),
    ...(transitionOptions?.isDismissal ? ['slot-close', `slot-${transitionOptions.slotName ?? 'parallel'}`] : []),
    ...(transitionOptions?.optimistic ? ['optimistic'] : [])
  ];

  const shouldSkip =
    transitionOptions?.viewTransition === false ||
    (!route.policy.navigation?.viewTransition &&
      !transitionOptions?.viewTransition &&
      !transitionOptions?.types?.length &&
      !transitionOptions?.isInterception &&
      !transitionOptions?.isDismissal &&
      !transitionOptions?.optimistic);

  await runRouteTransition(operation, {
    skip: shouldSkip,
    signal,
    document: documentTarget,
    name: transitionOptions?.name ?? route.id,
    types: transitionTypes.length > 0 ? transitionTypes : undefined,
    ...(transitionOptions?.slotName ? { slotName: transitionOptions.slotName } : {})
  });
}

export async function runNavigationBlockers(
  blockers: ReadonlySet<NavigationBlocker>,
  context: BeforeNavigationContext,
  windowTarget: Window,
  confirmNavigation?: (message: string, context: BeforeNavigationContext) => boolean | Promise<boolean>
): Promise<boolean> {
  for (const blocker of blockers) {
    const result = await blocker(context);
    assertActive(context.signal);
    if (result === false) return false;
    if (typeof result === 'string') {
      const confirmed = confirmNavigation
        ? await confirmNavigation(result, context)
        : windowTarget.confirm(result);
      if (!confirmed) return false;
    }
  }
  return true;
}

export interface NetworkInformationLike {
  readonly saveData?: boolean | undefined;
  readonly effectiveType?: string | undefined;
}

export function shouldBypassSpeculativePreload(windowTarget: Window): boolean {
  const nav = windowTarget.navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn = nav?.connection ?? nav?.mozConnection ?? nav?.webkitConnection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return true;
  return false;
}

export function runWhenIdle(windowTarget: Window, callback: () => void, timeout = 2000): () => void {
  const win = windowTarget as Window & {
    requestIdleCallback?: (cb: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function' && typeof win.cancelIdleCallback === 'function') {
    const handle = win.requestIdleCallback(() => callback(), { timeout });
    return () => win.cancelIdleCallback?.(handle);
  }
  const timer = windowTarget.setTimeout(callback, 50);
  return () => windowTarget.clearTimeout(timer);
}

export function createVisibleAnchorObserver(options: {
  readonly windowTarget: Window;
  readonly root: Element;
  readonly basePath: string;
  readonly locales?: readonly string[];
  readonly routes: readonly RuntimeRouteRecord[];
  readonly onPreload: (url: URL) => void;
}): {
  observeAll(): void;
  disconnect(): void;
} {
  const { windowTarget, root, basePath, locales, routes, onPreload } = options;
  const Observer = (windowTarget as Window & { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
  if (!Observer) {
    return {
      observeAll() {},
      disconnect() {}
    };
  }
  const observer = new Observer((entries: IntersectionObserverEntry[]) => {
    if (shouldBypassSpeculativePreload(windowTarget)) return;
    for (const entry of entries) {
      if (!entry.isIntersecting || !(entry.target instanceof HTMLAnchorElement)) continue;
      const url = new URL(entry.target.href);
      const pathname = stripBasePath(url.pathname, routePrefix(url.pathname, basePath, locales));
      const match = pathname === undefined ? null : matchRoute(pathname, routes);
      if (match?.route.policy.preload === 'visible' || entry.target.dataset['vxPreload'] === 'visible') {
        runWhenIdle(windowTarget, () => onPreload(url));
      }
      observer.unobserve(entry.target);
    }
  });
  return {
    observeAll() {
      if (shouldBypassSpeculativePreload(windowTarget)) return;
      for (const anchor of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        if (anchor.dataset['vxPreload'] !== 'none') observer.observe(anchor);
      }
    },
    disconnect() {
      observer.disconnect();
    }
  };
}

export function scheduleEagerRoutePreloads(
  routes: readonly RuntimeRouteRecord[],
  basePath: string,
  windowTarget: Window,
  onPreload: (url: URL) => void
): void {
  if (shouldBypassSpeculativePreload(windowTarget)) return;
  for (const route of routes) {
    if (route.policy.preload !== 'eager' || route.parameters.length > 0) continue;
    const url = new URL(withBasePath(route.path, basePath), windowTarget.location.origin);
    runWhenIdle(windowTarget, () => onPreload(url));
  }
}

export function bindRouterDomEvents(options: {
  readonly windowTarget: Window;
  readonly documentTarget: Document;
  readonly basePath: string;
  readonly locales?: readonly string[];
  readonly routes: readonly RuntimeRouteRecord[];
  readonly hasBlockers: () => boolean;
  readonly consumeRestoringBlockedHistory: () => boolean;
  readonly getCurrentLocation: () => RouteLocation | undefined;
  readonly onScheduleNavigation: (url: URL, options: NavigationOptions) => void;
  readonly onScheduleHashNavigation: (url: URL, options: NavigationOptions) => void;
  readonly onSchedulePreload: (url: URL) => void;
}): () => void {
  const {
    windowTarget,
    documentTarget,
    basePath,
    routes,
    locales,
    hasBlockers,
    consumeRestoringBlockedHistory,
    getCurrentLocation,
    onScheduleNavigation,
    onScheduleHashNavigation,
    onSchedulePreload
  } = options;

  let intentTimer: number | undefined;
  let pendingIntentAnchor: HTMLAnchorElement | null = null;

  function clearIntentTimer(): void {
    if (intentTimer !== undefined) {
      windowTarget.clearTimeout(intentTimer);
      intentTimer = undefined;
    }
    pendingIntentAnchor = null;
  }

  function onBeforeUnload(event: BeforeUnloadEvent): string | undefined {
    if (!hasBlockers()) return undefined;
    event.preventDefault();
    event.returnValue = '';
    return '';
  }

  function onPopState(): void {
    if (consumeRestoringBlockedHistory()) return;
    const url = new URL(windowTarget.location.href);
    const current = getCurrentLocation();
    if (
      current &&
      current.pathname === url.pathname &&
      current.search.toString() === url.searchParams.toString() &&
      current.hash !== url.hash
    ) {
      onScheduleHashNavigation(url, { history: 'pop' });
      return;
    }
    onScheduleNavigation(url, { history: 'pop' });
  }

  function onClick(event: MouseEvent): void {
    if (event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
    const anchor = closestAnchor(event.target);
    if (!shouldHandleAnchor(anchor, windowTarget)) return;
    const url = new URL(anchor!.href);
    if (
      url.pathname === windowTarget.location.pathname &&
      url.search === windowTarget.location.search &&
      url.hash !== windowTarget.location.hash
    ) {
      event.preventDefault();
      onScheduleHashNavigation(url, { history: anchor!.hasAttribute('data-vx-replace') ? 'replace' : 'push' });
      return;
    }
    const pathname = stripBasePath(url.pathname, routePrefix(url.pathname, basePath, locales));
    const match = pathname === undefined ? null : matchRoute(pathname, routes);
    if (!match) return;
    event.preventDefault();
    onScheduleNavigation(url, { history: anchor!.hasAttribute('data-vx-replace') ? 'replace' : 'push' });
  }

  function onIntent(event: Event): void {
    if (shouldBypassSpeculativePreload(windowTarget)) return;
    const anchor = closestAnchor(event.target);
    if (!shouldHandleAnchor(anchor, windowTarget)) {
      clearIntentTimer();
      return;
    }
    const url = new URL(anchor!.href);
    const pathname = stripBasePath(url.pathname, routePrefix(url.pathname, basePath, locales));
    const match = pathname === undefined ? null : matchRoute(pathname, routes);
    const wantsIntent = anchor!.dataset['vxPreload'] === 'intent' || (!anchor!.dataset['vxPreload'] && match?.route.policy.preload === 'intent');
    if (!wantsIntent || anchor!.dataset['vxPreload'] === 'none') {
      clearIntentTimer();
      return;
    }

    if (event.type === 'focusin') {
      clearIntentTimer();
      onSchedulePreload(url);
      return;
    }

    if (pendingIntentAnchor === anchor) return;
    clearIntentTimer();
    pendingIntentAnchor = anchor;
    intentTimer = windowTarget.setTimeout(() => {
      if (pendingIntentAnchor === anchor) {
        onSchedulePreload(url);
        clearIntentTimer();
      }
    }, 65);
  }

  function onIntentOut(event: Event): void {
    const anchor = closestAnchor(event.target);
    if (anchor && anchor === pendingIntentAnchor) {
      clearIntentTimer();
    }
  }

  windowTarget.addEventListener('popstate', onPopState);
  windowTarget.addEventListener('beforeunload', onBeforeUnload);
  if ('scrollRestoration' in windowTarget.history) windowTarget.history.scrollRestoration = 'manual';
  documentTarget.addEventListener('click', onClick);
  documentTarget.addEventListener('pointerover', onIntent);
  documentTarget.addEventListener('pointerout', onIntentOut);
  documentTarget.addEventListener('focusin', onIntent);

  return () => {
    clearIntentTimer();
    windowTarget.removeEventListener('popstate', onPopState);
    windowTarget.removeEventListener('beforeunload', onBeforeUnload);
    documentTarget.removeEventListener('click', onClick);
    documentTarget.removeEventListener('pointerover', onIntent);
    documentTarget.removeEventListener('pointerout', onIntentOut);
    documentTarget.removeEventListener('focusin', onIntent);
  };
}

/** Original callback router retained for low-level integrations. */
export function initRouter<T extends { path: string }>(config: RouterConfig<T>): () => void {
  function handleLocationChange(): void {
    const path = window.location.pathname;
    const match = matchRoute(path, config.routes);
    if (match) config.onNavigate(match);
    else if (config.onNotFound) config.onNotFound(path);
    else console.error(`[VX Router] No route matched for ${path}`);
  }
  function handleClick(event: MouseEvent): void {
    if (event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
    const anchor = closestAnchor(event.target);
    if (!shouldHandleAnchor(anchor, window)) return;
    event.preventDefault();
    window.history.pushState(null, '', anchor!.href);
    handleLocationChange();
  }
  window.addEventListener('click', handleClick);
  window.addEventListener('popstate', handleLocationChange);
  handleLocationChange();
  return () => {
    window.removeEventListener('click', handleClick);
    window.removeEventListener('popstate', handleLocationChange);
  };
}
