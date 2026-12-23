// @vitest-environment jsdom
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { compileSvelteSource } from '../src/compiler.js';
import { createSvelteIsland } from '../src/client.js';

const directory = join(import.meta.dirname, '.island-update');
const source = '<script>let { label } = $props(); let count = $state(0);</script>\n<button onclick={() => count += 1}>{label}:{count}</button>';

afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe('Svelte island with the real runtime', () => {
  for (const mode of ['development', 'production'] as const) {
    it(`updates props in place and keeps component state in ${mode}`, async () => {
      mkdirSync(directory, { recursive: true });
      const file = join(directory, `Counter.${mode}.mjs`);
      writeFileSync(file, compileSvelteSource({ file: join(directory, 'Counter.svelte'), source, mode, target: 'client' } as Parameters<typeof compileSvelteSource>[0]).code);
      const component = (await import(/* @vite-ignore */ pathToFileURL(file).href)).default;
      const host = document.createElement('div');
      document.body.append(host);
      const instance = createSvelteIsland<{ label: string }>(component).mount(host, { label: 'a' });
      flushSync();
      host.querySelector('button')!.click();
      flushSync();
      expect(host.innerHTML).toContain('a:1');
      instance.update({ label: 'b' });
      flushSync();
      expect(host.innerHTML).toContain('b:1');
      instance.destroy();
    });
  }
});
