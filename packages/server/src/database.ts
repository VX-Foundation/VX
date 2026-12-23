import { AsyncLocalStorage } from 'node:async_hooks';
import {
  createServiceToken,
  defineService,
  type ServiceDefinition,
  type ServiceToken
} from './container.js';
import { invalidateRenderCache, type RenderFabricInvalidationInput } from './context.js';
import type { JsonSchemaValidatorLike, UniversalSchema } from './schema.js';
import type { Awaitable } from './types.js';

export interface TransactionRunOptions {
  readonly isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable';
  readonly readOnly?: boolean;
}

export interface DatabaseTransactionDriver<TConnection = unknown> {
  begin?(options?: TransactionRunOptions): Awaitable<TConnection>;
  commit?(tx: TConnection): Awaitable<void>;
  rollback?(tx: TConnection, reason?: unknown): Awaitable<void>;
  savepoint?(tx: TConnection, name: string): Awaitable<void>;
  releaseSavepoint?(tx: TConnection, name: string): Awaitable<void>;
  rollbackToSavepoint?(tx: TConnection, name: string, reason?: unknown): Awaitable<void>;
  /**
   * Optional callback-scoped transaction runner for ORMs like Prisma (`$transaction`),
   * Drizzle (`db.transaction`), and Kysely (`db.transaction().execute`).
   */
  runInTransaction?<TResult>(
    callback: (tx: TConnection) => Promise<TResult>,
    options: TransactionRunOptions
  ): Promise<TResult>;
}

export interface TransactionContext<TConnection = unknown> {
  readonly id: string;
  readonly connection: TConnection;
  readonly depth: number;
  onCommit(hook: () => Awaitable<void>): void;
  onRollback(hook: (error: unknown) => Awaitable<void>): void;
  /**
   * Schedules a VX Render Fabric cache invalidation (`tags`, `queries`, `path`) to execute
   * strictly after the outer database transaction commits. If the transaction rolls back,
   * no cache invalidation occurs.
   */
  invalidateAfterCommit(invalidation: RenderFabricInvalidationInput): void;
}

export interface TransactionManager<TConnection = unknown> {
  readonly token: ServiceToken<TransactionManager<TConnection>>;
  current(): TransactionContext<TConnection> | undefined;
  requireConnection(fallback?: TConnection): TConnection;
  transaction<TResult>(
    callback: (ctx: TransactionContext<TConnection>) => Awaitable<TResult>,
    options?: TransactionRunOptions
  ): Promise<TResult>;
}

export function createCallbackTransactionDriver<TConnection>(
  runner: <TResult>(
    callback: (tx: TConnection) => Promise<TResult>,
    options: TransactionRunOptions
  ) => Promise<TResult>
): DatabaseTransactionDriver<TConnection> {
  return Object.freeze({
    runInTransaction: runner
  });
}

export function createTransactionManager<TConnection = unknown>(
  driver: DatabaseTransactionDriver<TConnection>,
  options: {
    readonly id?: string;
    readonly defaultConnection?: TConnection;
    readonly onInvalidate?: (invalidation: RenderFabricInvalidationInput) => Awaitable<unknown>;
  } = {}
): TransactionManager<TConnection> {
  const storage = new AsyncLocalStorage<InternalTransactionScope<TConnection>>();
  const token = createServiceToken<TransactionManager<TConnection>>(options.id ?? 'vx.database.transaction-manager');
  const invalidateFn = options.onInvalidate ?? invalidateRenderCache;

  const manager: TransactionManager<TConnection> = Object.freeze({
    token,
    current(): TransactionContext<TConnection> | undefined {
      return storage.getStore()?.publicContext;
    },
    requireConnection(fallback?: TConnection): TConnection {
      const active = storage.getStore();
      if (active) return active.connection;
      if (fallback !== undefined) return fallback;
      if (options.defaultConnection !== undefined) return options.defaultConnection;
      throw new Error('No active database transaction or default connection is available in the current execution context.');
    },
    async transaction<TResult>(
      callback: (ctx: TransactionContext<TConnection>) => Awaitable<TResult>,
      txOptions: TransactionRunOptions = {}
    ): Promise<TResult> {
      const parent = storage.getStore();
      if (parent) {
        const childCommitHooks: Array<() => Awaitable<void>> = [];
        const childRollbackHooks: Array<(error: unknown) => Awaitable<void>> = [];
        const nestedDepth = parent.depth + 1;
        const savepointName = `vx_sp_${nestedDepth}_${Date.now().toString(36)}`;
        const nestedScope = createScope(
          parent.connection,
          nestedDepth,
          childCommitHooks,
          childRollbackHooks,
          invalidateFn
        );
        if (driver.savepoint) {
          await driver.savepoint(parent.connection, savepointName);
        }
        try {
          const nestedResult = await storage.run(nestedScope, () => callback(nestedScope.publicContext));
          if (driver.releaseSavepoint) {
            await driver.releaseSavepoint(parent.connection, savepointName);
          }
          parent.commitHooks.push(...childCommitHooks);
          return nestedResult;
        } catch (error) {
          try {
            if (driver.rollbackToSavepoint) {
              await driver.rollbackToSavepoint(parent.connection, savepointName, error);
            }
          } finally {
            for (const hook of childRollbackHooks) {
              try { await hook(error); } catch { /* isolated rollback hook */ }
            }
          }
          throw error;
        }
      }

      const commitHooks: Array<() => Awaitable<void>> = [];
      const rollbackHooks: Array<(error: unknown) => Awaitable<void>> = [];

      if (typeof driver.runInTransaction === 'function') {
        try {
          const result = await driver.runInTransaction(async (connection) => {
            const rootScope = createScope(connection, 1, commitHooks, rollbackHooks, invalidateFn);
            return await storage.run(rootScope, () => callback(rootScope.publicContext));
          }, txOptions);
          for (const hook of commitHooks) {
            await hook();
          }
          return result;
        } catch (error) {
          for (const hook of rollbackHooks) {
            try { await hook(error); } catch { /* isolated rollback hook */ }
          }
          throw error;
        }
      }

      if (typeof driver.begin !== 'function' || typeof driver.commit !== 'function' || typeof driver.rollback !== 'function') {
        throw new Error('DatabaseTransactionDriver requires either runInTransaction() or begin()/commit()/rollback().');
      }

      const connection = await driver.begin(txOptions);
      const rootScope = createScope(connection, 1, commitHooks, rollbackHooks, invalidateFn);

      try {
        const result = await storage.run(rootScope, () => callback(rootScope.publicContext));
        await driver.commit(connection);
        for (const hook of commitHooks) {
          await hook();
        }
        return result;
      } catch (error) {
        try {
          await driver.rollback(connection, error);
        } finally {
          for (const hook of rollbackHooks) {
            try { await hook(error); } catch { /* isolated rollback hook */ }
          }
        }
        throw error;
      }
    }
  });

  return manager;
}

export function defineDatabaseService<TConnection = unknown>(options: {
  readonly id?: string;
  readonly driver: DatabaseTransactionDriver<TConnection>;
  readonly defaultConnection?: TConnection;
  readonly onInit?: () => Awaitable<void>;
  readonly onShutdown?: () => Awaitable<void>;
}): ServiceDefinition<TransactionManager<TConnection>, readonly []> {
  const id = options.id ?? 'vx.database.transaction-manager';
  return defineService({
    id,
    scope: 'singleton',
    factory: () => createTransactionManager(options.driver, {
      id,
      ...(options.defaultConnection !== undefined ? { defaultConnection: options.defaultConnection } : {})
    }),
    ...(options.onInit ? { onInit: () => options.onInit!() } : {}),
    ...(options.onShutdown ? { onShutdown: () => options.onShutdown!() } : {})
  });
}

interface InternalTransactionScope<TConnection> {
  readonly connection: TConnection;
  readonly depth: number;
  readonly commitHooks: Array<() => Awaitable<void>>;
  readonly rollbackHooks: Array<(error: unknown) => Awaitable<void>>;
  readonly publicContext: TransactionContext<TConnection>;
}

function createScope<TConnection>(
  connection: TConnection,
  depth: number,
  commitHooks: Array<() => Awaitable<void>>,
  rollbackHooks: Array<(error: unknown) => Awaitable<void>>,
  onInvalidate: (invalidation: RenderFabricInvalidationInput) => Awaitable<unknown>
): InternalTransactionScope<TConnection> {
  const id = globalThis.crypto?.randomUUID?.() ?? `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const publicContext: TransactionContext<TConnection> = Object.freeze({
    id,
    connection,
    depth,
    onCommit(hook) {
      commitHooks.push(hook);
    },
    onRollback(hook) {
      rollbackHooks.push(hook);
    },
    invalidateAfterCommit(invalidation) {
      commitHooks.push(async () => {
        await onInvalidate(invalidation);
      });
    }
  });
  return { connection, depth, commitHooks, rollbackHooks, publicContext };
}

export interface OffsetPaginationQuery {
  readonly page: number;
  readonly limit: number;
  readonly offset: number;
}

export interface PaginatedResult<TItem> {
  readonly data: readonly TItem[];
  readonly meta: {
    readonly page: number;
    readonly limit: number;
    readonly total: number;
    readonly totalPages: number;
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
  };
}

export interface CursorPaginatedResult<TItem> {
  readonly data: readonly TItem[];
  readonly meta: {
    readonly limit: number;
    readonly nextCursor: string | null;
    readonly hasNextPage: boolean;
  };
}

export function createPaginationQuerySchema(options: { readonly defaultLimit?: number; readonly maxLimit?: number } = {}): UniversalSchema<{
  readonly page?: number;
  readonly limit?: number;
}> {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;
  const schema: JsonSchemaValidatorLike<{ readonly page?: number; readonly limit?: number }> = Object.freeze({
    type: 'object',
    properties: Object.freeze({
      page: Object.freeze({ type: 'integer', minimum: 1, default: 1 }),
      limit: Object.freeze({ type: 'integer', minimum: 1, maximum: maxLimit, default: defaultLimit })
    })
  });
  return schema;
}

export function normalizeOffsetPagination(
  input: { readonly page?: number | string; readonly limit?: number | string } = {},
  options: { readonly defaultLimit?: number; readonly maxLimit?: number } = {}
): OffsetPaginationQuery {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;
  const rawPage = typeof input.page === 'string' ? Number.parseInt(input.page, 10) : (input.page ?? 1);
  const rawLimit = typeof input.limit === 'string' ? Number.parseInt(input.limit, 10) : (input.limit ?? defaultLimit);
  const page = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = Number.isSafeInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  return Object.freeze({
    page,
    limit,
    offset: (page - 1) * limit
  });
}

export function createPaginatedResult<TItem>(
  items: readonly TItem[],
  total: number,
  pagination: Pick<OffsetPaginationQuery, 'page' | 'limit'>
): PaginatedResult<TItem> {
  const safeTotal = Math.max(0, Math.floor(total));
  const totalPages = Math.max(1, Math.ceil(safeTotal / pagination.limit));
  return Object.freeze({
    data: Object.freeze([...items]),
    meta: Object.freeze({
      page: pagination.page,
      limit: pagination.limit,
      total: safeTotal,
      totalPages,
      hasNextPage: pagination.page < totalPages,
      hasPreviousPage: pagination.page > 1
    })
  });
}

export function encodeCursor(payload: Readonly<Record<string, unknown>>): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor<TPayload extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>>(
  cursor: string | null | undefined
): TPayload | undefined {
  if (!cursor || typeof cursor !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    return Object.freeze(parsed) as TPayload;
  } catch {
    return undefined;
  }
}

export function createCursorPaginatedResult<TItem>(
  items: readonly TItem[],
  limit: number,
  getCursor: (item: TItem) => Readonly<Record<string, unknown>>
): CursorPaginatedResult<TItem> {
  const hasNextPage = items.length > limit;
  const pageItems = hasNextPage ? items.slice(0, limit) : items;
  const lastItem = pageItems.at(-1);
  const nextCursor = hasNextPage && lastItem ? encodeCursor(getCursor(lastItem)) : null;
  return Object.freeze({
    data: Object.freeze([...pageItems]),
    meta: Object.freeze({
      limit,
      nextCursor,
      hasNextPage
    })
  });
}

export interface OutboxMessageRecord<TPayload = unknown> {
  readonly id: string;
  readonly topic: string;
  readonly payload: TPayload;
  readonly invalidateTags?: readonly string[];
  readonly invalidateQueries?: readonly string[];
  readonly status: 'pending' | 'dispatched' | 'failed';
  readonly attempts: number;
  readonly createdAt: number;
  readonly dispatchedAt?: number;
  readonly lastError?: string;
}

export interface OutboxStoreDriver<TConnection = unknown> {
  insert(record: OutboxMessageRecord, connection?: TConnection): Awaitable<void>;
  claimPending(limit: number, now: number): Awaitable<readonly OutboxMessageRecord[]>;
  markDispatched(id: string, dispatchedAt: number): Awaitable<void>;
  markFailed(id: string, error: string, attempts: number): Awaitable<void>;
}

export function createMemoryOutboxStore<TConnection = unknown>(): OutboxStoreDriver<TConnection> & {
  readonly records: () => readonly OutboxMessageRecord[];
} {
  const store = new Map<string, OutboxMessageRecord>();
  const driver: OutboxStoreDriver<TConnection> & { readonly records: () => readonly OutboxMessageRecord[] } = {
    insert(record: OutboxMessageRecord) {
      store.set(record.id, Object.freeze({ ...record }));
    },
    claimPending(limit: number) {
      const pending: OutboxMessageRecord[] = [];
      for (const record of store.values()) {
        if (record.status === 'pending') {
          pending.push(record);
          if (pending.length >= limit) break;
        }
      }
      return Object.freeze(pending);
    },
    markDispatched(id: string, dispatchedAt: number) {
      const existing = store.get(id);
      if (!existing) return;
      store.set(id, Object.freeze({ ...existing, status: 'dispatched', dispatchedAt }));
    },
    markFailed(id: string, error: string, attempts: number) {
      const existing = store.get(id);
      if (!existing) return;
      store.set(id, Object.freeze({ ...existing, status: 'failed', lastError: error, attempts }));
    },
    records() {
      return Object.freeze([...store.values()]);
    }
  };
  return Object.freeze(driver);
}

export interface TransactionalOutbox<TConnection = unknown> {
  enqueue<TPayload = unknown>(
    message: {
      readonly id?: string;
      readonly topic: string;
      readonly payload: TPayload;
      readonly invalidateTags?: readonly string[];
      readonly invalidateQueries?: readonly string[];
    },
    txOrConnection?: TransactionContext<TConnection> | TConnection
  ): Promise<OutboxMessageRecord<TPayload>>;
  flushPending(limit?: number): Promise<number>;
}

export function createTransactionalOutbox<TConnection = unknown>(options: {
  readonly store: OutboxStoreDriver<TConnection>;
  readonly transactionManager?: TransactionManager<TConnection>;
  readonly dispatch: (record: OutboxMessageRecord) => Awaitable<void>;
  readonly onInvalidate?: (invalidation: RenderFabricInvalidationInput) => Awaitable<unknown>;
  readonly maxAttempts?: number;
}): TransactionalOutbox<TConnection> {
  const invalidateFn = options.onInvalidate ?? invalidateRenderCache;
  const maxAttempts = options.maxAttempts ?? 3;

  const dispatchSingle = async (record: OutboxMessageRecord): Promise<boolean> => {
    try {
      await options.dispatch(record);
      if (record.invalidateTags?.length || record.invalidateQueries?.length) {
        await invalidateFn({
          ...(record.invalidateTags?.length ? { tags: record.invalidateTags } : {}),
          ...(record.invalidateQueries?.length ? { queries: record.invalidateQueries } : {})
        });
      }
      await options.store.markDispatched(record.id, Date.now());
      return true;
    } catch (error) {
      const nextAttempts = record.attempts + 1;
      if (nextAttempts >= maxAttempts) {
        await options.store.markFailed(record.id, error instanceof Error ? error.message : String(error), nextAttempts);
      }
      return false;
    }
  };

  return Object.freeze({
    async enqueue<TPayload = unknown>(
      message: {
        readonly id?: string;
        readonly topic: string;
        readonly payload: TPayload;
        readonly invalidateTags?: readonly string[];
        readonly invalidateQueries?: readonly string[];
      },
      txOrConnection?: TransactionContext<TConnection> | TConnection
    ): Promise<OutboxMessageRecord<TPayload>> {
      const activeTx = isTransactionContext<TConnection>(txOrConnection)
        ? txOrConnection
        : options.transactionManager?.current();
      const connection = isTransactionContext<TConnection>(txOrConnection)
        ? txOrConnection.connection
        : txOrConnection ?? activeTx?.connection;

      const record: OutboxMessageRecord<TPayload> = Object.freeze({
        id: message.id ?? globalThis.crypto?.randomUUID?.() ?? `outbox-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
        topic: message.topic,
        payload: message.payload,
        ...(message.invalidateTags?.length ? { invalidateTags: Object.freeze([...message.invalidateTags]) } : {}),
        ...(message.invalidateQueries?.length ? { invalidateQueries: Object.freeze([...message.invalidateQueries]) } : {}),
        status: 'pending',
        attempts: 0,
        createdAt: Date.now()
      });

      await options.store.insert(record, connection);
      if (activeTx) {
        activeTx.onCommit(async () => {
          await dispatchSingle(record);
        });
      }
      return record;
    },
    async flushPending(limit = 50): Promise<number> {
      const pending = await options.store.claimPending(limit, Date.now());
      let count = 0;
      for (const record of pending) {
        if (await dispatchSingle(record)) {
          count += 1;
        }
      }
      return count;
    }
  });
}

function isTransactionContext<TConnection>(value: unknown): value is TransactionContext<TConnection> {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'onCommit' in value &&
    'invalidateAfterCommit' in value &&
    'connection' in value
  );
}

export * from './database-orm.js';




