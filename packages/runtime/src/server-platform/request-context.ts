import type { RequestRuntime } from '../request-runtime.js';
import type { RuntimePathInvalidationScope } from '../invalidation.js';

export interface ServerRequestContext {
  request: Request;
  runtime: RequestRuntime;
  routeId?: string;
  params: Readonly<Record<string, unknown>>;
  locals: Readonly<Record<string, unknown>>;
  signal: AbortSignal;
}

export interface AsyncRequestStorage<T> {
  run<R>(value: T, operation: () => R): R;
  getStore(): T | undefined;
}

const storage = await createRequestStorage();

export function runWithServerRequest<T>(context: ServerRequestContext, operation: () => T): T {
  return storage.run(context, operation);
}

export function currentServerRequest(): ServerRequestContext {
  const context = storage.getStore();
  if (!context) throw new Error('No active VX server request context.');
  return context;
}

export function optionalServerRequest(): ServerRequestContext | undefined {
  return storage.getStore();
}

export function invalidateServerTags(tags: readonly string[]): void {
  currentServerRequest().runtime.invalidateTags(tags);
}

export function invalidateServerQuery(name: string): void {
  currentServerRequest().runtime.invalidateQuery(name);
}

export function invalidateServerPath(path: string, scope: RuntimePathInvalidationScope = 'page'): void {
  currentServerRequest().runtime.invalidatePath(path, scope);
}

export function revalidatePath(path: string, scope: RuntimePathInvalidationScope = 'page'): void {
  invalidateServerPath(path, scope);
}

export function revalidateTag(tag: string | readonly string[]): void {
  invalidateServerTags(typeof tag === 'string' ? [tag] : tag);
}

async function createRequestStorage(): Promise<AsyncRequestStorage<ServerRequestContext>> {
  return await createAsyncContextStorage<ServerRequestContext>() ?? createGuardedFallbackStorage();
}

/** Real per-async-flow storage when the host has it; `undefined` on runtimes without async-context support. */
export async function createAsyncContextStorage<T>(): Promise<AsyncRequestStorage<T> | undefined> {
  const native = (globalThis as typeof globalThis & {
    AsyncLocalStorage?: new <V>() => AsyncRequestStorage<V>;
  }).AsyncLocalStorage;
  if (native) return new native<T>();
  try {
    const specifier = `node:${'async_hooks'}`;
    const module = await import(/* @vite-ignore */ specifier) as {
      AsyncLocalStorage?: new <V>() => AsyncRequestStorage<V>;
    };
    if (module.AsyncLocalStorage) return new module.AsyncLocalStorage<T>();
  } catch {
    // Fetch runtimes without Node compatibility have no async-context storage.
  }
  return undefined;
}

function createGuardedFallbackStorage(): AsyncRequestStorage<ServerRequestContext> {
  const stack: ServerRequestContext[] = [];
  return {
    run<T>(context: ServerRequestContext, operation: () => T): T {
      const current = stack.at(-1);
      if (current && current.request !== context.request) {
        throw new Error('VX edge request context requires runtime async-context support for concurrent requests. Enable the platform compatibility flag or provide AsyncLocalStorage.');
      }
      stack.push(context);
      let result: T;
      try { result = operation(); }
      catch (error) { stack.pop(); throw error; }
      if (isPromiseLike(result)) {
        return Promise.resolve(result).finally(() => { stack.pop(); }) as T;
      }
      stack.pop();
      return result;
    },
    getStore(): ServerRequestContext | undefined { return stack.at(-1); }
  };
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return !!value && (typeof value === 'object' || typeof value === 'function') && typeof (value as PromiseLike<unknown>).then === 'function';
}
