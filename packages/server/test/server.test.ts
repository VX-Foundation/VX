import { describe, expect, it } from 'vitest';
import type { ServerRequestContext } from '../src/types.js';
import {
  CookieJar,
  MemorySessionStore,
  authorizeServerRequest,
  composeServerMiddleware,
  currentServerContext,
  optionalServerContext,
  createMemoryRateLimiter,
  createRouteEndpointHandler,
  createServerPlatform,
  createSessionManager,
  defineEndpoint,
  noContent,
  redirect,
  requireAuthorization,
  env,
  json,
  parseRequestBody,
  rateLimitKeyFromRequest,
  readServerEnvironment,
  stream,
  text,
  ProblemException,
  badRequestProblem,
  createBulkhead,
  createCircuitBreaker,
  createHealthCheckHandler,
  createSchemaPipe,
  createServiceContainer,
  createServiceToken,
  defineController,
  defineExceptionFilter,
  defineGuard,
  defineInterceptor,
  defineModule,
  definePipe,
  defineRoute,
  defineServerConfig,
  defineService,
  createServerApplication,
  withRetry
} from '../src/index.js';

const secret = 'phase-14-session-secret-with-at-least-thirty-two-bytes';

describe('VX server platform', () => {
  it('enforces cookie prefix and SameSite contracts', () => {
    const jar = new CookieJar('theme=dark; encoded=hello%20world');
    expect(jar.get('encoded')).toBe('hello world');
    expect(() => jar.set('__Host-session', 'value', { secure: true, path: '/' })).not.toThrow();
    expect(() => jar.set('__Host-session', 'value', { secure: true, path: '/app' })).toThrow();
    expect(() => jar.set('cross-site', 'value', { sameSite: 'None' })).toThrow();
  });

  it('persists, verifies, regenerates, and destroys opaque sessions without storing uninitialized anonymous sessions', async () => {
    const store = new MemorySessionStore<{ counter?: number }>();
    const manager = createSessionManager<{ counter?: number }>({ secret, store, createData: () => ({}) });
    const unmutated = await manager.resolve(new Request('https://vx.test/'));
    const unmutatedHeaders = new Headers();
    await unmutated.commit(unmutatedHeaders);
    expect(unmutatedHeaders.get('set-cookie')).toBeNull();
    expect(store.size()).toBe(0);

    const first = await manager.resolve(new Request('https://vx.test/'));
    first.session.set('counter', 1);
    const firstHeaders = new Headers();
    await first.commit(firstHeaders);
    const cookie = firstHeaders.get('set-cookie')?.split(';', 1)[0];
    expect(cookie).toBeTruthy();
    expect(store.size()).toBe(1);
    const second = await manager.resolve(new Request('https://vx.test/', { headers: { cookie: cookie! } }));
    expect(second.session.data.counter).toBe(1);
    const oldId = second.session.id;
    second.session.regenerate();
    const secondHeaders = new Headers();
    await second.commit(secondHeaders);
    expect(second.session.id).not.toBe(oldId);
    second.session.destroy();
    const destroyHeaders = new Headers();
    await second.commit(destroyHeaders);
    expect(destroyHeaders.get('set-cookie')).toContain('Max-Age=0');
  });

  it('composes middleware exactly once', async () => {
    const order: string[] = [];
    const handler = composeServerMiddleware([
      async (_context, next) => { order.push('a:before'); const response = await next(); order.push('a:after'); return response; },
      async (_context, next) => { order.push('b:before'); const response = await next(); order.push('b:after'); return response; }
    ], async () => new Response('ok'));
    const platform = createServerPlatform(handler);
    expect(await (await platform.handle(new Request('https://vx.test/'))).text()).toBe('ok');
    expect(order).toEqual(['a:before', 'b:before', 'b:after', 'a:after']);
  });

  it('shares sessions, locals, tracing, rate limiting, and security headers', async () => {
    const spans: string[] = [];
    const manager = createSessionManager({ secret, createData: () => ({ visits: 0 }) });
    const platform = createServerPlatform(async (context) => {
      expect(optionalServerContext()).toBe(context);
      expect(currentServerContext()).toBe(context);
      context.session!.set('visits', (context.session!.data.visits as number) + 1);
      context.waitUntil(Promise.resolve());
      return json({ requestId: context.requestId, tenant: context.locals.tenant, visits: context.session!.data.visits });
    }, {
      sessions: manager,
      createLocals: () => ({ tenant: 'vx' }),
      rateLimiter: createMemoryRateLimiter({ limit: 2, windowMs: 60_000 }),
      rateLimitKey: () => 'test',
      onSpan: (span) => spans.push(span.name),
      security: { contentSecurityPolicy: true }
    });
    const first = await platform.handle(new Request('https://vx.test/'));
    expect(first.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(first.headers.get('server-timing')).toContain('vx;dur=');
    const cookie = first.headers.get('set-cookie')?.split(';', 1)[0];
    const second = await platform.handle(new Request('https://vx.test/', { headers: { cookie: cookie! } }));
    expect((await second.json()).visits).toBe(2);
    const limited = await platform.handle(new Request('https://vx.test/', { headers: { cookie: cookie! } }));
    expect(limited.status).toBe(429);
    expect(spans).toContain('vx.server.request');
  });

  it('parses bounded bodies, aborts oversized chunked streams immediately, and rejects unsafe object keys', async () => {
    const body = await parseRequestBody(new Request('https://vx.test/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"ok":true}' }));
    expect(body.type).toBe('json');
    await expect(parseRequestBody(new Request('https://vx.test/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"__proto__":{}}' }))).rejects.toThrow();

    let extraChunksRead = 0;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        extraChunksRead += 1;
        controller.enqueue(new Uint8Array(512));
        if (extraChunksRead >= 10) controller.close();
      }
    });
    await expect(
      parseRequestBody(
        new Request('https://vx.test/', {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: oversizedStream,
          duplex: 'half'
        } as RequestInit),
        { maxBytes: 600 }
      )
    ).rejects.toThrow(/configured size limit/);
    expect(extraChunksRead).toBeLessThanOrEqual(3);
  });

  it('defines typed endpoint boundaries, enforces content-type whitelists, and isolates handler TypeErrors from 400 input errors', async () => {
    const endpoint = defineEndpoint(
      { id: 'users.create', methods: ['POST'], contentTypes: ['application/json'] },
      async ({ input }) => ({ input })
    );
    const platform = createServerPlatform((context) => endpoint.handle(context));
    const response = await platform.handle(new Request('https://vx.test/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"Ada"}' }));
    expect(response.status).toBe(200);
    const missingContentType = await platform.handle(new Request('https://vx.test/', { method: 'POST', body: '{"name":"Ada"}' }));
    expect(missingContentType.status).toBe(415);

    const buggyEndpoint = defineEndpoint({ id: 'users.buggy', methods: ['GET'] }, async () => {
      throw new TypeError('Internal null dereference');
    });
    const buggyPlatform = createServerPlatform((context) => buggyEndpoint.handle(context));
    const buggyResponse = await buggyPlatform.handle(new Request('https://vx.test/'));
    expect(buggyResponse.status).toBe(500);

    const authPlatform = createServerPlatform(async (context) => new Response(String(await authorizeServerRequest(context, { roles: ['admin'] }))));
    expect(await (await authPlatform.handle(new Request('https://vx.test/'))).text()).toBe('false');
  });

  it('adapts typed endpoints to file-system route handlers', async () => {
    const endpoint = defineEndpoint(
      { id: 'route.events', methods: ['POST'], body: { maxBytes: 1024 } },
      async ({ input, context, params }) => {
        context.responseHeaders.set('x-vx-endpoint', context.requestId);
        return { input, route: context.runtime.routeId ?? null, projectId: params['projectId'] ?? null };
      }
    );
    const POST = createRouteEndpointHandler(endpoint);
    const response = await POST(
      new Request('https://vx.test/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"kind":"update"}'
      }),
      { params: { projectId: 'vx' } }
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-vx-endpoint')).toBeTruthy();
    expect(await response.json()).toMatchObject({ input: { type: 'json', value: { kind: 'update' } }, projectId: 'vx' });
  });

  it('validates environment values without exposing secrets', () => {
    const parsed = readServerEnvironment({ PORT: { parse: env.integer({ min: 1 }) }, MODE: { parse: env.enum(['dev', 'prod'] as const) } }, { PORT: '3000', MODE: 'prod' });
    expect(parsed.PORT).toBe(3000);
    expect(() => readServerEnvironment({ SECRET: { parse: env.string({ minLength: 32 }), secret: true } }, { SECRET: 'short' })).toThrow();
  });

  it('ignores spoofable proxy headers unless the deployment explicitly trusts its proxy', () => {
    const request = new Request('https://vx.test/', {
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1', 'x-real-ip': '203.0.113.11' }
    });
    expect(rateLimitKeyFromRequest({ request })).toBe('anonymous');
    expect(rateLimitKeyFromRequest({ request }, { trustProxy: true })).toBe('ip:203.0.113.10');
    expect(rateLimitKeyFromRequest({ request }, { remoteAddress: '192.0.2.5' })).toBe('ip:192.0.2.5');
    expect(rateLimitKeyFromRequest({ request }, { trustProxy: true, remoteAddress: '192.0.2.5' })).toBe('ip:203.0.113.10');
  });

  it('covers response helpers and streaming boundaries', async () => {
    expect(text('ok').headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(text('ok', { headers: { 'content-type': 'text/custom' } }).headers.get('content-type')).toBe('text/custom');
    expect(redirect('/next').headers.get('location')).toBe('/next');
    expect(() => redirect('/next', 200)).toThrow();
    expect(noContent().status).toBe(204);
    expect(noContent({ 'x-vx': '1' }).headers.get('x-vx')).toBe('1');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('streamed'));
        controller.close();
      }
    });
    expect(await (await stream(body)).text()).toBe('streamed');
  });

  it('covers neutral authorization policies and denial status codes', async () => {
    const anonymous = { session: undefined } as unknown as ServerRequestContext;
    const principal = { session: { principal: { id: 'user-1', roles: ['admin'], permissions: ['read'] } } } as unknown as ServerRequestContext;
    expect(await authorizeServerRequest(anonymous, { authenticated: false })).toBe(true);
    expect(await authorizeServerRequest(principal, { roles: ['admin'], permissions: ['read'], mode: 'all', predicate: () => true })).toBe(true);
    expect(await authorizeServerRequest(principal, { roles: ['owner'], permissions: ['read'], mode: 'any' })).toBe(true);
    expect(await authorizeServerRequest(principal, { roles: ['owner'], mode: 'all' })).toBe(false);
    expect(await authorizeServerRequest(principal, { predicate: () => false })).toBe(false);
    const middleware = requireAuthorization({ roles: ['admin'] });
    expect((await middleware(anonymous, async () => new Response('ok'))).status).toBe(401);
    expect((await middleware(principal, async () => new Response('ok'))).status).toBe(200);
  });

  it('covers optional, defaulted, and strict environment parsers', () => {
    const parsed = readServerEnvironment({
      FLAG: { parse: env.boolean() },
      URL: { parse: env.url() },
      OPTIONAL: { parse: env.string(), optional: true },
      DEFAULTED: { parse: env.string(), default: 'fallback' }
    }, { FLAG: '1', URL: 'https://vx.test/' });
    expect(parsed.FLAG).toBe(true);
    expect(parsed.URL).toBeInstanceOf(URL);
    expect(parsed.OPTIONAL).toBeUndefined();
    expect(parsed.DEFAULTED).toBe('fallback');
    expect(() => env.boolean()('maybe', 'FLAG')).toThrow();
    expect(() => env.integer({ min: 2 })('1', 'PORT')).toThrow();
    expect(() => env.enum(['dev', 'prod'] as const)('test', 'MODE')).toThrow();
    expect(() => readServerEnvironment({ REQUIRED: { parse: env.string() } }, {})).toThrow();
  });

  it('supports zero-reflection IoC/DI container with singleton, request, and transient scopes plus lifecycle hooks', async () => {
    const lifecycleEvents: string[] = [];
    const ConfigToken = createServiceToken<{ readonly prefix: string }>('app.config');
    const ConfigService = defineService({
      id: ConfigToken.id,
      factory: () => ({ prefix: 'ORD' }),
      onInit: () => { lifecycleEvents.push('config:init'); },
      onShutdown: () => { lifecycleEvents.push('config:shutdown'); }
    });

    class RequestAuditService {
      static readonly serviceId = 'audit.request';
      static readonly scope = 'request' as const;
      static readonly inject = [ConfigService] as const;
      readonly id = Math.random();
      constructor(readonly config: { readonly prefix: string }) {}
    }

    const container = createServiceContainer([ConfigService, RequestAuditService]);
    await container.init();
    expect(lifecycleEvents).toEqual(['config:init']);

    const fakeContext = { requestId: 'req-1' } as unknown as ServerRequestContext;
    const auditA = await container.resolve(RequestAuditService, fakeContext);
    const auditB = await container.resolve(RequestAuditService, fakeContext);
    expect(auditA).toBe(auditB);
    expect(auditA.config.prefix).toBe('ORD');

    await container.shutdown();
    expect(lifecycleEvents).toEqual(['config:init', 'config:shutdown']);
  });

  it('compiles domain modules, controllers, guards, pipes, interceptors, and RFC 9457 Problem Details', async () => {
    const PricingService = defineService({
      id: 'billing.pricing',
      factory: () => ({ computeTotal: (qty: number) => qty * 25 })
    });

    const BillingModule = defineModule({
      id: 'billing.module',
      providers: [PricingService],
      exports: [PricingService]
    });

    const ApiKeyGuard = defineGuard({
      id: 'auth.api-key',
      canActivate: ({ context }) => context.request.headers.get('x-api-key') === 'industrial-secret'
    });

    const TimingInterceptor = defineInterceptor({
      id: 'obs.timing',
      intercept: async ({ context }, next) => {
        const res = await next();
        const headers = new Headers(res.headers);
        headers.set('x-intercepted-by', context.requestId);
        return new Response(res.body, { status: res.status, headers });
      }
    });

    const OrderBodyPipe = createSchemaPipe<{ readonly qty: number }>({
      id: 'orders.body.pipe',
      parse: (input) => {
        if (!input || typeof input !== 'object' || typeof (input as { qty?: unknown }).qty !== 'number' || (input as { qty: number }).qty <= 0) {
          throw new Error('Quantity must be a positive number.');
        }
        return { qty: (input as { qty: number }).qty };
      }
    });

    const OrdersController = defineController({
      id: 'orders.controller',
      prefix: '/orders',
      version: '1',
      guards: [ApiKeyGuard],
      interceptors: [TimingInterceptor],
      routes: [
        defineRoute({
          id: 'create',
          method: 'POST',
          path: '/:tenant',
          inject: [PricingService] as const,
          bodyPipe: OrderBodyPipe,
          paramsPipe: definePipe({
            id: 'orders.params',
            transform: (params) => ({ tenant: params['tenant']!.toUpperCase() })
          }),
          handler: ({ body, params, deps: [pricing] }) => {
            if (params.tenant === 'BLOCKED') {
              throw badRequestProblem('Tenant is blocked from placing orders.');
            }
            return {
              tenant: params.tenant,
              total: pricing.computeTotal(body.qty)
            };
          }
        })
      ]
    });

    const RootModule = defineModule({
      id: 'app.root',
      imports: [BillingModule],
      controllers: [OrdersController]
    });

    const app = createServerApplication(defineServerConfig({
      module: RootModule,
      basePath: '/api',
      exceptionFilters: [
        defineExceptionFilter({
          id: 'default.filter',
          catch: () => undefined
        })
      ]
    }));

    // 1. Guard rejection -> 403 RFC 9457 Problem Details
    const forbidden = await app.handle(new Request('https://vx.test/api/v1/orders/acme', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ qty: 3 })
    }));
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers.get('content-type')).toContain('application/problem+json');
    expect(await forbidden.json()).toMatchObject({
      status: 403,
      code: 'VX_FORBIDDEN'
    });

    // 2. Pipe validation error -> 422 RFC 9457 Problem Details
    const invalid = await app.handle(new Request('https://vx.test/api/v1/orders/acme', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': 'industrial-secret' },
      body: JSON.stringify({ qty: -5 })
    }));
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toMatchObject({
      status: 422,
      code: 'VX_VALIDATION_FAILED'
    });

    // 3. Successful DI + Pipe + Interceptor execution -> 201 Created
    const created = await app.handle(new Request('https://vx.test/api/v1/orders/acme', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': 'industrial-secret' },
      body: JSON.stringify({ qty: 4 })
    }));
    expect(created.status).toBe(201);
    expect(created.headers.get('x-intercepted-by')).toBeTruthy();
    expect(await created.json()).toEqual({ tenant: 'ACME', total: 100 });
  });

  it('provides industrial resilience primitives: circuit breaker, retry, bulkhead, and health checks', async () => {
    let attempts = 0;
    const retried = await withRetry(async (attempt) => {
      attempts = attempt;
      if (attempt < 2) throw new Error('transient failure');
      return 'recovered';
    }, { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5 });
    expect(retried).toBe('recovered');
    expect(attempts).toBe(2);

    const breaker = createCircuitBreaker({ id: 'payment.gateway', failureThreshold: 2, resetTimeoutMs: 5_000 });
    await expect(breaker.execute(async () => { throw new Error('down'); })).rejects.toThrow('down');
    await expect(breaker.execute(async () => { throw new Error('down'); })).rejects.toThrow('down');
    expect(breaker.state()).toBe('open');
    await expect(breaker.execute(async () => 'ok')).rejects.toBeInstanceOf(ProblemException);

    const bulkhead = createBulkhead({ id: 'worker.pool', maxConcurrent: 1, maxQueue: 0 });
    let release!: () => void;
    const running = bulkhead.execute(() => new Promise<string>((resolve) => { release = () => resolve('done'); }));
    await expect(bulkhead.execute(async () => 'overflow')).rejects.toBeInstanceOf(ProblemException);
    release();
    expect(await running).toBe('done');

    const healthHandler = createHealthCheckHandler([
      { name: 'db', check: () => ({ ok: true, detail: 'connected' }) }
    ]);
    const platform = createServerPlatform(healthHandler);
    const healthRes = await platform.handle(new Request('https://vx.test/health'));
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({ status: 'up' });
  });
});
