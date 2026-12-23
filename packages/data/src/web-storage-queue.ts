import type { OfflineMutation } from './offline.js';
import type { DataPersistenceAdapter } from './persistence.js';

interface StoredEntry {
  order: number;
  mutation: OfflineMutation;
}

function parse(value: string | null, onError?: (error: unknown) => void): unknown {
  if (value === null) return undefined;
  try { return JSON.parse(value); }
  catch (error) { onError?.(error); return undefined; }
}

function isMutation(value: unknown): value is OfflineMutation {
  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' &&
    'idempotencyKey' in value && typeof value.idempotencyKey === 'string' &&
    'action' in value && typeof value.action === 'string' && 'args' in value && Array.isArray(value.args);
}

function storedEntry(value: unknown): StoredEntry | undefined {
  if (value && typeof value === 'object' && 'order' in value && typeof value.order === 'number' &&
    'mutation' in value && isMutation(value.mutation)) return { order: value.order, mutation: value.mutation };
  return undefined;
}

const queuePrefix = (key: string): string => `vx:queue:${JSON.stringify(key)}:`;

export function webStorageMutationQueue(storage: Storage): NonNullable<DataPersistenceAdapter['mutationQueue']> & {
  has(key: string): boolean;
  clear(key: string): void;
} {
  let lastOrder = 0;
  const aliases = new Map<string, string>();

  function legacy(key: string, onError?: (error: unknown) => void): OfflineMutation[] {
    const rows = parse(storage.getItem(key), onError);
    return Array.isArray(rows) ? rows.filter(isMutation) : [];
  }

  return {
    has(key) { return storage.getItem(queuePrefix(key)) !== null; },
    contains(key, mutation) {
      const prefix = queuePrefix(key);
      const id = aliases.get(mutation.id) ?? mutation.id;
      const raw = storage.getItem(prefix + 'entry:' + mutation.idempotencyKey);
      let present: boolean;
      if (raw !== null) {
        const entry = storedEntry(JSON.parse(raw));
        if (!entry) throw new TypeError('Invalid stored mutation entry.');
        present = entry.mutation.id === id;
      } else {
        present = storage.getItem(prefix + 'removed:' + id) === null &&
          legacy(key, (error) => { throw error; }).some((row) => row.id === id && row.idempotencyKey === mutation.idempotencyKey);
      }
      if (!present) aliases.delete(mutation.id);
      return present;
    },
    clear(key) {
      const prefix = queuePrefix(key);
      const names: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const name = storage.key(i);
        if (name?.startsWith(prefix)) names.push(name);
      }
      for (const name of names) storage.removeItem(name);
    },
    async read(key, onError) {
      const prefix = queuePrefix(key);
      const entryPrefix = prefix + 'entry:';
      const rows = new Map<string, OfflineMutation>();
      for (const mutation of legacy(key, onError)) {
        if (storage.getItem(prefix + 'removed:' + mutation.id) === null) rows.set(mutation.idempotencyKey, mutation);
      }
      const entries: StoredEntry[] = [];
      for (let i = 0; i < storage.length; i++) {
        const name = storage.key(i);
        if (!name?.startsWith(entryPrefix)) continue;
        const entry = storedEntry(parse(storage.getItem(name), onError));
        if (entry) entries.push(entry);
      }
      entries.sort((a, b) => a.order - b.order || a.mutation.id.localeCompare(b.mutation.id));
      for (const { mutation, order } of entries) {
        rows.set(mutation.idempotencyKey, mutation);
        lastOrder = Math.max(lastOrder, order);
      }
      return Array.from(rows.values(), (mutation) => {
        const retry = parse(storage.getItem(prefix + 'retry:' + mutation.id), onError);
        if (retry && typeof retry === 'object' && 'attempts' in retry && typeof retry.attempts === 'number') {
          mutation.attempts = retry.attempts;
          if ('lastError' in retry && typeof retry.lastError === 'string') mutation.lastError = retry.lastError;
          else delete mutation.lastError;
        }
        return mutation;
      });
    },
    async write(key, change, mutation) {
      const prefix = queuePrefix(key);
      if (storage.getItem(prefix) === null) storage.setItem(prefix, '1');
      const entryKey = prefix + 'entry:' + mutation.idempotencyKey;
      const existing = storedEntry(parse(storage.getItem(entryKey)));
      if (change === 'insert') {
        if (existing) {
          if (existing.mutation.id !== mutation.id) aliases.set(mutation.id, existing.mutation.id);
        } else {
          lastOrder = Math.max(Date.now(), lastOrder + 1);
          storage.setItem(entryKey, JSON.stringify({ order: lastOrder, mutation }));
        }
        return;
      }

      const id = aliases.get(mutation.id) ?? mutation.id;
      const retryKey = prefix + 'retry:' + id;
      if (change === 'update') {
        // Retry bookkeeping cannot recreate an entry another tab has completed.
        if (existing?.mutation.id !== id &&
          !(storage.getItem(prefix + 'removed:' + id) === null && legacy(key).some((row) => row.id === id))) return;
        storage.setItem(retryKey, JSON.stringify({ attempts: mutation.attempts, lastError: mutation.lastError }));
        return;
      }

      const oldRows = legacy(key);
      if (oldRows.some((row) => row.id === id)) {
        // The legacy array stays immutable until every original row has been removed.
        storage.setItem(prefix + 'removed:' + id, '1');
        if (oldRows.every((row) => storage.getItem(prefix + 'removed:' + row.id) !== null)) {
          storage.removeItem(key);
          for (const row of oldRows) storage.removeItem(prefix + 'removed:' + row.id);
        }
      }
      if (existing?.mutation.id === id) storage.removeItem(entryKey);
      storage.removeItem(retryKey);
      aliases.delete(mutation.id);
    }
  };
}
