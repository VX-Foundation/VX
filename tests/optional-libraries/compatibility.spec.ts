import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

const root = resolve(import.meta.dirname, '..', '..');
const statePath = resolve(root, 'tests/.phase16/state.json');
const cliPath = resolve(root, 'packages/core/dist/cli/cli.js');
const profiles = ['pure-vx', 'react', 'vue', 'svelte'] as const;

test.describe.configure({ mode: 'serial' });
for (const profile of profiles) {
  test(`${profile}: [spa][external-islands][hydration][lazy-hydration][router-navigation] production preview, Router navigation and browser lifecycle`, async ({ page }) => {
    if (!existsSync(statePath)) throw new Error('P16 browser suite requires `pnpm test:optional-libraries:installed` first.');
    const state = JSON.parse(readFileSync(statePath, 'utf8')) as { results: Array<{ profile: string; root: string; previewPort: number }> };
    const entry = state.results.find((item) => item.profile === profile); if (!entry) throw new Error(`Missing P16 profile ${profile}.`);
    const preview = await startPreview(entry.root, entry.previewPort);
    try {
      await page.goto(`http://127.0.0.1:${entry.previewPort}/`);
      await expect(page.getByRole('heading', { name: new RegExp(`P16 ${profile === 'pure-vx' ? 'Pure VX' : profile}`, 'i') })).toBeVisible();
      await page.getByRole('link', { name: 'Open about' }).click(); await expect(page).toHaveURL(/\/about\/?$/u);
      await page.goto(`http://127.0.0.1:${entry.previewPort}/`);
      if (profile !== 'pure-vx') {
        const eager = page.locator(`[data-vx-compat-probe="${profile}"]`).first(); await expect(eager).toBeVisible(); await eager.click(); await expect(eager).toContainText(':1');
        const lazyFallback = page.getByText('Lazy interaction'); await expect(lazyFallback).toBeVisible(); await lazyFallback.click();
        await expect(page.locator(`[data-vx-compat-probe="${profile}"]`)).toHaveCount(2);
      } else {
        await expect(page.locator('[data-vx-external-framework]')).toHaveCount(0);
      }
    } finally { await stopPreview(preview); }
  });
}

for (const profile of profiles) {
  test(`${profile}: [dev-hmr] live source edit is observable and state-safe`, async ({ page }) => {
    if (!existsSync(statePath)) throw new Error('P16 HMR suite requires `pnpm test:optional-libraries:installed` first.');
    const state = JSON.parse(readFileSync(statePath, 'utf8')) as { results: Array<{ profile: string; root: string; devPort: number; hmrFile: string }> };
    const entry = state.results.find((item) => item.profile === profile);
    if (!entry) throw new Error(`Missing P16 HMR profile ${profile}.`);
    const original = readFileSync(entry.hmrFile, 'utf8');
    if (!original.includes('HMR0')) throw new Error(`${profile}: HMR fixture does not contain the expected HMR0 marker.`);
    const dev = await startDev(entry.root, entry.devPort);
    try {
      await page.goto(`http://127.0.0.1:${entry.devPort}/`);
      if (profile === 'pure-vx') {
        await expect(page.getByText(/HMR0/u)).toBeVisible();
        writeFileSync(entry.hmrFile, original.replace('HMR0', 'HMR1'));
        await expect(page.getByText(/HMR1/u)).toBeVisible({ timeout: 15_000 });
      } else {
        const probe = page.locator(`[data-vx-compat-probe="${profile}"]`).first();
        await expect(probe).toContainText('HMR0');
        await probe.click();
        await expect(probe).toContainText('HMR0:1');
        await page.evaluate(() => { (window as unknown as { vxSamePage?: boolean }).vxSamePage = true; });
        writeFileSync(entry.hmrFile, original.replace('HMR0', 'HMR1'));
        // React and Vue keep the state of a component across an edit. Svelte 5 does not, by its own
        // design: its hot update builds the component again, so the edit shows with a fresh state.
        if (profile === 'svelte') await expect(probe).toContainText('HMR1:0', { timeout: 15_000 });
        else await expect(probe).toContainText('HMR1:1', { timeout: 15_000 });
        // In every case the edit arrives without loading the page again.
        expect(await page.evaluate(() => (window as unknown as { vxSamePage?: boolean }).vxSamePage)).toBe(true);
        await expect(page.locator(`[data-vx-compat-probe="${profile}"]`).first()).toBeVisible();
      }
    } finally {
      writeFileSync(entry.hmrFile, original);
      await stopPreview(dev);
    }
  });
}

for (const profile of profiles) {
  test(`${profile}: [ssr] the server writes the page before any script runs`, async ({ page, browser }) => {
    const entry = profileEntry(profile);
    const preview = await startPreview(entry.root, entry.previewPort);
    try {
      const address = `http://127.0.0.1:${entry.previewPort}/ssr`;
      // What the server answered, read as text: no script has run on it.
      const answered = await (await page.request.get(address)).text();
      const application = /<main[^>]*id="vx-app"[^>]*>([\s\S]*)<\/main>/u.exec(answered)?.[1] ?? '';
      expect(application).toContain('This text was written on the server.');
      if (profile !== 'pure-vx') {
        expect(application).toContain('data-vx-external-ssr="true"');
        expect(application).toContain(`data-vx-compat-probe="${profile}"`);
        expect(application).not.toContain('Loading on the client');
      }

      // The same page in a browser that runs no script at all shows the content.
      const withoutScripts = await browser.newContext({ javaScriptEnabled: false });
      try {
        const plain = await withoutScripts.newPage();
        await plain.goto(address);
        await expect(plain.getByText('This text was written on the server.')).toBeVisible();
        if (profile !== 'pure-vx') await expect(plain.locator(`[data-vx-compat-probe="${profile}"]`)).toContainText('server');
      } finally { await withoutScripts.close(); }

      // With scripts, the component the server wrote becomes the one that answers a press.
      await page.goto(address);
      await expect(page.getByText('This text was written on the server.')).toBeVisible();
      if (profile !== 'pure-vx') {
        const probe = page.locator(`[data-vx-compat-probe="${profile}"]`);
        await expect(probe).toHaveCount(1);
        await expect(async () => { await probe.click(); await expect(probe).toContainText(/:[1-9]\d*$/u, { timeout: 1_000 }); }).toPass({ timeout: 15_000 });
      }
    } finally { await stopPreview(preview); }
  });
}

for (const profile of profiles) {
  test(`${profile}: [forms] a form sent from the page changes the data on the server`, async ({ page }) => {
    const entry = profileEntry(profile);
    const preview = await startPreview(entry.root, entry.previewPort);
    try {
      const origin = `http://127.0.0.1:${entry.previewPort}`;
      const name = uniqueName(profile, test.info().project.name, 'form');
      await page.goto(`${origin}/items`);
      await expect(page.getByText(/^Saved:/u)).toBeVisible();
      await expect(page.getByText(name)).toHaveCount(0);
      await page.getByLabel('Name').fill(name);
      await page.getByRole('button', { name: 'Save' }).click();
      // The page shows what the server keeps now, and the server says the same to anyone who asks.
      await expect(page.getByText(/^Saved:/u)).toContainText(name);
      const stored = await (await page.request.get(`${origin}/api/items`)).json() as { names: string };
      expect(stored.names).toContain(name);
    } finally { await stopPreview(preview); }
  });
}

for (const profile of profiles) {
  test(`${profile}: [render-fabric] a cached page shows the change after the form invalidates it`, async ({ page }) => {
    const entry = profileEntry(profile);
    const preview = await startPreview(entry.root, entry.previewPort);
    try {
      const origin = `http://127.0.0.1:${entry.previewPort}`;
      const name = uniqueName(profile, test.info().project.name, 'cache');
      const catalog = async (): Promise<{ cache: string | undefined; html: string }> => {
        const response = await page.request.get(`${origin}/catalog`);
        return { cache: response.headers()['x-vx-cache'], html: await response.text() };
      };
      await catalog();
      const cached = await catalog();
      expect(cached.cache).toBe('hit');
      expect(cached.html).not.toContain(name);

      await page.goto(`${origin}/items`);
      await page.getByLabel('Name').fill(name);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText(/^Saved:/u)).toContainText(name);

      // The cached answer was dropped: the server renders the page again, with the new data.
      const fresh = await catalog();
      expect(fresh.cache).toBe('miss');
      expect(fresh.html).toContain(name);
      expect((await catalog()).cache).toBe('hit');
      await page.goto(`${origin}/catalog`);
      await expect(page.getByText(/^Catalog:/u)).toContainText(name);
    } finally { await stopPreview(preview); }
  });
}

for (const profile of profiles) {
  test(`${profile}: [devtools] the development panel names the integration in use`, async ({ page }) => {
    const entry = profileEntry(profile);
    const adapter = profile === 'pure-vx' ? undefined : `@vx-foundation/${profile}`;
    const dev = await startDev(entry.root, entry.devPort);
    try {
      const origin = `http://127.0.0.1:${entry.devPort}`;
      // What the development server tells the panel about the project.
      const manifest = await (await page.request.get(`${origin}/_vx/devtools/manifest`)).json() as { externalFramework?: { mode?: string; adapterId?: string } };
      expect(manifest.externalFramework?.mode).toBe(adapter ? 'active' : 'none');
      expect(manifest.externalFramework?.adapterId).toBe(adapter);

      // What the panel itself shows in the page.
      await page.goto(`${origin}/`);
      const panel = page.locator('#vx-devtools-root');
      const row = panel.locator('.content .kv', { hasText: 'Adapter ID' }).locator('.primary');
      await expect(async () => {
        const tab = panel.locator('.nav-item[data-tab="external-framework"]');
        if (!await tab.isVisible()) await panel.getByRole('button', { name: 'Open VX DevTools' }).click({ timeout: 2_000 });
        await tab.click({ timeout: 2_000 });
        await expect(row).toHaveText(adapter ?? 'None', { timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await expect(panel.getByRole('heading', { name: 'External Framework Integration' })).toBeVisible();
      if (!adapter) await expect(panel.getByText('Pure VX has no active external framework integration.')).toBeVisible();
    } finally { await stopPreview(dev); }
  });
}

for (const profile of profiles) {
  test(`${profile}: [error-boundary] a component that fails leaves the page standing`, async ({ page }) => {
    const entry = profileEntry(profile);
    const preview = await startPreview(entry.root, entry.previewPort);
    const reported: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') reported.push(message.text()); });
    try {
      const origin = `http://127.0.0.1:${entry.previewPort}`;
      await page.goto(`${origin}/failure`);
      // What VX rendered around the component is on the page.
      await expect(page.getByRole('heading', { name: /P16 failure/u })).toBeVisible();
      await expect(page.getByText('The page is still here.')).toBeVisible();
      const failed = page.locator('[data-vx-external-status="error"]');
      if (profile === 'pure-vx') {
        // Nothing of another framework is on the page, so there is nothing to contain.
        await expect(failed).toHaveCount(0);
      } else {
        // The place of the component shows its fallback and is marked, and VX says what happened.
        await expect(failed).toHaveCount(1);
        await expect(failed).toHaveAttribute('data-vx-external-framework', `@vx-foundation/${profile}`);
        await expect(failed).toHaveText('Component unavailable');
        await expect(page.getByText('never shown')).toHaveCount(0);
        await expect.poll(() => reported.some((text) => text.includes('VX_EXTERNAL_ISLAND_ACTIVATION_FAILED'))).toBe(true);
      }
      // The page still works: its link takes the visitor on, without the browser loading a document.
      await page.evaluate(() => { (window as unknown as { vxSamePage?: boolean }).vxSamePage = true; });
      await page.getByRole('link', { name: 'Back to start' }).click();
      await expect(page).toHaveURL(`${origin}/`);
      await expect(page.getByRole('heading', { name: new RegExp(`P16 ${profile === 'pure-vx' ? 'Pure VX' : profile}`, 'i') })).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { vxSamePage?: boolean }).vxSamePage)).toBe(true);
    } finally { await stopPreview(preview); }
  });
}

interface ProfileEntry { profile: string; root: string; previewPort: number; devPort: number; hmrFile: string }

function profileEntry(profile: string): ProfileEntry {
  if (!existsSync(statePath)) throw new Error('P16 browser suite requires `pnpm test:optional-libraries:installed` first.');
  const state = JSON.parse(readFileSync(statePath, 'utf8')) as { results: ProfileEntry[] };
  const entry = state.results.find((item) => item.profile === profile);
  if (!entry) throw new Error(`Missing P16 profile ${profile}.`);
  return entry;
}

/** A value no earlier run, browser or attempt has used: a cached page of an earlier run cannot hold it. */
function uniqueName(profile: string, browserName: string, purpose: string): string {
  return `${purpose}-${profile}-${browserName}-${Date.now().toString(36)}`;
}

async function startPreview(projectRoot: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [cliPath, 'preview', projectRoot, '--host', '127.0.0.1', '--port', String(port)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`P16 preview exited early for ${projectRoot}.`);
    try { const response = await fetch(`http://127.0.0.1:${port}/`); if (response.ok) return child; } catch {
      // Retry until the preview deadline.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  child.kill('SIGTERM'); throw new Error(`P16 preview did not become ready on ${port}.`);
}

async function startDev(projectRoot: string, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [cliPath, 'dev', projectRoot], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const output: string[] = [];
  child.stdout?.on('data', (chunk) => output.push(String(chunk)));
  child.stderr?.on('data', (chunk) => output.push(String(chunk)));
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`P16 dev server exited early for ${projectRoot}.\n${output.join('')}`);
    try { const response = await fetch(`http://127.0.0.1:${port}/`); if (response.ok) return child; } catch {
      // Retry until the development-server deadline.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`P16 dev server did not become ready on ${port}.\n${output.join('')}`);
}

async function stopPreview(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return; child.kill('SIGTERM'); await Promise.race([new Promise<void>((resolveDone) => child.once('exit', () => resolveDone())), new Promise<void>((resolveDone) => setTimeout(resolveDone, 2_000))]);
}
