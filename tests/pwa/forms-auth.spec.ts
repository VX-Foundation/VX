import { expect, test } from '@playwright/test';
import {
  fixtureState,
  inspectPWA,
  installPWA,
  PWA_ORIGIN,
  resetFixture,
  setBrowserOffline,
  setOriginUnreachable
} from './helpers.js';

test.describe('P14 Forms, mutation idempotency and auth', () => {
  test.beforeEach(async () => { await resetFixture(); });
  test.afterEach(async ({ context }) => { await context.setOffline(false); });

  test('enhanced form duplicate delivery commits one mutation and replays the receipt', async ({ page }) => {
    await installPWA(page);
    await page.goto('/form');
    await page.getByRole('button', { name: 'Mutate' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    const state = await fixtureState();
    expect(state.mutationEffects).toBe(1);
    expect(state.mutationReplays).toBe(1);
  });

  test('native JavaScript-off form redirect and reload do not execute the mutation twice', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: PWA_ORIGIN });
    try {
      const page = await context.newPage();
      await page.goto('/form');
      await page.getByRole('button', { name: 'Mutate' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
      expect((await fixtureState()).mutationEffects).toBe(1);
      await page.reload();
      expect((await fixtureState()).mutationEffects).toBe(1);
    } finally {
      await context.close();
    }
  });

  test('offline foreground replay keeps the same mutation identity and a later duplicate is idempotent', async ({ page, context }) => {
    await installPWA(page);
    const initial = await fixtureState();
    await page.goto('/form');
    await setBrowserOffline(context, true);
    await page.getByRole('button', { name: 'Mutate' }).click();
    await expect(page.locator('#queue-state')).toHaveText('queued');
    expect((await fixtureState()).mutationEffects).toBe(0);

    await setBrowserOffline(context, false);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Products');
    expect((await fixtureState()).mutationEffects).toBe(1);

    const replay = await page.evaluate(async (mutationId) => {
      const response = await fetch('/mutate', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: new URLSearchParams({ _vx_mutation: mutationId, quantity: '1' }).toString()
      });
      return { status: response.status, replayed: response.headers.get('x-vx-mutation-replayed') };
    }, initial.mutationId);
    expect(replay.status).toBe(200);
    expect(replay.replayed).toBe('1');
    expect((await fixtureState()).mutationEffects).toBe(1);
  });

  test('authenticated private document is never persisted into the managed offline cache', async ({ page }) => {
    await installPWA(page);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Private account');
    const snapshot = await inspectPWA(page);
    expect(snapshot.resources.some((entry) => entry.pathname === '/account')).toBe(false);

    await setOriginUnreachable(true);
    await page.goto('/account');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Offline fallback');
    await expect(page.locator('body')).not.toContainText('PRIVATE-P14');
  });
});
