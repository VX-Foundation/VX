import {
  authorizeServerRequest,
  evaluateTenantResolution,
  resolveRequestPrincipal,
  type AuthorizationPolicy,
  type ServerTenantContext,
  type TenantResolutionOptions
} from './authorization.js';
import type { DependencyKey, ResolveDependencies, ServiceContainer } from './container.js';
import {
  badRequestProblem,
  forbiddenProblem,
  toProblemResponse,
  unauthorizedProblem,
  unprocessableProblem,
  type ExceptionFilter,
  type ProblemFieldIssue
} from './problem.js';
import type { Awaitable, ServerPrincipal, ServerRequestContext } from './types.js';

export interface GuardInvocation<TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly context: ServerRequestContext;
  readonly params: Readonly<Record<string, unknown>>;
  readonly deps: ResolveDependencies<TDeps>;
}

export interface ServerGuard<TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly kind: 'vx.server.guard';
  readonly id: string;
  readonly inject: TDeps;
  canActivate(invocation: GuardInvocation<TDeps>): Awaitable<boolean | Response>;
}

export interface DefineGuardOptions<TDeps extends readonly DependencyKey[] = readonly []> {
  readonly id: string;
  readonly inject?: TDeps;
  readonly policy?: AuthorizationPolicy;
  readonly canActivate?: (invocation: GuardInvocation<TDeps>) => Awaitable<boolean | Response>;
}

export function defineGuard<const TDeps extends readonly DependencyKey[] = readonly []>(
  options: DefineGuardOptions<TDeps>
): ServerGuard<TDeps> {
  const id = normalizePipelineId(options.id, 'guard');
  const inject = Object.freeze([...(options.inject ?? [])]) as unknown as TDeps;
  if (!options.policy && !options.canActivate) {
    throw new TypeError(`Guard '${id}' requires either 'policy' or 'canActivate'.`);
  }
  return Object.freeze({
    kind: 'vx.server.guard',
    id,
    inject,
    async canActivate(invocation: GuardInvocation<TDeps>) {
      if (options.policy) {
        const allowed = await authorizeServerRequest(invocation.context, options.policy);
        if (!allowed) {
          throw resolveRequestPrincipal(invocation.context)
            ? forbiddenProblem(`Guard '${id}' denied access.`)
            : unauthorizedProblem(`Guard '${id}' requires authentication.`);
        }
      }
      if (options.canActivate) return options.canActivate(invocation);
      return true;
    }
  });
}

export interface PermissionPolicyDefinition {
  readonly id: string;
  readonly check: (principal: ServerPrincipal, context: ServerRequestContext) => Awaitable<boolean>;
}

export function definePermissionPolicy(
  id: string,
  check: (principal: ServerPrincipal, context: ServerRequestContext) => Awaitable<boolean>
): PermissionPolicyDefinition {
  return Object.freeze({
    id: normalizePipelineId(id, 'policy'),
    check
  });
}

export function createPolicyGuard(policy: AuthorizationPolicy | PermissionPolicyDefinition, id?: string): ServerGuard {
  if ('check' in policy && typeof policy.check === 'function') {
    return defineGuard({
      id: id ?? `vx.guard.policy.${policy.id}`,
      policy: {
        authenticated: true,
        predicate: (principal, context) => policy.check(principal, context)
      }
    });
  }
  return defineGuard({
    id: id ?? 'vx.guard.policy',
    policy: policy as AuthorizationPolicy
  });
}

export function createRequireRolesGuard(roles: readonly string[], mode: 'all' | 'any' = 'all'): ServerGuard {
  return defineGuard({
    id: `vx.guard.roles.${roles.join('_') || 'none'}`,
    policy: {
      authenticated: true,
      roles,
      mode
    }
  });
}

export function createRequirePermissionsGuard(permissions: readonly string[], mode: 'all' | 'any' = 'all'): ServerGuard {
  return defineGuard({
    id: `vx.guard.permissions.${permissions.join('_') || 'none'}`,
    policy: {
      authenticated: true,
      permissions,
      mode
    }
  });
}

export interface TenantGuardOptions extends TenantResolutionOptions {
  readonly id?: string;
  /** Optional allowlist or async validator for resolved tenant IDs. */
  readonly validateTenant?: (tenant: ServerTenantContext, context: ServerRequestContext) => Awaitable<boolean | Readonly<Record<string, unknown>>>;
}

/**
 * Sovereign VX Multi-Tenant Guard that resolves the active tenant, prevents cross-tenant
 * spoofing between JWT claims and request headers/params, and binds the tenant to the
 * request execution context (`context.locals.tenant` and `context.locals.tenantId`).
 */
export function createTenantGuard(options: TenantGuardOptions = {}): ServerGuard {
  return defineGuard({
    id: options.id ?? 'vx.guard.tenant',
    async canActivate({ context, params }) {
      const outcome = await evaluateTenantResolution(context, params, options);
      if (outcome.status === 'mismatch') {
        throw forbiddenProblem(outcome.message ?? 'Cross-tenant access denied.', 'VX_TENANT_MISMATCH');
      }
      if (outcome.status === 'invalid') {
        throw badRequestProblem(outcome.message ?? 'Invalid tenant identifier.', undefined, 'VX_TENANT_INVALID');
      }
      if (outcome.status === 'missing' || !outcome.tenant) {
        throw badRequestProblem(outcome.message ?? 'Missing required tenant context.', undefined, 'VX_TENANT_REQUIRED');
      }

      let tenant = outcome.tenant;
      if (options.validateTenant) {
        const validation = await options.validateTenant(tenant, context);
        if (!validation) {
          throw forbiddenProblem(`Tenant '${tenant.id}' is not authorized or active.`, 'VX_TENANT_FORBIDDEN');
        }
        if (typeof validation === 'object') {
          tenant = Object.freeze({ ...tenant, metadata: Object.freeze({ ...validation }) });
        }
      }

      context.locals['tenant'] = tenant;
      context.locals['tenantId'] = tenant.id;
      return true;
    }
  });
}

export interface InterceptorInvocation<TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly context: ServerRequestContext;
  readonly params: Readonly<Record<string, unknown>>;
  readonly deps: ResolveDependencies<TDeps>;
}

export interface ServerInterceptor<TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly kind: 'vx.server.interceptor';
  readonly id: string;
  readonly inject: TDeps;
  intercept(invocation: InterceptorInvocation<TDeps>, next: () => Promise<Response>): Awaitable<Response>;
}

export function defineInterceptor<const TDeps extends readonly DependencyKey[] = readonly []>(
  options: {
    readonly id: string;
    readonly inject?: TDeps;
    readonly intercept: (invocation: InterceptorInvocation<TDeps>, next: () => Promise<Response>) => Awaitable<Response>;
  }
): ServerInterceptor<TDeps> {
  const id = normalizePipelineId(options.id, 'interceptor');
  const inject = Object.freeze([...(options.inject ?? [])]) as unknown as TDeps;
  return Object.freeze({
    kind: 'vx.server.interceptor',
    id,
    inject,
    intercept: options.intercept
  });
}

import {
  isUniversalSchema,
  validateWithSchema,
  type UniversalSchema,
  type ValidationPipeOptions
} from './schema.js';

export interface PipeContext {
  readonly context: ServerRequestContext;
  readonly source: 'body' | 'query' | 'params' | 'headers' | 'cookies';
}

export interface ServerPipe<TInput = unknown, TOutput = unknown> {
  readonly kind: 'vx.server.pipe';
  readonly id: string;
  transform(value: TInput, pipeContext: PipeContext): Awaitable<TOutput>;
}

export type SchemaLike<TOutput = unknown> =
  | UniversalSchema<TOutput>
  | {
      parse?(value: unknown): TOutput;
      parseAsync?(
        value: unknown,
        context?: unknown
      ): Promise<{
        success: boolean;
        value?: TOutput;
        issues?: readonly { path: string; message: string; code?: string }[];
      }>;
    };

export interface DefinePipeOptions<TInput = unknown, TOutput = unknown> {
  readonly id: string;
  readonly transform: (value: TInput, context: PipeContext) => Awaitable<TOutput>;
}

export function definePipe<TInput = unknown, TOutput = unknown>(
  options: DefinePipeOptions<TInput, TOutput>
): ServerPipe<TInput, TOutput>;
export function definePipe<TInput = unknown, TOutput = unknown>(
  id: string,
  transform: (value: TInput, context: PipeContext) => Awaitable<TOutput>
): ServerPipe<TInput, TOutput>;
export function definePipe<TInput = unknown, TOutput = unknown>(
  idOrOptions: string | DefinePipeOptions<TInput, TOutput>,
  maybeTransform?: (value: TInput, context: PipeContext) => Awaitable<TOutput>
): ServerPipe<TInput, TOutput> {
  const id = typeof idOrOptions === 'string' ? idOrOptions : idOrOptions.id;
  const transform = typeof idOrOptions === 'string' ? maybeTransform! : idOrOptions.transform;
  return Object.freeze({
    kind: 'vx.server.pipe',
    id: normalizePipelineId(id, 'pipe'),
    transform
  });
}

export interface CreateSchemaPipeOptions<TOutput> extends ValidationPipeOptions {
  readonly id: string;
  readonly schema?: SchemaLike<TOutput>;
  parse?(value: unknown): TOutput;
  parseAsync?(
    value: unknown,
    context?: unknown
  ): Promise<{
    success: boolean;
    value?: TOutput;
    issues?: readonly { path: string; message: string; code?: string }[];
  }>;
}

export function createSchemaPipe<TOutput>(options: CreateSchemaPipeOptions<TOutput>): ServerPipe<unknown, TOutput>;
export function createSchemaPipe<TOutput>(
  id: string,
  schema: SchemaLike<TOutput>,
  validationOptions?: ValidationPipeOptions
): ServerPipe<unknown, TOutput>;
export function createSchemaPipe<TOutput>(
  idOrOptions: string | CreateSchemaPipeOptions<TOutput>,
  maybeSchema?: SchemaLike<TOutput>,
  maybeValidationOptions?: ValidationPipeOptions
): ServerPipe<unknown, TOutput> {
  const id = typeof idOrOptions === 'string' ? idOrOptions : idOrOptions.id;
  const schema: SchemaLike<TOutput> = typeof idOrOptions === 'string'
    ? maybeSchema!
    : (idOrOptions.schema ?? idOrOptions);
  const validationOptions: ValidationPipeOptions = typeof idOrOptions === 'string'
    ? (maybeValidationOptions ?? {})
    : idOrOptions;
  return definePipe(id, async (value, pipeContext) => {
    if (isUniversalSchema(schema)) {
      return validateWithSchema(schema as UniversalSchema<TOutput>, value, {
        ...validationOptions,
        transform:
          validationOptions.transform ??
          (pipeContext.source === 'query' ||
            pipeContext.source === 'params' ||
            pipeContext.source === 'headers' ||
            pipeContext.source === 'cookies'),
        source: pipeContext.source
      });
    }

    const legacySchema = schema as {
      parseAsync?: (
        v: unknown,
        ctx?: unknown
      ) => Promise<{
        success: boolean;
        value?: TOutput;
        issues?: readonly { path: string; message: string; code?: string }[];
      }>;
    };
    if (typeof legacySchema.parseAsync === 'function' && !('safeParseAsync' in (schema as object))) {
      const result = await legacySchema.parseAsync(value, {
        phase: 'server',
        root: value,
        signal: pipeContext.context.signal
      });
      if (!result.success) {
        const issues: ProblemFieldIssue[] = (result.issues ?? []).map((issue) => ({
          path: issue.path,
          message: issue.message,
          ...(issue.code ? { code: issue.code } : {})
        }));
        throw unprocessableProblem(`Invalid request ${pipeContext.source}.`, issues);
      }
      return result.value as TOutput;
    }

    throw new TypeError(`Schema pipe '${id}' requires a valid Zod, Standard Schema, JSON Schema/TypeBox, or DTO schema.`);
  });
}

export function createValidationPipe<TOutput>(
  schema: UniversalSchema<TOutput>,
  options: ValidationPipeOptions & { readonly id?: string } = {}
): ServerPipe<unknown, TOutput> {
  return createSchemaPipe(options.id ?? 'vx.validation.pipe', schema, options);
}

export interface ExecutePipelineOptions {
  readonly context: ServerRequestContext;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly container?: ServiceContainer;
  readonly guards?: readonly ServerGuard<readonly DependencyKey[]>[];
  readonly interceptors?: readonly ServerInterceptor<readonly DependencyKey[]>[];
  readonly exceptionFilters?: readonly ExceptionFilter[];
  readonly handler: () => Awaitable<Response>;
}

export async function executeServerPipeline(options: ExecutePipelineOptions): Promise<Response> {
  const params = Object.freeze({ ...(options.params ?? {}) });
  const guards = options.guards ?? [];
  const interceptors = options.interceptors ?? [];
  const filters = options.exceptionFilters ?? [];

  try {
    for (const guard of guards) {
      const deps = await resolvePipelineDependencies(options.container, guard.inject, options.context);
      const outcome = await guard.canActivate({ context: options.context, params, deps });
      if (outcome instanceof Response) return outcome;
      if (!outcome) {
        throw forbiddenProblem(`Guard '${guard.id}' denied access.`);
      }
    }

    let cursor = -1;
    const dispatch = async (index: number): Promise<Response> => {
      if (index <= cursor) throw new Error('VX server interceptor called next() more than once.');
      cursor = index;
      const interceptor = interceptors[index];
      if (!interceptor) return await options.handler();
      const deps = await resolvePipelineDependencies(options.container, interceptor.inject, options.context);
      return await interceptor.intercept({ context: options.context, params, deps }, () => dispatch(index + 1));
    };

    return await dispatch(0);
  } catch (error) {
    for (const filter of filters) {
      const handled = await filter({ error, context: options.context });
      if (handled instanceof Response) return handled;
      if (handled) {
        const { problemResponse } = await import('./problem.js');
        return problemResponse(handled);
      }
    }
    return toProblemResponse(error, options.context);
  }
}

async function resolvePipelineDependencies<TDeps extends readonly DependencyKey[]>(
  container: ServiceContainer | undefined,
  inject: TDeps,
  context: ServerRequestContext
): Promise<ResolveDependencies<TDeps>> {
  if (inject.length === 0) return Object.freeze([]) as unknown as ResolveDependencies<TDeps>;
  if (!container) {
    throw new Error('Cannot inject dependencies into guard or interceptor without an active VX ServiceContainer.');
  }
  const resolved = await Promise.all(inject.map((dep) => container.resolve(dep, context)));
  return Object.freeze(resolved) as unknown as ResolveDependencies<TDeps>;
}

function normalizePipelineId(id: string, kind: string): string {
  const trimmed = id.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(trimmed)) {
    throw new TypeError(`Invalid VX ${kind} id '${id}'.`);
  }
  return trimmed;
}
