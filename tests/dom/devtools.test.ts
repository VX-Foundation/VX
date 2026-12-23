// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  createDevtoolsBridge, currentRoute, inspectDOM, installGlobalDevtoolsBridge, mountDevtoolsOverlay,
  type DevtoolsApplicationManifest, type DevtoolsEvent
} from '@vx-foundation/devtools';
import { createPerformanceTrace, createQuery, derive, QueryClient, state } from '@vx-foundation/runtime/client';
import { matchRoute } from '@vx-foundation/router';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('keeps runtime notifications and measurements working when an observer throws', ({ onTestFinished }) => {
  let receive: ((event: DevtoolsEvent) => void) | undefined;
  const bridge = createDevtoolsBridge('app', {
    send() {},
    subscribe(fn) { receive = fn; return () => { receive = undefined; }; }
  });
  onTestFinished(installGlobalDevtoolsBridge(bridge));
  bridge.subscribe(() => { throw new Error('observer'); });
  const observed = vi.fn();
  bridge.subscribe(observed);
  const count = state(1);
  const double = derive(() => count.value * 2);
  expect(double.value).toBe(2);
  count.value = 2;
  expect(double.value).toBe(4);
  const entry = createPerformanceTrace().measure('hydration', 'mount', 42);
  expect(bridge.snapshot().metrics[0]).toMatchObject({ id: entry.id, category: 'performance', name: 'mount', value: 42, timestamp: expect.any(Number) });
  const remote: DevtoolsEvent = { category: 'memory', type: 'measure', timestamp: 10, sequence: 99, payload: { name: 'heap', value: 24, unit: 'bytes' } };
  receive!(remote);
  expect(observed).toHaveBeenLastCalledWith(remote);
  expect(bridge.snapshot().metrics.at(-1)).toMatchObject({ id: 'memory:heap:99', category: 'memory', timestamp: 10 });
  double.dispose();
  count.dispose();
});

it('uses the router for catch-all paths with and without a tail', () => {
  const route = { id: 'docs', path: '/docs/*rest', layouts: [], render: 'server', hydration: 'full',
    streaming: 'blocking', preload: 'none', generation: 'static', queries: [], actions: [], metadata: {} };
  const routes = [route, { ...route, id: 'archive', path: '/archive/*rest?' }];
  const manifest: DevtoolsApplicationManifest = { version: 1, applicationId: 'app', generatedAt: 0, components: [], routes };
  for (const path of ['/docs', '/docs/a/b', '/archive', '/archive/a/b', '/unrelated']) {
    expect(currentRoute(manifest, path)).toBe(matchRoute(path, routes)?.route);
  }
});

it('tracks each mounted query through input changes and disposal in the Data tab', async ({ onTestFinished }) => {
  vi.stubGlobal('fetch', async () => Response.json({ version: 1, components: [], routes: [] }));
  const bridge = createDevtoolsBridge('app');
  const uninstall = installGlobalDevtoolsBridge(bridge);
  const overlay = mountDevtoolsOverlay({ bridge });
  const client = new QueryClient();
  const order = state(2);
  const mount = (input: () => number) => createQuery(client, {
    name: 'pedido', input, source: (id) => id, policy: { retentionTimeMs: 0 }
  });
  const first = mount(() => 1);
  const second = mount(() => order.value);
  onTestFinished(() => {
    overlay.dispose();
    first.dispose();
    second.dispose();
    order.dispose();
    client.dispose();
    uninstall();
  });
  const queries = () => bridge.snapshot().entities.filter((entry) => entry.category === 'query');
  const shadow = document.querySelector('#vx-devtools-root')!.shadowRoot!;
  const rows = () => shadow.querySelectorAll('.content .entity-list > .entry');
  overlay.open('data');
  await vi.waitFor(() => expect(rows()).toHaveLength(2));
  const survivor = queries().find((entry) => {
    const key = entry.metadata?.['key'];
    return Array.isArray(key) && key[1] === 2;
  });
  expect(survivor).toBeDefined();
  order.value = 1;
  await vi.waitFor(() => expect(queries().map((entry) => entry.metadata?.['key'])).toEqual([['pedido', 1], ['pedido', 1]]));
  first.dispose();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  expect(queries()).toMatchObject([{
    id: survivor!.id, createdAt: survivor!.createdAt, name: 'pedido', status: 'success', metadata: { key: ['pedido', 1] }
  }]);
  expect(second.data).toBe(1);
  second.dispose();
  await vi.waitFor(() => expect(rows()).toHaveLength(0));
});

it('refreshes the closed HUD and inspects individual instances sharing a source', async ({ onTestFinished }) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ version: 1, components: [], routes: [] })));
  document.body.innerHTML = '<main><p data-vx-source="row" data-vx-widget="Text">A</p><p data-vx-source="row" data-vx-widget="Text">B</p></main>';
  const [first, second] = document.querySelectorAll('p');
  const bridge = createDevtoolsBridge('app');
  const overlay = mountDevtoolsOverlay({ bridge });
  onTestFinished(() => overlay.dispose());
  await overlay.refresh();
  const shadow = document.querySelector('#vx-devtools-root')!.shadowRoot!;
  bridge.emit('diagnostic', 'error', 'test', { message: 'broken' });
  await vi.waitFor(() => expect(shadow.querySelector('.status-text')!.textContent).toBe('1 issue'));
  bridge.emit('diagnostic', 'snapshot', undefined, { clear: true });
  await vi.waitFor(() => expect(shadow.querySelector('.status-text')!.textContent).toBe('ready'));
  overlay.open('components');
  const rows = shadow.querySelectorAll<HTMLButtonElement>('.tree-row');
  expect(rows).toHaveLength(2);
  rows[1]!.click();
  expect(shadow.querySelectorAll('.tree-row.selected')).toHaveLength(1);
  const scroll = vi.fn();
  second!.scrollIntoView = scroll;
  Array.from(shadow.querySelectorAll<HTMLButtonElement>('.btn-detail-action')).find((btn) => btn.textContent.includes('Scroll'))!.click();
  expect(scroll).toHaveBeenCalledOnce();
  const id = rows[1]!.dataset['nodeId'];
  first!.before(second!);
  expect(inspectDOM(document)[0]).toMatchObject({ id, sourceId: 'row' });
});
