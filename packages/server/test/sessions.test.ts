import { describe, expect, it } from 'vitest';
import {
  createSessionManager,
  createRedisSessionStore
} from '../src/sessions.js';
import type { RedisClientInterface } from '../src/sessions.js';

describe('Server Sessions: AES-256-GCM, Key Rotation, Stateless, and Redis Store', () => {
  const primarySecret = 'vx-enterprise-session-secret-key-primary-32b!';
  const secondarySecret = 'vx-enterprise-session-secret-key-secondary-32!';

  it('supports stateless AES-256-GCM encrypted sessions with zero server-side storage', async () => {
    const manager = createSessionManager<{ userEmail?: string; count?: number }>({
      secret: primarySecret,
      mode: 'stateless',
      encryption: 'aes-256-gcm',
      createData: () => ({ count: 0 })
    });

    const initialRequest = new Request('https://vx.test/profile');
    const resolvedInitial = await manager.resolve(initialRequest);
    expect(resolvedInitial.session.data.count).toBe(0);

    resolvedInitial.session.set('userEmail', 'alex@vx.dev');
    resolvedInitial.session.set('count', 42);
    resolvedInitial.session.principal = {
      id: 'usr_stateless_1',
      roles: ['admin', 'billing'],
      permissions: ['read', 'write']
    };

    const initialHeaders = new Headers();
    await resolvedInitial.commit(initialHeaders);
    const cookieHeader = initialHeaders.get('set-cookie');
    expect(cookieHeader).toBeTruthy();
    expect(cookieHeader).toContain('v1.');

    // Second request: decode the stateless encrypted cookie
    const cookieValue = cookieHeader!.split(';', 1)[0];
    const secondRequest = new Request('https://vx.test/dashboard', {
      headers: { cookie: cookieValue }
    });

    const resolvedSecond = await manager.resolve(secondRequest);
    expect(resolvedSecond.session.data.userEmail).toBe('alex@vx.dev');
    expect(resolvedSecond.session.data.count).toBe(42);
    expect(resolvedSecond.session.principal).toEqual({
      id: 'usr_stateless_1',
      roles: ['admin', 'billing'],
      permissions: ['read', 'write']
    });
  });

  it('safely handles tampered or corrupted ciphertext in stateless sessions', async () => {
    const manager = createSessionManager<{ theme?: string }>({
      secret: primarySecret,
      mode: 'stateless',
      encryption: 'aes-256-gcm',
      createData: () => ({ theme: 'light' })
    });

    const first = await manager.resolve(new Request('https://vx.test/'));
    first.session.set('theme', 'dark');
    const headers = new Headers();
    await first.commit(headers);

    const validCookie = headers.get('set-cookie')!.split(';', 1)[0];
    // Tamper with cookie value
    const parts = validCookie.split('=');
    const tampered = `${parts[0]}=v1.9999999999999999.invalidciphertext.tag`;

    const second = await manager.resolve(new Request('https://vx.test/', {
      headers: { cookie: tampered }
    }));
    // Should gracefully fail decryption and start a fresh session
    expect(second.session.data.theme).toBe('light');
  });

  it('supports automatic key rotation with current and previous keys', async () => {
    // 1. Session created with secondarySecret (the old key)
    const oldManager = createSessionManager<{ role?: string }>({
      secret: secondarySecret,
      mode: 'stateless',
      encryption: 'aes-256-gcm',
      createData: () => ({})
    });

    const initial = await oldManager.resolve(new Request('https://vx.test/'));
    initial.session.set('role', 'editor');
    initial.session.principal = { id: 'usr_old_key_1', roles: ['editor'] };
    const oldHeaders = new Headers();
    await initial.commit(oldHeaders);
    const oldCookie = oldHeaders.get('set-cookie')!.split(';', 1)[0];

    // 2. New manager has primarySecret as current, and secondarySecret as previous
    const rotatedManager = createSessionManager<{ role?: string }>({
      secret: {
        current: primarySecret,
        previous: [secondarySecret]
      },
      mode: 'stateless',
      encryption: 'aes-256-gcm',
      createData: () => ({})
    });

    const rotatedRequest = new Request('https://vx.test/', {
      headers: { cookie: oldCookie }
    });
    const rotated = await rotatedManager.resolve(rotatedRequest);
    expect(rotated.session.data.role).toBe('editor');
    expect(rotated.session.principal?.id).toBe('usr_old_key_1');

    // 3. Commit should automatically re-encrypt with current key
    const newHeaders = new Headers();
    await rotated.commit(newHeaders);
    const newCookie = newHeaders.get('set-cookie')!.split(';', 1)[0];
    expect(newCookie).toBeTruthy();

    // 4. Verify that a manager with ONLY primarySecret can now decrypt it
    const primaryOnlyManager = createSessionManager<{ role?: string }>({
      secret: primarySecret,
      mode: 'stateless',
      encryption: 'aes-256-gcm',
      createData: () => ({})
    });

    const finalReq = new Request('https://vx.test/', {
      headers: { cookie: newCookie }
    });
    const finalSession = await primaryOnlyManager.resolve(finalReq);
    expect(finalSession.session.data.role).toBe('editor');
    expect(finalSession.session.principal?.id).toBe('usr_old_key_1');
  });

  it('supports createRedisSessionStore adapter with mock Redis client', async () => {
    const memory = new Map<string, string>();
    const mockRedis: RedisClientInterface = {
      async get(key: string) {
        return memory.get(key) ?? null;
      },
      async set(key: string, value: string, _mode?: string, _duration?: number) {
        memory.set(key, value);
        return 'OK';
      },
      async del(key: string) {
        const existed = memory.delete(key);
        return existed ? 1 : 0;
      }
    };

    const store = createRedisSessionStore({
      client: mockRedis,
      keyPrefix: 'vx:session:test:'
    });

    const manager = createSessionManager<{ score?: number }>({
      secret: primarySecret,
      store,
      createData: () => ({ score: 0 })
    });

    const res1 = await manager.resolve(new Request('https://vx.test/'));
    res1.session.set('score', 100);
    res1.session.principal = { id: 'usr_redis_1', roles: ['player'] };
    const headers1 = new Headers();
    await res1.commit(headers1);

    expect(memory.size).toBe(1);
    const cookie = headers1.get('set-cookie')!.split(';', 1)[0];

    const res2 = await manager.resolve(new Request('https://vx.test/', {
      headers: { cookie }
    }));
    expect(res2.session.data.score).toBe(100);
    expect(res2.session.principal?.id).toBe('usr_redis_1');

    res2.session.destroy();
    const headers2 = new Headers();
    await res2.commit(headers2);
    expect(memory.size).toBe(0);
  });
});
