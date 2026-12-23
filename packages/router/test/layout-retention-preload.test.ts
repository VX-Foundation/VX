// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplicationRouter } from '../src/runtime/client.js';
import {
  shouldBypassSpeculativePreload,
  scheduleEagerRoutePreloads,
  bindRouterDomEvents
} from '../src/runtime/client-dom.js';
import type { RuntimeRouteRecord, VXRouteComponentModule } from '../src/types.js';

describe('layout retention & network-aware prefetching', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    history.replaceState({}, '', '/');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  it('retains common layout instances and local DOM state across sibling sub-routes', async () => {
    const root = document.getElementById('app')!;
    let layoutMountCount = 0;
    let layoutDisposeCount = 0;
    let pageAnalyticsDisposeCount = 0;
    let pageSettingsMountCount = 0;

    let layoutHeaderElement: HTMLElement | null = null;

    const dashboardLayoutModule: VXRouteComponentModule = {
      createComponent(_props, _runtime, _outputs, content = {}) {
        layoutMountCount += 1;
        const node = document.createDocumentFragment();
        const header = document.createElement('header');
        header.id = 'dashboard-header';
        header.textContent = 'Dashboard Header';
        layoutHeaderElement = header;
        node.appendChild(header);

        const routeContent = content['route'];
        const child = typeof routeContent === 'function' ? (routeContent() as { node: Node; cleanup(): void }) : undefined;
        if (child) node.appendChild(child.node);

        return {
          node,
          ctx: { layoutId: 'dashboard' },
          mount: () => undefined,
          dispose: () => {
            layoutDisposeCount += 1;
            child?.cleanup();
            header.remove();
          }
        };
      }
    };

    const analyticsPageModule: VXRouteComponentModule = {
      createComponent() {
        const node = document.createDocumentFragment();
        const main = document.createElement('main');
        main.textContent = 'Analytics Content';
        node.appendChild(main);
        return {
          node,
          ctx: {},
          dispose: () => {
            pageAnalyticsDisposeCount += 1;
            main.remove();
          }
        };
      }
    };

    const settingsPageModule: VXRouteComponentModule = {
      createComponent() {
        pageSettingsMountCount += 1;
        const node = document.createDocumentFragment();
        const main = document.createElement('main');
        main.textContent = 'Settings Content';
        node.appendChild(main);
        return {
          node,
          ctx: {},
          mount: () => undefined,
          dispose: () => {
            main.remove();
          }
        };
      }
    };

    const aboutPageModule: VXRouteComponentModule = {
      createComponent() {
        const node = document.createDocumentFragment();
        const main = document.createElement('main');
        main.textContent = 'About Content';
        node.appendChild(main);
        return { node, ctx: {}, dispose: () => main.remove() };
      }
    };

    const analyticsRoute: RuntimeRouteRecord = {
      id: 'analytics',
      path: '/dashboard/analytics',
      segments: [{ kind: 'static', value: 'dashboard' }, { kind: 'static', value: 'analytics' }],
      parameters: [],
      pagePath: '/src/pages/dashboard/analytics.vx',
      layoutPaths: ['/src/pages/dashboard/_layout.vx'],
      boundaries: {},
      policy: {
        render: 'client',
        preload: 'none',
        hydration: 'islands',
        streaming: 'blocking',
        generation: { mode: 'dynamic', entries: [] },
        metadata: { title: 'Analytics' },
        preserve: { state: false, scroll: true, focus: true }
      },
      queries: [],
      actions: [],
      score: 200,
      loadPage: async () => analyticsPageModule,
      loadLayouts: [async () => dashboardLayoutModule]
    };

    const settingsRoute: RuntimeRouteRecord = {
      id: 'settings',
      path: '/dashboard/settings',
      segments: [{ kind: 'static', value: 'dashboard' }, { kind: 'static', value: 'settings' }],
      parameters: [],
      pagePath: '/src/pages/dashboard/settings.vx',
      layoutPaths: ['/src/pages/dashboard/_layout.vx'],
      boundaries: {},
      policy: {
        render: 'client',
        preload: 'none',
        hydration: 'islands',
        streaming: 'blocking',
        generation: { mode: 'dynamic', entries: [] },
        metadata: { title: 'Settings' },
        preserve: { state: false, scroll: true, focus: true }
      },
      queries: [],
      actions: [],
      score: 200,
      loadPage: async () => settingsPageModule,
      loadLayouts: [async () => dashboardLayoutModule]
    };

    const aboutRoute: RuntimeRouteRecord = {
      id: 'about',
      path: '/about',
      segments: [{ kind: 'static', value: 'about' }],
      parameters: [],
      pagePath: '/src/pages/about.vx',
      layoutPaths: [],
      boundaries: {},
      policy: {
        render: 'client',
        preload: 'none',
        hydration: 'islands',
        streaming: 'blocking',
        generation: { mode: 'dynamic', entries: [] },
        metadata: { title: 'About' },
        preserve: { state: false, scroll: true, focus: true }
      },
      queries: [],
      actions: [],
      score: 100,
      loadPage: async () => aboutPageModule,
      loadLayouts: []
    };

    const router = createApplicationRouter({
      root,
      routes: [analyticsRoute, settingsRoute, aboutRoute]
    });

    history.replaceState({}, '', '/dashboard/analytics');
    await router.start();

    expect(layoutMountCount).toBe(1);
    expect(layoutDisposeCount).toBe(0);
    expect(root.textContent).toContain('Dashboard Header');
    expect(root.textContent).toContain('Analytics Content');
    expect(layoutHeaderElement).not.toBeNull();

    // Mutate state on the layout DOM (e.g. simulated sidebar toggle / input value)
    layoutHeaderElement!.dataset['activeTab'] = 'metrics';

    // Navigate to sibling sub-route sharing the same dashboard layout
    await router.navigate('/dashboard/settings');

    // Layout should be RETAINED: NOT re-created, NOT disposed
    expect(layoutMountCount).toBe(1);
    expect(layoutDisposeCount).toBe(0);
    // Old page was disposed
    expect(pageAnalyticsDisposeCount).toBe(1);
    // New page was mounted
    expect(pageSettingsMountCount).toBe(1);

    // Layout DOM identity and state were preserved
    expect(document.getElementById('dashboard-header')).toBe(layoutHeaderElement);
    expect(layoutHeaderElement!.dataset['activeTab']).toBe('metrics');

    // Content outlet has swapped to the settings page
    expect(root.textContent).toContain('Dashboard Header');
    expect(root.textContent).toContain('Settings Content');
    expect(root.textContent).not.toContain('Analytics Content');

    // Navigating away from /dashboard to /about (which does not share the layout)
    await router.navigate('/about');

    // Now the dashboard layout is cleanly disposed
    expect(layoutDisposeCount).toBe(1);
    expect(root.textContent).toBe('About Content');

    router.dispose();
  });

  it('bypasses speculative preloading on saveData or slow connection (2g/slow-2g)', () => {
    const win = window as any;

    // Normal fast connection
    win.navigator.connection = { saveData: false, effectiveType: '4g' };
    expect(shouldBypassSpeculativePreload(win)).toBe(false);

    // User data saver enabled
    win.navigator.connection = { saveData: true, effectiveType: '4g' };
    expect(shouldBypassSpeculativePreload(win)).toBe(true);

    // Slow connection (2g)
    win.navigator.connection = { saveData: false, effectiveType: '2g' };
    expect(shouldBypassSpeculativePreload(win)).toBe(true);

    // Slow connection (slow-2g)
    win.navigator.connection = { saveData: false, effectiveType: 'slow-2g' };
    expect(shouldBypassSpeculativePreload(win)).toBe(true);

    // 3g connection (allowed)
    win.navigator.connection = { saveData: false, effectiveType: '3g' };
    expect(shouldBypassSpeculativePreload(win)).toBe(false);

    // Test that scheduleEagerRoutePreloads skips when saveData is active
    win.navigator.connection = { saveData: true, effectiveType: '4g' };
    const preloadSpy = vi.fn();
    const eagerRoute: RuntimeRouteRecord = {
      id: 'eager',
      path: '/eager',
      segments: [{ kind: 'static', value: 'eager' }],
      parameters: [],
      layoutPaths: [],
      loadLayouts: [],
      boundaries: {},
      policy: {
        render: 'client',
        preload: 'eager',
        hydration: 'islands',
        streaming: 'blocking',
        generation: { mode: 'dynamic', entries: [] },
        metadata: {},
        preserve: { state: false, scroll: true, focus: true }
      },
      queries: [],
      actions: [],
      score: 100
    };
    scheduleEagerRoutePreloads([eagerRoute], '', win, preloadSpy);
    expect(preloadSpy).not.toHaveBeenCalled();

    delete win.navigator.connection;
  });

  it('debounces hover intent prefetch and cancels on rapid pointerout', async () => {
    vi.useFakeTimers();
    const onPreload = vi.fn();
    const win = window as any;
    win.navigator.connection = { saveData: false, effectiveType: '4g' };

    const routes: RuntimeRouteRecord[] = [{
      id: 'details',
      path: '/details',
      segments: [{ kind: 'static', value: 'details' }],
      parameters: [],
      layoutPaths: [],
      loadLayouts: [],
      boundaries: {},
      policy: {
        render: 'client',
        preload: 'intent',
        hydration: 'islands',
        streaming: 'blocking',
        generation: { mode: 'dynamic', entries: [] },
        metadata: {},
        preserve: { state: false, scroll: true, focus: true }
      },
      queries: [],
      actions: [],
      score: 100
    }];

    const anchor = document.createElement('a');
    anchor.href = `${window.location.origin}/details`;
    anchor.textContent = 'Details';
    document.body.appendChild(anchor);

    const cleanup = bindRouterDomEvents({
      windowTarget: window,
      documentTarget: document,
      basePath: '',
      routes,
      hasBlockers: () => false,
      consumeRestoringBlockedHistory: () => false,
      getCurrentLocation: () => undefined,
      onScheduleNavigation: () => undefined,
      onScheduleHashNavigation: () => undefined,
      onSchedulePreload: onPreload
    });

    // 1. Brief mouse swipe: pointerover then pointerout before 65ms
    anchor.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    vi.advanceTimersByTime(30);
    anchor.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
    vi.advanceTimersByTime(100);
    expect(onPreload).not.toHaveBeenCalled();

    // 2. Sustained hover: pointerover for > 65ms
    anchor.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    vi.advanceTimersByTime(70);
    expect(onPreload).toHaveBeenCalledTimes(1);
    expect(onPreload).toHaveBeenCalledWith(new URL(`${window.location.origin}/details`));

    // 3. Focusin (keyboard navigation): triggers immediately without debounce delay
    anchor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(onPreload).toHaveBeenCalledTimes(2);

    cleanup();
    anchor.remove();
    delete win.navigator.connection;
    vi.useRealTimers();
  });
});
