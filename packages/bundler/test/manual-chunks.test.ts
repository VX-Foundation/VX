import { describe, expect, it } from 'vitest';
import { stableManualChunks } from '../src/build.js';

const graph = (importers: readonly string[], dynamicImporters: readonly string[]) => ({ getModuleInfo: () => ({ importers, dynamicImporters }) });
const icons = 'C:\\app\\node_modules\\.pnpm\\@vx-foundation+icons@0.4.0\\node_modules\\@vx-foundation\\icons\\dist';

describe('chunk names', () => {
  it('keeps one chunk for each installed package', () => {
    expect(stableManualChunks(`${icons}\\lazy.js`, graph(['/app/entry.js'], []))).toBe('vendor--vx-foundation-icons');
    expect(stableManualChunks('/app/node_modules/chartlib/src/index-client.js', graph(['/app/src/Widget.ts'], []))).toBe('vendor-chartlib');
    expect(stableManualChunks('/app/node_modules/chartlib/src/index-client.js')).toBe('vendor-chartlib');
    expect(stableManualChunks('/app/src/pages/page.vx', graph([], []))).toBeUndefined();
  });

  it('gives a file that a package loads on demand a chunk of its own', () => {
    const lazy = [`${icons}\\lazy.js`];
    expect(stableManualChunks(`${icons}\\fa\\definitions.js`, graph([], lazy))).toBe('vendor--vx-foundation-icons-fa-definitions');
    expect(stableManualChunks(`${icons}\\lucide\\definitions.js`, graph([], lazy))).toBe('vendor--vx-foundation-icons-lucide-definitions');
    // Also imported statically: it is already needed at once, so it stays with its package.
    expect(stableManualChunks(`${icons}\\fa\\definitions.js`, graph([`${icons}\\register.js`], lazy))).toBe('vendor--vx-foundation-icons');
  });
});
