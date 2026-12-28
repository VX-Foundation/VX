import { expect, test } from '@playwright/test';

test.describe('navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/navigation', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Navigation');
  });

  test('Tabs select with the mouse and move with the arrow keys', async ({ page }) => {
    const tablist = page.getByRole('tablist', { name: 'Account sections' });
    await expect(tablist).toBeVisible();
    await tablist.getByRole('tab', { name: 'Billing' }).click();
    await expect(page.getByText('Active: billing')).toBeVisible();
    await expect(tablist.getByRole('tab', { name: 'Billing' })).toHaveAttribute('aria-selected', 'true');
    await expect(tablist.getByRole('tab', { name: 'Profile' })).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('Active: team')).toBeVisible();
    await expect(tablist.getByRole('tab', { name: 'Team' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('Active: profile')).toBeVisible();
  });

  test('Accordion shows and hides its content and reports the state', async ({ page }) => {
    const header = page.getByRole('button', { name: 'Is VX stable?' });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Not yet, it is on the next channel.')).toBeHidden();
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Not yet, it is on the next channel.')).toBeVisible();
    await header.focus();
    await page.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-expanded', 'false');
  });

  test('Breadcrumb is a navigation landmark with its links', async ({ page }) => {
    const trail = page.getByRole('navigation').filter({ hasText: 'Current page' });
    await expect(trail.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    await expect(trail.getByText('Current page')).toBeVisible();
  });

  test('Link moves to another page without a full reload', async ({ page }) => {
    await page.evaluate(() => { (window as unknown as { keptAcrossNavigation: boolean }).keptAcrossNavigation = true; });
    await page.getByRole('link', { name: 'Go to inputs' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inputs');
    await expect(page).toHaveURL(/\/inputs$/u);
    expect(await page.evaluate(() => (window as unknown as { keptAcrossNavigation?: boolean }).keptAcrossNavigation)).toBe(true);
  });
});
