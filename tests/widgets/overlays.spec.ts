import { expect, test } from '@playwright/test';

test.describe('overlays', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/overlays', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overlays');
  });

  test('Modal opens with its title, holds focus and closes on Escape', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'Delete project' });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Delete project?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('This cannot be undone.')).toBeVisible();
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Project kept')).toBeVisible();
  });

  test('While a Modal or a Drawer is open the page behind does not scroll, and nothing in it changes', async ({ page }) => {
    // A page tall enough to scroll, so it has a scrollbar.
    await page.evaluate(() => { document.body.style.minHeight = '300vh'; });
    const state = (): Promise<{ scroll: number; width: number; overflow: string }> => page.evaluate(() => ({
      scroll: window.scrollY,
      width: document.documentElement.clientWidth,
      overflow: getComputedStyle(document.documentElement).overflowY
    }));
    const wheel = async (): Promise<void> => {
      await page.mouse.move(20, 300);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(250);
    };
    const before = await state();

    for (const [opener, title] of [['Delete project', 'Delete project?'], ['Open filters', 'Filters']] as const) {
      await page.getByRole('button', { name: opener }).click();
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
      await wheel();
      await page.keyboard.press('PageDown');
      await page.keyboard.press('End');
      await page.waitForTimeout(250);
      // Same scroll position, same width, scrollbar untouched.
      expect(await state()).toEqual(before);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: title })).toBeHidden();
    }

    await wheel();
    expect((await state()).scroll).toBeGreaterThan(0);
  });

  test('Modal footer buttons run their actions', async ({ page }) => {
    await page.getByRole('button', { name: 'Delete project' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete project?' });
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Project deleted')).toBeVisible();
  });

  test('Drawer keeps Tab inside, closes on Escape and gives focus back', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'Open filters' });
    await opener.click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    await expect(drawer).toBeVisible();
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('Tab');
      expect(await drawer.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('Drawer closes on a press on the dimmed area, not on a press inside the panel', async ({ page }) => {
    await page.getByRole('button', { name: 'Open filters' }).click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    await drawer.getByText('Panel content').click();
    await expect(drawer).toBeVisible();
    await page.mouse.click(10, 10);
    await expect(drawer).toBeHidden();
  });

  test('Popover opens from its trigger and closes on a press outside', async ({ page }) => {
    await page.getByRole('button', { name: 'Options' }).click();
    await expect(page.getByText('Menu is open')).toBeVisible();
    await expect(page.getByText('Popover content')).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(page.getByText('Menu is closed')).toBeVisible();
    await expect(page.getByText('Popover content')).toBeHidden();
  });

  test('Tooltip shows on hover and on keyboard focus, and hides on Escape', async ({ page }) => {
    const target = page.getByRole('button', { name: 'Hover me' });
    await target.hover();
    await expect(page.getByRole('tooltip')).toHaveText('Saved 2 minutes ago');
    await page.mouse.move(0, 0);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.getByRole('button', { name: 'Options' }).focus();
    await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await expect(page.getByRole('tooltip')).toHaveText('Saved 2 minutes ago');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
  });
});
