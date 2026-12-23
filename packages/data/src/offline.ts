import type { ActionQueue, QueuedActionRequest } from '@vx-foundation/runtime';
import type { DataPersistenceAdapter } from './persistence.js';

export type MutationQueueStatus = 'queued' | 'running' | 'failed';

export interface OfflineMutation {
  id: string;
  action: string;
  args: readonly unknown[];
  idempotencyKey: string;
  createdAt: number;
  attempts: number;
  status: MutationQueueStatus;
  lastError?: string;
}

export interface OfflineMutationQueueOptions {
  adapter?: DataPersistenceAdapter;
  storageKey?: string;
  online?: () => boolean;
  execute?: (mutation: OfflineMutation, signal: AbortSignal) => Promise<unknown>;
  maxAttempts?: number;
  retryDelayMs?: number;
  retryBackoff?: 'fixed' | 'exponential';
  conflict?: (mutation: OfflineMutation, error: unknown) => 'retry' | 'discard' | 'pause' | Promise<'retry' | 'discard' | 'pause'>;
  onError?: (error: unknown) => void;
}

export interface MutationQueueSnapshot {
  queued: number;
  running: boolean;
  paused: boolean;
  mutations: readonly OfflineMutation[];
}

type MutationOutcome = { ok: true; value: unknown } | { ok: false; error: unknown };
type QueueChange = 'insert' | 'update' | 'remove';

export class OfflineMutationQueue implements ActionQueue {
  private readonly mutations: OfflineMutation[] = [];
  private readonly executors = new Map<string, (signal: AbortSignal) => Promise<unknown>>();
  private readonly listeners = new Set<(snapshot: MutationQueueSnapshot) => void>();
  private readonly waiters = new Map<string, Set<(outcome: MutationOutcome) => void>>();
  private readonly awaitingInsert = new WeakSet<OfflineMutation>();
  private writing: Promise<void> = Promise.resolve();
  private readonly storageKey: string;
  private readonly onlineProvider: () => boolean;
  private activeController: AbortController | undefined;
  private flushing: Promise<void> | undefined;
  private paused = false;
  private restoring: Promise<void> | undefined;

  constructor(private readonly options: OfflineMutationQueueOptions = {}) {
    this.storageKey = options.storageKey ?? 'vx:mutations';
    this.onlineProvider = options.online ?? defaultOnline;
  }

  isOnline(): boolean {
    return this.onlineProvider();
  }

  /** Every caller awaits the same restore, so mutations enqueued meanwhile keep their order. */
  restore(): Promise<void> {
    return this.restoring ??= this.readStored();
  }

  private async readStored(): Promise<void> {
    // Unreadable storage or one malformed entry must not make every later enqueue fail.
    let value: unknown;
    const adapter = this.options.adapter;
    try {
      value = adapter?.mutationQueue
        ? await adapter.mutationQueue.read(this.storageKey, this.options.onError)
        : await adapter?.read(this.storageKey);
    }
    catch (error) { this.options.onError?.(error); return; }
    if (!Array.isArray(value)) return;
    for (const item of value) {
      let mutation: OfflineMutation | undefined;
      try { mutation = validateMutation(item); }
      catch (error) { this.options.onError?.(error); continue; }
      if (mutation && !this.mutations.some((candidate) => candidate.idempotencyKey === mutation.idempotencyKey)) this.mutations.push(mutation);
    }
    this.emit();
  }

  async enqueue<TResult>(request: QueuedActionRequest<TResult>): Promise<TResult> {
    await this.restore();
    const existing = this.mutations.find((mutation) => mutation.idempotencyKey === request.idempotencyKey);
    const mutation = existing ?? {
      id: randomId(),
      action: request.action,
      args: normalizeArguments(request.args),
      idempotencyKey: request.idempotencyKey,
      createdAt: request.createdAt,
      attempts: 0,
      status: 'queued' as const
    };
    if (!existing) this.mutations.push(mutation);
    this.executors.set(mutation.id, request.execute as (signal: AbortSignal) => Promise<unknown>);
    // A concurrent flush or discard can finish this mutation while its enqueue write is pending.
    const waiters = this.waiters.get(mutation.id) ?? new Set<(outcome: MutationOutcome) => void>();
    this.waiters.set(mutation.id, waiters);
    const completion = new Promise<MutationOutcome>((resolve) => waiters.add(resolve));
    await this.persist(mutation, existing ? 'update' : 'insert');
    this.emit();
    if (this.isOnline() && !this.paused) void this.flush();
    const outcome = await completion;
    if (!outcome.ok) throw outcome.error;
    return outcome.value as TResult;
  }

  async flush(): Promise<void> {
    await this.restore();
    if (this.flushing) return this.flushing;
    this.flushing = this.runFlush().finally(() => { this.flushing = undefined; });
    return this.flushing;
  }

  pause(): void {
    this.paused = true;
    this.activeController?.abort(new DOMException('Offline mutation queue paused', 'AbortError'));
    this.emit();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.emit();
    if (this.isOnline()) void this.flush();
  }

  async discard(id: string): Promise<void> {
    const mutation = this.mutations.find((entry) => entry.id === id);
    if (mutation) await this.finish(mutation, { ok: false, error: new DOMException('Offline mutation discarded.', 'AbortError') });
  }

  subscribe(listener: (snapshot: MutationQueueSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  snapshot(): MutationQueueSnapshot {
    return {
      queued: this.mutations.length,
      running: Boolean(this.flushing),
      paused: this.paused,
      mutations: this.mutations.map((mutation) => ({ ...mutation }))
    };
  }

  dispose(): void {
    const error = new DOMException('Offline mutation queue disposed', 'AbortError');
    this.activeController?.abort(error);
    this.listeners.clear();
    this.executors.clear();
    for (const waiters of this.waiters.values()) {
      for (const resolve of waiters) resolve({ ok: false, error });
    }
    this.waiters.clear();
  }

  private async runFlush(): Promise<void> {
    while (!this.paused && this.isOnline()) {
      // A mutation restored from storage has no executor until the application supplies one;
      // it must not block the mutations queued behind it.
      const mutation = this.mutations.find((candidate) => this.executors.has(candidate.id) || this.options.execute !== undefined);
      if (!mutation) return;
      const controller = new AbortController();
      this.activeController = controller;
      try {
        const records = this.options.adapter?.mutationQueue;
        if (records?.contains) {
          await this.writing;
          let present: boolean;
          try {
            // A failed first insert is still local work. Absence only signals removal after a successful insert or restore.
            present = this.awaitingInsert.has(mutation) || await records.contains(this.storageKey, mutation);
          } catch (error) {
            this.options.onError?.(error);
            return;
          }
          if (controller.signal.aborted || !this.isOnline()) return;
          if (!this.mutations.includes(mutation)) continue;
          if (!present) {
            await this.finish(mutation, { ok: false, error: new DOMException('Offline mutation is no longer queued.', 'AbortError') }, false);
            continue;
          }
        }
        const execute = this.executors.get(mutation.id) ?? ((signal: AbortSignal) => this.options.execute!(mutation, signal));
        mutation.status = 'running';
        mutation.attempts += 1;
        delete mutation.lastError;
        this.emit();
        const value = await execute(controller.signal);
        await this.finish(mutation, { ok: true, value });
      } catch (error) {
        if (controller.signal.aborted) {
          mutation.status = 'queued';
          return;
        }
        if (!this.mutations.includes(mutation)) continue;
        mutation.status = 'failed';
        mutation.lastError = safeError(error);
        const resolution = await this.resolveFailure(mutation, error);
        if (resolution === 'discard') {
          await this.finish(mutation, { ok: false, error });
          continue;
        }
        if (resolution === 'pause') {
          this.paused = true;
          await this.persist(mutation, 'update');
          this.emit();
          return;
        }
        mutation.status = 'queued';
        await this.persist(mutation, 'update');
        this.emit();
        await wait(retryDelay(mutation.attempts, this.options));
      } finally {
        this.activeController = undefined;
      }
    }
  }

  private async finish(mutation: OfflineMutation, outcome: MutationOutcome, persistRemoval = true): Promise<void> {
    const index = this.mutations.indexOf(mutation);
    if (index < 0) return;
    this.mutations.splice(index, 1);
    this.executors.delete(mutation.id);
    const waiters = this.waiters.get(mutation.id);
    this.waiters.delete(mutation.id);
    try {
      if (persistRemoval) await this.persist(mutation, 'remove');
    } finally {
      for (const resolve of waiters ?? []) resolve(outcome);
      this.emit();
    }
  }

  private async resolveFailure(mutation: OfflineMutation, error: unknown): Promise<'retry' | 'discard' | 'pause'> {
    if (this.options.conflict) return this.options.conflict(mutation, error);
    const maxAttempts = Math.max(1, Math.floor(this.options.maxAttempts ?? 5));
    return mutation.attempts >= maxAttempts ? 'pause' : 'retry';
  }

  private persist(mutation: OfflineMutation, change: QueueChange): Promise<void> {
    const adapter = this.options.adapter;
    if (!adapter) return Promise.resolve();
    let write: Promise<void>;
    const records = adapter.mutationQueue;
    if (records) {
      const entry: OfflineMutation = { ...mutation, status: 'queued' };
      if (change === 'insert') this.awaitingInsert.add(mutation);
      write = this.writing.then(async () => {
        const operation = change === 'update' && this.awaitingInsert.has(mutation) ? 'insert' : change;
        await records.write(this.storageKey, operation, entry);
        if (operation === 'insert') this.awaitingInsert.delete(mutation);
      });
    } else {
      const snapshot = this.mutations.map((item) => ({ ...item, status: 'queued' }));
      write = this.writing.then(() => adapter.write(this.storageKey, snapshot));
    }
    // Even a failed write must release the next snapshot in queue order.
    this.writing = write.catch(() => undefined);
    return write.catch((error: unknown) => this.options.onError?.(error));
  }

  private emit(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}


function normalizeArguments(args: readonly unknown[]): readonly unknown[] {
  let nodes = 0;
  const visit = (value: unknown, depth: number): unknown => {
    nodes += 1;
    if (nodes > 10_000) throw new TypeError('Offline mutation arguments exceed the supported node limit.');
    if (depth > 50) throw new TypeError('Offline mutation arguments exceed the supported nesting depth.');
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new TypeError('Offline mutation arguments cannot contain non-finite numbers.');
      return value;
    }
    if (Array.isArray(value)) return value.map((item) => visit(item, depth + 1));
    if (!value || typeof value !== 'object') throw new TypeError(`Offline mutation arguments cannot contain ${typeof value} values.`);
    const prototype = Object.getPrototypeOf(value) as object | null;
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('Offline mutation arguments must contain JSON-compatible structured values.');
    }
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
        throw new TypeError(`Offline mutation arguments contain forbidden key '${key}'.`);
      }
      output[key] = visit(item, depth + 1);
    }
    return output;
  };
  return args.map((value) => visit(value, 0));
}

function validateMutation(value: unknown): OfflineMutation | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const item = value as Partial<OfflineMutation>;
  if (typeof item.id !== 'string' || typeof item.action !== 'string' || typeof item.idempotencyKey !== 'string' || !Array.isArray(item.args)) return undefined;
  return {
    id: item.id,
    action: item.action,
    args: normalizeArguments(item.args),
    idempotencyKey: item.idempotencyKey,
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    attempts: typeof item.attempts === 'number' ? item.attempts : 0,
    status: 'queued',
    ...(typeof item.lastError === 'string' ? { lastError: item.lastError } : {})
  };
}

function retryDelay(attempt: number, options: OfflineMutationQueueOptions): number {
  const base = Math.max(0, options.retryDelayMs ?? 500);
  return options.retryBackoff === 'fixed' ? base : base * 2 ** Math.max(0, attempt - 1);
}

function wait(delay: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delay));
}

function safeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown mutation failure';
}

function defaultOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function randomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
