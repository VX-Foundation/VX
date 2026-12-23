import { serviceUnavailableProblem } from './problem.js';
import { json } from './responses.js';
import type { Awaitable, ServerHandler } from './types.js';

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerOptions {
  readonly id?: string;
  readonly name?: string;
  readonly failureThreshold?: number;
  readonly resetTimeoutMs?: number;
  readonly halfOpenMaxAttempts?: number;
  readonly now?: () => number;
}

export interface CircuitBreaker {
  readonly id: string;
  readonly name: string;
  state(): CircuitState;
  execute<T>(operation: () => Awaitable<T>): Promise<T>;
  reset(): void;
}

export function createCircuitBreaker(options: CircuitBreakerOptions): CircuitBreaker {
  const name = (options.id ?? options.name ?? '').trim();
  if (!name) throw new TypeError('Circuit breaker requires a non-empty id or name.');
  const failureThreshold = options.failureThreshold ?? 5;
  const resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
  const halfOpenMaxAttempts = options.halfOpenMaxAttempts ?? 1;
  const now = options.now ?? Date.now;

  let currentState: CircuitState = 'closed';
  let failures = 0;
  let openedAt = 0;
  let halfOpenInFlight = 0;

  return Object.freeze({
    id: name,
    name,
    state(): CircuitState {
      if (currentState === 'open' && now() - openedAt >= resetTimeoutMs) {
        currentState = 'half-open';
        halfOpenInFlight = 0;
      }
      return currentState;
    },
    async execute<T>(operation: () => Awaitable<T>): Promise<T> {
      const activeState = this.state();
      if (activeState === 'open') {
        throw serviceUnavailableProblem(`Circuit breaker '${name}' is open.`, 'VX_CIRCUIT_OPEN');
      }
      if (activeState === 'half-open') {
        if (halfOpenInFlight >= halfOpenMaxAttempts) {
          throw serviceUnavailableProblem(`Circuit breaker '${name}' is probing recovery.`, 'VX_CIRCUIT_HALF_OPEN');
        }
        halfOpenInFlight += 1;
      }
      try {
        const result = await operation();
        failures = 0;
        currentState = 'closed';
        halfOpenInFlight = 0;
        return result;
      } catch (error) {
        failures += 1;
        if (activeState === 'half-open' || failures >= failureThreshold) {
          currentState = 'open';
          openedAt = now();
          halfOpenInFlight = 0;
        }
        throw error;
      }
    },
    reset(): void {
      currentState = 'closed';
      failures = 0;
      openedAt = 0;
      halfOpenInFlight = 0;
    }
  });
}

export interface RetryOptions {
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly jitter?: boolean;
  readonly signal?: AbortSignal;
  readonly retryIf?: (error: unknown, attempt: number) => boolean;
}

export async function withRetry<T>(
  operation: (attempt: number) => Awaitable<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 50;
  const maxDelayMs = options.maxDelayMs ?? 2_000;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new TypeError('Retry maxAttempts must be a positive safe integer.');
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? new DOMException('Retry aborted.', 'AbortError');
    }
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) break;
      if (options.retryIf && !options.retryIf(error, attempt)) break;
      const exponential = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
      const delay = options.jitter === false ? exponential : Math.floor(Math.random() * (exponential + 1));
      if (delay > 0) await sleep(delay, options.signal);
    }
  }
  throw lastError;
}

export interface BulkheadOptions {
  readonly id?: string;
  readonly name?: string;
  readonly maxConcurrent: number;
  readonly maxQueue?: number;
}

export interface Bulkhead {
  readonly id: string;
  readonly name: string;
  activeCount(): number;
  queuedCount(): number;
  execute<T>(operation: () => Awaitable<T>): Promise<T>;
}

export function createBulkhead(options: BulkheadOptions): Bulkhead {
  const name = (options.id ?? options.name ?? '').trim();
  if (!name) throw new TypeError('Bulkhead requires a non-empty id or name.');
  if (!Number.isSafeInteger(options.maxConcurrent) || options.maxConcurrent < 1) {
    throw new TypeError('Bulkhead maxConcurrent must be a positive safe integer.');
  }
  const maxQueue = options.maxQueue ?? 0;
  let active = 0;
  const queue: Array<() => void> = [];

  const release = (): void => {
    active -= 1;
    const next = queue.shift();
    if (next) {
      active += 1;
      next();
    }
  };

  return Object.freeze({
    id: name,
    name,
    activeCount: () => active,
    queuedCount: () => queue.length,
    async execute<T>(operation: () => Awaitable<T>): Promise<T> {
      if (active >= options.maxConcurrent) {
        if (queue.length >= maxQueue) {
          throw serviceUnavailableProblem(`Bulkhead '${name}' capacity exceeded.`, 'VX_BULKHEAD_FULL');
        }
        await new Promise<void>((resolve) => queue.push(resolve));
      } else {
        active += 1;
      }
      try {
        return await operation();
      } finally {
        release();
      }
    }
  });
}

export interface HealthProbeIndicator {
  readonly name: string;
  check(): Awaitable<boolean | { readonly healthy?: boolean; readonly ok?: boolean; readonly detail?: string }>;
}

export function createHealthCheckHandler(
  options: readonly HealthProbeIndicator[] | { readonly indicators?: readonly HealthProbeIndicator[] } = {}
): ServerHandler {
  const indicators: readonly HealthProbeIndicator[] = Array.isArray(options)
    ? (options as readonly HealthProbeIndicator[])
    : ((options as { readonly indicators?: readonly HealthProbeIndicator[] }).indicators ?? []);
  return async (context) => {
    const results: Record<string, { status: 'up' | 'down'; detail?: string }> = {};
    let healthy = true;
    await Promise.all(indicators.map(async (indicator: HealthProbeIndicator) => {
      try {
        const outcome = await indicator.check();
        const isUp = typeof outcome === 'boolean' ? outcome : Boolean(outcome.healthy ?? outcome.ok);
        if (!isUp) healthy = false;
        results[indicator.name] = {
          status: isUp ? 'up' : 'down',
          ...(typeof outcome === 'object' && outcome.detail ? { detail: outcome.detail } : {})
        };
      } catch (error) {
        healthy = false;
        results[indicator.name] = {
          status: 'down',
          detail: error instanceof Error ? error.message : 'Check failed.'
        };
      }
    }));
    return json({
      status: healthy ? 'up' : 'degraded',
      ok: healthy,
      requestId: context.requestId,
      checks: results
    }, { status: healthy ? 200 : 503 });
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
