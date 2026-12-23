/**
 * Shared capacity policy for the process-local cache stores.
 *
 * Cache keys include request-controlled input (path and query string), so an unbounded
 * in-memory store lets any anonymous client grow the server heap without limit.
 */

export interface MemoryCacheStoreOptions {
  /** Maximum retained entries. The least recently used entry is evicted first. */
  readonly maxEntries?: number;
}

export const DEFAULT_RENDER_CACHE_MAX_ENTRIES = 1_000;
export const DEFAULT_NAVIGATION_PAYLOAD_CACHE_MAX_ENTRIES = 2_000;
export const DEFAULT_FRAGMENT_CACHE_MAX_ENTRIES = 5_000;

export function resolveMaxEntries(options: MemoryCacheStoreOptions | undefined, fallback: number): number {
  const value = options?.maxEntries ?? fallback;
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError('VX memory cache maxEntries must be a positive safe integer.');
  }
  return value;
}

/** Reads an entry and marks it as most recently used. */
export function touchEntry<T>(entries: Map<string, T>, key: string): T | undefined {
  const entry = entries.get(key);
  if (entry === undefined) return undefined;
  entries.delete(key);
  entries.set(key, entry);
  return entry;
}

/** Evicts least recently used entries until the store is within capacity. */
export function evictOverflow<T>(entries: Map<string, T>, maxEntries: number, remove: (key: string) => unknown): void {
  while (entries.size > maxEntries) {
    const oldest = entries.keys().next();
    if (oldest.done) return;
    remove(oldest.value);
  }
}
