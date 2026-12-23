/* eslint-disable @typescript-eslint/no-explicit-any -- `any` appears only in generic bounds and in the untyped implementation signatures behind the typed ApiClient<TContract> surface. */
import type {
  CompiledControllerRoute,
  InferModuleRoutes,
  TypedRouteContract
} from './modules.js';
import type { ProblemDetails } from './problem.js';

export * from './testing.js';

export type ControllerHttpMethod = CompiledControllerRoute['method'];

export type ExtractContracts<TContract> = [TContract] extends [never]
  ? never
  : TContract extends TypedRouteContract
    ? TContract
    : InferModuleRoutes<TContract>;

export type RoutesForMethod<TContract, TMethod extends ControllerHttpMethod> = Extract<
  ExtractContracts<TContract>,
  { readonly method: TMethod }
>;

export type PathsForMethod<TContract, TMethod extends ControllerHttpMethod> =
  RoutesForMethod<TContract, TMethod>['path'];

export type RouteForMethodAndPath<
  TContract,
  TMethod extends ControllerHttpMethod,
  TPath extends string
> = Extract<RoutesForMethod<TContract, TMethod>, { readonly path: TPath }>;

export interface ApiClientRequestOptions<
  TBody = unknown,
  TQuery = Record<string, unknown>,
  TParams = Record<string, string | number>,
> {
  params?: TParams;
  query?: TQuery;
  body?: TBody;
  headers?: HeadersInit;
  signal?: AbortSignal;
}

export interface ApiClientResponse<TData = unknown> {
  ok: boolean;
  status: number;
  headers: Headers;
  data: TData | null;
  problem: ProblemDetails | null;
  raw: Response;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails | null;
  readonly response: Response;

  constructor(message: string, status: number, problem: ProblemDetails | null, response: Response) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.problem = problem;
    this.response = response;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  defaultHeaders?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  throwOnError?: boolean;
}

export interface ApiClient<TContract = never> {
  request<
    TMethod extends ControllerHttpMethod,
    TPath extends PathsForMethod<TContract, TMethod>
  >(
    method: TMethod,
    pathPattern: TPath,
    options?: ApiClientRequestOptions<
      RouteForMethodAndPath<TContract, TMethod, TPath>['body'],
      RouteForMethodAndPath<TContract, TMethod, TPath>['query'] & Record<string, unknown>,
      RouteForMethodAndPath<TContract, TMethod, TPath>['params'] & Record<string, string | number>
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, TMethod, TPath>['response']>>;
  request<TResponse = unknown, TBody = unknown>(
    method: ControllerHttpMethod,
    pathPattern: string,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;

  get<TPath extends PathsForMethod<TContract, 'GET'>>(
    pathPattern: TPath,
    options?: Omit<
      ApiClientRequestOptions<
        never,
        RouteForMethodAndPath<TContract, 'GET', TPath>['query'] & Record<string, unknown>,
        RouteForMethodAndPath<TContract, 'GET', TPath>['params'] & Record<string, string | number>
      >,
      'body'
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, 'GET', TPath>['response']>>;
  get<TResponse = unknown>(
    pathPattern: string,
    options?: Omit<ApiClientRequestOptions<never>, 'body'>,
  ): Promise<ApiClientResponse<TResponse>>;

  post<TPath extends PathsForMethod<TContract, 'POST'>>(
    pathPattern: TPath,
    options?: ApiClientRequestOptions<
      RouteForMethodAndPath<TContract, 'POST', TPath>['body'],
      RouteForMethodAndPath<TContract, 'POST', TPath>['query'] & Record<string, unknown>,
      RouteForMethodAndPath<TContract, 'POST', TPath>['params'] & Record<string, string | number>
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, 'POST', TPath>['response']>>;
  post<TResponse = unknown, TBody = unknown>(
    pathPattern: string,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;

  put<TPath extends PathsForMethod<TContract, 'PUT'>>(
    pathPattern: TPath,
    options?: ApiClientRequestOptions<
      RouteForMethodAndPath<TContract, 'PUT', TPath>['body'],
      RouteForMethodAndPath<TContract, 'PUT', TPath>['query'] & Record<string, unknown>,
      RouteForMethodAndPath<TContract, 'PUT', TPath>['params'] & Record<string, string | number>
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, 'PUT', TPath>['response']>>;
  put<TResponse = unknown, TBody = unknown>(
    pathPattern: string,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;

  patch<TPath extends PathsForMethod<TContract, 'PATCH'>>(
    pathPattern: TPath,
    options?: ApiClientRequestOptions<
      RouteForMethodAndPath<TContract, 'PATCH', TPath>['body'],
      RouteForMethodAndPath<TContract, 'PATCH', TPath>['query'] & Record<string, unknown>,
      RouteForMethodAndPath<TContract, 'PATCH', TPath>['params'] & Record<string, string | number>
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, 'PATCH', TPath>['response']>>;
  patch<TResponse = unknown, TBody = unknown>(
    pathPattern: string,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;

  delete<TPath extends PathsForMethod<TContract, 'DELETE'>>(
    pathPattern: TPath,
    options?: ApiClientRequestOptions<
      RouteForMethodAndPath<TContract, 'DELETE', TPath>['body'],
      RouteForMethodAndPath<TContract, 'DELETE', TPath>['query'] & Record<string, unknown>,
      RouteForMethodAndPath<TContract, 'DELETE', TPath>['params'] & Record<string, string | number>
    >,
  ): Promise<ApiClientResponse<RouteForMethodAndPath<TContract, 'DELETE', TPath>['response']>>;
  delete<TResponse = unknown, TBody = unknown>(
    pathPattern: string,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;

  call<TResponse = unknown, TBody = unknown>(
    route: Pick<CompiledControllerRoute, 'method' | 'pattern'>,
    options?: ApiClientRequestOptions<TBody>,
  ): Promise<ApiClientResponse<TResponse>>;
}

export type TypedApiClient<TContract> = ApiClient<TContract>;

function interpolatePath(
  pathPattern: string,
  params?: Record<string, string | number>,
): string {
  if (!params) {
    return pathPattern;
  }
  const replaceParam = (key: string, optional: boolean): string => {
    const value = params[key];
    if (value === undefined || value === null) {
      if (optional) return '';
      throw new Error(`Missing required route parameter ":${key}" for path "${pathPattern}"`);
    }
    return encodeURIComponent(String(value));
  };

  return pathPattern
    .replace(/\[\[\.\.\.([A-Za-z0-9_]+)\]\]/g, (_m, key: string) => replaceParam(key, true))
    .replace(/\[\.\.\.([A-Za-z0-9_]+)\]/g, (_m, key: string) => replaceParam(key, false))
    .replace(/\[([A-Za-z0-9_]+)(?::[A-Za-z0-9_-]+)?\]/g, (_m, key: string) => replaceParam(key, false))
    .replace(/\*([A-Za-z0-9_]+)(\?)?/g, (_m, key: string, opt?: string) => replaceParam(key, Boolean(opt)))
    .replace(/:([A-Za-z0-9_]+)(?:\([^)]+\))?([*?])?/g, (_m, key: string, modifier?: string) =>
      replaceParam(key, modifier === '?' || modifier === '*')
    )
    .replace(/\/+/g, '/');
}

function buildUrl(
  baseUrl: string,
  pathPattern: string,
  params?: Record<string, string | number>,
  query?: Record<string, unknown>,
): string {
  const resolvedPath = interpolatePath(pathPattern, params);
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  const normalizedPath = resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) {
        continue;
      }
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (entry !== undefined && entry !== null) {
            url.searchParams.append(key, String(entry));
          }
        }
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

export function createApiClient<TContract = never>(options: ApiClientOptions = {}): ApiClient<TContract> {
  const baseUrl = options.baseUrl ?? 'http://localhost:3000';
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const throwOnError = options.throwOnError ?? false;

  async function request<TResponse = unknown, TBody = unknown>(
    method: ControllerHttpMethod,
    pathPattern: string,
    reqOptions: ApiClientRequestOptions<TBody, any, any> = {},
  ): Promise<ApiClientResponse<TResponse>> {
    const url = buildUrl(
      baseUrl,
      pathPattern,
      reqOptions.params as Record<string, string | number> | undefined,
      reqOptions.query as Record<string, unknown> | undefined,
    );
    const headers = new Headers(
      typeof options.defaultHeaders === 'function'
        ? await options.defaultHeaders()
        : options.defaultHeaders,
    );

    if (reqOptions.headers) {
      const extra = new Headers(reqOptions.headers);
      extra.forEach((v, k) => headers.set(k, v));
    }

    if (!headers.has('accept')) {
      headers.set('accept', 'application/json, application/problem+json');
    }

    let serializedBody: BodyInit | undefined;
    if (reqOptions.body !== undefined) {
      if (
        typeof reqOptions.body === 'string' ||
        reqOptions.body instanceof Uint8Array ||
        reqOptions.body instanceof ArrayBuffer ||
        reqOptions.body instanceof FormData ||
        reqOptions.body instanceof URLSearchParams
      ) {
        serializedBody = reqOptions.body as BodyInit;
      } else {
        if (!headers.has('content-type')) {
          headers.set('content-type', 'application/json; charset=utf-8');
        }
        serializedBody = JSON.stringify(reqOptions.body);
      }
    }

    const requestBody = method === 'GET' || method === 'HEAD' ? undefined : serializedBody;
    const response = await fetchImpl(url, {
      method,
      headers,
      ...(requestBody !== undefined ? { body: requestBody } : {}),
      ...(reqOptions.signal !== undefined ? { signal: reqOptions.signal } : {}),
    });

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    let data: TResponse | null = null;
    let problem: ProblemDetails | null = null;

    if (contentType.includes('application/problem+json')) {
      problem = (await response.json()) as ProblemDetails;
    } else if (contentType.includes('application/json')) {
      const parsed = await response.json();
      if (!response.ok && parsed && typeof parsed === 'object' && 'status' in parsed && 'title' in parsed) {
        problem = parsed as ProblemDetails;
      } else {
        data = parsed as TResponse;
      }
    } else if (response.status !== 204) {
      const text = await response.text();
      if (text.length > 0) {
        data = text as unknown as TResponse;
      }
    }

    if (!response.ok && throwOnError) {
      const detail = problem?.detail || problem?.title || `HTTP ${response.status}`;
      throw new ApiClientError(detail, response.status, problem, response);
    }

    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      data,
      problem,
      raw: response,
    };
  }

  return {
    request: request as ApiClient<TContract>['request'],
    get(pathPattern: string, reqOptions?: any) {
      return request('GET', pathPattern, reqOptions);
    },
    post(pathPattern: string, reqOptions?: any) {
      return request('POST', pathPattern, reqOptions);
    },
    put(pathPattern: string, reqOptions?: any) {
      return request('PUT', pathPattern, reqOptions);
    },
    patch(pathPattern: string, reqOptions?: any) {
      return request('PATCH', pathPattern, reqOptions);
    },
    delete(pathPattern: string, reqOptions?: any) {
      return request('DELETE', pathPattern, reqOptions);
    },
    call(route, reqOptions) {
      return request(route.method, route.pattern, reqOptions);
    },
  } as ApiClient<TContract>;
}


