import { describe, expect, it } from 'vitest';
import { currentServerRequest, deserializeServerValue, invalidateServerQuery, invalidateServerTags, registerServerAction, renderElement, renderStructuralRange, serializeServerValue, type ServerRenderContext } from '@vx-foundation/runtime/server';
import { schema } from '@vx-foundation/forms';
import { registerServerForm } from '@vx-foundation/forms/server';
import { parseRoutePath } from '../src/build/segments.js';
import { createServerApplication } from '../src/runtime/server.js';
import type { PlatformCacheBridge } from '../src/runtime/platform-cache.js';
import type { RuntimeServerRouteRecord, VXServerRouteComponentModule } from '../src/types.js';

describe('server application', () => {
  it('renders an isolated request document with security headers', async () => {
    const application = createServerApplication({ routes: [route('home', [], page('Home'))], clientEntry: '/client.js' });
    const response = await application.render('https://vx.test/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(response.headers.get('content-security-policy')).not.toContain('nonce-');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    const html = await response.text();
    expect(html).toContain('data-vx-ssr="home"');
    expect(html).toContain('id="__VX_STATE__"');
    expect(html).toContain('src="/client.js"');
  });

  it('renders a route error boundary before disposing request state', async () => {
    const record = route('failure', ['failure'], {
      renderComponent: async () => { throw new Error('private failure'); }
    });
    record.loadError = async () => ({
      renderComponent: async (props) => {
        const error = props['error'] as { message: string };
        return renderElement('h1', {}, `Boundary ${error.message}`, 'route-error', 'Title');
      }
    });
    const application = createServerApplication({ routes: [record] });
    const response = await application.render('https://vx.test/failure');
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('Boundary The route could not be rendered.');
  });

  it('streams deferred boundaries before closing hydration state', async () => {
    const module: VXServerRouteComponentModule = {
      renderComponent: async (_props, contextValue) => {
        const context = contextValue as { defer(id: string, promise: Promise<string>): void };
        context.defer('slow', Promise.resolve('<strong>Done</strong>'));
        return renderStructuralRange('stream', 'slow', '<span>Loading</span>');
      }
    };
    const application = createServerApplication({ routes: [route('stream', ['stream'], module, 'stream')] });
    const response = await application.render('https://vx.test/stream');
    expect(response.headers.get('content-security-policy')).toContain('nonce-');
    const html = await response.text();
    expect(html).toContain('Loading');
    expect(html).toContain('data-vx-stream');
    expect(html).toContain('Done');
    expect(html).toContain('__VX_STATE__');
  });

  it('serves first-party SEO metadata, robots, sitemap, canonical, and search-engine headers', async () => {
    const home = route('home', [], page('Home'));
    home.policy.metadata = { title: 'Home', description: 'Public home' };
    const application = createServerApplication({
      routes: [home],
      seo: { siteUrl: 'https://example.com', titleTemplate: '%s · Example' }
    });
    const response = await application.render('https://internal.test/');
    const html = await response.text();
    expect(html).toContain('<title>Home · Example</title>');
    expect(html).toContain('<link rel="canonical" href="https://example.com/">');
    expect(html).toContain('property="og:url" content="https://example.com/"');
    expect(await (await application.render('https://internal.test/robots.txt')).text()).toContain('Sitemap: https://example.com/sitemap.xml');
    expect(await (await application.render('https://internal.test/sitemap.xml')).text()).toContain('<loc>https://example.com/</loc>');
  });

  it('materializes application SEO defaults into the document head when a route has no page metadata', async () => {
    const application = createServerApplication({
      routes: [route('home', [], page('Home'))],
      seo: {
        title: 'Elegant App',
        titleTemplate: '%s · Elegant App',
        description: 'An elegant VX application.'
      }
    });
    const html = await (await application.render('https://vx.test/')).text();
    expect(html).toContain('<title>Elegant App</title>');
    expect(html).not.toContain('<title>Elegant App · Elegant App</title>');
    expect(html).toContain('<meta name="description" content="An elegant VX application.">');
  });

  it('enforces noindex for private applications without suppressing the page title', async () => {
    const privateRoute = route('private', ['private'], page('Private'));
    privateRoute.policy.metadata = { title: 'Private dashboard', robots: 'index, follow' };
    const application = createServerApplication({ routes: [privateRoute], seo: { indexing: false } });
    const response = await application.render('https://vx.test/private');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    const html = await response.text();
    expect(html).toContain('<title>Private dashboard</title>');
    expect(html).toContain('content="noindex, nofollow, noarchive, nosnippet, noimageindex"');
    // Crawlers must be allowed to fetch the page so they can observe noindex.
    expect(await (await application.render('https://vx.test/robots.txt')).text()).toBe('User-agent: *\nAllow: /\n');
    expect((await application.render('https://vx.test/sitemap.xml')).status).toBe(404);
  });

  it('treats seo.enabled=false as a noindex policy while preserving application title defaults', async () => {
    const account = route('account', ['account'], page('Account'));
    account.policy.metadata = { title: 'Account' };
    const application = createServerApplication({
      routes: [account],
      seo: { enabled: false, title: 'Internal Portal', titleTemplate: '%s · Internal Portal' }
    });
    const response = await application.render('https://vx.test/account');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    const html = await response.text();
    expect(html).toContain('<title>Account · Internal Portal</title>');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex">');
  });


  it('caches dynamic server routes through the new cache policy and invalidates by tag', async () => {
    let renders = 0;
    const record = route('catalog', ['catalog'], {
      renderComponent: async () => renderElement('h1', {}, `Catalog ${++renders}`, 'title', 'Title')
    });
    record.policy.cache = {
      strategy: 'ttl', scope: 'public', freshSeconds: 60,
      tags: ['catalog'], vary: []
    };
    const application = createServerApplication({ routes: [record] });

    const first = await application.render('https://vx.test/catalog');
    expect(first.headers.get('x-vx-cache')).toBe('miss');
    expect(await first.text()).toContain('Catalog 1');

    const second = await application.render('https://vx.test/catalog');
    expect(second.headers.get('x-vx-cache')).toBe('hit');
    expect(await second.text()).toContain('Catalog 1');
    expect(renders).toBe(1);

    expect(await application.invalidateCache({ tags: ['catalog'] })).toBe(1);
    const third = await application.render('https://vx.test/catalog');
    expect(third.headers.get('x-vx-cache')).toBe('miss');
    expect(await third.text()).toContain('Catalog 2');
  });


  it('decorates public cache responses and propagates invalidation to a platform cache bridge', async () => {
    const invalidations: Array<{ paths?: readonly string[]; tags?: readonly string[] }> = [];
    const bridge: PlatformCacheBridge = {
      capabilities: { pathInvalidation: true, tagInvalidation: true, clearAll: true },
      async invalidate(input) { invalidations.push(input); return { paths: input.paths ?? [], tags: input.tags ?? [] }; },
      decorateResponse(response, context) {
        const headers = new Headers(response.headers);
        headers.set('x-test-platform-tags', context.tags.join(','));
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      },
      async clear() {}
    };
    const record = route('platform-cache', ['platform-cache'], page('Platform cache'));
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: ['catalog'], vary: [] };
    const application = createServerApplication({ routes: [record], platformCacheBridge: bridge });

    const response = await application.render('https://vx.test/platform-cache');
    expect(response.headers.get('x-test-platform-tags')).toContain('catalog');
    await response.text();
    await application.invalidateCache({ tags: ['catalog'] });
    expect(invalidations.some((input) => input.tags?.includes('catalog'))).toBe(true);
  });


  it('indexes dynamic query tags into the full-route cache without expanding the structural graph', async () => {
    let renders = 0;
    const record = route('dynamic-query-tag', ['dynamic-query-tag'], {
      renderComponent: async () => {
        currentServerRequest().runtime.queryClient.setData(
          ['product', { slug: 'camera' }],
          { name: 'Camera' },
          { tags: ['product:camera'] }
        );
        return renderElement('h1', {}, `Render ${++renders}`, 'title', 'Title');
      }
    });
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: [], vary: [] };
    const application = createServerApplication({ routes: [record] });

    expect((await application.render('https://vx.test/dynamic-query-tag')).headers.get('x-vx-cache')).toBe('miss');
    expect((await application.render('https://vx.test/dynamic-query-tag')).headers.get('x-vx-cache')).toBe('hit');
    expect(renders).toBe(1);
    expect(await application.invalidateCache({ tags: ['product:camera'] })).toBeGreaterThanOrEqual(1);
    expect((await application.render('https://vx.test/dynamic-query-tag')).headers.get('x-vx-cache')).toBe('miss');
    expect(renders).toBe(2);
    expect(application.renderDependencySnapshot().some((node) => node.tags.includes('product:camera'))).toBe(false);
  });


  it('caches navigation payloads separately and invalidates query -> fragment -> route -> payload', async () => {
    let loaderRuns = 0;
    let loaderRequestPath = '';
    const record = route('payload-catalog', ['payload-catalog'], page('Payload catalog'));
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: [], vary: [] };
    record.loadLoaders = [async () => ({ load: async (context) => { loaderRequestPath = context.request ? new URL(context.request.url).pathname : ''; return { loaderVersion: ++loaderRuns }; } })];
    const application = createServerApplication({
      routes: [record],
      renderManifest: {
        version: 1,
        entryId: record.id,
        fragments: [{
          id: 'fragment:payload-catalog', moduleId: record.id, filePath: record.pagePath!, revision: 'payload-r1',
          queryDependencies: [{ id: 'query:payload-catalog:products', name: 'products', tags: [] }],
          componentDependencies: [], interactive: false
        }]
      }
    });

    const target = 'https://vx.test/_vx/navigation?href=%2Fpayload-catalog';
    const first = await application.render(target);
    expect(first.headers.get('x-vx-payload-cache')).toBe('miss');
    const firstPayload = deserializeServerValue(await first.text()) as { data: { loaderVersion: number } };
    expect(firstPayload.data.loaderVersion).toBe(1);
    expect(loaderRequestPath).toBe('/payload-catalog');

    const second = await application.render(target);
    expect(second.headers.get('x-vx-payload-cache')).toBe('hit');
    expect(loaderRuns).toBe(1);

    expect(await application.invalidateCache({ queries: ['products'] })).toBeGreaterThanOrEqual(1);
    const third = await application.render(target);
    expect(third.headers.get('x-vx-payload-cache')).toBe('miss');
    const thirdPayload = deserializeServerValue(await third.text()) as { data: { loaderVersion: number } };
    expect(thirdPayload.data.loaderVersion).toBe(2);
    expect(application.renderDependencySnapshot().map((node) => node.id)).toContain('payload:payload-catalog');
  });

  it('propagates server-action invalidation into navigation payload cache automatically', async () => {
    let loaderRuns = 0;
    const record = route('action-payload', ['action-payload'], page('Action payload'));
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: [], vary: [] };
    record.loadLoaders = [async () => ({ load: async () => ({ loaderVersion: ++loaderRuns }) })];
    const actionId = 'test:action-payload:invalidate';
    registerServerAction({ id: actionId, name: actionId, parameters: [], authorization: 'public', csrf: 'disabled' }, () => {
      invalidateServerQuery('products');
      return true;
    });
    const application = createServerApplication({
      routes: [record],
      renderManifest: {
        version: 1,
        entryId: record.id,
        fragments: [{
          id: 'fragment:action-payload', moduleId: record.id, filePath: record.pagePath!, revision: 'payload-r1',
          queryDependencies: [{ id: 'query:action-payload:products', name: 'products', tags: [] }],
          componentDependencies: [], interactive: false
        }]
      }
    });
    const target = 'https://vx.test/_vx/navigation?href=%2Faction-payload';
    await (await application.render(target)).text();
    expect((await application.render(target)).headers.get('x-vx-payload-cache')).toBe('hit');
    expect(loaderRuns).toBe(1);

    const actionResponse = await application.handle(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.vx.action+json' },
      body: serializeServerValue({ args: [] })
    }));
    expect(actionResponse.status).toBe(200);
    const actionPayload = deserializeServerValue(await actionResponse.text()) as { invalidation: { queries: string[] } };
    expect(actionPayload.invalidation.queries).toEqual(['products']);

    const after = await application.render(target);
    expect(after.headers.get('x-vx-payload-cache')).toBe('miss');
    expect(loaderRuns).toBe(2);
  });

  it('resolves dynamic module metadata before rendering the SSR document', async () => {
    const product = route('product', ['product'], {
      renderComponent: async () => renderElement('h1', {}, 'Keyboard', 'title', 'Title'),
      resolveMetadata: async () => ({
        title: 'Keyboard', description: 'Mechanical keyboard', image: '/keyboard.png', type: 'product'
      })
    });
    const application = createServerApplication({ routes: [product] });
    const response = await application.render('https://shop.test/product');
    const html = await response.text();
    expect(html).toContain('<title>Keyboard</title>');
    expect(html).toContain('name="description" content="Mechanical keyboard"');
    expect(html).toContain('property="og:type" content="product"');
    expect(html).toContain('property="og:image" content="https://shop.test/keyboard.png"');
  });

  it('commits server-form invalidation through Render Fabric and returns it to enhanced clients', async () => {
    const formId = 'test:profile-form';
    registerServerForm({
      id: formId, name: 'profile', schema: 'Profile', method: 'POST', authorization: 'public', csrf: 'disabled'
    }, {
      schema: schema.object({ name: schema.string().min(2) }),
      method: 'POST', authorization: 'public', csrf: 'disabled', sameOrigin: false,
      action: ({ values }) => {
        invalidateServerTags(['profile']);
        invalidateServerQuery('profile');
        return { ok: true, status: 200, data: values.name };
      }
    });
    const application = createServerApplication({ routes: [route('profile', ['profile'], page('Profile'))] });
    const response = await application.render(`https://vx.test/_vx/form/${encodeURIComponent(formId)}?__vx_return=${encodeURIComponent('/profile')}`, {
      method: 'POST',
      headers: { accept: 'application/json', 'referrer-policy': 'no-referrer' },
      body: new URLSearchParams({ name: 'VX' })
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({
      ok: true,
      invalidation: { tags: ['profile'], queries: ['profile'] }
    }));
  });
});

function page(label: string): VXServerRouteComponentModule {
  return { renderComponent: async () => renderElement('h1', {}, label, 'title', 'Title') };
}

function route(
  id: string,
  segments: string[],
  module: VXServerRouteComponentModule,
  streaming: 'blocking' | 'stream' = 'blocking'
): RuntimeServerRouteRecord {
  const parsed = parseRoutePath(segments);
  return {
    id, ...parsed, pagePath: `/src/pages/${id}.vx`, layoutPaths: [], boundaries: {},
    policy: {
      render: 'server', preload: 'none', hydration: 'full', streaming,
      generation: { mode: 'dynamic', entries: [] }, metadata: {},
      preserve: { state: false, scroll: true, focus: true }
    },
    queries: [], actions: [], score: parsed.score, loadPage: async () => module, loadLayouts: []
  };
}

describe('server fragment cache integration', () => {
  it('caches a fragment independently while the surrounding route stays dynamic', async () => {
    let routeRenders = 0;
    let fragmentRenders = 0;
    const record = route('product-fragment', ['product-fragment'], {
      renderComponent: async (_props, contextValue) => {
        routeRenders += 1;
        const context = contextValue as ServerRenderContext;
        return context.renderFragment({
          id: 'fragment:ProductInfo', revision: 'test-r1', strategy: 'ttl', scope: 'public',
          freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0,
          tags: ['product:camera']
        }, { slug: 'camera' }, async () => renderElement('h1', {}, `Camera ${++fragmentRenders}`, 'title', 'Title'));
      }
    });
    const application = createServerApplication({ routes: [record] });

    expect(await (await application.render('https://vx.test/product-fragment')).text()).toContain('Camera 1');
    expect(await (await application.render('https://vx.test/product-fragment')).text()).toContain('Camera 1');
    expect(routeRenders).toBe(2);
    expect(fragmentRenders).toBe(1);
  });

  it('propagates fragment tags into the full-route cache and invalidates both layers', async () => {
    let routeRenders = 0;
    let fragmentRenders = 0;
    const record = route('cached-product-fragment', ['cached-product-fragment'], {
      renderComponent: async (_props, contextValue) => {
        routeRenders += 1;
        const context = contextValue as ServerRenderContext;
        return context.renderFragment({
          id: 'fragment:ProductInfo', revision: 'test-r1', strategy: 'ttl', scope: 'public',
          freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0,
          tags: ['product:camera']
        }, { slug: 'camera' }, async () => renderElement('h1', {}, `Camera ${++fragmentRenders}`, 'title', 'Title'));
      }
    });
    record.policy.cache = {
      strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: [], vary: []
    };
    const application = createServerApplication({ routes: [record] });

    const first = await application.render('https://vx.test/cached-product-fragment');
    expect(first.headers.get('x-vx-cache')).toBe('miss');
    expect(await first.text()).toContain('Camera 1');
    const second = await application.render('https://vx.test/cached-product-fragment');
    expect(second.headers.get('x-vx-cache')).toBe('hit');
    expect(await second.text()).toContain('Camera 1');
    expect(routeRenders).toBe(1);
    expect(fragmentRenders).toBe(1);

    const invalidated = await application.invalidateCache({ tags: ['product:camera'] });
    expect(invalidated).toBeGreaterThanOrEqual(2);
    const third = await application.render('https://vx.test/cached-product-fragment');
    expect(third.headers.get('x-vx-cache')).toBe('miss');
    expect(await third.text()).toContain('Camera 2');
    expect(routeRenders).toBe(2);
    expect(fragmentRenders).toBe(2);
  });

  it('binds rendered routes to compiler fragment nodes without storing unbounded request cache keys in the graph', async () => {
    const graph = new (await import('../src/runtime/dependency-graph.js')).RenderDependencyGraph();
    const record = route('graph-product', ['graph-product'], {
      renderComponent: async (_props, contextValue) => {
        const context = contextValue as ServerRenderContext;
        return context.renderFragment({
          id: 'fragment:ProductInfo', revision: 'test-r1', strategy: 'ttl', scope: 'public',
          freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['products']
        }, { slug: 'camera' }, async () => renderElement('h1', {}, 'Camera', 'title', 'Title'));
      }
    });
    const application = createServerApplication({
      routes: [record], dependencyGraph: graph,
      renderManifest: {
        version: 1, entryId: 'page',
        fragments: [{
          id: 'fragment:ProductInfo', moduleId: 'ProductInfo', filePath: '/ProductInfo.vx', revision: 'test-r1',
          cache: { strategy: 'ttl', scope: 'public', freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['products'] },
          queryDependencies: [{ id: 'query:ProductInfo:product', name: 'product', tags: ['product:camera'] }],
          componentDependencies: [], interactive: false
        }]
      }
    });

    await (await application.render('https://vx.test/graph-product')).text();
    const invalidation = graph.invalidateTags(['product:camera']);
    expect(invalidation.nodeIds).toEqual(['fragment:ProductInfo', 'query:ProductInfo:product', 'route:graph-product']);
    expect(application.renderDependencySnapshot().every((node) => node.cacheKeys.length === 0)).toBe(true);
  });

});
