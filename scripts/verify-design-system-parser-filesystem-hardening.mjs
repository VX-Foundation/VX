import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_STRICT_JSON_DEPTH, parseStrictDesignJson } from '../packages/design-system/dist/index.js';
import { importVxDesignSystemIR } from '../packages/design-system-providers/dist/index.js';
import {
  createDesignSystemImportCacheKey,
  createDesignSystemLockfile,
  createDesignSystemAttestation,
  designSystemSourceIntegrity,
  readDesignSystemImportCache,
  readDesignSystemLockfile,
  readDesignSystemSource,
  writeDesignSystemImportCache,
  writeDesignSystemLockfile
} from '../packages/design-system-security/dist/index.js';
import { isPrivateAddress, readRemoteCache, writeRemoteCache } from '../packages/design-system-acquisition/dist/index.js';

// Strict JSON must fail deterministically before recursive stack exhaustion.
const atLimit = '['.repeat(MAX_STRICT_JSON_DEPTH) + '0' + ']'.repeat(MAX_STRICT_JSON_DEPTH);
assert.ok(Array.isArray(parseStrictDesignJson(atLimit)));
const tooDeep = '['.repeat(MAX_STRICT_JSON_DEPTH + 1) + '0' + ']'.repeat(MAX_STRICT_JSON_DEPTH + 1);
assert.throws(() => parseStrictDesignJson(tooDeep), (error) => {
  assert.equal(error?.code, 'VX_DESIGN_JSON_DEPTH_EXCEEDED');
  assert.equal(error instanceof RangeError, false);
  return true;
});
assert.throws(() => parseStrictDesignJson('{"a":1,"a":2}'), (error) => error?.code === 'VX_DESIGN_JSON_DUPLICATE_KEY');

// SSRF classification must reject non-global/transition representations without blocking native public IPs.
for (const address of [
  '127.0.0.1', '10.0.0.1', '169.254.1.1', '192.88.99.1',
  '::127.0.0.1', '::ffff:127.0.0.1', '::ffff:8.8.8.8',
  '100::1', 'fec0::1', 'fe80::1', '2001::1', '2002:7f00:1::', '3ffe::1',
  '64:ff9b::0808:0808', '64:ff9b:1::0808:0808'
]) assert.equal(isPrivateAddress(address), true, `${address} must be denied`);
for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
  assert.equal(isPrivateAddress(address), false, `${address} must remain public`);
}
assert.equal(isPrivateAddress('not-an-ip'), true);

const source = JSON.stringify({ schema:'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion:1, name:'secure', version:'1.0.0', tokens:{'color.brand':{kind:'color',value:'#3366ff'}} });
const root = mkdtempSync(join(tmpdir(), 'vx-p03-fs-'));
writeFileSync(join(root, 'design.json'), source);
assert.equal(readDesignSystemSource(root, 'design.json'), source);

// Final-component symlinks cannot be used as source/lock/cache indirection.
const outside = mkdtempSync(join(tmpdir(), 'vx-p03-outside-'));
writeFileSync(join(outside, 'outside.json'), source);
symlinkSync(join(outside, 'outside.json'), join(root, 'linked.json'));
assert.throws(() => readDesignSystemSource(root, 'linked.json'), /non-symlink|symlink|verification/u);

const result = importVxDesignSystemIR(source, { name:'secure', version:'1.0.0', source:'design.json' });
const payload = createDesignSystemAttestation({ sourcePath:'design.json', source, result });
const lockfile = createDesignSystemLockfile([{ path:'design.json', configuredFormat:'vx-ir', attestation:payload }]);
writeDesignSystemLockfile(root, lockfile);
assert.equal(readDesignSystemLockfile(root)?.entries.secure?.attestation.revision, result.revision);
assert.equal(readdirSync(root).some((name) => name.endsWith('.tmp')), false);

const cacheKey = createDesignSystemImportCacheKey({ sourceIntegrity:designSystemSourceIntegrity(source), configuredFormat:'vx-ir', name:'secure', version:'1.0.0', providerOptions:{format:'vx-ir'}, pipelineVersion:1 });
writeDesignSystemImportCache(root, cacheKey, result);
assert.equal(readDesignSystemImportCache(root, cacheKey)?.revision, result.revision);

// Ancestor symlink injection into cache roots is rejected instead of followed.
const poisonedRoot = mkdtempSync(join(tmpdir(), 'vx-p03-cache-parent-'));
mkdirSync(join(poisonedRoot, '.vx'), { recursive:true });
symlinkSync(outside, join(poisonedRoot, '.vx', 'cache'));
assert.throws(() => writeDesignSystemImportCache(poisonedRoot, cacheKey, result), /symlink|directory/u);

const fingerprint = 'a'.repeat(64);
const remoteRecord = Object.freeze({ requestFingerprint:fingerprint, source, sourceIntegrity:designSystemSourceIntegrity(source), url:'https://design.example.com/tokens.json', status:200, fetchedAt:new Date(0).toISOString() });
writeRemoteCache(root, remoteRecord);
assert.equal(readRemoteCache(root, fingerprint)?.sourceIntegrity, remoteRecord.sourceIntegrity);
assert.equal(readdirSync(join(root, '.vx', 'cache', 'design-systems', 'remote')).some((name) => name.endsWith('.tmp')), false);

console.log('P0.3 design-system parser/filesystem/SSRF hardening: PASS');
