import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { acquireRemoteDesignSystemSource, buildRemoteCredentialHeaders, createRemoteRequestFingerprint, isPrivateAddress, readRemoteCache, validateRemoteSecurityPolicy, validateRemoteSource, type RemoteHttpTransport } from '../src/index.js';

const source = JSON.stringify({ schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'remote', version: '1.0.0', tokens: { 'color.brand': { kind: 'color', value: '#3366ff' } } });

function transport(status = 200, body = source, headers: Record<string,string> = { 'content-type': 'application/json', etag: '"v1"' }): RemoteHttpTransport {
  return { async request(input) { expect(input.url.hostname).toBe('design.example.com'); return { status, body, headers }; } };
}

describe('controlled design-system acquisition', () => {
  it('is deny-by-default and requires exact host allowlisting', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    await expect(acquireRemoteDesignSystemSource({ root, remote: { kind: 'https', url: 'https://design.example.com/tokens.json' }, policy: { enabled: false, allowedHosts: ['design.example.com'] } }, transport())).rejects.toThrow(/DISABLED/);
    await expect(acquireRemoteDesignSystemSource({ root, remote: { kind: 'https', url: 'https://design.example.com/tokens.json' }, policy: { enabled: true, allowedHosts: ['other.example.com'] } }, transport())).rejects.toThrow(/HOST_DENIED/);
  });

  it('never embeds credential values into request fingerprints or cache records', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    const remote = { kind: 'https' as const, url: 'https://design.example.com/tokens.json', credential: { type: 'bearer' as const, env: 'VX_DS_TOKEN' } };
    let authorization = '';
    const fake: RemoteHttpTransport = { async request(input) { authorization = input.headers['Authorization'] ?? ''; return { status: 200, body: source, headers: { 'content-type': 'application/json' } }; } };
    const result = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'] }, env: { VX_DS_TOKEN: 'top-secret-value' } }, fake);
    expect(authorization).toBe('Bearer top-secret-value');
    expect(result.requestFingerprint).not.toContain('top-secret-value');
    const record = readRemoteCache(root, result.requestFingerprint)!;
    expect(JSON.stringify(record)).not.toContain('top-secret-value');
    expect(readFileSync(join(root, '.vx/cache/design-systems/remote', `${result.requestFingerprint}.json`), 'utf8')).not.toContain('top-secret-value');
  });

  it('supports offline cache only from previously acquired bytes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    const remote = { kind: 'https' as const, url: 'https://design.example.com/tokens.json' };
    const online = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'] } }, transport());
    const offline = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'], offline: true } }, { async request() { throw new Error('network should not be used'); } });
    expect(offline.source).toBe(online.source); expect(offline.fromCache).toBe(true); expect(offline.offline).toBe(true);
  });

  it('re-applies the current response-size policy to cached bytes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    const remote = { kind: 'https' as const, url: 'https://design.example.com/tokens.json' };
    const largeJson = JSON.stringify({ value: 'x'.repeat(1400) });
    await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 4096 } }, transport(200, largeJson));
    await expect(acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 1024, offline: true } }, { async request() { throw new Error('network should not be used'); } })).rejects.toThrow(/OFFLINE_CACHE_MISS/);
  });

  it('reuses cached bytes on an HTTP 304 without trusting response metadata as content', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-')); const remote = { kind: 'https' as const, url: 'https://design.example.com/tokens.json' };
    await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'] } }, transport());
    let conditional = '';
    const result = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'] } }, { async request(input) { conditional = input.headers['If-None-Match'] ?? ''; return { status: 304, body: '', headers: {} }; } });
    expect(conditional).toBe('"v1"'); expect(result.fromCache).toBe(true); expect(result.source).toBe(source);
  });

  it('validates sources, policy bounds, private addresses and isolated credentials', () => {
    expect(() => validateRemoteSource({ kind: 'https', url: 'http://design.example.com/tokens.json' })).toThrow(/HTTPS/);
    expect(() => validateRemoteSource({ kind: 'https', url: 'https://user:pass@design.example.com/tokens.json' })).toThrow(/credentials/);
    expect(() => validateRemoteSource({ kind: 'https', url: 'https://design.example.com/tokens.json?token=x' })).toThrow(/query/);
    expect(() => validateRemoteSecurityPolicy({ enabled: true, allowedHosts: ['*.example.com'] })).toThrow(/invalid/);
    expect(isPrivateAddress('127.0.0.1')).toBe(true); expect(isPrivateAddress('10.0.0.1')).toBe(true); expect(isPrivateAddress('8.8.8.8')).toBe(false); expect(isPrivateAddress('::1')).toBe(true);
    expect(() => buildRemoteCredentialHeaders({ kind: 'figma', fileKey: 'abcdef', credentialEnv: 'FIGMA_TOKEN' }, {})).toThrow(/CREDENTIAL_MISSING/);
  });



  it('uses the official Figma variables endpoint and keeps Figma credentials isolated', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    const remote = { kind: 'figma' as const, fileKey: 'AbCdEf12345', credentialEnv: 'FIGMA_TOKEN' };
    let seenUrl = ''; let seenToken = '';
    const fake: RemoteHttpTransport = { async request(input) { seenUrl = input.url.toString(); seenToken = input.headers['X-Figma-Token'] ?? ''; return { status: 200, body: source, headers: { 'Content-Type': 'application/json' } }; } };
    const result = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['api.figma.com'] }, env: { FIGMA_TOKEN: 'figma-secret' } }, fake);
    expect(seenUrl).toBe('https://api.figma.com/v1/files/AbCdEf12345/variables/local');
    expect(seenToken).toBe('figma-secret');
    expect(result.requestFingerprint).not.toContain('figma-secret');
  });

  it('uses bearer authentication for Figma only when explicitly selected', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    let authorization = '';
    const fake: RemoteHttpTransport = { async request(input) { authorization = input.headers['Authorization'] ?? ''; return { status: 200, body: source, headers: { 'content-type': 'application/json' } }; } };
    await acquireRemoteDesignSystemSource({ root, remote: { kind: 'figma', fileKey: 'AbCdEf12345', credentialEnv: 'FIGMA_OAUTH', authentication: 'bearer' }, policy: { enabled: true, allowedHosts: ['api.figma.com'] }, env: { FIGMA_OAUTH: 'oauth-secret' } }, fake);
    expect(authorization).toBe('Bearer oauth-secret');
  });

  it('revalidates custom transport output at the host boundary', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-acquire-'));
    const remote = { kind: 'https' as const, url: 'https://design.example.com/tokens.json' };
    const policy = { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 1024 } as const;
    await expect(acquireRemoteDesignSystemSource({ root, remote, policy }, { async request() { return { status: 200, body: 'x'.repeat(1025), headers: { 'content-type': 'application/json' } }; } })).rejects.toThrow(/BODY_TOO_LARGE/);
    await expect(acquireRemoteDesignSystemSource({ root, remote, policy }, { async request() { return { status: 99, body: source, headers: { 'content-type': 'application/json' } }; } })).rejects.toThrow(/TRANSPORT_INVALID/);
    await expect(acquireRemoteDesignSystemSource({ root, remote, policy }, { async request() { return { status: 200, body: source, headers: { 'content-type': 'text/html' } }; } })).rejects.toThrow(/CONTENT_TYPE/);
    await expect(acquireRemoteDesignSystemSource({ root, remote, policy }, { async request() { return { status: 200, body: source, headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' } }; } })).rejects.toThrow(/CONTENT_ENCODING/);
  });

  it('does not incorporate the credential secret into deterministic identity material', () => {
    const a = createRemoteRequestFingerprint({ url: 'https://design.example.com/tokens.json', credentialEnv: 'TOKEN' });
    const b = createRemoteRequestFingerprint({ url: 'https://design.example.com/tokens.json', credentialEnv: 'TOKEN' });
    expect(a).toBe(b); expect(a).toMatch(/^[a-f0-9]{64}$/);
  });
});
