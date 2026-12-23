import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importVxDesignSystemIR } from '../packages/design-system-providers/dist/index.js';
import { loadDesignSystemProviderWithSource } from '../packages/core/dist/design-system-provider.js';
import { acquireRemoteDesignSystemSource } from '../packages/design-system-acquisition/dist/index.js';
import {
  createDesignSystemAttestation,
  createDesignSystemImportCacheKey,
  createDesignSystemLockfile,
  designSystemSourceIntegrity,
  signDesignSystemAttestation,
  verifyDesignSystemLockCandidate,
  writeDesignSystemImportCache,
  writeDesignSystemLockfile
} from '../packages/design-system-security/dist/index.js';

const source = JSON.stringify({ schema:'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion:1, name:'secure', version:'1.0.0', tokens:{'color.brand':{kind:'color',value:'#3366ff'}} });
const poisonedSource = source.replace('#3366ff', '#ff0033');
const config = { format:'vx-ir', path:'design.json', name:'secure', version:'1.0.0' };
const security = { cacheImports:true };

// A syntactically valid, internally self-consistent cache entry must never mint trust.
const root = mkdtempSync(join(tmpdir(), 'vx-p02-cache-'));
writeFileSync(join(root, 'design.json'), source);
const poisoned = importVxDesignSystemIR(poisonedSource, { name:'secure', version:'1.0.0', source:'design.json' });
const cacheKey = createDesignSystemImportCacheKey({ sourceIntegrity:designSystemSourceIntegrity(source), configuredFormat:'vx-ir', name:'secure', version:'1.0.0', providerOptions:{ format:'vx-ir', name:'secure', version:'1.0.0' }, pipelineVersion:1 });
writeDesignSystemImportCache(root, cacheKey, poisoned);
const normal = await loadDesignSystemProviderWithSource(root, config, security, { verifySupplyChain:false, cacheMode:'normal' });
assert.equal(normal.result.system.tokens['color.brand'].value, '#ff0033');
const fresh = await loadDesignSystemProviderWithSource(root, config, security, { verifySupplyChain:false, cacheMode:'bypass' });
assert.equal(fresh.result.system.tokens['color.brand'].value, '#3366ff');
await assert.rejects(() => loadDesignSystemProviderWithSource(root, config, security, { verifySupplyChain:false, cacheMode:'verify' }), /IMPORT_CACHE_MISMATCH/);

// Remote trust minting requires fresh bytes: no offline cache and no HTTP 304 reuse.
const remoteRoot = mkdtempSync(join(tmpdir(), 'vx-p02-remote-'));
const remote = { kind:'https', url:'https://design.example.com/tokens.json' };
const remotePolicy = { enabled:true, allowedHosts:['design.example.com'] };
await acquireRemoteDesignSystemSource({ root:remoteRoot, remote, policy:remotePolicy }, { async request(){ return { status:200, body:source, headers:{'content-type':'application/json',etag:'"v1"'} }; } });
await assert.rejects(() => acquireRemoteDesignSystemSource({ root:remoteRoot, remote, policy:{...remotePolicy,offline:true}, cacheMode:'bypass' }, { async request(){ throw new Error('network must not run'); } }), /REMOTE_FRESH_REQUIRED/);
await assert.rejects(() => acquireRemoteDesignSystemSource({ root:remoteRoot, remote, policy:remotePolicy, cacheMode:'bypass' }, { async request(input){ assert.equal(input.headers['If-None-Match'], undefined); return { status:304, body:'', headers:{} }; } }), /REMOTE_FRESH_REQUIRED/);

// A lock candidate is verified in memory before any commit is allowed.
const candidateRoot = mkdtempSync(join(tmpdir(), 'vx-p02-candidate-'));
const result = importVxDesignSystemIR(source, { name:'secure', version:'1.0.0', source:'design.json' });
const payload = createDesignSystemAttestation({ sourcePath:'design.json', source, result });
const trusted = generateKeyPairSync('ed25519');
const attacker = generateKeyPairSync('ed25519');
const forged = signDesignSystemAttestation(payload, { signer:'org:design', privateKey:attacker.privateKey.export({type:'pkcs8',format:'pem'}) });
const forgedLock = createDesignSystemLockfile([{path:'design.json',configuredFormat:'vx-ir',attestation:forged}]);
assert.throws(() => verifyDesignSystemLockCandidate({ root:candidateRoot, sourcePath:'design.json', configuredFormat:'vx-ir', sourceKind:'file', source, result, candidateLockfile:forgedLock, policy:{requireLockfile:true,requireSignatures:true,allowedSigners:['org:design'],publicKeys:{'org:design':trusted.publicKey.export({type:'spki',format:'pem'}).toString()}} }), /SIGNATURE_INVALID/);
assert.equal(existsSync(join(candidateRoot, 'vx.design.lock.json')), false);

const signed = signDesignSystemAttestation(payload, { signer:'org:design', privateKey:trusted.privateKey.export({type:'pkcs8',format:'pem'}) });
const validLock = createDesignSystemLockfile([{path:'design.json',configuredFormat:'vx-ir',attestation:signed}]);
verifyDesignSystemLockCandidate({ root:candidateRoot, sourcePath:'design.json', configuredFormat:'vx-ir', sourceKind:'file', source, result, candidateLockfile:validLock, policy:{requireLockfile:true,requireSignatures:true,allowedSigners:['org:design'],publicKeys:{'org:design':trusted.publicKey.export({type:'spki',format:'pem'}).toString()}} });
writeDesignSystemLockfile(candidateRoot, validLock);
assert.equal(existsSync(join(candidateRoot, 'vx.design.lock.json')), true);
assert.equal(readdirSync(candidateRoot).some((name) => name.endsWith('.tmp')), false);

console.log('P0.2 trusted design-system lock minting: PASS');
