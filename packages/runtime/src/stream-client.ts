import { deserializeServerValue, serializeServerValue } from './server-platform/serialization.js';
import type { ServerStreamFrame } from './server-platform/streams.js';
import type { QueryClient } from './query/client.js';
import type { RuntimeInvalidation } from './invalidation.js';
import type { RuntimeInvalidationContext } from './rpc.js';
import { effect, state } from './state.js';

export type ServerStreamStatus = 'idle' | 'streaming' | 'completed' | 'error' | 'aborted';

export interface ServerStreamSnapshot<TChunk = unknown, TResult = unknown> {
  readonly status: ServerStreamStatus;
  readonly streaming: boolean;
  readonly running: boolean;
  readonly chunks: readonly TChunk[];
  readonly latest: TChunk | undefined;
  readonly data: TResult | undefined;
  readonly error: Error | undefined;
  readonly startedAt: number | undefined;
  readonly finishedAt: number | undefined;
}

export interface ServerStreamClientOptions<TChunk = unknown, TResult = unknown> {
  queryClient?: QueryClient;
  endpoint?: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  onChunk?: (chunk: TChunk, index: number, chunks: readonly TChunk[]) => void;
  onComplete?: (result: TResult | undefined, chunks: readonly TChunk[]) => void;
  onError?: (error: Error) => void;
  applyInvalidation?: (invalidation: RuntimeInvalidation, context: RuntimeInvalidationContext) => void | Promise<void>;
}

export interface ServerStreamExecution<TChunk = unknown, TResult = unknown>
  extends Promise<TResult | undefined>,
    AsyncIterable<TChunk> {
  abort(reason?: unknown): void;
}

export interface ServerStreamClient<
  TArgs extends unknown[] = unknown[],
  TChunk = unknown,
  TResult = unknown
> {
  (...args: TArgs): ServerStreamExecution<TChunk, TResult>;
  start(...args: TArgs): ServerStreamExecution<TChunk, TResult>;
  readonly status: ServerStreamStatus;
  readonly streaming: boolean;
  readonly running: boolean;
  readonly chunks: readonly TChunk[];
  readonly latest: TChunk | undefined;
  readonly data: TResult | undefined;
  readonly error: Error | undefined;
  readonly snapshot: ServerStreamSnapshot<TChunk, TResult>;
  abort(reason?: unknown): void;
  cancel(reason?: unknown): void;
  reset(): void;
  subscribe(listener: (snapshot: ServerStreamSnapshot<TChunk, TResult>) => void): () => void;
}

function createIdleStreamSnapshot<TChunk, TResult>(): ServerStreamSnapshot<TChunk, TResult> {
  return Object.freeze({
    status: 'idle',
    streaming: false,
    running: false,
    chunks: Object.freeze([]),
    latest: undefined,
    data: undefined,
    error: undefined,
    startedAt: undefined,
    finishedAt: undefined
  });
}

export function createServerStream<
  TArgs extends unknown[] = unknown[],
  TChunk = unknown,
  TResult = unknown
>(
  name: string,
  options: ServerStreamClientOptions<TChunk, TResult> = {}
): ServerStreamClient<TArgs, TChunk, TResult> {
  const snapshotNode = state<ServerStreamSnapshot<TChunk, TResult>>(createIdleStreamSnapshot());
  const listeners = new Set<(snapshot: ServerStreamSnapshot<TChunk, TResult>) => void>();
  let currentController: AbortController | undefined;
  let generation = 0;

  const updateSnapshot = (next: ServerStreamSnapshot<TChunk, TResult>): void => {
    const frozen = Object.freeze(next);
    snapshotNode.value = frozen;
    for (const listener of listeners) {
      try {
        listener(frozen);
      } catch {
        // Isolate subscriber errors
      }
    }
  };

  const start = (...args: TArgs): ServerStreamExecution<TChunk, TResult> => {
    if (currentController) {
      currentController.abort(new DOMException('Superseded stream execution', 'AbortError'));
    }
    const controller = new AbortController();
    const runGeneration = ++generation;
    currentController = controller;
    const startedAt = Date.now();

    updateSnapshot({
      status: 'streaming',
      streaming: true,
      running: true,
      chunks: Object.freeze([]),
      latest: undefined,
      data: undefined,
      error: undefined,
      startedAt,
      finishedAt: undefined
    });

    const chunkQueue: TChunk[] = [];
    const chunkResolvers: Array<{
      resolve: (result: IteratorResult<TChunk>) => void;
      reject: (error: unknown) => void;
    }> = [];
    let streamFinished = false;
    let streamError: unknown;

    const pushIterChunk = (chunk: TChunk): void => {
      const waiter = chunkResolvers.shift();
      if (waiter) {
        waiter.resolve({ value: chunk, done: false });
      } else {
        chunkQueue.push(chunk);
      }
    };

    const finishIter = (err?: unknown): void => {
      streamFinished = true;
      streamError = err;
      while (chunkResolvers.length > 0) {
        const waiter = chunkResolvers.shift()!;
        if (err !== undefined) {
          waiter.reject(err);
        } else {
          waiter.resolve({ value: undefined as unknown as TChunk, done: true });
        }
      }
    };

    const runPromise = (async (): Promise<TResult | undefined> => {
      const fetchImpl = options.fetch ?? globalThis.fetch;
      const endpoint = options.endpoint ?? '/_vx/stream/';
      const rawUrl = `${endpoint}${encodeURIComponent(name)}`;
      const origin =
        options.baseUrl ??
        (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'http://vx.local');
      const targetUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://') ? rawUrl : new URL(rawUrl, origin).toString();

      const csrfToken =
        typeof document !== 'undefined'
          ? document.querySelector<HTMLMetaElement>('meta[name="vx-csrf"]')?.content
          : undefined;
      const routePath =
        typeof window !== 'undefined' && window.location?.pathname ? window.location.pathname : '/';

      const headers = new Headers({
        'content-type': 'application/vnd.vx.action+json',
        accept: 'text/event-stream',
        'x-vx-route': routePath,
        ...(csrfToken ? { 'x-vx-csrf': csrfToken } : {})
      });
      if (!headers.has('origin')) {
        headers.set('origin', new URL(targetUrl).origin);
      }
      if (options.headers) {
        const extra = new Headers(
          typeof options.headers === 'function' ? await options.headers() : options.headers
        );
        extra.forEach((value, key) => headers.set(key, value));
      }

      try {
        const response = await fetchImpl(targetUrl, {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: serializeServerValue({ args }),
          signal: controller.signal
        });

        if (!response.ok) {
          let errorMessage = `Server stream '${name}' failed with status ${response.status}.`;
          try {
            const text = await response.text();
            if (text) {
              const parsed = deserializeServerValue(text) as { error?: { message?: string } };
              if (parsed?.error?.message) errorMessage = parsed.error.message;
            }
          } catch {
            // Keep default status message
          }
          throw new Error(errorMessage);
        }

        if (!response.body) {
          throw new Error(`Server stream '${name}' response did not include a readable stream body.`);
        }

        const reader = response.body.getReader();
        const onAbort = () => {
          try {
            reader.cancel(controller.signal.reason);
          } catch {
            // Ignore
          }
        };
        controller.signal.addEventListener('abort', onAbort, { once: true });
        const decoder = new TextDecoder();
        let buffer = '';
        const accumulatedChunks: TChunk[] = [];
        let finalValue: TResult | undefined;
        let sawComplete = false;

        const processBlock = async (block: string): Promise<void> => {
          const trimmed = block.trim();
          if (!trimmed || trimmed.startsWith(':')) return;
          let eventType = 'message';
          const dataLines: string[] = [];
          for (const line of trimmed.split(/\r?\n/)) {
            if (line.startsWith('event:')) {
              eventType = line.slice('event:'.length).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice('data:'.length).trimStart());
            }
          }
          if (dataLines.length === 0) return;
          const rawData = dataLines.join('\n');
          const frame = deserializeServerValue(rawData) as ServerStreamFrame<TChunk, TResult>;

          if (eventType === 'chunk' || frame.type === 'chunk') {
            const chunkFrame = frame as Extract<ServerStreamFrame<TChunk, TResult>, { type: 'chunk' }>;
            accumulatedChunks.push(chunkFrame.chunk);
            const frozenChunks = Object.freeze([...accumulatedChunks]);
            if (runGeneration === generation) {
              updateSnapshot({
                status: 'streaming',
                streaming: true,
                running: true,
                chunks: frozenChunks,
                latest: chunkFrame.chunk,
                data: undefined,
                error: undefined,
                startedAt,
                finishedAt: undefined
              });
            }
            pushIterChunk(chunkFrame.chunk);
            options.onChunk?.(chunkFrame.chunk, chunkFrame.index, frozenChunks);
          } else if (eventType === 'complete' || frame.type === 'complete') {
            const completeFrame = frame as Extract<ServerStreamFrame<TChunk, TResult>, { type: 'complete' }>;
            finalValue = completeFrame.value;
            sawComplete = true;
            if (completeFrame.invalidation) {
              const invContext: RuntimeInvalidationContext = { source: 'action' };
              if (options.applyInvalidation) {
                await options.applyInvalidation(completeFrame.invalidation, invContext);
              } else {
                applyStreamInvalidation(options.queryClient, completeFrame.invalidation);
              }
            }
          } else if (eventType === 'error' || frame.type === 'error') {
            const errorFrame = frame as Extract<ServerStreamFrame<TChunk, TResult>, { type: 'error' }>;
            const err = new Error(errorFrame.error?.message ?? `Server stream '${name}' failed.`);
            (err as Error & { code?: string }).code = errorFrame.error?.code;
            throw err;
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let separatorIndex = buffer.indexOf('\n\n');
            while (separatorIndex >= 0) {
              const rawEvent = buffer.slice(0, separatorIndex);
              buffer = buffer.slice(separatorIndex + 2);
              await processBlock(rawEvent);
              separatorIndex = buffer.indexOf('\n\n');
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            await processBlock(buffer);
          }
        } finally {
          controller.signal.removeEventListener('abort', onAbort);
          try {
            reader.releaseLock();
          } catch {
            // Ignore
          }
        }

        if (controller.signal.aborted) {
          if (runGeneration === generation) {
            if (currentController === controller) currentController = undefined;
            updateSnapshot({
              ...snapshotNode.value,
              status: 'aborted',
              streaming: false,
              running: false,
              finishedAt: Date.now()
            });
          }
          finishIter();
          return undefined;
        }

        // A body that ends without its completion frame was cut short (proxy timeout, server crash), not finished.
        if (!sawComplete) throw new Error('VX server stream ended before it completed.');

        const frozenChunks = Object.freeze([...accumulatedChunks]);
        if (runGeneration === generation) {
          if (currentController === controller) currentController = undefined;
          updateSnapshot({
            status: 'completed',
            streaming: false,
            running: false,
            chunks: frozenChunks,
            latest: frozenChunks[frozenChunks.length - 1],
            data: finalValue,
            error: undefined,
            startedAt,
            finishedAt: Date.now()
          });
        }
        finishIter();
        options.onComplete?.(finalValue, frozenChunks);
        return finalValue;
      } catch (caught) {
        if (currentController === controller) currentController = undefined;
        if (controller.signal.aborted) {
          if (runGeneration === generation) {
            updateSnapshot({
              ...snapshotNode.value,
              status: 'aborted',
              streaming: false,
              running: false,
              finishedAt: Date.now()
            });
          }
          finishIter();
          return undefined;
        }
        const normalizedError = caught instanceof Error ? caught : new Error(String(caught));
        if (runGeneration === generation) {
          updateSnapshot({
            ...snapshotNode.value,
            status: 'error',
            streaming: false,
            running: false,
            error: normalizedError,
            finishedAt: Date.now()
          });
        }
        finishIter(normalizedError);
        options.onError?.(normalizedError);
        throw normalizedError;
      }
    })();

    const asyncIterator: AsyncIterator<TChunk> = {
      next(): Promise<IteratorResult<TChunk>> {
        if (chunkQueue.length > 0) {
          return Promise.resolve({ value: chunkQueue.shift()!, done: false });
        }
        if (streamFinished) {
          if (streamError !== undefined) {
            return Promise.reject(streamError);
          }
          return Promise.resolve({ value: undefined as unknown as TChunk, done: true });
        }
        return new Promise<IteratorResult<TChunk>>((resolve, reject) => {
          chunkResolvers.push({ resolve, reject });
        });
      },
      return(): Promise<IteratorResult<TChunk>> {
        controller.abort(new DOMException('Stream iteration stopped.', 'AbortError'));
        return Promise.resolve({ value: undefined as unknown as TChunk, done: true });
      }
    };

    const execution = Object.assign(runPromise, {
      abort(reason?: unknown) {
        controller.abort(reason ?? new DOMException('Stream aborted.', 'AbortError'));
      },
      [Symbol.asyncIterator]() {
        return asyncIterator;
      }
    }) as ServerStreamExecution<TChunk, TResult>;

    return execution;
  };

  const abort = (reason?: unknown): void => {
    if (!currentController) return;
    const ctrl = currentController;
    currentController = undefined;
    ctrl.abort(reason ?? new DOMException('Stream aborted.', 'AbortError'));
    updateSnapshot({
      ...snapshotNode.value,
      status: 'aborted',
      streaming: false,
      running: false,
      finishedAt: Date.now()
    });
  };

  const reset = (): void => {
    if (currentController) {
      abort();
    }
    updateSnapshot(createIdleStreamSnapshot());
  };

  const subscribe = (listener: (snapshot: ServerStreamSnapshot<TChunk, TResult>) => void): (() => void) => {
    listeners.add(listener);
    const fx = effect(() => {
      void snapshotNode.value;
    });
    return () => {
      listeners.delete(listener);
      fx.dispose();
    };
  };

  const client = ((...args: TArgs) => start(...args)) as ServerStreamClient<TArgs, TChunk, TResult>;
  client.start = start;
  client.abort = abort;
  client.cancel = abort;
  client.reset = reset;
  client.subscribe = subscribe;

  Object.defineProperties(client, {
    status: { get: () => snapshotNode.value.status },
    streaming: { get: () => snapshotNode.value.streaming },
    running: { get: () => snapshotNode.value.running },
    chunks: { get: () => snapshotNode.value.chunks },
    latest: { get: () => snapshotNode.value.latest },
    data: { get: () => snapshotNode.value.data },
    error: { get: () => snapshotNode.value.error },
    snapshot: { get: () => snapshotNode.value }
  });

  return client;
}

function applyStreamInvalidation(
  queryClient: QueryClient | undefined,
  invalidation: RuntimeInvalidation | undefined
): void {
  if (!queryClient || !invalidation) return;
  for (const query of invalidation.queries) queryClient.invalidate(query);
  if (invalidation.tags.length > 0) queryClient.invalidateTags(invalidation.tags);
}
