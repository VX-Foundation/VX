import { deserializeServerValue, serializeServerValue, type ServerFragmentCacheEntry, type ServerFragmentCacheLease } from '@vx-foundation/runtime/server';
import type { RenderCacheEntry, RenderCacheStore } from './cache.js';
import type { RenderFragmentCacheStore } from './fragment-cache.js';
import type { NavigationPayloadCacheEntry, NavigationPayloadCacheStore } from './navigation-payload.js';

export type SharedCacheNamespace = 'route' | 'fragment' | 'payload';
export type SharedCacheIndex = 'path' | 'route' | 'fragment' | 'tag';
export type MaybePromise<T> = T | Promise<T>;

export interface SharedCacheRecord {
  readonly value: string;
  readonly version: number;
  readonly indexes: Readonly<Partial<Record<SharedCacheIndex, readonly string[]>>>;
}

/**
 * Provider-neutral atomic backend for Render Fabric caches.
 * Implementations backed by Redis/KV/SQL must make put/delete/invalidate index changes atomic.
 */
export interface SharedCacheBackend {
  get(namespace: SharedCacheNamespace, key: string): MaybePromise<SharedCacheRecord | undefined>;
  put(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): MaybePromise<void>;
  delete(namespace: SharedCacheNamespace, key: string): MaybePromise<boolean>;
  clear(namespace: SharedCacheNamespace): MaybePromise<void>;
  invalidate(namespace: SharedCacheNamespace, index: SharedCacheIndex, values: readonly string[]): MaybePromise<number>;
  tryAcquireLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): MaybePromise<boolean>;
  renewLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): MaybePromise<boolean>;
  releaseLease(namespace: SharedCacheNamespace, key: string, owner: string): MaybePromise<void>;
  /** Optional efficient wait primitive. If omitted the VX store falls back to bounded polling. */
  waitForVersion?(namespace: SharedCacheNamespace, key: string, afterVersion: number, timeoutMs: number): MaybePromise<SharedCacheRecord | undefined>;
}

interface LeaseRecord { owner: string; expiresAt: number; }
interface Waiter { afterVersion: number; resolve(record: SharedCacheRecord | undefined): void; timer: ReturnType<typeof setTimeout>; }

/** Process-local reference backend. Sharing one instance simulates a distributed backend across VX server instances. */
export class MemorySharedCacheBackend implements SharedCacheBackend {
  readonly #records = new Map<SharedCacheNamespace, Map<string, SharedCacheRecord>>();
  readonly #indexes = new Map<SharedCacheNamespace, Map<SharedCacheIndex, Map<string, Set<string>>>>();
  readonly #leases = new Map<string, LeaseRecord>();
  readonly #waiters = new Map<string, Set<Waiter>>();

  get(namespace: SharedCacheNamespace, key: string): SharedCacheRecord | undefined { return this.#records.get(namespace)?.get(key); }

  put(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): void {
    const entries = this.#recordsFor(namespace);
    const previous = entries.get(key);
    if (previous) this.#removeIndexes(namespace, key, previous);
    const normalized = freezeRecord(record);
    entries.set(key, normalized);
    this.#addIndexes(namespace, key, normalized);
    this.#notify(namespace, key, normalized);
  }

  delete(namespace: SharedCacheNamespace, key: string): boolean {
    const entries = this.#records.get(namespace);
    const previous = entries?.get(key);
    if (!previous) return false;
    entries!.delete(key);
    this.#removeIndexes(namespace, key, previous);
    return true;
  }

  clear(namespace: SharedCacheNamespace): void {
    this.#records.delete(namespace);
    this.#indexes.delete(namespace);
    for (const key of [...this.#leases.keys()]) if (key.startsWith(`${namespace}:`)) this.#leases.delete(key);
  }

  invalidate(namespace: SharedCacheNamespace, index: SharedCacheIndex, values: readonly string[]): number {
    const keys = new Set<string>();
    const indexMap = this.#indexes.get(namespace)?.get(index);
    for (const value of clean(values)) for (const key of indexMap?.get(value) ?? []) keys.add(key);
    let count = 0;
    for (const key of keys) if (this.delete(namespace, key)) count += 1;
    return count;
  }

  tryAcquireLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): boolean {
    const leaseKey = `${namespace}:${key}`;
    const now = Date.now();
    const current = this.#leases.get(leaseKey);
    if (current && current.expiresAt > now && current.owner !== owner) return false;
    this.#leases.set(leaseKey, { owner, expiresAt: now + clampTtl(ttlMs) });
    return true;
  }

  renewLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): boolean {
    const leaseKey = `${namespace}:${key}`;
    const current = this.#leases.get(leaseKey);
    if (!current || current.owner !== owner || current.expiresAt <= Date.now()) return false;
    current.expiresAt = Date.now() + clampTtl(ttlMs);
    return true;
  }

  releaseLease(namespace: SharedCacheNamespace, key: string, owner: string): void {
    const leaseKey = `${namespace}:${key}`;
    if (this.#leases.get(leaseKey)?.owner === owner) this.#leases.delete(leaseKey);
  }

  waitForVersion(namespace: SharedCacheNamespace, key: string, afterVersion: number, timeoutMs: number): Promise<SharedCacheRecord | undefined> {
    const current = this.get(namespace, key);
    if (current && current.version > afterVersion) return Promise.resolve(current);
    return new Promise((resolve) => {
      const waiterKey = `${namespace}:${key}`;
      const waiters = this.#waiters.get(waiterKey) ?? new Set<Waiter>();
      const waiter: Waiter = {
        afterVersion,
        resolve: (record) => { clearTimeout(waiter.timer); resolve(record); },
        timer: setTimeout(() => { waiters.delete(waiter); if (waiters.size === 0) this.#waiters.delete(waiterKey); resolve(this.get(namespace, key)); }, Math.max(1, timeoutMs))
      };
      waiters.add(waiter);
      this.#waiters.set(waiterKey, waiters);
    });
  }

  #recordsFor(namespace: SharedCacheNamespace): Map<string, SharedCacheRecord> {
    const records = this.#records.get(namespace) ?? new Map<string, SharedCacheRecord>();
    this.#records.set(namespace, records);
    return records;
  }

  #indexFor(namespace: SharedCacheNamespace, index: SharedCacheIndex): Map<string, Set<string>> {
    const namespaceIndexes = this.#indexes.get(namespace) ?? new Map<SharedCacheIndex, Map<string, Set<string>>>();
    this.#indexes.set(namespace, namespaceIndexes);
    const values = namespaceIndexes.get(index) ?? new Map<string, Set<string>>();
    namespaceIndexes.set(index, values);
    return values;
  }

  #addIndexes(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): void {
    for (const [index, values] of Object.entries(record.indexes) as [SharedCacheIndex, readonly string[]][]) {
      const map = this.#indexFor(namespace, index);
      for (const value of clean(values)) {
        const keys = map.get(value) ?? new Set<string>();
        keys.add(key);
        map.set(value, keys);
      }
    }
  }

  #removeIndexes(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): void {
    for (const [index, values] of Object.entries(record.indexes) as [SharedCacheIndex, readonly string[]][]) {
      const map = this.#indexes.get(namespace)?.get(index);
      if (!map) continue;
      for (const value of clean(values)) {
        const keys = map.get(value);
        if (!keys) continue;
        keys.delete(key);
        if (keys.size === 0) map.delete(value);
      }
    }
  }

  #notify(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): void {
    const waiterKey = `${namespace}:${key}`;
    const waiters = this.#waiters.get(waiterKey);
    if (!waiters) return;
    for (const waiter of [...waiters]) {
      if (record.version <= waiter.afterVersion) continue;
      waiters.delete(waiter);
      waiter.resolve(record);
    }
    if (waiters.size === 0) this.#waiters.delete(waiterKey);
  }
}

abstract class SharedStoreBase<T extends { key: string; version: number }> {
  protected constructor(protected readonly backend: SharedCacheBackend, protected readonly namespace: SharedCacheNamespace) {}
  protected abstract indexes(entry: T): SharedCacheRecord['indexes'];

  async get(key: string): Promise<T | undefined> {
    const record = await this.backend.get(this.namespace, key);
    return record ? deserializeServerValue(record.value) as T : undefined;
  }

  async set(key: string, entry: T): Promise<void> {
    await this.backend.put(this.namespace, key, { value: serializeServerValue(entry), version: entry.version, indexes: this.indexes(entry) });
  }

  async delete(key: string): Promise<boolean> { return await this.backend.delete(this.namespace, key); }
  async clear(): Promise<void> { await this.backend.clear(this.namespace); }

  async tryAcquireLease(key: string, ttlMs: number): Promise<ServerFragmentCacheLease | undefined> {
    const owner = crypto.randomUUID();
    if (!(await this.backend.tryAcquireLease(this.namespace, key, owner, ttlMs))) return undefined;
    let released = false;
    let expiresAt = Date.now() + clampTtl(ttlMs);
    return {
      get expiresAt() { return expiresAt; },
      renew: async (nextTtlMs: number) => {
        if (released) return false;
        const ok = await this.backend.renewLease(this.namespace, key, owner, nextTtlMs);
        if (ok) expiresAt = Date.now() + clampTtl(nextTtlMs);
        return ok;
      },
      release: async () => {
        if (released) return;
        released = true;
        await this.backend.releaseLease(this.namespace, key, owner);
      }
    };
  }

  async waitForEntry(key: string, afterVersion: number, timeoutMs: number): Promise<T | undefined> {
    if (this.backend.waitForVersion) {
      const record = await this.backend.waitForVersion(this.namespace, key, afterVersion, timeoutMs);
      return record ? deserializeServerValue(record.value) as T : undefined;
    }
    const deadline = Date.now() + Math.max(1, timeoutMs);
    let delay = 15;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const entry = await this.get(key);
      if (entry && entry.version > afterVersion) return entry;
      delay = Math.min(100, delay * 2);
    }
    return this.get(key);
  }
}

export class SharedRenderCacheStore extends SharedStoreBase<RenderCacheEntry> implements RenderCacheStore {
  constructor(backend: SharedCacheBackend) { super(backend, 'route'); }
  protected indexes(entry: RenderCacheEntry): SharedCacheRecord['indexes'] { return freezeIndexes({ path: [entry.pathname], ...(entry.routeId ? { route: [entry.routeId] } : {}), tag: entry.tags }); }
  invalidatePath(pathname: string): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'path', [pathname]); }
  invalidateRoute(routeId: string): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'route', [routeId]); }
  invalidateTags(tags: readonly string[]): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'tag', tags); }
}

export class SharedRenderFragmentCacheStore extends SharedStoreBase<ServerFragmentCacheEntry> implements RenderFragmentCacheStore {
  constructor(backend: SharedCacheBackend) { super(backend, 'fragment'); }
  protected indexes(entry: ServerFragmentCacheEntry): SharedCacheRecord['indexes'] { return freezeIndexes({ fragment: [entry.fragmentId], tag: entry.tags }); }
  invalidateFragment(fragmentId: string): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'fragment', [fragmentId]); }
  invalidateTags(tags: readonly string[]): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'tag', tags); }
}

export class SharedNavigationPayloadCacheStore extends SharedStoreBase<NavigationPayloadCacheEntry> implements NavigationPayloadCacheStore {
  constructor(backend: SharedCacheBackend) { super(backend, 'payload'); }
  protected indexes(entry: NavigationPayloadCacheEntry): SharedCacheRecord['indexes'] { return freezeIndexes({ path: [entry.pathname], route: [entry.routeId], tag: entry.tags }); }
  invalidatePath(pathname: string): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'path', [pathname]); }
  invalidateRoute(routeId: string): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'route', [routeId]); }
  invalidateTags(tags: readonly string[]): MaybePromise<number> { return this.backend.invalidate(this.namespace, 'tag', tags); }
}

export function createSharedRenderCacheStores(backend: SharedCacheBackend): Readonly<{
  route: SharedRenderCacheStore;
  fragment: SharedRenderFragmentCacheStore;
  payload: SharedNavigationPayloadCacheStore;
}> {
  return Object.freeze({
    route: new SharedRenderCacheStore(backend),
    fragment: new SharedRenderFragmentCacheStore(backend),
    payload: new SharedNavigationPayloadCacheStore(backend)
  });
}

function freezeRecord(record: SharedCacheRecord): SharedCacheRecord {
  return Object.freeze({ value: record.value, version: record.version, indexes: freezeIndexes(record.indexes) });
}
function freezeIndexes(indexes: SharedCacheRecord['indexes']): SharedCacheRecord['indexes'] {
  const result: Partial<Record<SharedCacheIndex, readonly string[]>> = {};
  for (const [name, values] of Object.entries(indexes) as [SharedCacheIndex, readonly string[]][]) result[name] = Object.freeze(clean(values));
  return Object.freeze(result);
}
function clean(values: readonly string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(); }
function clampTtl(ttlMs: number): number { return Math.max(1, Math.min(24 * 60 * 60_000, Math.floor(ttlMs))); }
