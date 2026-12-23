import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertInteropBoundary, callback, defineInteropModule, defineJSClass, resolveNpmInteropPackage, treeShakeInterop } from '../src/index.js';
import { assertExternalSerializable, cloneExternalSerializable, normalizeExternalIslandStrategy } from '../src/external.js';

describe('VX interoperability', () => {
  it('enforces client/server boundaries', () => {
    expect(() => assertInteropBoundary('client', 'node', 'node:fs')).toThrow(/server-only/);
  });

  it('tree shakes side-effect-free declarations', () => {
    const contract = defineInteropModule({ module: 'demo', environment: 'universal', sideEffects: false, exports: [
      { module: 'demo', exportName: 'used', kind: 'function', environment: 'universal', pure: true },
      { module: 'demo', exportName: 'unused', kind: 'function', environment: 'universal', pure: true }
    ] });
    expect(treeShakeInterop(contract, new Set(['used'])).exports).toHaveLength(1);
  });

  it('wraps classes and disposable callbacks', () => {
    class Value { constructor(readonly value: number) {} }
    expect(defineJSClass('demo', 'Value', Value).construct(3).value).toBe(3);
    const handler = callback((value: number) => value + 1, { once: true });
    expect(handler(2)).toBe(3);
    expect(() => handler(2)).toThrow(/after disposal/);
  });

  it('selects browser/import exports rather than require', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-interop-'));
    const packageRoot = join(root, 'node_modules', 'conditional-package');
    mkdirSync(join(packageRoot, 'dist'), { recursive: true });
    writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({ name: 'conditional-package', version: '1.0.0', type: 'module', sideEffects: false, exports: { '.': { types: './dist/index.d.ts', browser: './dist/browser.js', import: './dist/import.js', require: './dist/require.cjs' } } }));
    writeFileSync(join(packageRoot, 'dist', 'browser.js'), 'export const runtime = "browser";');
    writeFileSync(join(packageRoot, 'dist', 'import.js'), 'export const runtime = "import";');
    writeFileSync(join(packageRoot, 'dist', 'require.cjs'), 'module.exports = {};');
    writeFileSync(join(packageRoot, 'dist', 'index.d.ts'), 'export declare const runtime: string;');
    const resolved = resolveNpmInteropPackage('conditional-package', { importerRoot: root, importerEnvironment: 'client' });
    expect(basename(resolved.entry)).toBe('browser.js');
    expect(resolved.declarations).toContain('runtime: string');
  });

  it('rejects non-serializable values at the External props boundary', () => {
    expect(() => assertExternalSerializable({ nested: { values: [1, true, null, 'ok'] } })).not.toThrow();
    expect(() => assertExternalSerializable({ callback() {} })).toThrow(/not serializable/);
    expect(() => assertExternalSerializable({ missing: undefined })).toThrow(/cannot be undefined/);
    expect(() => assertExternalSerializable({ date: new Date() })).toThrow(/plain objects/);
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => assertExternalSerializable(cyclic)).toThrow(/circular reference/);
  });

  it('normalizes neutral island strategies without source-extension detection', () => {
    expect(normalizeExternalIslandStrategy(undefined)).toBe('visible');
    expect(normalizeExternalIslandStrategy('interaction')).toBe('interaction');
    expect(() => normalizeExternalIslandStrategy('eager')).toThrow(/VX external island strategy/);
    const original = { nested: { value: 1 } };
    const cloned = cloneExternalSerializable(original);
    expect(cloned).toEqual(original);
    expect(cloned).not.toBe(original);
  });

});

describe('external link addresses', () => {
  it('rejects an address or a locale that would leave the site', async () => {
    const { formatExternalLocalizedHref, resolveExternalLinkAttributes } = await import('../src/external.js');
    expect(() => resolveExternalLinkAttributes({ href: '/\\evil.test/path' })).toThrow();
    expect(() => formatExternalLocalizedHref('/products', '/evil.test')).toThrow(/invalid locale/);
    expect(formatExternalLocalizedHref('/products', 'pt-BR', 'en')).toBe('/pt-BR/products');
    expect(formatExternalLocalizedHref('/products', 'en', 'en')).toBe('/products');
  });
});
