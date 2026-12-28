import { expect, test } from '@playwright/test';

test.describe('buttons and inputs', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/inputs', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inputs');
  });

  test('Button runs its action, and a disabled Button does not', async ({ page }) => {
    await page.getByRole('button', { name: 'Add' }).click();
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.getByText('Clicks: 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Blocked' })).toBeDisabled();
    await page.getByRole('button', { name: 'Blocked' }).click({ force: true });
    await expect(page.getByText('Clicks: 2')).toBeVisible();
  });

  test('Input sends what is typed and takes its name from ariaLabel', async ({ page }) => {
    await page.getByRole('textbox', { name: 'Your name' }).fill('Ana');
    await expect(page.getByText('Hello, Ana')).toBeVisible();
  });

  test('Input and TextArea link their visible label and helper text', async ({ page }) => {
    const city = page.getByLabel('City');
    await city.fill('Recife');
    await expect(page.getByText('City: Recife')).toBeVisible();
    await expect(city).toHaveAccessibleDescription('Where you live.');
    await page.getByLabel('Bio').fill('Designer');
    await expect(page.getByText('Bio: Designer')).toBeVisible();
  });

  test('Select opens, picks an option with the mouse and closes', async ({ page }) => {
    const select = page.getByRole('combobox', { name: 'Plan' });
    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await select.click();
    await expect(select).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('option', { name: 'Team' }).click();
    await expect(page.getByText('Selected: team')).toBeVisible();
    await expect(select).toHaveAttribute('aria-expanded', 'false');
  });

  test('Select works with the keyboard', async ({ page }) => {
    const select = page.getByRole('combobox', { name: 'Plan' });
    await select.focus();
    await page.keyboard.press('ArrowDown');
    await expect(select).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Selected: pro')).toBeVisible();
  });

  test('Checkbox and Switch toggle and report a boolean', async ({ page }) => {
    await page.getByRole('checkbox', { name: 'I accept the terms' }).click();
    await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
    const notify = page.getByRole('switch', { name: 'Email notifications' });
    await expect(notify).toHaveAttribute('aria-checked', 'true');
    await notify.click();
    await expect(notify).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText('Notifications are off')).toBeVisible();
  });

  test('Radio selects with the mouse and moves with the arrow keys', async ({ page }) => {
    await page.getByRole('radio', { name: 'Large' }).click();
    await expect(page.getByText('Size: l')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Large' })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByText('Size: m')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Medium' })).toBeFocused();
  });

  test('Slider moves by its step and sends a number', async ({ page }) => {
    const slider = page.getByRole('slider', { name: 'Volume' });
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    // The page shows volume + 1: a text value would read "451".
    await expect(page.getByText('Volume: 46')).toBeVisible();
  });

  test('Combobox opens, picks with the keyboard and closes on a press outside', async ({ page }) => {
    const combobox = page.getByRole('combobox', { name: 'Fruit' });
    await combobox.click();
    await expect(page.getByText('List is open')).toBeVisible();
    await expect(page.getByRole('option')).toHaveCount(3);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Picked: banana')).toBeVisible();
    await expect(combobox).toHaveValue('Banana');
    await expect(page.getByText('List is closed')).toBeVisible();
    await combobox.click();
    await expect(page.getByText('List is open')).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(page.getByText('List is closed')).toBeVisible();
  });
});
