import { afterEach, describe, expect, it } from 'vitest';
import {
  createPWANotificationsController,
  createPWAPushNotificationEnvelope,
  normalizeNotificationOptions,
  onPWANotificationEvent,
  parsePWAPushNotificationEnvelope,
  serializePWAPushNotificationEnvelope
} from '../src/notifications.js';

const originalWindow = (globalThis as unknown as { window?: unknown }).window;

afterEach(() => {
  const root = globalThis as unknown as { window?: unknown };
  if (originalWindow === undefined) delete root.window;
  else root.window = originalWindow;
});

describe('PWA P8 Notifications contracts', () => {
  it('does not request permission or show UI until application code explicitly asks', async () => {
    const fake = fakeNotificationBrowser('default');
    setWindow(fake.window);
    const controller = createPWANotificationsController();
    expect(controller.permission).toBe('default');
    expect(fake.permissionRequests).toBe(0);
    expect(fake.shown).toHaveLength(0);

    await expect(controller.requestPermission()).resolves.toBe('granted');
    expect(fake.permissionRequests).toBe(1);
    await controller.show('Build complete', { body: 'Your app is ready.', navigate: '/dashboard', tag: 'build' });
    expect(fake.shown).toHaveLength(1);
    expect(fake.shown[0]).toMatchObject({ title: 'Build complete', options: { body: 'Your app is ready.', tag: 'build' } });
  });

  it('creates a strict server-authored push-notification envelope', () => {
    const envelope = createPWAPushNotificationEnvelope('New message', {
      body: 'Open the inbox',
      navigate: '/inbox?from=push',
      actions: [{ action: 'open', title: 'Open', navigate: '/inbox' }],
      data: { conversationId: 'c1' }
    });
    expect(parsePWAPushNotificationEnvelope(JSON.parse(serializePWAPushNotificationEnvelope(envelope)))).toEqual(envelope);
    const large = createPWAPushNotificationEnvelope('Report', { data: { text: 'x'.repeat(12 * 1024) } });
    expect(() => serializePWAPushNotificationEnvelope(large, { maxBytes: 4 * 1024 })).toThrow('exceeds 4096 bytes');
    expect(serializePWAPushNotificationEnvelope(large)).toContain('Report');
    expect(() => serializePWAPushNotificationEnvelope(large, { maxBytes: 100 })).toThrow(RangeError);
    expect(() => normalizeNotificationOptions({ actions: [{ action: '__proto__', title: 'Unsafe' }] })).toThrow('reserved');
    expect(() => normalizeNotificationOptions({ navigate: 'https://evil.example/' })).toThrow('same-origin');
    expect(() => parsePWAPushNotificationEnvelope({ schema: 'vx.pwa.push-notification', version: 1, notification: { title: 'x', options: { unknown: true } } })).toThrow('unsupported');
  });

  it('is fail-closed when notifications are unsupported or permission is denied', async () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    const unsupported = createPWANotificationsController();
    expect(unsupported.snapshot()).toEqual({ supported: false, permission: 'unsupported' });
    await expect(unsupported.show('Hello')).rejects.toMatchObject({ name: 'NotSupportedError' });

    const fake = fakeNotificationBrowser('denied', false);
    setWindow(fake.window);
    const denied = createPWANotificationsController();
    await expect(denied.show('Hello')).rejects.toMatchObject({ name: 'NotAllowedError' });
  });

  it('forwards only framework-owned click/close events', () => {
    const fake = fakeNotificationBrowser('granted');
    setWindow(fake.window);
    const seen: unknown[] = [];
    const stop = onPWANotificationEvent((event) => seen.push(event));
    fake.emitMessage({ vxPwa: 1, type: 'notification-click', action: 'open', tag: 'mail', navigate: '/inbox' });
    fake.emitMessage({ vxPwa: 1, type: 'notification-close', tag: 'mail' });
    fake.emitMessage({ type: 'notification-click', navigate: '/ignored' });
    expect(seen).toEqual([
      { type: 'click', action: 'open', tag: 'mail', navigate: '/inbox' },
      { type: 'close', tag: 'mail' }
    ]);
    stop();
  });
});

function setWindow(value: unknown): void { (globalThis as unknown as { window?: unknown }).window = value; }

function fakeNotificationBrowser(initial: 'default' | 'granted' | 'denied', grantOnRequest = true) {
  let permission: 'default' | 'granted' | 'denied' = initial;
  let permissionRequests = 0;
  const shown: Array<{ title: string; options?: Record<string, unknown> }> = [];
  const listeners = new Set<(event: unknown) => void>();
  const Notification = {
    get permission() { return permission; },
    async requestPermission() { permissionRequests += 1; if (grantOnRequest) permission = 'granted'; return permission; }
  };
  const window = {
    isSecureContext: true,
    Notification,
    navigator: { serviceWorker: {
      ready: Promise.resolve({ async showNotification(title: string, options?: Record<string, unknown>) { shown.push({ title, ...(options !== undefined ? { options } : {}) }); } }),
      addEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') listeners.add(listener); },
      removeEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') listeners.delete(listener); }
    } }
  };
  return {
    window,
    shown,
    get permissionRequests() { return permissionRequests; },
    emitMessage(data: unknown) { for (const listener of listeners) listener({ data }); }
  };
}
