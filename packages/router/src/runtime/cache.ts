import type { ServerFragmentCacheLease } from '@vx-foundation/runtime/server';
import type { RouteCachePolicy, RoutePolicy } from '../types.js';

import { DEFAULT_RENDER_CACHE_MAX_ENTRIES, evictOverflow, resolveMaxEntries, touchEntry, type MemoryCacheStoreOptions } from './memory-bounds.js';

export type RenderCacheState = 'fresh' | 'stale' | 'expired';
export type RenderCacheResponseStatus = 'hit' | 'miss' | 'stale' | 'revalidated' | 'stale-if-error';
export type MaybePromise<T> = T | Promise<T>;

export interface RenderCacheEntry {
  key: string;
  pathname: string;
  routeId?: string;
  body: string;
  status: number;
  headers: readonly (readonly [string, string])[];
  createdAt: number;
  tags: readonly string[];
  version: number;
}

export interface RenderCacheInvalidation {
  path?: string;
  pathScope?: 'page' | 'layout';
  paths?: readonly { readonly path: string; readonly scope?: 'page' | 'layout' }[];
  tags?: readonly string[];
  queries?: readonly string[];
}

export interface RenderCacheStore {
  get(key: string): MaybePromise<RenderCacheEntry | undefined>;
  set(key: string, entry: RenderCacheEntry): MaybePromise<void>;
  delete(key: string): MaybePromise<boolean>;
  clear(): MaybePromise<void>;
  invalidatePath(pathname: string, scope?: 'page' | 'layout'): MaybePromise<number>;
  invalidateRoute(routeId: string): MaybePromise<number>;
  invalidateTags(tags: readonly string[]): MaybePromise<number>;
  tryAcquireLease?(key: string, ttlMs: number): MaybePromise<ServerFragmentCacheLease | undefined>;
  waitForEntry?(key: string, afterVersion: number, timeoutMs: number): MaybePromise<RenderCacheEntry | undefined>;
}

export const NO_ROUTE_CACHE: RouteCachePolicy = Object.freeze({
  strategy: 'none',
  scope: 'public',
  tags: Object.freeze([]),
  vary: Object.freeze([])
});

export function resolveRouteCachePolicy(policy: RoutePolicy): RouteCachePolicy {
  if (policy.cache) return policy.cache;
  switch (policy.generation.mode) {
    case 'static':
      return Object.freeze({
        strategy: 'immutable',
        scope: 'public',
        tags: Object.freeze([]),
        vary: Object.freeze([])
      });
    case 'incremental':
      return Object.freeze({
        strategy: 'ttl',
        scope: 'public',
        freshSeconds: policy.generation.revalidateSeconds ?? 1,
        tags: Object.freeze([]),
        vary: Object.freeze([])
      });
    case 'dynamic':
      return NO_ROUTE_CACHE;
  }
}

export function renderCacheState(entry: RenderCacheEntry, policy: RouteCachePolicy, now = Date.now()): RenderCacheState {
  if (policy.strategy === 'immutable') return 'fresh';
  if (policy.strategy === 'none') return 'expired';
  const age = Math.max(0, now - entry.createdAt);
  const freshMs = (policy.freshSeconds ?? 0) * 1000;
  if (age < freshMs) return 'fresh';
  if (policy.strategy === 'swr' && age < freshMs + (policy.staleSeconds ?? 0) * 1000) return 'stale';
  return 'expired';
}

export function canServeStaleOnError(entry: RenderCacheEntry, policy: RouteCachePolicy, now = Date.now()): boolean {
  const staleIfErrorMs = (policy.staleIfErrorSeconds ?? 0) * 1000;
  if (staleIfErrorMs <= 0 || policy.strategy === 'none' || policy.strategy === 'immutable') return false;
  const freshMs = (policy.freshSeconds ?? 0) * 1000;
  const swrMs = policy.strategy === 'swr' ? (policy.staleSeconds ?? 0) * 1000 : 0;
  return Math.max(0, now - entry.createdAt) < freshMs + swrMs + staleIfErrorMs;
}

export function createRenderCacheEntry(input: Omit<RenderCacheEntry, 'tags' | 'version'> & { tags?: readonly string[]; version?: number }): RenderCacheEntry {
  return Object.freeze({
    ...input,
    headers: Object.freeze(input.headers.map(([name, value]) => Object.freeze([name, value] as const))),
    tags: Object.freeze(uniqueStrings(input.tags ?? [])),
    version: input.version ?? 1
  });
}

export class MemoryRenderCacheStore implements RenderCacheStore {
  readonly #entries = new Map<string, RenderCacheEntry>();
  readonly #pathIndex = new Map<string, Set<string>>();
  readonly #routeIndex = new Map<string, Set<string>>();
  readonly #tagIndex = new Map<string, Set<string>>();
  readonly #leases = new Map<string, { token: symbol; expiresAt: number }>();
  readonly #maxEntries: number;

  constructor(options: MemoryCacheStoreOptions = {}) {
    this.#maxEntries = resolveMaxEntries(options, DEFAULT_RENDER_CACHE_MAX_ENTRIES);
  }

  get(key: string): RenderCacheEntry | undefined {
    return touchEntry(this.#entries, key);
  }

  /** Reports whether a key is stored without refreshing its position in the eviction order. */
  has(key: string): boolean {
    return this.#entries.has(key);
  }

  get size(): number {
    return this.#entries.size;
  }

  set(key: string, entry: RenderCacheEntry): void {
    const previous = this.#entries.get(key);
    if (previous) this.#removeIndexes(key, previous);
    const normalized = createRenderCacheEntry({ ...entry, key });
    this.#entries.set(key, normalized);
    addIndex(this.#pathIndex, normalized.pathname, key);
    if (normalized.routeId) addIndex(this.#routeIndex, normalized.routeId, key);
    for (const tag of normalized.tags) addIndex(this.#tagIndex, tag, key);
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
    this.#pathIndex.clear();
    this.#routeIndex.clear();
    this.#tagIndex.clear();
    this.#leases.clear();
  }

  invalidatePath(pathname: string, scope: 'page' | 'layout' = 'page'): number {
    if (scope !== 'layout') {
      return this.#invalidateKeys(this.#pathIndex.get(pathname));
    }
    const prefix = pathname === '/' ? '/' : `${stripTrailing(pathname, '/')}/`;
    const keys = new Set<string>();
    for (const [indexedPath, indexedKeys] of this.#pathIndex) {
      if (indexedPath === pathname || indexedPath.startsWith(prefix)) {
        for (const key of indexedKeys) keys.add(key);
      }
    }
    return this.#invalidateKeys(keys);
  }

  invalidateRoute(routeId: string): number {
    return this.#invalidateKeys(this.#routeIndex.get(routeId));
  }

  invalidateTags(tags: readonly string[]): number {
    const keys = new Set<string>();
    for (const tag of uniqueStrings(tags)) {
      for (const key of this.#tagIndex.get(tag) ?? []) keys.add(key);
    }
    return this.#invalidateKeys(keys);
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

  async waitForEntry(key: string, afterVersion: number, timeoutMs: number): Promise<RenderCacheEntry | undefined> {
    const deadline = Date.now() + Math.max(1, timeoutMs);
    let delay = 10;
    while (Date.now() < deadline) {
      const current = this.get(key);
      if (current && current.version > afterVersion) return current;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(100, delay * 2);
    }
    const current = this.get(key);
    return current && current.version > afterVersion ? current : undefined;
  }

  #invalidateKeys(keys: ReadonlySet<string> | undefined): number {
    if (!keys || keys.size === 0) return 0;
    let count = 0;
    for (const key of [...keys]) if (this.delete(key)) count += 1;
    return count;
  }

  #removeIndexes(key: string, entry: RenderCacheEntry): void {
    removeIndex(this.#pathIndex, entry.pathname, key);
    if (entry.routeId) removeIndex(this.#routeIndex, entry.routeId, key);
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

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
