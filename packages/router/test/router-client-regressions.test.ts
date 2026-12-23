// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplicationRouter } from '../src/runtime/client.js';
import type { RuntimeRouteRecord, VXRouteComponentModule } from '../src/types.js';

function module(label: string): VXRouteComponentModule {
  return {
    createComponent() {
      const node = document.createDocumentFragment();
      const main = document.createElement('main');
      main.textContent = label;
      node.appendChild(main);
      return { node, ctx: {}, dispose() { main.remove(); } };
    }
  };
}

function route(id: string, path: string, label: string, load = async () => module(label)): RuntimeRouteRecord {
  const segment = path === '/' ? [] : [{ kind: 'static' as const, value: path.slice(1) }];
  return {
    id, path, segments: segment, parameters: [], pagePath: `/src/pages/${id}.vx`, layoutPaths: [], boundaries: {},
    policy: { render: 'client', preload: 'none', hydration: 'islands', streaming: 'blocking', generation: { mode: 'dynamic', entries: [] }, metadata: { title: label }, preserve: { state: false, scroll: true, focus: true } },
    queries: [], actions: [], score: segment.length * 100, loadPage: load, loadLayouts: []
  };
}

describe('client route data freshness', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    history.replaceState({}, '', '/');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  it('runs the route loader again every time the route is visited', async () => {
    let runs = 0;
    const about = route('about', '/about', 'About');
    about.loadLoaders = [async () => ({ load: async () => ({ run: ++runs }) })];
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [about, route('root', '/', 'Home')] });
    await router.start();
    await router.navigate('/about');
    expect(runs).toBe(1);
    await router.navigate('/');
    await router.navigate('/about');
    expect(runs).toBe(2);
    router.dispose();
  });

  it('commits a navigation repeated while the same route is still loading', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = route('slow', '/slow', 'Slow', async () => { await gate; return module('Slow'); });
    const errors: unknown[] = [];
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [slow, route('root', '/', 'Home')], onError: (error) => { errors.push(error); } });
    await router.start();
    const first = router.navigate('/slow').catch((error: unknown) => error);
    await Promise.resolve();
    const second = router.navigate('/slow');
    release();
    await first;
    await second;
    expect(root.textContent).toBe('Slow');
    expect(router.current?.id).toBe('slow');
    expect(errors).toEqual([]);
    router.dispose();
  });
});

describe('client routes under a locale prefix', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  it('matches an address that carries a locale and keeps the locale on later navigations', async () => {
    history.replaceState({}, '', '/pt-BR/about');
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({
      root,
      routes: [route('about', '/about', 'About'), route('contact', '/contact', 'Contact'), route('root', '/', 'Home')],
      i18n: { locales: ['en', 'pt-BR'] }
    });
    await router.start();
    expect(root.textContent).toBe('About');
    expect(location.pathname).toBe('/pt-BR/about');

    await router.navigateRoute('contact');
    expect(root.textContent).toBe('Contact');
    expect(location.pathname).toBe('/pt-BR/contact');

    await router.navigate('/en');
    expect(root.textContent).toBe('Home');
    expect(location.pathname).toBe('/en');

    await router.navigate('/about');
    expect(root.textContent).toBe('About');
    expect(location.pathname).toBe('/about');
    router.dispose();
  });

  it('does not treat the first segment as a locale when none is configured', async () => {
    history.replaceState({}, '', '/pt-BR/about');
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('root', '/', 'Home')] });
    await router.start();
    expect(root.textContent).not.toBe('About');
    router.dispose();
  });
});
