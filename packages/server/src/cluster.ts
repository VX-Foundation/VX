/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { randomUUID } from 'node:crypto';
import type { ServiceContainer } from './container.js';
import { invalidateRenderCache, type RenderFabricInvalidationInput } from './context.js';
import type { JobDefinition } from './events.js';
import type { RateLimitDecision, RateLimiter } from './rate-limit.js';
import { validateWithSchema } from './schema.js';
import type { SessionRecord, SessionStore } from './sessions.js';
import type { Awaitable } from './types.js';

export interface ClusterKVEntry {
  readonly value: string;
  readonly version: number;
  readonly expiresAt?: number;
}

export interface ClusterKVStore {
  get(key: string, now?: number): Awaitable<ClusterKVEntry | undefined>;
  set(key: string, value: string, options?: { readonly ttlMs?: number; readonly now?: number }): Awaitable<ClusterKVEntry>;
  setIfNotExists(
    key: string,
    value: string,
    options?: { readonly ttlMs?: number; readonly now?: number }
  ): Awaitable<{ readonly acquired: boolean; readonly entry: ClusterKVEntry }>;
  compareAndDelete(key: string, expectedValue: string, now?: number): Awaitable<boolean>;
  increment(
    key: string,
    delta: number,
    options: { readonly windowMs: number; readonly now?: number }
  ): Awaitable<{ readonly count: number; readonly resetAt: number; readonly version: number }>;
  delete(key: string): Awaitable<void>;
}

/**
 * In-memory reference implementation of `ClusterKVStore` with monotonic versioning.
 */
export function createMemoryClusterKVStore(): ClusterKVStore {
  const records = new Map<string, { value: string; version: number; expiresAt?: number }>();
  let monotonicVersion = 0;

  const pruneIfExpired = (key: string, now: number) => {
    const existing = records.get(key);
    if (existing && existing.expiresAt !== undefined && existing.expiresAt <= now) {
      records.delete(key);
      return undefined;
    }
    return existing;
  };

  const store: ClusterKVStore = {
    get(key: string, now = Date.now()) {
      const entry = pruneIfExpired(key, now);
      return entry ? Object.freeze({ ...entry }) : undefined;
    },
    set(key: string, value: string, options: { readonly ttlMs?: number; readonly now?: number } = {}) {
      const now = options.now ?? Date.now();
      const version = ++monotonicVersion;
      const expiresAt = options.ttlMs !== undefined ? now + options.ttlMs : undefined;
      const entry: ClusterKVEntry = Object.freeze({
        value,
        version,
        ...(expiresAt !== undefined ? { expiresAt } : {})
      });
      records.set(key, { ...entry });
      return entry;
    },
    setIfNotExists(key: string, value: string, options: { readonly ttlMs?: number; readonly now?: number } = {}) {
      const now = options.now ?? Date.now();
      const current = pruneIfExpired(key, now);
      if (current) {
        return { acquired: false, entry: Object.freeze({ ...current }) };
      }
      const version = ++monotonicVersion;
      const expiresAt = options.ttlMs !== undefined ? now + options.ttlMs : undefined;
      const entry: ClusterKVEntry = Object.freeze({
        value,
        version,
        ...(expiresAt !== undefined ? { expiresAt } : {})
      });
      records.set(key, { ...entry });
      return { acquired: true, entry };
    },
    compareAndDelete(key: string, expectedValue: string, now = Date.now()) {
      const current = pruneIfExpired(key, now);
      if (!current || current.value !== expectedValue) return false;
      records.delete(key);
      return true;
    },
    increment(key: string, delta: number, options: { readonly windowMs: number; readonly now?: number }) {
      const now = options.now ?? Date.now();
      const current = pruneIfExpired(key, now);
      const version = ++monotonicVersion;
      if (!current) {
        const resetAt = now + options.windowMs;
        records.set(key, { value: String(delta), version, expiresAt: resetAt });
        return { count: delta, resetAt, version };
      }
      const nextCount = Number(current.value || '0') + delta;
      const resetAt = current.expiresAt ?? now + options.windowMs;
      records.set(key, { value: String(nextCount), version, expiresAt: resetAt });
      return { count: nextCount, resetAt, version };
    },
    delete(key: string) {
      records.delete(key);
    }
  };

  return Object.freeze(store);
}

export interface ClusterLeaseHandle {
  readonly resource: string;
  readonly ownerId: string;
  readonly fencingToken: number;
  readonly expiresAt: number;
  release(): Promise<boolean>;
}

export interface DistributedLockManager {
  acquire(resource: string, options?: { readonly ttlMs?: number; readonly ownerId?: string; readonly now?: number }): Promise<ClusterLeaseHandle | undefined>;
  withLock<TResult>(
    resource: string,
    fn: (lease: ClusterLeaseHandle) => Awaitable<TResult>,
    options?: { readonly ttlMs?: number; readonly ownerId?: string }
  ): Promise<{ readonly executed: true; readonly fencingToken: number; readonly result: TResult } | { readonly executed: false }>;
}

/**
 * Distributed lock manager with monotonic fencing tokens and atomic compare-and-delete release.
 */
export function createDistributedLockManager(kv: ClusterKVStore): DistributedLockManager {
  const manager: DistributedLockManager = {
    async acquire(resource: string, options: { readonly ttlMs?: number; readonly ownerId?: string; readonly now?: number } = {}) {
      const ttlMs = options.ttlMs ?? 30_000;
      const ownerId = options.ownerId ?? randomUUID();
      const now = options.now ?? Date.now();
      const lockKey = `vx:lock:${resource}`;
      const outcome = await kv.setIfNotExists(lockKey, ownerId, { ttlMs, now });
      if (!outcome.acquired) return undefined;
      const expiresAt = outcome.entry.expiresAt ?? now + ttlMs;
      const fencingToken = outcome.entry.version;
      return Object.freeze({
        resource,
        ownerId,
        fencingToken,
        expiresAt,
        async release() {
          return kv.compareAndDelete(lockKey, ownerId);
        }
      });
    },
    async withLock<TResult>(
      resource: string,
      fn: (lease: ClusterLeaseHandle) => Awaitable<TResult>,
      options: { readonly ttlMs?: number; readonly ownerId?: string } = {}
    ) {
      const lease = await manager.acquire(resource, options);
      if (!lease) return Object.freeze({ executed: false as const });
      try {
        const result = await fn(lease);
        return Object.freeze({
          executed: true as const,
          fencingToken: lease.fencingToken,
          result
        });
      } finally {
        await lease.release();
      }
    }
  };
  return Object.freeze(manager);
}

export interface ClusterPubSubMessage<TPayload = unknown> {
  readonly channel: string;
  readonly originNodeId: string;
  readonly messageId: string;
  readonly timestamp: number;
  readonly payload: TPayload;
}

export interface ClusterPubSubBus {
  publish<TPayload = unknown>(channel: string, payload: TPayload, originNodeId?: string): Promise<void>;
  subscribe<TPayload = unknown>(
    channel: string,
    listener: (message: ClusterPubSubMessage<TPayload>) => Awaitable<void>,
    options?: { readonly ignoreNodeId?: string }
  ): () => void;
}

export function createClusterPubSubBus(): ClusterPubSubBus {
  const listenersByChannel = new Map<
    string,
    Set<{
      readonly ignoreNodeId?: string;
      readonly handler: (message: ClusterPubSubMessage<any>) => Awaitable<void>;
    }>
  >();

  const bus: ClusterPubSubBus = {
    async publish<TPayload = unknown>(channel: string, payload: TPayload, originNodeId = 'local') {
      const set = listenersByChannel.get(channel);
      if (!set || set.size === 0) return;
      const message: ClusterPubSubMessage<TPayload> = Object.freeze({
        channel,
        originNodeId,
        messageId: randomUUID(),
        timestamp: Date.now(),
        payload
      });
      for (const sub of [...set]) {
        if (sub.ignoreNodeId && sub.ignoreNodeId === originNodeId) continue;
        await sub.handler(message);
      }
    },
    subscribe<TPayload = unknown>(
      channel: string,
      listener: (message: ClusterPubSubMessage<TPayload>) => Awaitable<void>,
      options: { readonly ignoreNodeId?: string } = {}
    ) {
      let set = listenersByChannel.get(channel);
      if (!set) {
        set = new Set();
        listenersByChannel.set(channel, set);
      }
      const entry = {
        ...(options.ignoreNodeId ? { ignoreNodeId: options.ignoreNodeId } : {}),
        handler: listener
      };
      set.add(entry);
      return () => {
        set?.delete(entry);
      };
    }
  };

  return Object.freeze(bus);
}

export interface ClusterRenderCacheBridge {
  readonly nodeId: string;
  broadcastInvalidation(input: RenderFabricInvalidationInput): Promise<void>;
  close(): void;
}

/**
 * Synchronizes Render Fabric cache tag/query/path invalidations across a multi-node VX cluster.
 */
export function createClusterRenderCacheBridge(options: {
  readonly bus: ClusterPubSubBus;
  readonly nodeId?: string;
  readonly channel?: string;
  readonly onRemoteInvalidate?: (input: RenderFabricInvalidationInput, originNodeId: string) => Awaitable<void>;
}): ClusterRenderCacheBridge {
  const nodeId = options.nodeId ?? `vx-node-${randomUUID().slice(0, 8)}`;
  const channel = options.channel ?? 'vx:render-fabric:invalidate';

  const unsubscribe = options.bus.subscribe<RenderFabricInvalidationInput>(
    channel,
    async (message) => {
      if (options.onRemoteInvalidate) {
        await options.onRemoteInvalidate(message.payload, message.originNodeId);
      } else {
        await invalidateRenderCache(message.payload);
      }
    },
    { ignoreNodeId: nodeId }
  );

  return Object.freeze({
    nodeId,
    async broadcastInvalidation(input: RenderFabricInvalidationInput) {
      await options.bus.publish(channel, input, nodeId);
    },
    close() {
      unsubscribe();
    }
  });
}

/**
 * Cluster-wide `SessionStore` backed by `ClusterKVStore`.
 */
export function createClusterSessionStore<TData extends Record<string, unknown> = Record<string, unknown>>(
  kv: ClusterKVStore,
  options: { readonly keyPrefix?: string; readonly now?: () => number } = {}
): SessionStore<TData> {
  const prefix = options.keyPrefix ?? 'vx:session:';
  const nowFn = options.now ?? Date.now;
  const store: SessionStore<TData> = {
    async get(id: string): Promise<SessionRecord<TData> | undefined> {
      const entry = await kv.get(`${prefix}${id}`, nowFn());
      if (!entry) return undefined;
      const parsed = JSON.parse(entry.value) as SessionRecord<TData>;
      if (parsed.expiresAt <= nowFn()) {
        await kv.delete(`${prefix}${id}`);
        return undefined;
      }
      return parsed;
    },
    async set(record: SessionRecord<TData>): Promise<void> {
      const ttlMs = Math.max(1, record.expiresAt - nowFn());
      await kv.set(`${prefix}${record.id}`, JSON.stringify(record), { ttlMs, now: nowFn() });
    },
    async delete(id: string): Promise<void> {
      await kv.delete(`${prefix}${id}`);
    },
    async touch(id: string, expiresAt: number): Promise<void> {
      const existing = await store.get(id);
      if (!existing) return;
      await store.set({ ...existing, expiresAt });
    }
  };
  return Object.freeze(store);
}

/**
 * Cluster-wide `RateLimiter` backed by atomic `ClusterKVStore.increment` counters.
 */
export function createClusterRateLimiter(
  kv: ClusterKVStore,
  options: { readonly limit: number; readonly windowMs: number; readonly keyPrefix?: string }
): RateLimiter {
  const prefix = options.keyPrefix ?? 'vx:ratelimit:';
  return Object.freeze({
    async consume(key: string, cost = 1, now = Date.now()): Promise<RateLimitDecision> {
      const { count, resetAt } = await kv.increment(`${prefix}${key}`, cost, {
        windowMs: options.windowMs,
        now
      });
      const remaining = Math.max(0, options.limit - count);
      const allowed = count <= options.limit;
      return Object.freeze({
        allowed,
        limit: options.limit,
        remaining,
        resetAt,
        ...(!allowed ? { retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)) } : {})
      });
    }
  });
}

export interface DurableJobRecord<TPayload = unknown> {
  readonly id: string;
  readonly name: string;
  readonly payload: TPayload;
  readonly status: 'queued' | 'running' | 'completed' | 'dead_letter';
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly leaseOwner?: string;
  readonly leaseExpiresAt?: number;
  readonly lastError?: string;
  readonly updatedAt: number;
}

export interface DurableJobStoreDriver {
  insert(record: DurableJobRecord): Awaitable<void>;
  getById(id: string): Awaitable<DurableJobRecord | undefined>;
  claimNextQueued(workerId: string, leaseExpiresAt: number, now: number): Awaitable<DurableJobRecord | undefined>;
  markCompleted(id: string, now: number): Awaitable<void>;
  markFailedOrRequeue(id: string, nextStatus: 'queued' | 'dead_letter', error: string, now: number): Awaitable<void>;
  recoverStale(now: number): Awaitable<number>;
  listDeadLetter(): Awaitable<readonly DurableJobRecord[]>;
  replayDeadLetter(id: string, now: number): Awaitable<boolean>;
}

/**
 * Creates a memory/ORM-compatible `DurableJobStoreDriver` (can be backed by Prisma, Drizzle, TypeORM, Redis, or in-memory state).
 */
export function createMemoryDurableJobStore(): DurableJobStoreDriver {
  const jobs = new Map<string, DurableJobRecord>();
  const store: DurableJobStoreDriver = {
    insert(record: DurableJobRecord) {
      jobs.set(record.id, Object.freeze({ ...record }));
    },
    getById(id: string) {
      return jobs.get(id);
    },
    claimNextQueued(workerId: string, leaseExpiresAt: number, now: number) {
      const candidates = [...jobs.values()]
        .filter((j) => j.status === 'queued')
        .sort((a, b) => a.updatedAt - b.updatedAt);
      const first = candidates[0];
      if (!first) return undefined;
      const claimed: DurableJobRecord = Object.freeze({
        ...first,
        status: 'running',
        attempt: first.attempt + 1,
        leaseOwner: workerId,
        leaseExpiresAt,
        updatedAt: now
      });
      jobs.set(first.id, claimed);
      return claimed;
    },
    markCompleted(id: string, now: number) {
      const current = jobs.get(id);
      if (!current) return;
      const { leaseOwner: _lo, leaseExpiresAt: _le, ...rest } = current;
      jobs.set(id, Object.freeze({ ...rest, status: 'completed', updatedAt: now }));
    },
    markFailedOrRequeue(id: string, nextStatus: 'queued' | 'dead_letter', error: string, now: number) {
      const current = jobs.get(id);
      if (!current) return;
      const { leaseOwner: _lo, leaseExpiresAt: _le, ...rest } = current;
      jobs.set(id, Object.freeze({ ...rest, status: nextStatus, lastError: error, updatedAt: now }));
    },
    recoverStale(now: number) {
      let count = 0;
      for (const [id, rec] of jobs) {
        if (rec.status === 'running' && rec.leaseExpiresAt !== undefined && rec.leaseExpiresAt <= now) {
          const nextStatus = rec.attempt >= rec.maxAttempts ? 'dead_letter' : 'queued';
          const { leaseOwner: _lo, leaseExpiresAt: _le, ...rest } = rec;
          jobs.set(id, Object.freeze({ ...rest, status: nextStatus, updatedAt: now }));
          count += 1;
        }
      }
      return count;
    },
    listDeadLetter() {
      return Object.freeze(
        [...jobs.values()]
          .filter((j) => j.status === 'dead_letter')
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    },
    replayDeadLetter(id: string, now: number) {
      const current = jobs.get(id);
      if (!current || current.status !== 'dead_letter') return false;
      const { lastError: _err, leaseOwner: _lo, leaseExpiresAt: _le, ...rest } = current;
      jobs.set(id, Object.freeze({ ...rest, status: 'queued', attempt: 0, updatedAt: now }));
      return true;
    }
  };
  return Object.freeze(store);
}

export interface DurableJobQueue {
  enqueue<TPayload>(
    job: string | JobDefinition<TPayload, any>,
    payload: TPayload,
    options?: { readonly id?: string; readonly maxAttempts?: number }
  ): Promise<string>;
  processNext(now?: number): Promise<DurableJobRecord | undefined>;
  recoverStaleJobs(now?: number): Promise<number>;
  listDeadLetterJobs(): Promise<readonly DurableJobRecord[]>;
  replayDeadLetterJob(jobId: string): Promise<boolean>;
}

/**
 * Durable job queue with stale-lease recovery and Dead-Letter Queue (DLQ), backed by any `DurableJobStoreDriver` (ORM/Redis/Memory).
 */
export function createDurableJobQueue(options: {
  readonly store?: DurableJobStoreDriver;
  readonly definitions: readonly JobDefinition<any, any>[];
  readonly container?: ServiceContainer;
  readonly workerId?: string;
  readonly leaseMs?: number;
}): DurableJobQueue {
  const store = options.store ?? createMemoryDurableJobStore();
  const workerId = options.workerId ?? `vx-worker-${randomUUID().slice(0, 8)}`;
  const leaseMs = options.leaseMs ?? 30_000;
  const defs = new Map<string, JobDefinition<any, any>>(options.definitions.map((d) => [d.name, d]));

  const queue: DurableJobQueue = {
    async enqueue<TPayload>(
      job: string | JobDefinition<TPayload, any>,
      payload: TPayload,
      enqueueOptions: { readonly id?: string; readonly maxAttempts?: number } = {}
    ) {
      const name = typeof job === 'string' ? job : job.name;
      const def = defs.get(name);
      if (!def) throw new Error(`Unknown durable job '${name}'.`);
      const validated = def.schema
        ? ((await validateWithSchema(def.schema, payload, { source: 'job' })) as TPayload)
        : payload;
      const id = enqueueOptions.id ?? randomUUID();
      const maxAttempts = enqueueOptions.maxAttempts ?? def.retry?.maxAttempts ?? 3;
      const now = Date.now();
      await store.insert({
        id,
        name,
        payload: validated,
        status: 'queued',
        attempt: 0,
        maxAttempts,
        updatedAt: now
      });
      return id;
    },
    async recoverStaleJobs(now = Date.now()) {
      return store.recoverStale(now);
    },
    async processNext(now = Date.now()) {
      await queue.recoverStaleJobs(now);
      const claimed = await store.claimNextQueued(workerId, now + leaseMs, now);
      if (!claimed) return undefined;

      const def = defs.get(claimed.name)!;
      try {
        await def.handler(claimed.payload, {
          jobId: claimed.id,
          attempt: claimed.attempt
        });
        await store.markCompleted(claimed.id, Date.now());
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const nextStatus = claimed.attempt >= claimed.maxAttempts ? 'dead_letter' : 'queued';
        await store.markFailedOrRequeue(claimed.id, nextStatus, message, Date.now());
      }

      return store.getById(claimed.id);
    },
    async listDeadLetterJobs() {
      return store.listDeadLetter();
    },
    async replayDeadLetterJob(jobId: string) {
      return store.replayDeadLetter(jobId, Date.now());
    }
  };

  return Object.freeze(queue);
}
