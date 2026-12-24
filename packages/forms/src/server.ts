import { fieldControlId, fieldErrorId } from './accessibility.js';
import { VX_MUTATION_ID_HEADER, mutationLedgerKey, mutationRequestFingerprint, mutationStoredResponse, normalizeMutationId, replayMutationResponse, type MutationClaim, type MutationLedger } from '@vx-foundation/shared';
import { decodeFormData, type DecodeFormDataOptions } from './decode.js';
import type { FormSubmissionFailure, FormSubmissionResult, FormSubmissionSuccess, Schema, SchemaDescription, ValidationIssue } from './types.js';

export interface ServerFormContext<T> {
  request: Request;
  values: T;
  signal: AbortSignal;
}

export type ServerFormAuthorization = 'public' | 'authenticated';
export type ServerFormCsrfPolicy = 'required' | 'same-origin' | 'disabled';

export interface ServerFormSecurityContext { request: Request; }

export interface ServerFormOptions<T, R = unknown> {
  schema: Schema<T>;
  action: (context: ServerFormContext<T>) => Promise<FormSubmissionResult<R>> | FormSubmissionResult<R>;
  decode?: DecodeFormDataOptions;
  sameOrigin?: boolean;
  maxBodyBytes?: number;
  authorization?: ServerFormAuthorization;
  authorize?: (context: ServerFormSecurityContext) => boolean | Promise<boolean>;
  csrf?: ServerFormCsrfPolicy;
  verifyCsrf?: (request: Request, token: string | undefined) => boolean | Promise<boolean>;
  expectedOrigin?: string;
  method?: 'POST' | 'PUT' | 'PATCH';
  onError?: (error: unknown, context: ServerFormSecurityContext) => void | Promise<void>;
  /** Stable operation id used to bind an idempotency identity to this form. */
  operationId?: string;
  applicationId?: string;
  mutationLedger?: MutationLedger;
  mutationScope?: string;
  mutationTtlMs?: number;
  mutationWaitMs?: number;
  /** Runs after a successful action and before the idempotency receipt is committed. */
  finalizeSuccess?: (result: FormSubmissionSuccess<R>) => FormSubmissionSuccess<R> | Promise<FormSubmissionSuccess<R>>;
}


export interface ServerFormContract {
  id: string;
  name: string;
  schema: string;
  method: 'POST' | 'PUT' | 'PATCH';
  authorization: ServerFormAuthorization;
  csrf: ServerFormCsrfPolicy;
}

export interface DispatchServerFormOptions {
  formId: string;
  authorize?: ServerFormOptions<unknown>['authorize'];
  verifyCsrf?: ServerFormOptions<unknown>['verifyCsrf'];
  expectedOrigin?: string;
  maxBodyBytes?: number;
  applicationId?: string;
  mutationLedger?: MutationLedger;
  mutationScope?: string;
  mutationTtlMs?: number;
  mutationWaitMs?: number;
  finalizeSuccess?: ServerFormOptions<unknown, unknown>['finalizeSuccess'];
}

interface RegisteredServerForm { contract: ServerFormContract; options: ServerFormOptions<unknown, unknown>; }
const FORM_REGISTRY = Symbol.for('vx.server.forms.registry');
function formRegistry(): Map<string, RegisteredServerForm> {
  const target = globalThis as typeof globalThis & { [FORM_REGISTRY]?: Map<string, RegisteredServerForm> };
  return target[FORM_REGISTRY] ??= new Map();
}

export function registerServerForm<T, R>(contract: ServerFormContract, options: ServerFormOptions<T, R>): ServerFormContract {
  const normalized = Object.freeze({ ...contract, method: contract.method.toUpperCase() as ServerFormContract['method'] });
  const registry = formRegistry();
  const existing = registry.get(normalized.id);
  if (existing && JSON.stringify(existing.contract) !== JSON.stringify(normalized)) throw new Error(`Server form '${normalized.id}' was registered with a conflicting contract.`);
  registry.set(normalized.id, { contract: normalized, options: options as ServerFormOptions<unknown, unknown> });
  return normalized;
}

export interface ServerFormExecution<T = unknown, R = unknown> {
  response: Response;
  result: FormSubmissionResult<R>;
  rawValues?: Readonly<Record<string, unknown>>;
  values?: T;
}

export interface FormFlashState {
  formId: string;
  values: Readonly<Record<string, unknown>>;
  fieldErrors: readonly ValidationIssue[];
  formError?: string;
  binding?: string;
}

export interface FormFlashStore {
  put(token: string, state: FormFlashState, ttlMs: number): void | Promise<void>;
  take(token: string): FormFlashState | undefined | Promise<FormFlashState | undefined>;
  dispose?(): void | Promise<void>;
}

export function createMemoryFormFlashStore(maxEntries = 1_000): FormFlashStore {
  const values = new Map<string, { state: FormFlashState; expiresAt: number }>();
  const prune = (): void => {
    const now = Date.now();
    for (const [token, entry] of values) if (entry.expiresAt <= now) values.delete(token);
    while (values.size > maxEntries) values.delete(values.keys().next().value as string);
  };
  return {
    put(token, state, ttlMs) {
      prune();
      values.set(token, { state: Object.freeze({ ...state, values: cloneRecord(state.values), fieldErrors: [...state.fieldErrors] }), expiresAt: Date.now() + Math.max(1_000, ttlMs) });
      prune();
    },
    take(token) {
      prune();
      const entry = values.get(token);
      values.delete(token);
      return entry?.state;
    },
    dispose() { values.clear(); }
  };
}

export async function dispatchServerForm(request: Request, options: DispatchServerFormOptions): Promise<Response> {
  return (await executeRegisteredServerForm(request, options)).response;
}

export async function executeRegisteredServerForm(request: Request, options: DispatchServerFormOptions): Promise<ServerFormExecution> {
  const registered = formRegistry().get(options.formId);
  if (!registered) return failureExecution({ ok: false, status: 404, formError: 'Unknown server form.', fieldErrors: [] });
  return executeServerForm(request, {
    ...registered.options,
    method: registered.contract.method,
    authorization: registered.contract.authorization,
    csrf: registered.contract.csrf,
    ...(options.authorize ? { authorize: options.authorize } : {}),
    ...(options.verifyCsrf ? { verifyCsrf: options.verifyCsrf } : {}),
    ...(options.expectedOrigin ? { expectedOrigin: options.expectedOrigin } : {}),
    ...(options.maxBodyBytes !== undefined ? { maxBodyBytes: options.maxBodyBytes } : {}),
    operationId: registered.contract.id,
    ...(options.applicationId ? { applicationId: options.applicationId } : {}),
    ...(options.mutationLedger ? { mutationLedger: options.mutationLedger } : {}),
    ...(options.mutationScope ? { mutationScope: options.mutationScope } : {}),
    ...(options.mutationTtlMs !== undefined ? { mutationTtlMs: options.mutationTtlMs } : {}),
    ...(options.mutationWaitMs !== undefined ? { mutationWaitMs: options.mutationWaitMs } : {}),
    ...(options.finalizeSuccess ? { finalizeSuccess: options.finalizeSuccess } : {})
  });
}

export function createServerForm<T, R = unknown>(options: ServerFormOptions<T, R>) {
  return async function handle(request: Request): Promise<Response> {
    return (await executeServerForm(request, options)).response;
  };
}

export async function executeServerForm<T, R = unknown>(request: Request, options: ServerFormOptions<T, R>): Promise<ServerFormExecution<T, R>> {
  const allowedMethod = options.method ?? 'POST';
  const csrf = options.csrf ?? 'required';
  if ((options.sameOrigin !== false || csrf !== 'disabled') && !isSameOrigin(request, options.expectedOrigin)) {
    return failureExecution({ ok: false, status: 403, formError: 'Cross-origin form submission rejected.', fieldErrors: [] });
  }
  const length = Number(request.headers.get('content-length') ?? 0);
  const maxBodyBytes = options.maxBodyBytes ?? 16 * 1024 * 1024;
  if (Number.isFinite(length) && length > maxBodyBytes) return failureExecution({ ok: false, status: 413, formError: 'Form payload is too large.', fieldErrors: [] });

  let boundedRequest = request;
  if (request.body && request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      const bodyBytes = await readBoundedFormBytes(request, maxBodyBytes);
      boundedRequest = new Request(request.url, {
        method: request.method,
        headers: request.headers,
        body: bodyBytes as unknown as BodyInit,
        signal: request.signal
      });
    } catch (error) {
      if (error instanceof RangeError) {
        return failureExecution({ ok: false, status: 413, formError: 'Form payload is too large.', fieldErrors: [] });
      }
      return failureExecution({ ok: false, status: 400, formError: error instanceof Error ? error.message : 'Invalid form payload.', fieldErrors: [] });
    }
  }

  const effectiveMethod = await effectiveRequestMethod(boundedRequest, allowedMethod);
  if (effectiveMethod !== allowedMethod) return failureExecution({ ok: false, status: 405, formError: 'Method not allowed.', fieldErrors: [] }, { Allow: allowedMethod });
  const authorization = options.authorization ?? 'authenticated';
  if (authorization === 'authenticated' && (!options.authorize || !(await options.authorize({ request: boundedRequest })))) {
    return failureExecution({ ok: false, status: 403, formError: 'Authentication is required.', fieldErrors: [] });
  }
  if (csrf === 'required') {
    const token = boundedRequest.headers.get('x-vx-csrf')?.trim() || await hiddenCsrfToken(boundedRequest);
    if (!options.verifyCsrf || !(await options.verifyCsrf(boundedRequest, token))) {
      return failureExecution({ ok: false, status: 403, formError: 'CSRF verification failed.', fieldErrors: [] });
    }
  }

  let raw: Record<string, unknown>;
  try {
    const contentType = boundedRequest.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) raw = decodeFormData(await boundedRequest.formData(), options.decode);
    else if (contentType.includes('application/json')) raw = sanitizeJson(await boundedRequest.json());
    else return failureExecution({ ok: false, status: 415, formError: 'Unsupported form content type.', fieldErrors: [] });
  } catch (error) {
    return failureExecution({ ok: false, status: 400, formError: error instanceof Error ? error.message : 'Invalid form payload.', fieldErrors: [] });
  }

  const validation = await options.schema.parseAsync(raw, { phase: 'server', root: raw, signal: request.signal });
  if (!validation.success) {
    const result: FormSubmissionFailure = { ok: false, status: 422, fieldErrors: validation.issues };
    return { response: response(result, 422), result, rawValues: redactFormValues(raw, options.schema.describe()) };
  }

  let mutationClaim: Extract<MutationClaim, { status: 'acquired' }> | undefined;
  let mutationId: string | undefined;
  if (options.mutationLedger && options.operationId) {
    const candidate = request.headers.get(VX_MUTATION_ID_HEADER)?.trim() || hiddenMutationValue(raw);
    if (candidate) {
      try { mutationId = normalizeMutationId(candidate); }
      catch { return failureExecution({ ok: false, status: 400, formError: 'Invalid mutation identity.', fieldErrors: [] }); }
      const fingerprint = await mutationRequestFingerprint({
        method: request.method,
        pathname: new URL(request.url).pathname,
        operationId: options.operationId,
        contentType: 'vx/form-semantic-v1',
        body: await formMutationCanonicalValue(validation.value)
      });
      const key = mutationLedgerKey({ ...(options.applicationId ? { applicationId: options.applicationId } : {}), scope: options.mutationScope ?? 'anonymous', kind: 'form', operationId: options.operationId, mutationId });
      let claim = await options.mutationLedger.claim(key, fingerprint, options.mutationTtlMs ?? 24 * 60 * 60 * 1000);
      if (claim.status === 'pending' && options.mutationLedger.wait) {
        const record = await options.mutationLedger.wait(key, fingerprint, options.mutationWaitMs ?? 5_000);
        if (record) claim = { status: 'committed', record };
      }
      if (claim.status === 'conflict') return failureExecution({ ok: false, status: 409, formError: 'Mutation identity was reused for a different submission.', fieldErrors: [] }, { 'x-vx-error-code': 'VX_MUTATION_ID_CONFLICT' });
      if (claim.status === 'pending') return failureExecution({ ok: false, status: 409, formError: 'The same mutation is already being processed.', fieldErrors: [] }, { 'x-vx-error-code': 'VX_MUTATION_IN_PROGRESS', 'Retry-After': '1' });
      if (claim.status === 'committed') {
        const replay = replayMutationResponse(claim.record, mutationId);
        return { response: replay, result: resultFromStoredFormResponse<R>(claim.record.response), rawValues: redactFormValues(raw, options.schema.describe()), values: validation.value as T };
      }
      mutationClaim = claim;
    }
  }

  let successfulActionReturned = false;
  try {
    const values = validation.value as T;
    let result = await options.action({ request, values, signal: request.signal });
    successfulActionReturned = result.ok;
    if (result.ok && options.finalizeSuccess) result = await options.finalizeSuccess(result);
    let output = result.ok && result.redirect && acceptsHtml(request)
      ? new Response(null, { status: 303, headers: { Location: result.redirect, 'Cache-Control': 'no-store' } })
      : response(result, result.status);
    if (mutationId) {
      const headers = new Headers(output.headers);
      headers.set(VX_MUTATION_ID_HEADER, mutationId);
      output = new Response(output.body, { status: output.status, statusText: output.statusText, headers });
    }
    if (result.ok && mutationClaim && options.mutationLedger) {
      const body = output.status === 303 ? '' : JSON.stringify(result);
      await options.mutationLedger.commit(mutationClaim, mutationStoredResponse(output, body));
    } else if (mutationClaim && options.mutationLedger) {
      await options.mutationLedger.abort(mutationClaim);
    }
    return { response: output, result, rawValues: redactFormValues(raw, options.schema.describe()), values };
  } catch (error) {
    const result: FormSubmissionFailure = successfulActionReturned
      ? { ok: false, status: 500, formError: 'The mutation completed but its result could not be finalized. Retry with a new intent only after reconciling application state.', fieldErrors: [] }
      : { ok: false, status: 500, formError: 'Form action failed.', fieldErrors: [] };
    let output = response(result, 500, successfulActionReturned ? { 'x-vx-error-code': 'VX_MUTATION_RESULT_UNAVAILABLE' } : {});
    if (mutationId) {
      const headers = new Headers(output.headers);
      headers.set(VX_MUTATION_ID_HEADER, mutationId);
      output = new Response(output.body, { status: output.status, statusText: output.statusText, headers });
    }
    if (mutationClaim && options.mutationLedger) {
      try {
        if (successfulActionReturned) {
          const body = JSON.stringify(result);
          await options.mutationLedger.commit(mutationClaim, mutationStoredResponse(output, body));
        } else await options.mutationLedger.abort(mutationClaim);
      } catch { /* durable ledgers own atomic persistence and recovery semantics */ }
    }
    try { await options.onError?.(error, { request }); } catch { /* Observability hooks must not replace the form response. */ }
    return { response: output, result, rawValues: redactFormValues(raw, options.schema.describe()), values: validation.value as T };
  }
}

function failureExecution<R = unknown>(result: FormSubmissionFailure, headers: HeadersInit = {}): ServerFormExecution<never, R> {
  return { response: response(result, result.status, headers), result };
}

export function serverFormAttributes(controller: { config: { id?: string; action?: string; method?: string } }, returnLocation?: string): Readonly<Record<string, unknown>> {
  const method = (controller.config.method ?? 'post').toLowerCase();
  const action = controller.config.action && returnLocation && controller.config.action.startsWith('/_vx/form/')
    ? `${controller.config.action}${controller.config.action.includes('?') ? '&' : '?'}__vx_return=${encodeURIComponent(returnLocation)}`
    : controller.config.action;
  return Object.freeze({
    ...(controller.config.id ? { id: controller.config.id } : {}),
    ...(action ? { action } : {}),
    method: 'post',
    ...(method !== 'post' ? { 'data-vx-method': method } : {}),
    enctype: 'multipart/form-data'
  });
}

export function serverFieldAttributes(
  controller: { config: { id?: string; focusErrors?: boolean }; snapshot: { errors: readonly ValidationIssue[] }; field(path: string): { value: unknown; errors: readonly ValidationIssue[] } },
  path: string,
  widgetName: string,
  ownValue?: unknown
): Readonly<Record<string, unknown>> {
  const field = controller.field(path);
  const formId = controller.config.id ?? 'vx-form';
  const attributes: Record<string, unknown> = { name: path, id: fieldControlId(formId, path) };
  if (field.errors.length > 0) {
    attributes['aria-invalid'] = true;
    attributes['aria-describedby'] = fieldErrorId(formId, path);
    if (controller.config.focusErrors !== false && controller.snapshot.errors[0]?.path === path) attributes['autofocus'] = true;
  }
  if (widgetName === 'Radio' && ownValue !== undefined && ownValue !== null) attributes['checked'] = field.value !== undefined && field.value !== null && String(field.value) === String(ownValue);
  else if (widgetName === 'Checkbox' && Array.isArray(field.value)) attributes['checked'] = field.value.map(String).includes(String(ownValue ?? 'on'));
  else if (widgetName === 'Checkbox' || widgetName === 'Radio' || widgetName === 'Switch') attributes['checked'] = Boolean(field.value);
  // A file control never takes a `value`: the browser refuses it and a stored file has no text form.
  else if (widgetName !== 'FileUpload' && (widgetName !== 'Input' || !isFileLikeValue(field.value))) attributes['value'] = field.value ?? '';
  return Object.freeze(attributes);
}


export function serverFieldErrorAttributes(controller: { config: { id?: string } }, path: string): Readonly<Record<string, unknown>> {
  return Object.freeze({ id: fieldErrorId(controller.config.id ?? 'vx-form', path), role: 'alert' });
}

export function renderErrorSummary(
  controller: { config: { id?: string }; snapshot: { errors: readonly ValidationIssue[] } }
): string {
  if (controller.snapshot.errors.length === 0) return '';
  const formId = controller.config.id ?? 'vx-form';
  return `<p class="vx-error-summary-title">Please correct the following errors.</p><ul>${controller.snapshot.errors.map((issue) => `<li><a href="#${escapeHtmlAttribute(fieldControlId(formId, issue.path))}">${escapeHtmlText(issue.message)}</a></li>`).join('')}</ul>`;
}

export function renderMethodOverride(method: string | undefined): string {
  const normalized = (method ?? 'post').toLowerCase();
  if (normalized === 'post') return '';
  if (normalized !== 'put' && normalized !== 'patch') throw new TypeError(`Unsupported native form method '${method}'.`);
  return `<input type="hidden" name="_vx_method" value="${normalized.toUpperCase()}">`;
}

export function renderCsrfField(token: string | undefined): string {
  if (!token) return '';
  return `<input type="hidden" name="_vx_csrf" value="${escapeHtmlAttribute(token)}">`;
}

/** Carries the current VX route through native form navigation without relying on Referer. */
export function renderFormReturnField(location: string | undefined): string {
  if (!location) return '';
  return `<input type="hidden" name="_vx_return" value="${escapeHtmlAttribute(location)}">`;
}

/** Stable per-render intent id used by native and enhanced submissions. */
export function renderMutationField(id = cryptoRandomId()): string {
  return `<input type="hidden" name="_vx_mutation" value="${escapeHtmlAttribute(normalizeMutationId(id))}">`;
}

function isFileLikeValue(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && typeof (value as { name?: unknown }).name === 'string');
}
function escapeHtmlAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function fieldError(path: string, message: string, code = 'server'): ValidationIssue { return { path, message, code, phase: 'server' }; }
export function redirect(location: string, status = 303): Response { return new Response(null, { status, headers: { Location: location, 'Cache-Control': 'no-store' } }); }

function response(body: FormSubmissionResult, status: number, headers: HeadersInit = {}): Response { return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', ...headers } }); }
function acceptsHtml(request: Request): boolean { return (request.headers.get('accept') ?? '').includes('text/html'); }
function isSameOrigin(request: Request, expected?: string): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (!origin) return secFetchSite === 'same-origin';
  if (origin === 'null') return false;
  try { return origin === (expected ?? new URL(request.url).origin); } catch { return false; }
}
async function readBoundedFormBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array(0);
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
        try { await reader.cancel('Form payload exceeds maxBodyBytes.'); } catch { /* ignore */ }
        throw new RangeError('Form payload is too large.');
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0]!;
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}
async function formMutationCanonicalValue(value: unknown): Promise<string> {
  const visit = async (entry: unknown, depth: number): Promise<unknown> => {
    if (depth > 50) throw new RangeError('Form mutation payload is too deeply nested.');
    if (entry === null || typeof entry === 'string' || typeof entry === 'boolean') return entry;
    if (typeof entry === 'number') return Number.isFinite(entry) ? entry : String(entry);
    if (typeof entry === 'bigint') return { $bigint: entry.toString() };
    if (entry instanceof Uint8Array) return { $bytes: await digestBytes(entry), size: entry.byteLength };
    if (Array.isArray(entry)) return Promise.all(entry.map((item) => visit(item, depth + 1)));
    if (entry && typeof entry === 'object' && typeof (entry as { arrayBuffer?: unknown }).arrayBuffer === 'function') {
      const file = entry as { arrayBuffer(): Promise<ArrayBuffer>; name?: string; size?: number; type?: string; lastModified?: number };
      const bytes = new Uint8Array(await file.arrayBuffer());
      return { $file: true, name: file.name ?? '', size: file.size ?? bytes.byteLength, type: file.type ?? '', lastModified: file.lastModified ?? 0, digest: await digestBytes(bytes) };
    }
    if (entry && typeof entry === 'object') {
      const output: Record<string, unknown> = Object.create(null);
      for (const key of Object.keys(entry as Record<string, unknown>).sort()) output[key] = await visit((entry as Record<string, unknown>)[key], depth + 1);
      return output;
    }
    return String(entry);
  };
  return JSON.stringify(await visit(value, 0));
}
async function digestBytes(value: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', value as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hiddenMutationValue(raw: Readonly<Record<string, unknown>>): string | undefined {
  const value = raw['_vx_mutation'];
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}
function resultFromStoredFormResponse<R>(stored: { status: number; headers: readonly (readonly [string, string])[]; body: string }): FormSubmissionResult<R> {
  if (stored.status === 303) {
    const location = stored.headers.find(([name]) => name.toLowerCase() === 'location')?.[1];
    return { ok: true, status: 303, ...(location ? { redirect: location } : {}) };
  }
  try { return JSON.parse(stored.body) as FormSubmissionResult<R>; }
  catch { return stored.status >= 200 && stored.status < 400 ? { ok: true, status: stored.status } : { ok: false, status: stored.status, formError: 'Stored mutation response is invalid.', fieldErrors: [] }; }
}
function cryptoRandomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

async function hiddenCsrfToken(request: Request): Promise<string | undefined> { return hiddenFormValue(request, '_vx_csrf'); }
async function hiddenFormValue(request: Request, name: string): Promise<string | undefined> { try { const contentType = request.headers.get('content-type') ?? ''; if (!contentType.includes('form')) return undefined; const data = await request.clone().formData(); const value = data.get(name); return typeof value === 'string' ? value : undefined; } catch { return undefined; } }
async function effectiveRequestMethod(request: Request, allowedMethod: ServerFormContract['method']): Promise<string> {
  const actual = request.method.toUpperCase();
  if (actual !== 'POST' || allowedMethod === 'POST') return actual;
  const override = (await hiddenFormValue(request, '_vx_method'))?.toUpperCase();
  return override === 'PUT' || override === 'PATCH' ? override : actual;
}
function redactFormValues(value: Readonly<Record<string, unknown>>, description: SchemaDescription): Record<string, unknown> {
  const visit = (entry: unknown, schemaDescription: SchemaDescription | undefined): unknown => {
    if (schemaDescription?.rules?.some((rule) => rule['name'] === 'sensitive')) return '';
    if (schemaDescription?.kind === 'file') return null;
    if (Array.isArray(entry)) return entry.map((item) => visit(item, schemaDescription?.item));
    if (!entry || typeof entry !== 'object') return entry;
    const output: Record<string, unknown> = Object.create(null);
    for (const [key, item] of Object.entries(entry as Record<string, unknown>)) {
      if (key.startsWith('_vx_')) continue;
      output[key] = visit(item, schemaDescription?.fields?.[key]);
    }
    return output;
  };
  return visit(value, description) as Record<string, unknown>;
}

function cloneRecord(value: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return structuredClone(value) as Record<string, unknown>;
}

function sanitizeJson(value: unknown): Record<string, unknown> {
  let nodes = 0;
  const visit = (entry: unknown, depth: number): unknown => {
    nodes += 1;
    if (nodes > 10_000) throw new RangeError('JSON form payload contains too many values.');
    if (depth > 32) throw new RangeError('JSON form payload is too deeply nested.');
    if (Array.isArray(entry)) return entry.map((item) => visit(item, depth + 1));
    if (!entry || typeof entry !== 'object') return entry;
    const output: Record<string, unknown> = Object.create(null);
    for (const [key, item] of Object.entries(entry as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new TypeError(`Unsafe JSON form key '${key}'.`);
      output[key] = visit(item, depth + 1);
    }
    return output;
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('JSON form payload must be an object.');
  return visit(value, 0) as Record<string, unknown>;
}
