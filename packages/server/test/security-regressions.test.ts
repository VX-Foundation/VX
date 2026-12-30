import { describe, expect, it } from 'vitest';
import {
  MemorySessionStore,
  applyCors,
  createServerApplication,
  createSessionManager,
  defineController,
  defineRoute,
  generateOpenApiDocument
} from '../src/index.js';
import { createCsrfToken, registerServerAction } from '@vx-foundation/runtime/server';

const secret = 'vx-security-regression-secret-with-at-least-32-bytes!';

describe('Server security regressions (P0 audit fixes)', () => {
  it('rejects CORS wildcard origin when credentials are enabled', () => {
    const request = new Request('https://api.vx.test/data', {
      headers: { origin: 'https://evil.example' }
    });
    const headers = new Headers();
    const allowed = applyCors(request, headers, {
      origins: ['*'],
      credentials: true
    });
    expect(allowed).toBe(false);
    expect(headers.get('access-control-allow-origin')).toBeNull();
    expect(headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('enforces server-side revocation on stateful encrypted sessions in both resolve() and destroy()', async () => {
    const store = new MemorySessionStore<{ role?: string }>();
    const manager = createSessionManager<{ role?: string }>({
      secret,
      mode: 'stateful',
      encrypt: true,
      store,
      createData: () => ({})
    });

    const first = await manager.resolve(new Request('https://vx.test/login'));
    first.session.set('role', 'admin');
    first.session.principal = { id: 'usr_1', roles: ['admin'] };
    const loginHeaders = new Headers();
    await first.commit(loginHeaders);

    const cookie = loginHeaders.get('set-cookie')!.split(';', 1)[0]!;
    expect(cookie).toContain('v1.');
    expect(store.size()).toBe(1);

    const destroyHeaders = new Headers();
    await manager.destroy(
      new Request('https://vx.test/logout', { headers: { cookie } }),
      destroyHeaders
    );
    expect(store.size()).toBe(0);

    const replayed = await manager.resolve(
      new Request('https://vx.test/admin', { headers: { cookie } })
    );
    expect(replayed.session.principal).toBeUndefined();
    expect(replayed.session.data.role).toBeUndefined();
  });

  it('denies anonymous requests to authenticated @action endpoints even when sessions are enabled', async () => {
    const manager = createSessionManager({ secret, createData: () => ({}) });
    registerServerAction({
      id: 'audit.profile.update',
      name: 'profileUpdate',
      authorization: 'authenticated',
      csrf: 'disabled',
      parameters: [],
      handler: async () => ({ ok: true })
    });
    const app = createServerApplication({
      routes: [],
      platform: { sessions: manager }
    });

    const actionRes = await app.handle(
      new Request('https://vx.test/_vx/rpc/audit.profile.update', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://vx.test' },
        body: JSON.stringify({ input: {} })
      })
    );
    expect([401, 403]).toContain(actionRes.status);
  });

  it('rejects action CSRF tokens bound only to attacker-supplied x-vx-csrf-binding header', async () => {
    const forgedToken = await createCsrfToken({ secret, binding: 'attacker-binding' });
    registerServerAction({
      id: 'audit.public.mutate',
      name: 'publicMutate',
      authorization: 'public',
      csrf: 'required',
      parameters: [],
      handler: async () => ({ ok: true })
    });
    const app = createServerApplication({
      routes: [],
      csrfSecret: secret
    });

    const res = await app.handle(
      new Request('https://vx.test/_vx/rpc/audit.public.mutate', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://vx.test',
          'x-vx-csrf-token': forgedToken,
          'x-vx-csrf-binding': 'attacker-binding'
        },
        body: JSON.stringify({ input: {} })
      })
    );
    expect(res.status).toBe(403);
  });
});

describe('the OpenAPI document and the object every object inherits from', () => {
  const controller = defineController({
    id: 'probe.controller',
    prefix: '/probe',
    tags: [],
    routes: [defineRoute({ id: 'probe', method: 'GET', path: '/', handler: async () => new Response('ok') })]
  });
  const inherited = (): string[] => ['polluted', 'get', 'post'].filter((key) => key in {});

  // The paths of the document are keys of an object. A path named `__proto__` used to reach the object
  // every other object inherits from, and the operation was written there, for the whole process.
  it('keeps a route whose pattern is __proto__ inside the document', () => {
    try {
      const document = generateOpenApiDocument(
        { routes: [{ pattern: '__proto__', method: 'POLLUTED', controller, route: controller.routes[0] }] } as never,
        { title: 'Probe', version: '1.0.0' }
      );
      expect(inherited()).toEqual([]);
      expect(Object.keys(document.paths)).toEqual(['__proto__']);
      expect(Object.keys(document.paths['__proto__']!)).toEqual(['polluted']);
    } finally {
      for (const key of ['polluted', 'get', 'post']) delete (Object.prototype as Record<string, unknown>)[key];
    }
  });

  it('keeps a method named __proto__ as an ordinary key of its path', () => {
    const document = generateOpenApiDocument(
      { routes: [{ pattern: '/probe', method: '__PROTO__', controller, route: controller.routes[0] }] } as never,
      { title: 'Probe', version: '1.0.0' }
    );
    expect(Object.keys(document.paths['/probe']!)).toEqual(['__proto__']);
    expect(inherited()).toEqual([]);
  });

  it('writes the same document as before for ordinary routes', () => {
    const document = generateOpenApiDocument(
      { routes: [{ pattern: '/probe', method: 'GET', controller, route: controller.routes[0] }] } as never,
      { title: 'Probe', version: '1.0.0' }
    );
    const copy = JSON.parse(JSON.stringify(document)) as typeof document;
    expect(Object.keys(copy.paths)).toEqual(['/probe']);
    expect(Object.keys(copy.paths['/probe']!)).toEqual(['get']);
  });
});
