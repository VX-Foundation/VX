import { describe, expect, it } from 'vitest';
import { derive, effect, state } from '../src/state.js';
import { scheduleTask } from '../src/scheduler.js';
import { scopeCss } from '../src/styling.js';
import { QueryClient, createAction, createQuery } from '../src/client.js';
import {
  createRequestRuntime,
  createServerRenderContext,
  dispatchServerAction,
  registerServerAction,
  renderIsland,
  renderResumableBoundary,
  serializeServerValue,
  type ServerFragmentCacheDescriptor,
  type ServerFragmentCacheEntry,
  type ServerFragmentCacheStore
} from '../src/server.js';

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('reactivity', () => {
  it('keeps notifying the readers of a derived value after its compute threw', async () => {
    const source = state(0);
    const doubled = derive(() => { if (source.value === 0) throw new Error('zero'); return source.value * 2; });
    const seen: Array<number | string> = [];
    const reader = effect(() => { try { seen.push(doubled.value); } catch { seen.push('error'); } });
    source.value = 5;
    await tick();
    source.value = 6;
    await tick();
    expect(seen).toEqual(['error', 10, 12]);
    reader.dispose();
  });

  it('settles a task scheduled with a signal that was already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const task = scheduleTask(() => undefined, { signal: controller.signal });
    await expect(Promise.race([task.finished.then(() => 'settled', () => 'settled'), tick(100).then(() => 'pending')])).resolves.toBe('settled');
  });
});

describe('queries', () => {
  it('does not spin while a query is disabled', async () => {
    const client = new QueryClient();
    let checks = 0;
    const resource = createQuery(client, { name: 'disabled-query', input: () => 1, enabled: () => { checks += 1; return false; }, source: async () => 1 });
    await tick(30);
    expect(checks).toBeLessThan(5);
    expect(resource.paused).toBe(true);
    resource.dispose();
  });

  it('starts a new execution when a key is observed again while its aborted fetch is still in flight', async () => {
    const client = new QueryClient();
    let calls = 0;
    const descriptor = { name: 'reobserved', input: () => 1, source: async () => { calls += 1; await tick(20); return `value-${calls}`; } };
    const first = createQuery(client, descriptor);
    await tick(1);
    first.dispose();
    const second = createQuery(client, descriptor);
    await tick(80);
    expect(second.status).toBe('success');
    expect(second.loading).toBe(false);
    expect(calls).toBe(2);
    second.dispose();
  });
});

describe('actions', () => {
  it('fails with a timeout when the handler never settles', async () => {
    const action = createAction(() => new Promise<void>(() => undefined), { name: 'stuck', timeoutMs: 20 });
    const outcome = await Promise.race([Promise.resolve(action()).then(() => 'resolved', (error: Error) => error.name), tick(300).then(() => 'pending')]);
    expect(outcome).toBe('TimeoutError');
    expect(action.status).toBe('error');
    expect(action.running).toBe(false);
  });

  it('checks every member of a union parameter type', async () => {
    const id = 'test:union-parameter';
    let received: unknown = 'never-called';
    registerServerAction({ id, name: id, parameters: [{ name: 'label', type: 'String | null', optional: false }], authorization: 'public', csrf: 'disabled' }, (label: unknown) => { received = label; return 'ok'; });
    const call = (args: unknown[]): Promise<Response> => dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(id)}`, {
      method: 'POST', headers: { 'content-type': 'application/vnd.vx.action+json' }, body: serializeServerValue({ args })
    }), { expectedOrigin: 'https://vx.test' });
    expect((await call([{ evil: 42 }])).status).toBe(400);
    expect(received).toBe('never-called');
    expect((await call([null])).status).toBe(200);
    expect((await call(['text'])).status).toBe(200);
  });
});

describe('the names of islands and resumable boundaries', () => {
  // The browser finds an island by the name the state carries, in a comment the server wrote. A
  // comment cannot hold two hyphens in a row, so a name that has them is written differently from
  // the name in the state, and nothing on the page becomes interactive.
  it.each(['route:/', 'route:/products', 'route:/blog/[slug]', 'route:/a--b/', 'page'])('are written in the document exactly as the state names them, for %s', (routeId) => {
    const runtime = createRequestRuntime({ requestId: 'names', routeId });
    const context = createServerRenderContext({ runtime, routeId, requestURL: new URL('https://vx.test/'), hydration: 'islands' });
    const html = renderIsland(context, 'Card', {}, renderIsland(context, 'Button', {}, 'x')) + renderResumableBoundary(context, 'Counter', {}, 'y');

    expect(context.islands).toHaveLength(2);
    for (const island of context.islands) {
      expect(html).toContain(`<!--vx:island:${island.id}:start-->`);
      expect(html).toContain(`<!--vx:island:${island.id}:end-->`);
    }
    expect(context.resumable).toHaveLength(1);
    expect(html).toContain(`<!--vx:resume:${context.resumable[0]!.id}:start-->`);
    expect(new Set([...context.islands, ...context.resumable].map((item) => item.id)).size).toBe(3);
    context.dispose();
    runtime.dispose();
  });
});

describe('the route part of the name of an island', () => {
  const firstIsland = (routeId: string): string => {
    const runtime = createRequestRuntime({ requestId: 'route-name', routeId });
    const context = createServerRenderContext({ runtime, routeId, requestURL: new URL('https://vx.test/'), hydration: 'islands' });
    const id = context.registerIsland('Card', {}, 'load');
    context.dispose();
    runtime.dispose();
    return id;
  };

  it.each([
    ['route:/', 'vxi-route-0'],
    ['route:/products', 'vxi-route-products-0'],
    ['route:/blog/[slug]', 'vxi-route-blog-slug-0'],
    ['--a--b--', 'vxi-a-b-0'],
    ['user_profile', 'vxi-user_profile-0'],
    ['///', 'vxi-route-0'],
    ['', 'vxi-route-0']
  ])('turns %j into %s', (routeId, expected) => {
    expect(firstIsland(routeId)).toBe(expected);
  });

  it('takes a time that grows with the length of the route id, whatever it holds', () => {
    const started = performance.now();
    expect(firstIsland(`${'-'.repeat(200_000)}a${'-'.repeat(200_000)}`)).toBe('vxi-a-0');
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('scoping the CSS of a component', () => {
  const scope = '[data-vx-scope="s"]';

  it.each([
    ['.a{color:red}', `${scope} .a{color:red}`],
    ['.a, .b {x:1} .c{y:2}', `${scope} .a,${scope} .b{x:1}${scope} .c{y:2}`],
    ['@media (min-width:1px){.a{x:1}}', `@media (min-width:1px){.a{x:1}}`],
    ['.a{x:1}@media print{.b{y:2}}.c{z:3}', `${scope} .a{x:1}@media print{.b{y:2}}${scope} .c{z:3}`],
    ['.a{x:1}\n\n.b{y:2}', `${scope} .a{x:1}${scope} .b{y:2}`],
    ['', ''],
    ['.a', '.a']
  ])('scopes %j', (css, expected) => {
    expect(scopeCss(css, 's')).toBe(expected);
  });

  it('takes a time that grows with the length of the text, whatever it holds', () => {
    for (const hostile of [`?${' '.repeat(400_000)}`, `${'} '.repeat(200_000)}`, `}${' '.repeat(400_000)}@x`]) {
      const started = performance.now();
      scopeCss(hostile, 's');
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  });
});

describe('fragment capture and replay', () => {
  const store = (): { entries: Map<string, ServerFragmentCacheEntry>; store: ServerFragmentCacheStore } => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    return { entries, store: { get: (key) => entries.get(key), set: (key, entry) => { entries.set(key, entry); } } };
  };
  const descriptor = (id: string): ServerFragmentCacheDescriptor => ({ id, revision: 'r1', strategy: 'ttl', scope: 'public', freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: [] });
  const island = (id: string, body: string): string => `<!--vx:island:${id}:start-->${body}<!--vx:island:${id}:end-->`;

  it('stores in each fragment only the islands it rendered, even when siblings render at the same time', async () => {
    const cache = store();
    const runtime = createRequestRuntime({ requestId: 'siblings', routeId: 'page' });
    const context = createServerRenderContext({ runtime, routeId: 'page', requestURL: new URL('https://vx.test/'), fragmentCache: cache.store });
    const render = (name: string, delay: number) => context.renderFragment(descriptor(`fragment:${name}`), {}, async (fragment) => {
      await tick(delay);
      return island(fragment.registerIsland(name, { owner: name }, 'visible'), name);
    });
    await Promise.all([render('One', 10), render('Two', 1)]);
    const stored = [...cache.entries.values()].map((entry) => entry.artifact.islands.map((item) => item.moduleId));
    expect(stored.sort()).toEqual([['One'], ['Two']]);
    context.dispose();
    runtime.dispose();
  });

  it('gives every replayed island its own id when ids shift', async () => {
    const cache = store();
    const renderer = async (fragment: { registerIsland(moduleId: string, props: unknown, strategy: 'visible'): string }): Promise<string> =>
      island(fragment.registerIsland('X', {}, 'visible'), 'x') + island(fragment.registerIsland('Y', {}, 'visible'), 'y');
    const firstRuntime = createRequestRuntime({ requestId: 'replay-first', routeId: 'page' });
    const first = createServerRenderContext({ runtime: firstRuntime, routeId: 'page', requestURL: new URL('https://vx.test/'), fragmentCache: cache.store });
    await first.renderFragment(descriptor('fragment:Pair'), {}, renderer as never);
    first.dispose();
    firstRuntime.dispose();

    const secondRuntime = createRequestRuntime({ requestId: 'replay-second', routeId: 'page' });
    const second = createServerRenderContext({ runtime: secondRuntime, routeId: 'page', requestURL: new URL('https://vx.test/'), fragmentCache: cache.store });
    second.registerIsland('Header', {}, 'visible');
    const html = await second.renderFragment(descriptor('fragment:Pair'), {}, (async () => { throw new Error('must replay'); }) as never);
    const [, x, y] = second.islands;
    expect(html).toBe(island(x!.id, 'x') + island(y!.id, 'y'));
    expect(new Set(second.islands.map((item) => item.id)).size).toBe(3);
    second.dispose();
    secondRuntime.dispose();
  });

  it('does not leave a failed deferred boundary as an unhandled rejection', async () => {
    const runtime = createRequestRuntime({ requestId: 'deferred', routeId: 'page' });
    const context = createServerRenderContext({ runtime, routeId: 'page', requestURL: new URL('https://vx.test/') });
    const unhandled: unknown[] = [];
    const listener = (reason: unknown): void => { unhandled.push(reason); };
    process.on('unhandledRejection', listener);
    context.defer('boundary', Promise.reject(new Error('boundary failed')));
    await tick(20);
    process.off('unhandledRejection', listener);
    expect(unhandled).toEqual([]);
    context.dispose();
    runtime.dispose();
  });
});
