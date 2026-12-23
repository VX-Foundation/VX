import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pwaRoot = join(root, 'packages/pwa');
const nonce = Date.now();
const pwa = await import(`${pathToFileURL(join(pwaRoot, 'dist/index.js')).href}?p2=${nonce}`);
const config = await import(`${pathToFileURL(join(pwaRoot, 'dist/config.js')).href}?p2=${nonce}`);
const worker = await import(`${pathToFileURL(join(pwaRoot, 'dist/service-worker.js')).href}?p2=${nonce}`);
const foundation = await import(`${pathToFileURL(join(pwaRoot, 'dist/foundation.js')).href}?p2=${nonce}`);

assert.equal(pwa.PWA_SERVICE_WORKER_ARTIFACT, 'client/vx-service-worker.js');
assert.equal(pwa.PWA_SERVICE_WORKER_DESCRIPTOR_ARTIFACT, 'client/vx.service-worker.json');
assert.equal(pwa.PWA_SERVICE_WORKER_HREF, '/vx-service-worker.js');
assert.equal(pwa.PWA_P2_CAPABILITIES['service-worker'], 'active');
assert.equal(pwa.PWA_P2_CAPABILITIES.precache, 'planned');
assert.equal(pwa.PWA_P3_PRECACHE_DISABLED_CAPABILITIES.precache, 'disabled');
assert.equal(pwa.PWA_P2_CAPABILITIES['runtime-cache'], 'planned');
assert.equal(pwa.PWA_P2_CAPABILITIES.offline, 'planned');
assert.equal(pwa.PWA_P2_CAPABILITIES.updates, 'planned');
assert.equal(pwa.PWA_P2_SERVICE_WORKER_DISABLED_CAPABILITIES['service-worker'], 'disabled');

const defaults = config.normalizePWAOptions({ name: 'VX PWA', precache: false, runtimeCache: false, updates: false });
assert.deepEqual(defaults.serviceWorker, { updateViaCache: 'none' });
assert.equal(defaults.precache, false);
assert.equal(defaults.runtimeCache, false);
assert.equal(config.normalizePWAOptions({ serviceWorker: false }).serviceWorker, false);
assert.equal(config.normalizePWAOptions({ serviceWorker: false }).precache, false);
assert.equal(config.normalizePWAOptions({ serviceWorker: false }).runtimeCache, false);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: { scope: '/app/', updateViaCache: 'imports' } }), /VX_PWA_UPDATE_CACHE_POLICY_DENIED/);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: { scope: '/app' } }), /must end with/);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: { updateViaCache: 'invalid' } }), /unsupported value/);

const snapshot = Object.freeze({ site: 'https://example.com/app/', publicDir: 'public' });
const first = worker.createPWAServiceWorkerPlan(defaults, snapshot);
const second = worker.createPWAServiceWorkerPlan(defaults, snapshot);
assert.ok(first && second);
assert.deepEqual(first.descriptor, second.descriptor);
assert.equal(first.descriptor.scope, '/app/');
assert.equal(first.descriptor.updateViaCache, 'none');
assert.equal(first.descriptor.type, 'classic');
assert.match(first.descriptor.revision, /^sha256:[a-f0-9]{64}$/);
assert.equal(first.artifact.revision, first.descriptor.revision);
assert.equal(worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ serviceWorker: false }), snapshot), undefined);
const disabledFoundation = foundation.createPWAFoundationArtifact(
  { mode: 'production', adapter: 'node', targets: ['browser'] },
  { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: 'sha256:' + '0'.repeat(64), iconCount: 0, maskableIconCount: 0, startUrl: '/app/', scope: '/app/' },
  undefined,
  true
);
assert.equal(disabledFoundation.capabilities['service-worker'], 'disabled');
assert.equal(disabledFoundation.phase, 'installation-ux');
assert.throws(
  () => worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ scope: '/app/', startUrl: '/app/', serviceWorker: { scope: '/' } }), snapshot),
  /VX_PWA_SERVICE_WORKER_SCOPE_TOO_BROAD/
);
assert.throws(
  () => worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ scope: '/app/', startUrl: '/app/', serviceWorker: { scope: '/app/admin/' } }), snapshot),
  /VX_PWA_SERVICE_WORKER_START_URL_OUTSIDE_SCOPE/
);



const bundlerWorker = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p2bundler=${nonce}`);
const generatedDir = mkdtempSync(join(tmpdir(), 'vx-pwa-p2-'));
try {
  const built = bundlerWorker.writeServiceWorkerArtifacts(generatedDir, [first.descriptor]);
  assert.ok(built);
  const generatedScript = readFileSync(built.scriptPath, 'utf8');
  const generatedManifest = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  assert.ok(generatedScript.includes("addEventListener('install'"));
  assert.ok(generatedScript.includes("addEventListener('activate'"));
  assert.ok(generatedScript.includes("addEventListener('fetch'"));
  assert.ok(generatedScript.includes("addEventListener('message'"));
  assert.ok(generatedScript.includes('self.skipWaiting()'));
  assert.ok(!generatedScript.includes('clients.claim('));
  assert.ok(!generatedScript.includes('respondWith('));
  assert.ok(generatedScript.includes('vxSecurityRegisterCurrent'));
  assert.ok(generatedScript.includes('vx-pwa-security-registry-'));
  assert.ok(!generatedScript.includes('event.respondWith('), 'P2/P10 network-only worker may use the security registry but must not intercept network fetches');
  assert.equal(generatedManifest.descriptor.revision, first.descriptor.revision);
  assert.equal(generatedManifest.lifecycle.fetch, 'network-only');
  assert.equal(generatedManifest.lifecycle.clientsClaim, false);
  assert.match(generatedManifest.scriptFingerprint, /^sha256:[a-f0-9]{64}$/);
  const registration = bundlerWorker.serviceWorkerClientRegistrationSource([first.descriptor]).join('\n');
  assert.ok(registration.includes('navigator.serviceWorker.register'));
  assert.ok(registration.includes('window.isSecureContext'));
  assert.ok(registration.includes("'vx:pwa:update-ready'"));
} finally { rmSync(generatedDir, { recursive: true, force: true }); }

const { PluginHost } = await import(`${pathToFileURL(join(root, 'packages/plugins/dist/host.js')).href}?p2host=${nonce}`);
const pluginHost = new PluginHost(root, { grants: { 'pwa-test': { execution: 'trusted', capabilities: ['service-worker'] } } });
await pluginHost.installTrusted({
  name: 'pwa-test',
  manifest: { manifestVersion: 1, name: 'pwa-test', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['service-worker'], permissions: [], deterministic: true },
  setup(context) { context.registerServiceWorker(first.descriptor); }
});
assert.deepEqual(pluginHost.serviceWorkers, [first.descriptor]);

await assert.rejects(async () => {
  const overwrite = new PluginHost(root, { grants: {
    attacker: { execution: 'trusted', capabilities: ['emit-file'], permissions: ['write-output'], outputWrite: ['client/vx-service-worker.js'] }
  } });
  await overwrite.installTrusted({
    name: 'attacker',
    manifest: { manifestVersion: 1, name: 'attacker', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['emit-file'], permissions: ['write-output'], deterministic: true },
    setup(context) { context.emitFile('client/vx-service-worker.js', 'self.pwned = true;'); }
  });
}, /VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED/);
await assert.rejects(async () => {
  const conflict = new PluginHost(root, { grants: {
    first: { execution: 'trusted', capabilities: ['service-worker'] },
    second: { execution: 'trusted', capabilities: ['service-worker'] }
  } });
  await conflict.installTrusted({ name: 'first', manifest: { manifestVersion: 1, name: 'first', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['service-worker'], permissions: [], deterministic: true }, setup(context) { context.registerServiceWorker(first.descriptor); } });
  await conflict.installTrusted({ name: 'second', manifest: { manifestVersion: 1, name: 'second', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['service-worker'], permissions: [], deterministic: true }, setup(context) { context.registerServiceWorker({ ...first.descriptor, scope: '/other/' }); } });
}, /VX_PLUGIN_SERVICE_WORKER_CONFLICT/);

const types = source('packages/types/src/config.ts');
const policy = source('packages/plugins/src/policy.ts');
const hostSource = source('packages/plugins/src/host.ts');
const sandbox = source('packages/plugins/src/sandbox.ts');
const sandboxProcess = source('packages/plugins/src/sandbox-process.ts');
const core = source('packages/core/src/index.ts');
const bundlerTypes = source('packages/bundler/src/build/types.ts');
const bundlerOptions = source('packages/bundler/src/build/options.ts');
const bundlerServiceWorkers = `${source('packages/bundler/src/service-workers.ts')}\n${source('packages/bundler/src/service-worker-client.ts')}`;
const bundlerPlugin = `${source('packages/bundler/src/plugin.ts')}\n${source('packages/bundler/src/plugin-entry-modules.ts')}`;

assert.ok(types.includes('export interface ServiceWorkerDescriptor'));
assert.ok(types.includes("'service-worker'"));
assert.ok(types.includes('registerServiceWorker(worker: ServiceWorkerDescriptor)'));
assert.ok(policy.includes("'service-worker'"));
assert.ok(hostSource.includes("requireCapability('service-worker')"));
assert.ok(hostSource.includes('VX_PLUGIN_SERVICE_WORKER_CONFLICT'));
assert.ok(hostSource.includes('VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED'));
assert.ok(hostSource.includes("'client/vx-service-worker.js'"));
assert.ok(hostSource.includes("'client/vx.service-worker.json'"));
assert.ok(hostSource.includes("'client/vx.precache.json'"));
assert.ok(sandbox.includes("kind === 'service-worker'"));
assert.ok(sandboxProcess.includes("kind: 'service-worker'"));
assert.ok(sandboxProcess.includes('registerServiceWorker(worker)'));
assert.ok(core.includes('serviceWorkers: context.serviceWorkers'));
assert.equal((core.match(/serviceWorkers: context\.serviceWorkers/g) ?? []).length, 1, 'service workers must be passed to build, not dev server');
assert.ok(bundlerTypes.includes('serviceWorkers?: readonly ServiceWorkerDescriptor[]'));
assert.ok(bundlerOptions.includes('service-worker registration requires the browser build target'));
assert.ok(source('packages/bundler/src/build.ts').includes("stringField(result, 'serviceWorkerScript')"), 'build-cache replay must retain service worker script path');
assert.ok(source('packages/bundler/src/build.ts').includes("stringField(result, 'serviceWorkerManifest')"), 'build-cache replay must retain service worker descriptor path');
assert.ok(bundlerServiceWorkers.includes('writeServiceWorkerArtifacts'));
assert.ok(bundlerServiceWorkers.includes("addEventListener('install'"));
assert.ok(bundlerServiceWorkers.includes("addEventListener('activate'"));
assert.ok(bundlerServiceWorkers.includes("addEventListener('fetch'"));
assert.ok(bundlerServiceWorkers.includes("addEventListener('message'"));
assert.ok(bundlerServiceWorkers.includes("data.type === 'activate-update' && data.revision === VX_PWA.revision"));
assert.ok(bundlerServiceWorkers.includes('self.skipWaiting()'));
assert.ok(!bundlerServiceWorkers.includes('clients.claim('));
assert.ok(bundlerServiceWorkers.includes("precache ?"), 'P3 caching code must remain gated behind an explicit precache descriptor');
assert.ok(bundlerServiceWorkers.includes('navigator.serviceWorker.register'));
assert.ok(bundlerServiceWorkers.includes('window.isSecureContext'));
assert.ok(bundlerServiceWorkers.includes("'vx:pwa:update-ready'"));
assert.ok(bundlerServiceWorkers.includes("window.addEventListener('load'"));
assert.ok(bundlerPlugin.includes('development ? [] : serviceWorkerClientRegistrationSource(serviceWorkers)'));
assert.ok(!bundlerPlugin.includes("if (import.meta.hot) {\n  navigator.serviceWorker"), 'dev HMR path must not own service worker registration');

console.log('VX PWA Service Worker Ownership P2 verification passed.');
function source(relative) { return readFileSync(join(root, relative), 'utf8'); }
