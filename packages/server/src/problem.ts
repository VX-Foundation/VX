import type { Awaitable, ServerRequestContext } from './types.js';

export const PROBLEM_JSON_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

export interface ProblemFieldIssue {
  readonly path: string;
  readonly message: string;
  readonly code?: string;
}

/**
 * RFC 9457 Problem Details for HTTP APIs representation.
 */
export interface ProblemDetails {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly code?: string;
  readonly requestId?: string;
  readonly errors?: readonly ProblemFieldIssue[];
  readonly extensions?: Readonly<Record<string, unknown>>;
}

export interface ProblemExceptionOptions {
  readonly type?: string;
  readonly title?: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly code?: string;
  readonly errors?: readonly ProblemFieldIssue[];
  readonly extensions?: Readonly<Record<string, unknown>>;
  readonly headers?: HeadersInit;
  readonly cause?: unknown;
}

export class ProblemException extends Error {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly code: string;
  readonly errors?: readonly ProblemFieldIssue[];
  readonly extensions?: Readonly<Record<string, unknown>>;
  readonly headers?: HeadersInit;
  readonly expose = true;

  constructor(options: ProblemExceptionOptions) {
    const status = normalizeProblemStatus(options.status);
    const title = options.title?.trim() || defaultStatusTitle(status);
    super(options.detail?.trim() || title, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProblemException';
    this.status = status;
    this.title = title;
    this.code = options.code?.trim() || defaultStatusCode(status);
    this.type = options.type?.trim() || `urn:vx:problem:${this.code.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`;
    if (options.detail !== undefined) this.detail = options.detail;
    if (options.instance !== undefined) this.instance = options.instance;
    if (options.errors !== undefined) this.errors = Object.freeze([...options.errors]);
    if (options.extensions !== undefined) this.extensions = Object.freeze({ ...options.extensions });
    if (options.headers !== undefined) this.headers = options.headers;
  }

  toProblemDetails(context?: Pick<ServerRequestContext, 'requestId' | 'url'>): ProblemDetails {
    return Object.freeze({
      type: this.type,
      title: this.title,
      status: this.status,
      code: this.code,
      ...(this.detail !== undefined ? { detail: this.detail } : {}),
      ...(this.instance !== undefined
        ? { instance: this.instance }
        : context?.url ? { instance: context.url.pathname } : {}),
      ...(context?.requestId ? { requestId: context.requestId } : {}),
      ...(this.errors?.length ? { errors: this.errors } : {}),
      ...(this.extensions ? { extensions: this.extensions } : {})
    });
  }
}

export function badRequestProblem(detail: string, errors?: readonly ProblemFieldIssue[], code = 'VX_BAD_REQUEST'): ProblemException {
  return new ProblemException({ status: 400, title: 'Bad Request', detail, code, ...(errors ? { errors } : {}) });
}

export function unauthorizedProblem(detail = 'Authentication is required to access this resource.', code = 'VX_UNAUTHORIZED'): ProblemException {
  return new ProblemException({ status: 401, title: 'Unauthorized', detail, code });
}

export function forbiddenProblem(detail = 'You do not have permission to perform this operation.', code = 'VX_FORBIDDEN'): ProblemException {
  return new ProblemException({ status: 403, title: 'Forbidden', detail, code });
}

export function notFoundProblem(detail = 'The requested resource was not found.', code = 'VX_NOT_FOUND'): ProblemException {
  return new ProblemException({ status: 404, title: 'Not Found', detail, code });
}

export function conflictProblem(detail: string, code = 'VX_CONFLICT'): ProblemException {
  return new ProblemException({ status: 409, title: 'Conflict', detail, code });
}

export function unprocessableProblem(detail: string, errors: readonly ProblemFieldIssue[], code = 'VX_VALIDATION_FAILED'): ProblemException {
  return new ProblemException({ status: 422, title: 'Unprocessable Content', detail, code, errors });
}

export function rateLimitedProblem(retryAfterSeconds?: number, detail = 'Rate limit exceeded.', code = 'VX_RATE_LIMITED'): ProblemException {
  return new ProblemException({
    status: 429,
    title: 'Too Many Requests',
    detail,
    code,
    ...(retryAfterSeconds !== undefined ? { headers: { 'retry-after': String(Math.max(1, Math.ceil(retryAfterSeconds))) } } : {})
  });
}

export function tooManyRequestsProblem(detail = 'Rate limit exceeded.', retryAfterSeconds?: number, code = 'VX_RATE_LIMITED'): ProblemException {
  return rateLimitedProblem(retryAfterSeconds, detail, code);
}

export function payloadTooLargeProblem(detail = 'Request payload exceeds the maximum allowed size.', code = 'VX_PAYLOAD_TOO_LARGE'): ProblemException {
  return new ProblemException({ status: 413, title: 'Content Too Large', detail, code });
}

export function serviceUnavailableProblem(detail = 'Service is temporarily unavailable.', code = 'VX_SERVICE_UNAVAILABLE'): ProblemException {
  return new ProblemException({ status: 503, title: 'Service Unavailable', detail, code });
}

export function problemResponse(problem: ProblemDetails, headersInit?: HeadersInit): Response {
  const headers = new Headers(headersInit);
  headers.set('content-type', PROBLEM_JSON_CONTENT_TYPE);
  headers.set('cache-control', 'no-store');
  const payload: Record<string, unknown> = {
    type: problem.type,
    title: problem.title,
    status: problem.status,
    ...(problem.code ? { code: problem.code } : {}),
    ...(problem.detail !== undefined ? { detail: problem.detail } : {}),
    ...(problem.instance !== undefined ? { instance: problem.instance } : {}),
    ...(problem.requestId !== undefined ? { requestId: problem.requestId } : {}),
    ...(problem.errors?.length ? { errors: problem.errors } : {})
  };
  if (problem.extensions) {
    for (const [key, value] of Object.entries(problem.extensions)) {
      if (!(key in payload) && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
        payload[key] = value;
      }
    }
  }
  return new Response(JSON.stringify(payload), { status: problem.status, headers });
}

export interface ExceptionFilterContext {
  readonly error: unknown;
  readonly context: ServerRequestContext;
}

export type ExceptionFilter = (invocation: ExceptionFilterContext) => Awaitable<Response | ProblemDetails | undefined>;

export interface DefineExceptionFilterOptions {
  readonly id?: string;
  readonly catch: ExceptionFilter;
}

export function defineExceptionFilter(
  filterOrOptions: ExceptionFilter | DefineExceptionFilterOptions
): ExceptionFilter {
  return typeof filterOrOptions === 'function' ? filterOrOptions : filterOrOptions.catch;
}

export function toProblemResponse(error: unknown, context?: Pick<ServerRequestContext, 'requestId' | 'url'>): Response {
  if (error instanceof ProblemException) {
    return problemResponse(error.toProblemDetails(context), error.headers);
  }
  const status = isExposedError(error) ? normalizeProblemStatus(error.status ?? 400) : 500;
  const code = isExposedError(error) && typeof error.code === 'string' ? error.code : defaultStatusCode(status);
  const detail = isExposedError(error) && typeof error.message === 'string'
    ? error.message
    : status >= 500 ? 'An unexpected internal server error occurred.' : defaultStatusTitle(status);
  return problemResponse({
    type: `urn:vx:problem:${code.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`,
    title: defaultStatusTitle(status),
    status,
    code,
    detail,
    ...(context?.url ? { instance: context.url.pathname } : {}),
    ...(context?.requestId ? { requestId: context.requestId } : {})
  });
}

function isExposedError(error: unknown): error is { expose: true; status?: number; code?: string; message?: string } {
  return typeof error === 'object' && error !== null && (error as { expose?: unknown }).expose === true;
}

function normalizeProblemStatus(status: number): number {
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    throw new RangeError(`Problem HTTP status must be an integer between 400 and 599; received ${status}.`);
  }
  return status;
}

function defaultStatusTitle(status: number): string {
  switch (status) {
    case 400: return 'Bad Request';
    case 401: return 'Unauthorized';
    case 403: return 'Forbidden';
    case 404: return 'Not Found';
    case 405: return 'Method Not Allowed';
    case 408: return 'Request Timeout';
    case 409: return 'Conflict';
    case 413: return 'Content Too Large';
    case 415: return 'Unsupported Media Type';
    case 422: return 'Unprocessable Content';
    case 429: return 'Too Many Requests';
    case 502: return 'Bad Gateway';
    case 503: return 'Service Unavailable';
    case 504: return 'Gateway Timeout';
    default: return status >= 500 ? 'Internal Server Error' : 'Client Error';
  }
}

function defaultStatusCode(status: number): string {
  switch (status) {
    case 400: return 'VX_BAD_REQUEST';
    case 401: return 'VX_UNAUTHORIZED';
    case 403: return 'VX_FORBIDDEN';
    case 404: return 'VX_NOT_FOUND';
    case 405: return 'VX_METHOD_NOT_ALLOWED';
    case 408: return 'VX_REQUEST_TIMEOUT';
    case 409: return 'VX_CONFLICT';
    case 413: return 'VX_PAYLOAD_TOO_LARGE';
    case 415: return 'VX_UNSUPPORTED_MEDIA_TYPE';
    case 422: return 'VX_VALIDATION_FAILED';
    case 429: return 'VX_RATE_LIMITED';
    case 503: return 'VX_SERVICE_UNAVAILABLE';
    case 504: return 'VX_GATEWAY_TIMEOUT';
    default: return status >= 500 ? 'VX_INTERNAL_ERROR' : 'VX_CLIENT_ERROR';
  }
}
