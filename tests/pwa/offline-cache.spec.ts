import { expect, test } from '@playwright/test';
import {
  fixtureState,
  inspectPWA,
  installPWA,
  resetFixture,
  setBrowserOffline,
  setFault
} from './helpers.js';

test.describe('P14 offline, cache, recovery and network faults', () => {
  test.beforeEach(async () => { await resetFixture(); });
  test.afterEach(async ({ context }) => { await context.setOffline(false); });

  test('offline navigation serves a verified cached public route', async ({ page, context }) => {
    await installPWA(page);
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    await setBrowserOffline(context, true);
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    await expect(page.locator('#products-version')).toHaveText('v1');
  });

  test('uncached navigation falls back offline and critical assets still load from precache', async ({ page, context }) => {
    await installPWA(page);
    await setBrowserOffline(context, true);
    await page.goto('/never-visited');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline fallback');
    await expect.poll(() => page.evaluate(() => (window as typeof window & { __VX_PWA_FIXTURE_VERSION__?: string }).__VX_PWA_FIXTURE_VERSION__)).toBe('v1');
  });

  test('network recovery returns from fallback to live navigation', async ({ page, context }) => {
    await installPWA(page);
    await setBrowserOffline(context, true);
    await page.goto('/not-cached');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline fallback');
    await setBrowserOffline(context, false);
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
  });

  test('runtime image cache remains available offline', async ({ page, context }) => {
    await installPWA(page);
    await page.goto('/products');
    await expect.poll(() => page.locator('#runtime-image').evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    await setBrowserOffline(context, true);
    await page.reload();
    await expect.poll(() => page.locator('#runtime-image').evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  });

  test('managed storage grows only after real cached resources are persisted', async ({ page }) => {
    await installPWA(page);
    const initial = await inspectPWA(page);
    await page.goto('/products');
    await expect.poll(async () => (await inspectPWA(page)).resources.some((entry) => entry.pathname === '/products')).toBe(true);
    const after = await inspectPWA(page);
    expect(after.storage.managedBytes).toBeGreaterThan(initial.storage.managedBytes);
    expect(after.storage.managedCaches).toBeGreaterThan(0);
    expect(after.resources.some((entry) => entry.pathname === '/runtime/runtime-image.svg' && entry.cache === 'runtime')).toBe(true);
  });

  test('corrupted document cache is rejected, deleted and replaced by offline fallback', async ({ page, context }) => {
    await installPWA(page);
    await page.goto('/products');
    await page.evaluate(async () => {
      const manifest = await fetch('/vx.offline.json', { cache: 'no-store' }).then((response) => response.json()) as { cacheName: string };
      const cache = await caches.open(manifest.cacheName);
      await cache.put(new Request('/products'), new Response('<!doctype html><h1>POISONED-CACHE</h1>', { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'public', 'x-vx-pwa-cache': 'public' } }));
    });
    await setBrowserOffline(context, true);
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline fallback');
    await expect(page.locator('body')).not.toContainText('POISONED-CACHE');
    const snapshot = await inspectPWA(page);
    expect(snapshot.diagnostics.some((entry) => entry.code === 'VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED')).toBe(true);
  });

  test('network timeout falls back to the cached route before the delayed origin completes', async ({ page }) => {
    await installPWA(page);
    await page.goto('/products');
    await setFault({ mode: 'timeout', paths: ['/products'], delayMs: 1200 });
    const start = Date.now();
    await page.goto('/products');
    const elapsed = Date.now() - start;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    expect(elapsed).toBeLessThan(1000);
  });

  test('slow network below the configured timeout remains network-first', async ({ page }) => {
    await installPWA(page);
    await setFault({ mode: 'slow', paths: ['/products'], delayMs: 120 });
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    const state = await fixtureState();
    expect(state.requestCounts['/products']).toBeGreaterThanOrEqual(1);
  });

  test('flaky network socket failure recovers from the verified cached route', async ({ page }) => {
    await installPWA(page);
    await page.goto('/products');
    await setFault({ mode: 'flaky', paths: ['/products'], failuresLeft: 1 });
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    const state = await fixtureState();
    expect(state.fault.failuresLeft).toBe(0);
  });
});
