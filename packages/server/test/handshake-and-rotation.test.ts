import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createMemoryRefreshTokenStore, issueTokenPair, rotateTokenPair, signJwt, verifyJwt } from '../src/auth.js';
import { defineChannel } from '../src/websocket.js';

class FakeSocket extends EventEmitter {
  written = '';
  destroyed = false;
  write(chunk: string | Uint8Array): boolean { this.written += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('latin1'); return true; }
  end(): void { this.destroyed = true; }
  destroy(): void { this.destroyed = true; }
}

function upgradeRequest(headers: Record<string, string>, url = '/ws/chat'): IncomingMessage {
  return { url, headers: { upgrade: 'websocket', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13', ...headers } } as unknown as IncomingMessage;
}

async function upgrade(channel: ReturnType<typeof defineChannel>, headers: Record<string, string>, url?: string): Promise<{ accepted: boolean; socket: FakeSocket }> {
  const socket = new FakeSocket();
  const accepted = await channel.handleUpgrade(upgradeRequest(headers, url), socket as unknown as Duplex, new Uint8Array());
  return { accepted, socket };
}

describe('WebSocket handshake hardening', () => {
  const channel = defineChannel({ path: '/ws/chat', onMessage: () => undefined });

  it('rejects malformed Host headers without throwing', async () => {
    for (const host of ['[', 'a b', 'evil.com/path', 'user@host', '']) {
      const { accepted, socket } = await upgrade(channel, { host });
      expect(accepted, host).toBe(false);
      expect(socket.written, host).toMatch(/^HTTP\/1\.1 400 /);
      expect(socket.destroyed).toBe(true);
    }
  });

  it('rejects browser connections from another site by default', async () => {
    const foreign = await upgrade(channel, { host: 'app.example.com', origin: 'https://evil.example' });
    expect(foreign.accepted).toBe(false);
    expect(foreign.socket.written).toMatch(/^HTTP\/1\.1 403 /);
    const opaque = await upgrade(channel, { host: 'app.example.com', origin: 'null' });
    expect(opaque.accepted).toBe(false);
  });

  it('accepts same-host browsers, non-browser clients and explicitly allowed origins', async () => {
    expect((await upgrade(channel, { host: 'app.example.com', origin: 'https://app.example.com' })).accepted).toBe(true);
    expect((await upgrade(channel, { host: 'app.example.com' })).accepted).toBe(true);
    const partner = defineChannel({ path: '/ws/chat', onMessage: () => undefined, allowedOrigins: ['https://partner.example'] });
    expect((await upgrade(partner, { host: 'app.example.com', origin: 'https://partner.example' })).accepted).toBe(true);
    expect((await upgrade(partner, { host: 'app.example.com', origin: 'https://evil.example' })).accepted).toBe(false);
    const open = defineChannel({ path: '/ws/chat', onMessage: () => undefined, allowedOrigins: '*' });
    expect((await upgrade(open, { host: 'app.example.com', origin: 'https://anything.example' })).accepted).toBe(true);
  });
});

describe('refresh token rotation', () => {
  const accessSecret = 'access-secret-key-for-vx-tests-2026';
  const refreshSecret = 'refresh-secret-key-for-vx-tests-2026';

  it('lets only one of two concurrent rotations of the same token succeed', async () => {
    const store = createMemoryRefreshTokenStore();
    const pair = await issueTokenPair({ subject: 'usr_race', accessSecret, refreshSecret, store });
    const rotate = () => rotateTokenPair({ refreshToken: pair.refreshToken, accessSecret, refreshSecret, store });
    const results = await Promise.allSettled([rotate(), rotate()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 401 });
  });
});

describe('JWT expiration claims', () => {
  const secret = 'ordinary-hmac-secret-for-vx-tests-2026';

  it('rejects tokens without exp when expiration is required', async () => {
    const eternal = signJwt({ sub: 'usr_1' }, { secret });
    await expect(verifyJwt(eternal, { secret })).resolves.toMatchObject({ sub: 'usr_1' });
    await expect(verifyJwt(eternal, { secret, requireExpiration: true })).rejects.toMatchObject({ code: 'VX_JWT_EXPIRATION_REQUIRED' });
    const bounded = signJwt({ sub: 'usr_1' }, { secret, expiresInSeconds: 60 });
    await expect(verifyJwt(bounded, { secret, requireExpiration: true })).resolves.toMatchObject({ sub: 'usr_1' });
  });

  it('rejects non-numeric time claims instead of ignoring them', async () => {
    const token = signJwt({ sub: 'usr_1', exp: '1' }, { secret });
    await expect(verifyJwt(token, { secret })).rejects.toMatchObject({ code: 'VX_JWT_MALFORMED' });
  });
});
