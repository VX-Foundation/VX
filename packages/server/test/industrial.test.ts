import { createHmac } from 'node:crypto';
import { schema as vxSchema } from '@vx-foundation/forms';
import { describe, expect, it } from 'vitest';
import {
  ApiClientError,
  createApiClient,
  createApiKeyGuard,
  createBearerAuthGuard,
  createCursorPaginatedResult,
  createEventBus,
  createJobQueue,
  createPaginatedResult,
  createPaginationQuerySchema,
  createRolesGuard,
  createServerApplication,
  createSSEStream,
  createToken,
  createTransactionManager,
  createTypeOrmTransactionDriver,
  decodeCursor,
  defineController,
  defineDatabaseClient,
  defineDatabaseService,
  defineEndpoint,
  defineEvent,
  defineJob,
  defineModule,
  defineOpenApiConfig,
  defineRepositoryService,
  defineRoute,
  defineService,
  encodeCursor,
  generateOpenApiDocument,
  hashPassword,
  invalidateRenderCache,
  json,
  normalizeOffsetPagination,
  resolveService,
  signJwt,
  useService,
  verifyJwt,
  verifyPassword,
  verifyWebhookSignature,
  type StandardSchemaV1,
  type TypeOrmDataSourceLike,
  type TypeOrmRepositoryLike,
  type ZodSchemaLike,
} from '../src/index.js';

describe('@vx-foundation/server VX-native industrial backend architecture', () => {
  it('unifies @vx-foundation/forms schemas, Standard Schema v1, Zod, JSON Schema, defineEndpoint, and OpenAPI 3.1', async () => {
    const CreateInvoiceVxSchema = vxSchema.object({
      customerEmail: vxSchema.email(),
      amountCents: vxSchema.integer().min(100),
      currency: vxSchema.string().min(3).max(3),
    });

    const zodParamsSchema: ZodSchemaLike<{ orgId: string }> = {
      parse(data: unknown) {
        const res = this.safeParse!(data);
        if (!res.success) throw new Error('Invalid');
        return res.data;
      },
      safeParse(data: unknown) {
        const obj = (data ?? {}) as Record<string, unknown>;
        if (typeof obj['orgId'] === 'string' && obj['orgId'].length >= 3) {
          return { success: true as const, data: { orgId: obj['orgId'] } };
        }
        return {
          success: false as const,
          error: {
            issues: [{ path: ['orgId'], message: 'orgId must be at least 3 characters', code: 'too_small' }],
          },
        };
      },
      toJSONSchema() {
        return {
          type: 'object',
          required: ['orgId'],
          properties: { orgId: { type: 'string', minLength: 3 } },
        };
      },
    };

    const PaginationSchema = createPaginationQuerySchema({ defaultLimit: 10, maxLimit: 50 });

    const HealthEndpoint = defineEndpoint({
      id: 'billing.health',
      methods: ['GET'],
      path: '/api/billing/health',
      tags: ['Invoices'],
      summary: 'Check billing subsystem status',
      handler: () => ({ status: 'healthy' }),
    });

    const InvoiceController = defineController({
      prefix: '/api/invoices',
      tags: ['Invoices'],
      routes: [
        defineRoute({
          method: 'POST',
          path: '/:orgId',
          summary: 'Create an organization invoice',
          params: zodParamsSchema,
          query: PaginationSchema,
          body: CreateInvoiceVxSchema,
          handler: async ({ params, query, body }) =>
            json(
              {
                orgId: params.orgId,
                page: query.page ?? 1,
                customerEmail: body.customerEmail,
                amountCents: body.amountCents,
              },
              { status: 201 },
            ),
        }),
      ],
    });

    const openApiConfig = defineOpenApiConfig({
      title: 'VX Billing API',
      description: 'Enterprise Billing & Invoicing Platform',
      version: '2.1.0',
      tags: [{ name: 'Invoices', description: 'Invoice lifecycle endpoints' }],
      servers: [{ url: 'https://api.vx.local', description: 'Production' }],
      endpoints: [HealthEndpoint],
    });

    const AppModule = defineModule({
      name: 'InvoiceAppModule',
      controllers: [InvoiceController],
    });

    const app = createServerApplication({
      routes: [],
      endpoints: [
        {
          id: 'billing.health',
          path: '/api/billing/health',
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'billing' },
            { kind: 'static', value: 'health' },
          ],
          score: 300,
          methods: ['GET'],
          load: async () => ({ GET: HealthEndpoint.GET }),
        },
      ],
      module: AppModule,
      openapi: openApiConfig,
    });

    const validRes = await app.handle(
      new Request('http://vx.local/api/invoices/acme?page=2&limit=15', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customerEmail: 'billing@acme.io',
          amountCents: 4500,
          currency: 'BRL',
        }),
      }),
    );
    expect(validRes.status).toBe(201);
    expect(await validRes.json()).toEqual({
      orgId: 'acme',
      page: 2,
      customerEmail: 'billing@acme.io',
      amountCents: 4500,
    });

    const invalidRes = await app.handle(
      new Request('http://vx.local/api/invoices/acme', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customerEmail: 'not-an-email',
          amountCents: 10,
          currency: 'TOOLONG',
        }),
      }),
    );
    expect(invalidRes.status).toBe(422);
    expect(invalidRes.headers.get('content-type')).toContain('application/problem+json');
    const problem = (await invalidRes.json()) as { code: string; errors: Array<{ path: string }> };
    expect(problem.code).toBe('VX_VALIDATION_FAILED');
    expect(problem.errors.map((e) => e.path)).toEqual([
      'customerEmail',
      'amountCents',
      'currency',
    ]);

    const endpointRes = await app.handle(new Request('http://vx.local/api/billing/health'));
    expect(endpointRes.status).toBe(200);
    expect(await endpointRes.json()).toEqual({ status: 'healthy' });

    const openApiRes = await app.handle(new Request('http://vx.local/api/openapi.json'));
    expect(openApiRes.status).toBe(200);
    const spec = (await openApiRes.json()) as {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, Record<string, { summary: string }>>;
    };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('VX Billing API');
    expect(spec.paths['/api/invoices/{orgId}']?.post?.summary).toBe('Create an organization invoice');
    expect(spec.paths['/api/billing/health']?.get?.summary).toBe('Check billing subsystem status');

    const docsHtmlRes = await app.handle(new Request('http://vx.local/api/docs'));
    expect(docsHtmlRes.status).toBe(200);
    const html = await docsHtmlRes.text();
    expect(html).toContain('SwaggerUIBundle');
    expect(html).toContain('VX Billing API');

    const builtDoc = generateOpenApiDocument(app, openApiConfig);
    expect(builtDoc.tags?.[0]?.name).toBe('Invoices');
  });

  it('connects ServiceContainer, defineDatabaseClient, defineRepositoryService, loader.ts, .vx pages, endpoint.ts, and Render Fabric cache invalidation after commit', async () => {
    interface OrderRecord {
      id: string;
      item: string;
    }

    let dsInitialized = false;
    let dsDestroyed = false;
    const ordersStore = new Map<string, OrderRecord>([
      ['ord_1', { id: 'ord_1', item: 'Server Rack' }],
    ]);

    const fakeOrderRepository: TypeOrmRepositoryLike<OrderRecord> = {
      async find() {
        return [...ordersStore.values()];
      },
      async save<T extends Partial<OrderRecord>>(entity: T) {
        const saved = { id: entity.id ?? `ord_${ordersStore.size + 1}`, item: entity.item ?? '' } as T & OrderRecord;
        ordersStore.set(saved.id, saved);
        return saved;
      },
    };

    const txEvents: string[] = [];
    const fakeDataSource: TypeOrmDataSourceLike = {
      get isInitialized() {
        return dsInitialized;
      },
      async initialize() {
        dsInitialized = true;
        return this;
      },
      async destroy() {
        dsDestroyed = true;
      },
      getRepository() {
        return fakeOrderRepository as TypeOrmRepositoryLike<any>;
      },
      createQueryRunner() {
        return {
          manager: {
            getRepository() {
              return fakeOrderRepository as TypeOrmRepositoryLike<any>;
            },
          },
          async connect() {
            txEvents.push('connect');
          },
          async startTransaction() {
            txEvents.push('begin');
          },
          async commitTransaction() {
            txEvents.push('commit');
          },
          async rollbackTransaction() {
            txEvents.push('rollback');
          },
          async release() {
            txEvents.push('release');
          },
        };
      },
    };

    const DataSourceService = defineDatabaseClient({
      id: 'orders.datasource',
      client: fakeDataSource,
    });

    const TxManagerService = defineDatabaseService({
      id: 'orders.tx',
      driver: createTypeOrmTransactionDriver(fakeDataSource),
    });

    const OrderRepositoryService = defineRepositoryService<OrderRecord>({
      id: 'orders.repository',
      entity: 'Order',
      dataSource: DataSourceService,
      transactionManager: TxManagerService,
    });

    const RequestTraceService = defineService({
      id: 'request.trace',
      scope: 'request',
      factory: () => ({ traceId: `trace_${Math.random().toString(36).slice(2, 8)}` }),
    });

    const OrderDomainService = defineService({
      id: 'orders.domain',
      scope: 'request',
      inject: [OrderRepositoryService, TxManagerService, RequestTraceService] as const,
      factory: ({ deps: [repo, txManager, trace] }) => ({
        traceId: trace.traceId,
        async listOrders() {
          return repo.find!();
        },
        async createOrderTransactional(item: string, shouldFail = false) {
          return txManager.transaction(async (tx) => {
            const created = await repo.save!({ item });
            tx.invalidateAfterCommit({ tags: ['orders'] });
            if (shouldFail) {
              ordersStore.delete(created.id);
              throw new Error('Simulated payment gateway failure');
            }
            return created;
          });
        },
      }),
    });

    const CreateOrderSchema: StandardSchemaV1<{ item: string; fail?: boolean }> = {
      '~standard': {
        version: 1,
        vendor: 'valibot-compatible',
        validate(value: unknown) {
          const record = (value ?? {}) as Record<string, unknown>;
          if (typeof record['item'] === 'string' && record['item'].trim().length >= 2) {
            return {
              value: {
                item: record['item'].trim(),
                ...(typeof record['fail'] === 'boolean' ? { fail: record['fail'] } : {}),
              },
            };
          }
          return {
            issues: [{ path: ['item'], message: 'Item name is required' }],
          };
        },
      },
    };

    const OrdersEndpoint = defineEndpoint({
      id: 'orders.endpoint',
      methods: ['POST'],
      body: CreateOrderSchema,
      inject: [OrderDomainService] as const,
      async handler({ body, deps: [orders] }) {
        const created = await orders.createOrderTransactional(body.item, body.fail === true);
        return json(created, { status: 201 });
      },
    });

    let pageRenderCount = 0;

    const AppModule = defineModule({
      id: 'OrdersAppModule',
      providers: [
        DataSourceService,
        TxManagerService,
        OrderRepositoryService,
        RequestTraceService,
        OrderDomainService,
      ],
    });

    const app = createServerApplication({
      module: AppModule,
      routes: [
        {
          id: 'orders.page',
          path: '/orders',
          segments: [{ kind: 'static', value: 'orders' }],
          score: 100,
          layoutPaths: [],
          middlewarePaths: [],
          pagePath: 'src/pages/orders.vx',
          policy: {
            render: 'ssr',
            hydration: 'none',
            streaming: 'buffer',
            metadata: { title: 'Orders' },
            cache: {
              strategy: 'static',
              scope: 'public',
              freshSeconds: 300,
              staleSeconds: 600,
              tags: ['orders'],
              vary: [],
            },
          },
          loadLayouts: [],
          loadMiddleware: [],
          loadLoaders: [
            async () => ({
              async load() {
                // Resolve request-scoped services directly inside VX loader.ts!
                const domain = await resolveService(OrderDomainService);
                const trace = await useService(RequestTraceService);
                expect(domain.traceId).toBe(trace.traceId);
                return { orders: await domain.listOrders(), traceId: trace.traceId };
              },
            }),
          ],
          loadPage: async () => ({
            renderComponent(props: { data: { orders: OrderRecord[]; traceId: string } }) {
              pageRenderCount += 1;
              const items = props.data.orders.map((o) => o.item).join(', ');
              return `<main data-renders="${pageRenderCount}">Orders: ${items}</main>`;
            },
          }),
        },
      ],
      endpoints: [
        {
          id: 'orders.api',
          path: '/api/orders',
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'orders' },
          ],
          score: 200,
          methods: ['POST'],
          load: async () => ({ POST: OrdersEndpoint.POST }),
        },
      ],
    });

    // 1. First GET /orders -> renders SSR page and caches it under tag 'orders'
    const firstPageRes = await app.handle(new Request('http://vx.local/orders'));
    expect(firstPageRes.status).toBe(200);
    expect(dsInitialized).toBe(true);
    expect(pageRenderCount).toBe(1);
    expect(await firstPageRes.text()).toContain('Orders: Server Rack');

    // 2. Second GET /orders -> served from Render Fabric cache (pageRenderCount stays 1)
    const cachedPageRes = await app.handle(new Request('http://vx.local/orders'));
    expect(cachedPageRes.status).toBe(200);
    expect(pageRenderCount).toBe(1);

    // 3. Failed transaction rolls back -> Render Fabric cache is NOT invalidated!
    const failedPostRes = await app.handle(
      new Request('http://vx.local/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ item: 'Rollback Item', fail: true }),
      }),
    );
    expect(failedPostRes.status).toBe(500);
    expect(txEvents).toEqual(['connect', 'begin', 'rollback', 'release']);

    const stillCachedRes = await app.handle(new Request('http://vx.local/orders'));
    expect(stillCachedRes.status).toBe(200);
    expect(pageRenderCount).toBe(1);

    // 4. Successful transaction commits -> tx.invalidateAfterCommit({ tags: ['orders'] }) invalidates Render Fabric cache!
    const committedPostRes = await app.handle(
      new Request('http://vx.local/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ item: 'Fiber Switch' }),
      }),
    );
    expect(committedPostRes.status).toBe(201);

    // 5. Next GET /orders -> re-renders fresh SSR page with updated database state!
    const freshPageRes = await app.handle(new Request('http://vx.local/orders'));
    expect(freshPageRes.status).toBe(200);
    expect(pageRenderCount).toBe(2);
    expect(await freshPageRes.text()).toContain('Orders: Server Rack, Fiber Switch');

    await app.shutdown?.();
    expect(dsDestroyed).toBe(true);
  });

  it('supports JWT signing/verification with key rotation, scrypt password hashing, guards, and HMAC webhooks', async () => {
    const passwordHash = await hashPassword('S3cureP@ssw0rd!');
    expect(passwordHash.startsWith('$vx-scrypt$')).toBe(true);
    expect(await verifyPassword('S3cureP@ssw0rd!', passwordHash)).toBe(true);
    expect(await verifyPassword('WrongPassword', passwordHash)).toBe(false);

    const secrets = {
      'key-2026-q4': 'super-secret-signing-key-2026-q4-industrial',
      'key-2026-q3': 'old-secret-signing-key-2026-q3-industrial',
    };

    const token = signJwt(
      { sub: 'usr_99', roles: ['admin', 'finance'] },
      secrets['key-2026-q4'],
      {
        keyId: 'key-2026-q4',
        issuer: 'vx-auth',
        audience: 'vx-api',
        expiresInSeconds: 300,
      },
    );

    const verified = await verifyJwt<{ sub: string; roles: string[] }>(token, {
      secret: secrets,
      issuer: 'vx-auth',
      audience: 'vx-api',
    });
    expect(verified.sub).toBe('usr_99');
    expect(verified.roles).toEqual(['admin', 'finance']);

    const AdminController = defineController({
      prefix: '/api/admin',
      guards: [
        createBearerAuthGuard({ secret: secrets, issuer: 'vx-auth', audience: 'vx-api' }),
        createRolesGuard(['admin']),
      ],
      routes: [
        {
          method: 'GET',
          path: '/audit',
          handler: async ({ locals }) => {
            const user = (locals as { user?: { sub: string } }).user;
            return json({ ok: true, actor: user?.sub });
          },
        },
        {
          method: 'POST',
          path: '/webhook',
          guards: [
            createApiKeyGuard({
              keys: ['vx_live_key_123'],
            }),
          ],
          handler: async () => json({ received: true }),
        },
      ],
    });

    const app = createServerApplication({
      routes: [],
      endpoints: [],
      module: defineModule({
        name: 'AuthModule',
        controllers: [AdminController],
      }),
    });

    const unauthRes = await app.handle(new Request('http://vx.local/api/admin/audit'));
    expect(unauthRes.status).toBe(401);

    const viewerToken = signJwt({ sub: 'usr_viewer', roles: ['viewer'] }, secrets['key-2026-q4'], {
      keyId: 'key-2026-q4',
      issuer: 'vx-auth',
      audience: 'vx-api',
    });
    const forbiddenRes = await app.handle(
      new Request('http://vx.local/api/admin/audit', {
        headers: { authorization: `Bearer ${viewerToken}` },
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    const authorizedRes = await app.handle(
      new Request('http://vx.local/api/admin/audit', {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
    expect(authorizedRes.status).toBe(200);
    expect(await authorizedRes.json()).toEqual({ ok: true, actor: 'usr_99' });

    const webhookBody = JSON.stringify({ event: 'invoice.paid', id: 'evt_1' });
    const webhookSecret = 'whsec_industrial_secret_key_2026';
    const sig = createHmac('sha256', webhookSecret).update(webhookBody).digest('hex');
    expect(
      verifyWebhookSignature({
        payload: webhookBody,
        signatureHeader: `sha256=${sig}`,
        secret: webhookSecret,
      }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({
        payload: webhookBody,
        signatureHeader: 'sha256=deadbeef',
        secret: webhookSecret,
      }),
    ).toBe(false);
  });

  it('propagates Unit-of-Work transactions across async calls and supports offset & cursor pagination', async () => {
    const events: string[] = [];
    const txManager = createTransactionManager<{ id: string }>({
      async begin() {
        const id = `tx_${events.length + 1}`;
        events.push(`begin:${id}`);
        return { id };
      },
      async commit(conn) {
        events.push(`commit:${conn.id}`);
      },
      async rollback(conn) {
        events.push(`rollback:${conn.id}`);
      },
    });

    const result = await txManager.transaction(async (outerCtx) => {
      expect(txManager.current()?.connection.id).toBe(outerCtx.connection.id);
      outerCtx.onCommit(() => {
        events.push('hook:afterCommit');
      });
      await txManager.transaction(async (innerCtx) => {
        expect(innerCtx.depth).toBe(2);
        events.push(`work:inner:${innerCtx.connection.id}`);
      });
      return 'committed-ok';
    });

    expect(result).toBe('committed-ok');
    expect(events).toEqual([
      'begin:tx_1',
      'work:inner:tx_1',
      'commit:tx_1',
      'hook:afterCommit',
    ]);

    const offsetMeta = normalizeOffsetPagination({ page: 2, limit: 25 });
    expect(offsetMeta).toEqual({ page: 2, limit: 25, offset: 25 });
    const pageResult = createPaginatedResult(['a', 'b'], 52, offsetMeta);
    expect(pageResult.data).toEqual(['a', 'b']);
    expect(pageResult.meta).toEqual({
      total: 52,
      page: 2,
      limit: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });

    const cursor = encodeCursor({ createdAt: '2026-10-17T00:00:00Z', id: 'ord_10' });
    expect(decodeCursor<{ id: string }>(cursor)?.id).toBe('ord_10');
    const cursorPage = createCursorPaginatedResult(
      [{ id: 'ord_1' }, { id: 'ord_2' }, { id: 'ord_3' }],
      2,
      (item) => ({ id: item.id }),
    );
    expect(cursorPage.data).toHaveLength(2);
    expect(cursorPage.meta.hasNextPage).toBe(true);
    expect(cursorPage.meta.nextCursor).toBeTruthy();
  });

  it('dispatches domain events with Render Fabric invalidation, processes background jobs with retries/dead-letters, and streams SSE', async () => {
    const OrderCreated = defineEvent<{ orderId: string; total: number }>('order.created', {
      invalidateTags: (payload) => ['orders', `order:${payload.orderId}`],
    });
    const bus = createEventBus();
    const received: string[] = [];

    bus.on(OrderCreated, async (payload) => {
      received.push(`${payload.orderId}:${payload.total}`);
    });

    await bus.emit(OrderCreated, { orderId: 'ord_500', total: 199 });
    expect(received).toEqual(['ord_500:199']);

    let attempts = 0;
    const FlakySyncJob = defineJob<{ accountId: string }>({
      name: 'account.sync',
      retry: { maxAttempts: 2, baseDelayMs: 5 },
      async handler(payload) {
        attempts += 1;
        if (attempts < 2) {
          throw new Error(`Temporary failure for ${payload.accountId}`);
        }
      },
    });

    const AlwaysFailsJob = defineJob<{ id: string }>({
      name: 'always.fails',
      retry: { maxAttempts: 2, baseDelayMs: 5 },
      async handler() {
        throw new Error('Permanent downstream outage');
      },
    });

    const queue = createJobQueue({ concurrency: 2 });
    queue.enqueue(FlakySyncJob, { accountId: 'acc_1' });
    queue.enqueue(AlwaysFailsJob, { id: 'dead_1' });
    await queue.drain();

    expect(attempts).toBe(2);
    expect(queue.deadLetters()).toHaveLength(1);
    expect(queue.deadLetters()[0]?.jobName).toBe('always.fails');

    const sseResponse = createSSEStream((sse) => {
      sse.send({ id: '1', event: 'order.updated', data: { status: 'shipped' } });
      sse.close();
    });
    const sseText = await sseResponse.text();
    expect(sseResponse.headers.get('content-type')).toContain('text/event-stream');
    expect(sseText).toContain('id: 1');
    expect(sseText).toContain('event: order.updated');
    expect(sseText).toContain('data: {"status":"shipped"}');
  });

  it('calls modular controllers end-to-end using the typed API client and triggers Render Fabric invalidation', async () => {
    const ProjectServiceToken = createToken<{ getById(id: string): { id: string; title: string } }>('project.service');
    const ProjectService = defineService({
      token: ProjectServiceToken,
      factory: () => ({
        getById: (id: string) => ({ id, title: `Project ${id}` }),
      }),
    });

    const ProjectController = defineController({
      prefix: '/api/projects',
      routes: [
        defineRoute({
          method: 'GET',
          path: '/:id',
          inject: [ProjectServiceToken] as const,
          params: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', minLength: 2 },
            },
          },
          handler: async ({ params, deps: [projects] }) => {
            await invalidateRenderCache({ tags: [`project:${(params as { id: string }).id}`] });
            return json(projects.getById((params as { id: string }).id));
          },
        }),
      ],
    });

    const app = createServerApplication({
      routes: [],
      endpoints: [],
      module: defineModule({
        name: 'ProjectModule',
        providers: [ProjectService],
        controllers: [ProjectController],
      }),
    });

    const client = createApiClient({
      baseUrl: 'http://vx.local',
      fetch: (input, init) => app.handle(new Request(input, init)),
      throwOnError: true,
    });

    const res = await client.get<{ id: string; title: string }>('/api/projects/:id', {
      params: { id: 'apollo' },
    });
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ id: 'apollo', title: 'Project apollo' });

    await expect(
      client.get('/api/projects/:id', { params: { id: 'x' } }),
    ).rejects.toBeInstanceOf(ApiClientError);
  });

  it('supports standalone API-only applications without routes and dispatches in-memory requests via locals.__vxDispatchRequest for SSR queries', async () => {
    const StatusSchema = vxSchema
      .object({
        status: vxSchema.string().min(1),
        service: vxSchema.string().min(1),
      })
      .id('StatusPayload');

    const StatusServiceToken = createToken<{ read(): { status: string; service: string } }>('status.service');
    const StatusService = defineService({
      token: StatusServiceToken,
      factory: () => ({
        read: () => ({ status: 'ok', service: 'vx-unified-backend' }),
      }),
    });

    const StatusController = defineController({
      prefix: '/api/status',
      routes: [
        defineRoute({
          method: 'GET',
          path: '/',
          inject: [StatusServiceToken] as const,
          response: StatusSchema,
          handler: ({ deps: [svc] }) => json(svc.read()),
        }),
      ],
    });

    const AppModule = defineModule({
      name: 'AppModule',
      providers: [StatusService],
      controllers: [StatusController],
    });

    // 1. Standalone API-only server (no `routes` passed)
    const apiOnlyApp = createServerApplication({
      module: AppModule,
      openapi: true,
    });
    const apiRes = await apiOnlyApp.createApiClient().get<{ status: string; service: string }>('/api/status');
    expect(apiRes.status).toBe(200);
    expect(apiRes.data).toEqual({ status: 'ok', service: 'vx-unified-backend' });

    // 2. Full-Stack SSR page using `locals.__vxDispatchRequest` (emitted by `query status from "/api/status"`)
    const fullstackApp = createServerApplication({
      module: AppModule,
      routes: [
        {
          id: 'home.page',
          path: '/',
          segments: [],
          score: 100,
          layoutPaths: [],
          middlewarePaths: [],
          pagePath: 'src/pages/page.vx',
          policy: {
            render: 'ssr',
            hydration: 'none',
            streaming: 'buffer',
            metadata: { title: 'Home' },
            cache: { strategy: 'dynamic', scope: 'private', freshSeconds: 0, staleSeconds: 0, tags: [], vary: [] },
          },
          loadLayouts: [],
          loadMiddleware: [],
          loadLoaders: [],
          loadPage: async () => ({
            async renderComponent(_props: unknown, context: { query: (desc: any, input: any) => any; requestURL?: string }) {
              const { optionalServerRequest } = await import('@vx-foundation/runtime/server');
              const queryState = context.query(
                {
                  name: 'status',
                  source: async () => {
                    const reqScope = optionalServerRequest();
                    const dispatch =
                      reqScope?.locals && typeof (reqScope.locals as any).__vxDispatchRequest === 'function'
                        ? (reqScope.locals as any).__vxDispatchRequest
                        : globalThis.fetch;
                    const res = await dispatch(new Request(new URL('/api/status', context.requestURL ?? 'http://vx.local')));
                    return res.json();
                  },
                  input: () => ({}),
                  policy: {},
                },
                {},
              );
              const data = await queryState.pending;
              return `<main data-service="${data.service}">${data.status}</main>`;
            },
          }),
        },
      ],
    });

    const pageRes = await fullstackApp.render('/');
    expect(pageRes.status).toBe(200);
    const html = await pageRes.text();
    expect(html).toContain('data-service="vx-unified-backend"');
    expect(html).toContain('>ok</main>');
  });
});
