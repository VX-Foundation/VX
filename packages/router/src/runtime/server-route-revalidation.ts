import type { RouteCachePolicy, RouteLocation, RuntimeServerRouteRecord } from '../types.js';
import { createRenderCacheEntry, type RenderCacheEntry, type RenderCacheStore } from './cache.js';
import { cacheLeaseTtlMs } from './cache-coordination.js';
import type { RenderFabricDiagnostics } from './observability.js';
import { renderFabricCacheKeyFingerprint } from './observability.js';
import { createCacheTrace } from './server-observability.js';

export interface RouteRevalidationSchedulerOptions {
  cache: RenderCacheStore;
  diagnostics: RenderFabricDiagnostics;
  cacheLeaseTtlMs?: number;
  scheduleBackgroundTask(task: Promise<void>, onScheduleError?: (error: unknown) => void): void;
  render(request: Request, route: RuntimeServerRouteRecord, location: RouteLocation, sessionId: string | undefined): Promise<Response>;
  renderTags(response: Response): readonly string[];
  reportError(error: unknown, request: Request): void;
}

export function createRouteRevalidationScheduler(options: RouteRevalidationSchedulerOptions): (
  request: Request,
  route: RuntimeServerRouteRecord,
  location: RouteLocation,
  sessionId: string | undefined,
  cacheKey: string,
  cachePolicy: RouteCachePolicy,
  previous: RenderCacheEntry
) => void {
  const revalidations = new Map<string, Promise<void>>();
  return (request, route, location, sessionId, cacheKey, cachePolicy, previous) => {
    if (revalidations.has(cacheKey)) return;
    const trace = createCacheTrace(options.diagnostics, 'route-cache', {
      routeId: route.id,
      pathname: location.url.pathname,
      cacheKeyFingerprint: renderFabricCacheKeyFingerprint(cacheKey)
    });
    trace.emit('revalidation-scheduled', { cacheVersion: previous.version });
    const backgroundRequest = new Request(request.url, { method: 'GET', headers: request.headers });
    const task = (async () => {
      const lease = await options.cache.tryAcquireLease?.(cacheKey, cacheLeaseTtlMs({ ttlMs: options.cacheLeaseTtlMs }));
      if (options.cache.tryAcquireLease) trace.emit(lease ? 'lease-acquired' : 'lease-contended', { cacheVersion: previous.version });
      if (options.cache.tryAcquireLease && !lease) return;
      try {
        const response = await options.render(backgroundRequest, route, location, sessionId);
        if (!response.ok || !response.body || route.policy.streaming === 'stream') return;
        const body = await response.text();
        const entry = createRenderCacheEntry({
          key: cacheKey,
          pathname: location.url.pathname,
          routeId: route.id,
          body,
          status: response.status,
          headers: [...response.headers.entries()],
          createdAt: Date.now(),
          tags: [...cachePolicy.tags, ...options.renderTags(response)],
          version: previous.version + 1
        });
        await options.cache.set(cacheKey, entry);
        trace.emit('write', { cacheVersion: entry.version, tags: entry.tags });
        trace.emit('revalidated', { cacheVersion: entry.version });
      } finally {
        await lease?.release();
      }
    })().catch((error: unknown) => options.reportError(error, request)).finally(() => revalidations.delete(cacheKey));
    revalidations.set(cacheKey, task);
    options.scheduleBackgroundTask(task, (error) => options.reportError(error, request));
  };
}
