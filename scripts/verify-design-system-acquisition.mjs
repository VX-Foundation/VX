import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  acquireRemoteDesignSystemSource,
  buildRemoteCredentialHeaders,
  isPrivateAddress,
  validateRemoteSecurityPolicy,
  validateRemoteSource
} from '../packages/design-system-acquisition/dist/index.js';

const source = JSON.stringify({ schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'remote', version: '1.0.0', tokens: { 'color.brand': { kind: 'color', value: '#3366ff' } } });
const root = mkdtempSync(join(tmpdir(), 'vx-acquisition-verify-'));
const remote = { kind: 'https', url: 'https://design.example.com/tokens.json', credential: { type: 'bearer', env: 'VX_DS_TOKEN' } };
let calls = 0;
const transport = { async request(input) { calls += 1; if (input.headers.Authorization !== 'Bearer test-secret') throw new Error('credential isolation failed'); return { status: 200, body: source, headers: { 'content-type': 'application/json', etag: '"v1"' } }; } };
const acquired = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'] }, env: { VX_DS_TOKEN: 'test-secret' } }, transport);
if (!acquired.sourceId.startsWith('remote/') || acquired.requestFingerprint.includes('test-secret')) throw new Error('remote identity leaked credential material');
const offline = await acquireRemoteDesignSystemSource({ root, remote, policy: { enabled: true, allowedHosts: ['design.example.com'], offline: true }, env: {} }, { async request() { throw new Error('offline must not use network'); } });
if (!offline.fromCache || !offline.offline || calls !== 1) throw new Error('offline cache verification failed');
if (!isPrivateAddress('127.0.0.1') || !isPrivateAddress('64:ff9b::7f00:1') || isPrivateAddress('8.8.8.8')) throw new Error('private-address/NAT64 policy failed');
try { validateRemoteSource({ kind: 'https', url: 'https://design.example.com/tokens.json?secret=x' }); throw new Error('query URL was not rejected'); } catch (e) { if (String(e).includes('was not rejected')) throw e; }
try { validateRemoteSecurityPolicy({ enabled: true, allowedHosts: ['*.example.com'] }); throw new Error('wildcard host was not rejected'); } catch (e) { if (String(e).includes('was not rejected')) throw e; }
try { buildRemoteCredentialHeaders({ kind: 'figma', fileKey: 'abcdef', credentialEnv: 'FIGMA_TOKEN' }, {}); throw new Error('missing credential was not rejected'); } catch (e) { if (String(e).includes('was not rejected')) throw e; }

const figmaRoot = mkdtempSync(join(tmpdir(), 'vx-acquisition-figma-'));
let figmaUrl = ''; let figmaToken = '';
const figma = await acquireRemoteDesignSystemSource({ root: figmaRoot, remote: { kind: 'figma', fileKey: 'AbCdEf12345', credentialEnv: 'FIGMA_TOKEN' }, policy: { enabled: true, allowedHosts: ['api.figma.com'] }, env: { FIGMA_TOKEN: 'figma-secret' } }, { async request(input) { figmaUrl = input.url.toString(); figmaToken = input.headers['X-Figma-Token'] ?? ''; return { status: 200, body: source, headers: { 'Content-Type': 'application/json' } }; } });
if (figmaUrl !== 'https://api.figma.com/v1/files/AbCdEf12345/variables/local' || figmaToken !== 'figma-secret' || figma.requestFingerprint.includes('figma-secret')) throw new Error('Figma controlled acquisition verification failed');
try { await acquireRemoteDesignSystemSource({ root: mkdtempSync(join(tmpdir(), 'vx-acquisition-large-')), remote: { kind: 'https', url: 'https://design.example.com/tokens.json' }, policy: { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 1024 } }, { async request() { return { status: 200, body: 'x'.repeat(1025), headers: { 'content-type': 'application/json' } }; } }); throw new Error('oversized custom transport response was not rejected'); } catch (e) { if (String(e).includes('was not rejected')) throw e; }
try { await acquireRemoteDesignSystemSource({ root: mkdtempSync(join(tmpdir(), 'vx-acquisition-type-')), remote: { kind: 'https', url: 'https://design.example.com/tokens.json' }, policy: { enabled: true, allowedHosts: ['design.example.com'] } }, { async request() { return { status: 200, body: source, headers: { 'content-type': 'text/html' } }; } }); throw new Error('non-JSON content type was not rejected'); } catch (e) { if (String(e).includes('was not rejected')) throw e; }


const boundedRoot = mkdtempSync(join(tmpdir(), 'vx-acquisition-bounded-cache-'));
const boundedRemote = { kind: 'https', url: 'https://design.example.com/tokens.json' };
await acquireRemoteDesignSystemSource({ root: boundedRoot, remote: boundedRemote, policy: { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 4096 } }, { async request() { return { status: 200, body: JSON.stringify({ value: 'x'.repeat(1400) }), headers: { 'content-type': 'application/json' } }; } });
try { await acquireRemoteDesignSystemSource({ root: boundedRoot, remote: boundedRemote, policy: { enabled: true, allowedHosts: ['design.example.com'], maxBytes: 1024, offline: true } }, { async request() { throw new Error('network must not run'); } }); throw new Error('oversized cached response bypassed the tightened policy'); } catch (e) { if (String(e).includes('bypassed')) throw e; }

console.log('VX Design System controlled remote acquisition verification passed.');
