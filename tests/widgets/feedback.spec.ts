import { expect, test } from '@playwright/test';

test.describe('feedback and data display', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/feedback', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Feedback');
  });

  test('Toast appears and dismisses itself after its duration', async ({ page }) => {
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Your changes are safe.')).toBeVisible();
    await expect(page.getByText('Dismissed: 0')).toBeVisible();
    await expect(page.getByText('Your changes are safe.')).toBeHidden({ timeout: 4_000 });
    await expect(page.getByText('Dismissed: 1')).toBeVisible();
  });

  test('ProgressBar reports its value', async ({ page }) => {
    const bar = page.getByRole('progressbar', { name: 'Upload' });
    await expect(bar).toHaveAttribute('aria-valuenow', '30');
    await page.getByRole('button', { name: 'Add 10%' }).click();
    await expect(bar).toHaveAttribute('aria-valuenow', '40');
  });

  test('Avatar shows the initials, also when the picture fails to load', async ({ page }) => {
    await expect(page.getByText('AN', { exact: true })).toBeVisible();
    await expect(page.getByText('BR', { exact: true })).toBeVisible();
  });

  test('Badge, Spinner and List render their content', async ({ page }) => {
    await expect(page.getByText('Beta', { exact: true })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading results' })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveText(['Create the project', 'Write the first page', 'Run the build']);
  });

  test('FileUpload sends the chosen files', async ({ page }) => {
    await page.locator('input[type="file"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('fixture') });
    await expect(page.getByText('File: photo.png')).toBeVisible();
  });
});
