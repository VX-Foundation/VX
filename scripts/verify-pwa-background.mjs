import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const background = await moduleFrom('packages/pwa/dist/background.js');
const bundler = await moduleFrom('packages/bundler/dist/service-workers.js');

const defaults = config.normalizePWAOptions({ name: 'P9', precache: false, runtimeCache: false, offline: false, updates: false });
assert.equal(defaults.background, false, 'P9 background capabilities must remain disabled by default');
assert.throws(() => config.normalizePWAOptions({ background: { sync: { enabled: true } } }), /VX_PWA_BACKGROUND_FALLBACK_REQUIRED/);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, background: { sync: { enabled: true, fallback: 'foreground' } } }), /VX_PWA_BACKGROUND_REQUIRES_SERVICE_WORKER/);
assert.equal(contract.PWA_P9_CAPABILITIES.background, 'active');

const resolved = config.normalizePWAOptions({
  name: 'P9', precache: false, runtimeCache: false, offline: false, updates: false,
  background: {
    sync: { enabled: true, fallback: 'foreground' },
    periodicSync: { enabled: true, fallback: 'foreground' }
  }
});
assert.equal(resolved.background.sync.fallback, 'foreground');
assert.equal(resolved.background.periodicSync.fallback, 'foreground');
const plan = worker.createPWAServiceWorkerPlan(resolved, Object.freeze({ publicDir: 'public', site: 'https://example.test/' }));
assert.ok(plan?.descriptor.background?.sync);
assert.ok(plan?.descriptor.background?.periodicSync);

const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p9-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(out, [plan.descriptor]);
  assert.ok(built);
  const manifest = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  const script = readFileSync(built.scriptPath, 'utf8');
  assert.equal(manifest.background.featureDetection, 'runtime-required');
  assert.equal(manifest.background.fallback, 'foreground-required');
  assert.equal(manifest.background.periodicSync.scheduling, 'browser-controlled');
  assert.deepEqual(manifest.lifecycle.background, ['sync', 'periodicsync']);
  for (const phrase of ["self.addEventListener('sync'", "self.addEventListener('periodicsync'", 'VX_P9_SYNC_PREFIX', 'vxP9SafeEndpoint', "method: 'POST'", "credentials: 'same-origin'", "redirect: 'error'"]) assert.ok(script.includes(phrase), `P9 worker missing ${phrase}`);
  new vm.Script(script);

  const artifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: `sha256:${'0'.repeat(64)}`, iconCount: 0, maskableIconCount: 0, startUrl: '/', scope: '/' },
    plan.artifact,
    false,
    undefined, true,
    undefined, true,
    undefined, true,
    undefined, true,
    false, false, true
  );
  assert.equal(artifact.phase, 'background-capabilities');
  assert.equal(artifact.capabilities.background, 'active');
  assert.equal(artifact.capabilities.push, 'disabled');
  assert.equal(artifact.capabilities.notifications, 'disabled');
} finally {
  rmSync(out, { recursive: true, force: true });
}

// Runtime feature detection + fallback: configured is not the same thing as browser-supported.
const previousWindow = globalThis.window;
try {
  const fake = fakeBrowser({ syncConfigured: true, periodicConfigured: true, nativeSync: false, nativePeriodic: false });
  globalThis.window = fake.window;
  const controller = background.createPWABackgroundController();
  const state = await controller.refresh();
  assert.equal(state.sync.state, 'unsupported');
  assert.equal(state.sync.configured, true);
  const sync = await controller.registerSync({ id: 'outbox', endpoint: '/api/pwa/outbox' });
  assert.equal(sync.mode, 'foreground-fallback');
  assert.equal(sync.reason, 'unsupported');
  assert.equal(fake.fetches.length, 1);
  assert.equal(fake.fetches[0].input, '/api/pwa/outbox');
} finally {
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
}

const hostSource = readFileSync(join(root, 'packages/plugins/src/host.ts'), 'utf8');
assert.ok(hostSource.includes('validateServiceWorkerPush'));
assert.ok(hostSource.includes('validateServiceWorkerNotifications'));
assert.ok(hostSource.includes('validateServiceWorkerBackground'));
assert.ok(hostSource.includes('...(background ? { background } : {})'), 'Plugin Host must preserve P9 descriptor fields');

console.log('VX PWA Background Capabilities P9 verification passed.');

async function moduleFrom(relative) { return import(`${pathToFileURL(join(root, relative)).href}?p9=${nonce}`); }

function fakeBrowser({ syncConfigured, periodicConfigured, nativeSync, nativePeriodic }) {
  const fetches = [];
  class FakeMessageChannel {
    port1 = { onmessage: null, close() {} };
    port2 = { deliver: (data) => this.port1.onmessage?.({ data }) };
  }
  const worker = { postMessage(_message, transfer) { transfer?.[0]?.deliver?.({ vxPwa: 1, type: 'status', background: { sync: syncConfigured, periodicSync: periodicConfigured } }); } };
  const registration = { active: worker };
  if (nativeSync) registration.sync = { async register() {}, async getTags() { return []; } };
  if (nativePeriodic) registration.periodicSync = { async register() {}, async unregister() {}, async getTags() { return []; } };
  return {
    fetches,
    window: {
      isSecureContext: true,
      MessageChannel: FakeMessageChannel,
      setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
      fetch: async (input, init) => { fetches.push({ input, init }); return { ok: true, status: 204 }; },
      navigator: { permissions: { async query() { return { state: 'granted' }; } }, serviceWorker: { ready: Promise.resolve(registration) } }
    }
  };
}
