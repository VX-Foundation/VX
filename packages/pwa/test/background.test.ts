import { afterEach, describe, expect, it } from 'vitest';
import { createPWABackgroundController, onPWABackgroundEvent } from '../src/background.js';

const originalWindow = (globalThis as unknown as { window?: unknown }).window;

afterEach(() => {
  const root = globalThis as unknown as { window?: unknown };
  if (originalWindow === undefined) delete root.window;
  else root.window = originalWindow;
});

describe('PWA P9 background capabilities', () => {
  it('is SSR-safe and reports unsupported without registering work', async () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    const controller = createPWABackgroundController();
    expect(controller.snapshot().sync.state).toBe('unsupported');
    await expect(controller.refresh()).resolves.toMatchObject({ sync: { state: 'unsupported' } });
  });

  it('feature-detects configured Background Sync before registering', async () => {
    const fake = fakeBrowser({ sync: true, periodicSync: true });
    setWindow(fake.window);
    const controller = createPWABackgroundController();
    await expect(controller.refresh()).resolves.toEqual({
      sync: { state: 'available', configured: true, supported: true },
      periodicSync: { state: 'available', configured: true, supported: true, permission: 'granted' }
    });
    expect(fake.syncRegistrations).toEqual([]);
    expect(fake.periodicRegistrations).toEqual([]);

    const sync = await controller.registerSync({ id: 'outbox', endpoint: '/api/pwa/outbox' });
    expect(sync.mode).toBe('background');
    expect(fake.syncRegistrations).toHaveLength(1);
    expect(fake.fetches).toHaveLength(0);

    const periodic = await controller.registerPeriodicSync({ id: 'catalog', endpoint: '/api/pwa/catalog', minIntervalMs: 60_000 });
    expect(periodic.mode).toBe('background');
    expect(fake.periodicRegistrations).toHaveLength(1);
    expect(fake.fetches).toHaveLength(0);
  });

  it('executes the required foreground fallback instead of pretending unsupported APIs work', async () => {
    const fake = fakeBrowser({ sync: true, periodicSync: true, nativeSync: false, nativePeriodicSync: false });
    setWindow(fake.window);
    const controller = createPWABackgroundController();

    const sync = await controller.registerSync({ id: 'outbox', endpoint: '/api/pwa/outbox' });
    expect(sync).toMatchObject({ kind: 'sync', mode: 'foreground-fallback', fallback: 'foreground', reason: 'unsupported', responseStatus: 204 });

    const periodic = await controller.registerPeriodicSync({ id: 'catalog', endpoint: '/api/pwa/catalog', minIntervalMs: 60_000 });
    expect(periodic).toMatchObject({ kind: 'periodic-sync', mode: 'foreground-fallback', fallback: 'foreground', reason: 'unsupported', responseStatus: 204 });
    expect(fake.fetches.map((entry) => entry.input)).toEqual(['/api/pwa/outbox', '/api/pwa/catalog']);
  });

  it('fails closed when application configuration did not enable the capability', async () => {
    const fake = fakeBrowser({ sync: false, periodicSync: false });
    setWindow(fake.window);
    const controller = createPWABackgroundController();
    await expect(controller.registerSync({ id: 'outbox', endpoint: '/api/pwa/outbox' })).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(fake.fetches).toHaveLength(0);
  });


  it('rejects unsafe task identities and raw non-ASCII endpoints', async () => {
    const fake = fakeBrowser({ sync: true, periodicSync: false, nativeSync: false });
    setWindow(fake.window);
    const controller = createPWABackgroundController();
    await expect(controller.registerSync({ id: '__proto__', endpoint: '/api/pwa/outbox' })).rejects.toBeInstanceOf(TypeError);
    await expect(controller.registerSync({ id: 'outbox', endpoint: '/api/pwa/\u00e3o' })).rejects.toBeInstanceOf(TypeError);
    expect(fake.fetches).toHaveLength(0);
  });

  it('accepts only framework-owned worker result messages', () => {
    const fake = fakeBrowser({ sync: true, periodicSync: false });
    setWindow(fake.window);
    const events: unknown[] = [];
    const stop = onPWABackgroundEvent((event) => events.push(event));
    fake.emitMessage({ vxPwa: 1, type: 'background-result', kind: 'sync', id: 'outbox', endpoint: '/api/pwa/outbox', ok: true, status: 204 });
    fake.emitMessage({ vxPwa: 1, type: 'background-result', kind: 'sync', id: '__proto__', endpoint: '/api/pwa/evil', ok: true, status: 200 });
    expect(events).toEqual([{ type: 'sync', id: 'outbox', endpoint: '/api/pwa/outbox', ok: true, status: 204 }]);
    stop();
  });
});

function setWindow(value: unknown): void { (globalThis as unknown as { window?: unknown }).window = value; }

function fakeBrowser(options: { sync: boolean; periodicSync: boolean; nativeSync?: boolean; nativePeriodicSync?: boolean }) {
  const syncRegistrations: string[] = [];
  const periodicRegistrations: Array<{ tag: string; minInterval: number }> = [];
  const periodicTags: string[] = [];
  const syncTags: string[] = [];
  const fetches: Array<{ input: string; init?: Record<string, unknown> }> = [];
  const messageListeners = new Set<(event: unknown) => void>();

  class FakeMessageChannel {
    port1 = { onmessage: null as null | ((event: { data?: unknown }) => void), close() {} };
    port2 = { deliver: (data: unknown) => this.port1.onmessage?.({ data }) };
  }

  const worker = {
    postMessage(_message: unknown, transfer?: readonly unknown[]) {
      const port = transfer?.[0] as { deliver?: (data: unknown) => void } | undefined;
      port?.deliver?.({ vxPwa: 1, type: 'status', background: { sync: options.sync, periodicSync: options.periodicSync } });
    }
  };
  const registration: Record<string, unknown> = { active: worker };
  if (options.nativeSync !== false) registration['sync'] = {
    async register(tag: string) { syncRegistrations.push(tag); syncTags.push(tag); },
    async getTags() { return [...syncTags]; }
  };
  if (options.nativePeriodicSync !== false) registration['periodicSync'] = {
    async register(tag: string, value: { minInterval: number }) { periodicRegistrations.push({ tag, minInterval: value.minInterval }); periodicTags.push(tag); },
    async unregister(tag: string) { const index = periodicTags.indexOf(tag); if (index >= 0) periodicTags.splice(index, 1); },
    async getTags() { return [...periodicTags]; }
  };

  const window = {
    isSecureContext: true,
    MessageChannel: FakeMessageChannel,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    fetch: async (input: string, init?: Record<string, unknown>) => { fetches.push({ input, ...(init ? { init } : {}) }); return { ok: true, status: 204 }; },
    navigator: {
      permissions: { async query() { return { state: 'granted' }; } },
      serviceWorker: {
        ready: Promise.resolve(registration),
        addEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') messageListeners.add(listener); },
        removeEventListener(type: string, listener: (event: unknown) => void) { if (type === 'message') messageListeners.delete(listener); }
      }
    }
  };
  return {
    window, syncRegistrations, periodicRegistrations, fetches,
    emitMessage(data: unknown) { for (const listener of messageListeners) listener({ data }); }
  };
}
