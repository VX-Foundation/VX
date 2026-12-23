import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE_POLICY } from '../src/build/config.js';
import { VXMiddlewareResponse, createServerApplication } from '../src/server.js';
import type { RuntimeServerRouteRecord } from '../src/types.js';

function page(path: string, render: (context: unknown) => string, policy: Partial<RuntimeServerRouteRecord['policy']> = {}): RuntimeServerRouteRecord {
  const name = path.slice(1);
  return {
    id: `route:${path}`, name, path, score: 100,
    segments: [{ kind: 'static', value: name }], parameters: [], layoutPaths: [],
    pagePath: `/src/pages/${name}.vx`, boundaries: {},
    policy: { ...DEFAULT_ROUTE_POLICY, render: 'server', ...policy },
    queries: [], actions: [], loadLayouts: [],
    loadPage: async () => ({ async renderComponent(_props: unknown, context: unknown) { return render(context); } })
  };
}

describe('application middleware coverage', () => {
  const app = createServerApplication({
    routes: [page('/admin', () => '<h1>Secret admin</h1>')],
    middleware: {
      config: { matcher: ['/admin'] },
      handler: () => new Response('Unauthorized', { status: 401 })
    }
  });

  it('guards the page under an encoded spelling of its path', async () => {
    expect((await app.render('/admin')).status).toBe(401);
    const encoded = await app.render('/%61dmin');
    expect(encoded.status).toBe(401);
    expect(await encoded.text()).not.toContain('Secret admin');
  });

  it('guards the navigation payload of the page', async () => {
    const payload = await app.render('/_vx/navigation?href=%2Fadmin');
    expect(payload.status).toBe(401);
    expect(await payload.text()).not.toContain('Secret admin');
  });

  it('turns a middleware redirect into a navigation redirect', async () => {
    const redirecting = createServerApplication({
      routes: [page('/admin', () => '<h1>Secret admin</h1>')],
      middleware: { config: { matcher: ['/admin'] }, handler: () => VXMiddlewareResponse.redirect('/login', 307) }
    });
    const payload = await redirecting.render('/_vx/navigation?href=%2Fadmin');
    expect(payload.status).toBe(200);
    const text = await payload.text();
    expect(text).toContain('/login');
    expect(text).not.toContain('Secret admin');
  });
});

describe('language negotiation', () => {
  it('does not fail the request on a malformed locale cookie', async () => {
    const app = createServerApplication({
      routes: [page('/products', () => '<h1>Products</h1>')],
      i18n: { locales: ['en', 'pt-BR'], defaultLocale: 'en' }
    });
    const response = await app.render('/products', { headers: { cookie: 'VX_LOCALE=%E0%A4%A' } });
    expect(response.status).toBe(200);
  });

  it('keeps one cached page per negotiated language', async () => {
    let renders = 0;
    const app = createServerApplication({
      routes: [page('/products', () => { renders += 1; return '<h1>Products</h1>'; }, { cache: { strategy: 'ttl', scope: 'public', freshSeconds: 60, staleSeconds: 0, staleIfErrorSeconds: 0, tags: [], vary: [] } } as never)],
      i18n: { locales: ['en', 'pt-BR'], defaultLocale: 'en' }
    });
    const visit = async (language: string): Promise<string> => (await app.render('/products', { headers: { 'accept-language': language } })).text();
    expect(await visit('pt-BR')).toContain('<html lang="pt-BR">');
    expect(await visit('pt-BR')).toContain('<html lang="pt-BR">');
    expect(renders).toBe(1);
    expect(await visit('en')).toContain('<html lang="en">');
    expect(renders).toBe(2);
  });
});

describe('navigation payload language', () => {
  function localizedApp() {
    const products = page('/products', () => '<h1>Products</h1>');
    products.loadLoaders = [async () => ({ load: async (context: { locals?: Readonly<Record<string, unknown>> }) => ({ language: context.locals?.['locale'] }) })] as never;
    return createServerApplication({ routes: [products], i18n: { locales: ['en', 'pt-BR'], defaultLocale: 'en' } });
  }

  it('loads the page data in the language negotiated for the visitor', async () => {
    const payload = await localizedApp().render('/_vx/navigation?href=%2Fproducts', { headers: { 'accept-language': 'pt-BR' } });
    expect(payload.status).toBe(200);
    expect(await payload.text()).toContain('pt-BR');
  });

  it('resolves a page addressed with its language prefix', async () => {
    const payload = await localizedApp().render('/_vx/navigation?href=%2Fpt-BR%2Fproducts');
    expect(payload.status).toBe(200);
    expect(await payload.text()).toContain('pt-BR');
  });
});

describe('disk page cache', () => {
  it('deletes the file of a page evicted from the cache', async () => {
    const { mkdtempSync, readdirSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { FileSystemRenderCacheStore, createRenderCacheEntry } = await import('../src/server.js');
    const cacheDir = mkdtempSync(join(tmpdir(), 'vx-isr-'));
    try {
      const store = new FileSystemRenderCacheStore({ cacheDir, maxEntries: 2 });
      for (const name of ['a', 'b', 'c', 'd']) {
        store.set(`key:${name}`, createRenderCacheEntry({ key: `key:${name}`, pathname: `/${name}`, body: name, status: 200, headers: [], createdAt: Date.now() }));
      }
      expect(store.get('key:a')).toBeUndefined();
      expect(store.get('key:d')?.body).toBe('d');
      expect(readdirSync(cacheDir).filter((file) => file.endsWith('.isr.json'))).toHaveLength(2);
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
    }
  });
});
