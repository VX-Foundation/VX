import { describe, expect, it } from 'vitest';
import { QueryClient } from '@vx-foundation/runtime';
import {
  OfflineMutationQueue,
  RealtimeClient,
  RealtimeHub,
  createMemoryPersistenceAdapter,
  persistQueryClient,
  type RealtimeConnection,
  type RealtimeTransport
} from '../src/index.js';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('offline mutation queue', () => {
  it('preserves the result and the empty queue when a flush overtakes the enqueue write', async () => {
    const storage = createMemoryPersistenceAdapter();
    const writing = Promise.withResolvers<void>();
    const releaseWrite = Promise.withResolvers<void>();
    const executed = Promise.withResolvers<void>();
    let writes = 0;
    const adapter = {
      ...storage,
      async write(key: string, value: unknown) {
        if (++writes === 1) {
          writing.resolve();
          await releaseWrite.promise;
        }
        await storage.write(key, value);
      }
    };
    let executions = 0;
    const execute = async () => { executions++; executed.resolve(); return 'saved'; };
    let online = false;
    const queue = new OfflineMutationQueue({ adapter, online: () => online });
    const request = { action: 'save', args: [], idempotencyKey: 'save-1', createdAt: 1, execute };
    const outcomes = Promise.allSettled([queue.enqueue(request), queue.enqueue(request)]);
    await writing.promise;
    online = true;
    const flush = queue.flush();
    await executed.promise;
    releaseWrite.resolve();
    await flush;

    expect(await outcomes).toEqual(Array(2).fill({ status: 'fulfilled', value: 'saved' }));
    expect(await adapter.read('vx:mutations')).toEqual([]);
    const restored = new OfflineMutationQueue({ adapter, online: () => true, execute });
    await restored.flush();
    expect(restored.snapshot().queued).toBe(0);
    expect(executions).toBe(1);
  });

  it('runs new mutations even when an older restored one has no executor', async () => {
    const adapter = createMemoryPersistenceAdapter();
    await adapter.write('vx:mutations', [{ id: 'old', action: 'save', args: [], idempotencyKey: 'old-key', createdAt: 1, attempts: 0, status: 'queued' }]);
    const queue = new OfflineMutationQueue({ adapter, online: () => true });
    const result = await queue.enqueue({ action: 'save', args: [], idempotencyKey: 'new-key', createdAt: 2, execute: async () => 'done' });
    expect(result).toBe('done');
    expect(queue.snapshot().mutations.map((mutation) => mutation.id)).toEqual(['old']);
  });

  it('persists a discard and rejects the caller even if the earlier enqueue write fails', async () => {
    const storage = createMemoryPersistenceAdapter();
    const writing = Promise.withResolvers<void>();
    const firstWrite = Promise.withResolvers<void>();
    const errors: unknown[] = [];
    let writes = 0;
    const queue = new OfflineMutationQueue({
      online: () => false,
      onError: (error) => errors.push(error),
      adapter: {
        ...storage,
        async write(key, value) {
          if (++writes === 1) {
            writing.resolve();
            await firstWrite.promise;
          }
          await storage.write(key, value);
        }
      }
    });
    const outcome = expect(queue.enqueue({
      action: 'save', args: [], idempotencyKey: 'save-1', createdAt: 1, execute: async () => 'saved'
    })).rejects.toMatchObject({ name: 'AbortError' });
    await writing.promise;
    const discarded = queue.discard(queue.snapshot().mutations[0]!.id);
    const error = new Error('Storage unavailable');
    firstWrite.reject(error);
    await Promise.all([discarded, outcome]);
    expect(errors).toEqual([error]);
    expect(await storage.read('vx:mutations')).toEqual([]);
  });

  it('never drops a queued mutation when the running one is discarded', async () => {
    let online = false;
    const queue = new OfflineMutationQueue({ online: () => online });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const ran: string[] = [];
    const first = queue.enqueue({ action: 'a', args: [], idempotencyKey: 'a', createdAt: 1, execute: async () => { await gate; ran.push('a'); return 'a'; } });
    const second = queue.enqueue({ action: 'b', args: [], idempotencyKey: 'b', createdAt: 2, execute: async () => { ran.push('b'); return 'b'; } });
    await tick();
    online = true;
    void queue.flush();
    await tick();
    const running = queue.snapshot().mutations.find((mutation) => mutation.status === 'running')!;
    const discarded = expect(first).rejects.toMatchObject({ name: 'AbortError' });
    await queue.discard(running.id);
    release();
    await discarded;
    expect(await second).toBe('b');
    expect(ran).toEqual(['a', 'b']);
  });

  it('gives every caller of one idempotency key the same outcome', async () => {
    let online = false;
    const queue = new OfflineMutationQueue({ online: () => online, conflict: () => 'discard' });
    const request = { action: 'pay', args: [], idempotencyKey: 'pay-1', createdAt: 1, execute: async () => { throw new Error('declined'); } };
    const first = queue.enqueue(request);
    const second = queue.enqueue(request);
    const outcomes = Promise.allSettled([first, second]);
    await tick();
    online = true;
    await queue.flush();
    expect((await outcomes).map((outcome) => outcome.status)).toEqual(['rejected', 'rejected']);
  });
});

describe('query persistence', () => {
  it('discards unreadable stored state instead of failing every restore', async () => {
    const adapter = createMemoryPersistenceAdapter();
    await adapter.write('vx:queries', { version: 99 });
    const errors: unknown[] = [];
    const persistence = persistQueryClient(new QueryClient(), adapter, { onError: (error) => errors.push(error) });
    expect(await persistence.restore()).toBe(false);
    expect(errors).toHaveLength(1);
    expect(await adapter.read('vx:queries')).toBeUndefined();
    await persistence.dispose();
  });
});

describe('realtime', () => {
  function transport(): { transport: RealtimeTransport; sent: string[][]; closed: number[]; drop(index: number): void } {
    const sent: string[][] = [];
    const closed: number[] = [];
    const closers: (() => void)[] = [];
    return {
      sent,
      closed,
      drop: (index) => closers[index]!(),
      transport: {
        duplex: true,
        async connect(): Promise<RealtimeConnection> {
          const index = sent.length;
          sent.push([]);
          return {
            send: (value) => { sent[index]!.push(value); },
            close: () => { closed.push(index); },
            onMessage: () => () => undefined,
            onClose: (listener) => { closers[index] = () => listener(); return () => undefined; },
            onError: () => () => undefined
          };
        }
      }
    };
  }

  it('declares its subscriptions again after reconnecting and releases the old connection', async () => {
    const harness = transport();
    const client = new RealtimeClient({ url: 'ws://localhost/rt', transport: harness.transport, reconnectDelayMs: 50, heartbeatMs: 0 });
    client.subscribe('orders', () => undefined);
    client.subscribe('stock', () => undefined);
    await client.connect();
    const topics = (frames: string[]): string[] => frames.map((frame) => JSON.parse(frame) as { topic: string; data: { topic: string } }).filter((frame) => frame.topic === 'vx:subscribe').map((frame) => frame.data.topic);
    expect(topics(harness.sent[0]!)).toEqual(['orders', 'stock']);

    harness.drop(0);
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(harness.closed).toContain(0);
    expect(harness.sent).toHaveLength(2);
    expect(topics(harness.sent[1]!)).toEqual(['orders', 'stock']);
    client.disconnect();
  });

  it('keeps delivering to healthy peers when one peer throws', async () => {
    const hub = new RealtimeHub();
    const received: string[] = [];
    hub.add({ id: 'broken', topics: new Set(['*']), send: () => { throw new Error('socket closed'); } });
    hub.add({ id: 'healthy', topics: new Set(['*']), send: (message) => { received.push(message.id); } });
    await hub.publish({ id: 'm1', topic: 'orders', type: 'message', data: null, timestamp: 1 });
    expect(received).toEqual(['m1']);
  });
});
