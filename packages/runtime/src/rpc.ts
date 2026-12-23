import { deserializeServerValue, serializeServerValue } from './server-platform/serialization.js';
import type { QueryClient } from './query/client.js';
import type { RuntimeInvalidation } from './invalidation.js';

export interface ServerActionResponse<T = unknown> {
  ok: boolean;
  value?: T;
  invalidation?: RuntimeInvalidation;
  error?: { message: string; code?: string };
}

export interface ServerActionClientOptions {
  queryClient?: QueryClient;
  endpoint?: string;
  applyInvalidation?: (invalidation: RuntimeInvalidation, context: RuntimeInvalidationContext) => void | Promise<void>;
}

export interface RuntimeInvalidationContext {
  mutationId?: string;
  source: 'action' | 'form' | 'manual' | 'replay';
  replayed?: boolean;
}

export interface ServerActionInvocationOptions {
  mutationId?: string;
  /** Aborts the request, so cancelling or timing out the action also stops the network call. */
  signal?: AbortSignal;
}
export interface ServerActionClient<TArgs extends unknown[], TResult> {
  (...args: TArgs): Promise<TResult>;
  invoke(args: TArgs, options?: ServerActionInvocationOptions): Promise<TResult>;
}

export function createServerAction<TArgs extends unknown[], TResult>(name: string, options: ServerActionClientOptions = {}): ServerActionClient<TArgs, TResult> {
  const invoke = async (args: TArgs, invocation: ServerActionInvocationOptions = {}): Promise<TResult> => {
    const token = document.querySelector<HTMLMetaElement>('meta[name="vx-csrf"]')?.content;
    const endpoint = options.endpoint ?? '/_vx/rpc/';
    const mutationId = invocation.mutationId ?? createMutationIdentity();
    const response = await fetch(`${endpoint}${encodeURIComponent(name)}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/vnd.vx.action+json',
        'x-vx-route': window.location.pathname,
        'x-vx-mutation-id': mutationId,
        ...(token ? { 'x-vx-csrf': token } : {})
      },
      body: serializeServerValue({ args }),
      ...(invocation.signal ? { signal: invocation.signal } : {})
    });

    let payload: ServerActionResponse<TResult> | undefined;
    try {
      payload = deserializeServerValue(await response.text()) as ServerActionResponse<TResult>;
    } catch (cause) {
      // An answer that is not an action payload (a proxy error page, an empty body) is a failed call, not a parse error.
      if (response.ok) throw cause;
    }
    if (!response.ok || !payload?.ok) {
      // The code lets the caller tell failures apart (`VX_UNAUTHORIZED`, a validation code) without parsing the message.
      throw Object.assign(new Error(payload?.error?.message ?? `Server action '${name}' failed with status ${response.status}.`), {
        status: response.status,
        ...(payload?.error?.code ? { code: payload.error.code } : {})
      });
    }
    const context: RuntimeInvalidationContext = {
      mutationId,
      source: response.headers.get('x-vx-mutation-replayed') === '1' ? 'replay' : 'action',
      ...(response.headers.get('x-vx-mutation-replayed') === '1' ? { replayed: true } : {})
    };
    if (payload.invalidation) {
      if (options.applyInvalidation) await options.applyInvalidation(payload.invalidation, context);
      else applyClientInvalidation(options.queryClient, payload.invalidation);
    }
    return payload.value as TResult;
  };
  const callable = ((...args: TArgs) => invoke(args)) as ServerActionClient<TArgs, TResult>;
  callable.invoke = invoke;
  return callable;
}

function createMutationIdentity(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function applyClientInvalidation(queryClient: QueryClient | undefined, invalidation: RuntimeInvalidation | undefined): void {
  if (!queryClient || !invalidation) return;
  for (const query of invalidation.queries) queryClient.invalidate(query);
  if (invalidation.tags.length > 0) queryClient.invalidateTags(invalidation.tags);
}
