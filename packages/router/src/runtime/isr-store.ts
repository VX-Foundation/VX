import { createHash } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { join, resolve } from 'node:path';
import type { ServerFragmentCacheLease } from '@vx-foundation/runtime/server';
import {
  MemoryRenderCacheStore,
  createRenderCacheEntry,
  type RenderCacheEntry,
  type RenderCacheStore
} from './cache.js';

export interface FileSystemRenderCacheStoreOptions {
  /** Directory where ISR cache artifacts are persisted (e.g. `.vx/cache/isr`). */
  readonly cacheDir: string;
  /** Maximum number of pages kept; older ones are evicted from memory and from disk. */
  readonly maxEntries?: number;
  /** Optional custom fs module (e.g. `memfs` in tests). */
  readonly fsModule?: Pick<
    typeof nodeFs,
    'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'unlinkSync' | 'readdirSync' | 'rmSync'
  >;
}

/**
 * Durable disk-backed Whole-Page ISR cache store for VX Render Fabric.
 * Combines fast in-memory lookup with atomic JSON persistence on disk so
 * pre-rendered (SSG/ISR) pages survive process restarts and support
 * background SWR regeneration as well as on-demand `invalidateServerPath`
 * (`page` and `layout` scopes) and `invalidateServerTags`.
 */
export class FileSystemRenderCacheStore implements RenderCacheStore {
  readonly #dir: string;
  readonly #fs: NonNullable<FileSystemRenderCacheStoreOptions['fsModule']>;
  readonly #memory: MemoryRenderCacheStore;
  readonly #keyToFile = new Map<string, string>();
  #hydrated = false;

  constructor(options: FileSystemRenderCacheStoreOptions) {
    this.#dir = resolve(options.cacheDir);
    this.#fs = options.fsModule ?? nodeFs;
    this.#memory = new MemoryRenderCacheStore(options.maxEntries === undefined ? {} : { maxEntries: options.maxEntries });
  }

  get(key: string): RenderCacheEntry | undefined {
    this.#ensureHydrated();
    return this.#memory.get(key);
  }

  set(key: string, entry: RenderCacheEntry): void {
    this.#ensureHydrated();
    const normalized = createRenderCacheEntry({ ...entry, key });
    this.#memory.set(key, normalized);
    this.#persistEntry(key, normalized);
    // The memory store evicts its oldest pages when full; their files must go with them.
    if (this.#keyToFile.size > this.#memory.size) this.#syncRemovedFiles();
  }

  delete(key: string): boolean {
    this.#ensureHydrated();
    const existed = this.#memory.delete(key);
    this.#removeFile(key);
    return existed;
  }

  clear(): void {
    this.#hydrated = true;
    this.#memory.clear();
    this.#keyToFile.clear();
    try {
      if (this.#fs.existsSync(this.#dir)) {
        this.#fs.rmSync(this.#dir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup race conditions
    }
  }

  invalidatePath(pathname: string, scope: 'page' | 'layout' = 'page'): number {
    this.#ensureHydrated();
    const count = this.#memory.invalidatePath(pathname, scope);
    this.#syncRemovedFiles();
    return count;
  }

  invalidateRoute(routeId: string): number {
    this.#ensureHydrated();
    const count = this.#memory.invalidateRoute(routeId);
    this.#syncRemovedFiles();
    return count;
  }

  invalidateTags(tags: readonly string[]): number {
    this.#ensureHydrated();
    const count = this.#memory.invalidateTags(tags);
    this.#syncRemovedFiles();
    return count;
  }

  tryAcquireLease(key: string, ttlMs: number): ServerFragmentCacheLease | undefined {
    this.#ensureHydrated();
    return this.#memory.tryAcquireLease(key, ttlMs);
  }

  waitForEntry(key: string, afterVersion: number, timeoutMs: number): Promise<RenderCacheEntry | undefined> {
    this.#ensureHydrated();
    return this.#memory.waitForEntry(key, afterVersion, timeoutMs);
  }

  #ensureHydrated(): void {
    if (this.#hydrated) return;
    this.#hydrated = true;
    try {
      if (!this.#fs.existsSync(this.#dir)) return;
      const files = this.#fs.readdirSync(this.#dir) as unknown as string[];
      for (const file of files) {
        if (typeof file !== 'string' || !file.endsWith('.isr.json')) continue;
        const fullPath = join(this.#dir, file);
        try {
          const raw = this.#fs.readFileSync(fullPath, 'utf8') as string;
          const parsed = JSON.parse(raw) as RenderCacheEntry;
          if (parsed && typeof parsed.key === 'string' && typeof parsed.pathname === 'string' && typeof parsed.body === 'string') {
            const entry = createRenderCacheEntry(parsed);
            this.#memory.set(entry.key, entry);
            this.#keyToFile.set(entry.key, fullPath);
          }
        } catch {
          // Ignore corrupt cache files
        }
      }
    } catch {
      // Directory not readable yet
    }
    if (this.#keyToFile.size > this.#memory.size) this.#syncRemovedFiles();
  }

  #persistEntry(key: string, entry: RenderCacheEntry): void {
    try {
      this.#fs.mkdirSync(this.#dir, { recursive: true });
      const fileName = `${createHash('sha256').update(key).digest('hex').slice(0, 32)}.isr.json`;
      const fullPath = join(this.#dir, fileName);
      this.#fs.writeFileSync(fullPath, JSON.stringify(entry), 'utf8');
      this.#keyToFile.set(key, fullPath);
    } catch {
      // Disk persistence errors degrade gracefully to in-memory cache
    }
  }

  #removeFile(key: string): void {
    const filePath = this.#keyToFile.get(key);
    if (!filePath) return;
    this.#keyToFile.delete(key);
    try {
      if (this.#fs.existsSync(filePath)) this.#fs.unlinkSync(filePath);
    } catch {
      // Ignore already-deleted files
    }
  }

  #syncRemovedFiles(): void {
    for (const [key, filePath] of [...this.#keyToFile.entries()]) {
      if (!this.#memory.has(key)) {
        this.#keyToFile.delete(key);
        try {
          if (this.#fs.existsSync(filePath)) this.#fs.unlinkSync(filePath);
        } catch {
          // Ignore
        }
      }
    }
  }
}
