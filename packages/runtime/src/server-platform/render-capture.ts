/**
 * Fragment capture, artifact replay, context forking, and query resource
 * internals for the VX server render context.
 */
import { dehydrateQueryClient, hydrateQueryClient } from '../query/serialization.js';
import { createQueryKey, hashQueryKey } from '../query/key.js';
import type { QueryDescriptor, QuerySnapshot } from '../query/types.js';
import { createRequestRuntime } from '../request-runtime.js';
import { createAsyncContextStorage, optionalServerRequest } from './request-context.js';
import {
  serverFragmentDependencyFreshUntil,
  type ServerFragmentCacheArtifact,
  type ServerFragmentCacheDependency,
  type ServerFragmentCacheDescriptor,
  type ServerFragmentCacheEntry,
  type ServerFragmentCacheScope,
  type ServerFragmentCacheState,
  type ServerFragmentRenderer
} from './fragment-cache.js';
import type {
  ServerQueryResource,
  ServerRenderContext,
  ServerRenderContextOptions
} from './render.js';

export interface FragmentCapture {
  queryHashes: Set<string>;
  queryTags: Set<string>;
  dependencies: Map<string, ServerFragmentCacheDependency>;
  /** Ids of the islands and resumable boundaries registered by this fragment or by fragments nested in it. */
  registrations: Set<string>;
  cacheable: boolean;
  ownerScope: ServerFragmentCacheScope;
  ownerPartition: string;
}

export interface RenderContextInternals {
  options: ServerRenderContextOptions;
  captures: FragmentCapture[];
  usedIslandIds: Set<string>;
  usedResumableIds: Set<string>;
  usedFragmentTags: Set<string>;
  usedFragmentIds: Set<string>;
  streamFragmentId: number;
}

export const SERVER_RENDER_INTERNALS = new WeakMap<ServerRenderContext, RenderContextInternals>();

/**
 * Fragments of one page render concurrently on a shared context. The captures a piece of work belongs to are its own
 * fragment and that fragment's ancestors, which only the async flow knows; a shared stack would also name the siblings.
 */
const captureChain = await createAsyncContextStorage<readonly FragmentCapture[]>();

function activeCaptures(internals: RenderContextInternals): readonly FragmentCapture[] {
  return captureChain ? captureChain.getStore() ?? [] : internals.captures;
}
let fragmentForkId = 0;

export function requireRenderInternals(context: ServerRenderContext): RenderContextInternals {
  const internals = SERVER_RENDER_INTERNALS.get(context);
  if (!internals) throw new Error('VX server render context is not active.');
  return internals;
}

/** Attributes a new island or resumable boundary to the fragments that are rendering it. */
export function trackFragmentRegistration(context: ServerRenderContext, kind: 'island' | 'resume', id: string): void {
  const internals = SERVER_RENDER_INTERNALS.get(context);
  if (!internals) return;
  for (const capture of activeCaptures(internals)) capture.registrations.add(`${kind}:${id}`);
}

export function markAncestorCapturesUncacheable(context: ServerRenderContext): void {
  const internals = SERVER_RENDER_INTERNALS.get(context);
  if (!internals) return;
  for (const capture of activeCaptures(internals)) capture.cacheable = false;
}

export function forkFragmentContext(
  parent: ServerRenderContext,
  createContext: (options: ServerRenderContextOptions) => ServerRenderContext
): { context: ServerRenderContext; dispose(): void } {
  const parentInternals = requireRenderInternals(parent);
  const parentRuntime = parent.runtime;
  const runtime = createRequestRuntime({
    requestId: `fragment-${parentRuntime.requestId}-${fragmentForkId++}`,
    ...(parentRuntime.applicationId ? { applicationId: parentRuntime.applicationId } : {}),
    ...(parentRuntime.sessionId ? { sessionId: parentRuntime.sessionId } : {}),
    ...(parentRuntime.routeId ? { routeId: parentRuntime.routeId } : {})
  });
  const context = createContext({
    runtime,
    routeId: parent.routeId,
    requestURL: parent.requestURL,
    hydration: parent.hydration,
    streaming: 'blocking',
    ...(parentInternals.options.fragmentCache ? { fragmentCache: parentInternals.options.fragmentCache } : {}),
    ...(parentInternals.options.fragmentCachePartition ? { fragmentCachePartition: parentInternals.options.fragmentCachePartition } : {}),
    ...(parentInternals.options.scheduleBackgroundTask ? { scheduleBackgroundTask: parentInternals.options.scheduleBackgroundTask } : {}),
    ...(parentInternals.options.fragmentCacheLeaseTtlMs !== undefined ? { fragmentCacheLeaseTtlMs: parentInternals.options.fragmentCacheLeaseTtlMs } : {}),
    ...(parentInternals.options.fragmentCacheLeaseWaitMs !== undefined ? { fragmentCacheLeaseWaitMs: parentInternals.options.fragmentCacheLeaseWaitMs } : {}),
    ...(parentInternals.options.onFragmentCacheError ? { onFragmentCacheError: parentInternals.options.onFragmentCacheError } : {}),
    ...(parentInternals.options.onFragmentCacheEvent ? { onFragmentCacheEvent: parentInternals.options.onFragmentCacheEvent } : {})
  });
  let disposed = false;
  return {
    context,
    dispose() {
      if (disposed) return;
      disposed = true;
      const errors: unknown[] = [];
      try { context.dispose(); } catch (error) { errors.push(error); }
      try { runtime.dispose(); } catch (error) { errors.push(error); }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Failed to dispose a VX fragment revalidation context.');
    }
  };
}

export async function captureFragmentArtifact(
  context: ServerRenderContext,
  renderer: ServerFragmentRenderer,
  descriptor: ServerFragmentCacheDescriptor,
  partition: string
): Promise<{ cacheable: boolean; html: string; artifact: ServerFragmentCacheArtifact }> {
  const internals = requireRenderInternals(context);
  const capture: FragmentCapture = {
    queryHashes: new Set(),
    queryTags: new Set(),
    dependencies: new Map(),
    registrations: new Set(),
    cacheable: true,
    ownerScope: descriptor.scope,
    ownerPartition: partition
  };
  const islandStart = context.islands.length;
  const resumableStart = context.resumable.length;
  const deferredStart = context.deferred.length;
  internals.captures.push(capture);
  try {
    const html = captureChain
      ? await captureChain.run([...(captureChain.getStore() ?? []), capture], () => renderer(context))
      : await renderer(context);
    // Registrations of sibling fragments land in the same arrays while this one renders, so each capture keeps its own.
    const owns = (kind: 'island' | 'resume', id: string): boolean => capture.registrations.has(`${kind}:${id}`);
    const queries = dehydrateQueryClient(context.runtime.queryClient, {
      predicate: (entry) => capture.queryHashes.has(entry.hash)
    });
    const artifact: ServerFragmentCacheArtifact = Object.freeze({
      html,
      islands: Object.freeze(context.islands.slice(islandStart).filter((entry) => owns('island', entry.id)).map((entry) => Object.freeze({ ...entry }))),
      resumable: Object.freeze(context.resumable.slice(resumableStart).filter((entry) => owns('resume', entry.id)).map((entry) => Object.freeze({ ...entry }))),
      queries,
      queryTags: Object.freeze([...capture.queryTags].sort()),
      fragmentDependencies: Object.freeze([...capture.dependencies.values()].sort((left, right) => left.key.localeCompare(right.key)))
    });
    return { cacheable: capture.cacheable && context.deferred.length === deferredStart, html, artifact };
  } finally {
    const index = internals.captures.lastIndexOf(capture);
    if (index >= 0) internals.captures.splice(index, 1);
  }
}

export function replayFragmentArtifact(context: ServerRenderContext, entry: ServerFragmentCacheEntry): string {
  const html = replayTransientFragmentArtifact(context, entry.artifact);
  registerFragmentEntryUsage(context, entry);
  return html;
}

export function replayTransientFragmentArtifact(context: ServerRenderContext, artifact: ServerFragmentCacheArtifact): string {
  hydrateQueryClient(context.runtime.queryClient, artifact.queries);
  // Ids are renamed in one pass: renaming one at a time would rename again a marker that already has its new id.
  const renamed = new Map<string, string>();
  for (const island of artifact.islands) {
    renamed.set(`island:${island.id}`, context.registerIsland(island.moduleId, island.props, island.strategy));
  }
  for (const boundary of artifact.resumable) {
    renamed.set(`resume:${boundary.id}`, context.registerResumableBoundary(boundary.moduleId, boundary.state));
  }
  const html = renamed.size === 0 ? artifact.html : artifact.html.replace(
    /vx:(island|resume):([^:<>\s]+):/g,
    (marker, kind: string, id: string) => { const next = renamed.get(`${kind}:${id}`); return next === undefined ? marker : `vx:${kind}:${next}:`; }
  );
  const internals = requireRenderInternals(context);
  for (const tag of artifact.queryTags) internals.usedFragmentTags.add(tag);
  return html;
}

export function registerFragmentEntryUsage(context: ServerRenderContext, entry: ServerFragmentCacheEntry): void {
  const internals = requireRenderInternals(context);
  internals.usedFragmentIds.add(entry.fragmentId);
  for (const tag of entry.tags) internals.usedFragmentTags.add(tag);
}

export function recordNestedFragmentUsage(
  context: ServerRenderContext,
  entry: ServerFragmentCacheEntry,
  descriptor: ServerFragmentCacheDescriptor,
  partition: string,
  state: ServerFragmentCacheState
): void {
  const internals = SERVER_RENDER_INTERNALS.get(context);
  if (!internals || activeCaptures(internals).length === 0) return;
  const dependency: ServerFragmentCacheDependency = Object.freeze({
    key: entry.key,
    fragmentId: entry.fragmentId,
    version: entry.version,
    freshUntil: serverFragmentDependencyFreshUntil(entry, descriptor)
  });
  for (const capture of activeCaptures(internals)) {
    if (state !== 'fresh' || !canEmbedNestedFragment(capture, descriptor.scope, partition)) capture.cacheable = false;
    capture.dependencies.set(dependency.key, dependency);
    for (const query of entry.artifact.queries.queries) capture.queryHashes.add(query.hash);
    for (const tag of entry.tags) capture.queryTags.add(tag);
  }
}

function canEmbedNestedFragment(
  parent: FragmentCapture,
  childScope: ServerFragmentCacheScope,
  childPartition: string
): boolean {
  if (parent.ownerScope === 'private') return true;
  if (parent.ownerScope === 'public') return childScope === 'public';
  if (childScope === 'public') return true;
  return childScope === 'partitioned' && parent.ownerPartition === childPartition;
}

function requestCarriesCredentials(context: ServerRenderContext): boolean {
  if (context.runtime.sessionId) return true;
  const headers = optionalServerRequest()?.request.headers;
  return Boolean(headers && (headers.has('authorization') || headers.has('cookie')));
}

function trackFragmentQuery(context: ServerRenderContext, hash: string, tags: readonly string[]): void {
  const internals = SERVER_RENDER_INTERNALS.get(context);
  if (!internals) return;
  for (const tag of tags) internals.usedFragmentTags.add(tag);
  const credentialed = requestCarriesCredentials(context);
  for (const capture of activeCaptures(internals)) {
    // A public entry is replayed to every visitor, and its artifact embeds the query data. Query
    // sources may forward this visitor's cookie/authorization, so never store that result publicly.
    if (credentialed && capture.ownerScope === 'public') capture.cacheable = false;
    capture.queryHashes.add(hash);
    for (const tag of tags) capture.queryTags.add(tag);
  }
}

export function fragmentPartition(
  context: ServerRenderContext,
  descriptor: ServerFragmentCacheDescriptor,
  explicitPartition: string | undefined
): string | undefined {
  if (descriptor.scope === 'public') return 'public';
  if (descriptor.scope === 'private') return context.runtime.sessionId ? `private:${context.runtime.sessionId}` : undefined;
  return explicitPartition ? `partition:${explicitPartition}` : undefined;
}

export function createServerQueryResource<TInput, TData>(
  context: ServerRenderContext,
  descriptor: QueryDescriptor<TInput, TData>,
  input: TInput
): ServerQueryResource<TData> {
  const queryTags = Object.freeze([...new Set((typeof descriptor.tags === 'function' ? descriptor.tags(input) : descriptor.tags ?? []).map((tag) => tag.trim()).filter(Boolean))].sort());
  trackFragmentQuery(context, hashQueryKey(createQueryKey(descriptor.name, input)), queryTags);
  let status: QuerySnapshot<TData>['status'] = descriptor.enabled?.() === false ? 'paused' : 'loading';
  let data: TData | undefined;
  let error: QuerySnapshot<TData>['error'];
  if (status === 'paused') {
    return {
      get status() { return status; },
      get data() { return data; },
      get error() { return error; },
      get loading() { return false; },
      get refreshing() { return false; },
      get stale() { return true; }
    };
  }
  const pending = context.runtime.queryClient.prefetch(descriptor, input).then(
    (value) => { data = value; status = 'success'; return value; },
    (cause: unknown) => {
      status = 'error';
      error = { name: cause instanceof Error ? cause.name : 'Error', message: cause instanceof Error ? cause.message : String(cause), retryable: false, cause };
      throw cause;
    }
  );
  return {
    get status() { return status; },
    get data() { return data; },
    get error() { return error; },
    get loading() { return status === 'loading'; },
    get refreshing() { return false; },
    get stale() { return false; },
    pending
  };
}
