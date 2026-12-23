import { generateKeyPairSync } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createApiKeyGuard,
  createBearerAuthGuard,
  createCallbackTransactionDriver,
  createCronScheduler,
  createCsrfGuard,
  createJobQueue,
  createJwksKeyResolver,
  createLocalDiskStorageDriver,
  createMemoryOutboxStore,
  createMemoryRefreshTokenStore,
  createMemoryStorageDriver,
  createMetricsRegistry,
  createPolicyGuard,
  createRateLimitGuard,
  createRateLimitInterceptor,
  createRequirePermissionsGuard,
  createRequireRolesGuard,
  createServerApplication,
  createTenantGuard,
  createTestServerClient,
  createToken,
  createTransactionManager,
  createTransactionalOutbox,
  createUploadPipe,
  currentTenant,
  defineController,
  defineEndpoint,
  defineHealthIndicator,
  defineJob,
  defineModule,
  definePermissionPolicy,
  defineRoute,
  defineSchedule,
  defineService,
  evaluateHealthIndicators,
  formatTraceParent,
  generateApiKey,
  issueCsrfToken,
  issueTokenPair,
  json,
  matchesCronExpression,
  parseMultipartUploads,
  parseTraceParent,
  rotateTokenPair,
  schema,
  signCookieValue,
  signJwt,
  unsignCookieValue,
  useApiClient,
  verifyJwt,
  type CompletedSpanRecord,
  type JsonSchemaObject,
} from '../src/index.js';

describe('@vx-foundation/server enterprise phases 1-6', () => {
  it('Phase 1: routes via Radix/Trie with constraints, optional params, wildcards, collision detection, and full OpenAPI 3.1 contracts', async () => {
    const SharedOrderSchema: JsonSchemaObject = {
      $id: 'OrderPayload',
      type: 'object',
      required: ['sku', 'tags'],
      properties: {
        sku: { type: 'string', minLength: 2 },
        tags: { type: 'array', items: { type: 'string' } },
      },
    };

    const OrderResponseSchema: JsonSchemaObject = {
      title: 'OrderCreatedResponse',
      type: 'object',
      required: ['id', 'sku'],
      properties: {
        id: { type: 'integer' },
        sku: { type: 'string' },
      },
    };

    const CatalogController = defineController({
      prefix: '/api/catalog',
      tags: ['Catalog'],
      routes: [
        defineRoute({
          method: 'GET',
          path: '/items/featured',
          summary: 'Static route beats constrained/dynamic routes',
          handler: () => json({ matched: 'static-featured' }),
        }),
        defineRoute({
          method: 'GET',
          path: '/items/:id(int)',
          summary: 'Fetch item by integer ID',
          query: {
            type: 'object',
            properties: {
              tag: { type: 'array', items: { type: 'string' } },
            },
          },
          headers: {
            type: 'object',
            required: ['x-tenant-id'],
            properties: {
              'x-tenant-id': { type: 'string', minLength: 2 },
            },
          },
          cookies: {
            type: 'object',
            required: ['region'],
            properties: {
              region: { type: 'string' },
            },
          },
          responses: {
            200: { description: 'Item detail', schema: OrderResponseSchema },
            404: { description: 'Item not found' },
          },
          handler: ({ params, query, headers, cookies }) =>
            json({
              matched: 'int-param',
              id: Number(params['id']),
              tags: (query as { tag?: string[] }).tag ?? [],
              tenant: (headers as Record<string, string>)['x-tenant-id'],
              region: (cookies as Record<string, string>)['region'],
            }),
        }),
        defineRoute({
          method: 'GET',
          path: '/items/:slug(slug)',
          summary: 'Fetch item by slug when not an integer',
          handler: ({ params }) => json({ matched: 'slug-param', slug: params['slug'] }),
        }),
        defineRoute({
          method: 'GET',
          path: '/archive/:year?',
          summary: 'Optional parameter route',
          handler: ({ params }) => json({ year: params['year'] ?? 'all' }),
        }),
        defineRoute({
          method: 'GET',
          path: '/files/*filepath',
          summary: 'Wildcard catch-all route',
          handler: ({ params }) => json({ filepath: params['filepath'] }),
        }),
        defineRoute({
          method: 'POST',
          path: '/orders',
          body: SharedOrderSchema,
          response: OrderResponseSchema,
          invalidateTags: (ctx) => ['catalog', `sku:${ctx.body.sku}`],
          invalidateQueries: ['catalog.list'],
          handler: ({ body }) => json({ id: 101, sku: body.sku }, { status: 201 }),
        }),
      ],
    });

    const LegacyPingEndpoint = defineEndpoint({
      id: 'legacy.ping',
      path: '/api/ping',
      methods: ['GET'],
      summary: 'File-based runtime endpoint auto-discovered in OpenAPI',
      response: {
        type: 'object',
        properties: { pong: { type: 'boolean' } },
      },
      handler: () => ({ pong: true }),
    });

    const invalidated: Array<{ tags?: readonly string[]; queries?: readonly string[] }> = [];

    const app = createServerApplication({
      routes: [],
      endpoints: [
        {
          id: 'legacy.ping',
          path: '/api/ping',
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'ping' },
          ],
          score: 200,
          methods: ['GET'],
          load: async () => ({ GET: LegacyPingEndpoint.GET, endpoint: LegacyPingEndpoint }),
        },
      ],
      module: defineModule({
        name: 'CatalogModule',
        controllers: [CatalogController],
      }),
      openapi: {
        title: 'VX Catalog API',
        version: '3.0.0',
      },
      onInvalidate: (payload) => {
        invalidated.push(payload);
      },
    });

    const client = createTestServerClient(app);

    // 1. Static route beats :id(int) and :slug(slug)
    const featured = await client.get<{ matched: string }>('/api/catalog/items/featured');
    expect(featured.data.matched).toBe('static-featured');

    // 2. Integer constraint matches numeric ID, coerces single query param to array, validates headers & cookies
    client.setCookie('region', 'br-south');
    const intItem = await client.get<{
      matched: string;
      id: number;
      tags: string[];
      tenant: string;
      region: string;
    }>('/api/catalog/items/:id(int)', {
      params: { id: 42 },
      query: { tag: 'promo' },
      headers: { 'x-tenant-id': 'acme' },
    });
    expect(intItem.data).toEqual({
      matched: 'int-param',
      id: 42,
      tags: ['promo'],
      tenant: 'acme',
      region: 'br-south',
    });

    // 3. Non-integer falls through to :slug(slug)
    const slugItem = await client.get<{ matched: string; slug: string }>('/api/catalog/items/macbook-pro');
    expect(slugItem.data).toEqual({ matched: 'slug-param', slug: 'macbook-pro' });

    // 4. Optional parameter matches both /archive and /archive/2026
    const archiveAll = await client.get<{ year: string }>('/api/catalog/archive');
    expect(archiveAll.data.year).toBe('all');
    const archive2026 = await client.get<{ year: string }>('/api/catalog/archive/2026');
    expect(archive2026.data.year).toBe('2026');

    // 5. Wildcard route captures nested segments
    const fileRes = await client.get<{ filepath: string }>('/api/catalog/files/*filepath', {
      params: { filepath: 'docs/2026/manual.pdf' },
    });
    expect(fileRes.data.filepath).toBe('docs/2026/manual.pdf');

    // 6. Declarative Render Fabric invalidation on route mutation
    const orderRes = await client.post<{ id: number; sku: string }>('/api/catalog/orders', {
      body: { sku: 'VX-900', tags: ['enterprise'] },
    });
    expect(orderRes.status).toBe(201);
    expect(invalidated).toEqual([
      {
        tags: ['catalog', 'sku:VX-900'],
        queries: ['catalog.list'],
      },
    ]);

    // 7. OpenAPI 3.1 deduplicates named schemas into #/components/schemas/ and auto-discovers runtime endpoints
    const specRes = await client.get<{
      openapi: string;
      components?: { schemas?: Record<string, unknown> };
      paths: Record<string, Record<string, any>>;
    }>('/api/openapi.json');
    expect(specRes.status).toBe(200);
    expect(specRes.data.components?.schemas?.['OrderPayload']).toBeDefined();
    expect(specRes.data.components?.schemas?.['OrderCreatedResponse']).toBeDefined();
    expect(specRes.data.paths['/api/ping']?.['get']?.summary).toBe(
      'File-based runtime endpoint auto-discovered in OpenAPI',
    );
    const itemGetOp = specRes.data.paths['/api/catalog/items/{id}']?.['get'];
    expect(itemGetOp?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'id', in: 'path', required: true }),
        expect.objectContaining({ name: 'x-tenant-id', in: 'header', required: true }),
        expect.objectContaining({ name: 'region', in: 'cookie', required: true }),
      ]),
    );
    expect(itemGetOp?.responses?.['404']?.description).toBe('Item not found');

    // 8. Route collision detection throws at compile time
    expect(() =>
      createServerApplication({
        routes: [],
        module: defineModule({
          name: 'DuplicateModule',
          controllers: [
            defineController({
              prefix: '/api/dup',
              routes: [
                defineRoute({ method: 'GET', path: '/:id(int)', handler: () => json({}) }),
                defineRoute({ method: 'GET', path: '/:userId(int)', handler: () => json({}) }),
              ],
            }),
          ],
        }),
      }),
    ).toThrow(/route collision detected/i);
  });

  it('Phase 2: supports asymmetric JWT (RS256/EdDSA), JWKS key resolution, Refresh Token rotation with reuse detection, unified principal guards, and route rate limiting', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const publicJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'ed-key-1', use: 'sig', alg: 'EdDSA' };

    const jwksResolver = createJwksKeyResolver({
      keys: [publicJwk],
    });

    const edToken = signJwt(
      { sub: 'usr_ed25519', roles: ['editor'], permissions: ['articles:publish'] },
      {
        secret: privateKey,
        algorithm: 'EdDSA',
        keyId: 'ed-key-1',
        issuer: 'https://auth.vx.local',
        expiresInSeconds: 600,
      },
    );

    const verifiedClaims = await verifyJwt(edToken, {
      secret: jwksResolver,
      algorithms: ['EdDSA'],
      issuer: 'https://auth.vx.local',
    });
    expect(verifiedClaims.sub).toBe('usr_ed25519');

    // Refresh token rotation & family reuse detection
    const refreshStore = createMemoryRefreshTokenStore();
    const accessSecret = 'access-secret-key-for-vx-tests-2026';
    const refreshSecret = 'refresh-secret-key-for-vx-tests-2026';

    const pair1 = await issueTokenPair({
      subject: 'usr_rotate',
      claims: { roles: ['admin'] },
      accessSecret,
      refreshSecret,
      store: refreshStore,
    });

    const pair2 = await rotateTokenPair({
      refreshToken: pair1.refreshToken,
      accessSecret,
      refreshSecret,
      store: refreshStore,
    });
    expect(pair2.tokenId).not.toBe(pair1.tokenId);
    expect(pair2.familyId).toBe(pair1.familyId);

    // Reusing pair1.refreshToken after rotation revokes the entire token family!
    await expect(
      rotateTokenPair({
        refreshToken: pair1.refreshToken,
        accessSecret,
        refreshSecret,
        store: refreshStore,
      }),
    ).rejects.toMatchObject({ status: 401 });

    // Even pair2.refreshToken is now revoked because the family was compromised
    await expect(
      rotateTokenPair({
        refreshToken: pair2.refreshToken,
        accessSecret,
        refreshSecret,
        store: refreshStore,
      }),
    ).rejects.toMatchObject({ status: 401 });

    // Unified principal resolution across BearerAuthGuard (with cookie fallback), RequireRoles, RequirePermissions, PolicyGuard, and RateLimitGuard
    const PublishPolicy = definePermissionPolicy('articles.publish', (principal) =>
      Boolean(principal.permissions?.includes('articles:publish')),
    );

    const SecureController = defineController({
      prefix: '/api/articles',
      guards: [
        createBearerAuthGuard({
          secret: jwksResolver,
          algorithms: ['EdDSA'],
          cookieName: 'vx_access',
        }),
        createRequireRolesGuard(['editor']),
        createRequirePermissionsGuard(['articles:publish']),
        createPolicyGuard(PublishPolicy),
        createRateLimitGuard({ limit: 2, windowMs: 60_000, keyPrefix: 'publish' }),
      ],
      interceptors: [createRateLimitInterceptor()],
      routes: [
        defineRoute({
          method: 'POST',
          path: '/publish',
          handler: ({ locals }) => json({ publishedBy: (locals['principal'] as { id: string }).id }),
        }),
      ],
    });

    const client = createTestServerClient(
      defineModule({
        name: 'SecureArticlesModule',
        controllers: [SecureController],
      }),
      { throwOnError: false },
    );

    // Authenticate via HttpOnly cookie fallback
    client.setCookie('vx_access', edToken);

    const res1 = await client.post<{ publishedBy: string }>('/api/articles/publish');
    expect(res1.status).toBe(200);
    expect(res1.data.publishedBy).toBe('usr_ed25519');
    expect(res1.headers.get('ratelimit-remaining')).toBe('1');

    const res2 = await client.post('/api/articles/publish');
    expect(res2.status).toBe(200);
    expect(res2.headers.get('ratelimit-remaining')).toBe('0');

    const res3 = await client.post('/api/articles/publish');
    expect(res3.status).toBe(429);
  });

  it('Phase 3: validates multipart uploads with magic bytes, stores objects safely, and executes delayed/deduped jobs and cron schedules', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const fakePngBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);

    const validForm = new FormData();
    validForm.set('title', 'Architecture Diagram');
    validForm.set('avatar', new File([pngBytes], 'diagram.png', { type: 'image/png' }));

    const parsed = await parseMultipartUploads(validForm, {
      requiredFields: ['title', 'avatar'],
      allowedMimeTypes: ['image/png'],
      allowedExtensions: ['.png'],
      maxFileSizeBytes: 1024,
      verifyMagicBytes: true,
    });
    expect(parsed.fields['title']).toBe('Architecture Diagram');
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]?.sha256).toHaveLength(64);

    // Spoofed MIME type fails magic-byte verification
    const spoofedForm = new FormData();
    spoofedForm.set('avatar', new File([fakePngBytes], 'spoof.png', { type: 'image/png' }));
    await expect(
      parseMultipartUploads(spoofedForm, {
        allowedMimeTypes: ['image/png'],
        verifyMagicBytes: true,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'VX_UPLOAD_VALIDATION_FAILED' });

    // Memory & LocalDisk Storage Drivers + Path Traversal protection
    const memStorage = createMemoryStorageDriver({ publicBaseUrl: 'https://cdn.vx.local' });
    const storedMeta = await memStorage.put('avatars/user-1.png', parsed.files[0]!);
    expect(storedMeta.url).toBe('https://cdn.vx.local/avatars/user-1.png');
    expect(await memStorage.exists('avatars/user-1.png')).toBe(true);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vx-storage-test-'));
    try {
      const diskStorage = createLocalDiskStorageDriver({ rootDir: tmpDir });
      await diskStorage.put('uploads/diagram.png', parsed.files[0]!);
      const loaded = await diskStorage.get('uploads/diagram.png');
      expect(loaded?.bytes).toEqual(pngBytes);
      await expect(diskStorage.put('../outside.txt', pngBytes)).rejects.toThrow(/Invalid storage key/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }

    // UploadPipe inside a Controller route
    const UploadController = defineController({
      prefix: '/api/uploads',
      routes: [
        defineRoute({
          method: 'POST',
          path: '/avatar',
          pipes: [
            createUploadPipe({
              allowedMimeTypes: ['image/png'],
              verifyMagicBytes: true,
            }),
          ],
          handler: ({ body }) => {
            const multipart = body as Awaited<ReturnType<typeof parseMultipartUploads>>;
            return json({ fileCount: multipart.files.length, sha256: multipart.files[0]?.sha256 });
          },
        }),
      ],
    });

    const uploadClient = createTestServerClient(
      defineModule({ name: 'UploadModule', controllers: [UploadController] }),
    );
    const uploadRes = await uploadClient.post<{ fileCount: number; sha256: string }>('/api/uploads/avatar', {
      body: validForm,
    });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.data.fileCount).toBe(1);

    // Delayed & Deduplicated Background Jobs + Render Fabric Invalidation
    const executedJobs: string[] = [];
    const jobInvalidations: unknown[] = [];

    const ReindexJob = defineJob<{ tenantId: string }>({
      name: 'search.reindex',
      invalidateTags: (payload) => [`search:${payload.tenantId}`],
      invalidateQueries: ['search.results'],
      async handler(payload) {
        executedJobs.push(payload.tenantId);
      },
    });

    const queue = createJobQueue({
      concurrency: 2,
      onInvalidate: (inv) => {
        jobInvalidations.push(inv);
      },
    });

    const id1 = queue.enqueue(ReindexJob, { tenantId: 'acme' }, { dedupeKey: 'reindex:acme', delayMs: 15 });
    const id2 = queue.enqueue(ReindexJob, { tenantId: 'acme' }, { dedupeKey: 'reindex:acme', delayMs: 15 });
    expect(id1).toBe(id2);

    await queue.drain();
    expect(executedJobs).toEqual(['acme']);
    expect(jobInvalidations).toEqual([
      {
        tags: ['search:acme'],
        queries: ['search.results'],
      },
    ]);

    // Cron Scheduler
    expect(matchesCronExpression('*/15 9-17 * * 1-5', new Date('2026-10-19T09:30:00Z'))).toBe(true);
    expect(matchesCronExpression('*/15 9-17 * * 1-5', new Date('2026-10-19T09:31:00Z'))).toBe(false);

    let cronRuns = 0;
    const CleanupSchedule = defineSchedule({
      name: 'session.cleanup',
      cron: '0 3 * * *',
      handler: () => {
        cronRuns += 1;
      },
    });
    const scheduler = createCronScheduler({
      schedules: [CleanupSchedule],
    });
    const matched = await scheduler.tick(new Date('2026-10-19T03:00:00Z'));
    expect(matched).toEqual(['session.cleanup']);
    expect(cronRuns).toBe(1);
  });

  it('Phase 4: supports nested savepoints, callback-scoped ORM transactions (Prisma/Drizzle/Kysely), and Transactional Outbox', async () => {
    const sqlLog: string[] = [];
    const txManager = createTransactionManager<{ id: string }>({
      async begin() {
        sqlLog.push('BEGIN');
        return { id: 'conn_1' };
      },
      async commit() {
        sqlLog.push('COMMIT');
      },
      async rollback() {
        sqlLog.push('ROLLBACK');
      },
      async savepoint(_conn, name) {
        sqlLog.push(`SAVEPOINT ${name}`);
      },
      async releaseSavepoint(_conn, name) {
        sqlLog.push(`RELEASE SAVEPOINT ${name}`);
      },
      async rollbackToSavepoint(_conn, name) {
        sqlLog.push(`ROLLBACK TO SAVEPOINT ${name}`);
      },
    });

    await txManager.transaction(async () => {
      sqlLog.push('INSERT order');
      // Nested transaction that fails is isolated via SAVEPOINT without aborting outer transaction!
      await expect(
        txManager.transaction(async () => {
          sqlLog.push('INSERT optional_audit_fail');
          throw new Error('Audit subsystem unavailable');
        }),
      ).rejects.toThrow('Audit subsystem unavailable');
      sqlLog.push('UPDATE inventory');
    });

    expect(sqlLog).toHaveLength(7);
    expect(sqlLog[0]).toBe('BEGIN');
    expect(sqlLog[1]).toBe('INSERT order');
    expect(sqlLog[2]).toMatch(/^SAVEPOINT vx_sp_2_/);
    expect(sqlLog[3]).toBe('INSERT optional_audit_fail');
    expect(sqlLog[4]).toMatch(/^ROLLBACK TO SAVEPOINT vx_sp_2_/);
    expect(sqlLog[5]).toBe('UPDATE inventory');
    expect(sqlLog[6]).toBe('COMMIT');

    // Callback-scoped ORM driver (e.g. Prisma $transaction / Drizzle db.transaction)
    const ormLog: string[] = [];
    const callbackTxManager = createTransactionManager<{ txId: string }>(
      createCallbackTransactionDriver(async (fn, options) => {
        ormLog.push(`prisma:start:${options.isolationLevel ?? 'default'}`);
        try {
          const res = await fn({ txId: 'prisma_tx_1' });
          ormLog.push('prisma:commit');
          return res;
        } catch (err) {
          ormLog.push('prisma:rollback');
          throw err;
        }
      }),
    );

    const callbackResult = await callbackTxManager.transaction(
      async (ctx) => {
        expect(ctx.connection.txId).toBe('prisma_tx_1');
        return 'ok';
      },
      { isolationLevel: 'serializable' },
    );
    expect(callbackResult).toBe('ok');
    expect(ormLog).toEqual(['prisma:start:serializable', 'prisma:commit']);

    // Transactional Outbox: messages enqueued inside a rolled-back transaction are never dispatched
    const outboxStore = createMemoryOutboxStore<{ id: string }>();
    const dispatchedTopics: string[] = [];
    const outboxInvalidations: unknown[] = [];

    const outbox = createTransactionalOutbox({
      store: outboxStore,
      transactionManager: txManager,
      dispatch: (record) => {
        dispatchedTopics.push(record.topic);
      },
      onInvalidate: (inv) => {
        outboxInvalidations.push(inv);
      },
    });

    await txManager.transaction(async (tx) => {
      await outbox.enqueue(
        {
          topic: 'invoice.paid',
          payload: { invoiceId: 'inv_1' },
          invalidateTags: ['invoices'],
        },
        tx,
      );
      expect(dispatchedTopics).toEqual([]);
    });

    // Dispatched automatically via tx.onCommit hook!
    expect(dispatchedTopics).toEqual(['invoice.paid']);
    expect(outboxInvalidations).toEqual([{ tags: ['invoices'] }]);
  });

  it('Phase 5: propagates W3C TraceContext, exports hierarchical spans, serves /livez and /readyz health probes, and formats Prometheus metrics', async () => {
    const incomingTraceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const incomingSpanId = '00f067aa0ba902b7';
    const incomingHeader = formatTraceParent(incomingTraceId, incomingSpanId, true);

    const parsed = parseTraceParent(incomingHeader);
    expect(parsed).toMatchObject({
      version: '00',
      traceId: incomingTraceId,
      parentSpanId: incomingSpanId,
      sampled: true,
    });

    const recordedSpans: CompletedSpanRecord[] = [];
    let dbHealthy = true;

    const DbIndicator = defineHealthIndicator({
      name: 'postgres',
      critical: true,
      check: () => ({ status: dbHealthy ? 'up' : 'down' }),
    });

    const CacheIndicator = defineHealthIndicator({
      name: 'redis',
      critical: false,
      check: () => ({ status: 'degraded', details: { evictionRate: 'high' } }),
    });

    const report = await evaluateHealthIndicators([DbIndicator, CacheIndicator]);
    expect(report.status).toBe('degraded');

    const TelemetryController = defineController({
      prefix: '/api/telemetry',
      routes: [
        defineRoute({
          method: 'GET',
          path: '/work',
          handler: async ({ trace }) => {
            const childSpan = trace.startSpan('db.query', { 'db.system': 'postgresql' });
            childSpan.end('ok');
            return json({ traceId: trace.traceId });
          },
        }),
      ],
    });

    const app = createServerApplication({
      routes: [],
      module: defineModule({
        name: 'TelemetryModule',
        controllers: [TelemetryController],
      }),
      platform: {
        onSpan: (span) => recordedSpans.push(span),
        healthChecks: {
          indicators: [DbIndicator, CacheIndicator],
        },
      },
    });

    const client = createTestServerClient(app, { throwOnError: false });

    const traceRes = await client.get<{ traceId: string }>('/api/telemetry/work', {
      headers: { traceparent: incomingHeader },
    });
    expect(traceRes.status).toBe(200);
    expect(traceRes.data.traceId).toBe(incomingTraceId);
    expect(traceRes.headers.get('traceparent')).toMatch(new RegExp(`^00-${incomingTraceId}-[0-9a-f]{16}-01$`));

    expect(recordedSpans.map((s) => s.name)).toEqual(['db.query', 'vx.server.request']);
    const rootSpan = recordedSpans.find((s) => s.name === 'vx.server.request')!;
    const childSpan = recordedSpans.find((s) => s.name === 'db.query')!;
    expect(rootSpan.parentSpanId).toBe(incomingSpanId);
    expect(childSpan.parentSpanId).toBe(rootSpan.spanId);

    // Health probes
    const liveRes = await client.get<{ status: string }>('/livez');
    expect(liveRes.status).toBe(200);
    expect(liveRes.data.status).toBe('ok');

    const readyDegradedRes = await client.get<{ status: string }>('/readyz');
    expect(readyDegradedRes.status).toBe(200);
    expect(readyDegradedRes.data.status).toBe('degraded');

    dbHealthy = false;
    const readyDownRes = await client.get<{ status: string }>('/readyz');
    expect(readyDownRes.status).toBe(503);
    expect(readyDownRes.data.status).toBe('unavailable');

    // Metrics registry
    const metrics = createMetricsRegistry();
    metrics.incrementCounter('vx_http_requests_total', { method: 'GET', status: 200 }, 3);
    metrics.setGauge('vx_active_connections', 12);
    metrics.observeHistogram('vx_http_duration_ms', 18, { route: '/api/telemetry/work' }, [10, 50, 100]);

    const promText = metrics.toPrometheusText();
    expect(promText).toContain('vx_http_requests_total{method="GET",status="200"} 3');
    expect(promText).toContain('vx_active_connections 12');
    expect(promText).toContain('vx_http_duration_ms_bucket{route="/api/telemetry/work",le="50"} 1');
  });

  it('Phase 6: supports createTestServerClient with DI provider overrides, cookie persistence, and bearer token helpers', async () => {
    const PaymentGatewayToken = createToken<{ charge(amount: number): Promise<{ provider: string; charged: number }> }>(
      'payment.gateway',
    );

    const LiveStripeGateway = defineService({
      token: PaymentGatewayToken,
      factory: () => ({
        async charge(amount: number) {
          return { provider: 'stripe-live', charged: amount };
        },
      }),
    });

    const FakeTestGateway = defineService({
      token: PaymentGatewayToken,
      factory: () => ({
        async charge(amount: number) {
          return { provider: 'fake-in-memory', charged: amount };
        },
      }),
    });

    const CheckoutController = defineController({
      prefix: '/api/checkout',
      routes: [
        defineRoute({
          method: 'POST',
          path: '/charge',
          inject: [PaymentGatewayToken] as const,
          body: {
            type: 'object',
            required: ['amount'],
            properties: { amount: { type: 'number' } },
          },
          handler: async ({ body, deps: [gateway] }) => {
            const receipt = await gateway.charge((body as { amount: number }).amount);
            return json(receipt, {
              headers: {
                'set-cookie': 'last_provider=fake-in-memory; Path=/; HttpOnly',
              },
            });
          },
        }),
      ],
    });

    const CheckoutModule = defineModule({
      name: 'CheckoutModule',
      providers: [LiveStripeGateway],
      controllers: [CheckoutController],
    });

    const testClient = createTestServerClient(CheckoutModule, {
      overrides: [FakeTestGateway],
    });

    const res = await testClient.post<{ provider: string; charged: number }>('/api/checkout/charge', {
      body: { amount: 2500 },
    });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ provider: 'fake-in-memory', charged: 2500 });
    expect(testClient.cookies['last_provider']).toBe('fake-in-memory');

    await testClient.close();
  });

  it('Phase 2 Deepening: enforces VX-sovereign signed cookies, unified CSRF guard, hashed scoped API keys, and tenant-isolated Render Fabric invalidation', async () => {
    // 1. Signed Cookies with key rotation & Anti-Cookie-Tossing protection
    const oldSecret = 'vx-cookie-secret-v1-2025';
    const newSecret = 'vx-cookie-secret-v2-2026';
    const rotatedSecrets = [newSecret, oldSecret] as const;

    const signedWithOld = signCookieValue('vx_session', 'sess_abc123', oldSecret);
    expect(unsignCookieValue('vx_session', signedWithOld, rotatedSecrets)).toBe('sess_abc123');
    // Anti-cookie-tossing: moving the exact signed payload to a different cookie name must fail!
    expect(unsignCookieValue('vx_admin_override', signedWithOld, rotatedSecrets)).toBeUndefined();

    // 2. Structured Hashed API Keys (vx_live_<keyId>_<secret>) with scopes & tenant binding
    const acmeKey = generateApiKey({ prefix: 'vx_live' });
    const readOnlyKey = generateApiKey({ prefix: 'vx_live' });
    const testEnvKey = generateApiKey({ prefix: 'vx_test' });

    const invalidationLog: Array<{ tags: readonly string[]; queries: readonly string[] }> = [];

    const TenantOrdersController = defineController({
      prefix: '/api/v1/orders',
      guards: [
        createApiKeyGuard({
          requiredPrefix: 'vx_live',
          requiredScopes: ['orders:write'],
          hashedKeys: [
            {
              id: 'svc_acme_erp',
              keyId: acmeKey.keyId,
              keyHash: acmeKey.hash,
              tenantId: 'acme',
              roles: ['integration'],
              scopes: ['orders:read', 'orders:write'],
            },
            {
              id: 'svc_acme_ro',
              keyId: readOnlyKey.keyId,
              keyHash: readOnlyKey.hash,
              tenantId: 'acme',
              scopes: ['orders:read'],
            },
          ],
        }),
        createTenantGuard({
          headerName: 'x-tenant-id',
          allowCrossTenantRoles: ['super_admin'],
        }),
      ],
      routes: [
        defineRoute({
          method: 'POST',
          path: '/',
          invalidateTags: ['orders'],
          invalidateQueries: ['orders.list'],
          tenantScopedInvalidation: true,
          handler: () => {
            const tenant = currentTenant();
            return json({
              ok: true,
              tenantId: tenant.id,
              source: tenant.source,
            });
          },
        }),
      ],
    });

    const UpdateProfileSchema = schema
      .object({
        displayName: schema.string().min(2),
        role: schema.enum(['developer', 'architect'] as const),
      })
      .id('UpdateProfileInput');

    const csrfSecret = 'vx-csrf-unified-secret-key-with-at-least-32-bytes-2026';
    const BrowserSettingsController = defineController({
      prefix: '/api/v1/settings',
      routes: [
        defineRoute({
          method: 'GET',
          path: '/csrf',
          handler: async ({ context }) => {
            const token = await issueCsrfToken(context, {
              secret: csrfSecret,
            });
            return json({ csrfToken: token });
          },
        }),
        defineRoute({
          method: 'POST',
          path: '/profile',
          body: UpdateProfileSchema,
          guards: [
            createCsrfGuard({
              secret: csrfSecret,
              trustedOrigins: ['https://app.vx.dev'],
            }),
          ],
          handler: ({ body }) => json({ updated: true, displayName: body.displayName, role: body.role }),
        }),
        defineRoute({
          method: 'POST',
          path: '/ssr-bridge-order',
          handler: async () => {
            // Simulates a Full-Stack .vx @server action/query calling the Backend Controller in-process via useApiClient()
            const api = useApiClient({ throwOnError: false });
            const upstream = await api.post<{ ok: boolean; tenantId: string; source: string }>('/api/v1/orders');
            return json(upstream.data, { status: upstream.status });
          },
        }),
      ],
    });

    // Standalone API creation without mandatory `routes: []`
    const app = createServerApplication({
      module: defineModule({
        name: 'SovereignSecurityModule',
        controllers: [TenantOrdersController, BrowserSettingsController],
      }),
      openapi: true,
      onInvalidate: (event) => {
        invalidationLog.push({ tags: event.tags ?? [], queries: event.queries ?? [] });
      },
    });

    const client = createTestServerClient(app, { throwOnError: false });

    const missingKeyRes = await client.post('/api/v1/orders');
    expect(missingKeyRes.status).toBe(401);

    const wrongPrefixRes = await client.post('/api/v1/orders', { headers: { 'x-api-key': testEnvKey.key } });
    expect(wrongPrefixRes.status).toBe(403);
    expect(wrongPrefixRes.problem?.code).toBe('VX_API_KEY_PREFIX');

    const missingScopeRes = await client.post('/api/v1/orders', { headers: { 'x-api-key': readOnlyKey.key } });
    expect(missingScopeRes.status).toBe(403);
    expect(missingScopeRes.problem?.code).toBe('VX_API_KEY_INSUFFICIENT_SCOPE');

    const spoofedTenantRes = await client.post('/api/v1/orders', {
      headers: { 'x-api-key': acmeKey.key, 'x-tenant-id': 'globex' },
    });
    expect(spoofedTenantRes.status).toBe(403);
    expect(spoofedTenantRes.problem?.code).toBe('VX_TENANT_MISMATCH');

    const validOrderRes = await client.post<{ ok: boolean; tenantId: string; source: string }>('/api/v1/orders', {
      headers: { 'x-api-key': acmeKey.key },
    });
    expect(validOrderRes.status).toBe(200);
    expect(validOrderRes.data).toEqual({ ok: true, tenantId: 'acme', source: 'principal' });
    expect(invalidationLog).toEqual([{ tags: ['tenant:acme:orders'], queries: ['tenant:acme:orders.list'] }]);

    // Full-Stack in-process bridge (`useApiClient`) forwards `x-api-key` and executes TenantOrdersController guards & invalidation
    const bridgeRes = await client.post<{ ok: boolean; tenantId: string; source: string }>('/api/v1/settings/ssr-bridge-order', { headers: { 'x-api-key': acmeKey.key } });
    expect(bridgeRes.status).toBe(200);
    expect(bridgeRes.data).toEqual({ ok: true, tenantId: 'acme', source: 'principal' });

    const csrfInitRes = await client.get<{ csrfToken: string }>('/api/v1/settings/csrf');
    expect(csrfInitRes.status).toBe(200);
    expect(csrfInitRes.data.csrfToken).toContain('.');

    const noCsrfRes = await client.post('/api/v1/settings/profile', { headers: { origin: 'https://app.vx.dev' }, body: { displayName: 'Ada', role: 'architect' } });
    expect(noCsrfRes.status).toBe(403);

    const evilOriginRes = await client.post('/api/v1/settings/profile', { headers: { origin: 'https://evil.example.com', 'x-vx-csrf-token': csrfInitRes.data.csrfToken }, body: { displayName: 'Ada', role: 'architect' } });
    expect(evilOriginRes.status).toBe(403);

    const validCsrfRes = await client.post<{ updated: boolean; displayName: string; role: string }>('/api/v1/settings/profile', { headers: { origin: 'https://app.vx.dev', 'x-vx-csrf-token': csrfInitRes.data.csrfToken }, body: { displayName: 'Ada Lovelace', role: 'architect' } });
    expect(validCsrfRes.status).toBe(200);
    expect(validCsrfRes.data).toEqual({ updated: true, displayName: 'Ada Lovelace', role: 'architect' });
  });
});
