import type { QueryDescriptor, QueryPolicy, QuerySnapshot } from '../query/types.js';
import type { RequestRuntime } from '../request-runtime.js';
import { createCleanupStack, disposeCleanupStack } from '../ownership.js';
import { renderStructuralRange } from './render-markup.js';
import {
  canServeServerFragmentStaleOnError,
  createServerFragmentCacheEntry,
  createServerFragmentCacheKey,
  serverFragmentCacheState,
  serverFragmentCacheKeyFingerprint,
  validateServerFragmentDependencies,
  type ServerFragmentCacheDescriptor,
  type ServerFragmentCacheEntry,
  type ServerFragmentCacheLease,
  type ServerFragmentCacheStore,
  type ServerFragmentCacheEvent,
  type ServerFragmentRenderer
} from './fragment-cache.js';
import {
  SERVER_RENDER_INTERNALS,
  captureFragmentArtifact,
  createServerQueryResource,
  forkFragmentContext,
  fragmentPartition,
  markAncestorCapturesUncacheable,
  recordNestedFragmentUsage,
  registerFragmentEntryUsage,
  replayFragmentArtifact,
  replayTransientFragmentArtifact,
  requireRenderInternals,
  trackFragmentRegistration,
  type RenderContextInternals
} from './render-capture.js';

export type HydrationMode = 'full' | 'islands' | 'none';
export type StreamingMode = 'blocking' | 'stream';
export type IslandHydrationStrategy = 'load' | 'lazy' | 'idle' | 'visible' | 'interaction';

export type {
  ServerFragmentCacheArtifact,
  ServerFragmentCacheDependency,
  ServerFragmentCacheDescriptor,
  ServerFragmentCacheEntry,
  ServerFragmentCacheEvent,
  ServerFragmentCacheEventAction,
  ServerFragmentCacheLease,
  ServerFragmentCacheScope,
  ServerFragmentCacheState,
  ServerFragmentDelivery,
  ServerFragmentCacheStore,
  ServerFragmentCacheStrategy,
  ServerFragmentRenderer
} from './fragment-cache.js';

export interface ServerRenderContextOptions {
  runtime: RequestRuntime;
  routeId: string;
  requestURL: URL;
  hydration?: HydrationMode;
  streaming?: StreamingMode;
  nonce?: string;
  csrfToken?: string;
  formStates?: Readonly<Record<string, unknown>>;
  signal?: AbortSignal;
  /** Fragment-cache backend supplied by the router/deployment adapter. */
  fragmentCache?: ServerFragmentCacheStore;
  /** Explicit low-cardinality partition used by partitioned fragment caches. */
  fragmentCachePartition?: string;
  /** Deployment hook used for stale-while-revalidate fragment refresh work. */
  scheduleBackgroundTask?: (task: Promise<void>) => void;
  /** Regeneration lease duration used to coordinate fragment work across server instances. */
  fragmentCacheLeaseTtlMs?: number;
  /** Maximum time to wait for another lease holder to publish a newer fragment. */
  fragmentCacheLeaseWaitMs?: number;
  onFragmentCacheError?: (error: unknown, descriptor: ServerFragmentCacheDescriptor) => void;
  /** Privacy-safe cache lifecycle observer used by router/devtools/APM bridges. */
  onFragmentCacheEvent?: (event: ServerFragmentCacheEvent) => void;
}

export interface HydrationIsland {
  id: string;
  moduleId: string;
  strategy: IslandHydrationStrategy;
  props: unknown;
}

export interface ResumableBoundary {
  id: string;
  moduleId: string;
  state: unknown;
}

interface DeferredBoundary {
  id: string;
  promise: Promise<string>;
}

export interface ServerRenderContext {
  runtime: RequestRuntime;
  routeId: string;
  requestURL: URL;
  hydration: HydrationMode;
  streaming: StreamingMode;
  nonce?: string;
  csrfToken?: string;
  formStates?: Readonly<Record<string, unknown>>;
  signal?: AbortSignal;
  islands: HydrationIsland[];
  resumable: ResumableBoundary[];
  deferred: DeferredBoundary[];
  query<TInput, TData>(descriptor: QueryDescriptor<TInput, TData>, input: TInput): ServerQueryResource<TData>;
  renderFragment(descriptor: ServerFragmentCacheDescriptor, props: unknown, renderer: ServerFragmentRenderer): Promise<string>;
  fragmentTags(): readonly string[];
  fragmentIds(): readonly string[];
  registerIsland(moduleId: string, props: unknown, strategy?: IslandHydrationStrategy): string;
  registerResumableBoundary(moduleId: string, state: unknown): string;
  defer(id: string, promise: Promise<string>): void;
  onCleanup(cleanup: () => void): void;
  dispose(): void;
}

export interface ServerQueryResource<TData> {
  readonly status: QuerySnapshot<TData>['status'];
  readonly data: TData | undefined;
  readonly error: QuerySnapshot<TData>['error'];
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly stale: boolean;
  readonly pending?: Promise<TData>;
}

export { renderDocument } from './document.js';
export type { RenderDocumentOptions, RenderedDocument, ServerResourceHint, ServerStyleAsset, ServerIconAsset, ServerDocumentLink } from './document.js';

/**
 * The part of the name of an island or of a resumable boundary that comes from the route. The name is
 * written inside an HTML comment and the browser looks the comment up by that very text, so it holds
 * nothing a comment cannot hold: no two hyphens in a row and no hyphen at its end. A route id such as
 * `route:/products` used to give `route--products`, which the comment could only carry rewritten, and
 * then no island of the page was found.
 */
function markerRouteName(routeId: string): string {
  // The route id is cut at every character a name cannot hold and the pieces that are left are joined:
  // no pattern here repeats, so the time it takes grows only with the length of the id.
  return routeId.split(/[^A-Za-z0-9_]/).filter((piece) => piece.length > 0).join('-') || 'route';
}

export function createServerRenderContext(options: ServerRenderContextOptions): ServerRenderContext {
  const routeName = markerRouteName(options.routeId);
  const islands: HydrationIsland[] = [];
  const resumable: ResumableBoundary[] = [];
  const deferred: DeferredBoundary[] = [];
  let islandId = 0;
  let resumableId = 0;
  let disposed = false;
  const cleanups = createCleanupStack(`server-render:${options.routeId}`);
  const internals: RenderContextInternals = {
    options,
    captures: [],
    usedIslandIds: new Set(),
    usedResumableIds: new Set(),
    usedFragmentTags: new Set(),
    usedFragmentIds: new Set(),
    streamFragmentId: 0
  };
  const context: ServerRenderContext = {
    runtime: options.runtime,
    routeId: options.routeId,
    requestURL: options.requestURL,
    hydration: options.hydration ?? 'islands',
    streaming: options.streaming ?? 'blocking',
    ...(options.nonce ? { nonce: options.nonce } : {}),
    ...(options.csrfToken ? { csrfToken: options.csrfToken } : {}),
    formStates: Object.freeze({ ...(options.formStates ?? {}) }),
    ...(options.signal ? { signal: options.signal } : {}),
    islands,
    resumable,
    deferred,
    query<TInput, TData>(descriptor: QueryDescriptor<TInput, TData>, input: TInput) {
      return createServerQueryResource(context, descriptor, input);
    },
    renderFragment(descriptor, props, renderer) {
      return renderCachedFragment(context, descriptor, props, renderer);
    },
    fragmentTags() {
      return Object.freeze([...internals.usedFragmentTags].sort());
    },
    fragmentIds() {
      return Object.freeze([...internals.usedFragmentIds].sort());
    },
    registerIsland(moduleId, props, strategy = 'load') {
      let id: string;
      do id = `vxi-${routeName}-${islandId++}`;
      while (internals.usedIslandIds.has(id));
      internals.usedIslandIds.add(id);
      islands.push({ id, moduleId, strategy, props });
      trackFragmentRegistration(context, 'island', id);
      return id;
    },
    registerResumableBoundary(moduleId, state) {
      let id: string;
      do id = `vxr-${routeName}-${resumableId++}`;
      while (internals.usedResumableIds.has(id));
      internals.usedResumableIds.add(id);
      resumable.push({ id, moduleId, state });
      trackFragmentRegistration(context, 'resume', id);
      return id;
    },
    defer(id, promise) {
      if (disposed) throw new Error('Cannot defer work after the VX server render context has been disposed.');
      if (deferred.some((entry) => entry.id === id)) throw new Error(`Duplicate VX streaming boundary '${id}'.`);
      // The stream attaches its handlers only when the document is written; a boundary that fails before that (or on a
      // response that is never streamed) must not surface as an unhandled rejection and take the process down.
      void Promise.resolve(promise).catch(() => undefined);
      deferred.push({ id, promise });
    },
    onCleanup(cleanup) {
      if (disposed) { cleanup(); return; }
      cleanups.push(cleanup);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeCleanupStack(cleanups);
      SERVER_RENDER_INTERNALS.delete(context);
    }
  };
  SERVER_RENDER_INTERNALS.set(context, internals);
  return context;
}

async function renderCachedFragment(
  context: ServerRenderContext,
  descriptor: ServerFragmentCacheDescriptor,
  props: unknown,
  renderer: ServerFragmentRenderer
): Promise<string> {
  const internals = requireRenderInternals(context);
  const store = internals.options.fragmentCache;
  if (!store) {
    emitFragmentCacheEvent(context, descriptor, 'bypass', undefined, undefined, 'no-store');
    return renderer(context);
  }

  let partition: string;
  let key: string;
  try {
    const resolvedPartition = fragmentPartition(context, descriptor, internals.options.fragmentCachePartition);
    if (resolvedPartition === undefined) {
      markAncestorCapturesUncacheable(context);
      emitFragmentCacheEvent(context, descriptor, 'bypass', undefined, undefined, 'partition-unavailable');
      return renderer(context);
    }
    partition = resolvedPartition;
    key = await createServerFragmentCacheKey(descriptor, props, partition);
  } catch (error) {
    markAncestorCapturesUncacheable(context);
    internals.options.onFragmentCacheError?.(error, descriptor);
    emitFragmentCacheEvent(context, descriptor, 'error', undefined, undefined, 'cache-key');
    emitFragmentCacheEvent(context, descriptor, 'bypass', undefined, undefined, 'cache-key-error');
    return renderer(context);
  }

  let previous: ServerFragmentCacheEntry | undefined;
  let dependenciesValid = true;
  try {
    previous = await store.get(key);
    if (previous) dependenciesValid = await validateServerFragmentDependencies(store, previous);
  } catch (error) {
    dependenciesValid = false;
    internals.options.onFragmentCacheError?.(error, descriptor);
    emitFragmentCacheEvent(context, descriptor, 'error', key, previous?.version, 'cache-read');
  }

  if (previous && dependenciesValid) {
    const state = serverFragmentCacheState(previous, descriptor);
    if (state === 'fresh') {
      const html = replayFragmentArtifact(context, previous);
      emitFragmentCacheEvent(context, descriptor, 'hit', key, previous.version);
      recordNestedFragmentUsage(context, previous, descriptor, partition, 'fresh');
      return html;
    }
    if (state === 'stale' && descriptor.strategy === 'swr') {
      const html = replayFragmentArtifact(context, previous);
      emitFragmentCacheEvent(context, descriptor, 'stale', key, previous.version);
      recordNestedFragmentUsage(context, previous, descriptor, partition, 'stale');
      scheduleFragmentRevalidation(context, descriptor, props, key, partition, previous, renderer);
      return html;
    }
  }

  const fallback = previous && dependenciesValid ? previous : undefined;
  emitFragmentCacheEvent(context, descriptor, 'miss', key, previous?.version, previous ? 'expired-or-invalid-dependency' : 'not-found');
  if (descriptor.delivery === 'stream' && context.streaming === 'stream') {
    const id = nextFragmentStreamBoundary(context, descriptor.id);
    markAncestorCapturesUncacheable(context);
    emitFragmentCacheEvent(context, descriptor, 'stream-deferred', key, previous?.version);
    context.defer(id, renderDeferredFragment(context, descriptor, props, key, partition, fallback, renderer));
    return renderStructuralRange('stream', id, '');
  }

  let lease: ServerFragmentCacheLease | undefined;
  try {
    lease = await acquireFragmentRegenerationLease(context, store, key);
    if (store.tryAcquireLease) emitFragmentCacheEvent(context, descriptor, lease ? 'lease-acquired' : 'lease-contended', key, previous?.version);
    if (store.tryAcquireLease && !lease) {
      const replacement = await waitForFragmentRegeneration(context, store, key, previous?.version ?? 0);
      if (replacement && await validateServerFragmentDependencies(store, replacement)) {
        const html = replayFragmentArtifact(context, replacement);
        emitFragmentCacheEvent(context, descriptor, 'lease-wait-hit', key, replacement.version);
        emitFragmentCacheEvent(context, descriptor, 'revalidated', key, replacement.version);
        registerFragmentEntryUsage(context, replacement);
        recordNestedFragmentUsage(context, replacement, descriptor, partition, serverFragmentCacheState(replacement, descriptor));
        return html;
      }
    }
    const captured = await captureFragmentArtifact(context, renderer, descriptor, partition);
    if (!captured.cacheable) {
      emitFragmentCacheEvent(context, descriptor, 'bypass', key, previous?.version, 'capture-uncacheable');
      return captured.html;
    }
    const entry = createServerFragmentCacheEntry(key, descriptor, captured.artifact, (previous?.version ?? 0) + 1);
    try {
      await store.set(key, entry);
    } catch {
      // The markup is already rendered; a cache store that cannot be written costs the cache, not the page.
      emitFragmentCacheEvent(context, descriptor, 'error', key, previous?.version, 'cache-write');
      return captured.html;
    }
    emitFragmentCacheEvent(context, descriptor, 'write', key, entry.version);
    registerFragmentEntryUsage(context, entry);
    recordNestedFragmentUsage(context, entry, descriptor, partition, 'fresh');
    return captured.html;
  } catch (error) {
    if (fallback && canServeServerFragmentStaleOnError(fallback, descriptor)) {
      const html = replayFragmentArtifact(context, fallback);
      emitFragmentCacheEvent(context, descriptor, 'stale-if-error', key, fallback.version);
      recordNestedFragmentUsage(context, fallback, descriptor, partition, 'expired');
      return html;
    }
    throw error;
  } finally {
    await lease?.release();
  }
}

async function renderDeferredFragment(
  parent: ServerRenderContext,
  descriptor: ServerFragmentCacheDescriptor,
  _props: unknown,
  key: string,
  partition: string,
  previous: ServerFragmentCacheEntry | undefined,
  renderer: ServerFragmentRenderer
): Promise<string> {
  const parentInternals = requireRenderInternals(parent);
  const store = parentInternals.options.fragmentCache;
  if (!store) return renderer(parent);
  const fork = forkFragmentContext(parent, createServerRenderContext);
  let lease: ServerFragmentCacheLease | undefined;
  try {
    try {
      lease = await acquireFragmentRegenerationLease(parent, store, key);
      if (store.tryAcquireLease) emitFragmentCacheEvent(parent, descriptor, lease ? 'lease-acquired' : 'lease-contended', key, previous?.version);
      if (store.tryAcquireLease && !lease) {
        const replacement = await waitForFragmentRegeneration(parent, store, key, previous?.version ?? 0);
        if (replacement && await validateServerFragmentDependencies(store, replacement)) {
          emitFragmentCacheEvent(parent, descriptor, 'lease-wait-hit', key, replacement.version);
          emitFragmentCacheEvent(parent, descriptor, 'revalidated', key, replacement.version);
          return replayFragmentArtifact(parent, replacement);
        }
      }
      const captured = await captureFragmentArtifact(fork.context, renderer, descriptor, partition);
      if (!captured.cacheable) {
        emitFragmentCacheEvent(parent, descriptor, 'bypass', key, previous?.version, 'capture-uncacheable');
        return replayTransientFragmentArtifact(parent, captured.artifact);
      }
      const entry = createServerFragmentCacheEntry(key, descriptor, captured.artifact, (previous?.version ?? 0) + 1);
      await store.set(key, entry);
      emitFragmentCacheEvent(parent, descriptor, 'write', key, entry.version);
      return replayFragmentArtifact(parent, entry);
    } catch (error) {
      if (previous && canServeServerFragmentStaleOnError(previous, descriptor)) {
        emitFragmentCacheEvent(parent, descriptor, 'stale-if-error', key, previous.version);
        return replayFragmentArtifact(parent, previous);
      }
      throw error;
    }
  } finally {
    await lease?.release();
    fork.dispose();
  }
}

async function acquireFragmentRegenerationLease(
  context: ServerRenderContext,
  store: ServerFragmentCacheStore,
  key: string
): Promise<ServerFragmentCacheLease | undefined> {
  if (!store.tryAcquireLease) return undefined;
  const internals = requireRenderInternals(context);
  const ttlMs = internals.options.fragmentCacheLeaseTtlMs ?? 30_000;
  return await store.tryAcquireLease(key, Math.max(1_000, ttlMs));
}

async function waitForFragmentRegeneration(
  context: ServerRenderContext,
  store: ServerFragmentCacheStore,
  key: string,
  afterVersion: number
): Promise<ServerFragmentCacheEntry | undefined> {
  if (!store.waitForEntry) return undefined;
  const internals = requireRenderInternals(context);
  return await store.waitForEntry(key, afterVersion, Math.max(1, internals.options.fragmentCacheLeaseWaitMs ?? 5_000));
}

function scheduleFragmentRevalidation(
  context: ServerRenderContext,
  descriptor: ServerFragmentCacheDescriptor,
  _props: unknown,
  key: string,
  partition: string,
  previous: ServerFragmentCacheEntry,
  renderer: ServerFragmentRenderer
): void {
  const internals = requireRenderInternals(context);
  const store = internals.options.fragmentCache;
  if (!store) return;
  emitFragmentCacheEvent(context, descriptor, 'revalidation-scheduled', key, previous.version);
  const task = (async () => {
    let lease: ServerFragmentCacheLease | undefined;
    try {
      lease = await acquireFragmentRegenerationLease(context, store, key);
      if (store.tryAcquireLease) emitFragmentCacheEvent(context, descriptor, lease ? 'lease-acquired' : 'lease-contended', key, previous.version);
      if (store.tryAcquireLease && !lease) return;
      const fork = forkFragmentContext(context, createServerRenderContext);
      try {
        const captured = await captureFragmentArtifact(fork.context, renderer, descriptor, partition);
        if (!captured.cacheable) return;
        const entry = createServerFragmentCacheEntry(key, descriptor, captured.artifact, previous.version + 1);
        await store.set(key, entry);
        emitFragmentCacheEvent(context, descriptor, 'write', key, entry.version);
        emitFragmentCacheEvent(context, descriptor, 'revalidated', key, entry.version);
      } finally {
        fork.dispose();
      }
    } catch (error) {
      internals.options.onFragmentCacheError?.(error, descriptor);
      emitFragmentCacheEvent(context, descriptor, 'error', key, previous.version, 'background-revalidation');
    } finally {
      await lease?.release();
    }
  })();
  try {
    internals.options.scheduleBackgroundTask?.(task);
  } catch (error) {
    internals.options.onFragmentCacheError?.(error, descriptor);
    void task;
    return;
  }
  if (!internals.options.scheduleBackgroundTask) void task;
}

function emitFragmentCacheEvent(
  context: ServerRenderContext,
  descriptor: ServerFragmentCacheDescriptor,
  action: ServerFragmentCacheEvent['action'],
  key?: string,
  cacheVersion?: number,
  reason?: string
): void {
  const observer = SERVER_RENDER_INTERNALS.get(context)?.options.onFragmentCacheEvent;
  if (!observer) return;
  try {
    observer(Object.freeze({
      action,
      fragmentId: descriptor.id,
      ...(key ? { cacheKeyFingerprint: serverFragmentCacheKeyFingerprint(key) } : {}),
      ...(cacheVersion !== undefined ? { cacheVersion } : {}),
      ...(reason ? { reason } : {})
    }));
  } catch { /* fragment observability must not affect rendering */ }
}

function nextFragmentStreamBoundary(context: ServerRenderContext, fragmentId: string): string {
  const internals = requireRenderInternals(context);
  const base = fragmentId.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || 'fragment';
  return `fragment-${base}-${internals.streamFragmentId++}`;
}

export {
  renderAttribute,
  renderCollection,
  renderComment,
  renderContent,
  renderElement,
  renderExternalIsland,
  renderIsland,
  renderResumableBoundary,
  renderStructuralRange,
  renderText
} from './render-markup.js';

export type { QueryPolicy };
