export type RenderFabricEventScope =
  | 'request'
  | 'route-cache'
  | 'fragment-cache'
  | 'navigation-payload'
  | 'invalidation'
  | 'dependency'
  | 'platform-cache'
  | 'background'
  | 'edge-middleware'
  | 'image-optimizer';

export type RenderFabricEventAction =
  | 'start'
  | 'complete'
  | 'hit'
  | 'miss'
  | 'stale'
  | 'revalidated'
  | 'stale-if-error'
  | 'bypass'
  | 'write'
  | 'stream-deferred'
  | 'lease-acquired'
  | 'lease-contended'
  | 'lease-wait-hit'
  | 'revalidation-scheduled'
  | 'invalidate'
  | 'clear'
  | 'bind'
  | 'purge'
  | 'error';

export interface RenderFabricEvent {
  readonly version: 1;
  readonly sequence: number;
  readonly timestamp: number;
  readonly scope: RenderFabricEventScope;
  readonly action: RenderFabricEventAction;
  readonly requestId?: string;
  readonly routeId?: string;
  readonly fragmentId?: string;
  readonly pathname?: string;
  /** Stable one-way diagnostic identifier. Raw cache keys are never retained. */
  readonly cacheKeyFingerprint?: string;
  readonly cacheVersion?: number;
  readonly durationMs?: number;
  readonly count?: number;
  readonly tags?: readonly string[];
  readonly queries?: readonly string[];
  readonly nodeIds?: readonly string[];
  readonly reason?: string;
  readonly message?: string;
}


export interface RenderFabricEventInput {
  readonly timestamp?: number | undefined;
  readonly scope: RenderFabricEventScope;
  readonly action: RenderFabricEventAction;
  readonly requestId?: string | undefined;
  readonly routeId?: string | undefined;
  readonly fragmentId?: string | undefined;
  readonly pathname?: string | undefined;
  readonly cacheKeyFingerprint?: string | undefined;
  readonly cacheVersion?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly count?: number | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly queries?: readonly string[] | undefined;
  readonly nodeIds?: readonly string[] | undefined;
  readonly reason?: string | undefined;
  readonly message?: string | undefined;
}

export type RenderFabricObserver = (event: RenderFabricEvent) => void;

export interface RenderFabricObservabilityOptions {
  /** Maximum number of recent events kept in memory. Defaults to 256. Use 0 for observer-only mode. */
  readonly capacity?: number;
  /** Optional sink for OpenTelemetry/APM/logging bridges. Observer failures are isolated. */
  readonly observer?: RenderFabricObserver;
}

export interface RenderFabricCacheSummary {
  readonly hit: number;
  readonly miss: number;
  readonly stale: number;
  readonly revalidated: number;
  readonly staleIfError: number;
  readonly bypass: number;
  readonly write: number;
}

export interface RenderFabricDiagnosticsSummary {
  readonly version: 1;
  readonly totalEvents: number;
  readonly routeCache: RenderFabricCacheSummary;
  readonly fragmentCache: RenderFabricCacheSummary;
  readonly navigationPayload: RenderFabricCacheSummary;
  readonly leases: Readonly<{ acquired: number; contended: number; waitHit: number }>;
  readonly invalidations: number;
  readonly platformPurges: number;
  readonly errors: number;
}

export interface RenderFabricDiagnostics {
  emit(event: RenderFabricEventInput): void;
  snapshot(): readonly RenderFabricEvent[];
  summary(): RenderFabricDiagnosticsSummary;
  clear(): void;
}

export function createRenderFabricDiagnostics(options: false | RenderFabricObservabilityOptions | undefined): RenderFabricDiagnostics {
  return new MemoryRenderFabricDiagnostics(options === false ? { capacity: 0 } : options);
}

export class MemoryRenderFabricDiagnostics implements RenderFabricDiagnostics {
  readonly #capacity: number;
  readonly #observer: RenderFabricObserver | undefined;
  readonly #events: RenderFabricEvent[] = [];
  #sequence = 0;
  #totalEvents = 0;
  #route = mutableCacheSummary();
  #fragment = mutableCacheSummary();
  #payload = mutableCacheSummary();
  #leases = { acquired: 0, contended: 0, waitHit: 0 };
  #invalidations = 0;
  #platformPurges = 0;
  #errors = 0;

  constructor(options: RenderFabricObservabilityOptions = {}) {
    this.#capacity = clampCapacity(options.capacity ?? 256);
    this.#observer = options.observer;
  }

  emit(input: RenderFabricEventInput): void {
    const event: RenderFabricEvent = Object.freeze({
      version: 1,
      sequence: ++this.#sequence,
      timestamp: input.timestamp ?? Date.now(),
      scope: input.scope,
      action: input.action,
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.routeId ? { routeId: input.routeId } : {}),
      ...(input.fragmentId ? { fragmentId: input.fragmentId } : {}),
      ...(input.pathname ? { pathname: input.pathname } : {}),
      ...(input.cacheKeyFingerprint ? { cacheKeyFingerprint: input.cacheKeyFingerprint } : {}),
      ...(input.cacheVersion !== undefined ? { cacheVersion: input.cacheVersion } : {}),
      ...(input.durationMs !== undefined ? { durationMs: Math.max(0, input.durationMs) } : {}),
      ...(input.count !== undefined ? { count: Math.max(0, input.count) } : {}),
      ...(input.tags?.length ? { tags: Object.freeze(clean(input.tags)) } : {}),
      ...(input.queries?.length ? { queries: Object.freeze(clean(input.queries)) } : {}),
      ...(input.nodeIds?.length ? { nodeIds: Object.freeze(clean(input.nodeIds)) } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.message ? { message: input.message.slice(0, 512) } : {})
    });
    this.#totalEvents += 1;
    updateSummary(event, this.#route, this.#fragment, this.#payload, this.#leases, () => this.#invalidations++, () => this.#platformPurges++, () => this.#errors++);
    if (this.#capacity > 0) {
      this.#events.push(event);
      if (this.#events.length > this.#capacity) this.#events.splice(0, this.#events.length - this.#capacity);
    }
    try { this.#observer?.(event); } catch { /* observability must never alter application behavior */ }
  }

  snapshot(): readonly RenderFabricEvent[] { return Object.freeze([...this.#events]); }

  summary(): RenderFabricDiagnosticsSummary {
    return Object.freeze({
      version: 1,
      totalEvents: this.#totalEvents,
      routeCache: freezeCacheSummary(this.#route),
      fragmentCache: freezeCacheSummary(this.#fragment),
      navigationPayload: freezeCacheSummary(this.#payload),
      leases: Object.freeze({ ...this.#leases }),
      invalidations: this.#invalidations,
      platformPurges: this.#platformPurges,
      errors: this.#errors
    });
  }

  clear(): void {
    this.#events.length = 0;
    this.#totalEvents = 0;
    this.#route = mutableCacheSummary();
    this.#fragment = mutableCacheSummary();
    this.#payload = mutableCacheSummary();
    this.#leases = { acquired: 0, contended: 0, waitHit: 0 };
    this.#invalidations = 0;
    this.#platformPurges = 0;
    this.#errors = 0;
  }
}

/** Privacy-safe stable identifier for correlating one cache key across events. */
export function renderFabricCacheKeyFingerprint(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

type MutableCacheSummary = { hit: number; miss: number; stale: number; revalidated: number; staleIfError: number; bypass: number; write: number };

function mutableCacheSummary(): MutableCacheSummary { return { hit: 0, miss: 0, stale: 0, revalidated: 0, staleIfError: 0, bypass: 0, write: 0 }; }
function freezeCacheSummary(value: MutableCacheSummary): RenderFabricCacheSummary { return Object.freeze({ ...value }); }

function updateSummary(
  event: RenderFabricEvent,
  route: MutableCacheSummary,
  fragment: MutableCacheSummary,
  payload: MutableCacheSummary,
  leases: { acquired: number; contended: number; waitHit: number },
  invalidated: () => void,
  purged: () => void,
  errored: () => void
): void {
  const cache = event.scope === 'route-cache' ? route : event.scope === 'fragment-cache' ? fragment : event.scope === 'navigation-payload' ? payload : undefined;
  if (cache) {
    if (event.action === 'hit') cache.hit += 1;
    else if (event.action === 'miss') cache.miss += 1;
    else if (event.action === 'stale') cache.stale += 1;
    else if (event.action === 'revalidated') cache.revalidated += 1;
    else if (event.action === 'stale-if-error') cache.staleIfError += 1;
    else if (event.action === 'bypass') cache.bypass += 1;
    else if (event.action === 'write') cache.write += 1;
  }
  if (event.action === 'lease-acquired') leases.acquired += 1;
  else if (event.action === 'lease-contended') leases.contended += 1;
  else if (event.action === 'lease-wait-hit') leases.waitHit += 1;
  if (event.scope === 'invalidation' && event.action === 'complete') invalidated();
  if (event.scope === 'platform-cache' && event.action === 'purge') purged();
  if (event.action === 'error') errored();
}

function clean(values: readonly string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(); }
function clampCapacity(value: number): number { return Number.isFinite(value) ? Math.max(0, Math.min(10_000, Math.floor(value))) : 256; }
