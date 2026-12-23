import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const client = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/client.js')).href}?p7=${nonce}`);
const foundation = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/foundation.js')).href}?p7=${nonce}`);
const contract = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/contract.js')).href}?p7=${nonce}`);

assert.equal(contract.PWA_P7_CAPABILITIES.installability, 'active');
assert.equal(contract.PWA_P7_CAPABILITIES.updates, 'active');
assert.equal(contract.PWA_P7_UPDATES_DISABLED_CAPABILITIES.installability, 'active');

const manifest = Object.freeze({
  href: '/manifest.webmanifest',
  fingerprintAlgorithm: 'sha256',
  fingerprint: `sha256:${'0'.repeat(64)}`,
  iconCount: 0,
  maskableIconCount: 0,
  startUrl: '/',
  scope: '/'
});
const updates = Object.freeze({
  href: '/vx.updates.json',
  descriptorArtifact: 'client/vx.updates.json',
  revision: `sha256:${'1'.repeat(64)}`,
  strategy: 'prompt',
  coordinationTimeoutMs: 1500,
  registryCacheName: 'vx-update-registry-test'
});
const artifact = foundation.createPWAFoundationArtifact(
  { mode: 'production', adapter: 'node', targets: ['browser'] },
  manifest,
  undefined,
  false,
  undefined,
  false,
  undefined,
  false,
  undefined,
  false,
  updates,
  false
);
assert.equal(artifact.phase, 'installation-ux');
assert.equal(artifact.capabilities.installability, 'active');

const rootGlobal = globalThis;
const previousWindow = rootGlobal.window;
try {
  delete rootGlobal.window;
  const server = client.createPWAInstallController();
  assert.deepEqual(server.snapshot(), {
    state: 'unsupported', installable: false, installed: false, standalone: false, unsupported: true
  });
  assert.deepEqual(await server.install(), { outcome: 'unsupported', state: 'unsupported' });
  server.dispose();

  const browser = fakeBrowser();
  rootGlobal.window = browser.target;
  const controller = client.createPWAInstallController();
  let prevented = 0;
  let prompted = 0;
  browser.emit({
    type: 'beforeinstallprompt',
    preventDefault() { prevented += 1; },
    prompt() { prompted += 1; },
    userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' })
  });
  assert.equal(prevented, 1);
  assert.equal(prompted, 0, 'P7 must never prompt just because beforeinstallprompt fired');
  assert.equal(controller.state, 'installable');
  assert.equal(controller.installable, true);
  assert.deepEqual(await controller.install(), { outcome: 'accepted', state: 'installed', platform: 'web' });
  assert.equal(prompted, 1);
  assert.equal(controller.installed, true);
  assert.equal(controller.installable, false);
  controller.dispose();

  const standaloneBrowser = fakeBrowser({ standalone: true });
  rootGlobal.window = standaloneBrowser.target;
  const standalone = client.createPWAInstallController();
  assert.equal(standalone.state, 'standalone');
  assert.equal(standalone.installed, true);
  assert.equal(standalone.installable, false);
  assert.deepEqual(await standalone.install(), { outcome: 'already-installed', state: 'standalone' });
  standalone.dispose();
} finally {
  if (previousWindow === undefined) delete rootGlobal.window;
  else rootGlobal.window = previousWindow;
}

console.log('VX PWA Installability & Installation UX P7 verification passed.');

function fakeBrowser(options = {}) {
  const listeners = new Map();
  const mediaListeners = new Set();
  const media = {
    matches: options.standalone === true,
    addEventListener(type, listener) { if (type === 'change') mediaListeners.add(listener); },
    removeEventListener(type, listener) { if (type === 'change') mediaListeners.delete(listener); }
  };
  const target = {
    onbeforeinstallprompt: null,
    navigator: { standalone: false },
    matchMedia() { return media; },
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
    dispatchEvent() { return true; }
  };
  return {
    target,
    emit(event) { for (const listener of listeners.get(event.type) ?? []) listener(event); },
    setStandalone(value) { media.matches = value; for (const listener of mediaListeners) listener({ matches: value }); }
  };
}
