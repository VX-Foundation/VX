/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { currentServerRequest, optionalServerRequest, runWithServerRequest, type ServerRequestContext } from './request-context.js';
import { createRequestRuntime } from '../request-runtime.js';
import { deserializeServerValue, serializeServerValue } from './serialization.js';
import { assertSafeActionValue } from './actions.js';
import { hasRuntimeInvalidation, type RuntimeInvalidation } from '../invalidation.js';
import type {
  ServerActionAuthorization,
  ServerActionCsrfPolicy,
  ServerActionParameterContract,
  ServerActionSchemaIssue,
  ServerActionSchemaValidator
} from './actions.js';

export interface ServerStreamContract {
  id: string;
  name: string;
  parameters: readonly ServerActionParameterContract[];
  chunkType?: string;
  chunkSchema?: ServerActionSchemaValidator;
  returnType?: string;
  returnSchema?: ServerActionSchemaValidator;
  authorization: ServerActionAuthorization;
  csrf: ServerActionCsrfPolicy;
  roles?: readonly string[];
  permissions?: readonly string[];
}

export interface ServerStreamExecutionContext<TChunk = unknown> {
  readonly request: Request;
  readonly requestId: string;
  readonly signal: AbortSignal;
  readonly locals: Readonly<Record<string, unknown>>;
  emit(chunk: TChunk): void;
}

export type ServerStreamHandler<TArgs extends unknown[] = unknown[], TChunk = unknown, TResult = unknown> = (
  context: ServerStreamExecutionContext<TChunk>,
  ...args: TArgs
) => AsyncIterable<TChunk> | Iterable<TChunk> | Promise<TResult | void> | TResult | void;

interface RegisteredServerStream {
  contract: ServerStreamContract;
  handler: ServerStreamHandler<any[], any, any>;
}

export interface ServerStreamAuthorizationContext {
  request: Request;
  stream: ServerStreamContract;
  locals: Readonly<Record<string, unknown>>;
}

export interface DispatchServerStreamOptions {
  requestId?: string;
  streamName?: string;
  applicationId?: string;
  sessionId?: string;
  routeId?: string;
  locals?: Readonly<Record<string, unknown>>;
  maxBodyBytes?: number;
  expectedOrigin?: string;
  heartbeatIntervalMs?: number;
  authorize?: (context: ServerStreamAuthorizationContext) => boolean | Promise<boolean>;
  verifyCsrf?: (request: Request, stream: ServerStreamContract) => boolean | Promise<boolean>;
  onInvalidate?: (invalidation: RuntimeInvalidation) => RuntimeInvalidation | void | Promise<RuntimeInvalidation | void>;
  onInvalidationError?: (error: unknown, invalidation: RuntimeInvalidation) => void;
}

export type ServerStreamFrame<TChunk = unknown, TResult = unknown> =
  | { readonly type: 'chunk'; readonly index: number; readonly chunk: TChunk }
  | { readonly type: 'complete'; readonly value?: TResult; readonly invalidation?: RuntimeInvalidation }
  | {
      readonly type: 'error';
      readonly error: {
        readonly code: string;
        readonly message: string;
        readonly errors?: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
      };
    };

const serverStreams = new Map<string, RegisteredServerStream>();

export function registerServerStream<T extends ServerStreamHandler<any[], any, any>>(name: string, handler: T): T;
export function registerServerStream<T extends ServerStreamHandler<any[], any, any>>(contract: ServerStreamContract, handler: T): T;
export function registerServerStream<T extends ServerStreamHandler<any[], any, any>>(
  nameOrContract: string | ServerStreamContract,
  handler: T
): T {
  const contract = normalizeStreamContract(
    typeof nameOrContract === 'string' ? defaultStreamContract(nameOrContract) : nameOrContract
  );
  const existing = serverStreams.get(contract.id);
  if (existing) {
    if (!streamContractsEqual(existing.contract, contract)) {
      throw new Error(`Server stream id '${contract.id}' is already registered with a different contract.`);
    }
    serverStreams.set(contract.id, { contract, handler });
    return handler;
  }
  serverStreams.set(contract.id, { contract, handler });
  return handler;
}

export function getServerStream(nameOrId: string): ServerStreamHandler | undefined {
  return findStream(nameOrId)?.handler;
}

export function getServerStreamContract(nameOrId: string): ServerStreamContract | undefined {
  return findStream(nameOrId)?.contract;
}

export function clearServerStreams(): void {
  serverStreams.clear();
}

export function serverStreamRequest(): ServerRequestContext {
  return currentServerRequest();
}

export async function dispatchServerStream(
  request: Request,
  options: DispatchServerStreamOptions = {}
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonProblemResponse(
      405,
      { ok: false, error: { code: 'VX_STREAM_METHOD', message: 'Server streams require POST.' } },
      { allow: 'POST' }
    );
  }
  const streamName = options.streamName ?? streamNameFromURL(request.url);
  const entry = streamName ? findStream(streamName) : undefined;
  if (!entry) {
    return jsonProblemResponse(404, {
      ok: false,
      error: { code: 'VX_STREAM_UNKNOWN', message: 'Unknown server stream.' }
    });
  }

  const originFailure = validateStreamOrigin(request, options.expectedOrigin, entry.contract.csrf);
  if (originFailure) return originFailure;
  if (entry.contract.csrf === 'required') {
    if (!options.verifyCsrf || !(await options.verifyCsrf(request, entry.contract))) {
      return jsonProblemResponse(403, {
        ok: false,
        error: { code: 'VX_STREAM_CSRF', message: 'CSRF verification failed.' }
      });
    }
  }

  const locals: Readonly<Record<string, unknown>> = options.locals ?? Object.freeze({});
  if (
    entry.contract.authorization === 'authenticated' ||
    entry.contract.roles?.length ||
    entry.contract.permissions?.length
  ) {
    const authorized = options.authorize
      ? await options.authorize({ request, stream: entry.contract, locals })
      : Boolean(options.sessionId || locals['principal']);
    if (!authorized || !matchesStreamRoleAndPermissionPolicy(entry.contract, locals)) {
      return jsonProblemResponse(403, {
        ok: false,
        error: { code: 'VX_STREAM_FORBIDDEN', message: 'The stream is not authorized.' }
      });
    }
  }

  const maxBodyBytes = normalizeMaximumBodyBytes(options.maxBodyBytes);
  let args: unknown[];
  try {
    const rawArgs = await parseStreamBody(request, maxBodyBytes);
    args = await validateStreamArguments(entry.contract, rawArgs);
  } catch (error) {
    const inputProblem = normalizeStreamInputError(error);
    return jsonProblemResponse(inputProblem.status, {
      ok: false,
      error: {
        code: inputProblem.code,
        message: inputProblem.message,
        ...(inputProblem.errors?.length ? { errors: inputProblem.errors } : {})
      }
    });
  }

  const parentRequest = optionalServerRequest();
  const ownsRuntime = !parentRequest?.runtime;
  const requestId = options.requestId ?? parentRequest?.runtime.requestId ?? cryptoRandomId();
  const runtime =
    parentRequest?.runtime ??
    createRequestRuntime({
      requestId,
      ...(options.applicationId ? { applicationId: options.applicationId } : {}),
      ...(options.sessionId ? { sessionId: options.sessionId } : {}),
      ...(options.routeId ? { routeId: options.routeId } : {})
    });

  const abortController = new AbortController();
  const onRequestAbort = (): void => {
    abortController.abort(request.signal.reason ?? new DOMException('Stream request aborted.', 'AbortError'));
  };
  if (request.signal.aborted) {
    onRequestAbort();
  } else {
    request.signal.addEventListener('abort', onRequestAbort, { once: true });
  }

  const requestContext: ServerRequestContext = {
    request,
    runtime,
    ...(options.routeId ? { routeId: options.routeId } : {}),
    params: Object.freeze({}),
    locals,
    signal: abortController.signal
  };

  const encoder = new TextEncoder();
  let closed = false;
  let chunkIndex = 0;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (heartbeatTimer !== undefined) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
    request.signal.removeEventListener('abort', onRequestAbort);
    if (!abortController.signal.aborted) {
      abortController.abort(new DOMException('Stream closed.', 'AbortError'));
    }
    if (ownsRuntime) {
      try {
        runtime.dispose();
      } catch {
        // Isolate runtime disposal errors on stream close
      }
    }
  };

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const pendingChunkValidations: Promise<void>[] = [];

      const writeSseEvent = (event: string, payload: ServerStreamFrame): void => {
        if (closed || abortController.signal.aborted) return;
        const serialized = serializeServerValue(payload);
        const frame = `event: ${event}\ndata: ${serialized}\n\n`;
        controller.enqueue(encoder.encode(frame));
      };

      const emitChunk = (rawChunk: unknown): void => {
        if (closed || abortController.signal.aborted) return;
        const index = chunkIndex++;
        const validationPromise = (async () => {
          const validatedChunk = await validateChunkValue(entry.contract, rawChunk);
          writeSseEvent('chunk', { type: 'chunk', index, chunk: validatedChunk });
        })();
        // Awaited in batches below; marked handled so a chunk rejected after an abort is not an unhandled rejection.
        void validationPromise.catch(() => undefined);
        pendingChunkValidations.push(validationPromise);
      };

      if (options.heartbeatIntervalMs && options.heartbeatIntervalMs > 0) {
        heartbeatTimer = setInterval(() => {
          if (closed || abortController.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`: heartbeat ${Date.now()}\n\n`));
          } catch {
            cleanup();
          }
        }, options.heartbeatIntervalMs);
        (heartbeatTimer as { unref?: () => void }).unref?.();
      }

      const streamContext: ServerStreamExecutionContext = Object.freeze({
        request,
        requestId,
        signal: abortController.signal,
        locals,
        emit: emitChunk
      });

      void (async () => {
        try {
          let finalValue: unknown = undefined;
          await runWithServerRequest(requestContext, async () => {
            const handlerOutput = await entry.handler(streamContext, ...args);

            if (isAsyncIterable(handlerOutput)) {
              const iterator = handlerOutput[Symbol.asyncIterator]();
              while (true) {
                if (closed || abortController.signal.aborted) {
                  // Lets the generator run its `finally` (close cursors, unsubscribe) when the client went away.
                  try { await iterator.return?.(); } catch { /* the stream is already being torn down */ }
                  break;
                }
                const { done, value } = await iterator.next();
                if (done) {
                  if (value !== undefined) {
                    finalValue = value;
                  }
                  break;
                }
                emitChunk(value);
                if (pendingChunkValidations.length > 0) {
                  await Promise.all(pendingChunkValidations.splice(0, pendingChunkValidations.length));
                }
              }
            } else if (isSyncIterable(handlerOutput)) {
              const iterator = handlerOutput[Symbol.iterator]();
              while (true) {
                if (closed || abortController.signal.aborted) {
                  try { iterator.return?.(); } catch { /* the stream is already being torn down */ }
                  break;
                }
                const { done, value } = iterator.next();
                if (done) {
                  if (value !== undefined) {
                    finalValue = value;
                  }
                  break;
                }
                emitChunk(value);
                if (pendingChunkValidations.length > 0) {
                  await Promise.all(pendingChunkValidations.splice(0, pendingChunkValidations.length));
                }
              }
            } else {
              finalValue = handlerOutput;
            }
          });

          if (pendingChunkValidations.length > 0) {
            await Promise.all(pendingChunkValidations.splice(0, pendingChunkValidations.length));
          }

          if (closed || abortController.signal.aborted) {
            cleanup();
            return;
          }

          if (finalValue !== undefined) {
            finalValue = await validateReturnValue(entry.contract, finalValue);
          }

          let invalidation = runtime.invalidationSnapshot();
          if (hasRuntimeInvalidation(invalidation) && options.onInvalidate) {
            try {
              const resolved = await options.onInvalidate(invalidation);
              if (resolved) invalidation = resolved;
            } catch (invError) {
              try {
                options.onInvalidationError?.(invError, invalidation);
              } catch {
                // Invalidation observability is isolated
              }
            }
          }

          writeSseEvent('complete', {
            type: 'complete',
            ...(finalValue !== undefined ? { value: finalValue } : {}),
            ...(hasRuntimeInvalidation(invalidation) ? { invalidation } : {})
          });
          cleanup();
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        } catch (error) {
          if (closed || abortController.signal.aborted) {
            cleanup();
            return;
          }
          const publicError = normalizePublicStreamError(error);
          try {
            const serialized = serializeServerValue({
              type: 'error',
              error: {
                code: publicError.code,
                message: publicError.message,
                ...(publicError.errors?.length ? { errors: publicError.errors } : {})
              }
            } satisfies ServerStreamFrame);
            controller.enqueue(encoder.encode(`event: error\ndata: ${serialized}\n\n`));
          } catch {
            // Ignore write failures if stream is already closing
          }
          cleanup();
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      })();
    },
    cancel() {
      cleanup();
    }
  });

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no'
    }
  });
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

function isSyncIterable(value: unknown): value is Iterable<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function'
  );
}

function normalizeStreamContract(contract: ServerStreamContract): ServerStreamContract {
  if (!contract.id.trim() || !contract.name.trim()) {
    throw new TypeError('Server stream contract requires a stable id and name.');
  }
  if (contract.id.length > 256 || contract.name.length > 128) {
    throw new TypeError('Server stream id or name exceeds the safety limit.');
  }
  if (contract.authorization !== 'public' && contract.authorization !== 'authenticated') {
    throw new TypeError('Invalid server stream authorization policy.');
  }
  if (!['required', 'same-origin', 'disabled'].includes(contract.csrf)) {
    throw new TypeError('Invalid server stream CSRF policy.');
  }
  if (contract.parameters.length > 32) {
    throw new TypeError('Server streams support at most 32 parameters.');
  }
  const names = new Set<string>();
  let optionalSeen = false;
  const parameters = contract.parameters.map((parameter) => {
    if (!parameter.name.trim() || names.has(parameter.name)) {
      throw new TypeError(`Invalid or duplicate server stream parameter '${parameter.name}'.`);
    }
    names.add(parameter.name);
    if (parameter.optional) optionalSeen = true;
    else if (optionalSeen) {
      throw new TypeError('Required server stream parameters cannot follow optional parameters.');
    }
    return Object.freeze({ ...parameter });
  });
  return Object.freeze({ ...contract, parameters: Object.freeze(parameters) });
}

function defaultStreamContract(name: string): ServerStreamContract {
  return Object.freeze({
    id: name,
    name,
    parameters: Object.freeze([]),
    authorization: 'authenticated',
    csrf: 'required'
  });
}

function findStream(nameOrId: string): RegisteredServerStream | undefined {
  const exact = serverStreams.get(nameOrId);
  if (exact) return exact;
  const named = [...serverStreams.values()].filter((entry) => entry.contract.name === nameOrId);
  return named.length === 1 ? named[0] : undefined;
}

function streamContractsEqual(left: ServerStreamContract, right: ServerStreamContract): boolean {
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.chunkType === right.chunkType &&
    left.returnType === right.returnType &&
    left.authorization === right.authorization &&
    left.csrf === right.csrf &&
    left.parameters.length === right.parameters.length &&
    left.parameters.every((parameter, index) => {
      const candidate = right.parameters[index];
      return Boolean(
        candidate &&
          parameter.name === candidate.name &&
          parameter.type === candidate.type &&
          parameter.optional === candidate.optional
      );
    })
  );
}

function streamNameFromURL(url: string): string | undefined {
  const pathname = new URL(url).pathname;
  const marker = '/_vx/stream/';
  const index = pathname.indexOf(marker);
  if (index < 0) return undefined;
  const value = pathname.slice(index + marker.length);
  if (!value) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function validateStreamOrigin(
  request: Request,
  expectedOrigin: string | undefined,
  policy: ServerActionCsrfPolicy
): Response | undefined {
  if (policy === 'disabled') return undefined;
  const origin = request.headers.get('origin');
  const expected = expectedOrigin ?? new URL(request.url).origin;
  if (!origin || origin !== expected) {
    return jsonProblemResponse(403, {
      ok: false,
      error: { code: 'VX_STREAM_ORIGIN', message: 'Request origin is not allowed.' }
    });
  }
  return undefined;
}

function matchesStreamRoleAndPermissionPolicy(
  contract: ServerStreamContract,
  locals: Readonly<Record<string, unknown>>
): boolean {
  if (!contract.roles?.length && !contract.permissions?.length) return true;
  const principal = locals['principal'] as
    | { readonly roles?: readonly string[]; readonly permissions?: readonly string[] }
    | undefined;
  if (!principal || typeof principal !== 'object') return false;
  if (contract.roles?.length) {
    const grantedRoles = new Set(principal.roles ?? []);
    if (!contract.roles.some((role) => grantedRoles.has(role))) return false;
  }
  if (contract.permissions?.length) {
    const grantedPerms = new Set(principal.permissions ?? []);
    if (!contract.permissions.every((perm) => grantedPerms.has(perm))) return false;
  }
  return true;
}

class StreamValidationError extends Error {
  readonly errors: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
  constructor(
    message: string,
    errors: readonly { readonly path: string; readonly message: string; readonly code?: string }[]
  ) {
    super(message);
    this.name = 'StreamValidationError';
    this.errors = errors;
  }
}

async function validateValueWithSchema(
  schema: ServerActionSchemaValidator,
  value: unknown,
  pathPrefix: string
): Promise<unknown> {
  if (schema['~standard']?.validate) {
    const result = await schema['~standard'].validate(value);
    if ('issues' in result && result.issues?.length) {
      throw new StreamValidationError(
        `Stream value '${pathPrefix}' failed schema validation.`,
        result.issues.map((issue: ServerActionSchemaIssue) => ({
          path: formatIssuePath(pathPrefix, issue.path),
          message: issue.message,
          ...(issue.code ? { code: issue.code } : {})
        }))
      );
    }
    return (result as { readonly value: unknown }).value;
  }
  if (typeof schema.safeParse === 'function') {
    const result = schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues ?? [{ message: result.error.message ?? 'Validation failed.' }];
      throw new StreamValidationError(
        `Stream value '${pathPrefix}' failed schema validation.`,
        issues.map((issue: ServerActionSchemaIssue) => ({
          path: formatIssuePath(pathPrefix, issue.path),
          message: issue.message,
          ...(issue.code ? { code: issue.code } : {})
        }))
      );
    }
    return result.data;
  }
  if (typeof schema.parse === 'function') {
    return schema.parse(value);
  }
  return value;
}

function formatIssuePath(prefix: string, path: string | readonly (string | number)[] | undefined): string {
  if (!path) return prefix;
  if (typeof path === 'string') return path ? `${prefix}.${path}` : prefix;
  return path.length ? `${prefix}.${path.join('.')}` : prefix;
}

async function validateStreamArguments(contract: ServerStreamContract, args: unknown[]): Promise<unknown[]> {
  const required = contract.parameters.filter((parameter) => !parameter.optional).length;
  if (args.length < required || args.length > contract.parameters.length) {
    throw new TypeError(
      `Stream '${contract.name}' expects ${required === contract.parameters.length ? required : `${required}-${contract.parameters.length}`} arguments.`
    );
  }
  const output: unknown[] = [...args];
  for (let index = 0; index < contract.parameters.length; index += 1) {
    const parameter = contract.parameters[index]!;
    const value = output[index];
    if (value === undefined && parameter.optional) continue;
    if (parameter.type && !matchesVXType(value, parameter.type)) {
      throw new TypeError(`Stream argument '${parameter.name}' does not match '${parameter.type}'.`);
    }
    if (parameter.schema) {
      output[index] = await validateValueWithSchema(parameter.schema, value, parameter.name);
    }
  }
  return output;
}

async function validateChunkValue(contract: ServerStreamContract, chunk: unknown): Promise<unknown> {
  if (contract.chunkType && !matchesVXType(chunk, contract.chunkType)) {
    throw new TypeError(`Stream '${contract.name}' emitted a chunk that does not match '${contract.chunkType}'.`);
  }
  if (contract.chunkSchema) {
    return validateValueWithSchema(contract.chunkSchema, chunk, 'chunk');
  }
  return chunk;
}

async function validateReturnValue(contract: ServerStreamContract, value: unknown): Promise<unknown> {
  if (contract.returnType && !matchesVXType(value, contract.returnType)) {
    throw new TypeError(`Stream '${contract.name}' returned a value that does not match '${contract.returnType}'.`);
  }
  if (contract.returnSchema) {
    return validateValueWithSchema(contract.returnSchema, value, 'return');
  }
  return value;
}

function matchesVXType(value: unknown, type: string): boolean {
  const normalized = type.replace(/\s+/g, '').toLowerCase();
  if (normalized.includes('|')) return normalized.split('|').some((part) => matchesVXType(value, part));
  if (normalized.endsWith('?')) return value == null || matchesVXType(value, normalized.slice(0, -1));
  if (normalized === 'null' || normalized === 'none') return value === null;
  if (normalized === 'undefined') return value === undefined;
  if (normalized.startsWith('optional<') && normalized.endsWith('>')) return value == null || matchesVXType(value, normalized.slice(9, -1));
  if (normalized.startsWith('array<') || normalized.startsWith('list<') || normalized.endsWith('[]')) return Array.isArray(value);
  if (normalized === 'string' || normalized === 'email') return typeof value === 'string';
  if (normalized === 'int' || normalized === 'i32' || normalized === 'i64') {
    return typeof value === 'number' && Number.isInteger(value);
  }
  if (normalized === 'float' || normalized === 'number' || normalized === 'f32' || normalized === 'f64') {
    return typeof value === 'number' && Number.isFinite(value);
  }
  if (normalized === 'bool' || normalized === 'boolean') return typeof value === 'boolean';
  if (normalized === 'bigint') {
    return typeof value === 'bigint' || (typeof value === 'string' && /^-?\d+$/.test(value));
  }
  if (normalized === 'void' || normalized === 'unit') return value === undefined;
  return value !== undefined;
}

async function parseStreamBody(request: Request, maxBytes: number): Promise<unknown[]> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json' && contentType !== 'application/vnd.vx.action+json') {
    throw new TypeError('Server stream body must use application/json or application/vnd.vx.action+json.');
  }
  const contentEncoding = request.headers.get('content-encoding')?.trim().toLowerCase();
  if (contentEncoding && contentEncoding !== 'identity') {
    throw new TypeError('Compressed server stream bodies are not accepted.');
  }
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new RangeError('Server stream body is too large.');
  }
  const text = await readBoundedStreamText(request, maxBytes);
  const payload: unknown =
    contentType === 'application/vnd.vx.action+json'
      ? deserializeServerValue(text, {
          maxSourceBytes: maxBytes,
          maxDepth: 50,
          maxNodes: 10_000,
          maxStringBytes: maxBytes
        })
      : JSON.parse(text);
  if (!isRecord(payload) || !Array.isArray(payload['args'])) {
    throw new TypeError('Server stream payload must contain an args array.');
  }
  assertSafeActionValue(payload['args'], 0, { nodes: 0, maxNodes: 10_000, maxDepth: 50 });
  return payload['args'];
}

async function readBoundedStreamText(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel('Server stream body exceeds maxBytes.');
        } catch {
          // Ignore
        }
        throw new RangeError('Server stream body is too large.');
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }
  if (chunks.length === 0) return '';
  if (chunks.length === 1) return new TextDecoder().decode(chunks[0]!);
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function normalizeStreamInputError(error: unknown): {
  status: number;
  code: string;
  message: string;
  errors?: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
} {
  if (error instanceof StreamValidationError) {
    return {
      status: 422,
      code: 'VX_STREAM_VALIDATION_FAILED',
      message: error.message,
      errors: error.errors
    };
  }
  return { status: 400, code: 'VX_STREAM_INPUT', message: error instanceof Error ? error.message : String(error) };
}

function normalizePublicStreamError(error: unknown): {
  status: number;
  code: string;
  message: string;
  errors?: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
} {
  if (error instanceof StreamValidationError) {
    return {
      status: 422,
      code: 'VX_STREAM_VALIDATION_FAILED',
      message: error.message,
      errors: error.errors
    };
  }
  if (isRecord(error) && (error['expose'] === true || isRecord(error['problem']))) {
    const problem = isRecord(error['problem']) ? error['problem'] : error;
    const rawStatus =
      typeof problem['status'] === 'number'
        ? problem['status']
        : typeof error['status'] === 'number'
          ? error['status']
          : 400;
    const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 400;
    const code =
      typeof problem['code'] === 'string'
        ? problem['code']
        : typeof error['code'] === 'string'
          ? error['code']
          : 'VX_STREAM_FAILED';
    const message =
      typeof problem['detail'] === 'string'
        ? problem['detail']
        : error instanceof Error
          ? error.message
          : String(error);
    const errors = Array.isArray(problem['errors'])
      ? (problem['errors'] as readonly { readonly path: string; readonly message: string; readonly code?: string }[])
      : undefined;
    return {
      status,
      code,
      message,
      ...(errors ? { errors } : {})
    };
  }
  return {
    status: 500,
    code: 'VX_STREAM_FAILED',
    // Only errors marked for exposure carry their own text; anything else may hold connection strings or queries.
    message: 'Server stream failed.'
  };
}

function normalizeMaximumBodyBytes(value: number | undefined): number {
  const maximum = value ?? 64 * 1024;
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 1024 * 1024) {
    throw new TypeError('Server stream maxBodyBytes must be a positive integer no greater than 1048576.');
  }
  return maximum;
}

function jsonProblemResponse(status: number, payload: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(serializeServerValue(payload), {
    status,
    headers: {
      'content-type': 'application/vnd.vx.action+json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders
    }
  });
}

function cryptoRandomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
