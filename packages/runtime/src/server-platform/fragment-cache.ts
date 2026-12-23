import { stableSerialize } from '../query/key.js';
import type { DehydratedQueryState } from '../query/types.js';
import type { HydrationIsland, ResumableBoundary, ServerRenderContext } from './render.js';

export type ServerFragmentCacheStrategy = 'immutable' | 'ttl' | 'swr';
export type ServerFragmentCacheScope = 'public' | 'private' | 'partitioned';
export type ServerFragmentDelivery = 'blocking' | 'stream';
export type ServerFragmentCacheState = 'fresh' | 'stale' | 'expired';


export type ServerFragmentCacheEventAction =
  | 'hit'
  | 'miss'
  | 'stale'
  | 'revalidated'
  | 'stale-if-error'
  | 'bypass'
  | 'write'
  | 'stream-deferred'
  | 'lease-acquired'
  | 'lease-contended'
  | 'lease-wait-hit'
  | 'revalidation-scheduled'
  | 'error';

export interface ServerFragmentCacheEvent {
  readonly action: ServerFragmentCacheEventAction;
  readonly fragmentId: string;
  readonly cacheKeyFingerprint?: string;
  readonly cacheVersion?: number;
  readonly reason?: string;
}

export interface ServerFragmentCacheDescriptor {
  id: string;
  /** Compiler/build revision. Persistent stores must not share artifacts across incompatible deployments. */
  revision: string;
  strategy: ServerFragmentCacheStrategy;
  scope: ServerFragmentCacheScope;
  /** Cache hits are always immediate. `stream` defers only misses/expired renders when the route is streaming. */
  delivery?: ServerFragmentDelivery;
  freshTimeMs: number;
  staleTimeMs: number;
  staleIfErrorTimeMs: number;
  tags: readonly string[];
}

/** A nested fragment version embedded in a parent artifact. */
export interface ServerFragmentCacheDependency {
  key: string;
  fragmentId: string;
  version: number;
  /** Parent artifacts must stop being fresh no later than the child artifact. */
  freshUntil: number;
}

export interface ServerFragmentCacheArtifact {
  html: string;
  islands: readonly HydrationIsland[];
  resumable: readonly ResumableBoundary[];
  queries: DehydratedQueryState;
  queryTags: readonly string[];
  /** Versioned child fragments used while producing this artifact. */
  fragmentDependencies: readonly ServerFragmentCacheDependency[];
}

export interface ServerFragmentCacheEntry {
  key: string;
  fragmentId: string;
  createdAt: number;
  version: number;
  tags: readonly string[];
  artifact: ServerFragmentCacheArtifact;
}

export interface ServerFragmentCacheLease {
  /** Lease expiry is advisory; distributed implementations should enforce it atomically. */
  readonly expiresAt?: number;
  renew?(ttlMs: number): boolean | Promise<boolean>;
  release(): void | Promise<void>;
}

export interface ServerFragmentCacheStore {
  get(key: string): ServerFragmentCacheEntry | undefined | Promise<ServerFragmentCacheEntry | undefined>;
  set(key: string, entry: ServerFragmentCacheEntry): void | Promise<void>;
  tryAcquireLease?(key: string, ttlMs: number): ServerFragmentCacheLease | undefined | Promise<ServerFragmentCacheLease | undefined>;
  /** Wait until another instance publishes a newer artifact after losing a regeneration lease. */
  waitForEntry?(key: string, afterVersion: number, timeoutMs: number): ServerFragmentCacheEntry | undefined | Promise<ServerFragmentCacheEntry | undefined>;
}

export type ServerFragmentRenderer = (context: ServerRenderContext) => Promise<string>;

export function serverFragmentCacheKeyFingerprint(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

export async function createServerFragmentCacheKey(
  descriptor: ServerFragmentCacheDescriptor,
  props: unknown,
  partition: string
): Promise<string> {
  const serialized = stableSerialize([descriptor.id, descriptor.revision, partition, props]);
  return `vxf:${safeFragmentId(descriptor.id)}:${await sha256(serialized)}`;
}

export function serverFragmentCacheState(
  entry: ServerFragmentCacheEntry,
  descriptor: ServerFragmentCacheDescriptor,
  now = Date.now()
): ServerFragmentCacheState {
  if (descriptor.strategy === 'immutable') return 'fresh';
  const age = Math.max(0, now - entry.createdAt);
  if (age < descriptor.freshTimeMs) return 'fresh';
  if (descriptor.strategy === 'swr' && age < descriptor.freshTimeMs + descriptor.staleTimeMs) return 'stale';
  return 'expired';
}

export function serverFragmentDependencyFreshUntil(
  entry: ServerFragmentCacheEntry,
  descriptor: ServerFragmentCacheDescriptor
): number {
  return descriptor.strategy === 'immutable'
    ? Number.MAX_SAFE_INTEGER
    : entry.createdAt + Math.max(0, descriptor.freshTimeMs);
}

/**
 * Verifies that every nested artifact embedded by a parent is still the same
 * fresh version. Missing, replaced or expired children invalidate the parent
 * lazily even when a distributed store did not eagerly remove the parent key.
 */
export async function validateServerFragmentDependencies(
  store: ServerFragmentCacheStore,
  entry: ServerFragmentCacheEntry,
  now = Date.now()
): Promise<boolean> {
  const visiting = new Set<string>();
  let visited = 0;
  const validate = async (candidate: ServerFragmentCacheEntry): Promise<boolean> => {
    if (++visited > 4_096) return false;
    if (visiting.has(candidate.key)) return false;
    visiting.add(candidate.key);
    try {
      for (const dependency of candidate.artifact.fragmentDependencies ?? []) {
        if (now >= dependency.freshUntil) return false;
        const current = await store.get(dependency.key);
        if (!current || current.fragmentId !== dependency.fragmentId || current.version !== dependency.version) return false;
        if (!(await validate(current))) return false;
      }
      return true;
    } finally {
      visiting.delete(candidate.key);
    }
  };
  return validate(entry);
}

export function canServeServerFragmentStaleOnError(
  entry: ServerFragmentCacheEntry,
  descriptor: ServerFragmentCacheDescriptor,
  now = Date.now()
): boolean {
  if (descriptor.staleIfErrorTimeMs <= 0 || descriptor.strategy === 'immutable') return false;
  const swr = descriptor.strategy === 'swr' ? descriptor.staleTimeMs : 0;
  return Math.max(0, now - entry.createdAt) < descriptor.freshTimeMs + swr + descriptor.staleIfErrorTimeMs;
}

export function createServerFragmentCacheEntry(
  key: string,
  descriptor: ServerFragmentCacheDescriptor,
  artifact: ServerFragmentCacheArtifact,
  version: number
): ServerFragmentCacheEntry {
  return Object.freeze({
    key,
    fragmentId: descriptor.id,
    createdAt: Date.now(),
    version,
    tags: Object.freeze([...new Set([...descriptor.tags, ...artifact.queryTags].map((tag) => tag.trim()).filter(Boolean))].sort()),
    artifact
  });
}

async function sha256(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return fallbackHash(value);
  const bytes = new TextEncoder().encode(value);
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fallbackHash(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

function safeFragmentId(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 96) || 'fragment';
}
