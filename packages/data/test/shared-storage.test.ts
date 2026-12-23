// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWebStoragePersistenceAdapter, OfflineMutationQueue } from '../src/index.js';

it('keeps independent enqueues and completions in shared Web Storage', async () => {
  const storageKey = 'shared-drafts';
  const adapter = () => createWebStoragePersistenceAdapter(localStorage);
  const legacy = { id: 'old', idempotencyKey: 'old', action: 'save', args: [], createdAt: 0, attempts: 0, status: 'queued' };
  await adapter().write(storageKey, [legacy]);
  let online = false;
  const first = new OfflineMutationQueue({ adapter: adapter(), storageKey, online: () => online });
  const second = new OfflineMutationQueue({ adapter: adapter(), storageKey, online: () => false });
  await Promise.all([first.restore(), second.restore()]);

  function add(queue: OfflineMutationQueue, key: string) {
    const persisted = Promise.withResolvers<void>();
    const stop = queue.subscribe(({ mutations }) => {
      if (mutations.some((entry) => entry.idempotencyKey === key)) persisted.resolve();
    });
    const result = queue.enqueue({ action: 'save', args: [], idempotencyKey: key, createdAt: 1, execute: async () => key });
    return { result, written: persisted.promise.finally(stop) };
  }
  async function restoredKeys() {
    const reader = new OfflineMutationQueue({ adapter: adapter(), storageKey });
    await reader.restore();
    return reader.snapshot().mutations.map((entry) => entry.idempotencyKey).sort();
  }

  const a = add(first, 'a');
  const b = add(second, 'b');
  await Promise.all([a.written, b.written]);
  expect(await restoredKeys()).toEqual(['a', 'b', 'old']);
  online = true;
  await first.flush();
  expect(await a.result).toBe('a');
  expect(await restoredKeys()).toEqual(['b', 'old']);
  expect(await adapter().read(storageKey)).toEqual([legacy, expect.objectContaining({ idempotencyKey: 'b' })]);

  // The second queue still has the legacy row in memory after the first one discards it.
  await first.discard('old');
  const rejected = expect(b.result).rejects.toMatchObject({ name: 'AbortError' });
  await second.discard(second.snapshot().mutations.find((entry) => entry.idempotencyKey === 'b')!.id);
  await rejected;
  expect(await restoredKeys()).toEqual([]);
  expect(await adapter().read(storageKey)).toEqual([]);
  await adapter().remove(storageKey);
  expect(await adapter().read(storageKey)).toBeUndefined();
});

it('skips a remotely discarded mutation, settles its callers and runs the remaining work', async () => {
  const storageKey = 'remote-discard';
  const writer = createWebStoragePersistenceAdapter(localStorage);
  const first = { id: 'one', idempotencyKey: 'one', action: 'save', args: [], createdAt: 1, attempts: 0, status: 'queued' as const };
  const second = { ...first, id: 'two', idempotencyKey: 'two' };
  // Exercise both the legacy array and the record-level format.
  await writer.write(storageKey, [first]);
  await writer.mutationQueue!.write(storageKey, 'insert', second);
  const source = new OfflineMutationQueue({ storageKey, adapter: writer });
  let online = false;
  const execute = vi.fn(async () => 'saved');
  const other = new OfflineMutationQueue({ storageKey, adapter: createWebStoragePersistenceAdapter(localStorage), online: () => online, execute });
  await Promise.all([source.restore(), other.restore()]);
  const localExecutor = vi.fn(async () => 'stale');
  const caller = other.enqueue({ ...first, execute: localExecutor });
  const outcome = Promise.allSettled([caller]);
  await source.discard(first.id);
  online = true;
  await other.flush();
  expect(localExecutor).not.toHaveBeenCalled();
  expect(await outcome).toMatchObject([{ status: 'rejected', reason: { name: 'AbortError' } }]);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(other.snapshot().queued).toBe(0);
  expect(await writer.read(storageKey)).toEqual([]);
});

it('retries a failed first insert when the same draft is enqueued again', async () => {
  const storageKey = 'retry-first-insert';
  const adapter = createWebStoragePersistenceAdapter(localStorage);
  const original = adapter.mutationQueue!.write.bind(adapter.mutationQueue);
  const writes = vi.spyOn(adapter.mutationQueue!, 'write').mockRejectedValueOnce(new Error('Storage full')).mockImplementation(original);
  const errors: unknown[] = [];
  const saved = Promise.withResolvers<void>();
  const queue = new OfflineMutationQueue({ storageKey, adapter, online: () => false, onError: (error) => errors.push(error) });
  let events = 0;
  const stop = queue.subscribe(({ queued }) => { if (queued > 0 && ++events === 2) saved.resolve(); });
  const request = { action: 'save', args: ['draft'], idempotencyKey: 'draft', createdAt: 1, execute: async () => 'ok' };
  const outcomes = Promise.allSettled([queue.enqueue(request), queue.enqueue(request)]);
  await saved.promise;
  stop();
  const fresh = new OfflineMutationQueue({ storageKey, adapter: createWebStoragePersistenceAdapter(localStorage) });
  await fresh.restore();
  expect(writes.mock.calls.map(([, change]) => change)).toEqual(['insert', 'insert']);
  expect(errors).toHaveLength(1);
  expect(fresh.snapshot().mutations).toMatchObject([{ idempotencyKey: 'draft', args: ['draft'] }]);
  queue.dispose();
  await outcomes;
});

it('checks the persisted ID of a coalesced enqueue before replaying it', async () => {
  const storageKey = 'coalesced-draft';
  const writer = createWebStoragePersistenceAdapter(localStorage);
  const records = writer.mutationQueue!;
  const original = { id: 'original', idempotencyKey: 'draft', action: 'save', args: [], createdAt: 1, attempts: 0, status: 'queued' as const };
  const replacement = { ...original, id: 'replacement', createdAt: 2 };
  let online = false;
  const reader = createWebStoragePersistenceAdapter(localStorage);
  const queue = new OfflineMutationQueue({ storageKey, adapter: reader, online: () => online });
  await queue.restore();
  await records.write(storageKey, 'insert', original);
  const written = Promise.withResolvers<void>();
  const stop = queue.subscribe(({ queued }) => { if (queued) written.resolve(); });
  const execute = vi.fn(async () => 'saved');
  const outcome = Promise.allSettled([queue.enqueue({ ...original, execute })]);
  await written.promise;
  stop();
  expect(await reader.mutationQueue!.contains!(storageKey, queue.snapshot().mutations[0]!)).toBe(true);
  await records.write(storageKey, 'remove', original);
  await records.write(storageKey, 'insert', replacement);
  online = true;
  await queue.flush();
  expect(execute).not.toHaveBeenCalled();
  expect(await outcome).toMatchObject([{ status: 'rejected', reason: { name: 'AbortError' } }]);
  expect(await writer.read(storageKey)).toEqual([replacement]);
});

it('preserves retry metadata, FIFO order and explicit replacement of a shared queue', async () => {
  const key = 'retry-drafts';
  const adapter = createWebStoragePersistenceAdapter(localStorage);
  const records = adapter.mutationQueue!;
  const a = { id: 'first', idempotencyKey: 'one', action: 'save', args: [], createdAt: 2, attempts: 0, status: 'queued' as const };
  const b = { ...a, id: 'second', idempotencyKey: 'two', createdAt: 1 };
  await records.write(key, 'insert', a);
  await records.write(key, 'insert', b);
  await records.write(key, 'update', { ...a, attempts: 1, lastError: 'offline' });
  const reader = createWebStoragePersistenceAdapter(localStorage);
  expect(await reader.read(key)).toEqual([{ ...a, attempts: 1, lastError: 'offline' }, b]);
  await reader.write(key, [b]);
  expect(await records.read(key)).toEqual([b]);
  await records.write(key, 'remove', b);
  await records.write(key, 'update', { ...b, attempts: 2 });
  expect(await reader.read(key)).toEqual([]);
  await reader.remove(key);
  expect(await reader.read(key)).toBeUndefined();
});
