import type {
  ServerFragmentCacheEntry,
  ServerFragmentCacheLease,
  ServerFragmentCacheStore
} from '@vx-foundation/runtime/server';

import { DEFAULT_FRAGMENT_CACHE_MAX_ENTRIES, evictOverflow, resolveMaxEntries, touchEntry, type MemoryCacheStoreOptions } from './memory-bounds.js';

export type MaybePromise<T> = T | Promise<T>;

export interface RenderFragmentCacheStore extends ServerFragmentCacheStore {
  delete(key: string): MaybePromise<boolean>;
  clear(): MaybePromise<void>;
  invalidateFragment(fragmentId: string): MaybePromise<number>;
  invalidateTags(tags: readonly string[]): MaybePromise<number>;
}

interface LeaseRecord {
  token: symbol;
  expiresAt: number;
}

/** Process-local reference implementation. Deployments can replace it with a distributed store. */
export class MemoryRenderFragmentCacheStore implements RenderFragmentCacheStore {
  readonly #entries = new Map<string, ServerFragmentCacheEntry>();
  readonly #tagIndex = new Map<string, Set<string>>();
  readonly #fragmentIndex = new Map<string, Set<string>>();
  readonly #leases = new Map<string, LeaseRecord>();
  readonly #maxEntries: number;

  constructor(options: MemoryCacheStoreOptions = {}) {
    this.#maxEntries = resolveMaxEntries(options, DEFAULT_FRAGMENT_CACHE_MAX_ENTRIES);
  }

  get(key: string): ServerFragmentCacheEntry | undefined {
    return touchEntry(this.#entries, key);
  }

  set(key: string, entry: ServerFragmentCacheEntry): void {
    const previous = this.#entries.get(key);
    if (previous) this.#removeIndexes(key, previous);
    this.#entries.set(key, entry);
    addIndex(this.#fragmentIndex, entry.fragmentId, key);
    for (const tag of entry.tags) addIndex(this.#tagIndex, tag, key);
    evictOverflow(this.#entries, this.#maxEntries, (oldest) => this.delete(oldest));
  }

  delete(key: string): boolean {
    const entry = this.#entries.get(key);
    if (!entry) return false;
    this.#entries.delete(key);
    this.#removeIndexes(key, entry);
    this.#leases.delete(key);
    return true;
  }

  clear(): void {
    this.#entries.clear();
    this.#tagIndex.clear();
    this.#fragmentIndex.clear();
    this.#leases.clear();
  }

  invalidateFragment(fragmentId: string): number {
    const keys = new Set(this.#fragmentIndex.get(fragmentId) ?? []);
    let count = 0;
    for (const key of keys) if (this.delete(key)) count += 1;
    return count;
  }

  invalidateTags(tags: readonly string[]): number {
    const keys = new Set<string>();
    for (const tag of uniqueStrings(tags)) for (const key of this.#tagIndex.get(tag) ?? []) keys.add(key);
    let count = 0;
    for (const key of keys) if (this.delete(key)) count += 1;
    return count;
  }

  tryAcquireLease(key: string, ttlMs: number): ServerFragmentCacheLease | undefined {
    const now = Date.now();
    const current = this.#leases.get(key);
    if (current && current.expiresAt > now) return undefined;
    const token = Symbol(key);
    let expiresAt = now + Math.max(1, ttlMs);
    this.#leases.set(key, { token, expiresAt });
    let released = false;
    return {
      get expiresAt() { return expiresAt; },
      renew: (nextTtlMs: number) => {
        if (released || this.#leases.get(key)?.token !== token) return false;
        expiresAt = Date.now() + Math.max(1, nextTtlMs);
        this.#leases.set(key, { token, expiresAt });
        return true;
      },
      release: () => {
        if (released) return;
        released = true;
        if (this.#leases.get(key)?.token === token) this.#leases.delete(key);
      }
    };
  }

  #removeIndexes(key: string, entry: ServerFragmentCacheEntry): void {
    removeIndex(this.#fragmentIndex, entry.fragmentId, key);
    for (const tag of entry.tags) removeIndex(this.#tagIndex, tag, key);
  }
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function addIndex(index: Map<string, Set<string>>, name: string, key: string): void {
  const values = index.get(name) ?? new Set<string>();
  values.add(key);
  index.set(name, values);
}

function removeIndex(index: Map<string, Set<string>>, name: string, key: string): void {
  const values = index.get(name);
  if (!values) return;
  values.delete(key);
  if (values.size === 0) index.delete(name);
}
