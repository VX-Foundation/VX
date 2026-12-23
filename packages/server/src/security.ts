import { randomBytes } from 'node:crypto';
import { createCsrfToken, verifyCsrfToken } from '@vx-foundation/runtime/server';
import { CookieJar, type CookieOptions } from './cookies.js';
import { resolveRequestPrincipal } from './authorization.js';
import { defineGuard, type ServerGuard } from './guards.js';
import { forbiddenProblem } from './problem.js';
import type { Awaitable, ServerRequestContext } from './types.js';

export interface SecurityHeadersOptions {
  contentSecurityPolicy?: boolean | string;
  crossOriginOpenerPolicy?: false | 'same-origin' | 'same-origin-allow-popups';
  crossOriginResourcePolicy?: false | 'same-origin' | 'same-site' | 'cross-origin';
  referrerPolicy?: string;
  permissionsPolicy?: string;
  strictTransportSecurity?: false | string;
}

export interface CorsOptions {
  origins: readonly string[] | ((origin: string) => boolean);
  methods?: readonly string[];
  headers?: readonly string[];
  exposeHeaders?: readonly string[];
  credentials?: boolean;
  maxAgeSeconds?: number;
}

export function applySecurityHeaders(headers: Headers, options: SecurityHeadersOptions = {}): Headers {
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', options.referrerPolicy ?? 'strict-origin-when-cross-origin');
  if (!headers.has('x-frame-options')) headers.set('x-frame-options', 'DENY');
  if (options.crossOriginOpenerPolicy !== false && !headers.has('cross-origin-opener-policy')) headers.set('cross-origin-opener-policy', options.crossOriginOpenerPolicy ?? 'same-origin');
  if (options.crossOriginResourcePolicy !== false && !headers.has('cross-origin-resource-policy')) headers.set('cross-origin-resource-policy', options.crossOriginResourcePolicy ?? 'same-origin');
  if (options.permissionsPolicy && !headers.has('permissions-policy')) headers.set('permissions-policy', options.permissionsPolicy);
  if (options.strictTransportSecurity !== false && options.strictTransportSecurity && !headers.has('strict-transport-security')) headers.set('strict-transport-security', options.strictTransportSecurity);
  if (options.contentSecurityPolicy !== false && !headers.has('content-security-policy')) {
    headers.set('content-security-policy', typeof options.contentSecurityPolicy === 'string'
      ? options.contentSecurityPolicy
      : "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
  }
  return headers;
}

export function applyCors(request: Request, headers: Headers, options: CorsOptions): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  // eslint-disable-next-line no-control-regex
  const sanitizedOrigin = origin.replace(/[\u0000-\u0020\u007f]+/g, '').trim();
  if (!sanitizedOrigin) return false;

  const hasWildcardOrigin = typeof options.origins !== 'function' && options.origins.includes('*');
  if (hasWildcardOrigin && options.credentials) return false;

  const allowed = typeof options.origins === 'function' ? options.origins(sanitizedOrigin) : options.origins.includes(sanitizedOrigin) || hasWildcardOrigin;
  if (!allowed) return false;

  if (hasWildcardOrigin && !options.credentials) {
    headers.set('access-control-allow-origin', '*');
  } else {
    headers.set('access-control-allow-origin', sanitizedOrigin);
    headers.append('vary', 'Origin');
  }

  if (options.credentials) headers.set('access-control-allow-credentials', 'true');
  if (options.exposeHeaders?.length) headers.set('access-control-expose-headers', options.exposeHeaders.join(', '));
  if (request.method === 'OPTIONS') {
    headers.set('access-control-allow-methods', (options.methods ?? ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']).join(', '));
    // eslint-disable-next-line no-control-regex
    const requestedHeaders = request.headers.get('access-control-request-headers')?.replace(/[\u0000-\u001f\u007f]+/g, '').trim();
    headers.set('access-control-allow-headers', options.headers?.join(', ') ?? (requestedHeaders || 'content-type'));
    if (options.maxAgeSeconds !== undefined) headers.set('access-control-max-age', String(Math.max(0, Math.floor(options.maxAgeSeconds))));
  }
  return true;
}

export interface CsrfProtectionOptions {
  readonly id?: string;
  /** Cryptographic secret of at least 32 bytes shared with `@vx-foundation/runtime/server` CSRF tokens. */
  readonly secret: string | Uint8Array;
  /** Header names checked for the incoming CSRF token. Defaults to `['x-csrf-token', 'x-xsrf-token']`. */
  readonly headerNames?: readonly string[];
  /** Cookie name used to bind or store the CSRF context when no active session ID is present. Defaults to `'vx_csrf_ctx'`. */
  readonly cookieName?: string;
  readonly cookieOptions?: CookieOptions;
  /** Allowed origins for state-changing requests that include an `Origin` header. Defaults to same-origin as `context.url.origin`. */
  readonly allowedOrigins?: readonly string[] | ((origin: string, context: ServerRequestContext) => boolean);
  /** Alias for `allowedOrigins`. */
  readonly trustedOrigins?: readonly string[] | ((origin: string, context: ServerRequestContext) => boolean);
  /** HTTP methods exempt from CSRF token verification. Defaults to `['GET', 'HEAD', 'OPTIONS']`. */
  readonly ignoreMethods?: readonly string[];
  /** Token time-to-live in milliseconds. Defaults to 2 hours (`7_200_000`). */
  readonly maxAgeMs?: number;
  /** Custom binding resolver (defaults to `session.id`, `principal.id`, or a signed `vx_csrf_ctx` cookie). */
  readonly resolveBinding?: (context: ServerRequestContext) => Awaitable<string>;
  readonly now?: () => number;
}

const DEFAULT_CSRF_HEADERS = Object.freeze(['x-csrf-token', 'x-xsrf-token', 'x-vx-csrf-token', 'x-vx-csrf']);
const DEFAULT_SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function resolveCsrfCookieJar(context: ServerRequestContext): CookieJar {
  if (context.cookies) return context.cookies;
  return new CookieJar(context.request.headers.get('cookie'));
}

export async function resolveCsrfBinding(
  context: ServerRequestContext,
  options: Pick<CsrfProtectionOptions, 'secret' | 'cookieName' | 'cookieOptions' | 'resolveBinding'>,
  issueIfMissing = false
): Promise<string | undefined> {
  if (options.resolveBinding) {
    return options.resolveBinding(context);
  }
  if (context.session?.id) {
    return `session:${context.session.id}`;
  }
  const principal = resolveRequestPrincipal(context);
  if (principal?.id) {
    return `principal:${principal.id}`;
  }
  const cookieName = options.cookieName ?? 'vx_csrf_ctx';
  const jar = resolveCsrfCookieJar(context);
  const existing = jar.getSigned(cookieName, options.secret);
  if (existing) {
    return `cookie:${existing}`;
  }
  if (!issueIfMissing) {
    return undefined;
  }
  const generated = randomBytes(16).toString('base64url');
  jar.setSigned(cookieName, generated, options.secret, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: context.url.protocol === 'https:',
    ...options.cookieOptions
  });
  return `cookie:${generated}`;
}

/**
 * Issues a cryptographically bound VX CSRF token using the exact same HMAC format
 * as `@vx-foundation/runtime/server` (`.vx` `@action`), unifying UI actions and REST controllers.
 */
export async function issueCsrfToken(
  context: ServerRequestContext,
  options: CsrfProtectionOptions
): Promise<string> {
  const binding = await resolveCsrfBinding(context, options, true);
  if (!binding) {
    throw new Error('Unable to resolve CSRF binding for the current request context.');
  }
  const token = await createCsrfToken({
    secret: options.secret,
    binding,
    ...(options.now ? { now: options.now() } : {})
  });
  context.responseHeaders.set('x-csrf-token', token);
  return token;
}

/**
 * Declarative VX Guard that enforces Origin verification and cryptographic CSRF token
 * validation across `defineController` and `defineEndpoint` routes.
 */
export function createCsrfGuard(options: CsrfProtectionOptions): ServerGuard {
  const headerNames = options.headerNames ?? DEFAULT_CSRF_HEADERS;
  const ignoredMethods = options.ignoreMethods
    ? new Set(options.ignoreMethods.map((m) => m.toUpperCase()))
    : DEFAULT_SAFE_METHODS;

  return defineGuard({
    id: options.id ?? 'vx.security.csrf',
    async canActivate({ context }) {
      const method = context.request.method.toUpperCase();
      if (ignoredMethods.has(method)) {
        return true;
      }

      const originHeader = context.request.headers.get('origin')?.trim();
      if (originHeader) {
        const expectedOrigin = context.url.origin;
        const allowedList = options.allowedOrigins ?? options.trustedOrigins;
        const originAllowed = allowedList
          ? typeof allowedList === 'function'
            ? allowedList(originHeader, context)
            : allowedList.includes(originHeader)
          : originHeader === expectedOrigin;
        if (!originAllowed) {
          throw forbiddenProblem('Cross-origin request rejected by VX CSRF origin policy.', 'VX_CSRF_ORIGIN_MISMATCH');
        }
      }

      let candidateToken: string | undefined;
      for (const headerName of headerNames) {
        const val = context.request.headers.get(headerName)?.trim();
        if (val) {
          candidateToken = val;
          break;
        }
      }

      if (!candidateToken) {
        throw forbiddenProblem('Missing required CSRF token header.', 'VX_CSRF_TOKEN_MISSING');
      }

      const binding = await resolveCsrfBinding(context, options, false);
      if (!binding) {
        throw forbiddenProblem('Missing CSRF session or cookie binding context.', 'VX_CSRF_BINDING_MISSING');
      }

      const valid = await verifyCsrfToken(candidateToken, {
        secret: options.secret,
        binding,
        ...(options.maxAgeMs !== undefined ? { maxAgeMs: options.maxAgeMs } : {}),
        ...(options.now ? { now: options.now() } : {})
      });

      if (!valid) {
        throw forbiddenProblem('Invalid or expired CSRF token.', 'VX_CSRF_TOKEN_INVALID');
      }

      return true;
    }
  });
}
