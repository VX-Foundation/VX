import type { ServerFragmentCacheEvent } from '@vx-foundation/runtime/server';
import type { RenderFabricDiagnostics, RenderFabricEventAction, RenderFabricEventScope } from './observability.js';
import type { RouteCachePolicy, RuntimeServerRouteRecord } from '../types.js';

export function createFragmentCacheObserver(
  diagnostics: RenderFabricDiagnostics,
  requestId: string,
  routeId: string,
  pathname: string
): (event: ServerFragmentCacheEvent) => void {
  return (event) => diagnostics.emit({
    scope: 'fragment-cache',
    action: event.action,
    requestId,
    routeId,
    pathname,
    fragmentId: event.fragmentId,
    ...(event.cacheKeyFingerprint ? { cacheKeyFingerprint: event.cacheKeyFingerprint } : {}),
    ...(event.cacheVersion !== undefined ? { cacheVersion: event.cacheVersion } : {}),
    ...(event.reason ? { reason: event.reason } : {})
  });
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return typeof error === 'string' ? error : 'Unknown Render Fabric error';
}


export interface CacheTraceInput {
  readonly cacheVersion?: number;
  readonly tags?: readonly string[];
  readonly reason?: string;
}

export interface CacheTrace {
  emit(action: RenderFabricEventAction, input?: CacheTraceInput): void;
}

export function createCacheTrace(
  diagnostics: RenderFabricDiagnostics,
  scope: Extract<RenderFabricEventScope, 'route-cache' | 'navigation-payload'>,
  context: Readonly<{ requestId?: string; routeId: string; pathname: string; cacheKeyFingerprint?: string }>
): CacheTrace {
  const trace: CacheTrace = {
    emit(action: RenderFabricEventAction, input: CacheTraceInput = {}) {
      diagnostics.emit({
        scope, action,
        ...(context.requestId ? { requestId: context.requestId } : {}),
        routeId: context.routeId,
        pathname: context.pathname,
        ...(context.cacheKeyFingerprint ? { cacheKeyFingerprint: context.cacheKeyFingerprint } : {}),
        ...(input.cacheVersion !== undefined ? { cacheVersion: input.cacheVersion } : {}),
        ...(input.tags?.length ? { tags: input.tags } : {}),
        ...(input.reason ? { reason: input.reason } : {})
      });
    }
  };
  return Object.freeze(trace);
}

export function routeCacheBypassReason(
  route: RuntimeServerRouteRecord,
  policy: RouteCachePolicy,
  sessionId: string | undefined,
  clearFlashCookie: boolean,
  formStates: Readonly<Record<string, unknown>>,
  draftModeEnabled = false
): string {
  if (draftModeEnabled) return 'draft-mode';
  if (policy.strategy === 'none') return 'cache-disabled';
  if (route.policy.streaming === 'stream') return 'streaming-route';
  if ((route.forms?.length ?? 0) > 0) return 'server-form-route';
  if (clearFlashCookie || Object.keys(formStates).length > 0) return 'form-flash';
  if (policy.scope === 'public' && sessionId) return 'session-on-public-cache';
  return 'cache-key-unavailable';
}
