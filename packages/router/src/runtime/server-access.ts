import type { RouteAccessPolicy } from '../types.js';
import { resolveRedirect, securityHeaders, withBasePath } from './server-http.js';

export interface RouteAccessEvaluationContext {
  readonly access?: RouteAccessPolicy | undefined;
  readonly request: Request;
  readonly url: URL;
  readonly basePath: string;
  readonly sessionId?: string | undefined;
  readonly locals?: Readonly<Record<string, unknown>> | undefined;
}

/** True when request locals carry an identified principal. */
export function hasAuthenticatedPrincipal(locals: Readonly<Record<string, unknown>> | undefined): boolean {
  const principal = locals?.['principal'];
  return typeof principal === 'object' && principal !== null && Object.keys(principal).length > 0;
}

/**
 * Session id that may be used as proof of authentication. Applications that issue sessions
 * to anonymous visitors opt out, so only a principal authenticates.
 */
export function authenticatingSessionId(sessionId: string | undefined, anonymousSessions: boolean | undefined): string | undefined {
  return anonymousSessions ? undefined : sessionId;
}

export function evaluateRouteAccess(context: RouteAccessEvaluationContext): Response | undefined {
  const { access, request, url, basePath, sessionId, locals } = context;
  if (!access) return undefined;

  const hasRoles = Boolean(access.roles && access.roles.length > 0);
  const hasPermissions = Boolean(access.permissions && access.permissions.length > 0);

  if (access.auth === 'public' && !hasRoles && !hasPermissions) {
    return undefined;
  }

  const principal =
    (locals?.['principal'] as { readonly id?: string; readonly roles?: readonly string[]; readonly permissions?: readonly string[] } | undefined) ??
    ((request as unknown as { principal?: { readonly id?: string; readonly roles?: readonly string[]; readonly permissions?: readonly string[] } }).principal) ??
    ((request as unknown as { session?: { principal?: { readonly id?: string; readonly roles?: readonly string[]; readonly permissions?: readonly string[] } } }).session?.principal);

  const isAuthenticated = Boolean(sessionId || principal?.id || (principal && Object.keys(principal).length > 0));

  const buildRedirectResponse = (targetRedirect: string): Response => {
    const statusCode = access.statusCode ?? 307;
    const returnToParam = access.returnToParam !== undefined ? access.returnToParam : 'returnTo';
    const redirectUrl = new URL(targetRedirect, url.origin);
    if (returnToParam) {
      redirectUrl.searchParams.set(returnToParam, url.pathname + url.search);
    }
    const location = targetRedirect.startsWith('/')
      ? withBasePath(redirectUrl.pathname + redirectUrl.search + redirectUrl.hash, basePath)
      : resolveRedirect(redirectUrl.href, url, basePath);

    return new Response(null, {
      status: statusCode,
      headers: securityHeaders({
        location,
        'cache-control': 'private, no-store, no-cache, must-revalidate'
      })
    });
  };

  const buildUnauthorizedResponse = (): Response => {
    if (access.redirectTo) {
      return buildRedirectResponse(access.redirectTo);
    }
    return new Response(request.method === 'HEAD' ? null : 'Unauthorized', {
      status: 401,
      headers: securityHeaders({
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'private, no-store, no-cache, must-revalidate'
      })
    });
  };

  const buildForbiddenResponse = (): Response => {
    return new Response(request.method === 'HEAD' ? null : 'Forbidden', {
      status: 403,
      headers: securityHeaders({
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'private, no-store, no-cache, must-revalidate'
      })
    });
  };

  // Check authentication
  if (access.auth === 'authenticated' && !isAuthenticated) {
    return buildUnauthorizedResponse();
  }

  // Check roles (principal must satisfy at least one required role)
  if (hasRoles) {
    if (!isAuthenticated) {
      return buildUnauthorizedResponse();
    }
    const grantedRoles = new Set(principal?.roles ?? []);
    const hasAnyRole = access.roles!.some((role) => grantedRoles.has(role));
    if (!hasAnyRole) {
      return buildForbiddenResponse();
    }
  }

  // Check permissions (principal must satisfy all required permissions)
  if (hasPermissions) {
    if (!isAuthenticated) {
      return buildUnauthorizedResponse();
    }
    const grantedPerms = new Set(principal?.permissions ?? []);
    const hasAllPermissions = access.permissions!.every((permission) => grantedPerms.has(permission));
    if (!hasAllPermissions) {
      return buildForbiddenResponse();
    }
  }

  return undefined;
}

/** The same rule answered with a status instead of a redirect to the sign-in page. */
export function withoutSignInRedirect(access: RouteAccessPolicy): RouteAccessPolicy {
  const rule = { ...access };
  delete rule.redirectTo;
  return rule;
}

interface OperationDeclaringRoute {
  readonly id: string;
  readonly policy: { readonly access?: RouteAccessPolicy | undefined };
  readonly actions?: readonly { readonly name: string; readonly side?: string; readonly modulePath: string }[];
  readonly forms?: readonly { readonly name: string; readonly modulePath: string }[];
}

export interface OperationAccessEvaluationContext extends Omit<RouteAccessEvaluationContext, 'access'> {
  readonly routes: readonly OperationDeclaringRoute[];
  readonly kind: 'action' | 'form';
  /** Identifier from the request address: `<module id>:<name>` or the bare name. */
  readonly operationId: string;
  /** Route the client says it is calling from. It only selects among routes that really declare the operation. */
  readonly hintedRouteId?: string | undefined;
}

/**
 * A server action, stream or form belongs to the pages and layouts that declare it, so it answers to the
 * same sign-in, role and permission rule as they do: protecting a folder protects what its pages can do,
 * not only what they show.
 *
 * The caller must satisfy one route that declares the operation — the one it names, when that route does
 * declare it. When the same name is declared by different modules the request cannot say which one it
 * means, so every one of them has to allow it.
 */
export function evaluateOperationAccess(context: OperationAccessEvaluationContext): Response | undefined {
  const { routes, kind, operationId, hintedRouteId, ...request } = context;
  const name = operationId.slice(operationId.lastIndexOf(':') + 1);
  const byModule = new Map<string, OperationDeclaringRoute[]>();
  for (const route of routes) {
    const declaration = kind === 'form'
      ? route.forms?.find((form) => form.name === name)
      : route.actions?.find((action) => action.name === name && action.side !== 'client');
    if (!declaration) continue;
    const group = byModule.get(declaration.modulePath) ?? [];
    group.push(route);
    byModule.set(declaration.modulePath, group);
  }
  for (const group of byModule.values()) {
    const hinted = group.find((route) => route.id === hintedRouteId);
    let denial: Response | undefined;
    for (const route of hinted ? [hinted] : group) {
      // A data request is answered with a status; only a form post, which a browser follows, keeps the sign-in redirect.
      const access = kind === 'form' || !route.policy.access ? route.policy.access : withoutSignInRedirect(route.policy.access);
      denial = evaluateRouteAccess({ ...request, access });
      if (!denial) break;
    }
    if (!denial) continue;
    if (kind === 'form') return denial;
    const unauthenticated = denial.status === 401;
    return new Response(JSON.stringify({
      ok: false,
      error: {
        code: unauthenticated ? 'VX_ROUTE_UNAUTHENTICATED' : 'VX_ROUTE_FORBIDDEN',
        message: unauthenticated ? 'Sign in to perform this action.' : 'The route that declares this action does not allow it.'
      }
    }), {
      status: denial.status,
      headers: securityHeaders({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store, no-cache, must-revalidate' })
    });
  }
  return undefined;
}
