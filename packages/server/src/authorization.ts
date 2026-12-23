import type { Awaitable, ServerMiddleware, ServerPrincipal, ServerRequestContext } from './types.js';

export interface AuthorizationPolicy {
  authenticated?: boolean;
  roles?: readonly string[];
  permissions?: readonly string[];
  mode?: 'all' | 'any';
  predicate?: (principal: ServerPrincipal, context: ServerRequestContext) => boolean | Promise<boolean>;
}

export interface ServerTenantContext {
  readonly id: string;
  readonly source: 'principal' | 'header' | 'param' | 'subdomain' | 'custom';
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface TenantResolutionOptions {
  /** Header name inspected for tenant ID. Defaults to `'x-tenant-id'`. */
  readonly headerName?: string;
  /** Route parameter name inspected for tenant ID. Defaults to `'tenantId'`. */
  readonly paramName?: string;
  /** Claim key inside `principal.claims` inspected for tenant ID. Defaults to `'tenantId'`. */
  readonly claimName?: string;
  /** Base domain suffix stripped when resolving tenant from subdomain (e.g. `'vx.app'` -> `'acme.vx.app'` resolves `'acme'`). */
  readonly baseDomain?: string;
  /** Roles allowed to override their own principal tenant claim via header/param (e.g. `'super_admin'`). */
  readonly allowCrossTenantRoles?: readonly string[];
  /** Custom tenant resolver hook. */
  readonly resolve?: (context: ServerRequestContext, params: Readonly<Record<string, unknown>>) => Awaitable<string | ServerTenantContext | undefined>;
}

const TENANT_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function resolveRequestPrincipal(
  context: Pick<ServerRequestContext, 'locals' | 'session'>
): ServerPrincipal | undefined {
  const localPrincipal = context.locals?.['principal'];
  if (localPrincipal && typeof localPrincipal === 'object' && typeof (localPrincipal as ServerPrincipal).id === 'string') {
    return localPrincipal as ServerPrincipal;
  }
  return context.session?.principal;
}

export function resolveActiveTenant(
  context: Pick<ServerRequestContext, 'locals'>
): ServerTenantContext | undefined {
  const existing = context.locals?.['tenant'];
  if (existing && typeof existing === 'object' && typeof (existing as ServerTenantContext).id === 'string') {
    return existing as ServerTenantContext;
  }
  return undefined;
}

export interface TenantResolutionOutcome {
  readonly status: 'resolved' | 'missing' | 'invalid' | 'mismatch';
  readonly tenant?: ServerTenantContext;
  readonly message?: string;
}

export async function evaluateTenantResolution(
  context: ServerRequestContext,
  params: Readonly<Record<string, unknown>> = {},
  options: TenantResolutionOptions = {}
): Promise<TenantResolutionOutcome> {
  if (options.resolve) {
    const custom = await options.resolve(context, params);
    if (!custom) return { status: 'missing', message: 'Required tenant context could not be resolved.' };
    const normalized: ServerTenantContext = typeof custom === 'string'
      ? { id: custom.trim(), source: 'custom' }
      : { ...custom, id: custom.id.trim() };
    if (!TENANT_ID_PATTERN.test(normalized.id)) {
      return { status: 'invalid', message: `Invalid tenant identifier '${normalized.id}'.` };
    }
    return { status: 'resolved', tenant: Object.freeze(normalized) };
  }

  const claimName = options.claimName ?? 'tenantId';
  const paramName = options.paramName ?? 'tenantId';
  const headerName = (options.headerName ?? 'x-tenant-id').toLowerCase();

  const principal = resolveRequestPrincipal(context);
  const rawPrincipalTenant = principal?.claims?.[claimName];
  const principalTenantId = typeof rawPrincipalTenant === 'string' && rawPrincipalTenant.trim()
    ? rawPrincipalTenant.trim()
    : undefined;

  const rawParamTenant = params[paramName];
  const paramTenantId = typeof rawParamTenant === 'string' && rawParamTenant.trim()
    ? rawParamTenant.trim()
    : undefined;

  const rawHeaderTenant = context.request.headers.get(headerName)?.trim();
  const headerTenantId = rawHeaderTenant || undefined;

  let subdomainTenantId: string | undefined;
  if (options.baseDomain) {
    const cleanBase = options.baseDomain.toLowerCase().replace(/^\.+/, '');
    const hostname = context.url.hostname.toLowerCase();
    if (hostname.endsWith(`.${cleanBase}`)) {
      const candidate = hostname.slice(0, hostname.length - cleanBase.length - 1);
      if (candidate && !candidate.includes('.')) {
        subdomainTenantId = candidate;
      }
    }
  }

  const explicitCandidate = paramTenantId ?? headerTenantId ?? subdomainTenantId;
  const explicitSource: ServerTenantContext['source'] = paramTenantId
    ? 'param'
    : headerTenantId
      ? 'header'
      : 'subdomain';

  if (principalTenantId && explicitCandidate && principalTenantId !== explicitCandidate) {
    const crossRoles = options.allowCrossTenantRoles ?? [];
    const canCrossTenant = crossRoles.length > 0 && crossRoles.some((role) => principal?.roles?.includes(role));
    if (!canCrossTenant) {
      return {
        status: 'mismatch',
        message: `Authenticated principal tenant '${principalTenantId}' does not match requested tenant '${explicitCandidate}'.`
      };
    }
    if (!TENANT_ID_PATTERN.test(explicitCandidate)) {
      return { status: 'invalid', message: `Invalid tenant identifier '${explicitCandidate}'.` };
    }
    return {
      status: 'resolved',
      tenant: Object.freeze({ id: explicitCandidate, source: explicitSource })
    };
  }

  const finalId = explicitCandidate ?? principalTenantId;
  if (!finalId) {
    const existingTenant = resolveActiveTenant(context);
    if (existingTenant && TENANT_ID_PATTERN.test(existingTenant.id)) {
      return { status: 'resolved', tenant: existingTenant };
    }
    return { status: 'missing', message: 'Missing required tenant context.' };
  }
  if (!TENANT_ID_PATTERN.test(finalId)) {
    return { status: 'invalid', message: `Invalid tenant identifier '${finalId}'.` };
  }

  const finalSource: ServerTenantContext['source'] = explicitCandidate ? explicitSource : 'principal';
  return {
    status: 'resolved',
    tenant: Object.freeze({ id: finalId, source: finalSource })
  };
}

export async function authorizeServerRequest(context: ServerRequestContext, policy: AuthorizationPolicy): Promise<boolean> {
  const principal = resolveRequestPrincipal(context);
  if (policy.authenticated !== false && !principal) return false;
  if (!principal) return policy.authenticated === false && !policy.roles?.length && !policy.permissions?.length && !policy.predicate;
  const mode = policy.mode ?? 'all';
  const roleMatches = policy.roles?.map((role) => principal.roles?.includes(role) === true) ?? [];
  const permissionMatches = policy.permissions?.map((permission) => principal.permissions?.includes(permission) === true) ?? [];
  const checks = [...roleMatches, ...permissionMatches];
  if (checks.length && (mode === 'all' ? checks.some((value) => !value) : checks.every((value) => !value))) return false;
  return policy.predicate ? policy.predicate(principal, context) : true;
}

export function requireAuthorization(policy: AuthorizationPolicy): ServerMiddleware {
  return async (context, next) => {
    if (await authorizeServerRequest(context, policy)) return next();
    const principal = resolveRequestPrincipal(context);
    return new Response(JSON.stringify({ ok: false, error: { code: 'VX_SERVER_FORBIDDEN', message: 'The request is not authorized.' } }), {
      status: principal ? 403 : 401,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    });
  };
}

