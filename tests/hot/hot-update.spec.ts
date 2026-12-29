import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

const file = (relative: string): string => fileURLToPath(new URL(`./app/src/${relative}`, import.meta.url));
const originals = new Map<string, string>();

/**
 * Writes a file while the dev server watches it. On Windows the write fails now and then because
 * another program (the watcher, an antivirus) holds the file for an instant, so it is tried again.
 */
function write(path: string, content: string): void {
  for (let attempt = 1; ; attempt += 1) {
    try { writeFileSync(path, content); return; } catch (error) {
      if (attempt === 10) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/** Rewrites a source file of the fixture; every edited file is put back after the test. */
function edit(relative: string, change: (source: string) => string): void {
  const path = file(relative);
  const source = readFileSync(path, 'utf8');
  if (!originals.has(path)) originals.set(path, source);
  const next = change(source);
  expect(next, `the edit to ${relative} must change the file`).not.toBe(source);
  write(path, next);
}

/**
 * Puts a file back as it was, as a person who fixes a mistake does: a moment later.
 * The file watcher drops a second save that comes within 50 ms of the first.
 */
async function fix(page: Page, relative: string): Promise<void> {
  await page.waitForTimeout(300);
  write(file(relative), originals.get(file(relative)) ?? '');
}

async function useThePage(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Add to First' }).click();
  await page.getByRole('button', { name: 'Add to First' }).click();
  await page.getByRole('button', { name: 'Add to Second' }).click();
  await page.getByLabel('Note').fill('keep me');
  await page.getByRole('button', { name: 'Toggle details' }).click();
  await expect(page.getByText('First: 2')).toBeVisible();
  await expect(page.getByText('Second: 1')).toBeVisible();
  await expect(page.getByText('Details are open')).toBeVisible();
  // A full page reload would lose this mark.
  await page.evaluate(() => { (window as unknown as { sameDocument: boolean }).sameDocument = true; });
}

const sameDocument = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument === true);

type Marked = Element & { keptByTheTest?: boolean };

/** Marks an element of the page; the mark is gone if the element is created again. */
const mark = (target: Locator): Promise<void> => target.evaluate((element: Marked) => { element.keptByTheTest = true; });
const isTheSameElement = (target: Locator): Promise<boolean> => target.evaluate((element: Marked) => element.keptByTheTest === true);

test.afterEach(async ({ page }) => {
  for (const [path, source] of originals) write(path, source);
  originals.clear();
  // Let the dev server take the restored files before the next test starts.
  await page.waitForTimeout(1_500);
});

test('a text edit in the page updates the screen and keeps what the person did', async ({ page }) => {
  await useThePage(page);
  edit('pages/page.vx', (source) => source.replace('Version one', 'Version two'));
  await expect(page.getByText('Version two')).toBeVisible();
  expect(await sameDocument(page)).toBe(true);
  await expect(page.getByText('First: 2')).toBeVisible();
  await expect(page.getByText('Second: 1')).toBeVisible();
  await expect(page.getByLabel('Note')).toHaveValue('keep me');
  await expect(page.getByText('Details are open')).toBeVisible();
});

test('an edit in a component keeps the state of each of its instances', async ({ page }) => {
  await useThePage(page);
  edit('components/Counter.vx', (source) => source.replace('"{{ label }}: {{ count }}"', '"{{ label }} is at {{ count }}"'));
  await expect(page.getByText('First is at 2')).toBeVisible();
  await expect(page.getByText('Second is at 1')).toBeVisible();
  expect(await sameDocument(page)).toBe(true);
  await expect(page.getByLabel('Note')).toHaveValue('keep me');
  // The updated component still works.
  await page.getByRole('button', { name: 'Add to Second' }).click();
  await expect(page.getByText('Second is at 2')).toBeVisible();
});

test('a state whose initial value was edited starts from the new value', async ({ page }) => {
  await useThePage(page);
  edit('components/Counter.vx', (source) => source.replace('state count: Int = 0', 'state count: Int = 10'));
  await expect(page.getByText('First: 10')).toBeVisible();
  await expect(page.getByText('Second: 10')).toBeVisible();
  // The states that were not edited are kept.
  await expect(page.getByLabel('Note')).toHaveValue('keep me');
});

test('an error in a saved file is shown, and fixing it brings the page back', async ({ page }) => {
  await useThePage(page);
  edit('pages/page.vx', (source) => source.replace('state note: String = ""', 'state note: String = 5'));
  await expect(page.locator('vite-error-overlay')).toBeVisible();
  await fix(page, 'pages/page.vx');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hot update');
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
});

test('a saved component is replaced where it is used, and nothing else on the page is created again', async ({ page }) => {
  await useThePage(page);
  const note = page.getByLabel('Note');
  const heading = page.getByRole('heading', { level: 1 });
  await mark(note);
  await mark(heading);
  await note.focus();
  edit('components/Counter.vx', (source) => source.replace('"{{ label }}: {{ count }}"', '"{{ label }} is at {{ count }}"'));
  await expect(page.getByText('First is at 2')).toBeVisible();
  await expect(page.getByText('Second is at 1')).toBeVisible();
  expect(await isTheSameElement(note)).toBe(true);
  expect(await isTheSameElement(heading)).toBe(true);
  // The person keeps typing where they were.
  await expect(note).toBeFocused();
  await expect(note).toHaveValue('keep me');
});

test('an edit in a component that contains others keeps the state of the ones inside it', async ({ page }) => {
  await useThePage(page);
  await page.getByRole('button', { name: 'Add to Shelf' }).click();
  await page.getByRole('button', { name: 'Add to Shelf' }).click();
  await page.getByRole('button', { name: 'Toggle shelf' }).click();
  await page.getByRole('button', { name: 'Add to Hidden' }).click();
  const first = page.getByText('First: 2');
  await mark(first);
  edit('components/Shelf.vx', (source) => source.replace('Shelf one', 'Shelf two'));
  await expect(page.getByText('Shelf two')).toBeVisible();
  await expect(page.getByText('Shelf: 2')).toBeVisible();
  await expect(page.getByText('Hidden: 1')).toBeVisible();
  // The counters outside the shelf were not touched.
  expect(await isTheSameElement(first)).toBe(true);
  await expect(page.getByText('Second: 1')).toBeVisible();
  // The updated component and the ones inside it still work.
  await page.getByRole('button', { name: 'Add to Hidden' }).click();
  await expect(page.getByText('Hidden: 2')).toBeVisible();
  await page.getByRole('button', { name: 'Toggle shelf' }).click();
  await expect(page.getByText('Hidden: 2')).toHaveCount(0);
});

test('an edit in a component reaches its instances inside other components too', async ({ page }) => {
  await useThePage(page);
  await page.getByRole('button', { name: 'Add to Shelf' }).click();
  await page.getByRole('button', { name: 'Toggle shelf' }).click();
  edit('components/Counter.vx', (source) => source.replace('"{{ label }}: {{ count }}"', '"{{ label }} is at {{ count }}"'));
  await expect(page.getByText('First is at 2')).toBeVisible();
  await expect(page.getByText('Shelf is at 1')).toBeVisible();
  await expect(page.getByText('Hidden is at 0')).toBeVisible();
  // The shelf itself was not created again: it is still open.
  await page.getByRole('button', { name: 'Add to Hidden' }).click();
  await expect(page.getByText('Hidden is at 1')).toBeVisible();
  // The condition that shows the replaced counter still takes it away.
  await page.getByRole('button', { name: 'Toggle shelf' }).click();
  await expect(page.getByText(/^Hidden/u)).toHaveCount(0);
});

test('on a page with hundreds of components, saving one does not create the others again', async ({ page }) => {
  await page.goto('/big', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Press marker' }).click();
  await page.getByRole('button', { name: 'Pick row 5', exact: true }).click();
  await page.getByLabel('Note for row 7', { exact: true }).fill('typed, never saved in a state');
  const farRow = page.getByText('Row 599', { exact: true });
  await mark(farRow);
  edit('components/Marker.vx', (source) => source.replace('Marker one', 'Marker two'));
  await expect(page.getByText('Marker two, pressed 1')).toBeVisible();
  expect(await isTheSameElement(farRow)).toBe(true);
  await expect(page.getByText('Picked', { exact: true })).toHaveCount(1);
  // Text typed in a field that no state holds would be lost if the rows were created again.
  await expect(page.getByLabel('Note for row 7', { exact: true })).toHaveValue('typed, never saved in a state');
});

test('an error in a saved component is shown, and fixing it leaves the page as it was', async ({ page }) => {
  await useThePage(page);
  // Vite reloads the page when the very first update after loading clears an error, so the test
  // starts from a page that already took one update.
  edit('components/Shelf.vx', (source) => source.replace('Shelf one', 'Shelf two'));
  await expect(page.getByText('Shelf two')).toBeVisible();
  await page.waitForTimeout(300);
  edit('components/Counter.vx', (source) => source.replace('state count: Int = 0', 'state count: Int = "zero"'));
  await expect(page.locator('vite-error-overlay')).toBeVisible();
  // Nothing was replaced while the file was wrong.
  await expect(page.getByText('First: 2')).toBeVisible();
  await fix(page, 'components/Counter.vx');
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  expect(await sameDocument(page)).toBe(true);
  await expect(page.getByText('First: 2')).toBeVisible();
  await expect(page.getByLabel('Note')).toHaveValue('keep me');
  await page.getByRole('button', { name: 'Add to First' }).click();
  await expect(page.getByText('First: 3')).toBeVisible();
});

test('saving the page several times keeps the latest state each time', async ({ page }) => {
  await useThePage(page);
  edit('pages/page.vx', (source) => source.replace('Version one', 'Version two'));
  await expect(page.getByText('Version two')).toBeVisible();
  await expect(page.getByText('First: 2')).toBeVisible();
  // What the person does after the first save is what the second save must keep.
  await page.getByRole('button', { name: 'Add to First' }).click();
  await page.getByLabel('Note').fill('changed after the first save');
  await expect(page.getByText('First: 3')).toBeVisible();
  await page.waitForTimeout(300);
  edit('pages/page.vx', (source) => source.replace('Version two', 'Version three'));
  await expect(page.getByText('Version three')).toBeVisible();
  await expect(page.getByText('First: 3')).toBeVisible();
  await expect(page.getByLabel('Note')).toHaveValue('changed after the first save');
  expect(await sameDocument(page)).toBe(true);
});

test('the page that a save replaced stops running', async ({ page }) => {
  await page.goto('/ticker', { waitUntil: 'networkidle' });
  await expect(page.getByText('Ticker one')).toBeVisible();
  edit('pages/ticker/page.vx', (source) => source.replace('Ticker one', 'Ticker two'));
  await expect(page.getByText('Ticker two')).toBeVisible();
  const running = (): Promise<number> => page.evaluate(() => (window as unknown as { tickers?: number }).tickers ?? 0);
  // One page is on screen, so one page is running; the one it replaced was disposed.
  await expect.poll(running).toBe(1);
});

test('a list still moves, adds and removes the rows that a save replaced', async ({ page }) => {
  await page.goto('/list', { waitUntil: 'networkidle' });
  const rows = page.getByText(/^(Row|Line) \d+$/u);
  await expect(rows).toHaveText(['Row 1', 'Row 2', 'Row 3']);
  await page.getByRole('button', { name: 'Pick row 1', exact: true }).click();
  const heading = page.getByRole('heading', { level: 1 });
  await mark(heading);
  edit('components/Row.vx', (source) => source.replace('Text("Row {{ index }}")', 'Text("Line {{ index }}")'));
  await expect(rows).toHaveText(['Line 1', 'Line 2', 'Line 3']);
  expect(await isTheSameElement(heading)).toBe(true);
  await expect(page.getByText('Picked', { exact: true })).toHaveCount(1);

  // The list works on the new rows: none is left behind and none comes back.
  await page.getByRole('button', { name: 'Reverse' }).click();
  await expect(rows).toHaveText(['Line 3', 'Line 2', 'Line 1']);
  await page.getByRole('button', { name: 'Add row' }).click();
  await expect(rows).toHaveText(['Line 3', 'Line 2', 'Line 1', 'Line 4']);
  await page.getByRole('button', { name: 'Reverse' }).click();
  await expect(rows).toHaveText(['Line 4', 'Line 1', 'Line 2', 'Line 3']);
  await expect(page.getByRole('button', { name: /^Pick row/u })).toHaveCount(4);
  // The row that was picked before the save is still the picked one, wherever it went.
  await expect(page.getByText('Picked', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Pick row 1', exact: true }).click();
  await expect(page.getByText('Picked', { exact: true })).toHaveCount(0);
});

test('a saved page is replaced inside its layout, which is not created again', async ({ page }) => {
  await useThePage(page);
  const layoutButton = page.getByRole('button', { name: /Layout taps/ });
  await layoutButton.click();
  await layoutButton.click();
  await mark(layoutButton);
  edit('pages/page.vx', (source) => source.replace('Version one', 'Version two'));
  await expect(page.getByText('Version two')).toBeVisible();
  // The layout is the one that was there, with what the person did in it.
  expect(await isTheSameElement(layoutButton)).toBe(true);
  await expect(page.getByRole('button', { name: 'Layout taps: 2' })).toBeVisible();
  await expect(page.getByText('First: 2')).toBeVisible();
  await expect(page.getByLabel('Note')).toHaveValue('keep me');
  expect(await sameDocument(page)).toBe(true);
});

test('a saved layout is replaced around its page, which is not created again', async ({ page }) => {
  await useThePage(page);
  await page.getByRole('button', { name: /Layout taps/ }).click();
  const note = page.getByLabel('Note');
  await mark(note);
  edit('pages/layout.vx', (source) => source.replace('Layout one', 'Layout two'));
  await expect(page.getByText('Layout two')).toBeVisible();
  await expect(page.getByText('Layout one')).toHaveCount(0);
  // The page moved to the new layout as it was: same elements, same state.
  expect(await isTheSameElement(note)).toBe(true);
  await expect(note).toHaveValue('keep me');
  await expect(page.getByText('First: 2')).toBeVisible();
  await expect(page.getByText('Details are open')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Layout taps: 1' })).toBeVisible();
  // And the page still works where it is now.
  await page.getByRole('button', { name: 'Add to First' }).click();
  await expect(page.getByText('First: 3')).toBeVisible();
  expect(await sameDocument(page)).toBe(true);
});

test('navigation still swaps the page after a save replaced the page and the layout', async ({ page }) => {
  await useThePage(page);
  edit('pages/page.vx', (source) => source.replace('Version one', 'Version two'));
  await expect(page.getByText('Version two')).toBeVisible();
  await page.waitForTimeout(300);
  edit('pages/layout.vx', (source) => source.replace('Layout one', 'Layout two'));
  await expect(page.getByText('Layout two')).toBeVisible();
  const layoutButton = page.getByRole('button', { name: /Layout taps/ });
  await mark(layoutButton);
  await page.getByRole('link', { name: 'Go to the list' }).click();
  await expect(page.getByRole('button', { name: 'Reverse' })).toBeVisible();
  // The replaced page left the screen, and the layout stayed.
  await expect(page.getByText('Version two')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Toggle details' })).toHaveCount(0);
  expect(await isTheSameElement(layoutButton)).toBe(true);
  await page.getByRole('link', { name: 'Go home' }).click();
  await expect(page.getByText('Version two')).toHaveCount(1);
  await expect(page.getByText('Layout two')).toHaveCount(1);
  expect(await sameDocument(page)).toBe(true);
});
