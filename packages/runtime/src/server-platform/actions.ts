import { currentServerRequest, optionalServerRequest, runWithServerRequest, type ServerRequestContext } from './request-context.js';
import { createRequestRuntime } from '../request-runtime.js';
import { deserializeServerValue, serializeServerValue } from './serialization.js';
import { hasRuntimeInvalidation, type RuntimeInvalidation } from '../invalidation.js';
import { VX_MUTATION_ID_HEADER, mutationLedgerKey, mutationRequestFingerprint, mutationStoredResponse, normalizeMutationId, replayMutationResponse, type MutationClaim, type MutationLedger } from '@vx-foundation/shared';

export type ServerActionAuthorization = 'public' | 'authenticated';
export type ServerActionCsrfPolicy = 'required' | 'same-origin' | 'disabled';

export interface ServerActionSchemaIssue {
  readonly path?: string | readonly (string | number)[];
  readonly message: string;
  readonly code?: string;
}

export interface ServerActionSchemaValidator<TOutput = unknown> {
  readonly '~standard'?: {
    readonly validate: (value: unknown) =>
      | { readonly value: TOutput; readonly issues?: undefined }
      | { readonly issues: readonly ServerActionSchemaIssue[] }
      | Promise<
          | { readonly value: TOutput; readonly issues?: undefined }
          | { readonly issues: readonly ServerActionSchemaIssue[] }
        >;
  };
  safeParse?(value: unknown):
    | { readonly success: true; readonly data: TOutput }
    | { readonly success: false; readonly error: { readonly issues?: readonly ServerActionSchemaIssue[]; readonly message?: string } };
  parse?(value: unknown): TOutput;
}

export interface ServerActionParameterContract {
  name: string;
  type?: string;
  optional: boolean;
  schema?: ServerActionSchemaValidator;
}

export interface ServerActionContract {
  id: string;
  name: string;
  parameters: readonly ServerActionParameterContract[];
  returnType?: string;
  returnSchema?: ServerActionSchemaValidator;
  authorization: ServerActionAuthorization;
  csrf: ServerActionCsrfPolicy;
  roles?: readonly string[];
  permissions?: readonly string[];
}

export type ServerActionHandler = (...args: unknown[]) => unknown | Promise<unknown>;

interface RegisteredServerAction {
  contract: ServerActionContract;
  handler: ServerActionHandler;
}

export interface ServerActionAuthorizationContext {
  request: Request;
  action: ServerActionContract;
  locals: Readonly<Record<string, unknown>>;
}

export interface DispatchServerActionOptions {
  requestId?: string;
  actionName?: string;
  applicationId?: string;
  sessionId?: string;
  routeId?: string;
  locals?: Readonly<Record<string, unknown>>;
  maxBodyBytes?: number;
  expectedOrigin?: string;
  authorize?: (context: ServerActionAuthorizationContext) => boolean | Promise<boolean>;
  verifyCsrf?: (request: Request, action: ServerActionContract) => boolean | Promise<boolean>;
  /** Receives committed query/tag invalidations after a successful action. */
  onInvalidate?: (invalidation: RuntimeInvalidation) => RuntimeInvalidation | void | Promise<RuntimeInvalidation | void>;
  onInvalidationError?: (error: unknown, invalidation: RuntimeInvalidation) => void;
  mutationLedger?: MutationLedger;
  mutationScope?: string;
  mutationTtlMs?: number;
  mutationWaitMs?: number;
}


const serverActions = new Map<string, RegisteredServerAction>();

export function registerServerAction<T extends ServerActionHandler>(name: string, handler: T): T;
export function registerServerAction<T extends ServerActionHandler>(contract: ServerActionContract, handler: T): T;
export function registerServerAction<T extends ServerActionHandler>(nameOrContract: string | ServerActionContract, handler: T): T {
  const contract = normalizeContract(typeof nameOrContract === 'string'
    ? defaultContract(nameOrContract)
    : nameOrContract);
  const existing = serverActions.get(contract.id);
  if (existing) {
    if (!contractsEqual(existing.contract, contract)) {
      throw new Error(`Server action id '${contract.id}' is already registered with a different contract.`);
    }
    serverActions.set(contract.id, { contract, handler });
    return handler;
  }
  serverActions.set(contract.id, { contract, handler });
  return handler;
}

export function getServerAction(nameOrId: string): ServerActionHandler | undefined {
  return findAction(nameOrId)?.handler;
}

export function getServerActionContract(nameOrId: string): ServerActionContract | undefined {
  return findAction(nameOrId)?.contract;
}

export async function invokeServerAction(nameOrId: string, args: unknown[]): Promise<unknown> {
  const action = findAction(nameOrId);
  if (!action) throw new Error(`Unknown server action '${nameOrId}'.`);
  const coercedArgs = await validateArguments(action.contract, args);
  const value = await action.handler(...coercedArgs);
  await validateReturnValue(action.contract, value);
  return value;
}

export async function dispatchServerAction(request: Request, options: DispatchServerActionOptions = {}): Promise<Response> {
  if (request.method !== 'POST') return jsonResponse(405, { ok: false, error: { code: 'VX_ACTION_METHOD', message: 'Server actions require POST.' } }, { allow: 'POST' });
  const actionName = options.actionName ?? actionNameFromURL(request.url);
  const action = actionName ? findAction(actionName) : undefined;
  if (!action) return jsonResponse(404, { ok: false, error: { code: 'VX_ACTION_UNKNOWN', message: 'Unknown server action.' } });

  const originFailure = validateOrigin(request, options.expectedOrigin, action.contract.csrf);
  if (originFailure) return originFailure;
  if (action.contract.csrf === 'required') {
    if (!options.verifyCsrf || !(await options.verifyCsrf(request, action.contract))) {
      return jsonResponse(403, { ok: false, error: { code: 'VX_ACTION_CSRF', message: 'CSRF verification failed.' } });
    }
  }

  const locals: Readonly<Record<string, unknown>> = options.locals ?? Object.freeze({});
  if (action.contract.authorization === 'authenticated' || action.contract.roles?.length || action.contract.permissions?.length) {
    const authorized = options.authorize
      ? await options.authorize({ request, action: action.contract, locals })
      : Boolean(options.sessionId || locals['principal']);
    if (!authorized || !matchesActionRoleAndPermissionPolicy(action.contract, locals)) {
      return jsonResponse(403, { ok: false, error: { code: 'VX_ACTION_FORBIDDEN', message: 'The action is not authorized.' } });
    }
  }

  const maxBodyBytes = normalizeMaximumBodyBytes(options.maxBodyBytes);
  let mutationId: string | undefined;
  const mutationHeader = request.headers.get(VX_MUTATION_ID_HEADER)?.trim();
  if (mutationHeader) {
    try { mutationId = normalizeMutationId(mutationHeader); }
    catch { return jsonResponse(400, { ok: false, error: { code: 'VX_MUTATION_ID_INVALID', message: 'Invalid mutation identity.' } }); }
  }

  let args: unknown[];
  try {
    const rawArgs = await parseActionBody(request, maxBodyBytes);
    args = await validateArguments(action.contract, rawArgs);
  } catch (error) {
    const inputProblem = normalizeActionInputError(error);
    return jsonResponse(inputProblem.status, {
      ok: false,
      error: {
        code: inputProblem.code,
        message: inputProblem.message,
        ...(inputProblem.errors?.length ? { errors: inputProblem.errors } : {})
      }
    });
  }

  let mutationClaim: Extract<MutationClaim, { status: 'acquired' }> | undefined;
  if (mutationId && options.mutationLedger) {
    const fingerprint = await mutationRequestFingerprint({
      method: request.method,
      pathname: new URL(request.url).pathname,
      operationId: action.contract.id,
      contentType: 'vx/action-semantic-v1',
      body: serializeServerValue({ args })
    });
    const key = mutationLedgerKey({ ...(options.applicationId ? { applicationId: options.applicationId } : {}), scope: options.mutationScope ?? options.sessionId ?? 'anonymous', kind: 'action', operationId: action.contract.id, mutationId });
    let claim = await options.mutationLedger.claim(key, fingerprint, options.mutationTtlMs ?? 24 * 60 * 60 * 1000);
    if (claim.status === 'pending' && options.mutationLedger.wait) {
      const record = await options.mutationLedger.wait(key, fingerprint, options.mutationWaitMs ?? 5_000);
      if (record) claim = { status: 'committed', record };
    }
    if (claim.status === 'conflict') return jsonResponse(409, { ok: false, error: { code: 'VX_MUTATION_ID_CONFLICT', message: 'Mutation identity was reused for a different action payload.' } });
    if (claim.status === 'pending') return jsonResponse(409, { ok: false, error: { code: 'VX_MUTATION_IN_PROGRESS', message: 'The same mutation is already being processed.' } }, { 'retry-after': '1' });
    if (claim.status === 'committed') return replayMutationResponse(claim.record, mutationId);
    mutationClaim = claim;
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
  const context: ServerRequestContext = {
    request,
    runtime,
    ...(options.routeId ? { routeId: options.routeId } : {}),
    params: Object.freeze({}),
    locals,
    signal: request.signal
  };

  let handlerReturned = false;
  try {
    const value = await runWithServerRequest(context, () => action.handler(...args));
    handlerReturned = true;
    await validateReturnValue(action.contract, value);
    let invalidation = runtime.invalidationSnapshot();
    if (hasRuntimeInvalidation(invalidation) && options.onInvalidate) {
      try {
        const resolved = await options.onInvalidate(invalidation);
        if (resolved) invalidation = resolved;
      } catch (error) { try { options.onInvalidationError?.(error, invalidation); } catch { /* invalidation observability is isolated */ } }
    }
    let output = jsonResponse(200, { ok: true, value, ...(hasRuntimeInvalidation(invalidation) ? { invalidation } : {}) });
    if (mutationId) {
      const headers = new Headers(output.headers);
      headers.set(VX_MUTATION_ID_HEADER, mutationId);
      output = new Response(output.body, { status: output.status, statusText: output.statusText, headers });
    }
    if (mutationClaim && options.mutationLedger) {
      const body = await output.clone().text();
      await options.mutationLedger.commit(mutationClaim, mutationStoredResponse(output, body));
    }
    return output;
  } catch (error) {
    let output: Response;
    if (handlerReturned && mutationClaim && options.mutationLedger) {
      output = jsonResponse(500, { ok: false, error: { code: 'VX_MUTATION_RESULT_UNAVAILABLE', message: 'The mutation completed but its result could not be finalized. Reconcile application state before creating a new mutation intent.' } });
      if (mutationId) {
        const headers = new Headers(output.headers);
        headers.set(VX_MUTATION_ID_HEADER, mutationId);
        output = new Response(output.body, { status: output.status, statusText: output.statusText, headers });
      }
      try {
        const body = await output.clone().text();
        await options.mutationLedger.commit(mutationClaim, mutationStoredResponse(output, body));
      } catch { /* durable ledgers own atomic persistence and recovery semantics */ }
    } else {
      if (mutationClaim && options.mutationLedger) { try { await options.mutationLedger.abort(mutationClaim); } catch { /* ledger cleanup is isolated */ } }
      const publicError = normalizePublicError(error);
      output = jsonResponse(publicError.status, {
        ok: false,
        error: {
          code: publicError.code,
          message: publicError.message,
          ...(publicError.errors?.length ? { errors: publicError.errors } : {})
        }
      });
    }
    return output;
  } finally {
    if (ownsRuntime) runtime.dispose();
  }
}

export function serverActionRequest(): ServerRequestContext {
  return currentServerRequest();
}

function normalizeContract(contract: ServerActionContract): ServerActionContract {
  if (!contract.id.trim() || !contract.name.trim()) throw new TypeError('Server action contract requires a stable id and name.');
  if (contract.id.length > 256 || contract.name.length > 128) throw new TypeError('Server action id or name exceeds the safety limit.');
  if (contract.authorization !== 'public' && contract.authorization !== 'authenticated') throw new TypeError('Invalid server action authorization policy.');
  if (!['required', 'same-origin', 'disabled'].includes(contract.csrf)) throw new TypeError('Invalid server action CSRF policy.');
  if (contract.parameters.length > 32) throw new TypeError('Server actions support at most 32 parameters.');
  const names = new Set<string>();
  let optionalSeen = false;
  const parameters = contract.parameters.map((parameter) => {
    if (!parameter.name.trim() || names.has(parameter.name)) throw new TypeError(`Invalid or duplicate server action parameter '${parameter.name}'.`);
    names.add(parameter.name);
    if (parameter.optional) optionalSeen = true;
    else if (optionalSeen) throw new TypeError('Required server action parameters cannot follow optional parameters.');
    return Object.freeze({ ...parameter });
  });
  return Object.freeze({ ...contract, parameters: Object.freeze(parameters) });
}

function defaultContract(name: string): ServerActionContract {
  return Object.freeze({
    id: name,
    name,
    parameters: Object.freeze([]),
    authorization: 'authenticated',
    csrf: 'required'
  });
}

function findAction(nameOrId: string): RegisteredServerAction | undefined {
  const exact = serverActions.get(nameOrId);
  if (exact) return exact;
  const named = [...serverActions.values()].filter((entry) => entry.contract.name === nameOrId);
  return named.length === 1 ? named[0] : undefined;
}

async function parseActionBody(request: Request, maxBytes: number): Promise<unknown[]> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json' && contentType !== 'application/vnd.vx.action+json') throw new TypeError('Server action body must use application/json or application/vnd.vx.action+json.');
  const contentEncoding = request.headers.get('content-encoding')?.trim().toLowerCase();
  if (contentEncoding && contentEncoding !== 'identity') throw new TypeError('Compressed server action bodies are not accepted.');
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new RangeError('Server action body is too large.');
  const text = await readBoundedActionText(request, maxBytes);
  const payload: unknown = contentType === 'application/vnd.vx.action+json'
    ? deserializeServerValue(text, { maxSourceBytes: maxBytes, maxDepth: 50, maxNodes: 10_000, maxStringBytes: maxBytes })
    : JSON.parse(text);
  if (!isRecord(payload) || !Array.isArray(payload['args'])) throw new TypeError('Server action payload must contain an args array.');
  assertSafeActionValue(payload['args'], 0, { nodes: 0, maxNodes: 10_000, maxDepth: 50 });
  return payload['args'];
}

async function readBoundedActionText(request: Request, maxBytes: number): Promise<string> {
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
        try { await reader.cancel('Server action body exceeds maxBytes.'); } catch { /* ignore */ }
        throw new RangeError('Server action body is too large.');
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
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

class ActionValidationError extends Error {
  readonly errors: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
  constructor(message: string, errors: readonly { readonly path: string; readonly message: string; readonly code?: string }[]) {
    super(message);
    this.name = 'ActionValidationError';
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
      throw new ActionValidationError(
        `Action argument '${pathPrefix}' failed schema validation.`,
        result.issues.map((issue) => ({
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
      throw new ActionValidationError(
        `Action argument '${pathPrefix}' failed schema validation.`,
        issues.map((issue) => ({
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

async function validateArguments(contract: ServerActionContract, args: unknown[]): Promise<unknown[]> {
  const required = contract.parameters.filter((parameter) => !parameter.optional).length;
  if (args.length < required || args.length > contract.parameters.length) {
    throw new TypeError(`Action '${contract.name}' expects ${required === contract.parameters.length ? required : `${required}-${contract.parameters.length}`} arguments.`);
  }
  const output: unknown[] = [...args];
  for (let index = 0; index < contract.parameters.length; index += 1) {
    const parameter = contract.parameters[index]!;
    const value = output[index];
    if (value === undefined && parameter.optional) continue;
    if (parameter.type && !matchesVXType(value, parameter.type)) {
      throw new TypeError(`Action argument '${parameter.name}' does not match '${parameter.type}'.`);
    }
    if (parameter.schema) {
      output[index] = await validateValueWithSchema(parameter.schema, value, parameter.name);
    }
  }
  return output;
}

async function validateReturnValue(contract: ServerActionContract, value: unknown): Promise<void> {
  if (contract.returnType && !matchesVXType(value, contract.returnType)) {
    throw new TypeError(`Action '${contract.name}' returned a value that does not match '${contract.returnType}'.`);
  }
  if (contract.returnSchema) {
    await validateValueWithSchema(contract.returnSchema, value, 'return');
  }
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
  if (normalized === 'int' || normalized === 'i32' || normalized === 'i64') return typeof value === 'number' && Number.isInteger(value);
  if (normalized === 'float' || normalized === 'number' || normalized === 'f32' || normalized === 'f64') return typeof value === 'number' && Number.isFinite(value);
  if (normalized === 'bool' || normalized === 'boolean') return typeof value === 'boolean';
  if (normalized === 'bigint') return typeof value === 'bigint' || (typeof value === 'string' && /^-?\d+$/.test(value));
  if (normalized === 'void' || normalized === 'unit') return value === undefined;
  return value !== undefined;
}

function validateOrigin(request: Request, expectedOrigin: string | undefined, policy: ServerActionCsrfPolicy): Response | undefined {
  if (policy === 'disabled') return undefined;
  const origin = request.headers.get('origin');
  const expected = expectedOrigin ?? new URL(request.url).origin;
  if (!origin || origin !== expected) {
    return jsonResponse(403, { ok: false, error: { code: 'VX_ACTION_ORIGIN', message: 'Request origin is not allowed.' } });
  }
  return undefined;
}

function matchesActionRoleAndPermissionPolicy(
  contract: ServerActionContract,
  locals: Readonly<Record<string, unknown>>
): boolean {
  if (!contract.roles?.length && !contract.permissions?.length) return true;
  const principal = locals['principal'] as { readonly roles?: readonly string[]; readonly permissions?: readonly string[] } | undefined;
  if (!principal || typeof principal !== 'object') return false;
  // Same contract as route access: any one of the listed roles, every listed permission.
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

function normalizeActionInputError(error: unknown): {
  status: number;
  code: string;
  message: string;
  errors?: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
} {
  if (error instanceof ActionValidationError) {
    return {
      status: 422,
      code: 'VX_ACTION_VALIDATION_FAILED',
      message: error.message,
      errors: error.errors
    };
  }
  return { status: 400, code: 'VX_ACTION_INPUT', message: errorMessage(error) };
}

function normalizePublicError(error: unknown): {
  status: number;
  code: string;
  message: string;
  errors?: readonly { readonly path: string; readonly message: string; readonly code?: string }[];
} {
  if (error instanceof ActionValidationError) {
    return {
      status: 422,
      code: 'VX_ACTION_VALIDATION_FAILED',
      message: error.message,
      errors: error.errors
    };
  }
  if (isRecord(error) && (error['expose'] === true || isRecord(error['problem']))) {
    const problem = isRecord(error['problem']) ? error['problem'] : error;
    const rawStatus = typeof problem['status'] === 'number' ? problem['status'] : typeof error['status'] === 'number' ? error['status'] : 400;
    const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 400;
    const code = typeof problem['code'] === 'string'
      ? problem['code']
      : typeof error['code'] === 'string'
        ? error['code']
        : 'VX_ACTION_FAILED';
    const message = typeof problem['detail'] === 'string'
      ? problem['detail']
      : errorMessage(error);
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
  return { status: 500, code: 'VX_ACTION_FAILED', message: 'Server action failed.' };
}

function actionNameFromURL(url: string): string | undefined {
  const pathname = new URL(url).pathname;
  const marker = '/_vx/rpc/';
  const index = pathname.indexOf(marker);
  if (index < 0) return undefined;
  const value = pathname.slice(index + marker.length);
  if (!value) return undefined;
  try { return decodeURIComponent(value); } catch { return undefined; }
}

function jsonResponse(status: number, payload: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(serializeServerValue(payload), {
    status,
    headers: { 'content-type': 'application/vnd.vx.action+json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders }
  });
}

function cryptoRandomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}


function normalizeMaximumBodyBytes(value: number | undefined): number {
  const maximum = value ?? 64 * 1024;
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 1024 * 1024) {
    throw new TypeError('Server action maxBodyBytes must be a positive integer no greater than 1048576.');
  }
  return maximum;
}

export function assertSafeActionValue(
  value: unknown,
  depth: number,
  state: { nodes: number; maxNodes: number; maxDepth: number }
): void {
  if (depth > state.maxDepth) throw new RangeError('Server action payload is too deeply nested.');
  state.nodes += 1;
  if (state.nodes > state.maxNodes) throw new RangeError('Server action payload contains too many values.');
  if (value === null || typeof value !== 'object') return;
  if (value instanceof Date || value instanceof URL || value instanceof URLSearchParams) return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafeActionValue(item, depth + 1, state);
    return;
  }
  if (value instanceof Map) {
    for (const [key, item] of value.entries()) {
      assertSafeActionValue(key, depth + 1, state);
      assertSafeActionValue(item, depth + 1, state);
    }
    return;
  }
  if (value instanceof Set) {
    for (const item of value.values()) assertSafeActionValue(item, depth + 1, state);
    return;
  }
  const prototype = Object.getPrototypeOf(value) as object | null;
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError('Server action objects must be plain records.');
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new TypeError(`Server action payload contains forbidden key '${key}'.`);
    assertSafeActionValue(item, depth + 1, state);
  }
}

function contractsEqual(left: ServerActionContract, right: ServerActionContract): boolean {
  return left.id === right.id
    && left.name === right.name
    && left.returnType === right.returnType
    && left.authorization === right.authorization
    && left.csrf === right.csrf
    && left.parameters.length === right.parameters.length
    && left.parameters.every((parameter, index) => {
      const candidate = right.parameters[index];
      return Boolean(candidate && parameter.name === candidate.name && parameter.type === candidate.type && parameter.optional === candidate.optional);
    });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
