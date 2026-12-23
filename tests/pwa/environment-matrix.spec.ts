import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  installPWA,
  PWA_ORIGIN,
  readWorkerStatus,
  requestWorkerUpdate,
  resetFixture,
  setFault,
  setFixtureVersion,
  waitForWaitingWorker
} from './helpers.js';

type NetworkMode = 'online' | 'offline' | 'flaky';
type InstallMode = 'fresh' | 'existing' | 'update-available';

const networks: NetworkMode[] = ['online', 'offline', 'flaky'];
const installs: InstallMode[] = ['fresh', 'existing', 'update-available'];

test.describe('P14 environment matrix — JavaScript ON', () => {
  for (const network of networks) {
    for (const installation of installs) {
      test(`javascript=on network=${network} install=${installation}`, async ({ page, context }) => {
        await resetFixture();
        await runJavaScriptOnCell(page, context, network, installation);
      });
    }
  }
});

test.describe('P14 environment matrix — JavaScript OFF', () => {
  for (const network of networks) {
    for (const installation of installs) {
      test(`javascript=off network=${network} install=${installation}`, async ({ browser }) => {
        await resetFixture();
        if (installation === 'fresh') await runFreshJavaScriptOff(browser, network);
        else await runPersistentJavaScriptOff(browser, network, installation);
      });
    }
  }
});

async function runJavaScriptOnCell(page: Page, context: BrowserContext, network: NetworkMode, installation: InstallMode): Promise<void> {
  if (installation === 'fresh') {
    if (network === 'offline') {
      await context.setOffline(true);
      await expectNavigationFailure(page, '/');
      await context.setOffline(false);
      await page.goto('/__vx_pwa/health');
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
      return;
    }
    if (network === 'flaky') await setFault({ mode: 'flaky', paths: ['/vx-service-worker.js'], failuresLeft: 1 });
    await page.goto('/');
    if (network === 'flaky') {
      await expect.poll(async () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
      await setFault({ mode: 'none' });
      await page.reload();
    }
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.ready).active));
    return;
  }

  const current = await installPWA(page);
  await page.goto('/products');
  if (installation === 'existing') {
    if (network === 'offline') await context.setOffline(true);
    if (network === 'flaky') await setFault({ mode: 'flaky', paths: ['/products'], failuresLeft: 1 });
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    if (network === 'offline') await context.setOffline(false);
    return;
  }

  const next = await setFixtureVersion('v2');
  if (network === 'online') {
    await requestWorkerUpdate(page);
    await waitForWaitingWorker(page, next.selectedEffectiveRevision);
    return;
  }
  if (network === 'offline') {
    await context.setOffline(true);
    await expect(requestWorkerUpdate(page)).rejects.toThrow();
    expect((await readWorkerStatus(page, 'active'))?.revision).toBe(current.revision);
    await context.setOffline(false);
    return;
  }
  await setFault({ mode: 'flaky', paths: ['/vx-service-worker.js'], failuresLeft: 1 });
  await expect(requestWorkerUpdate(page)).rejects.toThrow();
  expect((await readWorkerStatus(page, 'active'))?.revision).toBe(current.revision);
  await setFault({ mode: 'none' });
  await requestWorkerUpdate(page);
  await waitForWaitingWorker(page, next.selectedEffectiveRevision);
}

async function runFreshJavaScriptOff(browser: Browser, network: NetworkMode): Promise<void> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: PWA_ORIGIN, offline: network === 'offline' });
  try {
    const page = await context.newPage();
    if (network === 'offline') {
      await expectNavigationFailure(page, '/products');
      return;
    }
    if (network === 'flaky') await setFault({ mode: 'flaky', paths: ['/products'], failuresLeft: 1 });
    if (network === 'flaky') {
      await expectNavigationFailure(page, '/products');
      await setFault({ mode: 'none' });
    }
    await page.goto('/products');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
  } finally {
    await context.close();
  }
}

async function runPersistentJavaScriptOff(browser: Browser, network: NetworkMode, installation: Exclude<InstallMode, 'fresh'>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'vx-p14-profile-'));
  const browserType = browser.browserType();
  try {
    const seeded = await browserType.launchPersistentContext(profile, { headless: true, baseURL: PWA_ORIGIN, serviceWorkers: 'allow' });
    const seedPage = seeded.pages()[0] ?? await seeded.newPage();
    await installPWA(seedPage);
    await seedPage.goto('/products');
    await seeded.close();

    if (installation === 'update-available') await setFixtureVersion('v2');
    if (network === 'flaky') await setFault({ mode: 'flaky', paths: ['/products'], failuresLeft: 1 });

    const noJs = await browserType.launchPersistentContext(profile, {
      headless: true,
      baseURL: PWA_ORIGIN,
      serviceWorkers: 'allow',
      javaScriptEnabled: false,
      offline: network === 'offline'
    });
    try {
      const page = noJs.pages()[0] ?? await noJs.newPage();
      await page.goto('/products');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
      if (network === 'offline' || network === 'flaky') await expect(page.locator('#products-version')).toHaveText('v1');
      else if (installation === 'update-available') await expect(page.locator('#products-version')).toHaveText('v2');
    } finally {
      await noJs.close();
    }
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
}

async function expectNavigationFailure(page: Page, pathname: string): Promise<void> {
  let failed = false;
  try { await page.goto(pathname, { waitUntil: 'domcontentloaded', timeout: 5_000 }); }
  catch { failed = true; }
  expect(failed).toBe(true);
}
