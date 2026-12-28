// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplicationRouter } from '../src/runtime/client.js';
import { serializeServerValue } from '@vx-foundation/runtime/client';
import type { RuntimeRouteRecord, VXRouteComponentModule } from '../src/types.js';

function module(label: string): VXRouteComponentModule {
  return {
    createComponent() {
      const node = document.createDocumentFragment();
      const main = document.createElement('main');
      main.tabIndex = -1;
      main.textContent = label;
      node.appendChild(main);
      return { node, ctx: {}, dispose() { main.remove(); } };
    }
  };
}

function hydrationAwareModule(label: string): VXRouteComponentModule {
  return {
    createComponent(_props, runtime) {
      const hydration = runtime?.['hydration'] as { claimComment(value: string): Comment } | undefined;
      hydration?.claimComment('vx:regression-missing-marker');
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

describe('application router', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    history.replaceState({}, '', '/');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  it('keeps the page on screen when asked, and hands back how to dispose it', async () => {
    const root = document.getElementById('app')!;
    let disposed = 0;
    const page: VXRouteComponentModule = {
      createComponent() {
        const node = document.createDocumentFragment();
        const main = document.createElement('main');
        main.textContent = 'Home';
        node.appendChild(main);
        return { node, ctx: {}, dispose() { disposed += 1; main.remove(); } };
      }
    };
    const router = createApplicationRouter({ root, routes: [route('root', '/', 'Home', async () => page)] });
    await router.start();
    const finish = router.dispose({ preserveDOM: true });
    // Another application takes the place of this one; until it does, the page is still there.
    expect(root.textContent).toBe('Home');
    expect(disposed).toBe(0);
    finish();
    finish();
    expect(disposed).toBe(1);
    // Disposing again, or without keeping the page, leaves nothing to finish.
    expect(() => router.dispose({ preserveDOM: true })()).not.toThrow();
    expect(disposed).toBe(1);

    const plain = createApplicationRouter({ root, routes: [route('root', '/', 'Home', async () => page)] });
    await plain.start();
    plain.dispose()();
    expect(disposed).toBe(2);
  });

  it('mounts routes and updates metadata through client navigation', async () => {
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('root', '/', 'Home')] });
    await router.start();
    expect(root.textContent).toBe('Home');
    const startupNames = router.performance.snapshot().entries.map((entry) => entry.name);
    expect(startupNames).toEqual(expect.arrayContaining(['router.start', 'match route', 'load route modules and data', 'commit route']));
    await router.navigate('/about');
    expect(root.textContent).toBe('About');
    expect(document.title).toBe('About');
    expect(router.current?.id).toBe('about');
    expect(router.performance.snapshot().entries.some((entry) => entry.name === 'navigate' && entry.metadata?.['status'] === 'committed')).toBe(true);
    router.dispose();
  });



  it('does not reuse a disposed hydration registry after the initial route commits', async () => {
    const root = document.getElementById('app')!;
    root.setAttribute('data-vx-ssr', 'root');
    const home = route('root', '/', 'Home', async () => hydrationAwareModule('Home'));
    const about = route('about', '/about', 'About', async () => hydrationAwareModule('About'));
    const errors: unknown[] = [];
    const router = createApplicationRouter({ root, routes: [about, home], onError: (error) => { errors.push(error); } });
    await router.start();
    await router.navigate('/about');
    expect(root.textContent).toBe('About');
    expect(router.current?.id).toBe('about');
    expect(errors).toEqual([]);
    router.dispose();
  });

  it('intercepts internal Link clicks after hydration and commits the target route', async () => {
    const root = document.getElementById('app')!;
    root.setAttribute('data-vx-ssr', 'root');
    const home = route('root', '/', 'Home', async () => hydrationAwareModule('Home'));
    const about = route('about', '/about', 'About', async () => hydrationAwareModule('About'));
    const router = createApplicationRouter({ root, routes: [about, home] });
    await router.start();
    const link = document.createElement('a');
    link.href = '/about';
    link.textContent = 'About';
    root.appendChild(link);
    link.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(root.textContent).toContain('About');
    expect(router.current?.id).toBe('about');
    expect(window.location.pathname).toBe('/about');
    router.dispose();
  });

  it('uses a server navigation payload for server-rendered route transitions when enabled', async () => {
    const about = route('about', '/about', 'About');
    about.policy.render = 'server';
    let localLoaderRuns = 0;
    about.loadLoaders = [async () => ({ load: async () => ({ local: ++localLoaderRuns }) })];
    const fetchMock = vi.fn(async () => new Response(serializeServerValue({
      version: 1,
      routeId: 'about',
      href: '/about',
      data: { source: 'server-payload' },
      queries: { version: 1, queries: [] },
      fragmentIds: [],
      tags: []
    }), { status: 200 }));
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({
      root,
      routes: [about, route('root', '/', 'Home')],
      navigationPayloads: true,
      window: Object.assign(window, { fetch: fetchMock })
    });
    await router.start();
    await router.navigate('/about');
    expect(root.textContent).toBe('About');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls as unknown[][])[0]?.[0])).toContain('/_vx/navigation?href=%2Fabout');
    expect(localLoaderRuns).toBe(0);
    router.dispose();
  });

  it('keeps the active route visible while the next route is loading', async () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const slowRoute = route('slow', '/slow', 'Slow', async () => { await slow; return module('Slow'); });
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [slowRoute, route('root', '/', 'Home')] });
    await router.start();
    const pending = router.navigate('/slow');
    await Promise.resolve();
    expect(root.textContent).toBe('Home');
    release();
    await pending;
    expect(root.textContent).toBe('Slow');
    router.dispose();
  });

  it('preserves the active route when the next route fails to load', async () => {
    const brokenRoute = route('broken', '/broken', 'Broken', async () => { throw new Error('load failed'); });
    const root = document.getElementById('app')!;
    const onError = vi.fn();
    const router = createApplicationRouter({ root, routes: [brokenRoute, route('root', '/', 'Home')], onError });
    await router.start();
    await router.navigate('/broken');
    expect(root.textContent).toBe('Home');
    expect(router.current?.id).toBe('root');
    expect(onError).toHaveBeenCalled();
    router.dispose();
  });

  it('cancels stale navigations before they replace the active route', async () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const slowRoute = route('slow', '/slow', 'Slow', async () => { await slow; return module('Slow'); });
    const fastRoute = route('fast', '/fast', 'Fast');
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [slowRoute, fastRoute, route('root', '/', 'Home') ] });
    await router.start();
    const first = router.navigate('/slow');
    await Promise.resolve();
    const firstTransaction = router.currentTransaction!;
    const second = router.navigate('/fast');
    const secondTransaction = router.currentTransaction!;
    release();
    await Promise.all([first, second]);
    expect(firstTransaction.status).toBe('cancelled');
    expect(secondTransaction.status).toBe('committed');
    expect(root.textContent).toBe('Fast');
    router.dispose();
  });

  it('exposes a committed transaction and emits its lifecycle to DevTools', async () => {
    const bridgeKey = Symbol.for('vx.devtools.bridge');
    const globalRecord = globalThis as Record<PropertyKey, unknown>;
    const previousBridge = globalRecord[bridgeKey];
    const bridge = { emit: vi.fn() };
    globalRecord[bridgeKey] = bridge;
    try {
      const root = document.getElementById('app')!;
      const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('root', '/', 'Home')] });
      await router.start();
      await router.navigate('/about');
      expect(router.currentTransaction?.status).toBe('committed');
      expect(router.currentTransaction?.url.pathname).toBe('/about');
      const navigationEvents = bridge.emit.mock.calls.filter(([category]) => category === 'navigation');
      expect(navigationEvents.some(([, type]) => type === 'register')).toBe(true);
      expect(navigationEvents.some(([, type, , payload]) => type === 'update' && (payload as { status?: string }).status === 'committed')).toBe(true);
      router.dispose();
    } finally {
      if (previousBridge === undefined) delete globalRecord[bridgeKey];
      else globalRecord[bridgeKey] = previousBridge;
    }
  });

  it('handles hash-only links without reloading the route module', async () => {
    const loadHome = vi.fn(async () => module('Home'));
    const home = route('root', '/', 'Home', loadHome);
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [home] });
    await router.start();
    const target = document.createElement('section');
    target.id = 'details';
    const scrollIntoView = vi.fn();
    target.scrollIntoView = scrollIntoView;
    const link = document.createElement('a');
    link.href = '/#details';
    link.textContent = 'Details';
    root.append(target, link);
    link.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadHome).toHaveBeenCalledTimes(1);
    expect(router.current?.hash).toBe('#details');
    expect(window.location.hash).toBe('#details');
    expect(scrollIntoView).toHaveBeenCalled();
    router.dispose();
  });

  it('reloads route data when only the query string changes', async () => {
    let loadRuns = 0;
    const about = route('about', '/about', 'About', async () => { loadRuns += 1; return module('About'); });
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [about, route('root', '/', 'Home')] });
    await router.start();
    await router.navigate('/about?tab=overview');
    await router.navigate('/about?tab=activity');
    expect(loadRuns).toBe(2);
    expect(router.current?.url.search).toBe('?tab=activity');
    router.dispose();
  });

  it('writes push and replace navigation state with VX history metadata', async () => {
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('root', '/', 'Home')] });
    await router.start();
    await router.navigate('/about', { state: { source: 'push' } });
    expect(window.history.state.source).toBe('push');
    expect(typeof window.history.state.__vxRouteKey).toBe('string');
    expect(window.history.state.__vxHistoryIndex).toBe(1);
    await router.navigate('/', { history: 'replace', state: { source: 'replace' } });
    expect(window.location.pathname).toBe('/');
    expect(window.history.state.source).toBe('replace');
    expect(window.history.state.__vxHistoryIndex).toBe(1);
    router.dispose();
  });

  it('synchronizes browser back and forward with route transactions', async () => {
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('contact', '/contact', 'Contact'), route('root', '/', 'Home')] });
    await router.start();
    await router.navigate('/about');
    await router.navigate('/contact');
    window.history.back();
    await vi.waitFor(() => {
      expect(router.current?.id).toBe('about');
      expect(router.currentTransaction?.status).toBe('committed');
    }, { timeout: 2_000, interval: 10 });
    window.history.forward();
    await vi.waitFor(() => {
      expect(router.current?.id).toBe('contact');
      expect(router.currentTransaction?.status).toBe('committed');
    }, { timeout: 2_000, interval: 10 });
    router.dispose();
  });

  it('rolls a blocked browser back navigation forward to the committed route', async () => {
    const root = document.getElementById('app')!;
    const router = createApplicationRouter({ root, routes: [route('about', '/about', 'About'), route('contact', '/contact', 'Contact'), route('root', '/', 'Home')] });
    await router.start();
    await router.navigate('/about');
    await router.navigate('/contact');
    const unblock = router.block(() => false);
    window.history.back();
    await vi.waitFor(() => {
      expect(window.location.pathname).toBe('/contact');
      expect(router.current?.id).toBe('contact');
      expect(router.currentTransaction?.status).toBe('cancelled');
    }, { timeout: 2_000, interval: 10 });
    unblock();
    router.dispose();
  });

  it('commits not-found navigation without replacing it with a blank route', async () => {
    const root = document.getElementById('app')!;
    const onNotFound = vi.fn();
    const router = createApplicationRouter({ root, routes: [route('root', '/', 'Home')], onNotFound });
    await router.start();
    await router.navigate('/missing?source=test');
    expect(onNotFound).toHaveBeenCalledTimes(1);
    expect(router.current?.id).toBe('__vx_not_found__');
    expect(router.currentTransaction?.status).toBe('committed');
    expect(window.location.pathname).toBe('/missing');
    expect(window.location.search).toBe('?source=test');
    router.dispose();
  });

  it('connects View Transitions API with parallel slot transitions and optimistic navigation', async () => {
    const root = document.getElementById('app')!;
    const transitionSpy = vi.fn((cb: () => Promise<void>) => {
      return {
        finished: Promise.resolve(),
        updateCallbackDone: cb(),
        skipTransition: () => undefined
      };
    });
    (document as any).startViewTransition = transitionSpy;

    const feedRoute = route('feed', '/feed', 'Feed');
    feedRoute.policy.navigation = { trailingSlash: 'preserve', caseSensitive: false, announce: true, viewTransition: true };

    const router = createApplicationRouter({
      root,
      routes: [feedRoute, route('root', '/', 'Home')]
    });

    await router.start();

    // Navigate to feed with view transition and optimistic type
    await router.navigate('/feed', {
      viewTransition: true,
      transitionTypes: ['optimistic-feed'],
      optimistic: true
    });

    expect(transitionSpy).toHaveBeenCalled();
    expect(router.current?.id).toBe('feed');

    delete (document as any).startViewTransition;
    router.dispose();
  });

  it('orchestrates commitRouteDOM with slotName and transition types for parallel routes (@modal)', async () => {
    let capturedTypes: string | undefined;
    let capturedSlot: string | undefined;

    (document as any).startViewTransition = (cb: () => Promise<void>) => {
      capturedTypes = document.documentElement.dataset['vxRouteTransitionTypes'];
      capturedSlot = document.documentElement.dataset['vxRouteSlot'];
      return {
        finished: Promise.resolve(),
        updateCallbackDone: cb(),
        skipTransition: () => undefined
      };
    };

    const modalRoute = route('photo-modal', '/photo/123', 'Photo Modal');

    const { commitRouteDOM } = await import('../src/runtime/client-dom.js');
    const controller = new AbortController();

    // Opening slot @modal
    await commitRouteDOM(modalRoute, () => undefined, controller.signal, document, {
      viewTransition: true,
      slotName: 'modal',
      isInterception: true
    });

    expect(capturedTypes).toBe('slot-open slot-modal');
    expect(capturedSlot).toBe('modal');
    // Ensure dataset cleaned up after transition
    expect(document.documentElement.dataset['vxRouteSlot']).toBeUndefined();

    // Closing slot @modal (dismissal)
    await commitRouteDOM(modalRoute, () => undefined, controller.signal, document, {
      viewTransition: true,
      slotName: 'modal',
      isDismissal: true
    });

    expect(capturedTypes).toBe('slot-close slot-modal');
    expect(document.documentElement.dataset['vxRouteSlot']).toBeUndefined();

    delete (document as any).startViewTransition;
  });
});
