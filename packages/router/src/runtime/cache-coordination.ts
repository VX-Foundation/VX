import type { ServerFragmentCacheLease } from '@vx-foundation/runtime/server';

export interface LeaseAwareCacheStore<T> {
  tryAcquireLease?(key: string, ttlMs: number): ServerFragmentCacheLease | undefined | Promise<ServerFragmentCacheLease | undefined>;
  waitForEntry?(key: string, afterVersion: number, timeoutMs: number): T | undefined | Promise<T | undefined>;
}

export interface CacheLeaseOptions { ttlMs?: number | undefined; waitMs?: number | undefined; }

export async function acquireCacheRegeneration<T>(
  store: LeaseAwareCacheStore<T>, key: string, afterVersion: number, options: CacheLeaseOptions
): Promise<Readonly<{ lease?: ServerFragmentCacheLease; replacement?: T }>> {
  if (!store.tryAcquireLease) return Object.freeze({});
  const lease = await store.tryAcquireLease(key, cacheLeaseTtlMs(options));
  if (lease) return Object.freeze({ lease });
  const replacement = await store.waitForEntry?.(key, afterVersion, cacheLeaseWaitMs(options));
  return Object.freeze(replacement === undefined ? {} : { replacement });
}

export function cacheLeaseTtlMs(options: CacheLeaseOptions): number { return Math.max(1_000, options.ttlMs ?? 30_000); }
export function cacheLeaseWaitMs(options: CacheLeaseOptions): number { return Math.max(1, options.waitMs ?? 5_000); }

export function createBackgroundTaskCoordinator(external?: (task: Promise<void>) => void): Readonly<{
  schedule(task: Promise<void>, onScheduleError?: (error: unknown) => void): void;
  wait(): Promise<void>;
}> {
  const tasks = new Set<Promise<void>>();
  return Object.freeze({
    schedule(task, onScheduleError) {
      tasks.add(task);
      void task.finally(() => tasks.delete(task));
      if (external) { try { external(task); } catch (error) { onScheduleError?.(error); } }
      else void task;
    },
    async wait() { while (tasks.size > 0) await Promise.allSettled([...tasks]); }
  });
}
