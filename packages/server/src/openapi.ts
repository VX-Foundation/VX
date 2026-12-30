import type { DefinedEndpoint } from './endpoints.js';
import { compileServerModules, type CompiledControllerRoute, type CompiledModuleGraph, type ServerModule } from './modules.js';
import type { OpenApiHandlerOptions } from './openapi-ui.js';
import { extractJsonSchema, isUniversalSchema, type JsonSchemaObject, type UniversalSchema } from './schema.js';

export * from './openapi-ui.js';

export interface OpenApiServerEntry {
  readonly url: string;
  readonly description?: string;
}

export interface OpenApiTagObject {
  readonly name: string;
  readonly description?: string;
}

export interface OpenApiContactObject {
  readonly name?: string;
  readonly url?: string;
  readonly email?: string;
}

export interface OpenApiLicenseObject {
  readonly name: string;
  readonly url?: string;
}

export interface OpenApiSecurityScheme {
  readonly type: 'http' | 'apiKey' | 'oauth2' | 'openIdConnect';
  readonly scheme?: string;
  readonly bearerFormat?: string;
  readonly name?: string;
  readonly in?: 'header' | 'query' | 'cookie';
  readonly description?: string;
}

export interface OpenApiRuntimeEndpointDescriptor {
  readonly id: string;
  readonly path: string;
  readonly methods: readonly string[];
  readonly load?: () => Promise<Record<string, unknown>>;
}

export interface OpenApiGeneratorOptions {
  readonly title: string;
  readonly version: string;
  readonly description?: string;
  readonly termsOfService?: string;
  readonly contact?: OpenApiContactObject;
  readonly license?: OpenApiLicenseObject;
  readonly basePath?: string;
  readonly servers?: readonly OpenApiServerEntry[];
  readonly tags?: readonly OpenApiTagObject[];
  readonly securitySchemes?: Readonly<Record<string, OpenApiSecurityScheme>>;
  readonly security?: ReadonlyArray<Readonly<Record<string, readonly string[]>>>;
  /** Optional `defineEndpoint` contracts to include alongside modular controller routes. */
  readonly endpoints?: readonly DefinedEndpoint[];
  /** Optional file-system endpoint descriptors discovered by the VX router scanner. */
  readonly runtimeEndpoints?: readonly OpenApiRuntimeEndpointDescriptor[];
}

export interface OpenApiDocument {
  readonly openapi: '3.1.0';
  readonly info: {
    readonly title: string;
    readonly version: string;
    readonly description?: string;
    readonly termsOfService?: string;
    readonly contact?: OpenApiContactObject;
    readonly license?: OpenApiLicenseObject;
  };
  readonly servers?: readonly OpenApiServerEntry[];
  readonly tags?: readonly OpenApiTagObject[];
  readonly security?: ReadonlyArray<Readonly<Record<string, readonly string[]>>>;
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly components: {
    readonly schemas: Readonly<Record<string, JsonSchemaObject>>;
    readonly securitySchemes?: Readonly<Record<string, OpenApiSecurityScheme>>;
  };
}

/**
  * Declarative VX helper for defining OpenAPI 3.1 configuration contracts.
  */
export function defineOpenApiConfig<TConfig extends Partial<OpenApiHandlerOptions>>(
  config: TConfig
): Readonly<TConfig> {
  return Object.freeze({ ...config });
}

export function generateOpenApiDocument(
  moduleOrGraph?: ServerModule | CompiledModuleGraph | { readonly moduleGraph?: CompiledModuleGraph },
  options: OpenApiGeneratorOptions = { title: 'VX Server API', version: '1.0.0' }
): OpenApiDocument {
  let graph: CompiledModuleGraph | undefined;
  if (moduleOrGraph) {
    if ('kind' in moduleOrGraph && moduleOrGraph.kind === 'vx.server.module') {
      graph = compileServerModules(moduleOrGraph, options.basePath ? { basePath: options.basePath } : {});
    } else if ('moduleGraph' in moduleOrGraph && moduleOrGraph.moduleGraph) {
      graph = moduleOrGraph.moduleGraph;
    } else if ('routes' in moduleOrGraph && Array.isArray(moduleOrGraph.routes)) {
      graph = moduleOrGraph as CompiledModuleGraph;
    }
  }

  // The paths and the methods of the document are keys taken from the routes. An object made with
  // `{}` inherits from the object every other object inherits from, and a key named `__proto__`
  // reaches it: these two kinds of object inherit from nothing, so every key is just a key.
  const paths: Record<string, Record<string, unknown>> = Object.create(null) as Record<string, Record<string, unknown>>;
  const pathItemOf = (openApiPath: string): Record<string, unknown> => (paths[openApiPath] ??= Object.create(null) as Record<string, unknown>);
  const defaultSecuritySchemes: Record<string, OpenApiSecurityScheme> = {
    bearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT'
    },
    apiKeyAuth: {
      type: 'apiKey',
      in: 'header',
      name: 'x-api-key'
    },
    ...(options.securitySchemes ?? {})
  };

  const problemDetailsSchema: JsonSchemaObject = {
    type: 'object',
    required: ['type', 'title', 'status'],
    properties: {
      type: { type: 'string' },
      title: { type: 'string' },
      status: { type: 'integer' },
      code: { type: 'string' },
      detail: { type: 'string' },
      instance: { type: 'string' },
      requestId: { type: 'string' },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          required: ['path', 'message'],
          properties: {
            path: { type: 'string' },
            message: { type: 'string' },
            code: { type: 'string' }
          }
        }
      }
    }
  };

  const componentSchemas: Record<string, JsonSchemaObject> = {
    ProblemDetails: problemDetailsSchema
  };

  const resolveSchemaOrRef = (schema: UniversalSchema<unknown>): JsonSchemaObject => {
    const extracted = extractJsonSchema(schema);
    const rawName = (typeof extracted['$id'] === 'string' && extracted['$id'].trim())
      || (typeof extracted['title'] === 'string' && extracted['title'].trim())
      || undefined;
    if (rawName && /^[A-Za-z0-9._-]+$/.test(rawName)) {
      const cleaned: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(extracted)) {
        if (k !== '$id') cleaned[k] = v;
      }
      componentSchemas[rawName] = Object.freeze(cleaned);
      return Object.freeze({ $ref: `#/components/schemas/${rawName}` });
    }
    return extracted;
  };

  for (const compiledRoute of graph?.routes ?? []) {
    const openApiPath = toOpenApiPath(compiledRoute.pattern);
    const pathItem = pathItemOf(openApiPath);
    const methodKey = compiledRoute.method.toLowerCase();
    pathItem[methodKey] = buildOperationObject(compiledRoute, resolveSchemaOrRef);
  }

  for (const endpoint of options.endpoints ?? []) {
    const { contract } = endpoint;
    const rawPath = contract.path ?? `/${contract.id.replace(/\./g, '/')}`;
    const openApiPath = toOpenApiPath(rawPath.startsWith('/') ? rawPath : `/${rawPath}`);
    const pathItem = pathItemOf(openApiPath);
    for (const method of contract.methods) {
      const methodKey = method.toLowerCase();
      pathItem[methodKey] = buildEndpointOperationObject(endpoint, openApiPath, method.toUpperCase(), resolveSchemaOrRef);
    }
  }

  for (const runtimeEndpoint of options.runtimeEndpoints ?? []) {
    const rawPath = runtimeEndpoint.path.startsWith('/') ? runtimeEndpoint.path : `/${runtimeEndpoint.path}`;
    const openApiPath = toOpenApiPath(rawPath);
    const pathItem = pathItemOf(openApiPath);
    const parameters = buildParametersList(rawPath, undefined, undefined, undefined, undefined);
    for (const method of runtimeEndpoint.methods) {
      const methodKey = method.toLowerCase();
      if (pathItem[methodKey]) continue;
      pathItem[methodKey] = {
        operationId: runtimeEndpoint.methods.length > 1 ? `${runtimeEndpoint.id}.${methodKey}` : runtimeEndpoint.id,
        tags: ['endpoints'],
        ...(parameters.length > 0 ? { parameters } : {}),
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: { type: 'object', additionalProperties: true }
              }
            }
          },
          default: {
            description: 'RFC 9457 Problem Details Error',
            content: {
              'application/problem+json': {
                schema: { $ref: '#/components/schemas/ProblemDetails' }
              }
            }
          }
        }
      };
    }
  }

  return Object.freeze({
    openapi: '3.1.0',
    info: Object.freeze({
      title: options.title,
      version: options.version,
      ...(options.description ? { description: options.description } : {}),
      ...(options.termsOfService ? { termsOfService: options.termsOfService } : {}),
      ...(options.contact ? { contact: options.contact } : {}),
      ...(options.license ? { license: options.license } : {})
    }),
    ...(options.servers?.length ? { servers: Object.freeze([...options.servers]) } : {}),
    ...(options.tags?.length ? { tags: Object.freeze([...options.tags]) } : {}),
    ...(options.security?.length ? { security: Object.freeze([...options.security]) } : {}),
    paths: Object.freeze(paths),
    components: Object.freeze({
      schemas: Object.freeze(componentSchemas),
      securitySchemes: Object.freeze(defaultSecuritySchemes)
    })
  });
}

function buildOperationObject(
  compiled: CompiledControllerRoute,
  resolveSchemaOrRef: (schema: UniversalSchema<unknown>) => JsonSchemaObject
): Record<string, unknown> {
  const { controller, route } = compiled;
  const tags = route.tags?.length ? [...route.tags] : [...controller.tags];
  const parameters = buildParametersList(compiled.pattern, route.params, route.query, route.headers, route.cookies);
  const statusCode = String(route.status ?? (route.method === 'POST' ? 201 : 200));
  const responseSchema = isUniversalSchema(route.response)
    ? resolveSchemaOrRef(route.response)
    : { type: 'object', additionalProperties: true };

  const responses: Record<string, unknown> = {
    [statusCode]: {
      description: statusCode === '201' ? 'Created' : statusCode === '204' ? 'No Content' : 'OK',
      ...(statusCode !== '204'
        ? {
            content: {
              'application/json': {
                schema: responseSchema
              }
            }
          }
        : {})
    },
    default: {
      description: 'RFC 9457 Problem Details Error',
      content: {
        'application/problem+json': {
          schema: { $ref: '#/components/schemas/ProblemDetails' }
        }
      }
    }
  };

  if (route.responses) {
    for (const [code, spec] of Object.entries(route.responses)) {
      const contentType = spec.contentType ?? 'application/json';
      responses[String(code)] = {
        description: spec.description ?? (code === '201' ? 'Created' : 'Response'),
        ...(spec.schema && isUniversalSchema(spec.schema)
          ? {
              content: {
                [contentType]: {
                  schema: resolveSchemaOrRef(spec.schema)
                }
              }
            }
          : contentType === 'text/event-stream'
            ? {
                content: {
                  'text/event-stream': {
                    schema: { type: 'string' }
                  }
                }
              }
            : {})
      };
    }
  }

  const operation: Record<string, unknown> = {
    operationId: compiled.id,
    tags,
    ...(route.summary ? { summary: route.summary } : {}),
    ...(route.description ? { description: route.description } : {}),
    ...(route.deprecated ? { deprecated: true } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
    responses
  };

  if (route.method !== 'GET' && route.method !== 'HEAD' && isUniversalSchema(route.body)) {
    operation['requestBody'] = {
      required: true,
      content: {
        'application/json': {
          schema: resolveSchemaOrRef(route.body)
        }
      }
    };
  }

  if (route.security?.length) {
    operation['security'] = route.security.map((scheme) => ({ [scheme]: [] }));
  }

  return operation;
}

function buildEndpointOperationObject(
  endpoint: DefinedEndpoint,
  openApiPath: string,
  method: string,
  resolveSchemaOrRef: (schema: UniversalSchema<unknown>) => JsonSchemaObject
): Record<string, unknown> {
  const { contract } = endpoint;
  const parameters = buildParametersList(
    contract.path ?? openApiPath,
    contract.params,
    contract.query,
    contract.headers,
    contract.cookies
  );
  const statusCode = String(contract.status ?? 200);
  const responseSchema = isUniversalSchema(contract.response)
    ? resolveSchemaOrRef(contract.response)
    : { type: 'object', additionalProperties: true };

  const responses: Record<string, unknown> = {
    [statusCode]: {
      description: statusCode === '201' ? 'Created' : 'OK',
      content: {
        'application/json': {
          schema: responseSchema
        }
      }
    },
    default: {
      description: 'RFC 9457 Problem Details Error',
      content: {
        'application/problem+json': {
          schema: { $ref: '#/components/schemas/ProblemDetails' }
        }
      }
    }
  };

  if (contract.responses) {
    for (const [code, spec] of Object.entries(contract.responses)) {
      const contentType = spec.contentType ?? 'application/json';
      responses[String(code)] = {
        description: spec.description ?? 'Response',
        ...(spec.schema && isUniversalSchema(spec.schema)
          ? {
              content: {
                [contentType]: {
                  schema: resolveSchemaOrRef(spec.schema)
                }
              }
            }
          : {})
      };
    }
  }

  const operation: Record<string, unknown> = {
    operationId: contract.methods.length > 1 ? `${contract.id}.${method.toLowerCase()}` : contract.id,
    ...(contract.tags?.length ? { tags: [...contract.tags] } : {}),
    ...(contract.summary ? { summary: contract.summary } : {}),
    ...(contract.description ? { description: contract.description } : {}),
    ...(contract.deprecated ? { deprecated: true } : {}),
    ...(parameters.length > 0 ? { parameters } : {}),
    responses
  };

  if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    contract.body &&
    typeof contract.body === 'object' &&
    !('codec' in contract.body) &&
    !('maxBytes' in contract.body) &&
    isUniversalSchema(contract.body)
  ) {
    operation['requestBody'] = {
      required: true,
      content: {
        'application/json': {
          schema: resolveSchemaOrRef(contract.body)
        }
      }
    };
  }

  if (contract.security?.length) {
    operation['security'] = contract.security.map((scheme) => ({ [scheme]: [] }));
  }

  return operation;
}

function buildParametersList(
  pattern: string,
  paramsSchema: unknown,
  querySchema: unknown,
  headersSchema?: unknown,
  cookiesSchema?: unknown
): Record<string, unknown>[] {
  const parameters: Record<string, unknown>[] = [];
  const pathParams = extractPathParameters(pattern);
  const paramsJsonSchema = isUniversalSchema(paramsSchema) ? extractJsonSchema(paramsSchema) : undefined;
  const paramProperties = (paramsJsonSchema?.['properties'] as Record<string, JsonSchemaObject> | undefined) ?? {};

  for (const paramInfo of pathParams) {
    const inferredSchema: JsonSchemaObject =
      paramProperties[paramInfo.name] ??
      (paramInfo.constraint === 'int'
        ? { type: 'integer' }
        : paramInfo.constraint === 'uuid'
          ? { type: 'string', format: 'uuid' }
          : { type: 'string' });
    parameters.push({
      name: paramInfo.name,
      in: 'path',
      required: true,
      schema: inferredSchema
    });
  }

  const appendObjectSchemaParams = (schema: unknown, location: 'query' | 'header' | 'cookie') => {
    if (!isUniversalSchema(schema)) return;
    const extracted = extractJsonSchema(schema);
    const props = (extracted['properties'] as Record<string, JsonSchemaObject> | undefined) ?? {};
    const requiredSet = new Set<string>((extracted['required'] as readonly string[] | undefined) ?? []);
    for (const [paramName, propSchema] of Object.entries(props)) {
      parameters.push({
        name: paramName,
        in: location,
        required: requiredSet.has(paramName),
        schema: propSchema
      });
    }
  };

  appendObjectSchemaParams(querySchema, 'query');
  appendObjectSchemaParams(headersSchema, 'header');
  appendObjectSchemaParams(cookiesSchema, 'cookie');
  return parameters;
}

function toOpenApiPath(pattern: string): string {
  return pattern
    .replace(/\[\[\.\.\.([A-Za-z0-9_]+)\]\]/g, '{$1}')
    .replace(/\[\.\.\.([A-Za-z0-9_]+)\]/g, '{$1}')
    .replace(/\[([A-Za-z0-9_]+)(?::[A-Za-z0-9_]+)?\]/g, '{$1}')
    .replace(/\*([A-Za-z0-9_]+)\??/g, '{$1}')
    .replace(/:([A-Za-z0-9_]+)(?:\((?:int|uuid|slug)\))?[*?]?/g, '{$1}');
}

function extractPathParameters(pattern: string): Array<{ readonly name: string; readonly constraint?: string }> {
  const params: Array<{ readonly name: string; readonly constraint?: string }> = [];
  const seen = new Set<string>();
  const add = (name: string, constraint?: string) => {
    if (!name || seen.has(name)) return;
    seen.add(name);
    params.push(constraint ? { name, constraint } : { name });
  };
  for (const seg of pattern.split('/')) {
    if (!seg) continue;
    const colonMatch = /^:([A-Za-z0-9_]+)(?:\((int|uuid|slug)\))?[*?]?$/.exec(seg);
    if (colonMatch) {
      add(colonMatch[1]!, colonMatch[2]);
      continue;
    }
    const bracketMatch = /^\[(?:\[?\.\.\.)?([A-Za-z0-9_]+)(?::(int|uuid|slug))?\]?\]$/.exec(seg);
    if (bracketMatch) {
      add(bracketMatch[1]!, bracketMatch[2]);
      continue;
    }
    const starMatch = /^\*([A-Za-z0-9_]+)\??$/.exec(seg);
    if (starMatch) {
      add(starMatch[1]!);
      continue;
    }
    const braceMatch = /^\{([A-Za-z0-9_]+)\}$/.exec(seg);
    if (braceMatch) {
      add(braceMatch[1]!);
    }
  }
  return params;
}

