import type {
  MaybePromise,
  SharedCacheBackend,
  SharedCacheIndex,
  SharedCacheNamespace,
  SharedCacheRecord
} from '@vx-foundation/router/server';

export interface TransactionalKeyValueEntry {
  readonly key: string;
  readonly value: string;
}

export interface TransactionalKeyValueTransaction {
  get(key: string): MaybePromise<string | undefined>;
  put(key: string, value: string): MaybePromise<void>;
  delete(key: string): MaybePromise<boolean>;
  list(prefix: string): MaybePromise<readonly TransactionalKeyValueEntry[]>;
}

/** Strong transaction boundary. Eventually-consistent KV without serialization does not satisfy this contract. */
export interface TransactionalKeyValueStore {
  transaction<T>(operation: (transaction: TransactionalKeyValueTransaction) => MaybePromise<T>): Promise<T>;
}

export interface TransactionalKeyValueSharedCacheBackendOptions {
  prefix?: string;
  pollIntervalMs?: number;
}

interface StoredRecord {
  readonly record: SharedCacheRecord;
  readonly indexes: readonly string[];
}
interface StoredLease { readonly owner: string; readonly expiresAt: number; }

export class TransactionalKeyValueSharedCacheBackend implements SharedCacheBackend {
  readonly #store: TransactionalKeyValueStore;
  readonly #prefix: string;
  readonly #pollIntervalMs: number;

  constructor(store: TransactionalKeyValueStore, options: TransactionalKeyValueSharedCacheBackendOptions = {}) {
    this.#store = store;
    this.#prefix = normalizePrefix(options.prefix ?? 'vx/render');
    this.#pollIntervalMs = clamp(options.pollIntervalMs ?? 25, 5, 1000);
  }

  get(namespace: SharedCacheNamespace, key: string): Promise<SharedCacheRecord | undefined> {
    return this.#store.transaction(async (tx) => {
      const raw = await tx.get(this.#entryKey(namespace, key));
      return raw === undefined ? undefined : parseStoredRecord(raw).record;
    });
  }

  put(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): Promise<void> {
    return this.#store.transaction(async (tx) => {
      const entryKey = this.#entryKey(namespace, key);
      const previous = await tx.get(entryKey);
      if (previous !== undefined) await this.#removeIndexes(tx, key, parseStoredRecord(previous).indexes);
      const indexes = this.#indexKeys(namespace, record.indexes);
      const stored: StoredRecord = Object.freeze({ record: normalizeRecord(record), indexes: Object.freeze(indexes) });
      await tx.put(entryKey, JSON.stringify(stored));
      for (const indexKey of indexes) await addIndexMember(tx, indexKey, key);
    });
  }

  delete(namespace: SharedCacheNamespace, key: string): Promise<boolean> {
    return this.#store.transaction(async (tx) => this.#deleteInTransaction(tx, namespace, key));
  }

  clear(namespace: SharedCacheNamespace): Promise<void> {
    return this.#store.transaction(async (tx) => {
      const records = await tx.list(this.#entryPrefix(namespace));
      for (const entry of records) {
        const key = decodeKeySuffix(entry.key.slice(this.#entryPrefix(namespace).length));
        await this.#deleteInTransaction(tx, namespace, key, entry.value);
      }
      for (const lease of await tx.list(this.#leasePrefix(namespace))) await tx.delete(lease.key);
      for (const index of await tx.list(this.#indexPrefix(namespace))) await tx.delete(index.key);
    });
  }

  invalidate(namespace: SharedCacheNamespace, index: SharedCacheIndex, values: readonly string[]): Promise<number> {
    return this.#store.transaction(async (tx) => {
      const keys = new Set<string>();
      for (const value of clean(values)) {
        const indexKey = this.#indexKey(namespace, index, value);
        for (const key of parseIndexMembers(await tx.get(indexKey))) keys.add(key);
      }
      let count = 0;
      for (const key of keys) if (await this.#deleteInTransaction(tx, namespace, key)) count += 1;
      return count;
    });
  }

  tryAcquireLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): Promise<boolean> {
    return this.#store.transaction(async (tx) => {
      const leaseKey = this.#leaseKey(namespace, key);
      const now = Date.now();
      const current = parseLease(await tx.get(leaseKey));
      if (current && current.expiresAt > now && current.owner !== owner) return false;
      await tx.put(leaseKey, JSON.stringify({ owner, expiresAt: now + clampTtl(ttlMs) } satisfies StoredLease));
      return true;
    });
  }

  renewLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): Promise<boolean> {
    return this.#store.transaction(async (tx) => {
      const leaseKey = this.#leaseKey(namespace, key);
      const current = parseLease(await tx.get(leaseKey));
      if (!current || current.owner !== owner || current.expiresAt <= Date.now()) return false;
      await tx.put(leaseKey, JSON.stringify({ owner, expiresAt: Date.now() + clampTtl(ttlMs) } satisfies StoredLease));
      return true;
    });
  }

  releaseLease(namespace: SharedCacheNamespace, key: string, owner: string): Promise<void> {
    return this.#store.transaction(async (tx) => {
      const leaseKey = this.#leaseKey(namespace, key);
      const current = parseLease(await tx.get(leaseKey));
      if (current?.owner === owner) await tx.delete(leaseKey);
    });
  }

  async waitForVersion(namespace: SharedCacheNamespace, key: string, afterVersion: number, timeoutMs: number): Promise<SharedCacheRecord | undefined> {
    const deadline = Date.now() + Math.max(1, timeoutMs);
    while (Date.now() < deadline) {
      const current = await this.get(namespace, key);
      if (current && current.version > afterVersion) return current;
      await sleep(Math.min(this.#pollIntervalMs, Math.max(1, deadline - Date.now())));
    }
    const current = await this.get(namespace, key);
    return current && current.version > afterVersion ? current : undefined;
  }

  async #deleteInTransaction(tx: TransactionalKeyValueTransaction, namespace: SharedCacheNamespace, key: string, raw?: string): Promise<boolean> {
    const entryKey = this.#entryKey(namespace, key);
    const previous = raw ?? await tx.get(entryKey);
    if (previous === undefined) return false;
    await this.#removeIndexes(tx, key, parseStoredRecord(previous).indexes);
    return await tx.delete(entryKey);
  }

  async #removeIndexes(tx: TransactionalKeyValueTransaction, key: string, indexes: readonly string[]): Promise<void> {
    for (const indexKey of indexes) await removeIndexMember(tx, indexKey, key);
  }

  #entryPrefix(namespace: SharedCacheNamespace): string { return `${this.#prefix}/${namespace}/entry/`; }
  #entryKey(namespace: SharedCacheNamespace, key: string): string { return `${this.#entryPrefix(namespace)}${encodeKeySuffix(key)}`; }
  #leasePrefix(namespace: SharedCacheNamespace): string { return `${this.#prefix}/${namespace}/lease/`; }
  #leaseKey(namespace: SharedCacheNamespace, key: string): string { return `${this.#leasePrefix(namespace)}${encodeKeySuffix(key)}`; }
  #indexPrefix(namespace: SharedCacheNamespace): string { return `${this.#prefix}/${namespace}/index/`; }
  #indexKey(namespace: SharedCacheNamespace, index: SharedCacheIndex, value: string): string { return `${this.#indexPrefix(namespace)}${index}/${encodeKeySuffix(value)}`; }

  #indexKeys(namespace: SharedCacheNamespace, indexes: SharedCacheRecord['indexes']): string[] {
    const keys: string[] = [];
    for (const [index, values] of Object.entries(indexes) as [SharedCacheIndex, readonly string[]][]) {
      for (const value of clean(values)) keys.push(this.#indexKey(namespace, index, value));
    }
    return [...new Set(keys)].sort();
  }
}

/** Serializable in-memory transactional store used by tests and provider adapters as a conformance reference. */
export class MemoryTransactionalKeyValueStore implements TransactionalKeyValueStore {
  #entries = new Map<string, string>();
  #tail: Promise<void> = Promise.resolve();

  transaction<T>(operation: (transaction: TransactionalKeyValueTransaction) => MaybePromise<T>): Promise<T> {
    const previous = this.#tail;
    let release!: () => void;
    this.#tail = new Promise<void>((resolve) => { release = resolve; });
    return previous.then(async () => {
      const working = new Map(this.#entries);
      const transaction: TransactionalKeyValueTransaction = {
        get: (key) => working.get(key),
        put: (key, value) => { working.set(key, value); },
        delete: (key) => working.delete(key),
        list: (prefix) => Object.freeze([...working.entries()]
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, value]) => Object.freeze({ key, value }))
          .sort((left, right) => left.key.localeCompare(right.key)))
      };
      try {
        const result = await operation(transaction);
        this.#entries = working;
        return result;
      } finally {
        release();
      }
    });
  }
}

async function addIndexMember(tx: TransactionalKeyValueTransaction, indexKey: string, key: string): Promise<void> {
  const members = new Set(parseIndexMembers(await tx.get(indexKey)));
  members.add(key);
  await tx.put(indexKey, JSON.stringify([...members].sort()));
}

async function removeIndexMember(tx: TransactionalKeyValueTransaction, indexKey: string, key: string): Promise<void> {
  const members = new Set(parseIndexMembers(await tx.get(indexKey)));
  if (!members.delete(key)) return;
  if (members.size === 0) await tx.delete(indexKey);
  else await tx.put(indexKey, JSON.stringify([...members].sort()));
}

function parseStoredRecord(raw: string): StoredRecord {
  const parsed = JSON.parse(raw) as Partial<StoredRecord>;
  if (!parsed.record || typeof parsed.record.value !== 'string' || !Number.isFinite(parsed.record.version)) throw new TypeError('Transactional KV Render Fabric entry is malformed.');
  return Object.freeze({ record: normalizeRecord(parsed.record), indexes: Object.freeze(clean(parsed.indexes ?? [])) });
}
function parseIndexMembers(raw: string | undefined): readonly string[] {
  if (raw === undefined) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === 'string')) throw new TypeError('Transactional KV cache index is malformed.');
  return clean(parsed);
}
function parseLease(raw: string | undefined): StoredLease | undefined {
  if (raw === undefined) return undefined;
  const parsed = JSON.parse(raw) as Partial<StoredLease>;
  if (typeof parsed.owner !== 'string' || !Number.isFinite(parsed.expiresAt)) throw new TypeError('Transactional KV cache lease is malformed.');
  return Object.freeze({ owner: parsed.owner, expiresAt: Number(parsed.expiresAt) });
}
function normalizeRecord(record: SharedCacheRecord): SharedCacheRecord {
  const indexes: Partial<Record<SharedCacheIndex, readonly string[]>> = {};
  for (const [index, values] of Object.entries(record.indexes) as [SharedCacheIndex, readonly string[]][]) indexes[index] = Object.freeze(clean(values));
  return Object.freeze({ value: record.value, version: Math.max(0, Math.floor(record.version)), indexes: Object.freeze(indexes) });
}
function encodeKeySuffix(value: string): string { return encodeURIComponent(value); }
function decodeKeySuffix(value: string): string { return decodeURIComponent(value); }
function clean(values: readonly string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(); }
function normalizePrefix(value: string): string { const normalized = stripTrailing(value.trim(), '/'); if (!normalized) throw new TypeError('Transactional KV cache prefix cannot be empty.'); return normalized; }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, Math.floor(value))); }
function clampTtl(ttlMs: number): number { return clamp(ttlMs, 1, 24 * 60 * 60_000); }
function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
