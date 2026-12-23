import { expect, test } from '@playwright/test';
import {
  activateWaitingWorker,
  fixtureState,
  installPWA,
  readWorkerStatus,
  requestWorkerUpdate,
  resetFixture,
  setFixtureVersion,
  unregisterPWA,
  waitForWaitingWorker
} from './helpers.js';

test.describe('P14 PWA lifecycle', () => {
  test.beforeEach(async () => { await resetFixture(); });

  test('fresh install activates a verified VX worker and precache', async ({ page }) => {
    await page.goto('/__vx_pwa/health');
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    const status = await installPWA(page);
    const state = await fixtureState();
    expect(status.revision).toBe(state.selectedEffectiveRevision);
    expect(status.configurationRevision).toBe(state.selectedConfigurationRevision);
    expect(status.scope).toBe('/');
  });

  test('existing install controls a second tab without reinstalling the worker', async ({ page, context }) => {
    const first = await installPWA(page);
    const secondPage = await context.newPage();
    await secondPage.goto('/products');
    await secondPage.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
    const second = await readWorkerStatus(secondPage, 'controller');
    expect(second?.revision).toBe(first.revision);
    await secondPage.close();
  });

  test('update available stays waiting until exact revision activation and then replaces the worker', async ({ page }) => {
    const current = await installPWA(page);
    const nextState = await setFixtureVersion('v2');
    await requestWorkerUpdate(page);
    const waiting = await waitForWaitingWorker(page, nextState.selectedEffectiveRevision);
    expect(waiting.revision).not.toBe(current.revision);
    const activated = await activateWaitingWorker(page);
    expect(activated.revision).toBe(nextState.selectedEffectiveRevision);
    await page.reload();
    await expect.poll(async () => (await readWorkerStatus(page, 'controller'))?.revision).toBe(nextState.selectedEffectiveRevision);
    await expect(page.locator('#fixture-version')).toHaveText('v2');
  });

  test('multiple tabs converge on the replacement worker after activation and reload', async ({ page, context }) => {
    const current = await installPWA(page);
    const other = await context.newPage();
    await other.goto('/products');
    await other.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
    expect((await readWorkerStatus(other, 'controller'))?.revision).toBe(current.revision);

    const nextState = await setFixtureVersion('v2');
    await requestWorkerUpdate(page);
    await waitForWaitingWorker(page, nextState.selectedEffectiveRevision);
    await activateWaitingWorker(page);

    await Promise.all([page.reload(), other.reload()]);
    await expect.poll(async () => (await readWorkerStatus(page, 'controller'))?.revision).toBe(nextState.selectedEffectiveRevision);
    await expect.poll(async () => (await readWorkerStatus(other, 'controller'))?.revision).toBe(nextState.selectedEffectiveRevision);
    await other.close();
  });

  test('reload during update preserves the current worker until explicit activation', async ({ page }) => {
    const current = await installPWA(page);
    const nextState = await setFixtureVersion('v2');
    await requestWorkerUpdate(page);
    await waitForWaitingWorker(page, nextState.selectedEffectiveRevision);

    await page.reload();
    expect((await readWorkerStatus(page, 'controller'))?.revision).toBe(current.revision);
    expect((await readWorkerStatus(page, 'waiting'))?.revision).toBe(nextState.selectedEffectiveRevision);

    await activateWaitingWorker(page);
    await page.reload();
    await expect.poll(async () => (await readWorkerStatus(page, 'controller'))?.revision).toBe(nextState.selectedEffectiveRevision);
  });

  test('uninstall and reinstall creates a fresh registration without stale managed caches', async ({ page }) => {
    const first = await installPWA(page);
    await unregisterPWA(page, true);
    await page.goto('/__vx_pwa/health');
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);

    const second = await installPWA(page);
    expect(second.revision).toBe(first.revision);
    const names = await page.evaluate(() => caches.keys());
    expect(names.some((name) => name.startsWith('vx-'))).toBe(true);
  });
});
