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
const push = await moduleFrom('packages/pwa/dist/push.js');
const notifications = await moduleFrom('packages/pwa/dist/notifications.js');
const bundler = await moduleFrom('packages/bundler/dist/service-workers.js');

const disabled = config.normalizePWAOptions({ name: 'P8', precache: false, runtimeCache: false, offline: false, updates: false });
assert.equal(disabled.push, false, 'Push must remain disabled by default');
assert.equal(disabled.notifications, false, 'Notifications must remain disabled by default');
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, push: true }), /VX_PWA_PUSH_REQUIRES_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, notifications: true }), /VX_PWA_NOTIFICATIONS_REQUIRE_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ notifications: { maxPushPayloadBytes: 512 } }), /between 1024 and 65536/);
assert.equal(contract.PWA_P8_DISABLED_CAPABILITIES.push, 'disabled');
assert.equal(contract.PWA_P8_DISABLED_CAPABILITIES.notifications, 'disabled');
assert.equal(contract.PWA_P8_PUSH_CAPABILITIES.push, 'active');
assert.equal(contract.PWA_P8_NOTIFICATIONS_CAPABILITIES.notifications, 'active');
assert.equal(contract.PWA_P8_CAPABILITIES.push, 'active');
assert.equal(contract.PWA_P8_CAPABILITIES.notifications, 'active');

const resolved = config.normalizePWAOptions({
  name: 'P8', precache: false, runtimeCache: false, offline: false, updates: false,
  push: { mode: 'user-visible' }, notifications: { maxPushPayloadBytes: 16 * 1024 }
});
const plan = worker.createPWAServiceWorkerPlan(resolved, Object.freeze({ publicDir: 'public', site: 'https://example.test/' }));
assert.ok(plan?.descriptor.push);
assert.ok(plan?.descriptor.notifications);
assert.equal(plan.descriptor.push.mode, 'user-visible');
assert.equal(plan.descriptor.notifications.maxPushPayloadBytes, 16 * 1024);
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);

const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p8-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(out, [plan.descriptor]);
  assert.ok(built);
  const manifest = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  const script = readFileSync(built.scriptPath, 'utf8');
  assert.equal(manifest.push.transport, 'application-server-owned');
  assert.equal(manifest.push.sendsPush, false);
  assert.equal(manifest.notifications.permissionPrompt, 'application-explicit-only');
  assert.deepEqual(manifest.lifecycle.push, ['push', 'pushsubscriptionchange']);
  assert.deepEqual(manifest.lifecycle.notifications, ['notificationclick', 'notificationclose']);
  for (const phrase of [
    "self.addEventListener('push'", "self.addEventListener('pushsubscriptionchange'",
    "self.addEventListener('notificationclick'", "self.addEventListener('notificationclose'",
    'VX_P8_RAW_PUSH_MAX_BYTES', "schema !== 'vx.pwa.push-notification'", 'Object.create(null)'
  ]) assert.ok(script.includes(phrase), `P8 worker missing ${phrase}`);
  assert.ok(!script.includes('sendPush('));
  new vm.Script(script); // generated worker must be syntactically valid JavaScript

  const artifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: `sha256:${'0'.repeat(64)}`, iconCount: 0, maskableIconCount: 0, startUrl: '/', scope: '/' },
    plan.artifact,
    false,
    undefined, true,
    undefined, true,
    undefined, true,
    undefined, true,
    true, true
  );
  assert.equal(artifact.phase, 'push-notifications');
  assert.equal(artifact.capabilities.installability, 'active');
  assert.equal(artifact.capabilities.push, 'active');
  assert.equal(artifact.capabilities.notifications, 'active');
} finally {
  rmSync(out, { recursive: true, force: true });
}

// Server-side subscription record: deterministic identity, strict parsing, rotation and expiration.
const first = push.snapshotPushSubscription(fakeSubscription('one', null), 1_000);
const second = push.snapshotPushSubscription(fakeSubscription('two', 20_000), 1_000);
assert.match(first.id, /^sha256:[a-f0-9]{64}$/);
assert.deepEqual(push.parsePWAPushSubscriptionRecord(JSON.parse(push.serializePWAPushSubscriptionRecord(first))), first);
assert.deepEqual(push.reconcilePWAPushSubscriptions(first, second, 1_000).retire, [first.id]);
assert.equal(push.reconcilePWAPushSubscriptions(first, second, 1_000).state, 'rotated');
const expired = push.parsePWAPushSubscriptionRecord({ ...second, expirationTime: 500, expired: false }, 1_000);
assert.equal(expired.expired, true, 'server parser must recompute expiration instead of trusting the client flag');

// Notifications: no implicit permission request; strict envelope is portable to the application backend.
const rootGlobal = globalThis;
const previousWindow = rootGlobal.window;
try {
  let permissionRequests = 0;
  const shown = [];
  let permission = 'default';
  rootGlobal.window = {
    isSecureContext: true,
    Notification: {
      get permission() { return permission; },
      async requestPermission() { permissionRequests += 1; permission = 'granted'; return permission; }
    },
    navigator: { serviceWorker: { ready: Promise.resolve({ async showNotification(title, options) { shown.push({ title, options }); } }) } }
  };
  const controller = notifications.createPWANotificationsController();
  assert.equal(permissionRequests, 0);
  assert.equal(controller.permission, 'default');
  assert.equal(await controller.requestPermission(), 'granted');
  assert.equal(permissionRequests, 1);
  await controller.show('Ready', { body: 'Open app', navigate: '/inbox' });
  assert.equal(shown.length, 1);

  const envelope = notifications.createPWAPushNotificationEnvelope('New message', {
    body: 'Open inbox', navigate: '/inbox', actions: [{ action: 'open', title: 'Open', navigate: '/inbox' }]
  });
  const serialized = notifications.serializePWAPushNotificationEnvelope(envelope);
  assert.deepEqual(notifications.parsePWAPushNotificationEnvelope(JSON.parse(serialized)), envelope);
  assert.throws(() => notifications.normalizeNotificationOptions({ navigate: 'https://evil.example/' }), /same-origin/);
  assert.throws(() => notifications.normalizeNotificationOptions({ actions: [{ action: '__proto__', title: 'unsafe' }] }), /reserved/);
} finally {
  if (previousWindow === undefined) delete rootGlobal.window;
  else rootGlobal.window = previousWindow;
}

// Source-level no-delivery invariant.
const pushSource = readFileSync(join(root, 'packages/pwa/src/push.ts'), 'utf8');
const indexSource = readFileSync(join(root, 'packages/pwa/src/index.ts'), 'utf8');
assert.ok(pushSource.includes('VX validates and serializes it but never sends a push message'));
assert.ok(!/export\s+(?:async\s+)?function\s+sendPush\b/.test(pushSource));
assert.ok(indexSource.includes('application backend owns persistence, reconciliation and delivery'));

console.log('VX PWA Push + Notifications P8 verification passed.');

async function moduleFrom(relative) {
  return import(`${pathToFileURL(join(root, relative)).href}?p8=${nonce}`);
}

function fakeSubscription(id, expirationTime) {
  const server = Uint8Array.from({ length: 65 }, (_, i) => (i + 1) % 255);
  const p256dh = Uint8Array.from({ length: 65 }, (_, i) => (i + 31) % 255);
  const auth = Uint8Array.from({ length: 16 }, (_, i) => (i + 91) % 255);
  return {
    endpoint: `https://push.example.test/${id}`,
    expirationTime,
    options: { userVisibleOnly: true, applicationServerKey: server },
    getKey(name) {
      const value = name === 'p256dh' ? p256dh : auth;
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
    },
    async unsubscribe() { return true; }
  };
}
