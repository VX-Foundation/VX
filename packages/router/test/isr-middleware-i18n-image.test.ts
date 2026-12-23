import { describe, expect, it } from 'vitest';
import { fs as memfs } from 'memfs';
import { invalidateServerPath, revalidatePath } from '@vx-foundation/runtime/server';
import { DEFAULT_ROUTE_POLICY } from '../src/build/config.js';
import {
  FileSystemRenderCacheStore,
  VXMiddlewareResponse,
  VX_LOCALE_HEADER_NAME,
  buildOptimizedImageSrcSet,
  buildOptimizedImageUrl,
  createServerApplication,
  formatLocalizedPath,
  negotiateAcceptLanguage
} from '../src/server.js';
import type { RuntimeServerRouteRecord } from '../src/types.js';

describe('Frentes 2–5 — Whole-Page ISR, Edge Middleware, Native i18n & Image Optimizer', () => {
  it('Frente 2: persists Whole-Page ISR entries in FileSystemRenderCacheStore and invalidates page & layout scopes via invalidateServerPath', async () => {
    memfs.rmSync('/isr-cache', { recursive: true, force: true });
    const store1 = new FileSystemRenderCacheStore({
      cacheDir: '/isr-cache',
      fsModule: memfs as unknown as NonNullable<ConstructorParameters<typeof FileSystemRenderCacheStore>[0]['fsModule']>
    });

    let renderSeq = 0;
    const routes: RuntimeServerRouteRecord[] = [
      {
        id: 'route:/blog',
        name: 'blog-index',
        path: '/blog',
        score: 100,
        segments: [{ kind: 'static', value: 'blog' }],
        parameters: [],
        layoutPaths: [],
        pagePath: '/src/pages/blog/index.vx',
        boundaries: {},
        policy: {
          ...DEFAULT_ROUTE_POLICY,
          render: 'server',
          generation: { mode: 'incremental', revalidateSeconds: 120, entries: [] }
        },
        queries: [],
        actions: [],
        loadLayouts: [],
        loadPage: async () => ({
          async renderComponent() {
            renderSeq += 1;
            return `<main>Blog Index v${renderSeq}</main>`;
          }
        })
      },
      {
        id: 'route:/blog/:slug',
        name: 'blog-post',
        path: '/blog/:slug',
        score: 150,
        segments: [
          { kind: 'static', value: 'blog' },
          {
            kind: 'parameter',
            value: 'slug',
            parameter: { name: 'slug', kind: 'string', optional: false, catchAll: false, source: '[slug]' }
          }
        ],
        parameters: [{ name: 'slug', kind: 'string', optional: false, catchAll: false, source: '[slug]' }],
        layoutPaths: [],
        pagePath: '/src/pages/blog/[slug].vx',
        boundaries: {},
        policy: {
          ...DEFAULT_ROUTE_POLICY,
          render: 'server',
          generation: { mode: 'incremental', revalidateSeconds: 120, entries: [] }
        },
        queries: [],
        actions: [],
        loadLayouts: [],
        loadPage: async () => ({
          async renderComponent(props) {
            renderSeq += 1;
            return `<article>Post ${String(props['slug'])} v${renderSeq}</article>`;
          }
        })
      }
    ];

    const app1 = createServerApplication({
      routes,
      cacheStore: store1,
      endpoints: [
        {
          id: 'endpoint:/api/revalidate',
          path: '/api/revalidate',
          score: 200,
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'revalidate' }
          ],
          parameters: [],
          modulePath: '/src/pages/api/revalidate.endpoint.ts',
          methods: ['POST'],
          load: async () => ({
            POST(request: Request) {
              const url = new URL(request.url);
              const target = url.searchParams.get('path') ?? '/blog';
              const scope = (url.searchParams.get('scope') ?? 'page') as 'page' | 'layout';
              if (scope === 'layout') revalidatePath(target, 'layout');
              else invalidateServerPath(target, 'page');
              return { revalidated: true, target, scope };
            }
          })
        }
      ]
    });

    expect(await (await app1.render('/blog')).text()).toContain('Blog Index v1');
    expect(await (await app1.render('/blog/hello')).text()).toContain('Post hello v2');
    expect(await (await app1.render('/blog/world')).text()).toContain('Post world v3');

    // Simulate process restart by instantiating a new FileSystemRenderCacheStore pointing to the same disk directory
    const store2 = new FileSystemRenderCacheStore({
      cacheDir: '/isr-cache',
      fsModule: memfs as unknown as NonNullable<ConstructorParameters<typeof FileSystemRenderCacheStore>[0]['fsModule']>
    });
    const app2 = createServerApplication({
      routes,
      cacheStore: store2,
      endpoints: [
        {
          id: 'endpoint:/api/revalidate',
          path: '/api/revalidate',
          score: 200,
          segments: [
            { kind: 'static', value: 'api' },
            { kind: 'static', value: 'revalidate' }
          ],
          parameters: [],
          modulePath: '/src/pages/api/revalidate.endpoint.ts',
          methods: ['POST'],
          load: async () => ({
            POST(request: Request) {
              const url = new URL(request.url);
              const target = url.searchParams.get('path') ?? '/blog';
              const scope = (url.searchParams.get('scope') ?? 'page') as 'page' | 'layout';
              invalidateServerPath(target, scope);
              return { revalidated: true };
            }
          })
        }
      ]
    });

    // Hydrated from disk without re-rendering
    expect(await (await app2.render('/blog/hello')).text()).toContain('Post hello v2');
    expect(renderSeq).toBe(3);

    // 1. Page-scoped invalidation only invalidates /blog/hello
    await app2.render('/api/revalidate?path=/blog/hello&scope=page', { method: 'POST' });
    expect(await (await app2.render('/blog/hello')).text()).toContain('Post hello v4');
    expect(await (await app2.render('/blog/world')).text()).toContain('Post world v3');

    // 2. Layout-scoped invalidation on /blog invalidates /blog AND all child paths (/blog/hello, /blog/world)
    await app2.render('/api/revalidate?path=/blog&scope=layout', { method: 'POST' });
    expect(await (await app2.render('/blog')).text()).toContain('Blog Index v5');
    expect(await (await app2.render('/blog/world')).text()).toContain('Post world v6');
  });

  it('Frente 3: executes Edge Middleware before route cache & matcher with rewrite(), redirect(), next(), and json()', async () => {
    const routes: RuntimeServerRouteRecord[] = [
      {
        id: 'route:/pricing-v2',
        name: 'pricing-v2',
        path: '/pricing-v2',
        score: 100,
        segments: [{ kind: 'static', value: 'pricing-v2' }],
        parameters: [],
        layoutPaths: [],
        pagePath: '/src/pages/pricing-v2.vx',
        boundaries: {},
        policy: { ...DEFAULT_ROUTE_POLICY, render: 'server' },
        queries: [],
        actions: [],
        loadLayouts: [],
        loadPage: async () => ({
          async renderComponent(_props, ctx) {
            return `<section>Pricing V2 for ${(ctx as { requestURL: URL }).requestURL.pathname}</section>`;
          }
        })
      }
    ];

    const app = createServerApplication({
      routes,
      middleware: {
        config: {
          matcher: ['/pricing', '/legacy-pricing', '/api/health-edge']
        },
        handler(request, { url }) {
          if (url.pathname === '/legacy-pricing') {
            return VXMiddlewareResponse.redirect('/pricing', 308);
          }
          if (url.pathname === '/api/health-edge') {
            return VXMiddlewareResponse.json({ edge: 'ok' }, { headers: { 'x-vx-edge': '1' } });
          }
          if (url.pathname === '/pricing') {
            return VXMiddlewareResponse.rewrite('/pricing-v2', {
              headers: { 'x-vx-experiment': 'pricing-b' },
              request: { headers: { 'x-vx-tenant': 'enterprise' } }
            });
          }
          return VXMiddlewareResponse.next();
        }
      }
    });

    const redirectRes = await app.render('/legacy-pricing');
    expect(redirectRes.status).toBe(308);
    expect(redirectRes.headers.get('location')).toBe('/pricing');

    const jsonRes = await app.render('/api/health-edge');
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers.get('x-vx-edge')).toBe('1');
    expect(await jsonRes.json()).toEqual({ edge: 'ok' });

    const rewriteRes = await app.render('/pricing');
    expect(rewriteRes.status).toBe(200);
    expect(rewriteRes.headers.get('x-vx-experiment')).toBe('pricing-b');
    expect(await rewriteRes.text()).toContain('Pricing V2 for /pricing-v2');
  });

  it('Frente 4: negotiates native i18n routing, redirects root by Accept-Language, and emits hreflang alternates', async () => {
    expect(negotiateAcceptLanguage('pt-BR,pt;q=0.9,en-US;q=0.8', ['en', 'pt-BR', 'es'], 'en')).toBe('pt-BR');
    expect(
      formatLocalizedPath('/products', 'pt-BR', { locales: ['en', 'pt-BR'], defaultLocale: 'en' })
    ).toBe('/pt-BR/products');

    const routes: RuntimeServerRouteRecord[] = [
      {
        id: 'route:/products',
        name: 'products',
        path: '/products',
        score: 100,
        segments: [{ kind: 'static', value: 'products' }],
        parameters: [],
        layoutPaths: [],
        pagePath: '/src/pages/products.vx',
        boundaries: {},
        policy: { ...DEFAULT_ROUTE_POLICY, render: 'server' },
        queries: [],
        actions: [],
        loadLayouts: [],
        loadPage: async () => ({
          async renderComponent() {
            return '<h1>Products Catalog</h1>';
          }
        })
      }
    ];

    const app = createServerApplication({
      routes,
      i18n: {
        locales: ['en', 'pt-BR', 'es'],
        defaultLocale: 'en'
      }
    });

    // Root visit with Accept-Language: pt-BR redirects to /pt-BR
    const rootRedirect = await app.render('/', {
      headers: { 'accept-language': 'pt-BR,pt;q=0.9' }
    });
    expect(rootRedirect.status).toBe(307);
    expect(rootRedirect.headers.get('location')).toBe('/pt-BR');

    // Localized route /pt-BR/products matches /products and injects lang="pt-BR" + hreflang links
    const localizedRes = await app.render('/pt-BR/products');
    expect(localizedRes.status).toBe(200);
    expect(localizedRes.headers.get(VX_LOCALE_HEADER_NAME)).toBe('pt-BR');
    const html = await localizedRes.text();
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain('hreflang="pt-BR" href="http://vx.local/pt-BR/products"');
    expect(html).toContain('hreflang="en" href="http://vx.local/products"');
    expect(html).toContain('hreflang="x-default" href="http://vx.local/products"');
  });

  it('Frente 5: serves on-the-fly optimized images at /_vx/image with AVIF/WebP negotiation, SSRF guard, and ETag 304', async () => {
    expect(buildOptimizedImageUrl('/hero.png', 1080, 80)).toBe('/_vx/image?url=%2Fhero.png&w=1080&q=80');
    expect(buildOptimizedImageSrcSet('/hero.png', [640, 1200], 80)).toContain('640w');

    const app = createServerApplication({
      routes: [],
      images: {
        domains: ['cdn.example.com'],
        loadLocalAsset: async (pathname) => {
          if (pathname === '/hero.png') {
            return { data: new TextEncoder().encode('raw-png-bytes'), contentType: 'image/png' };
          }
          return undefined;
        },
        transformImage: async ({ data, width, quality, targetFormat }) => ({
          data: new TextEncoder().encode(`transformed:${new TextDecoder().decode(data)}:w=${width}:q=${quality}:fmt=${targetFormat}`),
          contentType: targetFormat
        })
      }
    });

    // 1. Negotiates AVIF when client sends Accept: image/avif,image/webp,*/*
    const res1 = await app.render('/_vx/image?url=%2Fhero.png&w=640&q=80', {
      headers: { accept: 'image/avif,image/webp,*/*' }
    });
    expect(res1.status).toBe(200);
    expect(res1.headers.get('content-type')).toBe('image/avif');
    expect(res1.headers.get('x-vx-image-cache')).toBe('MISS');
    const etag = res1.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(await res1.text()).toBe('transformed:raw-png-bytes:w=640:q=80:fmt=image/avif');

    // 2. Returns 304 Not Modified when If-None-Match matches ETag
    const res304 = await app.render('/_vx/image?url=%2Fhero.png&w=640&q=80', {
      headers: { accept: 'image/avif,image/webp,*/*', 'if-none-match': etag! }
    });
    expect(res304.status).toBe(304);

    // 3. Rejects SSRF private loopback URLs and untrusted domains
    const ssrfRes = await app.render('/_vx/image?url=http%3A%2F%2F127.0.0.1%2Fsecret.png&w=640&q=75');
    expect(ssrfRes.status).toBe(403);
    const untrustedRes = await app.render('/_vx/image?url=https%3A%2F%2Fevil.example.org%2Fpic.png&w=640&q=75');
    expect(untrustedRes.status).toBe(403);
  });
});
