import { expect, type BrowserContext, type Page } from '@playwright/test';

export const PWA_ORIGIN = 'http://127.0.0.1:4187';

export async function resetFixture(): Promise<FixtureState> {
  return control({ reset: true });
}

export async function setFixtureVersion(version: 'v1' | 'v2'): Promise<FixtureState> {
  return control({ version });
}

export async function setFault(input: { mode: 'none' | 'slow' | 'timeout' | 'flaky' | 'down'; paths?: string[]; delayMs?: number; failuresLeft?: number }): Promise<FixtureState> {
  return control({ fault: input });
}

export async function fixtureState(): Promise<FixtureState> {
  const response = await fetch(`${PWA_ORIGIN}/__vx_pwa/state`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`P14 fixture state failed with ${response.status}.`);
  return response.json() as Promise<FixtureState>;
}

export async function installPWA(page: Page): Promise<WorkerStatus> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('VX PWA Stable fixture');
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.active);
  });
  if (!(await hasController(page))) {
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  }
  const status = await readWorkerStatus(page, 'controller');
  if (!status) throw new Error('P14 expected an active controlling VX Service Worker.');
  return status;
}

export async function hasController(page: Page): Promise<boolean> {
  return page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
}

export async function readWorkerStatus(page: Page, target: 'controller' | 'active' | 'waiting' = 'active'): Promise<WorkerStatus | undefined> {
  return page.evaluate(async (kind) => {
    if (!('serviceWorker' in navigator) || typeof MessageChannel !== 'function') return undefined;
    const registration = await navigator.serviceWorker.getRegistration('/');
    const worker = kind === 'controller' ? navigator.serviceWorker.controller : registration?.[kind] ?? null;
    if (!worker) return undefined;
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(undefined); }, 2000);
      channel.port1.onmessage = (event) => { clearTimeout(timer); channel.port1.close(); resolve(event.data); };
      worker.postMessage({ vxPwa: 1, type: 'status' }, [channel.port2]);
    });
  }, target) as Promise<WorkerStatus | undefined>;
}

export async function inspectPWA(page: Page): Promise<DevtoolsSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const worker = registration?.active;
    if (!worker || typeof MessageChannel !== 'function') return undefined;
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(undefined); }, 2500);
      channel.port1.onmessage = (event) => { clearTimeout(timer); channel.port1.close(); resolve(event.data); };
      worker.postMessage({ vxPwa: 1, type: 'devtools-inspect' }, [channel.port2]);
    });
  }) as DevtoolsSnapshot | undefined;
  if (!snapshot || snapshot.type !== 'devtools-inspect') throw new Error('P14 DevTools inspection did not return a VX snapshot.');
  return snapshot;
}

export async function waitForWaitingWorker(page: Page, expectedRevision?: string): Promise<WorkerStatus> {
  if (expectedRevision) await expect.poll(async () => (await readWorkerStatus(page, 'waiting'))?.revision, { timeout: 10_000 }).toBe(expectedRevision);
  else await expect.poll(async () => Boolean((await readWorkerStatus(page, 'waiting'))?.revision), { timeout: 10_000 }).toBe(true);
  const status = await readWorkerStatus(page, 'waiting');
  if (!status) throw new Error('P14 expected a waiting worker.');
  return status;
}

export async function activateWaitingWorker(page: Page): Promise<WorkerStatus> {
  const waiting = await readWorkerStatus(page, 'waiting');
  if (!waiting?.revision) throw new Error('P14 cannot activate an update without a waiting revision.');
  await page.evaluate(async (revision) => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    registration?.waiting?.postMessage({ vxPwa: 1, type: 'activate-update', revision });
  }, waiting.revision);
  await expect.poll(async () => (await readWorkerStatus(page, 'active'))?.revision, { timeout: 10_000 }).toBe(waiting.revision);
  const active = await readWorkerStatus(page, 'active');
  if (!active) throw new Error('P14 update activation did not produce an active worker.');
  return active;
}

export async function requestWorkerUpdate(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) throw new Error('Missing P14 registration.');
    await registration.update();
  });
}

export async function unregisterPWA(page: Page, clearStorage = false): Promise<void> {
  await page.evaluate(async (clear) => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    if (clear) {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      localStorage.clear();
      sessionStorage.clear();
    }
  }, clearStorage);
  await expect.poll(async () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
}

export async function cacheNames(page: Page): Promise<string[]> {
  return page.evaluate(() => caches.keys());
}

/** Tells the page it is offline: `navigator.onLine` and the `online` and `offline` events. */
export async function setBrowserOffline(context: BrowserContext, offline: boolean): Promise<void> {
  await context.setOffline(offline);
}

/**
 * A browser repeats a request whose connection was dropped, some of them many times, without telling the
 * page: one dropped connection is not a failure anybody observes. A scenario that needs the failure to be
 * seen makes the path unreachable for as long as it lasts.
 */
export async function setPathUnreachable(path: string): Promise<void> {
  await setFault({ mode: 'down', paths: [path] });
}

/**
 * Makes the origin unreachable, or reachable again. The offline switch of the browser automation does not
 * cover every request: a service worker and the update check of the browser still reach the origin in
 * Chromium and Firefox, and WebKit fails the navigation before the worker sees it. Dropping every
 * connection at the origin is what a lost network looks like to all three.
 */
export async function setOriginUnreachable(unreachable: boolean): Promise<void> {
  await setFault({ mode: unreachable ? 'down' : 'none' });
}

async function control(payload: unknown): Promise<FixtureState> {
  const response = await fetch(`${PWA_ORIGIN}/__vx_pwa/control`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`P14 fixture control failed with ${response.status}.`);
  return response.json() as Promise<FixtureState>;
}

export interface FixtureState {
  version: 'v1' | 'v2';
  selectedEffectiveRevision: string;
  selectedConfigurationRevision: string;
  fault: { mode: string; paths: string[]; delayMs: number; failuresLeft: number };
  mutationEffects: number;
  mutationReplays: number;
  mutationId: string;
  requestCounts: Record<string, number>;
}

export interface WorkerStatus {
  vxPwa: 1;
  type: 'status';
  revision: string;
  configurationRevision: string;
  scope: string;
  precacheRevision?: string;
  runtimeCacheRevision?: string;
  offlineRevision?: string;
  updatesRevision?: string;
  updateStrategy?: string;
}

export interface DevtoolsSnapshot {
  vxPwa: 1;
  type: 'devtools-inspect';
  version: 1;
  revision: string;
  storage: { managedBytes: number; managedCaches: number };
  precache: { configured: boolean; resources: number; bytes: number };
  caches: Array<{ resource: string; entries: number; bytes: number }>;
  resources: Array<{ pathname: string; cache: string; strategy: string; bytes: number; stale?: boolean }>;
  diagnostics: Array<{ code: string; reason?: string }>;
}
