export const VX_MIDDLEWARE_NEXT_HEADER = 'x-vx-middleware-next';
export const VX_MIDDLEWARE_REWRITE_HEADER = 'x-vx-middleware-rewrite';
export const VX_MIDDLEWARE_REQUEST_HEADER_PREFIX = 'x-vx-middleware-request-';

export interface EdgeMiddlewareCondition {
  readonly type: 'header' | 'cookie' | 'query' | 'host';
  readonly key?: string;
  readonly value?: string;
}

export interface EdgeMiddlewareMatcherObject {
  readonly source: string;
  readonly has?: readonly EdgeMiddlewareCondition[];
  readonly missing?: readonly EdgeMiddlewareCondition[];
}

export type EdgeMiddlewareMatcher = string | EdgeMiddlewareMatcherObject;

export interface EdgeMiddlewareConfig {
  readonly matcher?: EdgeMiddlewareMatcher | readonly EdgeMiddlewareMatcher[];
}

export interface EdgeMiddlewareContext {
  readonly request: Request;
  readonly url: URL;
  readonly basePath: string;
  readonly locale?: string;
  readonly signal: AbortSignal;
  waitUntil(promise: Promise<unknown>): void;
}

export type EdgeMiddlewareHandler = (
  request: Request,
  context: EdgeMiddlewareContext
) => Response | void | undefined | Promise<Response | void | undefined>;

export interface EdgeMiddlewareRegistration {
  readonly handler: EdgeMiddlewareHandler;
  readonly config?: EdgeMiddlewareConfig;
}

export interface VXMiddlewareNextOptions {
  readonly headers?: HeadersInit;
  readonly status?: number;
  readonly request?: {
    readonly headers?: HeadersInit;
  };
}

export type VXMiddlewareRewriteOptions = VXMiddlewareNextOptions;

/**
 * VX-native Edge Middleware response primitives (`VXMiddlewareResponse`).
 * Executes before route cache lookup and route matching.
 */
export const VXMiddlewareResponse = Object.freeze({
  next(options: VXMiddlewareNextOptions = {}): Response {
    const headers = new Headers(options.headers);
    headers.set(VX_MIDDLEWARE_NEXT_HEADER, '1');
    if (options.request?.headers) {
      const reqHeaders = new Headers(options.request.headers);
      const overriddenKeys: string[] = [];
      reqHeaders.forEach((value, key) => {
        const lower = key.toLowerCase();
        overriddenKeys.push(lower);
        headers.set(`${VX_MIDDLEWARE_REQUEST_HEADER_PREFIX}${lower}`, value);
      });
      if (overriddenKeys.length > 0) {
        headers.set('x-vx-middleware-override-headers', overriddenKeys.join(','));
      }
    }
    return new Response(null, {
      status: options.status ?? 200,
      headers
    });
  },

  rewrite(destination: string | URL, options: VXMiddlewareRewriteOptions = {}): Response {
    const response = VXMiddlewareResponse.next(options);
    const headers = new Headers(response.headers);
    headers.set(
      VX_MIDDLEWARE_REWRITE_HEADER,
      typeof destination === 'string' ? destination : destination.toString()
    );
    return new Response(null, {
      status: response.status,
      headers
    });
  },

  redirect(
    destination: string | URL,
    status: 301 | 302 | 303 | 307 | 308 = 307,
    headersInit?: HeadersInit
  ): Response {
    const headers = new Headers(headersInit);
    headers.set('location', typeof destination === 'string' ? destination : destination.toString());
    return new Response(null, { status, headers });
  },

  json(body: unknown, init: ResponseInit = {}): Response {
    const headers = new Headers(init.headers);
    if (!headers.has('content-type')) {
      headers.set('content-type', 'application/json; charset=utf-8');
    }
    return new Response(JSON.stringify(body), {
      ...init,
      status: init.status ?? 200,
      headers
    });
  }
});

export interface EdgeMiddlewareExecutionResult {
  readonly kind: 'continue' | 'rewrite' | 'respond';
  readonly request: Request;
  readonly url: URL;
  readonly response?: Response;
  readonly responseHeaders: Headers;
}

export function matchesEdgeMiddleware(
  request: Request,
  url: URL,
  matcher?: EdgeMiddlewareConfig['matcher']
): boolean {
  if (!matcher) {
    return !canonicalPathname(url.pathname).startsWith('/_vx/');
  }
  const list: readonly EdgeMiddlewareMatcher[] = Array.isArray(matcher)
    ? (matcher as readonly EdgeMiddlewareMatcher[])
    : [matcher as EdgeMiddlewareMatcher];
  if (list.length === 0) return true;
  for (const item of list) {
    if (typeof item === 'string') {
      if (matchPattern(item, url.pathname)) return true;
    } else if (matchPattern(item.source, url.pathname)) {
      if (item.has && !item.has.every((cond: EdgeMiddlewareCondition) => evaluateCondition(request, url, cond))) continue;
      if (item.missing && item.missing.some((cond: EdgeMiddlewareCondition) => evaluateCondition(request, url, cond))) continue;
      return true;
    }
  }
  return false;
}

export async function executeEdgeMiddleware(
  middleware: EdgeMiddlewareHandler | EdgeMiddlewareRegistration,
  context: EdgeMiddlewareContext
): Promise<EdgeMiddlewareExecutionResult> {
  const handler = typeof middleware === 'function' ? middleware : middleware.handler;
  const config = typeof middleware === 'function' ? undefined : middleware.config;
  if (!matchesEdgeMiddleware(context.request, context.url, config?.matcher)) {
    return {
      kind: 'continue',
      request: context.request,
      url: context.url,
      responseHeaders: new Headers()
    };
  }

  const rawResponse = await handler(context.request, context);
  if (!rawResponse) {
    return {
      kind: 'continue',
      request: context.request,
      url: context.url,
      responseHeaders: new Headers()
    };
  }

  const isNext = rawResponse.headers.get(VX_MIDDLEWARE_NEXT_HEADER) === '1';
  const rewriteTarget = rawResponse.headers.get(VX_MIDDLEWARE_REWRITE_HEADER);
  if (!isNext && !rewriteTarget) {
    return {
      kind: 'respond',
      request: context.request,
      url: context.url,
      response: rawResponse,
      responseHeaders: new Headers()
    };
  }

  const responseHeaders = new Headers();
  const requestHeaders = new Headers(context.request.headers);
  const overrideList = (rawResponse.headers.get('x-vx-middleware-override-headers') ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  rawResponse.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === VX_MIDDLEWARE_NEXT_HEADER ||
      lower === VX_MIDDLEWARE_REWRITE_HEADER ||
      lower === 'x-vx-middleware-override-headers'
    ) {
      return;
    }
    if (lower.startsWith(VX_MIDDLEWARE_REQUEST_HEADER_PREFIX)) {
      const targetHeader = lower.slice(VX_MIDDLEWARE_REQUEST_HEADER_PREFIX.length);
      if (targetHeader) requestHeaders.set(targetHeader, value);
      return;
    }
    responseHeaders.append(key, value);
  });

  const nextUrl = rewriteTarget ? new URL(rewriteTarget, context.url) : context.url;
  const nextRequest =
    overrideList.length > 0
      ? new Request(context.request.url, {
          method: context.request.method,
          headers: requestHeaders,
          body: context.request.body,
          signal: context.request.signal,
          // @ts-expect-error Node fetch duplex option for streaming bodies
          duplex: 'half'
        })
      : context.request;

  return {
    kind: rewriteTarget ? 'rewrite' : 'continue',
    request: nextRequest,
    url: nextUrl,
    responseHeaders
  };
}

/**
 * Routes are matched on decoded segments with repeated slashes ignored, so the middleware must compare the same way:
 * otherwise `/%61dmin` or `//admin` reaches the `/admin` page without its guard.
 */
function canonicalPathname(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean).map((segment) => {
    try { return decodeURIComponent(segment); } catch { return segment; }
  });
  return `/${segments.join('/')}`;
}

function matchPattern(pattern: string, rawPathname: string): boolean {
  const pathname = canonicalPathname(rawPathname);
  const normalizedPattern = pattern.startsWith('/') ? pattern : `/${pattern}`;
  let regexSource = '^';
  const segments = normalizedPattern.split('/').filter(Boolean);
  if (segments.length === 0) {
    return pathname === '/';
  }
  for (const seg of segments) {
    if (seg.startsWith(':') && seg.endsWith('*')) {
      regexSource += '(?:/.*)?';
    } else if (seg.startsWith(':') && seg.endsWith('+')) {
      regexSource += '/.+';
    } else if (seg.startsWith(':') && seg.endsWith('?')) {
      regexSource += '(?:/[^/]+)?';
    } else if (seg.startsWith(':')) {
      regexSource += '/[^/]+';
    } else if (seg.startsWith('(') && seg.endsWith(')')) {
      regexSource += `/${seg}`;
    } else {
      regexSource += `/${escapeRegex(seg)}`;
    }
  }
  regexSource += '/?$';
  return new RegExp(regexSource).test(pathname);
}

function evaluateCondition(request: Request, url: URL, condition: EdgeMiddlewareCondition): boolean {
  let candidate: string | undefined;
  switch (condition.type) {
    case 'header':
      candidate = condition.key ? (request.headers.get(condition.key) ?? undefined) : undefined;
      break;
    case 'query':
      candidate = condition.key ? (url.searchParams.get(condition.key) ?? undefined) : undefined;
      break;
    case 'cookie':
      candidate = condition.key ? readCookie(request.headers.get('cookie'), condition.key) : undefined;
      break;
    case 'host':
      candidate = url.hostname;
      break;
  }
  if (candidate === undefined) return false;
  if (condition.value === undefined) return true;
  return candidate === condition.value;
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
