import { afterEach, describe, expect, it } from 'vitest';
import { createPWANotificationsController, createPWAPushNotificationEnvelope } from '../src/notifications.js';
import { settledWorkerRegistration } from '../src/worker-ready.js';

describe('pages without a registered service worker', () => {
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });

  it('reports no registration instead of waiting on a promise that never settles', async () => {
    const never = new Promise<{ scope: string }>(() => undefined);
    expect(await settledWorkerRegistration({ ready: never, getRegistration: async () => undefined })).toBeUndefined();
    expect(await settledWorkerRegistration(undefined)).toBeUndefined();
    const registration = { scope: '/' };
    expect(await settledWorkerRegistration({ ready: Promise.resolve(registration), getRegistration: async () => registration })).toBe(registration);
    expect(await settledWorkerRegistration({ ready: Promise.resolve(registration) })).toBe(registration);
  });

  it('settles notifications.show when the page has no worker', async () => {
    (globalThis as { window?: unknown }).window = {
      isSecureContext: true,
      Notification: { permission: 'granted', requestPermission: async () => 'granted' },
      navigator: { serviceWorker: { ready: new Promise(() => undefined), getRegistration: async () => undefined } }
    };
    const outcome = await Promise.race([
      createPWANotificationsController().show('Hello').then(() => 'settled', () => 'settled'),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 300))
    ]);
    expect(outcome).toBe('settled');
  });
});

describe('notification URL validation', () => {
  it('rejects whitespace and control characters that a URL parser would strip', () => {
    for (const value of ['/\t/evil.example/phish', '/ /evil.example', '/a\u007fb', '/\n/evil.example']) {
      expect(() => createPWAPushNotificationEnvelope('t', { navigate: value }), JSON.stringify(value)).toThrow(TypeError);
      expect(() => createPWAPushNotificationEnvelope('t', { icon: value }), JSON.stringify(value)).toThrow(TypeError);
    }
    expect(new URL('/\t/evil.example/phish', 'https://app.example').origin).toBe('https://evil.example');
  });

  it('rejects asset fragments the service worker would silently drop', () => {
    expect(() => createPWAPushNotificationEnvelope('t', { icon: '/icons/sprite.svg#bell' })).toThrow(TypeError);
    expect(createPWAPushNotificationEnvelope('t', { icon: '/icons/bell.png', navigate: '/inbox?tab=new' }).notification.title).toBe('t');
  });
});
