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
