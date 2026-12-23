import { describe, expect, it } from 'vitest';
import {
  MemorySessionStore,
  applyCors,
  createServerApplication,
  createSessionManager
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
