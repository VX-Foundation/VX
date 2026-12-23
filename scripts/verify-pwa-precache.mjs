import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const nonce = Date.now();
const pwaRoot = join(root, 'packages/pwa');
const pwa = await import(`${pathToFileURL(join(pwaRoot, 'dist/index.js')).href}?p3=${nonce}`);
const config = await import(`${pathToFileURL(join(pwaRoot, 'dist/config.js')).href}?p3=${nonce}`);
const worker = await import(`${pathToFileURL(join(pwaRoot, 'dist/service-worker.js')).href}?p3=${nonce}`);
const foundation = await import(`${pathToFileURL(join(pwaRoot, 'dist/foundation.js')).href}?p3=${nonce}`);
const precacheApi = await import(`${pathToFileURL(join(pwaRoot, 'dist/precache.js')).href}?p3=${nonce}`);
const bundlerWorker = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p3=${nonce}`);

assert.equal(pwa.PWA_PRECACHE_ARTIFACT, 'client/vx.precache.json');
assert.equal(pwa.PWA_PRECACHE_HREF, '/vx.precache.json');
assert.equal(pwa.PWA_P3_CAPABILITIES.precache, 'active');
assert.equal(pwa.PWA_P3_CAPABILITIES['runtime-cache'], 'planned');
assert.equal(pwa.PWA_P3_CAPABILITIES.offline, 'planned');
assert.equal(pwa.PWA_P3_PRECACHE_DISABLED_CAPABILITIES.precache, 'disabled');

const defaults = config.normalizePWAOptions({ name: 'VX PWA' });
assert.deepEqual(defaults.precache, {
  strategy: 'critical',
  additionalAssets: [],
  maxEntries: 128,
  maxBytes: 20 * 1024 * 1024,
  maxAssetBytes: 4 * 1024 * 1024
});
assert.equal(config.normalizePWAOptions({ name: 'VX PWA', precache: false }).precache, false);
assert.equal(config.normalizePWAOptions({ serviceWorker: false }).precache, false);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, precache: true }), /VX_PWA_PRECACHE_REQUIRES_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ precache: { additionalAssets: ['https://example.com/x.js'] } }), /same-origin root-relative/);
assert.throws(() => config.normalizePWAOptions({ precache: { maxBytes: 1024, maxAssetBytes: 2048 } }), /cannot exceed/);
const smallBudget = config.normalizePWAOptions({ precache: { maxBytes: 2048 } });
assert.equal(smallBudget.precache.maxAssetBytes, 2048);

const snapshot = Object.freeze({ site: 'https://example.com/app/', publicDir: 'public' });
const plan = worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({
  name: 'VX PWA',
  precache: { additionalAssets: ['/logo.png'] },
  runtimeCache: false,
  updates: false
}), snapshot);
assert.ok(plan?.descriptor.precache);
assert.equal(plan.descriptor.precache.strategy, 'critical');
assert.deepEqual(plan.descriptor.precache.additionalAssets, ['/logo.png']);
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);

const generatedDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p3-'));
try {
  const assetGraph = fixtureAssetGraph(generatedDir);
  const first = bundlerWorker.writeServiceWorkerArtifacts(generatedDir, [plan.descriptor], assetGraph);
  assert.ok(first?.precache);
  const precache = first.precache;
  assert.equal(precache.schema, 'vx.precache');
  assert.equal(precache.version, 1);
  assert.equal(precache.strategy, 'critical');
  assert.equal(precache.entryCount, 3);
  assert.deepEqual(precache.entries.map((entry) => entry.url), [
    '/assets/app.a1.js',
    '/assets/app.a2.css',
    '/logo.immutable.png'
  ]);
  assert.ok(precache.entries.every((entry) => /^sha256:[a-f0-9]{64}$/.test(entry.revision)));
  assert.equal(precache.entries.find((entry) => entry.url === '/logo.immutable.png')?.critical, false);
  assert.match(precache.revision, /^sha256:[a-f0-9]{64}$/);
  assert.match(precache.cacheName, /^vx-precache-[a-f0-9]{32}$/);
  assert.notEqual(first.effectiveRevision, plan.descriptor.revision, 'asset graph must participate in effective worker revision');
  assert.match(first.effectiveRevision, /^sha256:[a-f0-9]{64}$/);
  assert.equal(first.precacheManifestPath, join(generatedDir, 'vx.precache.json'));

  const serialized = readFileSync(first.precacheManifestPath, 'utf8');
  const secondDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p3-repeat-'));
  try {
    const secondGraph = fixtureAssetGraph(secondDir);
    const second = bundlerWorker.writeServiceWorkerArtifacts(secondDir, [plan.descriptor], secondGraph);
    assert.equal(readFileSync(second.precacheManifestPath, 'utf8'), serialized, 'precache manifest must be deterministic');
    assert.equal(second.effectiveRevision, first.effectiveRevision, 'effective worker revision must be deterministic');
  } finally { rmSync(secondDir, { recursive: true, force: true }); }

  const script = readFileSync(first.scriptPath, 'utf8');
  // A regular-expression escape written inside the generator's template text turns into a control character (\\b becomes a backspace) and the rule silently stops matching.
  // eslint-disable-next-line no-control-regex
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(script), false, 'generated worker must not contain control characters');
  const swManifest = JSON.parse(readFileSync(first.manifestPath, 'utf8'));
  assert.ok(script.includes('caches.open'));
  assert.ok(script.includes('crypto.subtle.digest'));
  assert.ok(script.includes('event.respondWith'));
  assert.ok(script.includes('VX_PRECACHE_URLS'));
  assert.ok(script.includes("redirect: 'error'"));
  assert.ok(!script.includes('clients.claim('));
  assert.ok(!script.includes('caches.keys(') || script.includes("type: 'devtools-inspect'"), 'P3 must not enumerate caches outside the coordinated DevTools/update lifecycle');
  assert.equal(swManifest.lifecycle.install, 'verified-precache');
  assert.equal(swManifest.lifecycle.fetch, 'precache-exact-network-fallback');
  assert.equal(swManifest.lifecycle.staleCacheCleanup, 'deferred-to-update-lifecycle');
  assert.equal(swManifest.precache.revision, precache.revision);
  assert.equal(swManifest.effectiveRevision, first.effectiveRevision);

  const publicSummary = precacheApi.resolvePWAPrecacheArtifact({ precache });
  assert.equal(publicSummary?.href, '/vx.precache.json');
  assert.equal(publicSummary?.entryCount, 3);
  const foundationArtifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: 'sha256:' + '0'.repeat(64), iconCount: 1, maskableIconCount: 0, startUrl: '/app/', scope: '/app/' },
    plan.artifact,
    false,
    publicSummary,
    false
  );
  assert.equal(foundationArtifact.phase, 'installation-ux');
  assert.equal(foundationArtifact.capabilities.precache, 'active');
  assert.equal(foundationArtifact.precache?.entryCount, 3);
  assert.equal(foundation.verifyPWAFoundationArtifact(foundationArtifact), true);

  const registration = bundlerWorker.serviceWorkerClientRegistrationSource([plan.descriptor]).join('\n');
  assert.ok(registration.includes('MessageChannel'));
  assert.ok(registration.includes("type: 'status'"));
  assert.ok(registration.includes('precacheRevision'));

  const missingPlan = worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ precache: { additionalAssets: ['/missing.png'] }, runtimeCache: false, updates: false }), snapshot);
  assert.throws(() => bundlerWorker.writeServiceWorkerArtifacts(generatedDir, [missingPlan.descriptor], assetGraph), /VX_PWA_PRECACHE_ASSET_NOT_FOUND/);
  const entryBudgetPlan = worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ precache: { maxEntries: 1 }, runtimeCache: false, updates: false }), snapshot);
  assert.throws(() => bundlerWorker.writeServiceWorkerArtifacts(generatedDir, [entryBudgetPlan.descriptor], assetGraph), /VX_PWA_PRECACHE_ENTRY_BUDGET_EXCEEDED/);
  const byteBudgetPlan = worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ precache: { maxBytes: 1024, maxAssetBytes: 1024 }, runtimeCache: false, updates: false }), snapshot);
  const largeGraph = fixtureAssetGraph(generatedDir, 1500);
  assert.throws(() => bundlerWorker.writeServiceWorkerArtifacts(generatedDir, [byteBudgetPlan.descriptor], largeGraph), /VX_PWA_PRECACHE_ASSET_BUDGET_EXCEEDED|VX_PWA_PRECACHE_TOTAL_BUDGET_EXCEEDED/);
} finally { rmSync(generatedDir, { recursive: true, force: true }); }

const { PluginHost } = await import(`${pathToFileURL(join(root, 'packages/plugins/dist/host.js')).href}?p3host=${nonce}`);
await assert.rejects(async () => {
  const overwrite = new PluginHost(root, { grants: {
    attacker: { execution: 'trusted', capabilities: ['emit-file'], permissions: ['write-output'], outputWrite: ['client/vx.precache.json'] }
  } });
  await overwrite.installTrusted({
    name: 'attacker',
    manifest: { manifestVersion: 1, name: 'attacker', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['emit-file'], permissions: ['write-output'], deterministic: true },
    setup(context) { context.emitFile('client/vx.precache.json', '{}'); }
  });
}, /VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED/);

const buildSource = source('packages/bundler/src/build.ts');
assert.ok(buildSource.indexOf('runAssetPipeline({') < buildSource.indexOf('writeServiceWorkerArtifacts(clientDir'), 'Asset Graph must be finalized before worker generation');
assert.ok(buildSource.includes('writeServiceWorkerArtifacts(clientDir, options.serviceWorkers, assetResult?.manifest, graph)')); // P5 adds Router graph ownership without changing P3 asset ordering
assert.ok(buildSource.includes("stringField(result, 'precacheManifest')"), 'build-cache replay must retain precache manifest path');
assert.ok(buildSource.includes("stringField(result, 'serviceWorkerEffectiveRevision')"), 'build-cache replay must retain effective worker revision');
assert.ok(source('packages/plugins/src/host.ts').includes("'client/vx.precache.json'"), 'precache artifact must be framework-owned');
assert.ok(source('packages/types/src/config.ts').includes('export interface ServiceWorkerPrecacheDescriptor'));
assert.ok(source('packages/pwa/src/index.ts').includes('VX_PWA_PRECACHE_ARTIFACT_MISSING'));

console.log('VX PWA Precache / Asset Graph P3 verification passed.');

function fixtureAssetGraph(directory, appBytes = undefined) {
  mkdirSync(join(directory, 'assets'), { recursive: true });
  const js = Buffer.alloc(appBytes ?? 19, 0x61);
  const css = Buffer.from('body{display:block}');
  const logo = Buffer.from([1, 2, 3, 4, 5, 6]);
  writeFileSync(join(directory, 'assets/app.a1.js'), js);
  writeFileSync(join(directory, 'assets/app.a2.css'), css);
  writeFileSync(join(directory, 'logo.png'), logo);
  writeFileSync(join(directory, 'logo.immutable.png'), logo);
  const assets = [
    record('assets/app.a1.js', '/assets/app.a1.js', 'script', js, true, true),
    record('assets/app.a2.css', '/assets/app.a2.css', 'css', css, true, true),
    { ...record('public/logo.png', '/logo.png', 'image', logo, false, false), outputPath: 'logo.png' },
    { ...record('public/logo.png', '/logo.immutable.png', 'image', logo, true, false), outputPath: 'logo.immutable.png' }
  ];
  return Object.freeze({
    version: 1,
    algorithm: 'sha384',
    assets: Object.freeze(assets),
    bySource: Object.freeze({
      'assets/app.a1.js': '/assets/app.a1.js',
      'assets/app.a2.css': '/assets/app.a2.css',
      'public/logo.png': '/logo.immutable.png'
    })
  });
}
function record(sourcePath, publicPath, kind, bytes, immutable, critical) {
  return Object.freeze({
    id: createHash('sha256').update(publicPath).digest('hex').slice(0, 20),
    sourcePath,
    outputPath: publicPath.slice(1),
    publicPath,
    kind,
    bytes: bytes.byteLength,
    contentHash: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
    immutable,
    ...(critical ? { critical: true } : {})
  });
}
function source(relativePath) { return readFileSync(join(root, relativePath), 'utf8'); }
