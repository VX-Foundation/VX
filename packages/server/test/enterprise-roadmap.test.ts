import { describe, expect, it } from 'vitest';
import {
  computeWebSocketAcceptKey,
  createClusterPubSubBus,
  createClusterRateLimiter,
  createClusterRenderCacheBridge,
  createClusterSessionStore,
  createDistributedLockManager,
  createDrizzleTransactionDriver,
  createDurableJobQueue,
  createKyselyTransactionDriver,
  createMemoryClusterKVStore,
  createPrismaTransactionDriver,
  createServerApplication,
  createServiceContainer,
  createServiceToken,
  createTenantGuard,
  createTestingModule,
  createTransactionManager,
  decodeWebSocketFrames,
  defineChannel,
  defineController,
  defineDatabaseClient,
  defineGuard,
  defineJob,
  defineModule,
  defineRoute,
  defineService,
  encodeWebSocketFrame,
  extractModuleRouteManifest,
  json,
  resolveActiveTenant,
  resolveRequestPrincipal,
  schema,
  type InferModuleRoutes
} from '../src/index.js';

describe('Enterprise Backend Roadmap', () => {
  describe('Phase 1 — End-to-End Typed Route Contracts & Manifest Extraction', () => {
    it('infers route paths, params, body, and response types from ServerModule and extracts route manifest', async () => {
      const CreateOrderInput = schema.object({
        sku: schema.string().min(2),
        quantity: schema.integer().min(1)
      });

      const OrderResponseSchema = schema.object({
        orderId: schema.string(),
        sku: schema.string(),
        quantity: schema.integer(),
        status: schema.enum(['created', 'shipped'] as const)
      });

      const OrdersController = defineController({
        prefix: '/api/orders',
        version: '1',
        routes: [
          defineRoute({
            method: 'GET',
            path: '/:id',
            params: schema.object({ id: schema.string().min(1) }),
            handler: ({ params }) =>
              json({
                orderId: params.id,
                sku: 'VX-PRO',
                quantity: 2,
                status: 'created' as const
              })
          }),
          defineRoute({
            method: 'POST',
            path: '/',
            body: CreateOrderInput,
            response: OrderResponseSchema,
            summary: 'Create a new enterprise order',
            handler: ({ body }) => ({
              orderId: 'ord_1001',
              sku: body.sku,
              quantity: body.quantity,
              status: 'created' as const
            })
          })
        ]
      });

      const BillingModule = defineModule({
        name: 'BillingModule',
        controllers: [OrdersController]
      });

      const AppModule = defineModule({
        name: 'AppModule',
        imports: [BillingModule]
      });

      type AppRoutes = InferModuleRoutes<typeof AppModule>;
      const _typeCheckRoute: AppRoutes = {
        method: 'POST',
        path: '/v1/api/orders',
        body: { sku: 'VX-CORE', quantity: 5 },
        query: undefined,
        params: undefined,
        response: {
          orderId: 'ord_1',
          sku: 'VX-CORE',
          quantity: 5,
          status: 'created'
        }
      };
      expect(_typeCheckRoute.path).toBe('/v1/api/orders');

      const manifest = extractModuleRouteManifest(AppModule);
      expect(manifest).toHaveLength(2);
      expect(manifest[0]).toMatchObject({
        method: 'GET',
        pattern: '/v1/api/orders/:id',
        hasParamsSchema: true
      });
      expect(manifest[1]).toMatchObject({
        method: 'POST',
        pattern: '/v1/api/orders',
        summary: 'Create a new enterprise order',
        hasBodySchema: true,
        hasResponseSchema: true
      });

      const app = createServerApplication({
        routes: [],
        module: AppModule
      });
      const client = app.createApiClient();

      const created = await client.post('/v1/api/orders', {
        body: { sku: 'VX-ENTERPRISE', quantity: 3 }
      });
      expect(created.ok).toBe(true);
      expect(created.data).toEqual({
        orderId: 'ord_1001',
        sku: 'VX-ENTERPRISE',
        quantity: 3,
        status: 'created'
      });

      const fetched = await client.get('/v1/api/orders/:id', {
        params: { id: 'ord_1001' }
      });
      expect(fetched.ok).toBe(true);
      expect(fetched.data?.orderId).toBe('ord_1001');
    });
  });

  describe('Phase 2 — createTestingModule & Multipart Magic-Bytes Validation', () => {
    it('supports fluent provider overrides, guard overrides, principal/tenant simulation, and invalidation assertions', async () => {
      interface PaymentGateway {
        charge(amountCents: number): Promise<{ txId: string; mode: 'live' | 'mock' }>;
      }
      const PaymentGatewayToken = createServiceToken<PaymentGateway>('PaymentGateway');
      const LivePaymentService = defineService({
        token: PaymentGatewayToken,
        factory: () => ({
          async charge() {
            return { txId: 'tx_live_999', mode: 'live' as const };
          }
        })
      });

      const StrictAdminGuard = defineGuard({
        id: 'StrictAdminGuard',
        policy: { roles: ['super_root_only'] }
      });

      const CheckoutController = defineController({
        prefix: '/api/checkout',
        guards: [StrictAdminGuard, createTenantGuard()],
        routes: [
          defineRoute({
            method: 'POST',
            path: '/',
            inject: [PaymentGatewayToken] as const,
            body: schema.object({ amountCents: schema.integer().min(100) }),
            invalidateTags: ['billing:ledger'],
            handler: async ({ body, context, deps: [gateway] }) => {
              const charge = await gateway.charge(body.amountCents);
              const principal = resolveRequestPrincipal(context);
              const tenant = resolveActiveTenant(context);
              return json({
                txId: charge.txId,
                mode: charge.mode,
                principalId: principal?.id ?? null,
                tenantId: tenant?.id ?? null
              });
            }
          })
        ]
      });

      const CheckoutModule = defineModule({
        name: 'CheckoutModule',
        providers: [LivePaymentService],
        controllers: [CheckoutController]
      });

      const testMod = await createTestingModule(CheckoutModule)
        .overrideProvider(PaymentGatewayToken)
        .useValue({
          async charge(amountCents) {
            return { txId: `tx_mock_${amountCents}`, mode: 'mock' };
          }
        })
        .overrideGuard(StrictAdminGuard)
        .useAllowAll()
        .withPrincipal({ id: 'usr_enterprise_1', roles: ['billing_operator'] })
        .withTenant('acme-corp')
        .compile();

      const res = await testMod.client.post('/api/checkout', {
        body: { amountCents: 4500 }
      });

      expect(res.ok).toBe(true);
      expect(res.data).toEqual({
        txId: 'tx_mock_4500',
        mode: 'mock',
        principalId: 'usr_enterprise_1',
        tenantId: 'acme-corp'
      });
      expect(testMod.invalidations.length).toBeGreaterThan(0);

      await testMod.close();
    });

    it('validates multipart/form-data files with schema.file() and rejects spoofed binary magic bytes', async () => {
      const UploadSchema = schema.object({
        title: schema.string().min(2),
        avatar: schema.file().maxSize(1024 * 1024).mime('image/png')
      });

      const UploadController = defineController({
        prefix: '/api/upload',
        routes: [
          defineRoute({
            method: 'POST',
            path: '/',
            body: UploadSchema,
            handler: ({ body }) =>
              json({
                title: body.title,
                filename: (body.avatar as File).name,
                size: (body.avatar as File).size
              })
          })
        ]
      });

      const UploadModule = defineModule({
        name: 'UploadModule',
        controllers: [UploadController]
      });

      const testMod = await createTestingModule(UploadModule).compile();

      const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
      const validForm = new FormData();
      validForm.set('title', 'Company Logo');
      validForm.set('avatar', new File([validPngBytes], 'logo.png', { type: 'image/png' }));

      const okRes = await testMod.app.handle(
        new Request('http://vx.test/api/upload', {
          method: 'POST',
          body: validForm
        })
      );
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({
        title: 'Company Logo',
        filename: 'logo.png',
        size: 10
      });

      const spoofedBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      const spoofedForm = new FormData();
      spoofedForm.set('title', 'Malicious Payload');
      spoofedForm.set('avatar', new File([spoofedBytes], 'exploit.png', { type: 'image/png' }));

      const badRes = await testMod.app.handle(
        new Request('http://vx.test/api/upload', {
          method: 'POST',
          body: spoofedForm
        })
      );
      expect(badRes.status).toBe(422);
      const problem = (await badRes.json()) as { code: string; errors: Array<{ code: string; path: string }> };
      expect(problem.code).toBe('VX_VALIDATION_FAILED');
      expect(problem.errors[0]?.code).toBe('magic_bytes_mismatch');

      await testMod.close();
    });
  });

  describe('Market ORM Adapters (Prisma, Drizzle, Kysely — NestJS-Style)', () => {
    it('integrates Prisma, Drizzle, and Kysely clients and transaction drivers with DI lifecycle and Render Fabric commit hooks', async () => {
      const events: string[] = [];
      const mockPrisma = {
        async $connect() {
          events.push('prisma:connect');
        },
        async $disconnect() {
          events.push('prisma:disconnect');
        },
        async $transaction<T>(fn: (tx: { id: string }) => Promise<T>, options?: { isolationLevel?: string }) {
          events.push(`prisma:tx:${options?.isolationLevel ?? 'default'}`);
          return fn({ id: 'prisma_tx_1' });
        }
      };

      const PrismaToken = createServiceToken<typeof mockPrisma>('PrismaClient');
      const PrismaService = defineDatabaseClient({
        token: PrismaToken,
        client: mockPrisma
      });

      const container = createServiceContainer([PrismaService]);
      await container.init();
      expect(events).toEqual(['prisma:connect']);

      const invalidatedTags: string[] = [];
      const prismaTxManager = createTransactionManager(createPrismaTransactionDriver(mockPrisma), {
        onInvalidate: (inv) => {
          if (inv.tags) invalidatedTags.push(...inv.tags);
        }
      });

      await prismaTxManager.transaction(
        async (tx) => {
          expect(tx.connection.id).toBe('prisma_tx_1');
          tx.invalidateAfterCommit({ tags: ['users:list'] });
        },
        { isolationLevel: 'serializable' }
      );

      expect(events).toContain('prisma:tx:Serializable');
      expect(invalidatedTags).toEqual(['users:list']);

      // Drizzle & Kysely transaction drivers
      const drizzleTxManager = createTransactionManager(
        createDrizzleTransactionDriver({
          async transaction(fn, config) {
            events.push(`drizzle:tx:${config?.accessMode ?? 'rw'}`);
            return fn({ driver: 'drizzle' });
          }
        })
      );
      await drizzleTxManager.transaction(async (tx) => {
        expect(tx.connection.driver).toBe('drizzle');
      }, { readOnly: true });
      expect(events).toContain('drizzle:tx:read only');

      const kyselyTxManager = createTransactionManager(
        createKyselyTransactionDriver({
          transaction() {
            return {
              setIsolationLevel(level) {
                events.push(`kysely:iso:${level}`);
              },
              execute(fn) {
                return fn({ driver: 'kysely' });
              }
            };
          }
        })
      );
      await kyselyTxManager.transaction(async (tx) => {
        expect(tx.connection.driver).toBe('kysely');
      }, { isolationLevel: 'repeatable read' });
      expect(events).toContain('kysely:iso:repeatable read');

      await container.shutdown();
      expect(events).toContain('prisma:disconnect');
    });
  });

  describe('Distributed Cluster Fabric (Locks, Cache Bridge, Rate Limiter, Durable Jobs)', () => {
    it('enforces monotonic fencing tokens in DistributedLockManager and bridges Render Fabric invalidations across nodes', async () => {
      const kv = createMemoryClusterKVStore();
      const locks = createDistributedLockManager(kv);

      const leaseA = await locks.acquire('cron:daily-settlement', { ttlMs: 10_000, ownerId: 'node-a' });
      expect(leaseA).toBeDefined();

      const leaseBBlocked = await locks.acquire('cron:daily-settlement', { ttlMs: 10_000, ownerId: 'node-b' });
      expect(leaseBBlocked).toBeUndefined();

      await leaseA!.release();

      const leaseB = await locks.acquire('cron:daily-settlement', { ttlMs: 10_000, ownerId: 'node-b' });
      expect(leaseB).toBeDefined();
      expect(leaseB!.fencingToken).toBeGreaterThan(leaseA!.fencingToken);
      await leaseB!.release();

      const bus = createClusterPubSubBus();
      const nodeBReceived: string[][] = [];

      const bridgeA = createClusterRenderCacheBridge({
        bus,
        nodeId: 'node-a',
        onRemoteInvalidate: () => {
          throw new Error('Origin node must not self-loop its own invalidation.');
        }
      });

      const bridgeB = createClusterRenderCacheBridge({
        bus,
        nodeId: 'node-b',
        onRemoteInvalidate: (input) => {
          if (input.tags) nodeBReceived.push([...input.tags]);
        }
      });

      await bridgeA.broadcastInvalidation({ tags: ['catalog:products', 'tenant:acme'] });
      expect(nodeBReceived).toEqual([['catalog:products', 'tenant:acme']]);

      bridgeA.close();
      bridgeB.close();
    });

    it('shares sessions and rate-limit counters across cluster instances and recovers stale durable jobs + DLQ', async () => {
      const memKv = createMemoryClusterKVStore();
      const limiterNode1 = createClusterRateLimiter(memKv, { limit: 2, windowMs: 60_000 });
      const limiterNode2 = createClusterRateLimiter(memKv, { limit: 2, windowMs: 60_000 });

      const d1 = await limiterNode1.consume('ip:203.0.113.5');
      const d2 = await limiterNode2.consume('ip:203.0.113.5');
      const d3 = await limiterNode1.consume('ip:203.0.113.5');

      expect(d1.allowed).toBe(true);
      expect(d2.allowed).toBe(true);
      expect(d3.allowed).toBe(false);

      const sessionStore = createClusterSessionStore<{ cartItems: number }>(memKv);
      await sessionStore.set({
        id: 'sess_cluster_1',
        data: { cartItems: 4 },
        createdAt: Date.now(),
        expiresAt: Date.now() + 60_000
      });
      const loadedSession = await sessionStore.get('sess_cluster_1');
      expect(loadedSession?.data.cartItems).toBe(4);

      let shouldFail = true;
      const processedInvoices: string[] = [];

      const InvoiceJob = defineJob({
        name: 'billing.generate-invoice',
        schema: schema.object({ invoiceId: schema.string() }),
        retry: { maxAttempts: 2 },
        handler: async (payload) => {
          if (shouldFail) {
            throw new Error('Upstream tax service timeout');
          }
          processedInvoices.push(payload.invoiceId);
        }
      });

      const durableQueue = createDurableJobQueue({
        definitions: [InvoiceJob],
        leaseMs: 5000
      });

      const jobId = await durableQueue.enqueue(InvoiceJob, { invoiceId: 'inv_900' });

      const afterAttempt1 = await durableQueue.processNext();
      expect(afterAttempt1?.status).toBe('queued');
      expect(afterAttempt1?.attempt).toBe(1);

      const afterAttempt2 = await durableQueue.processNext();
      expect(afterAttempt2?.status).toBe('dead_letter');

      const dlq = await durableQueue.listDeadLetterJobs();
      expect(dlq).toHaveLength(1);
      expect(dlq[0]?.id).toBe(jobId);

      shouldFail = false;
      const replayed = await durableQueue.replayDeadLetterJob(jobId);
      expect(replayed).toBe(true);

      const afterReplay = await durableQueue.processNext();
      expect(afterReplay?.status).toBe('completed');
      expect(processedInvoices).toEqual(['inv_900']);
    });
  });

  describe('Native RFC 6455 WebSockets & Typed Module Channels', () => {
    it('computes RFC 6455 accept keys and encodes/decodes masked & unmasked WebSocket frames', () => {
      const accept = computeWebSocketAcceptKey('dGhlIHNhbXBsZSBub25jZQ==');
      expect(accept).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');

      const maskKey = new Uint8Array([0x37, 0xfa, 0x21, 0x3d]);
      const encoded = encodeWebSocketFrame(0x1, 'Hello VX Realtime', { maskKey });
      const decoded = decodeWebSocketFrames(encoded);

      expect(decoded.frames).toHaveLength(1);
      expect(decoded.frames[0]?.opcode).toBe(0x1);
      expect(decoded.frames[0]?.masked).toBe(true);
      expect(new TextDecoder().decode(decoded.frames[0]!.payload)).toBe('Hello VX Realtime');

      const largePayload = new Uint8Array(2048);
      const largeFrame = encodeWebSocketFrame(0x2, largePayload);
      expect(() => decodeWebSocketFrames(largeFrame, 512)).toThrow(RangeError);
    });

    it('executes Guards, DI injection, UniversalSchema validation, and Room broadcasting in defineChannel', async () => {
      const AuditLogToken = createServiceToken<string[]>('RealtimeAuditLog');
      const container = createServiceContainer([
        defineService({
          token: AuditLogToken,
          factory: () => []
        })
      ]);
      await container.init();

      const AuthChannelGuard = defineGuard({
        id: 'AuthChannelGuard',
        policy: { authenticated: true }
      });

      const ChatChannel = defineChannel({
        path: '/ws/chat',
        guards: [AuthChannelGuard],
        inject: { audit: AuditLogToken },
        incomingSchema: schema.object({
          room: schema.string().min(1),
          text: schema.string().min(1)
        }),
        outgoingSchema: schema.object({
          senderId: schema.string(),
          room: schema.string(),
          text: schema.string()
        }),
        onConnect: ({ socket }) => {
          socket.join('general');
        },
        onMessage: ({ data, socket, context, deps, broadcast }) => {
          const senderId = resolveRequestPrincipal(context)?.id ?? 'anon';
          deps.audit.push(`${senderId}:${data.text}`);
          socket.join(data.room);
          broadcast(data.room, {
            senderId,
            room: data.room,
            text: data.text
          });
        }
      });

      await expect(ChatChannel.connectClient({ container })).rejects.toThrow(/guard rejected handshake/);

      const clientA = await ChatChannel.connectClient({
        container,
        principal: { id: 'alice', roles: ['member'] }
      });
      const clientB = await ChatChannel.connectClient({
        container,
        principal: { id: 'bob', roles: ['member'] }
      });

      await clientA.send({ room: 'general', text: 'System online' });
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(clientA.received).toEqual([{ senderId: 'alice', room: 'general', text: 'System online' }]);
      expect(clientB.received).toEqual([{ senderId: 'alice', room: 'general', text: 'System online' }]);

      const auditEntries = await container.resolve(AuditLogToken);
      expect(auditEntries).toEqual(['alice:System online']);

      await expect(clientA.send({ room: '', text: '' })).rejects.toThrow();

      await clientA.close();
      await clientB.close();
    });
  });
});
