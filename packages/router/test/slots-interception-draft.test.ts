import { describe, expect, it } from 'vitest';
import { fs as memfs } from 'memfs';
import { buildApplicationGraph } from '../src/build/scanner.js';
import { matchRouteInterception } from '../src/build/slots-interception.js';
import { DEFAULT_ROUTE_POLICY } from '../src/build/config.js';
import {
  createServerApplication,
  createDraftModeToken,
  verifyDraftModeToken,
  VX_DRAFT_COOKIE_NAME,
  VX_DRAFT_HEADER_NAME
} from '../src/server.js';
import type { RuntimeServerRouteRecord } from '../src/types.js';

function write(filePath: string, source: string): void {
  const directory = filePath.slice(0, filePath.lastIndexOf('/'));
  memfs.mkdirSync(directory, { recursive: true });
  memfs.writeFileSync(filePath, source);
}

describe('Frente 1 — Parallel Route Slots (@slot), Route Interception & VX Draft Mode', () => {
  it('discovers parallel @slot directories, _default.vx fallbacks, and (.) intercept routes in application graph', () => {
    memfs.rmSync('/slots-app', { recursive: true, force: true });
    write(
      '/slots-app/src/pages/_layout.vx',
      `#script
  content route: required
  content modal: optional
  content analytics: optional
#end script
#view
  View {
    Content(route)
    Content(analytics)
    Content(modal)
  }
#end view`
    );
    write(
      '/slots-app/src/pages/index.vx',
      `#view
  Text("Feed Home")
#end view`
    );
    write(
      '/slots-app/src/pages/@analytics/index.vx',
      `#view
  Text("Analytics Panel")
#end view`
    );
    write(
      '/slots-app/src/pages/@modal/_default.vx',
      `#view
  Text("Empty Modal")
#end view`
    );
    write(
      '/slots-app/src/pages/@modal/(.)photo/[id].vx',
      `#script
  prop id: String
#end script
#view
  Text(id)
#end view`
    );
    write(
      '/slots-app/src/pages/photo/[id].vx',
      `#script
  prop id: String
#end script
#view
  Text(id)
#end view`
    );

    const graph = buildApplicationGraph({
      dir: '/slots-app/src/pages',
      rootDir: '/slots-app',
      fsModule: memfs
    });

    expect(graph.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const homeRoute = graph.routes.find((r) => r.path === '/')!;
    expect(homeRoute).toBeDefined();
    expect(homeRoute.slots).toEqual([
      expect.objectContaining({
        name: 'analytics',
        layoutIndex: 0,
        pagePath: '/slots-app/src/pages/@analytics/index.vx'
      }),
      expect.objectContaining({
        name: 'modal',
        layoutIndex: 0,
        defaultPath: '/slots-app/src/pages/@modal/_default.vx'
      })
    ]);

    expect(homeRoute.interceptions).toHaveLength(1);
    expect(homeRoute.interceptions?.[0]).toEqual(
      expect.objectContaining({
        convention: '(.)',
        sourcePath: '/',
        targetPath: '/photo/:id',
        slotName: 'modal',
        layoutIndex: 0,
        pagePath: '/slots-app/src/pages/@modal/(.)photo/[id].vx'
      })
    );

    const intercepted = matchRouteInterception('/photo/42', homeRoute.interceptions);
    expect(intercepted).not.toBeNull();
    expect(intercepted?.params).toEqual({ id: '42' });
    expect(intercepted?.interception.slotName).toBe('modal');
  });

  it('projects parallel @slot modules into layout contentProviders during SSR', async () => {
    const routes: RuntimeServerRouteRecord[] = [
      {
        id: 'route:/dashboard',
        name: 'dashboard',
        path: '/dashboard',
        score: 100,
        segments: [{ kind: 'static', value: 'dashboard' }],
        parameters: [],
        layoutPaths: ['/src/pages/_layout.vx'],
        pagePath: '/src/pages/dashboard.vx',
        boundaries: {},
        policy: { ...DEFAULT_ROUTE_POLICY, render: 'server' },
        queries: [],
        actions: [],
        loadLayouts: [
          async () => ({
            async renderComponent(_props, _ctx, contentProviders = {}) {
              const providers = contentProviders as Record<string, () => Promise<string>>;
              const mainHtml = providers['route'] ? await providers['route']() : '';
              const metricsHtml = providers['metrics'] ? await providers['metrics']() : '';
              const modalHtml = providers['modal'] ? await providers['modal']() : '';
              return `<div class="shell"><main>${mainHtml}</main><aside>${metricsHtml}</aside><dialog>${modalHtml}</dialog></div>`;
            }
          })
        ],
        loadPage: async () => ({
          async renderComponent() {
            return '<section>Dashboard Main</section>';
          }
        }),
        loadSlots: [
          {
            name: 'metrics',
            layoutIndex: 0,
            path: '/dashboard', segments: [{ kind: 'static', value: 'dashboard' }], parameters: [], queries: [], actions: [],
            pagePath: '/src/pages/@metrics/dashboard.vx',
            loadPage: async () => ({
              async renderComponent() {
                return '<span>Metrics Live</span>';
              }
            })
          },
          {
            name: 'modal',
            layoutIndex: 0,
            path: '/dashboard', segments: [{ kind: 'static', value: 'dashboard' }], parameters: [], queries: [], actions: [],
            defaultPath: '/src/pages/@modal/_default.vx',
            loadDefault: async () => ({
              async renderComponent() {
                return '<span>No Active Modal</span>';
              }
            })
          }
        ]
      }
    ];

    const app = createServerApplication({ routes });
    const response = await app.render('/dashboard');
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<main><section>Dashboard Main</section></main>');
    expect(html).toContain('<aside><span>Metrics Live</span></aside>');
    expect(html).toContain('<dialog><span>No Active Modal</span></dialog>');
  });

  it('supports signed VX Draft Mode cookies and bypasses route cache when enabled', async () => {
    const secret = 'vx-enterprise-draft-secret-key-2026';
    const token = createDraftModeToken({ secret, previewData: { previewBranch: 'cms-staging' } });
    const verified = verifyDraftModeToken(token, secret);
    expect(verified.isEnabled).toBe(true);
    expect(verified.previewData).toEqual({ previewBranch: 'cms-staging' });
    expect(verifyDraftModeToken(token, 'wrong-secret').isEnabled).toBe(false);

    let renderCount = 0;
    const routes: RuntimeServerRouteRecord[] = [
      {
        id: 'route:/articles',
        name: 'articles',
        path: '/articles',
        score: 100,
        segments: [{ kind: 'static', value: 'articles' }],
        parameters: [],
        layoutPaths: [],
        pagePath: '/src/pages/articles.vx',
        boundaries: {},
        policy: {
          ...DEFAULT_ROUTE_POLICY,
          render: 'server',
          cache: {
            strategy: 'swr',
            scope: 'public',
            freshSeconds: 300,
            staleSeconds: 600,
            tags: ['articles'],
            vary: []
          }
        },
        queries: [],
        actions: [],
        loadLayouts: [],
        loadPage: async () => ({
          async renderComponent() {
            renderCount += 1;
            return `<article>Render #${renderCount}</article>`;
          }
        })
      }
    ];

    const app = createServerApplication({
      routes,
      draftMode: { secret },
      endpoints: [
        {
          id: 'endpoint:/api/draft',
          path: '/api/draft',
          score: 200,
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'draft' }
          ],
          parameters: [],
          modulePath: '/src/pages/api/draft.endpoint.ts',
          methods: ['GET'],
          load: async () => ({
            GET(request: Request, context: { draftMode?: { enable(meta?: Record<string, string>): string; disable(): void } }) {
              const url = new URL(request.url);
              if (url.searchParams.get('disable') === '1') {
                context.draftMode?.disable();
                return { draft: false };
              }
              context.draftMode?.enable({ editor: 'cms' });
              return { draft: true };
            }
          })
        }
      ]
    });

    // 1. Public request caches the static route
    const firstPublic = await app.render('/articles');
    expect(await firstPublic.text()).toContain('Render #1');
    const secondPublic = await app.render('/articles');
    expect(await secondPublic.text()).toContain('Render #1');
    expect(renderCount).toBe(1);

    // 2. Enable Draft Mode via endpoint and inspect Set-Cookie
    const enableRes = await app.render('/api/draft');
    const setCookie = enableRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${VX_DRAFT_COOKIE_NAME}=`);

    // 3. Request with valid Draft Mode cookie bypasses cache and renders fresh content
    const draftRes = await app.render('/articles', {
      headers: { cookie: `${VX_DRAFT_COOKIE_NAME}=${token}` }
    });
    expect(draftRes.headers.get(VX_DRAFT_HEADER_NAME)).toBe('active');
    expect(draftRes.headers.get('cache-control')).toContain('no-store');
    expect(await draftRes.text()).toContain('Render #2');
    expect(renderCount).toBe(2);

    // 4. Subsequent public request still receives cached Render #1
    const thirdPublic = await app.render('/articles');
    expect(await thirdPublic.text()).toContain('Render #1');
    expect(renderCount).toBe(2);
  });
});
