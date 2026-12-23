/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import {
  createServiceToken,
  defineService,
  type DependencyKey,
  type ServiceDefinition,
  type ServiceToken
} from './container.js';
import {
  createCallbackTransactionDriver,
  type DatabaseTransactionDriver,
  type TransactionManager,
  type TransactionRunOptions
} from './database.js';
import type { Awaitable } from './types.js';

/**
 * Structural contract compatible with external database/ORM clients (TypeORM `DataSource`,
 * Prisma `PrismaClient`, Drizzle client, Kysely, or node-postgres `Pool`).
 */
export interface LifecycleDatabaseClient {
  readonly isInitialized?: boolean;
  initialize?(): Promise<unknown>;
  destroy?(): Promise<void>;
  $connect?(): Promise<void>;
  $disconnect?(): Promise<void>;
  end?(): Promise<void>;
}

/**
 * VX-native adapter that wraps any external ORM or database client (`DataSource`, `PrismaClient`,
 * Drizzle `db`, `pg.Pool`) as a singleton `ServiceDefinition` with automatic connection lifecycle
 * management (`initialize`/`$connect` on init and `destroy`/`$disconnect`/`end` on shutdown).
 */
export function defineDatabaseClient<
  TClient extends object,
  const TDeps extends readonly DependencyKey[] = readonly []
>(options: {
  readonly id?: string;
  readonly token?: ServiceToken<TClient>;
  readonly inject?: TDeps;
  readonly client?: TClient;
  readonly factory?: (deps: { readonly [K in keyof TDeps]: unknown }) => Awaitable<TClient>;
  readonly autoConnect?: boolean;
  readonly onShutdown?: (client: TClient) => Awaitable<void>;
}): ServiceDefinition<TClient, TDeps> {
  const id = options.id ?? options.token?.id ?? 'vx.database.client';
  const token = options.token ?? createServiceToken<TClient>(id);
  const autoConnect = options.autoConnect ?? true;

  return defineService<TClient, TDeps>({
    id,
    token,
    scope: 'singleton',
    ...(options.inject ? { inject: options.inject } : {}),
    factory: async ({ deps }) => {
      const instance = options.client ?? (await options.factory?.(deps));
      if (!instance) {
        throw new Error(`Database client '${id}' requires either 'client' or 'factory'.`);
      }
      if (autoConnect) {
        const lifecycle = instance as LifecycleDatabaseClient;
        if (!lifecycle.isInitialized && typeof lifecycle.initialize === 'function') {
          await lifecycle.initialize();
        } else if (typeof lifecycle.$connect === 'function') {
          await lifecycle.$connect();
        }
      }
      return instance;
    },
    onShutdown: async (instance) => {
      if (options.onShutdown) {
        await options.onShutdown(instance);
        return;
      }
      const lifecycle = instance as LifecycleDatabaseClient;
      if (typeof lifecycle.destroy === 'function' && (lifecycle.isInitialized ?? true)) {
        await lifecycle.destroy();
      } else if (typeof lifecycle.$disconnect === 'function') {
        await lifecycle.$disconnect();
      } else if (typeof lifecycle.end === 'function') {
        await lifecycle.end();
      }
    }
  });
}

export type TypeOrmEntityTarget<TEntity = unknown> =
  | (new (...args: any[]) => TEntity)
  | { readonly options?: { readonly name?: string }; readonly name?: string; readonly __entity?: TEntity }
  | string;

export interface TypeOrmRepositoryLike<TEntity = unknown> {
  readonly target?: unknown;
  readonly manager?: unknown;
  find?(options?: unknown): Promise<TEntity[]>;
  findOne?(options?: unknown): Promise<TEntity | null>;
  findOneBy?(where: unknown): Promise<TEntity | null>;
  save?<T extends Partial<TEntity>>(entity: T, options?: unknown): Promise<T & TEntity>;
  create?(plainObject?: Partial<TEntity>): TEntity;
  update?(criteria: unknown, partialEntity: Partial<TEntity>): Promise<unknown>;
  delete?(criteria: unknown): Promise<unknown>;
  count?(options?: unknown): Promise<number>;
}

export interface TypeOrmQueryRunnerLike {
  readonly manager: {
    getRepository<TEntity>(target: TypeOrmEntityTarget<TEntity>): TypeOrmRepositoryLike<TEntity>;
  };
  connect(): Promise<unknown>;
  startTransaction(isolationLevel?: string): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
  release(): Promise<void>;
}

export interface TypeOrmDataSourceLike extends LifecycleDatabaseClient {
  getRepository<TEntity>(target: TypeOrmEntityTarget<TEntity>): TypeOrmRepositoryLike<TEntity>;
  createQueryRunner?(): TypeOrmQueryRunnerLike;
}

/**
 * Creates a `DatabaseTransactionDriver` backed by a TypeORM `DataSource.createQueryRunner()`.
 */
export function createTypeOrmTransactionDriver(
  dataSource: TypeOrmDataSourceLike
): DatabaseTransactionDriver<TypeOrmQueryRunnerLike> {
  return {
    async begin() {
      if (typeof dataSource.createQueryRunner !== 'function') {
        throw new Error('The configured TypeORM DataSource does not implement createQueryRunner().');
      }
      const queryRunner = dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      return queryRunner;
    },
    async commit(queryRunner) {
      try {
        await queryRunner.commitTransaction();
      } finally {
        await queryRunner.release();
      }
    },
    async rollback(queryRunner) {
      try {
        await queryRunner.rollbackTransaction();
      } finally {
        await queryRunner.release();
      }
    }
  };
}

/**
 * Defines a VX service that resolves a TypeORM `Repository<TEntity>` from a registered
 * DataSource service or token, automatically participating in an active `TransactionManager<TypeOrmQueryRunnerLike>`
 * if provided.
 */
export function defineRepositoryService<TEntity>(options: {
  readonly id?: string;
  readonly entity: TypeOrmEntityTarget<TEntity>;
  readonly dataSource: DependencyKey<TypeOrmDataSourceLike>;
  readonly transactionManager?: DependencyKey<TransactionManager<TypeOrmQueryRunnerLike>>;
}): ServiceDefinition<TypeOrmRepositoryLike<TEntity>, readonly DependencyKey[]> {
  const entityName = resolveEntityName(options.entity);
  const id = options.id ?? `vx.repository.${entityName}`;
  const injectDeps: readonly DependencyKey[] = options.transactionManager
    ? [options.dataSource, options.transactionManager]
    : [options.dataSource];

  return defineService({
    id,
    scope: options.transactionManager ? 'request' : 'singleton',
    inject: injectDeps,
    factory: ({ deps }) => {
      const ds = deps[0] as TypeOrmDataSourceLike;
      const txManager = deps[1] as TransactionManager<TypeOrmQueryRunnerLike> | undefined;
      const activeTx = txManager?.current();
      if (activeTx) {
        return activeTx.connection.manager.getRepository(options.entity);
      }
      return ds.getRepository(options.entity);
    }
  });
}

function resolveEntityName(entity: TypeOrmEntityTarget<unknown>): string {
  if (typeof entity === 'string') {
    return entity.trim().replace(/[^A-Za-z0-9._:-]+/g, '_');
  }
  if (typeof entity === 'function' && entity.name) {
    return entity.name.trim().replace(/[^A-Za-z0-9._:-]+/g, '_');
  }
  if (entity && typeof entity === 'object') {
    const schemaName = entity.options?.name ?? entity.name;
    if (schemaName) {
      return schemaName.trim().replace(/[^A-Za-z0-9._:-]+/g, '_');
    }
  }
  throw new TypeError('Invalid entity target: expected an Entity class, EntitySchema, or entity name.');
}

export interface PrismaClientLike<TTx = unknown> extends LifecycleDatabaseClient {
  $transaction<TResult>(
    fn: (tx: TTx) => Promise<TResult>,
    options?: { isolationLevel?: string }
  ): Promise<TResult>;
}

/**
 * Creates a `DatabaseTransactionDriver` for Prisma (`PrismaClient.$transaction`).
 */
export function createPrismaTransactionDriver<TTx = unknown>(
  prisma: PrismaClientLike<TTx>
): DatabaseTransactionDriver<TTx> {
  return createCallbackTransactionDriver<TTx>((callback, options) => {
    const prismaIsolation =
      options.isolationLevel === 'read uncommitted'
        ? 'ReadUncommitted'
        : options.isolationLevel === 'read committed'
          ? 'ReadCommitted'
          : options.isolationLevel === 'repeatable read'
            ? 'RepeatableRead'
            : options.isolationLevel === 'serializable'
              ? 'Serializable'
              : undefined;
    return prisma.$transaction(
      callback,
      prismaIsolation ? { isolationLevel: prismaIsolation } : undefined
    );
  });
}

export interface DrizzleDatabaseLike<TTx = unknown> extends LifecycleDatabaseClient {
  transaction<TResult>(
    fn: (tx: TTx) => Promise<TResult>,
    config?: { isolationLevel?: TransactionRunOptions['isolationLevel']; accessMode?: 'read only' | 'read write' }
  ): Promise<TResult>;
}

/**
 * Creates a `DatabaseTransactionDriver` for Drizzle ORM (`db.transaction`).
 */
export function createDrizzleTransactionDriver<TTx = unknown>(
  db: DrizzleDatabaseLike<TTx>
): DatabaseTransactionDriver<TTx> {
  return createCallbackTransactionDriver<TTx>((callback, options) =>
    db.transaction(callback, {
      ...(options.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
      ...(options.readOnly !== undefined ? { accessMode: options.readOnly ? 'read only' : 'read write' } : {})
    })
  );
}

export interface KyselyDatabaseLike<TTx = unknown> extends LifecycleDatabaseClient {
  transaction(): {
    setIsolationLevel?(level: TransactionRunOptions['isolationLevel']): unknown;
    execute<TResult>(fn: (trx: TTx) => Promise<TResult>): Promise<TResult>;
  };
}

/**
 * Creates a `DatabaseTransactionDriver` for Kysely (`db.transaction().execute(...)`).
 */
export function createKyselyTransactionDriver<TTx = unknown>(
  db: KyselyDatabaseLike<TTx>
): DatabaseTransactionDriver<TTx> {
  return createCallbackTransactionDriver<TTx>((callback, options) => {
    const builder = db.transaction();
    if (options.isolationLevel && typeof builder.setIsolationLevel === 'function') {
      builder.setIsolationLevel(options.isolationLevel);
    }
    return builder.execute(callback);
  });
}

export interface MikroOrmEntityManagerLike<TTx = unknown> extends LifecycleDatabaseClient {
  transactional<TResult>(fn: (em: TTx) => Promise<TResult>): Promise<TResult>;
}

/**
 * Creates a `DatabaseTransactionDriver` for MikroORM (`em.transactional(...)`).
 */
export function createMikroOrmTransactionDriver<TTx = unknown>(
  em: MikroOrmEntityManagerLike<TTx>
): DatabaseTransactionDriver<TTx> {
  return createCallbackTransactionDriver<TTx>((callback) => em.transactional(callback));
}

export interface SequelizeLike<TTx = unknown> extends LifecycleDatabaseClient {
  transaction<TResult>(fn: (t: TTx) => Promise<TResult>): Promise<TResult>;
}

/**
 * Creates a `DatabaseTransactionDriver` for Sequelize (`sequelize.transaction(...)`).
 */
export function createSequelizeTransactionDriver<TTx = unknown>(
  sequelize: SequelizeLike<TTx>
): DatabaseTransactionDriver<TTx> {
  return createCallbackTransactionDriver<TTx>((callback) => sequelize.transaction(callback));
}
