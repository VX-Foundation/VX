import { describe, expect, it } from 'vitest';
import {
  createCsrfToken,
  createRequestRuntime,
  createServerRenderContext,
  defineStore,
  dispatchServerAction,
  invalidateServerQuery,
  invalidateServerTags,
  deserializeServerValue,
  invokeServerAction,
  registerServerAction,
  renderDocument,
  renderResumableBoundary,
  serializeServerValue,
  verifyCsrfToken,
  type ServerFragmentCacheDescriptor,
  type ServerFragmentCacheEntry,
  type ServerFragmentCacheStore
} from '../src/server.js';

describe('server platform', () => {
  it('round-trips supported state without emitting executable script text', () => {
    const input = {
      text: '</script>',
      count: 7n,
      date: new Date('2026-07-28T00:00:00.000Z'),
      values: new Set(['a']),
      url: new URL('https://vx.example/test?page=1'),
      searchParams: new URLSearchParams('tab=overview&filter=active')
    };
    const source = serializeServerValue(input);
    expect(source).not.toContain('</script>');
    const output = deserializeServerValue(source) as typeof input;
    expect(output.text).toBe(input.text);
    expect(output.count).toBe(7n);
    expect(output.date).toEqual(input.date);
    expect([...output.values]).toEqual(['a']);
    expect(output.url.href).toBe(input.url.href);
    expect(output.searchParams.toString()).toBe(input.searchParams.toString());
  });

  it('rejects circular and prototype-polluting payloads', () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(() => serializeServerValue(circular)).toThrow(/circular/);
    expect(() => deserializeServerValue('{"version":1,"value":{"__proto__":true}}')).toThrow(/forbidden/);
  });

  it('deserializes tagged objects from query hydration payloads', () => {
    const source = JSON.stringify({
      version: 1,
      value: {
        query: {
          $vx: 'object',
          value: [
            ['name', 'telemetry'],
            ['params', { $vx: 'object', value: [['range', '30d']] }]
          ]
        }
      }
    });
    const output = deserializeServerValue(source) as { query: { name: string; params: { range: string } } };
    expect(output.query.name).toBe('telemetry');
    expect(output.query.params.range).toBe('30d');
  });


  it('collects server-action query invalidation and exposes it to the host and client response', async () => {
    const actionId = 'test:render-fabric-invalidation';
    registerServerAction({
      id: actionId,
      name: actionId,
      parameters: [],
      authorization: 'public',
      csrf: 'disabled'
    }, () => {
      invalidateServerTags(['catalog', 'catalog']);
      invalidateServerQuery('products');
      return 'updated';
    });
    const observed: unknown[] = [];
    const response = await dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.vx.action+json' },
      body: serializeServerValue({ args: [] })
    }), {
      expectedOrigin: 'https://vx.test',
      onInvalidate: (value) => { observed.push(value); }
    });
    expect(response.status).toBe(200);
    const payload = deserializeServerValue(await response.text()) as { value: string; invalidation: { tags: string[]; queries: string[] } };
    expect(payload.value).toBe('updated');
    expect(payload.invalidation).toEqual({ tags: ['catalog'], queries: ['products'] });
    expect(observed).toEqual([{ tags: ['catalog'], queries: ['products'] }]);
  });

  it('signs CSRF tokens against a session binding', async () => {
    const secret = 'runtime-server-platform-test-secret-at-least-32-bytes';
    const token = await createCsrfToken({ secret, binding: 'session', now: 1000 });
    expect(token).not.toContain(Buffer.from('session').toString('base64url'));
    await expect(verifyCsrfToken(token, { secret, binding: 'session', now: 1100 })).resolves.toBe(true);
    await expect(verifyCsrfToken(token, { secret, binding: 'other', now: 1100 })).resolves.toBe(false);
  });

  it('accepts owned and shared-buffer CSRF secrets without leaking BufferSource types', async () => {
    const shared = new SharedArrayBuffer(48);
    const secret = new Uint8Array(shared);
    secret.fill(7);
    const token = await createCsrfToken({ secret, binding: 'shared-session', now: 2000 });
    await expect(verifyCsrfToken(token, { secret, binding: 'shared-session', now: 2100 })).resolves.toBe(true);
  });

  it('enforces declared server-action return types', async () => {
    registerServerAction({
      id: 'runtime-test:bad-return', name: 'badReturn', parameters: [], returnType: 'Int',
      authorization: 'authenticated', csrf: 'required'
    }, async () => 'wrong');
    await expect(invokeServerAction('runtime-test:bad-return', [])).rejects.toThrow(/does not match 'Int'/);
  });

  it('validates server-action input schemas, RBAC roles/permissions, and formats RFC 9457 ProblemDetails field errors', async () => {
    const actionId = 'runtime-test:validated-action';
    registerServerAction({
      id: actionId,
      name: 'validatedAction',
      parameters: [
        {
          name: 'payload',
          type: 'Object',
          optional: false,
          schema: {
            safeParse(input: unknown) {
              const record = (input ?? {}) as Record<string, unknown>;
              if (typeof record['email'] === 'string' && record['email'].includes('@')) {
                return { success: true as const, data: record };
              }
              return {
                success: false as const,
                error: {
                  issues: [{ path: ['email'], message: 'Valid email is required', code: 'invalid_email' }]
                }
              };
            }
          }
        }
      ],
      authorization: 'authenticated',
      roles: ['admin'],
      permissions: ['users:write'],
      csrf: 'disabled'
    }, async (payload: unknown) => ({ created: (payload as { email: string }).email }));

    // 1. Missing required role returns 403
    const forbiddenRes = await dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.vx.action+json' },
      body: serializeServerValue({ args: [{ email: 'admin@vx.dev' }] })
    }), {
      expectedOrigin: 'https://vx.test',
      locals: {
        principal: { id: 'usr_1', roles: ['viewer'], permissions: ['users:write'] }
      }
    });
    expect(forbiddenRes.status).toBe(403);

    // 2. Schema validation failure returns 422 with structured field errors
    const invalidRes = await dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.vx.action+json' },
      body: serializeServerValue({ args: [{ email: 'not-an-email' }] })
    }), {
      expectedOrigin: 'https://vx.test',
      locals: {
        principal: { id: 'usr_1', roles: ['admin'], permissions: ['users:write'] }
      }
    });
    expect(invalidRes.status).toBe(422);
    const problemPayload = deserializeServerValue(await invalidRes.text()) as {
      ok: boolean;
      error: {
        code: string;
        message: string;
        errors: Array<{ path: string; message: string }>;
      };
    };
    expect(problemPayload.error.code).toBe('VX_ACTION_VALIDATION_FAILED');
    expect(problemPayload.error.errors).toEqual([
      expect.objectContaining({ path: 'payload.email', message: 'Valid email is required' })
    ]);

    // 3. Valid input and RBAC succeeds
    const okRes = await dispatchServerAction(new Request(`https://vx.test/_vx/rpc/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.vx.action+json' },
      body: serializeServerValue({ args: [{ email: 'admin@vx.dev' }] })
    }), {
      expectedOrigin: 'https://vx.test',
      locals: {
        principal: { id: 'usr_1', roles: ['admin'], permissions: ['users:write'] }
      }
    });
    expect(okRes.status).toBe(200);
  });

  it('disposes request-scoped resources idempotently', () => {
    const runtime = createRequestRuntime({ requestId: 'request-dispose', routeId: 'home' });
    runtime.dispose();
    expect(() => runtime.dispose()).not.toThrow();
  });

  it('continues request cleanup when a store disposer fails', () => {
    const runtime = createRequestRuntime({ requestId: 'request-failing-dispose', routeId: 'home' });
    runtime.stores.register(defineStore({
      key: 'failing-store', lifetime: 'request', create: () => ({}),
      dispose: () => { throw new Error('store cleanup failed'); }
    }));
    runtime.stores.acquire('failing-store', 'request', 'owner');
    expect(() => runtime.dispose()).toThrow(/store cleanup failed/);
    expect(() => runtime.queryClient.dehydrate()).toThrow(/disposed/);
    expect(() => runtime.dispose()).not.toThrow();
  });

  it('keeps server component cleanup owned by the render context', () => {
    const runtime = createRequestRuntime({ requestId: 'request-context-cleanup', routeId: 'home' });
    const context = createServerRenderContext({
      runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), hydration: 'full', streaming: 'stream'
    });
    let cleaned = 0;
    context.onCleanup(() => { cleaned += 1; });
    expect(cleaned).toBe(0);
    context.dispose();
    expect(cleaned).toBe(1);
    context.dispose();
    expect(cleaned).toBe(1);
    runtime.dispose();
  });

  it('renders hydration state and matching CSP nonces', () => {
    const runtime = createRequestRuntime({ requestId: 'request', routeId: 'home' });
    const context = createServerRenderContext({
      runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), hydration: 'full', nonce: 'nonce-value'
    });
    const document = renderDocument({ context, html: '<h1>Home</h1>', clientEntry: '/client.js' });
    expect(document.html).toContain('id="__VX_STATE__" nonce="nonce-value"');
    expect(document.html).toContain('src="/client.js" nonce="nonce-value"');
    runtime.dispose();
  });

  it('renders favicon links for static documents without requiring hydration', () => {
    const runtime = createRequestRuntime({ requestId: 'favicon', routeId: 'home' });
    const context = createServerRenderContext({
      runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), hydration: 'none'
    });
    const document = renderDocument({
      context,
      html: '<h1>Home</h1>',
      icons: [
        { rel: 'icon', href: '/favicon.ico', type: 'image/vnd.microsoft.icon', sizes: '32x32 256x256' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }
      ]
    });
    expect(document.html).toContain('<link rel="icon" href="/favicon.ico" type="image/vnd.microsoft.icon" sizes="32x32 256x256">');
    expect(document.html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">');
    expect(document.html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" type="image/png" sizes="180x180">');
    expect(document.html).not.toContain('__VX_STATE__');
    runtime.dispose();
  });
});

describe('server fragment cache', () => {
  it('never stores query data fetched for a signed-in visitor in a public fragment', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const descriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Greeting', revision: 'test-r1', strategy: 'ttl', scope: 'public',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: []
    };

    async function renderFor(requestId: string, sessionId?: string): Promise<string> {
      const runtime = createRequestRuntime({ requestId, routeId: 'home', ...(sessionId ? { sessionId } : {}) });
      const context = createServerRenderContext({
        runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), fragmentCache: store, streaming: 'blocking'
      });
      try {
        return await context.renderFragment(descriptor, {}, async (fragment) => {
          const who = sessionId ?? 'guest';
          const resource = fragment.query({ name: 'me', source: async () => who, input: () => ({}), policy: {} }, {});
          await resource.pending;
          return `<p>${who}</p>`;
        });
      } finally {
        context.dispose();
        runtime.dispose();
      }
    }

    expect(await renderFor('alice-1', 'session-alice')).toBe('<p>session-alice</p>');
    expect(entries.size).toBe(0);
    expect(await renderFor('bob-1', 'session-bob')).toBe('<p>session-bob</p>');
    expect(entries.size).toBe(0);

    expect(await renderFor('guest-1')).toBe('<p>guest</p>');
    expect(entries.size).toBe(1);
    // A signed-in visitor may still read the entry an anonymous render produced.
    expect(await renderFor('alice-2', 'session-alice')).toBe('<p>guest</p>');
  });

  it('reuses a cached fragment artifact and replays hydration metadata', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const descriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:ProductInfo', revision: 'test-r1', strategy: 'ttl', scope: 'public',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0,
      tags: ['products']
    };
    let renders = 0;

    const firstRuntime = createRequestRuntime({ requestId: 'fragment-first', routeId: 'product' });
    const first = createServerRenderContext({
      runtime: firstRuntime, routeId: 'product', requestURL: new URL('https://vx.test/product'), fragmentCache: store
    });
    const firstHtml = await first.renderFragment(descriptor, { slug: 'camera' }, async (context) => {
      renders += 1;
      context.registerIsland('ProductInfo', { slug: 'camera' }, 'visible');
      return '<section>Camera</section>';
    });
    expect(firstHtml).toBe('<section>Camera</section>');
    expect(renders).toBe(1);
    expect(first.fragmentTags()).toEqual(['products']);
    expect(first.islands).toHaveLength(1);
    first.dispose();
    firstRuntime.dispose();

    const secondRuntime = createRequestRuntime({ requestId: 'fragment-second', routeId: 'product' });
    const second = createServerRenderContext({
      runtime: secondRuntime, routeId: 'product', requestURL: new URL('https://vx.test/product'), fragmentCache: store
    });
    const secondHtml = await second.renderFragment(descriptor, { slug: 'camera' }, async () => {
      renders += 1;
      return '<section>Changed</section>';
    });
    expect(secondHtml).toBe('<section>Camera</section>');
    expect(renders).toBe(1);
    expect(second.fragmentTags()).toEqual(['products']);
    expect(second.islands).toHaveLength(1);
    expect(second.islands[0]).toMatchObject({ moduleId: 'ProductInfo', strategy: 'visible' });
    second.dispose();
    secondRuntime.dispose();
  });



  it('remaps cached resumable ids and isolates artifacts by compiler revision', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const descriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Hydration', revision: 'revision-a', strategy: 'ttl', scope: 'public',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['hydration']
    };

    const firstRuntime = createRequestRuntime({ requestId: 'hydration-first', routeId: 'hydration' });
    const first = createServerRenderContext({
      runtime: firstRuntime, routeId: 'hydration', requestURL: new URL('https://vx.test/hydration'), fragmentCache: store
    });
    const initial = await first.renderFragment(descriptor, { id: 1 }, async (context) =>
      renderResumableBoundary(context, 'Hydration', { id: 1 }, '<strong>Cached</strong>')
    );
    expect(initial).toContain('vx:resume:vxr-hydration-0:start');
    first.dispose();
    firstRuntime.dispose();

    const secondRuntime = createRequestRuntime({ requestId: 'hydration-second', routeId: 'hydration' });
    const second = createServerRenderContext({
      runtime: secondRuntime, routeId: 'hydration', requestURL: new URL('https://vx.test/hydration'), fragmentCache: store
    });
    second.registerResumableBoundary('BeforeHydration', { before: true });
    const replayed = await second.renderFragment(descriptor, { id: 1 }, async () => '<strong>Unexpected</strong>');
    expect(replayed).toContain('vx:resume:vxr-hydration-1:start');
    expect(second.resumable.map((entry) => entry.id)).toEqual(['vxr-hydration-0', 'vxr-hydration-1']);

    const replayedAgain = await second.renderFragment(descriptor, { id: 1 }, async () => '<strong>Unexpected</strong>');
    expect(replayedAgain).toContain('vx:resume:vxr-hydration-2:start');
    second.dispose();
    secondRuntime.dispose();

    const thirdRuntime = createRequestRuntime({ requestId: 'hydration-revision', routeId: 'hydration' });
    const third = createServerRenderContext({
      runtime: thirdRuntime, routeId: 'hydration', requestURL: new URL('https://vx.test/hydration'), fragmentCache: store
    });
    const revised = await third.renderFragment({ ...descriptor, revision: 'revision-b' }, { id: 1 }, async () => '<strong>Revision B</strong>');
    expect(revised).toBe('<strong>Revision B</strong>');
    third.dispose();
    thirdRuntime.dispose();
  });

  it('partitions private fragments by session and bypasses private cache without one', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const descriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Account', revision: 'test-r1', strategy: 'ttl', scope: 'private',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['account']
    };
    let renders = 0;

    async function renderFor(requestId: string, sessionId?: string): Promise<string> {
      const runtime = createRequestRuntime({ requestId, routeId: 'account', ...(sessionId ? { sessionId } : {}) });
      const context = createServerRenderContext({
        runtime, routeId: 'account', requestURL: new URL('https://vx.test/account'), fragmentCache: store
      });
      try {
        return await context.renderFragment(descriptor, {}, async () => `<p>${sessionId ?? 'anonymous'}:${++renders}</p>`);
      } finally {
        context.dispose();
        runtime.dispose();
      }
    }

    expect(await renderFor('a1', 'session-a')).toBe('<p>session-a:1</p>');
    expect(await renderFor('a2', 'session-a')).toBe('<p>session-a:1</p>');
    expect(await renderFor('b1', 'session-b')).toBe('<p>session-b:2</p>');
    expect(await renderFor('anon1')).toBe('<p>anonymous:3</p>');
    expect(await renderFor('anon2')).toBe('<p>anonymous:4</p>');
  });

  it('invalidates a cached parent lazily when a nested fragment disappears', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const parentDescriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Parent', revision: 'parent-r1', strategy: 'ttl', scope: 'public',
      freshTimeMs: 300_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['parent']
    };
    const childDescriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Child', revision: 'child-r1', strategy: 'ttl', scope: 'public',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['child']
    };
    let parentRenders = 0;
    let childRenders = 0;

    async function render(requestId: string): Promise<string> {
      const runtime = createRequestRuntime({ requestId, routeId: 'nested' });
      const context = createServerRenderContext({
        runtime, routeId: 'nested', requestURL: new URL('https://vx.test/nested'), fragmentCache: store
      });
      try {
        return await context.renderFragment(parentDescriptor, { id: 1 }, async (parentContext) => {
          parentRenders += 1;
          const child = await parentContext.renderFragment(childDescriptor, { id: 1 }, async () => `<strong>Child ${++childRenders}</strong>`);
          return `<section>${child}</section>`;
        });
      } finally {
        context.dispose();
        runtime.dispose();
      }
    }

    expect(await render('nested-1')).toContain('Child 1');
    expect(await render('nested-2')).toContain('Child 1');
    expect(parentRenders).toBe(1);
    expect(childRenders).toBe(1);
    const parentEntry = [...entries.values()].find((entry) => entry.fragmentId === 'fragment:Parent');
    expect(parentEntry?.artifact.fragmentDependencies).toHaveLength(1);
    const childKey = [...entries.entries()].find(([, entry]) => entry.fragmentId === 'fragment:Child')?.[0];
    expect(childKey).toBeTruthy();
    entries.delete(childKey!);

    expect(await render('nested-3')).toContain('Child 2');
    expect(parentRenders).toBe(2);
    expect(childRenders).toBe(2);
  });

  it('streams a fragment cache miss and serves the subsequent hit inline', async () => {
    const entries = new Map<string, ServerFragmentCacheEntry>();
    const store: ServerFragmentCacheStore = {
      get: (key) => entries.get(key),
      set: (key, entry) => { entries.set(key, entry); }
    };
    const descriptor: ServerFragmentCacheDescriptor = {
      id: 'fragment:Inventory', revision: 'inventory-r1', strategy: 'ttl', scope: 'public', delivery: 'stream',
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['inventory']
    };
    let renders = 0;

    const firstRuntime = createRequestRuntime({ requestId: 'stream-fragment-1', routeId: 'product' });
    const first = createServerRenderContext({
      runtime: firstRuntime, routeId: 'product', requestURL: new URL('https://vx.test/product'),
      streaming: 'stream', hydration: 'none', nonce: 'nonce', fragmentCache: store
    });
    const shell = await first.renderFragment(descriptor, { sku: 'A' }, async () => `<strong>Inventory ${++renders}</strong>`);
    expect(shell).toContain('vx:stream:fragment-fragment-Inventory-0:start');
    const document = renderDocument({ context: first, html: shell });
    expect(document.stream).toBeDefined();
    const streamed = await new Response(document.stream).text();
    expect(streamed).toContain('Inventory 1');
    expect(streamed).toContain('data-vx-stream');
    first.dispose();
    firstRuntime.dispose();

    const secondRuntime = createRequestRuntime({ requestId: 'stream-fragment-2', routeId: 'product' });
    const second = createServerRenderContext({
      runtime: secondRuntime, routeId: 'product', requestURL: new URL('https://vx.test/product'),
      streaming: 'stream', hydration: 'none', nonce: 'nonce', fragmentCache: store
    });
    const hit = await second.renderFragment(descriptor, { sku: 'A' }, async () => `<strong>Inventory ${++renders}</strong>`);
    expect(hit).toBe('<strong>Inventory 1</strong>');
    expect(second.deferred).toHaveLength(0);
    expect(renders).toBe(1);
    second.dispose();
    secondRuntime.dispose();
  });

});
