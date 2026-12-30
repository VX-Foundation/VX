import type { DehydratedQueryState } from '@vx-foundation/runtime/client';
import type { ServerFragmentCacheLease } from '@vx-foundation/runtime/server';
import type { RouteCachePolicy } from '../types.js';

import { DEFAULT_NAVIGATION_PAYLOAD_CACHE_MAX_ENTRIES, evictOverflow, resolveMaxEntries, touchEntry, type MemoryCacheStoreOptions } from './memory-bounds.js';

export type MaybePromise<T> = T | Promise<T>;
export type NavigationPayloadCacheState = 'fresh' | 'stale' | 'expired';
export type NavigationPayloadCacheStatus = 'hit' | 'miss' | 'stale' | 'revalidated' | 'stale-if-error' | 'bypass';

export interface NavigationPayloadRedirect {
  readonly redirect: string;
  readonly status?: number;
  readonly replace?: boolean;
}

export interface NavigationPayload {
  readonly version: 1;
  readonly routeId: string;
  readonly href: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly queries: DehydratedQueryState;
  readonly fragmentIds: readonly string[];
  readonly tags: readonly string[];
  readonly middlewareResult?: false | NavigationPayloadRedirect;
}

export interface NavigationPayloadCacheEntry {
  readonly key: string;
  readonly routeId: string;
  readonly pathname: string;
  readonly body: string;
  readonly createdAt: number;
  readonly tags: readonly string[];
  readonly version: number;
}

export interface NavigationPayloadCacheStore {
  get(key: string): MaybePromise<NavigationPayloadCacheEntry | undefined>;
  set(key: string, entry: NavigationPayloadCacheEntry): MaybePromise<void>;
  delete(key: string): MaybePromise<boolean>;
  clear(): MaybePromise<void>;
  invalidatePath(pathname: string, scope?: 'page' | 'layout'): MaybePromise<number>;
  invalidateRoute(routeId: string): MaybePromise<number>;
  invalidateTags(tags: readonly string[]): MaybePromise<number>;
  tryAcquireLease?(key: string, ttlMs: number): MaybePromise<ServerFragmentCacheLease | undefined>;
  waitForEntry?(key: string, afterVersion: number, timeoutMs: number): MaybePromise<NavigationPayloadCacheEntry | undefined>;
}

export function createNavigationPayloadCacheEntry(input: Omit<NavigationPayloadCacheEntry, 'tags' | 'version'> & { tags?: readonly string[]; version?: number }): NavigationPayloadCacheEntry {
  return Object.freeze({
    ...input,
    tags: Object.freeze(clean(input.tags ?? [])),
    version: input.version ?? 1
  });
}

export function navigationPayloadCacheState(entry: NavigationPayloadCacheEntry, policy: RouteCachePolicy, now = Date.now()): NavigationPayloadCacheState {
  if (policy.strategy === 'immutable') return 'fresh';
  if (policy.strategy === 'none') return 'expired';
  const age = Math.max(0, now - entry.createdAt);
  const freshMs = (policy.freshSeconds ?? 0) * 1000;
  if (age < freshMs) return 'fresh';
  if (policy.strategy === 'swr' && age < freshMs + (policy.staleSeconds ?? 0) * 1000) return 'stale';
  return 'expired';
}


export function canServeNavigationPayloadStaleOnError(entry: NavigationPayloadCacheEntry, policy: RouteCachePolicy, now = Date.now()): boolean {
  const staleIfErrorMs = (policy.staleIfErrorSeconds ?? 0) * 1000;
  if (staleIfErrorMs <= 0 || policy.strategy === 'none' || policy.strategy === 'immutable') return false;
  const freshMs = (policy.freshSeconds ?? 0) * 1000;
  const swrMs = policy.strategy === 'swr' ? (policy.staleSeconds ?? 0) * 1000 : 0;
  return Math.max(0, now - entry.createdAt) < freshMs + swrMs + staleIfErrorMs;
}

export class MemoryNavigationPayloadCacheStore implements NavigationPayloadCacheStore {
  readonly #entries = new Map<string, NavigationPayloadCacheEntry>();
  readonly #pathIndex = new Map<string, Set<string>>();
  readonly #routeIndex = new Map<string, Set<string>>();
  readonly #tagIndex = new Map<string, Set<string>>();
  readonly #leases = new Map<string, { token: symbol; expiresAt: number }>();
  readonly #maxEntries: number;

  constructor(options: MemoryCacheStoreOptions = {}) {
    this.#maxEntries = resolveMaxEntries(options, DEFAULT_NAVIGATION_PAYLOAD_CACHE_MAX_ENTRIES);
  }

  get(key: string): NavigationPayloadCacheEntry | undefined { return touchEntry(this.#entries, key); }

  set(key: string, entry: NavigationPayloadCacheEntry): void {
    const previous = this.#entries.get(key);
    if (previous) this.#removeIndexes(key, previous);
    const normalized = createNavigationPayloadCacheEntry({ ...entry, key });
    this.#entries.set(key, normalized);
    addIndex(this.#pathIndex, normalized.pathname, key);
    addIndex(this.#routeIndex, normalized.routeId, key);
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
    if (scope !== 'layout') return this.#invalidate(this.#pathIndex.get(pathname));
    const prefix = pathname === '/' ? '/' : `${stripTrailing(pathname, '/')}/`;
    const keys = new Set<string>();
    for (const [indexedPath, indexedKeys] of this.#pathIndex) {
      if (indexedPath === pathname || indexedPath.startsWith(prefix)) {
        for (const key of indexedKeys) keys.add(key);
      }
    }
    return this.#invalidate(keys);
  }
  invalidateRoute(routeId: string): number { return this.#invalidate(this.#routeIndex.get(routeId)); }

  invalidateTags(tags: readonly string[]): number {
    const keys = new Set<string>();
    for (const tag of clean(tags)) for (const key of this.#tagIndex.get(tag) ?? []) keys.add(key);
    return this.#invalidate(keys);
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

  async waitForEntry(key: string, afterVersion: number, timeoutMs: number): Promise<NavigationPayloadCacheEntry | undefined> {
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

  #invalidate(keys: ReadonlySet<string> | undefined): number {
    if (!keys || keys.size === 0) return 0;
    let count = 0;
    for (const key of [...keys]) if (this.delete(key)) count += 1;
    return count;
  }

  #removeIndexes(key: string, entry: NavigationPayloadCacheEntry): void {
    removeIndex(this.#pathIndex, entry.pathname, key);
    removeIndex(this.#routeIndex, entry.routeId, key);
    for (const tag of entry.tags) removeIndex(this.#tagIndex, tag, key);
  }
}

function clean(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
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
