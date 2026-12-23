import { describe, expect, it } from 'vitest';
import { renderElement } from '@vx-foundation/runtime/server';
import { parseRoutePath } from '../src/build/segments.js';
import { createServerApplication } from '../src/runtime/server.js';
import { readRouteConfig } from '../src/build/config.js';
import { analyzeVXModule } from '../src/build/scanner-analysis.js';
import type { RuntimeServerRouteRecord, VXServerRouteComponentModule, RouteAccessPolicy } from '../src/types.js';

function page(label: string): VXServerRouteComponentModule {
  return {
    renderComponent: async () => renderElement('main', {}, label, 'route', 'Route')
  };
}

function route(
  id: string,
  segments: string[],
  module: VXServerRouteComponentModule,
  access?: RouteAccessPolicy
): RuntimeServerRouteRecord {
  const parsed = parseRoutePath(segments);
  return {
    id,
    ...parsed,
    pagePath: `/src/pages/${id}.vx`,
    layoutPaths: [],
    boundaries: {},
    policy: {
      render: 'server',
      preload: 'none',
      hydration: 'full',
      streaming: 'blocking',
      generation: { mode: 'dynamic', entries: [] },
      metadata: {},
      preserve: { state: false, scroll: true, focus: true },
      ...(access ? { access } : {})
    },
    queries: [],
    actions: [],
    score: parsed.score,
    loadPage: async () => module,
    loadLayouts: []
  };
}

describe('Declarative Route Access Policy & Authentication Guards', () => {
  it('redirects unauthenticated requests to login with returnTo parameter', async () => {
    const adminRoute = route('admin', ['admin'], page('Admin Dashboard'), {
      auth: 'authenticated',
      redirectTo: '/login'
    });

    const application = createServerApplication({
      routes: [adminRoute],
      resolveSessionId: (req) => req.headers.get('x-session-id') ?? undefined
    });

    // 1. Unauthenticated request -> 307 to /login?returnTo=%2Fadmin
    const unauthResponse = await application.handle(new Request('https://vx.test/admin?view=analytics'));
    expect(unauthResponse.status).toBe(307);
    expect(unauthResponse.headers.get('location')).toBe('/login?returnTo=%2Fadmin%3Fview%3Danalytics');

    // 2. Authenticated request with session ID -> 200 OK
    const authResponse = await application.handle(new Request('https://vx.test/admin', {
      headers: { 'x-session-id': 'sess_valid_123' }
    }));
    expect(authResponse.status).toBe(200);
    const html = await authResponse.text();
    expect(html).toContain('Admin Dashboard');
  });

  it('returns 401 when unauthenticated and no redirectTo is declared', async () => {
    const secureRoute = route('secure', ['secure'], page('Secure Area'), {
      auth: 'authenticated'
    });

    const application = createServerApplication({
      routes: [secureRoute],
      resolveSessionId: () => undefined
    });

    const response = await application.handle(new Request('https://vx.test/secure'));
    expect(response.status).toBe(401);
    expect(await response.text()).toBe('Unauthorized');
  });

  it('enforces RBAC role checks and returns 403 when principal lacks required role', async () => {
    const billingRoute = route('billing', ['billing'], page('Billing Admin'), {
      auth: 'authenticated',
      roles: ['billing_admin', 'super_admin']
    });

    let currentPrincipal: { id: string; roles: string[] } | undefined;

    const application = createServerApplication({
      routes: [billingRoute],
      createLocals: () => ({
        ...(currentPrincipal ? { principal: currentPrincipal } : {})
      })
    });

    // 1. Viewer role lacks billing_admin -> 403 Forbidden
    currentPrincipal = { id: 'usr_viewer', roles: ['viewer', 'member'] };
    const forbiddenResponse = await application.handle(new Request('https://vx.test/billing'));
    expect(forbiddenResponse.status).toBe(403);
    expect(await forbiddenResponse.text()).toBe('Forbidden');

    // 2. Billing admin role satisfies policy -> 200 OK
    currentPrincipal = { id: 'usr_admin', roles: ['billing_admin'] };
    const okResponse = await application.handle(new Request('https://vx.test/billing'));
    expect(okResponse.status).toBe(200);
    expect(await okResponse.text()).toContain('Billing Admin');
  });

  it('enforces granular permission checks and returns 403 when principal lacks permissions', async () => {
    const reportsRoute = route('reports', ['reports'], page('Reports Center'), {
      permissions: ['reports:view', 'reports:export']
    });

    let currentPrincipal: { id: string; permissions: string[] } | undefined;

    const application = createServerApplication({
      routes: [reportsRoute],
      createLocals: () => ({
        ...(currentPrincipal ? { principal: currentPrincipal } : {})
      })
    });

    // 1. Only has reports:view, missing reports:export -> 403
    currentPrincipal = { id: 'usr_analyst', permissions: ['reports:view'] };
    const forbidden = await application.handle(new Request('https://vx.test/reports'));
    expect(forbidden.status).toBe(403);

    // 2. Has both permissions -> 200 OK
    currentPrincipal = { id: 'usr_lead', permissions: ['reports:view', 'reports:export'] };
    const ok = await application.handle(new Request('https://vx.test/reports'));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('Reports Center');
  });

  it('intercepts client-side SPA navigation payloads and returns a client redirect', async () => {
    const protectedRoute = route('account', ['account'], page('Account Settings'), {
      auth: 'authenticated',
      redirectTo: '/auth/signin'
    });

    const application = createServerApplication({
      routes: [protectedRoute],
      resolveSessionId: () => undefined
    });

    const navResponse = await application.handle(
      new Request('https://vx.test/_vx/navigation?href=%2Faccount')
    );

    expect(navResponse.status).toBe(200);
    const text = await navResponse.text();
    expect(text).toContain('redirect');
    expect(text).toContain('/auth/signin?returnTo=%2Faccount');
  });

  it('parses access configuration from .route.json', () => {
    const rawContent = JSON.stringify({
      access: {
        auth: 'authenticated',
        roles: ['admin', 'manager'],
        redirectTo: '/login',
        statusCode: 307
      }
    });
    const diagnostics: any[] = [];
    const config = readRouteConfig('/src/pages/dashboard/.route.json', {
      readFileSync: () => rawContent
    } as any, diagnostics);

    expect(diagnostics).toHaveLength(0);
    expect(config?.access).toBeDefined();
    expect(config?.access?.auth).toBe('authenticated');
    expect(config?.access?.roles).toEqual(['admin', 'manager']);
    expect(config?.access?.redirectTo).toBe('/login');
    expect(config?.access?.statusCode).toBe(307);
  });

  it('extracts declarative @auth directive and const access from .vx #script block', () => {
    const vxDirectiveSource = `
#script
@auth
auth: "authenticated"
roles: ["admin"]
redirectTo: "/signin"
@end auth

state title: string = "Dashboard";
#end script

#view
<main>
  <h1>{title}</h1>
</main>
#end view
`;

    const moduleData1 = analyzeVXModule('/src/pages/admin.vx', vxDirectiveSource, [], false, []);
    expect(moduleData1.access).toBeDefined();
    expect(moduleData1.access?.auth).toBe('authenticated');
    expect(moduleData1.access?.roles).toEqual(['admin']);
    expect(moduleData1.access?.redirectTo).toBe('/signin');

    const vxConstSource = `
#script
const auth: string = "authenticated";
const roles: string[] = ["manager", "supervisor"];
const redirectTo: string = "/login";

state title: string = "Manager Area";
#end script

#view
<main>
  <h1>{title}</h1>
</main>
#end view
`;

    const moduleData2 = analyzeVXModule('/src/pages/manager.vx', vxConstSource, [], false, []);
    expect(moduleData2.access).toBeDefined();
    expect(moduleData2.access?.auth).toBe('authenticated');
    expect(moduleData2.access?.roles).toEqual(['manager', 'supervisor']);
    expect(moduleData2.access?.redirectTo).toBe('/login');
  });

  it('keeps a route protected and reports an error when @auth is not understood', () => {
    const page = (body: string): string => `#script\n@auth\n${body}\n@end auth\n#end script\n\n#view\n<main></main>\n#end view\n`;
    const cases: readonly (readonly [string, string])[] = [
      ['authenticated', 'unquoted value'],
      ['auth: "admin"', 'unknown auth level'],
      ['auth: "authenticated"\nroles: ADMIN_ROLES', 'roles from a variable'],
      ['roles: [\n"admin"\n]', 'multi-line array'],
      ['role: ["admin"]', 'misspelled rule']
    ];
    for (const [body, label] of cases) {
      const diagnostics: { code: string; severity: string }[] = [];
      const moduleData = analyzeVXModule('/src/pages/admin.vx', page(body), [], false, diagnostics as never);
      expect(moduleData.access?.auth, label).toBe('authenticated');
      expect(diagnostics.some((entry) => entry.code === 'VX_ROUTE_AUTH_INVALID' && entry.severity === 'error'), label).toBe(true);
    }

    const diagnostics: { code: string }[] = [];
    const valid = analyzeVXModule('/src/pages/open.vx', page('"public"'), [], false, diagnostics as never);
    expect(valid.access?.auth).toBe('public');
    expect(diagnostics.filter((entry) => entry.code === 'VX_ROUTE_AUTH_INVALID')).toEqual([]);
  });
});

describe('folder access rule beyond pages', () => {
  const adminOnly: RouteAccessPolicy = { auth: 'authenticated', roles: ['admin'], redirectTo: '/login' };
  const sessions = { resolveSessionId: (request: Request) => request.headers.get('x-session-id') ?? undefined };
  const locals = { createLocals: (request: Request) => request.headers.get('x-role') ? { principal: { id: 'u1', roles: [request.headers.get('x-role')!] } } : {} };

  it('protects an endpoint with the rule of its folder, answering with a status and never a redirect', async () => {
    const parsed = parseRoutePath(['admin', 'export']);
    const application = createServerApplication({
      routes: [],
      endpoints: [{
        id: 'endpoint:/admin/export', ...parsed, modulePath: '/src/pages/admin/export.endpoint.ts', methods: ['GET'], access: adminOnly,
        load: async () => ({ GET: () => new Response('secret rows') })
      }],
      ...sessions, ...locals
    });
    const anonymous = await application.handle(new Request('https://vx.test/admin/export'));
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get('location')).toBeNull();
    expect(await anonymous.text()).not.toContain('secret rows');

    const member = await application.handle(new Request('https://vx.test/admin/export', { headers: { 'x-session-id': 's1', 'x-role': 'member' } }));
    expect(member.status).toBe(403);

    const admin = await application.handle(new Request('https://vx.test/admin/export', { headers: { 'x-session-id': 's1', 'x-role': 'admin' } }));
    expect(admin.status).toBe(200);
    expect(await admin.text()).toBe('secret rows');
  });

  it('applies the rule of the declaring route to a server action, whatever route the caller names', async () => {
    const admin = route('admin', ['admin'], page('Admin'), adminOnly);
    admin.actions = [{ name: 'purge', side: 'server', modulePath: '/src/pages/admin.vx' }];
    const home = route('home', [], page('Home'));
    const application = createServerApplication({ routes: [admin, home], ...sessions, ...locals });
    const call = (headers: Record<string, string>) => application.handle(new Request('https://vx.test/_vx/rpc/vx%3Aabc%3Apurge', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://vx.test', ...headers }, body: '{"args":[]}'
    }));

    const spoofed = await call({ 'x-vx-route': '/' });
    expect(spoofed.status).toBe(401);
    expect((await spoofed.json() as { error: { code: string } }).error.code).toBe('VX_ROUTE_UNAUTHENTICATED');

    const member = await call({ 'x-vx-route': '/admin', 'x-session-id': 's1', 'x-role': 'member' });
    expect(member.status).toBe(403);
    expect((await member.json() as { error: { code: string } }).error.code).toBe('VX_ROUTE_FORBIDDEN');

    // An administrator passes the route rule; the action itself is not registered in this test, hence "unknown".
    const allowed = await call({ 'x-vx-route': '/admin', 'x-session-id': 's1', 'x-role': 'admin' });
    expect(allowed.status).toBe(404);
  });

  it('lets a shared layout action be called from the public route that uses it', async () => {
    const shared = { name: 'subscribe', side: 'server' as const, modulePath: '/src/pages/_layout.vx' };
    const admin = route('admin', ['admin'], page('Admin'), adminOnly);
    admin.actions = [shared];
    const home = route('home', [], page('Home'));
    home.actions = [shared];
    const application = createServerApplication({ routes: [admin, home], ...sessions, ...locals });
    const response = await application.handle(new Request('https://vx.test/_vx/rpc/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://vx.test', 'x-vx-route': '/' }, body: '{"args":[]}'
    }));
    expect(response.status).toBe(404);
  });
});
