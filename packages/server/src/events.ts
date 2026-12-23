/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { invalidateRenderCache, optionalServerApplicationScope, optionalServerContext, type RenderFabricInvalidationInput } from './context.js';
import { withRetry, type RetryOptions } from './resilience.js';
import { validateWithSchema, type UniversalSchema } from './schema.js';
import type { Awaitable } from './types.js';

export type InvalidationPathEntry = string | { readonly path: string; readonly scope?: 'page' | 'layout' };

export interface DomainEventContract<TPayload = unknown> {
  readonly kind: 'vx.server.event';
  readonly name: string;
  readonly schema?: UniversalSchema<TPayload>;
  readonly invalidateTags?: readonly string[] | ((payload: TPayload) => readonly string[]);
  readonly invalidateQueries?: readonly string[] | ((payload: TPayload) => readonly string[]);
  readonly invalidatePaths?: readonly InvalidationPathEntry[] | ((payload: TPayload) => readonly InvalidationPathEntry[]);
}

export function defineEvent<TPayload = unknown>(
  name: string,
  options: {
    readonly schema?: UniversalSchema<TPayload>;
    readonly invalidateTags?: readonly string[] | ((payload: TPayload) => readonly string[]);
    readonly invalidateQueries?: readonly string[] | ((payload: TPayload) => readonly string[]);
    readonly invalidatePaths?: readonly InvalidationPathEntry[] | ((payload: TPayload) => readonly InvalidationPathEntry[]);
  } = {}
): DomainEventContract<TPayload> {
  const trimmed = name.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(trimmed)) {
    throw new TypeError(`Invalid VX domain event name '${name}'.`);
  }
  return Object.freeze({
    kind: 'vx.server.event',
    name: trimmed,
    ...(options.schema ? { schema: options.schema } : {}),
    ...(options.invalidateTags ? { invalidateTags: options.invalidateTags } : {}),
    ...(options.invalidateQueries ? { invalidateQueries: options.invalidateQueries } : {}),
    ...(options.invalidatePaths ? { invalidatePaths: options.invalidatePaths } : {})
  });
}

export type DomainEventListener<TPayload> = (payload: TPayload, metadata: { readonly event: string; readonly timestamp: number }) => Awaitable<void>;

export interface EventBus {
  on<TPayload>(event: DomainEventContract<TPayload> | string, listener: DomainEventListener<TPayload>): () => void;
  emit<TPayload>(event: DomainEventContract<TPayload> | string, payload: TPayload): Promise<void>;
  emitBackground<TPayload>(event: DomainEventContract<TPayload> | string, payload: TPayload): void;
  drain(): Promise<void>;
}

export function createEventBus(options: { readonly onError?: (error: unknown, eventName: string) => void } = {}): EventBus {
  const listeners = new Map<string, Set<DomainEventListener<any>>>();
  const pending = new Set<Promise<void>>();

  return Object.freeze({
    on<TPayload>(event: DomainEventContract<TPayload> | string, listener: DomainEventListener<TPayload>): () => void {
      const key = typeof event === 'string' ? event : event.name;
      let group = listeners.get(key);
      if (!group) {
        group = new Set();
        listeners.set(key, group);
      }
      group.add(listener);
      return () => {
        group?.delete(listener);
      };
    },
    async emit<TPayload>(event: DomainEventContract<TPayload> | string, payload: TPayload): Promise<void> {
      const key = typeof event === 'string' ? event : event.name;
      const validated = typeof event === 'object' && event.schema
        ? await validateWithSchema(event.schema, payload, { source: `event:${key}` })
        : payload;
      if (typeof event === 'object') {
        const tags = typeof event.invalidateTags === 'function' ? event.invalidateTags(validated) : event.invalidateTags;
        const queries = typeof event.invalidateQueries === 'function' ? event.invalidateQueries(validated) : event.invalidateQueries;
        const paths = typeof event.invalidatePaths === 'function' ? event.invalidatePaths(validated) : event.invalidatePaths;
        if ((tags && tags.length > 0) || (queries && queries.length > 0) || (paths && paths.length > 0)) {
          await invalidateRenderCache({
            ...(tags?.length ? { tags } : {}),
            ...(queries?.length ? { queries } : {}),
            ...(paths?.length ? { paths } : {})
          });
        }
      }
      const group = listeners.get(key);
      if (!group || group.size === 0) return;
      const metadata = Object.freeze({ event: key, timestamp: Date.now() });
      await Promise.all([...group].map(async (listener) => {
        try {
          await listener(validated, metadata);
        } catch (error) {
          if (options.onError) options.onError(error, key);
          else throw error;
        }
      }));
    },
    emitBackground<TPayload>(event: DomainEventContract<TPayload> | string, payload: TPayload): void {
      const key = typeof event === 'string' ? event : event.name;
      const task = this.emit(event, payload).catch((error) => {
        options.onError?.(error, key);
      }).finally(() => {
        pending.delete(task);
      });
      pending.add(task);
    },
    async drain(): Promise<void> {
      while (pending.size > 0) {
        await Promise.allSettled([...pending]);
      }
    }
  });
}

export interface JobDefinition<TPayload = unknown, TResult = unknown> {
  readonly kind: 'vx.server.job';
  readonly name: string;
  readonly schema?: UniversalSchema<TPayload>;
  readonly retry?: RetryOptions;
  readonly invalidateTags?: readonly string[] | ((payload: TPayload, result: TResult) => readonly string[]);
  readonly invalidateQueries?: readonly string[] | ((payload: TPayload, result: TResult) => readonly string[]);
  readonly invalidatePaths?: readonly InvalidationPathEntry[] | ((payload: TPayload, result: TResult) => readonly InvalidationPathEntry[]);
  readonly handler: (payload: TPayload, context: { readonly jobId: string; readonly attempt: number }) => Awaitable<TResult>;
}

export function defineJob<TPayload = unknown, TResult = unknown>(options: {
  readonly name: string;
  readonly schema?: UniversalSchema<TPayload>;
  readonly retry?: RetryOptions;
  readonly invalidateTags?: readonly string[] | ((payload: TPayload, result: TResult) => readonly string[]);
  readonly invalidateQueries?: readonly string[] | ((payload: TPayload, result: TResult) => readonly string[]);
  readonly invalidatePaths?: readonly InvalidationPathEntry[] | ((payload: TPayload, result: TResult) => readonly InvalidationPathEntry[]);
  readonly handler: (payload: TPayload, context: { readonly jobId: string; readonly attempt: number }) => Awaitable<TResult>;
}): JobDefinition<TPayload, TResult> {
  const name = options.name.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(name)) {
    throw new TypeError(`Invalid VX job name '${options.name}'.`);
  }
  return Object.freeze({
    kind: 'vx.server.job',
    name,
    ...(options.schema ? { schema: options.schema } : {}),
    ...(options.retry ? { retry: options.retry } : {}),
    ...(options.invalidateTags ? { invalidateTags: options.invalidateTags } : {}),
    ...(options.invalidateQueries ? { invalidateQueries: options.invalidateQueries } : {}),
    ...(options.invalidatePaths ? { invalidatePaths: options.invalidatePaths } : {}),
    handler: options.handler
  });
}

export interface DeadLetterEntry {
  readonly jobId: string;
  readonly jobName: string;
  readonly payload: unknown;
  readonly error: string;
  readonly failedAt: number;
}

export interface EnqueueJobOptions {
  readonly jobId?: string;
  readonly delayMs?: number;
  readonly runAt?: number;
  readonly dedupeKey?: string;
}

export interface PersistedJobRecord {
  readonly jobId: string;
  readonly jobName: string;
  readonly payload: unknown;
  readonly runAt: number;
  readonly dedupeKey?: string;
}

export interface JobQueueDriver {
  persist(record: PersistedJobRecord): Awaitable<void>;
  markCompleted(jobId: string, result: unknown): Awaitable<void>;
  markFailed(entry: DeadLetterEntry): Awaitable<void>;
}

export interface JobQueue {
  register<TPayload, TResult>(job: JobDefinition<TPayload, TResult>): void;
  enqueue<TPayload, TResult>(job: JobDefinition<TPayload, TResult> | string, payload: TPayload, options?: EnqueueJobOptions): string;
  executeNow<TPayload, TResult>(job: JobDefinition<TPayload, TResult> | string, payload: TPayload): Promise<TResult>;
  deadLetters(): readonly DeadLetterEntry[];
  drain(): Promise<void>;
}

export function createJobQueue(options: {
  readonly concurrency?: number;
  readonly maxDeadLetters?: number;
  readonly driver?: JobQueueDriver;
  readonly onInvalidate?: (invalidation: RenderFabricInvalidationInput) => Awaitable<unknown>;
  readonly onError?: (error: unknown, jobName: string, jobId: string) => void;
} = {}): JobQueue {
  const jobs = new Map<string, JobDefinition<any, any>>();
  const deadLetterLog: DeadLetterEntry[] = [];
  const maxDeadLetters = options.maxDeadLetters ?? 500;
  const concurrency = Math.max(1, options.concurrency ?? 4);
  const invalidateFn = options.onInvalidate ?? invalidateRenderCache;
  let activeCount = 0;
  const queue: Array<() => Promise<void>> = [];
  const inFlight = new Set<Promise<void>>();
  const delayedTimers = new Set<ReturnType<typeof setTimeout>>();
  const delayedPromises = new Set<Promise<void>>();
  const activeDedupeKeys = new Map<string, string>();

  const pump = (): void => {
    while (activeCount < concurrency && queue.length > 0) {
      const nextTask = queue.shift()!;
      activeCount += 1;
      const promise = nextTask().finally(() => {
        activeCount -= 1;
        inFlight.delete(promise);
        pump();
      });
      inFlight.add(promise);
    }
  };

  const applyJobInvalidation = async <TPayload, TResult>(
    job: JobDefinition<TPayload, TResult>,
    payload: TPayload,
    result: TResult
  ): Promise<void> => {
    const tags = typeof job.invalidateTags === 'function' ? job.invalidateTags(payload, result) : job.invalidateTags;
    const queries = typeof job.invalidateQueries === 'function' ? job.invalidateQueries(payload, result) : job.invalidateQueries;
    const paths = typeof job.invalidatePaths === 'function' ? job.invalidatePaths(payload, result) : job.invalidatePaths;
    if ((tags && tags.length > 0) || (queries && queries.length > 0) || (paths && paths.length > 0)) {
      await invalidateFn({
        ...(tags?.length ? { tags } : {}),
        ...(queries?.length ? { queries } : {}),
        ...(paths?.length ? { paths } : {})
      });
    }
  };

  const runJob = async <TPayload, TResult>(
    job: JobDefinition<TPayload, TResult>,
    payload: TPayload,
    jobId: string
  ): Promise<TResult> => {
    const validated = job.schema ? await validateWithSchema(job.schema, payload, { source: 'job' }) : payload;
    const result = await withRetry(
      (attempt) => job.handler(validated, { jobId, attempt }),
      job.retry ?? { maxAttempts: 1 }
    );
    await applyJobInvalidation(job, validated, result);
    return result;
  };

  return Object.freeze({
    register<TPayload, TResult>(job: JobDefinition<TPayload, TResult>): void {
      jobs.set(job.name, job);
    },
    enqueue<TPayload, TResult>(
      jobOrName: JobDefinition<TPayload, TResult> | string,
      payload: TPayload,
      enqueueOptions: EnqueueJobOptions = {}
    ): string {
      const job = typeof jobOrName === 'string' ? jobs.get(jobOrName) : jobOrName;
      if (!job) throw new Error(`Unknown VX background job '${String(jobOrName)}'.`);
      if (!jobs.has(job.name)) jobs.set(job.name, job);
      if (enqueueOptions.dedupeKey) {
        const existingId = activeDedupeKeys.get(`${job.name}:${enqueueOptions.dedupeKey}`);
        if (existingId) return existingId;
      }
      const jobId = enqueueOptions.jobId
        ?? globalThis.crypto?.randomUUID?.()
        ?? `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const dedupeCompositeKey = enqueueOptions.dedupeKey ? `${job.name}:${enqueueOptions.dedupeKey}` : undefined;
      if (dedupeCompositeKey) {
        activeDedupeKeys.set(dedupeCompositeKey, jobId);
      }

      const now = Date.now();
      const runAt = enqueueOptions.runAt ?? (enqueueOptions.delayMs ? now + Math.max(0, enqueueOptions.delayMs) : now);
      const delay = Math.max(0, runAt - now);

      if (options.driver) {
        void Promise.resolve(
          options.driver.persist({
            jobId,
            jobName: job.name,
            payload,
            runAt,
            ...(enqueueOptions.dedupeKey ? { dedupeKey: enqueueOptions.dedupeKey } : {})
          })
        ).catch(() => {});
      }

      const scheduleTask = (): void => {
        queue.push(async () => {
          try {
            const result = await runJob(job, payload, jobId);
            if (options.driver) {
              await options.driver.markCompleted(jobId, result);
            }
          } catch (error) {
            const entry: DeadLetterEntry = Object.freeze({
              jobId,
              jobName: job.name,
              payload,
              error: error instanceof Error ? error.message : String(error),
              failedAt: Date.now()
            });
            if (deadLetterLog.length >= maxDeadLetters) deadLetterLog.shift();
            deadLetterLog.push(entry);
            if (options.driver) {
              await Promise.resolve(options.driver.markFailed(entry)).catch(() => {});
            }
            options.onError?.(error, job.name, jobId);
          } finally {
            if (dedupeCompositeKey) {
              activeDedupeKeys.delete(dedupeCompositeKey);
            }
          }
        });
        pump();
      };

      if (delay > 0) {
        const delayedPromise = new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            delayedTimers.delete(timer);
            scheduleTask();
            resolve();
          }, delay);
          delayedTimers.add(timer);
        });
        delayedPromises.add(delayedPromise);
        void delayedPromise.finally(() => delayedPromises.delete(delayedPromise));
      } else {
        scheduleTask();
      }
      return jobId;
    },
    async executeNow<TPayload, TResult>(jobOrName: JobDefinition<TPayload, TResult> | string, payload: TPayload): Promise<TResult> {
      const job = typeof jobOrName === 'string' ? jobs.get(jobOrName) : jobOrName;
      if (!job) throw new Error(`Unknown VX background job '${String(jobOrName)}'.`);
      const jobId = globalThis.crypto?.randomUUID?.() ?? `job-${Date.now().toString(36)}`;
      return await runJob(job, payload, jobId);
    },
    deadLetters(): readonly DeadLetterEntry[] {
      return Object.freeze([...deadLetterLog]);
    },
    async drain(): Promise<void> {
      while (queue.length > 0 || inFlight.size > 0 || delayedPromises.size > 0) {
        if (delayedPromises.size > 0 && queue.length === 0 && inFlight.size === 0) {
          await Promise.allSettled([...delayedPromises]);
        }
        pump();
        if (inFlight.size > 0) await Promise.allSettled([...inFlight]);
      }
      for (const timer of delayedTimers) {
        clearTimeout(timer);
      }
      delayedTimers.clear();
    }
  });
}

let defaultBackgroundQueue: JobQueue | undefined;

/**
 * Enqueues a background job inside any `.vx` `server action`, `server stream`, `loader.ts`,
 * `endpoint.ts`, or modular controller route without blocking the HTTP response.
 */
export function enqueueJob<TPayload, TResult>(
  job: JobDefinition<TPayload, TResult> | string,
  payload: TPayload,
  options: EnqueueJobOptions = {}
): string {
  const scope = optionalServerApplicationScope();
  if (scope?.enqueueJob) {
    return scope.enqueueJob(job, payload, options);
  }
  defaultBackgroundQueue ??= createJobQueue();
  const jobId = defaultBackgroundQueue.enqueue(job, payload, options);
  optionalServerContext()?.waitUntil(defaultBackgroundQueue.drain());
  return jobId;
}

export const enqueueBackgroundJob = enqueueJob;

export interface CronScheduleDefinition {
  readonly kind: 'vx.server.schedule';
  readonly name: string;
  readonly cron: string;
  readonly retry?: RetryOptions;
  readonly preventOverlap?: boolean;
  readonly invalidateTags?: readonly string[];
  readonly invalidateQueries?: readonly string[];
  readonly invalidatePaths?: readonly InvalidationPathEntry[];
  readonly handler: (context: { readonly scheduleName: string; readonly scheduledAt: Date; readonly attempt: number }) => Awaitable<void>;
}

export interface DefineCronOptions {
  readonly name: string;
  readonly cron: string;
  readonly retry?: RetryOptions;
  readonly preventOverlap?: boolean;
  readonly invalidateTags?: readonly string[];
  readonly invalidateQueries?: readonly string[];
  readonly invalidatePaths?: readonly InvalidationPathEntry[];
  readonly handler: (context: { readonly scheduleName: string; readonly scheduledAt: Date; readonly attempt: number }) => Awaitable<void>;
}

export function defineCron(options: DefineCronOptions): CronScheduleDefinition {
  const name = options.name.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(name)) {
    throw new TypeError(`Invalid VX schedule name '${options.name}'.`);
  }
  parseCronFields(options.cron);
  return Object.freeze({
    kind: 'vx.server.schedule',
    name,
    cron: options.cron.trim(),
    ...(options.retry ? { retry: options.retry } : {}),
    ...(options.preventOverlap !== undefined ? { preventOverlap: options.preventOverlap } : {}),
    ...(options.invalidateTags ? { invalidateTags: Object.freeze([...options.invalidateTags]) } : {}),
    ...(options.invalidateQueries ? { invalidateQueries: Object.freeze([...options.invalidateQueries]) } : {}),
    ...(options.invalidatePaths ? { invalidatePaths: Object.freeze([...options.invalidatePaths]) } : {}),
    handler: options.handler
  });
}

export function defineSchedule(options: DefineCronOptions): CronScheduleDefinition {
  return defineCron(options);
}

export interface CronScheduler {
  register(schedule: CronScheduleDefinition): void;
  tick(now?: Date | number): Promise<readonly string[]>;
  start(intervalMs?: number): void;
  stop(): Promise<void>;
}

export function createCronScheduler(options: {
  readonly schedules?: readonly CronScheduleDefinition[];
  readonly acquireLock?: (scheduleName: string, minuteEpoch: number) => Awaitable<boolean>;
  readonly onInvalidate?: (invalidation: RenderFabricInvalidationInput) => Awaitable<unknown>;
  readonly onError?: (error: unknown, scheduleName: string) => void;
} = {}): CronScheduler {
  const registered = new Map<string, CronScheduleDefinition>();
  const lastFiredMinute = new Map<string, number>();
  const runningSchedules = new Set<string>();
  const activeRuns = new Set<Promise<void>>();
  const invalidateFn = options.onInvalidate ?? invalidateRenderCache;
  let timer: ReturnType<typeof setInterval> | undefined;

  for (const schedule of options.schedules ?? []) {
    registered.set(schedule.name, schedule);
  }

  return Object.freeze({
    register(schedule: CronScheduleDefinition): void {
      registered.set(schedule.name, schedule);
    },
    async tick(nowInput: Date | number = Date.now()): Promise<readonly string[]> {
      const date = nowInput instanceof Date ? nowInput : new Date(nowInput);
      const minuteEpoch = Math.floor(date.getTime() / 60_000);
      const fired: string[] = [];

      for (const schedule of registered.values()) {
        if (lastFiredMinute.get(schedule.name) === minuteEpoch) continue;
        if (schedule.preventOverlap !== false && runningSchedules.has(schedule.name)) continue;
        if (!matchesCronExpression(schedule.cron, date)) continue;
        lastFiredMinute.set(schedule.name, minuteEpoch);
        if (options.acquireLock) {
          const locked = await options.acquireLock(schedule.name, minuteEpoch);
          if (!locked) continue;
        }
        fired.push(schedule.name);
        runningSchedules.add(schedule.name);
        const runPromise = (async () => {
          try {
            await withRetry(
              (attempt) => schedule.handler({ scheduleName: schedule.name, scheduledAt: date, attempt }),
              schedule.retry ?? { maxAttempts: 1 }
            );
            if (schedule.invalidateTags?.length || schedule.invalidateQueries?.length || schedule.invalidatePaths?.length) {
              await invalidateFn({
                ...(schedule.invalidateTags?.length ? { tags: schedule.invalidateTags } : {}),
                ...(schedule.invalidateQueries?.length ? { queries: schedule.invalidateQueries } : {}),
                ...(schedule.invalidatePaths?.length ? { paths: schedule.invalidatePaths } : {})
              });
            }
          } catch (error) {
            options.onError?.(error, schedule.name);
          } finally {
            runningSchedules.delete(schedule.name);
          }
        })().finally(() => {
          activeRuns.delete(runPromise);
        });
        activeRuns.add(runPromise);
        await runPromise;
      }
      return Object.freeze(fired);
    },
    start(intervalMs = 15_000): void {
      if (timer) return;
      timer = setInterval(() => {
        void this.tick(new Date());
      }, Math.max(1000, intervalMs));
      timer.unref?.();
    },
    async stop(): Promise<void> {
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
      if (activeRuns.size > 0) {
        await Promise.allSettled([...activeRuns]);
      }
    }
  });
}

export function matchesCronExpression(cron: string, date: Date): boolean {
  const parsed = parseCronFields(cron);
  return (
    parsed.minute.has(date.getUTCMinutes()) &&
    parsed.hour.has(date.getUTCHours()) &&
    parsed.dayOfMonth.has(date.getUTCDate()) &&
    parsed.month.has(date.getUTCMonth() + 1) &&
    parsed.dayOfWeek.has(date.getUTCDay())
  );
}

function parseCronFields(cron: string): {
  minute: ReadonlySet<number>;
  hour: ReadonlySet<number>;
  dayOfMonth: ReadonlySet<number>;
  month: ReadonlySet<number>;
  dayOfWeek: ReadonlySet<number>;
} {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new TypeError(`Invalid 5-field cron expression '${cron}'. Expected 'minute hour dayOfMonth month dayOfWeek'.`);
  }
  return {
    minute: parseCronField(parts[0]!, 0, 59),
    hour: parseCronField(parts[1]!, 0, 23),
    dayOfMonth: parseCronField(parts[2]!, 1, 31),
    month: parseCronField(parts[3]!, 1, 12),
    dayOfWeek: parseCronField(parts[4]!, 0, 6, true)
  };
}

function parseCronField(expr: string, min: number, max: number, allowSundaySeven = false): ReadonlySet<number> {
  const values = new Set<number>();
  for (const part of expr.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) {
      throw new TypeError(`Invalid cron step '${part}'.`);
    }
    let start = min;
    let end = max;
    if (rangePart !== '*') {
      if (rangePart!.includes('-')) {
        const [rawStart, rawEnd] = rangePart!.split('-');
        start = Number(rawStart);
        end = Number(rawEnd);
      } else {
        start = Number(rangePart);
        end = start;
      }
      if (allowSundaySeven) {
        if (start === 7) start = 0;
        if (end === 7) end = 0;
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
        throw new TypeError(`Invalid cron field range '${part}' (bounds ${min}-${max}).`);
      }
    }
    for (let current = start; current <= end; current += step) {
      values.add(current);
    }
  }
  return values;
}

export interface SSEMessage<TData = unknown> {
  readonly id?: string;
  readonly event?: string;
  readonly retryMs?: number;
  readonly data: TData;
}

export interface SSEController<TData = unknown> {
  send(message: SSEMessage<TData> | TData): void;
  comment(text: string): void;
  close(): void;
}

export function createSSEStream<TData = unknown>(
  producer: (controller: SSEController<TData>) => Awaitable<void | (() => Awaitable<void>)>,
  options: { readonly signal?: AbortSignal; readonly headers?: HeadersInit } = {}
): Response {
  const encoder = new TextEncoder();
  let cleanup: (() => Awaitable<void>) | void;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(streamController) {
      const sse: SSEController<TData> = {
        send(input) {
          if (closed) return;
          const isEnvelope = Boolean(
            input && typeof input === 'object' && 'data' in (input as Record<string, unknown>) &&
            Object.keys(input as Record<string, unknown>).every((k) => k === 'id' || k === 'event' || k === 'retryMs' || k === 'data')
          );
          const msg: SSEMessage<TData> = isEnvelope ? (input as SSEMessage<TData>) : { data: input as TData };
          const lines: string[] = [];
          if (msg.id) lines.push(`id: ${String(msg.id).replace(/[\r\n]/g, '')}`);
          if (msg.event) lines.push(`event: ${String(msg.event).replace(/[\r\n]/g, '')}`);
          if (typeof msg.retryMs === 'number' && Number.isFinite(msg.retryMs)) {
            lines.push(`retry: ${Math.max(0, Math.floor(msg.retryMs))}`);
          }
          const serialized = typeof msg.data === 'string' ? msg.data : JSON.stringify(msg.data);
          for (const part of serialized.split(/\r?\n/)) {
            lines.push(`data: ${part}`);
          }
          streamController.enqueue(encoder.encode(`${lines.join('\n')}\n\n`));
        },
        comment(text) {
          if (closed) return;
          streamController.enqueue(encoder.encode(`: ${text.replace(/[\r\n]/g, ' ')}\n\n`));
        },
        close() {
          if (closed) return;
          closed = true;
          try { streamController.close(); } catch { /* ignore */ }
          if (cleanup) void Promise.resolve(cleanup()).catch(() => {});
        }
      };

      options.signal?.addEventListener('abort', () => sse.close(), { once: true });
      try {
        cleanup = await producer(sse);
      } catch (error) {
        closed = true;
        try { streamController.error(error); } catch { /* ignore */ }
      }
    },
    async cancel() {
      closed = true;
      if (cleanup) await cleanup();
    }
  });

  const headers = new Headers(options.headers);
  headers.set('content-type', 'text/event-stream; charset=utf-8');
  headers.set('cache-control', 'no-cache, no-transform');
  headers.set('connection', 'keep-alive');
  return new Response(stream, { status: 200, headers });
}

export * from './cluster.js';
export * from './websocket.js';

