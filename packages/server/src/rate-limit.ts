import { resolveRequestPrincipal } from './authorization.js';
import { defineGuard, defineInterceptor, type ServerGuard, type ServerInterceptor } from './guards.js';
import { tooManyRequestsProblem } from './problem.js';
import type { Awaitable, ServerRequestContext } from './types.js';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds?: number;
}

export interface RateLimiter {
  consume(key: string, cost?: number, now?: number): Awaitable<RateLimitDecision>;
}

export interface MemoryRateLimiterOptions {
  limit: number;
  windowMs: number;
  maxEntries?: number;
}

export interface RateLimitKeyOptions {
  /** Trust proxy-provided client IP headers only when the deployment boundary strips spoofed values. */
  trustProxy?: boolean;
  /** Direct client address supplied by an adapter that owns the network connection. */
  remoteAddress?: string;
  fallbackKey?: string;
}

export function createMemoryRateLimiter(options: MemoryRateLimiterOptions): RateLimiter {
  if (!Number.isSafeInteger(options.limit) || options.limit <= 0) throw new TypeError('Rate limit must be a positive safe integer.');
  if (!Number.isSafeInteger(options.windowMs) || options.windowMs <= 0) throw new TypeError('Rate-limit window must be a positive safe integer.');
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const maxEntries = options.maxEntries ?? 10_000;
  return {
    consume(key, cost = 1, now = Date.now()) {
      if (!key) throw new TypeError('Rate-limit keys cannot be empty.');
      if (!Number.isSafeInteger(cost) || cost <= 0) throw new TypeError('Rate-limit cost must be a positive safe integer.');
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + options.windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += cost;
      if (buckets.size > maxEntries) prune(buckets, now, maxEntries);
      const remaining = Math.max(0, options.limit - bucket.count);
      return {
        allowed: bucket.count <= options.limit,
        limit: options.limit,
        remaining,
        resetAt: bucket.resetAt,
        ...(bucket.count > options.limit ? { retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) } : {})
      };
    }
  };
}

const requestRemoteAddresses = new WeakMap<Request, string>();

export function attachRequestRemoteAddress(request: Request, remoteAddress: string | undefined): void {
  const normalized = normalizeClientAddress(remoteAddress);
  if (normalized) requestRemoteAddresses.set(request, normalized);
}

export function getRequestRemoteAddress(request: Request): string | undefined {
  return requestRemoteAddresses.get(request);
}

export function rateLimitKeyFromRequest(
  context: Pick<ServerRequestContext, 'request' | 'session'> & { readonly locals?: Record<string, unknown> },
  options: RateLimitKeyOptions = {}
): string {
  const principalId = (
    context.locals
      ? resolveRequestPrincipal({ locals: context.locals, ...(context.session ? { session: context.session } : {}) })
      : context.session?.principal
  )?.id.trim();
  if (principalId) return `principal:${principalId}`;
  if (options.trustProxy === true) {
    const forwarded = normalizeClientAddress(context.request.headers.get('x-forwarded-for')?.split(',', 1)[0]);
    if (forwarded) return `ip:${forwarded}`;
    const real = normalizeClientAddress(context.request.headers.get('x-real-ip'));
    if (real) return `ip:${real}`;
  }
  const remote = normalizeClientAddress(options.remoteAddress ?? getRequestRemoteAddress(context.request));
  if (remote) return `ip:${remote}`;
  return options.fallbackKey?.trim() || 'anonymous';
}

export interface RateLimitGuardOptions extends RateLimitKeyOptions {
  readonly id?: string;
  readonly limiter?: RateLimiter;
  readonly limit?: number;
  readonly windowMs?: number;
  readonly cost?: number | ((context: ServerRequestContext) => Awaitable<number>);
  readonly keyPrefix?: string;
  readonly resolveKey?: (context: ServerRequestContext) => Awaitable<string>;
  readonly now?: () => number;
}

export function createRateLimitGuard(options: RateLimitGuardOptions): ServerGuard {
  const limiter = resolveRateLimiterInstance(options);
  const prefix = options.keyPrefix ? `${options.keyPrefix}:` : '';
  return defineGuard({
    id: options.id ?? `vx.rate-limit.${options.keyPrefix ?? 'route'}`,
    async canActivate({ context }) {
      const baseKey = options.resolveKey
        ? await options.resolveKey(context)
        : rateLimitKeyFromRequest(context, options);
      const cost = typeof options.cost === 'function' ? await options.cost(context) : (options.cost ?? 1);
      const now = options.now?.() ?? Date.now();
      const decision = await limiter.consume(`${prefix}${baseKey}`, cost, now);
      context.locals['rateLimit'] = decision;
      if (!decision.allowed) {
        throw tooManyRequestsProblem('Rate limit exceeded for this route.', decision.retryAfterSeconds);
      }
      return true;
    }
  });
}

export function createRateLimitInterceptor(options: RateLimitGuardOptions = {}): ServerInterceptor {
  const hasOwnLimiter = Boolean(options.limiter || (options.limit !== undefined && options.windowMs !== undefined));
  const limiter = hasOwnLimiter ? resolveRateLimiterInstance(options) : undefined;
  const prefix = options.keyPrefix ? `${options.keyPrefix}:` : '';
  return defineInterceptor({
    id: options.id ?? `vx.rate-limit.interceptor.${options.keyPrefix ?? 'route'}`,
    async intercept({ context }, next) {
      let decision = context.locals['rateLimit'] as RateLimitDecision | undefined;
      if (!decision && limiter) {
        const baseKey = options.resolveKey
          ? await options.resolveKey(context)
          : rateLimitKeyFromRequest(context, options);
        const cost = typeof options.cost === 'function' ? await options.cost(context) : (options.cost ?? 1);
        const now = options.now?.() ?? Date.now();
        decision = await limiter.consume(`${prefix}${baseKey}`, cost, now);
        context.locals['rateLimit'] = decision;
      }
      if (decision && !decision.allowed) {
        throw tooManyRequestsProblem('Rate limit exceeded for this route.', decision.retryAfterSeconds);
      }
      const response = await next();
      if (!decision) return response;
      const headers = new Headers(response.headers);
      headers.set('ratelimit-limit', String(decision.limit));
      headers.set('ratelimit-remaining', String(decision.remaining));
      headers.set('ratelimit-reset', String(Math.max(0, Math.ceil((decision.resetAt - (options.now?.() ?? Date.now())) / 1000))));
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }
  });
}

function resolveRateLimiterInstance(options: RateLimitGuardOptions): RateLimiter {
  if (options.limiter) return options.limiter;
  if (options.limit !== undefined && options.windowMs !== undefined) {
    return createMemoryRateLimiter({ limit: options.limit, windowMs: options.windowMs });
  }
  throw new TypeError('RateLimitGuardOptions requires either a limiter instance or both limit and windowMs.');
}

function normalizeClientAddress(value: string | null | undefined): string | undefined {
  const normalized = value?.trim();
  if (!normalized || normalized.length > 128 || !/^[0-9A-Fa-f:.]+$/.test(normalized)) return undefined;
  return normalized.toLowerCase();
}

function prune(buckets: Map<string, { count: number; resetAt: number }>, now: number, max: number): void {
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  while (buckets.size > max) buckets.delete(buckets.keys().next().value as string);
}


