import { expect, test } from '@playwright/test';

test.describe('layout and scrolling behaviour', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/behaviour', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Behaviour');
  });

  test('a vertical Slider stands upright and the up arrow raises it', async ({ page }) => {
    const slider = page.getByRole('slider', { name: 'Level' });
    const box = await slider.boundingBox();
    expect(box!.height).toBeGreaterThan(box!.width * 3);

    // The fill grows from the bottom: its lower edge rests on the lower edge of the track.
    const track = page.locator('[data-orientation="vertical"] > div > div').first();
    const fill = track.locator('> div').first();
    const trackBox = (await track.boundingBox())!;
    const before = (await fill.boundingBox())!;
    expect(Math.abs(before.y + before.height - (trackBox.y + trackBox.height))).toBeLessThan(2);
    expect(before.height / trackBox.height).toBeCloseTo(0.2, 1);

    await slider.focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByText('Level: 30')).toBeVisible();
    // The fill moves with a short transition.
    await expect.poll(async () => (await fill.boundingBox())!.height / trackBox.height).toBeCloseTo(0.3, 1);
  });

  test('a TextArea with minRows and maxRows grows with its text and stops at the limit', async ({ page }) => {
    const area = page.getByRole('textbox', { name: 'Notes' });
    await expect(area).toHaveJSProperty('rows', 1);
    const oneLine = (await area.boundingBox())!.height;

    await area.fill('one\ntwo\nthree');
    await expect(area).toHaveJSProperty('rows', 3);
    expect((await area.boundingBox())!.height).toBeGreaterThan(oneLine * 2);

    await area.fill('1\n2\n3\n4\n5\n6\n7\n8');
    await expect(area).toHaveJSProperty('rows', 4);

    await area.fill('');
    await expect(area).toHaveJSProperty('rows', 1);
  });

  test('a List tells once when scrolling reaches its end, and a ScrollView without bounce keeps the scroll to itself', async ({ page }) => {
    const scroll = page.locator('[data-vx-widget="ScrollView"]');
    // The WebKit build that runs on Windows does not know the property; where it exists, it is set.
    if (await page.evaluate(() => CSS.supports('overscroll-behavior', 'none'))) await expect(scroll).toHaveCSS('overscroll-behavior-y', 'none');
    await expect(page.getByText('Loads: 0')).toBeVisible();

    await scroll.evaluate((element) => { element.scrollTop = 20; });
    await page.waitForTimeout(150);
    await expect(page.getByText('Loads: 0')).toBeVisible();

    await scroll.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect(page.getByText('Loads: 1')).toBeVisible();

    // Still at the end: moving there again is not a new arrival.
    await scroll.evaluate((element) => { element.scrollTop = element.scrollHeight - 5; });
    await page.waitForTimeout(150);
    await expect(page.getByText('Loads: 1')).toBeVisible();
  });
});
