import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const config = await moduleFrom('packages/pwa/dist/config.js');
const worker = await moduleFrom('packages/pwa/dist/service-worker.js');
const foundation = await moduleFrom('packages/pwa/dist/foundation.js');
const contract = await moduleFrom('packages/pwa/dist/contract.js');
const securityApi = await moduleFrom('packages/pwa/dist/security.js');
const runtimeApi = await moduleFrom('packages/pwa/dist/runtime-cache.js');
const offlineApi = await moduleFrom('packages/pwa/dist/offline.js');
const bundler = await moduleFrom('packages/bundler/dist/service-workers.js');

assert.equal(contract.PWA_SECURITY_ARTIFACT, 'client/vx.pwa-security.json');
assert.equal(contract.PWA_SECURITY_HREF, '/vx.pwa-security.json');
assert.equal(contract.PWA_P10_CAPABILITIES['security-storage'], 'active');
assert.throws(() => config.normalizePWAOptions({ serviceWorker: { updateViaCache: 'imports' } }), /VX_PWA_UPDATE_CACHE_POLICY_DENIED/);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: { updateViaCache: 'all' } }), /VX_PWA_UPDATE_CACHE_POLICY_DENIED/);

const resolved = config.normalizePWAOptions({ name: 'P10', precache: false, runtimeCache: false, offline: false, updates: false });
const plan = worker.createPWAServiceWorkerPlan(resolved, Object.freeze({ publicDir: 'public', site: 'https://example.test/app/' }));
assert.ok(plan);
assert.equal(plan.descriptor.updateViaCache, 'none');
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);

const basicDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p10-basic-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(basicDir, [plan.descriptor]);
  assert.ok(built?.security);
  const script = readFileSync(built.scriptPath, 'utf8');
  new vm.Script(script);
  const security = JSON.parse(readFileSync(built.securityManifestPath, 'utf8'));
  const descriptor = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  assert.equal(security.schema, 'vx.pwa-security');
  assert.equal(security.version, 1);
  assert.equal(security.scope, '/app/');
  assert.equal(security.privateResponses.default, 'deny');
  assert.equal(security.privateResponses.vary, 'empty-only');
  assert.equal(security.cacheKey.normalization, 'origin-plus-canonical-path');
  assert.equal(security.storage.schemaVersion, 1);
  assert.equal(security.storage.maxManagedCaches, 32);
  assert.ok(security.storage.maxManagedBytes <= 256 * 1024 * 1024);
  assert.equal(security.storage.purge, 'explicit-current-scope-registry');
  assert.equal(security.storage.migration, 'scope-registry-plus-fingerprinted-cache-names');
  assert.equal(security.scriptFingerprint, 'sha256:' + createHash('sha256').update(script).digest('hex'));
  assert.equal(descriptor.security.manifest, '/vx.pwa-security.json');
  assert.ok(descriptor.lifecycle.message.includes('purge-storage'));

  const publicSecurity = securityApi.resolvePWASecurityArtifact({ pwaSecurity: built.security });
  assert.equal(publicSecurity.scope, '/app/');
  assert.equal(publicSecurity.privateResponses, 'deny');
  assert.equal(publicSecurity.scriptFingerprint, security.scriptFingerprint);
  const artifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: `sha256:${'0'.repeat(64)}`, iconCount: 0, maskableIconCount: 0, startUrl: '/app/', scope: '/app/' },
    plan.artifact,
    false,
    undefined, true,
    undefined, true,
    undefined, true,
    undefined, true,
    false, false, false,
    publicSecurity
  );
  assert.equal(artifact.phase, 'security-storage-governance');
  assert.equal(artifact.capabilities['security-storage'], 'active');
  assert.equal(artifact.security?.scopeFingerprint, publicSecurity.scopeFingerprint);
} finally { rmSync(basicDir, { recursive: true, force: true }); }

// Scope isolation: same policy, different owned scope => distinct runtime/offline namespaces.
const first = buildScoped('/alpha/', '2');
const second = buildScoped('/beta/', '3');
try {
  assert.notEqual(first.built.runtimeCache.rules[0].cacheName, second.built.runtimeCache.rules[0].cacheName);
  assert.notEqual(first.built.offline.cacheName, second.built.offline.cacheName);
  assert.notEqual(first.built.security.scopeFingerprint, second.built.security.scopeFingerprint);
  assert.equal(runtimeApi.resolvePWARuntimeCacheArtifact({ runtimeCache: first.built.runtimeCache }).ruleCount, 1);
  assert.equal(offlineApi.resolvePWAOfflineArtifact({ offline: first.built.offline }).strategy, 'network-first');

  const script = readFileSync(first.built.scriptPath, 'utf8');
  new vm.Script(script);
  for (const phrase of [
    'VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', 'VX_PWA_SET_COOKIE_CACHE_DENIED', 'VX_PWA_VARY_CACHE_DENIED',
    'VX_PWA_CACHE_KEY_DENIED', 'VX_PWA_CACHE_BUDGET_EXCEEDED', 'VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED',
    "request.headers.has('authorization')", "response.headers.get('set-cookie')", "response.headers.get('x-vx-pwa-cache') === 'public'",
    'vxSecurityCacheKey', 'vxSecurityPurge', "data.type === 'purge-storage'", 'fallback-mismatch'
  ]) assert.ok(script.includes(phrase), `P10 generated worker missing ${phrase}`);
  assert.equal((script.match(/const oldSubscription/g) || []).length, 1, 'P8 pushsubscriptionchange regression: duplicate declaration');

  const registration = bundler.serviceWorkerClientRegistrationSource([first.descriptor]).join('\n');
  for (const phrase of ['verifyVXServiceWorkerCode', 'scriptFingerprint', "cache: 'no-store'", "redirect: 'error'", 'verifyVXRegistrationOwnership', 'VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED', 'VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH']) assert.ok(registration.includes(phrase), `P10 registration bootstrap missing ${phrase}`);
} finally { first.cleanup(); second.cleanup(); }

// Precache persists only verified bytes and re-verifies persisted entries before serving.
const precacheDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p10-precache-'));
try {
  mkdirSync(join(precacheDir, 'assets'), { recursive: true });
  const body = Buffer.from('console.log("p10");\n');
  writeFileSync(join(precacheDir, 'assets/app.js'), body);
  const descriptor = { src: '/vx-service-worker.js', scope: '/', type: 'classic', updateViaCache: 'none', revision: `sha256:${'4'.repeat(64)}`, precache: { strategy: 'critical', additionalAssets: [], maxEntries: 8, maxBytes: 1024 * 1024, maxAssetBytes: 1024 * 1024 } };
  const graph = { version: 1, algorithm: false, assets: [{ id: 'app', sourcePath: 'src/app.ts', outputPath: 'assets/app.js', publicPath: '/assets/app.js', kind: 'script', bytes: body.byteLength, contentHash: createHash('sha256').update(body).digest('hex'), immutable: true, critical: true }], bySource: { 'src/app.ts': '/assets/app.js' } };
  const built = bundler.writeServiceWorkerArtifacts(precacheDir, [descriptor], graph);
  const script = readFileSync(built.scriptPath, 'utf8');
  new vm.Script(script);
  assert.ok(script.includes('vxReadVerifiedPrecache'));
  assert.ok(script.includes("credentials: 'omit'"));
  assert.ok(script.includes('entry.revision'));
  assert.ok(script.includes('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED'));
} finally { rmSync(precacheDir, { recursive: true, force: true }); }

// Hard aggregate storage ceiling is build-enforced.
const budgetDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p10-budget-'));
try {
  const descriptor = { src: '/vx-service-worker.js', scope: '/', type: 'classic', updateViaCache: 'none', revision: `sha256:${'5'.repeat(64)}`, runtimeCache: { rules: [{ resource: 'media', strategy: 'cache-first', maxEntries: 10, maxBytes: 300 * 1024 * 1024, maxResponseBytes: 1024 * 1024, maxAgeSeconds: 3600 }] } };
  assert.throws(() => bundler.writeServiceWorkerArtifacts(budgetDir, [descriptor]), /VX_PWA_STORAGE_BYTE_BUDGET_EXCEEDED/);
} finally { rmSync(budgetDir, { recursive: true, force: true }); }

console.log('VX PWA Security & Storage Governance P10 verification passed.');

async function moduleFrom(relative) { return import(`${pathToFileURL(join(root, relative)).href}?p10=${nonce}`); }
function buildScoped(scope, digit) {
  const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p10-scope-'));
  const descriptor = {
    src: '/vx-service-worker.js', scope, type: 'classic', updateViaCache: 'none', revision: `sha256:${digit.repeat(64)}`,
    runtimeCache: { rules: [{ resource: 'image', strategy: 'stale-while-revalidate', maxEntries: 10, maxBytes: 1024 * 1024, maxResponseBytes: 256 * 1024, maxAgeSeconds: 3600 }] },
    offline: { fallback: `${scope}offline`, strategy: 'network-first', networkTimeoutMs: 1000, documents: { maxEntries: 5, maxBytes: 1024 * 1024, maxDocumentBytes: 256 * 1024, maxAgeSeconds: 3600 } },
    updates: { strategy: 'prompt', coordinationTimeoutMs: 1500 },
    push: { mode: 'user-visible' }, notifications: { maxPushPayloadBytes: 16 * 1024 }, background: { sync: { fallback: 'foreground' }, periodicSync: { fallback: 'foreground' } }
  };
  const routes = { routes: [{ id: `${digit}-offline`, path: `${scope}offline`, pagePath: 'src/offline.vx', policy: { cache: { scope: 'public' } } }] };
  const built = bundler.writeServiceWorkerArtifacts(out, [descriptor], undefined, routes);
  return { descriptor, built, cleanup: () => rmSync(out, { recursive: true, force: true }) };
}
