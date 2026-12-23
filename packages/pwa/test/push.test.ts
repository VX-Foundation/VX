import { afterEach, describe, expect, it } from 'vitest';
import {
  createPWAPushController,
  onPWAPushEvent,
  parsePWAPushSubscriptionRecord,
  reconcilePWAPushSubscriptions,
  serializePWAPushSubscriptionRecord,
  snapshotPushSubscription
} from '../src/push.js';

const originalWindow = (globalThis as unknown as { window?: unknown }).window;

afterEach(() => {
  const root = globalThis as unknown as { window?: unknown };
  if (originalWindow === undefined) delete root.window;
  else root.window = originalWindow;
});

describe('PWA P8 Push contracts', () => {
  it('is SSR-safe and never subscribes implicitly', async () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    const controller = createPWAPushController();
    expect(controller.snapshot()).toEqual({ supported: false, permission: 'unsupported', subscription: null, endpoint: null, expirationTime: null, expired: false, rotation: 'none' });
    await expect(controller.refresh()).resolves.toMatchObject({ supported: false, permission: 'unsupported' });
  });

  it('subscribes only after an explicit call and exposes a backend-safe record', async () => {
    const fake = fakePushBrowser();
    setWindow(fake.window);
    const controller = createPWAPushController();
    expect(fake.subscribeCalls).toBe(0);

    const subscription = await controller.subscribe({ applicationServerKey: fake.applicationServerKey });
    expect(fake.subscribeCalls).toBe(1);
    expect(subscription.schema).toBe('vx.pwa.push-subscription');
    expect(subscription.endpoint).toBe('https://push.example.test/subscription-1');
    expect(subscription.keys.p256dh).toBeTruthy();
    expect(subscription.keys.auth).toBeTruthy();
    expect(subscription.options.userVisibleOnly).toBe(true);
    expect(subscription.expired).toBe(false);
    expect(controller.rotation).toBe('created');

    const serialized = serializePWAPushSubscriptionRecord(subscription);
    expect(parsePWAPushSubscriptionRecord(JSON.parse(serialized))).toEqual(subscription);
  });

  it('detects server-side rotation and expiration without sending push', () => {
    const first = snapshotPushSubscription(fakeSubscription('subscription-1', null), 1_000);
    const second = snapshotPushSubscription(fakeSubscription('subscription-2', 20_000), 1_000);
    expect(reconcilePWAPushSubscriptions(first, second, 1_000)).toMatchObject({ state: 'rotated', retire: [first.id] });
    expect(reconcilePWAPushSubscriptions(second, parsePWAPushSubscriptionRecord({ ...second, expirationTime: 500 }, 1_000), 1_000).state).toBe('expired');
  });

  it('refuses to silently reuse a subscription bound to another application server key', async () => {
    const fake = fakePushBrowser();
    setWindow(fake.window);
    const controller = createPWAPushController();
    await controller.subscribe({ applicationServerKey: fake.applicationServerKey });
    await expect(controller.subscribe({ applicationServerKey: Uint8Array.from({ length: 65 }, (_, i) => (i + 17) % 255) })).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(fake.unsubscribeCalls).toBe(0);
  });

  it('forwards worker changes as non-authoritative hints', () => {
    const fake = fakePushBrowser();
    setWindow(fake.window);
    const events: unknown[] = [];
    const stop = onPWAPushEvent((event) => events.push(event));
    fake.emitMessage({ vxPwa: 1, type: 'push-subscription-change', oldSubscription: { endpoint: 'https://push.example.test/old', expirationTime: null, keys: { untrusted: true } }, newSubscription: { endpoint: 'https://push.example.test/new', expirationTime: 1234 } });
    fake.emitMessage({ vxPwa: 1, type: 'push', data: 'payload', displayed: true, oversize: false });
    expect(events).toEqual([
      { type: 'subscription-change', oldSubscription: { endpoint: 'https://push.example.test/old', expirationTime: null }, newSubscription: { endpoint: 'https://push.example.test/new', expirationTime: 1234 } },
      { type: 'push', data: 'payload', displayed: true, oversize: false }
    ]);
    stop();
  });
});

function setWindow(value: unknown): void { (globalThis as unknown as { window?: unknown }).window = value; }

function fakePushBrowser() {
  const applicationServerKey = Uint8Array.from({ length: 65 }, (_, i) => (i + 1) % 255);
  let current: ReturnType<typeof fakeSubscription> | null = null;
  let subscribeCalls = 0;
  let unsubscribeCalls = 0;
  const messageListeners = new Set<(event: unknown) => void>();
  const registration = {
    pushManager: {
      async getSubscription() { return current; },
      async permissionState() { return 'granted' as const; },
      async subscribe() { subscribeCalls += 1; current = fakeSubscription('subscription-1', null, applicationServerKey, () => { unsubscribeCalls += 1; current = null; }); return current; }
    }
  };
  const window = {
    isSecureContext: true,
    PushManager: function PushManager() {},
    navigator: { serviceWorker: {
      ready: Promise.resolve(registration),
      addEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') messageListeners.add(listener); },
      removeEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') messageListeners.delete(listener); }
    } }
  };
  return {
    window,
    applicationServerKey,
    get subscribeCalls() { return subscribeCalls; },
    get unsubscribeCalls() { return unsubscribeCalls; },
    emitMessage(data: unknown) { for (const listener of messageListeners) listener({ data }); }
  };
}

function fakeSubscription(id: string, expirationTime: number | null, applicationServerKey = Uint8Array.from({ length: 65 }, (_, i) => (i + 1) % 255), onUnsubscribe: () => void = () => {}) {
  const p256dh = Uint8Array.from({ length: 65 }, (_, i) => (i + 33) % 255);
  const auth = Uint8Array.from({ length: 16 }, (_, i) => (i + 77) % 255);
  return {
    endpoint: `https://push.example.test/${id}`,
    expirationTime,
    options: { userVisibleOnly: true, applicationServerKey },
    getKey(name: 'p256dh' | 'auth') { const value = name === 'p256dh' ? p256dh : auth; return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength); },
    async unsubscribe() { onUnsubscribe(); return true; }
  };
}
