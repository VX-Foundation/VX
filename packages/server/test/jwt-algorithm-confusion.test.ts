import { createHmac, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signJwt, verifyJwt } from '../src/auth.js';

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** Builds an HS256 token signed with arbitrary bytes, the way an attacker would. */
function forgeHs256(hmacKey: string | Uint8Array, header: Record<string, unknown> = {}): string {
  const input = `${encode({ alg: 'HS256', typ: 'JWT', ...header })}.${encode({
    sub: 'admin',
    roles: ['admin'],
    exp: Math.floor(Date.now() / 1000) + 3600
  })}`;
  return `${input}.${createHmac('sha256', hmacKey).update(input).digest('base64url')}`;
}

describe('verifyJwt algorithm confusion', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;

  it('still verifies a genuine RS256 token against a PEM public key', async () => {
    const token = signJwt({ roles: ['user'] }, { secret: privateKey, algorithm: 'RS256', subject: 'alice', expiresInSeconds: 60 });
    const claims = await verifyJwt(token, { secret: publicPem });
    expect(claims.sub).toBe('alice');
  });

  it('rejects an HS256 token signed with the PEM public key when no algorithms are pinned', async () => {
    await expect(verifyJwt(forgeHs256(publicPem), { secret: publicPem })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
  });

  it('rejects the forgery when the PEM key is supplied as bytes, a key map, or a resolver', async () => {
    const forged = forgeHs256(publicPem, { kid: 'main' });
    await expect(verifyJwt(forged, { secret: new TextEncoder().encode(publicPem) })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
    await expect(verifyJwt(forged, { secret: { main: publicPem } })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
    await expect(verifyJwt(forged, { secret: () => publicPem })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
  });

  it('answers with an authentication problem, not an internal error, for asymmetric KeyObjects and JWKs', async () => {
    const forged = forgeHs256(publicPem);
    await expect(verifyJwt(forged, { secret: publicKey })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
    await expect(verifyJwt(forged, { secret: publicKey.export({ format: 'jwk' }) })).rejects.toMatchObject({ code: 'VX_JWT_ALGORITHM' });
  });

  it('does not resolve inherited object members as signing keys', async () => {
    const forged = forgeHs256('attacker-controlled-secret-0123456789', { kid: '__proto__' });
    await expect(verifyJwt(forged, { secret: { main: 'legitimate-secret-key-0123456789' } })).rejects.toMatchObject({ code: 'VX_JWT_UNKNOWN_KEY' });
  });

  it('keeps accepting ordinary HMAC secrets', async () => {
    const secret = 'ordinary-hmac-secret-for-vx-tests-2026';
    const token = signJwt({ roles: ['user'] }, { secret, subject: 'bob', expiresInSeconds: 60 });
    expect((await verifyJwt(token, { secret })).sub).toBe('bob');
  });
});
