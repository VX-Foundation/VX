import { createRequestRuntime, type RequestRuntime } from '@vx-foundation/runtime/server';
import { parseRequestBody, type BodyLimits, type ParsedRequestBody } from './body.js';
import type { DependencyKey, ResolveDependencies, ServiceContainer } from './container.js';
import { optionalServerContext, optionalServiceContainer, runWithServerContext } from './context.js';
import { CookieJar } from './cookies.js';
import {
  createSchemaPipe,
  executeServerPipeline,
  type ServerGuard,
  type ServerInterceptor
} from './guards.js';
import { createLogger, createTrace } from './observability.js';
import { badRequestProblem, type ExceptionFilter } from './problem.js';
import { json } from './responses.js';
import { isUniversalSchema, validateWithSchema, type UniversalSchema } from './schema.js';
import type { Awaitable, ServerLogger, ServerRequestContext, ServerSession, ServerTrace, ServerWaitUntil } from './types.js';

export interface EndpointCodec<T> {
  parse(value: unknown): T;
  serialize?(value: T): unknown;
}

export type LegacyEndpointBodyContract<TInput> = BodyLimits & { codec?: EndpointCodec<TInput> };

export interface OpenApiStatusResponseSpec {
  readonly description?: string;
  readonly schema?: UniversalSchema<unknown>;
  readonly contentType?: string;
}

export interface EndpointContract<
  TInput = ParsedRequestBody,
  TOutput = unknown,
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, unknown>>,
  TDeps extends readonly DependencyKey[] = readonly [],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>
> {
  id: string;
  methods: readonly string[];
  path?: string;
  summary?: string;
  description?: string;
  tags?: readonly string[];
  deprecated?: boolean;
  security?: readonly string[];
  status?: number;
  bodyLimits?: BodyLimits;
  body?: LegacyEndpointBodyContract<TInput> | UniversalSchema<TInput>;
  query?: UniversalSchema<TQuery>;
  params?: UniversalSchema<TParams>;
  headers?: UniversalSchema<THeaders>;
  cookies?: UniversalSchema<TCookies>;
  output?: EndpointCodec<TOutput>;
  response?: UniversalSchema<TOutput>;
  responses?: Readonly<Record<number, OpenApiStatusResponseSpec>>;
  contentTypes?: readonly string[];
  inject?: TDeps;
  guards?: readonly ServerGuard<readonly DependencyKey[]>[];
  interceptors?: readonly ServerInterceptor<readonly DependencyKey[]>[];
  exceptionFilters?: readonly ExceptionFilter[];
  container?: ServiceContainer;
  /** Declarative VX Render Fabric cache tags invalidated when this endpoint completes with status < 400. */
  invalidateTags?: readonly string[];
  /** Declarative VX Render Fabric query names invalidated when this endpoint completes with status < 400. */
  invalidateQueries?: readonly string[];
  handler?: (invocation: EndpointInvocation<TInput, TQuery, TParams, TDeps, THeaders, TCookies>) => Awaitable<TOutput | Response>;
}

export interface EndpointInvocation<
  TInput = ParsedRequestBody,
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, unknown>>,
  TDeps extends readonly DependencyKey[] = readonly [],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>
> {
  readonly context: ServerRequestContext;
  readonly request: Request;
  readonly locals: Record<string, unknown>;
  readonly input: TInput;
  readonly body: TInput;
  readonly query: TQuery;
  readonly params: TParams;
  readonly headers: THeaders;
  readonly cookies: TCookies;
  readonly deps: ResolveDependencies<TDeps>;
}

export interface DefinedEndpoint {
  readonly kind: 'vx.server.endpoint';
  readonly contract: EndpointContract<unknown, unknown, unknown, unknown, readonly DependencyKey[], unknown, unknown>;
  handle(context: ServerRequestContext, routeContext?: Pick<EndpointRouteContext, 'params'>): Promise<Response>;
  toRouteHandler(): EndpointRouteHandler;
  readonly GET: EndpointRouteHandler;
  readonly POST: EndpointRouteHandler;
  readonly PUT: EndpointRouteHandler;
  readonly PATCH: EndpointRouteHandler;
  readonly DELETE: EndpointRouteHandler;
  readonly HEAD: EndpointRouteHandler;
  readonly OPTIONS: EndpointRouteHandler;
}

/** Public bridge between a file-system route handler and a typed endpoint contract. */
export interface EndpointRouteContext {
  readonly params?: Readonly<Record<string, unknown>>;
  readonly runtime?: RequestRuntime;
  readonly locals?: Readonly<Record<string, unknown>>;
  readonly signal?: AbortSignal;
  readonly session?: ServerSession;
  readonly waitUntil?: ServerWaitUntil;
  readonly logger?: ServerLogger;
  readonly trace?: ServerTrace;
}

export type EndpointRouteHandler = (request: Request, context?: EndpointRouteContext) => Promise<Response>;

export function extractSearchParamsRecord(
  searchParams: URLSearchParams
): Readonly<Record<string, string | readonly string[]>> {
  const result: Record<string, string | readonly string[]> = {};
  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key);
    result[key] = values.length > 1 ? Object.freeze(values) : (values[0] ?? '');
  }
  return Object.freeze(result);
}

export function extractHeadersRecord(headers: Headers): Readonly<Record<string, string>> {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    result[key.toLowerCase()] = value;
  });
  return Object.freeze(result);
}

export function extractCookiesRecord(request: Request): Readonly<Record<string, string>> {
  const jar = new CookieJar(request.headers.get('cookie'));
  const result: Record<string, string> = {};
  for (const [name, value] of jar.entries()) {
    result[name] = value;
  }
  return Object.freeze(result);
}

export function createRouteEndpointHandler(endpoint: Pick<DefinedEndpoint, 'handle'>): EndpointRouteHandler {
  return async (request, routeContext = {}) => {
    const activeContext = optionalServerContext();
    if (activeContext && activeContext.request === request) {
      if (routeContext.locals) {
        Object.assign(activeContext.locals, routeContext.locals);
      }
      const response = await endpoint.handle(activeContext, routeContext);
      return mergeEndpointHeaders(response, activeContext.responseHeaders);
    }
    const ownsRuntime = routeContext.runtime === undefined;
    const runtime = routeContext.runtime ?? createRequestRuntime({
      requestId: createEndpointRequestId(),
      applicationId: 'vx-route-endpoint'
    });
    const responseHeaders = new Headers();
    const logger = routeContext.logger ?? createLogger({ requestId: runtime.requestId });
    const pendingBackground: Promise<void>[] = [];
    const fallbackWaitUntil: ServerWaitUntil = (work) => {
      pendingBackground.push(Promise.resolve(work).then(
        () => undefined,
        (error) => { logger.error('Endpoint background work failed.', error); }
      ));
    };
    const context: ServerRequestContext = {
      request,
      url: new URL(request.url),
      requestId: runtime.requestId,
      startedAt: Date.now(),
      signal: routeContext.signal ?? request.signal,
      runtime,
      locals: { ...(routeContext.locals ?? {}) },
      ...(routeContext.session ? { session: routeContext.session } : {}),
      responseHeaders,
      waitUntil: routeContext.waitUntil ?? fallbackWaitUntil,
      logger,
      trace: routeContext.trace ?? createTrace()
    };
    try {
      const response = await runWithServerContext(context, () => endpoint.handle(context, routeContext));
      if (pendingBackground.length) await Promise.all(pendingBackground);
      return mergeEndpointHeaders(response, responseHeaders);
    } finally {
      if (ownsRuntime) runtime.dispose();
    }
  };
}

export function defineEndpoint<
  TInput = ParsedRequestBody,
  TOutput = unknown,
  TQuery = Readonly<Record<string, string | readonly string[]>>,
  TParams = Readonly<Record<string, unknown>>,
  const TDeps extends readonly DependencyKey[] = readonly [],
  THeaders = Readonly<Record<string, string>>,
  TCookies = Readonly<Record<string, string>>
>(
  contract: EndpointContract<TInput, TOutput, TQuery, TParams, TDeps, THeaders, TCookies>,
  explicitHandler?: (invocation: EndpointInvocation<TInput, TQuery, TParams, TDeps, THeaders, TCookies>) => Awaitable<TOutput | Response>
): DefinedEndpoint {
  const handler = explicitHandler ?? contract.handler;
  if (typeof handler !== 'function') {
    throw new TypeError(`Endpoint '${contract.id}' requires a handler function.`);
  }
  const normalized = normalizeEndpointContract(contract);
  const bodyIsSchema = isEndpointBodySchema(normalized.body);
  const usesPipeline = Boolean(
    bodyIsSchema ||
    isUniversalSchema(normalized.query) ||
    isUniversalSchema(normalized.params) ||
    isUniversalSchema(normalized.headers) ||
    isUniversalSchema(normalized.cookies) ||
    isUniversalSchema(normalized.response) ||
    normalized.guards?.length ||
    normalized.interceptors?.length ||
    normalized.inject?.length ||
    normalized.exceptionFilters?.length
  );

  const queryPipe = isUniversalSchema(normalized.query)
    ? createSchemaPipe(`${normalized.id}.query`, normalized.query)
    : undefined;
  const paramsPipe = isUniversalSchema(normalized.params)
    ? createSchemaPipe(`${normalized.id}.params`, normalized.params)
    : undefined;
  const headersPipe = isUniversalSchema(normalized.headers)
    ? createSchemaPipe(`${normalized.id}.headers`, normalized.headers)
    : undefined;
  const cookiesPipe = isUniversalSchema(normalized.cookies)
    ? createSchemaPipe(`${normalized.id}.cookies`, normalized.cookies)
    : undefined;
  const bodyPipe = bodyIsSchema
    ? createSchemaPipe(`${normalized.id}.body`, normalized.body as UniversalSchema<TInput>)
    : undefined;

  const applyInvalidations = (context: ServerRequestContext, response: Response): Response => {
    if (response.status < 400) {
      if (normalized.invalidateTags?.length) {
        context.runtime.invalidateTags(normalized.invalidateTags);
      }
      if (normalized.invalidateQueries?.length) {
        for (const queryName of normalized.invalidateQueries) {
          context.runtime.invalidateQuery(queryName);
        }
      }
    }
    return response;
  };

  const endpointCore: Pick<DefinedEndpoint, 'handle'> = {
    async handle(context, routeContext = {}) {
      const effectiveMethod = context.request.method === 'HEAD' && normalized.methods.includes('GET') && !normalized.methods.includes('HEAD')
        ? 'GET'
        : context.request.method;
      if (!normalized.methods.includes(effectiveMethod)) {
        return new Response('Method Not Allowed', {
          status: 405,
          headers: { allow: normalized.methods.join(', '), 'content-type': 'text/plain; charset=utf-8' }
        });
      }
      const contentType = context.request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
      const requiresContentTypeCheck = Boolean(normalized.contentTypes?.length) &&
        (Boolean(contentType) || (context.request.body !== null && context.request.method !== 'GET' && context.request.method !== 'HEAD'));
      if (requiresContentTypeCheck && (!contentType || !normalized.contentTypes!.includes(contentType))) {
        return json({ ok: false, error: { code: 'VX_ENDPOINT_CONTENT_TYPE', message: 'Unsupported content type.' } }, { status: 415 });
      }

      const rawParamsRecord = Object.freeze({ ...(routeContext.params ?? {}) }) as Readonly<Record<string, string>>;
      const rawQueryRecord = extractSearchParamsRecord(context.url.searchParams);
      const rawHeadersRecord = extractHeadersRecord(context.request.headers);
      const rawCookiesRecord = extractCookiesRecord(context.request);

      if (!usesPipeline) {
        let input: TInput;
        const legacyBody = normalized.body as LegacyEndpointBodyContract<TInput> | undefined;
        try {
          const parsed = await parseRequestBody(context.request, legacyBody);
          input = legacyBody?.codec ? legacyBody.codec.parse(parsed.value) : (parsed as TInput);
        } catch (error) {
          if (error instanceof RangeError || error instanceof TypeError || error instanceof SyntaxError) {
            return json({ ok: false, error: { code: 'VX_ENDPOINT_INPUT', message: error.message } }, { status: 400 });
          }
          throw error;
        }
        const output = await handler({
          context,
          request: context.request,
          locals: context.locals,
          input,
          body: input,
          query: rawQueryRecord as unknown as TQuery,
          params: rawParamsRecord as unknown as TParams,
          headers: rawHeadersRecord as unknown as THeaders,
          cookies: rawCookiesRecord as unknown as TCookies,
          deps: Object.freeze([]) as unknown as ResolveDependencies<TDeps>
        });
        if (output instanceof Response) return applyInvalidations(context, output);
        const serialized = normalized.output?.serialize ? normalized.output.serialize(output) : output;
        return applyInvalidations(context, json(serialized, normalized.status ? { status: normalized.status } : {}));
      }

      const activeContainer = normalized.container ?? optionalServiceContainer();
      return executeServerPipeline({
        context,
        params: rawParamsRecord,
        ...(activeContainer ? { container: activeContainer } : {}),
        guards: normalized.guards ?? [],
        interceptors: normalized.interceptors ?? [],
        exceptionFilters: normalized.exceptionFilters ?? [],
        handler: async () => {
          const query = queryPipe
            ? await queryPipe.transform(rawQueryRecord, { context, source: 'query' })
            : (rawQueryRecord as unknown as TQuery);
          const params = paramsPipe
            ? await paramsPipe.transform(rawParamsRecord, { context, source: 'params' })
            : (rawParamsRecord as unknown as TParams);
          const headers = headersPipe
            ? await headersPipe.transform(rawHeadersRecord, { context, source: 'headers' })
            : (rawHeadersRecord as unknown as THeaders);
          const cookies = cookiesPipe
            ? await cookiesPipe.transform(rawCookiesRecord, { context, source: 'cookies' })
            : (rawCookiesRecord as unknown as TCookies);

          let rawBodyValue: unknown = undefined;
          const legacyBody = !bodyIsSchema ? (normalized.body as LegacyEndpointBodyContract<TInput> | undefined) : undefined;
          const bodyLimits = normalized.bodyLimits ?? legacyBody;
          if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
            try {
              const parsed = await parseRequestBody(context.request, bodyLimits);
              rawBodyValue = bodyPipe ? parsed.value : (legacyBody?.codec ? legacyBody.codec.parse(parsed.value) : parsed.value);
            } catch (error) {
              throw badRequestProblem(error instanceof Error ? error.message : 'Invalid request body.');
            }
          }
          const input = bodyPipe
            ? await bodyPipe.transform(rawBodyValue, { context, source: 'body' })
            : (rawBodyValue as TInput);

          const deps = normalized.inject?.length
            ? await Promise.all(
                normalized.inject.map((dep) => {
                  if (!activeContainer) {
                    throw new Error(`Endpoint '${normalized.id}' requires a VX ServiceContainer to inject dependencies.`);
                  }
                  return activeContainer.resolve(dep, context);
                })
              )
            : [];

          const output = await handler({
            context,
            request: context.request,
            locals: context.locals,
            input,
            body: input,
            query,
            params,
            headers,
            cookies,
            deps: Object.freeze(deps) as ResolveDependencies<TDeps>
          });
          if (output instanceof Response) return applyInvalidations(context, output);
          const validated = isUniversalSchema(normalized.response)
            ? await validateWithSchema(normalized.response, output, { source: 'response' })
            : (normalized.output?.serialize ? normalized.output.serialize(output) : output);
          return applyInvalidations(context, json(validated, { status: normalized.status ?? 200 }));
        }
      });
    }
  };

  const routeHandler = createRouteEndpointHandler(endpointCore);

  return Object.freeze({
    kind: 'vx.server.endpoint',
    contract: normalized as EndpointContract<unknown, unknown, unknown, unknown, readonly DependencyKey[], unknown, unknown>,
    handle: endpointCore.handle,
    toRouteHandler: () => routeHandler,
    GET: routeHandler,
    POST: routeHandler,
    PUT: routeHandler,
    PATCH: routeHandler,
    DELETE: routeHandler,
    HEAD: routeHandler,
    OPTIONS: routeHandler
  });
}

function isEndpointBodySchema(body: unknown): body is UniversalSchema<unknown> {
  if (!body || typeof body !== 'object') return false;
  if ('codec' in body || 'maxBytes' in body || 'allowedTypes' in body) return false;
  return isUniversalSchema(body);
}

function normalizeEndpointContract<
  TInput,
  TOutput,
  TQuery,
  TParams,
  TDeps extends readonly DependencyKey[],
  THeaders,
  TCookies
>(contract: EndpointContract<TInput, TOutput, TQuery, TParams, TDeps, THeaders, TCookies>): EndpointContract<TInput, TOutput, TQuery, TParams, TDeps, THeaders, TCookies> {
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(contract.id)) throw new TypeError('Endpoint contracts require a stable id.');
  const methods = [...new Set(contract.methods.map((method) => method.toUpperCase()))];
  if (!methods.length || methods.some((method) => !/^[A-Z]+$/.test(method))) throw new TypeError('Endpoint contracts require valid HTTP methods.');
  return Object.freeze({
    ...contract,
    methods: Object.freeze(methods),
    ...(contract.contentTypes ? { contentTypes: Object.freeze(contract.contentTypes.map((value) => value.toLowerCase())) } : {})
  });
}

function mergeEndpointHeaders(response: Response, additional: Headers): Response {
  if (![...additional].length) return response;
  const headers = new Headers(response.headers);
  additional.forEach((value, name) => headers.set(name, value));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function createEndpointRequestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `vx-endpoint-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

