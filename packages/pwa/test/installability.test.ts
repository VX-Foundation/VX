import { afterEach, describe, expect, it } from 'vitest';
import { createPWAInstallController } from '../src/client.js';

const originalWindow = (globalThis as unknown as { window?: unknown }).window;

afterEach(() => {
  const root = globalThis as unknown as { window?: unknown };
  if (originalWindow === undefined) delete root.window;
  else root.window = originalWindow;
});

describe('PWA P7 installability controller', () => {
  it('is SSR-safe and never claims a prompt that does not exist', async () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    const controller = createPWAInstallController();
    expect(controller.snapshot()).toEqual({
      state: 'unsupported',
      installable: false,
      installed: false,
      standalone: false,
      unsupported: true
    });
    await expect(controller.install()).resolves.toEqual({ outcome: 'unsupported', state: 'unsupported' });
    controller.dispose();
  });

  it('captures beforeinstallprompt without opening browser UI until install() is called', async () => {
    const browser = fakeBrowser();
    setWindow(browser.target);
    const controller = createPWAInstallController();
    const snapshots: string[] = [];
    const unsubscribe = controller.subscribe((snapshot) => snapshots.push(snapshot.state));
    let prevented = 0;
    let prompted = 0;
    browser.emit({
      type: 'beforeinstallprompt',
      preventDefault() { prevented += 1; },
      prompt() { prompted += 1; },
      userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' })
    });

    expect(prevented).toBe(1);
    expect(prompted).toBe(0);
    expect(controller.state).toBe('installable');
    expect(controller.installable).toBe(true);

    const result = await controller.install();
    expect(prompted).toBe(1);
    expect(result).toEqual({ outcome: 'accepted', state: 'installed', platform: 'web' });
    expect(controller.installed).toBe(true);
    expect(controller.installable).toBe(false);
    expect(snapshots).toEqual(['unsupported', 'installable', 'unsupported', 'installed']);
    unsubscribe();
    controller.dispose();
  });

  it('returns dismissed and does not replay a one-shot prompt', async () => {
    const browser = fakeBrowser();
    setWindow(browser.target);
    const controller = createPWAInstallController();
    let prompted = 0;
    browser.emit({
      type: 'beforeinstallprompt',
      preventDefault() {},
      prompt() { prompted += 1; },
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });

    await expect(controller.install()).resolves.toEqual({ outcome: 'dismissed', state: 'unsupported' });
    expect(prompted).toBe(1);
    await expect(controller.install()).resolves.toEqual({ outcome: 'unsupported', state: 'unsupported' });
    expect(prompted).toBe(1);
    controller.dispose();
  });

  it('treats standalone mode as installed without inventing another install prompt', async () => {
    const browser = fakeBrowser({ standalone: true });
    setWindow(browser.target);
    const controller = createPWAInstallController();
    expect(controller.snapshot()).toEqual({
      state: 'standalone',
      installable: false,
      installed: true,
      standalone: true,
      unsupported: false
    });
    await expect(controller.install()).resolves.toEqual({ outcome: 'already-installed', state: 'standalone' });
    controller.dispose();
  });

  it('observes appinstalled and reports prompt failures without throwing capability guesses', async () => {
    const browser = fakeBrowser();
    setWindow(browser.target);
    const controller = createPWAInstallController();
    browser.emit({
      type: 'beforeinstallprompt',
      preventDefault() {},
      prompt() { const error = new Error('gesture required'); error.name = 'NotAllowedError'; throw error; }
    });
    // The prompt was never shown, so the one-shot event stays usable for the next user gesture.
    await expect(controller.install()).resolves.toEqual({ outcome: 'failed', state: 'installable', reason: 'NotAllowedError' });
    await expect(controller.install()).resolves.toMatchObject({ outcome: 'failed', reason: 'NotAllowedError' });

    browser.emit({ type: 'appinstalled' });
    expect(controller.state).toBe('installed');
    expect(controller.installed).toBe(true);
    controller.dispose();
  });
});

function setWindow(value: unknown): void {
  (globalThis as unknown as { window?: unknown }).window = value;
}

function fakeBrowser(options: { standalone?: boolean } = {}) {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const mediaListeners = new Set<(event: unknown) => void>();
  const media = {
    matches: options.standalone === true,
    addEventListener(type: string, listener: (event: unknown) => void) { if (type === 'change') mediaListeners.add(listener); },
    removeEventListener(type: string, listener: (event: unknown) => void) { if (type === 'change') mediaListeners.delete(listener); }
  };
  const target = {
    onbeforeinstallprompt: null,
    navigator: { standalone: false },
    matchMedia() { return media; },
    addEventListener(type: string, listener: (event: unknown) => void) {
      const values = listeners.get(type) ?? new Set<(event: unknown) => void>();
      values.add(listener);
      listeners.set(type, values);
    },
    removeEventListener(type: string, listener: (event: unknown) => void) { listeners.get(type)?.delete(listener); },
    dispatchEvent() { return true; }
  };
  return {
    target,
    emit(event: { type: string } & Record<string, unknown>) { for (const listener of listeners.get(event.type) ?? []) listener(event); },
    setStandalone(value: boolean) { media.matches = value; for (const listener of mediaListeners) listener({ matches: value }); }
  };
}
