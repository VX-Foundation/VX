import { describe, expect, it } from 'vitest';
import { createOwnedDependencyResolver, withoutRootResolution } from '../src/owned-dependencies.js';

function resolver(extra: { browserFile?: (specifier: string, resolved: string) => string } = {}) {
  return createOwnedDependencyResolver({
    name: 'example-owned-dependencies',
    owner: '@example/integration',
    packages: ['lib', 'lib-dom'],
    browserEntries: ['lib', 'lib-dom/client'],
    importer: '/integration/dist/vite.js',
    resolve: (specifier) => {
      if (specifier === 'lib/missing') throw new Error('Cannot find module.');
      if (specifier === 'lib/runner') throw new Error('[module runner] "import.meta.resolve" is not supported.');
      return `/installed/${specifier}.js`;
    },
    ...extra
  });
}
const prepare = (asked: Array<{ source: string; importer: string; options: Record<string, unknown> }>, found = true) => ({
  resolve: async (source: string, importer: string, options: Record<string, unknown>) => {
    asked.push({ source, importer, options });
    return found ? { id: `/prepared/${source}` } : null;
  }
});

describe('dependencies an integration installs for itself', () => {
  it('resolves only what it owns, and refuses a path that leaves the package', async () => {
    const plugin = resolver();
    expect(plugin.enforce).toBe('pre');
    expect(await plugin.resolveId('other')).toBeNull();
    // A name that only starts like an owned one is not owned.
    expect(await plugin.resolveId('library')).toBeNull();
    expect(await plugin.resolveId('lib')).toBe('/installed/lib.js');
    expect(await plugin.resolveId('lib-dom/client')).toBe('/installed/lib-dom/client.js');
    await expect(plugin.resolveId('lib/../secret')).rejects.toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
    await expect(plugin.resolveId('lib/.hidden')).rejects.toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
    // Where resolving is not available, the specifier is left as it is for the loader.
    expect(await plugin.resolveId('lib/runner')).toBe('lib/runner');
    await expect(plugin.resolveId('lib/missing')).rejects.toThrow("VX_EXTERNAL_DEPENDENCY_RESOLUTION_FAILED: @example/integration could not resolve owned dependency 'lib/missing'. Cannot find module.");
  });

  it('keeps the installed files in a build, and gives the browser its own file when there is one', async () => {
    const plugin = resolver({ browserFile: (specifier, resolved) => (specifier === 'lib' ? '/installed/lib.browser.js' : resolved) });
    expect(plugin.config({}, { command: 'build' })).toBeUndefined();
    const asked: Parameters<typeof prepare>[0] = [];
    expect(await plugin.resolveId.call(prepare(asked), 'lib', '/app/page.ts', {})).toBe('/installed/lib.browser.js');
    expect(await plugin.resolveId.call(prepare(asked), 'lib', '/app/page.ts', { ssr: true })).toBe('/installed/lib.js');
    expect(asked).toEqual([]);
  });

  it('has the development server prepare them for the browser, resolved from the integration', async () => {
    const plugin = resolver();
    expect(plugin.config({}, { command: 'serve' })).toEqual({ optimizeDeps: { include: ['@example/integration > lib', '@example/integration > lib-dom/client'] } });
    const asked: Parameters<typeof prepare>[0] = [];
    expect(await plugin.resolveId.call(prepare(asked), 'lib-dom/client', '/app/page.ts', { custom: 1 } as never)).toEqual({ id: '/prepared/lib-dom/client' });
    expect(asked).toEqual([{ source: 'lib-dom/client', importer: '/integration/dist/vite.js', options: { custom: 1, skipSelf: true } }]);
    // A server render loads the installed file itself.
    expect(await plugin.resolveId.call(prepare(asked), 'lib', '/app/page.ts', { ssr: true })).toBe('/installed/lib.js');
    expect(asked).toHaveLength(1);
    // When the development server finds nothing, the installed file is still the answer.
    expect(await plugin.resolveId.call(prepare([], false), 'lib', '/app/page.ts', {})).toBe('/installed/lib.js');
  });

  it('removes from a framework plugin the settings that look for the framework at the project root', async () => {
    const original = {
      name: 'framework',
      transform: () => 'kept',
      config: () => ({ resolve: { dedupe: ['lib'], alias: { a: 'b' } }, optimizeDeps: { include: ['lib'], exclude: ['x'] }, define: { FLAG: 'true' } })
    };
    const [wrapped, untouched, nothing] = withoutRootResolution([original, { name: 'no-config' }, null]) as [typeof original, { name: string }, null];
    expect(await wrapped.config()).toEqual({ resolve: { alias: { a: 'b' } }, optimizeDeps: { exclude: ['x'] }, define: { FLAG: 'true' } });
    expect(wrapped.transform()).toBe('kept');
    expect(untouched).toEqual({ name: 'no-config' });
    expect(nothing).toBeNull();
    // A plugin that configures nothing keeps configuring nothing.
    const silent = withoutRootResolution({ name: 'silent', config: () => undefined }) as { config(): Promise<unknown> };
    expect(await silent.config()).toBeUndefined();
  });
});
