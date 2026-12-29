import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { nativeCommonJsDependencies } from '../src/native-commonjs.js';

type Hook<T> = (this: { resolve(source: string): Promise<{ id: string; external?: boolean } | null> }, ...args: unknown[]) => T;
const roots: string[] = [];
function installed(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-native-commonjs-'));
  roots.push(root);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  return root;
}
function plugin(command: 'serve' | 'build', resolved: string | null) {
  const instance = nativeCommonJsDependencies() as unknown as { config: Hook<void>; resolveId: Hook<Promise<unknown>>; load: Hook<string | null> };
  const context = { resolve: async () => (resolved ? { id: resolved } : null) };
  instance.config.call(context, {}, { command });
  return {
    resolve: (source: string, ssr: boolean) => instance.resolveId.call(context, source, '/app/src/Widget.ts', { ssr }),
    load: (id: string) => instance.load.call(context, id)
  };
}

afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe('CommonJS dependencies of an external framework in development', () => {
  it('hands a CommonJS file of an installed package to Node during a server render', async () => {
    const root = installed({
      'node_modules/legacy/package.json': '{"name":"legacy","version":"1.0.0"}',
      'node_modules/legacy/index.js': 'module.exports = { render: () => "ok", version: "1.0.0", "not-a-name": 1 };\n'
    });
    const file = join(root, 'node_modules', 'legacy', 'index.js');
    const host = plugin('serve', file);
    const id = await host.resolve('legacy', true);
    expect(id).toBe(`\0vx-native-commonjs:${file}`);
    const code = host.load(id as string)!;
    expect(code).toContain('export default loaded;');
    expect(code).toContain('export const { render, version } = loaded;');
    // The module really loads, as an ES module that Node evaluates.
    const loaded = await import(`data:text/javascript,${encodeURIComponent(code)}`) as { render(): string; version: string };
    expect(loaded.render()).toBe('ok');
    expect(loaded.version).toBe('1.0.0');
    expect(code).toContain(JSON.stringify(pathToFileURL(file).href));
  });

  it('leaves ES modules, the files of the project, the browser and a production build alone', async () => {
    const root = installed({
      'node_modules/modern/package.json': '{"name":"modern","version":"1.0.0","type":"module"}',
      'node_modules/modern/index.js': 'export const value = 1;\n',
      'node_modules/legacy/package.json': '{"name":"legacy","version":"1.0.0"}',
      'node_modules/legacy/index.js': 'module.exports = {};\n',
      'src/local.js': 'module.exports = {};\n'
    });
    const legacy = join(root, 'node_modules', 'legacy', 'index.js');
    const modern = join(root, 'node_modules', 'modern', 'index.js');
    const local = join(root, 'src', 'local.js');
    expect(await plugin('serve', modern).resolve('modern', true)).toEqual({ id: modern });
    expect(await plugin('serve', local).resolve('./local.js', true)).toEqual({ id: local });
    expect(await plugin('serve', legacy).resolve('legacy', false)).toBeNull();
    expect(await plugin('build', legacy).resolve('legacy', true)).toBeNull();
    expect(plugin('serve', legacy).load('/app/src/page.js')).toBeNull();
  });
});
