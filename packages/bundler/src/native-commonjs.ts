import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';

const NATIVE_COMMONJS_PREFIX = '\0vx-native-commonjs:';

/**
 * Lets Node load the CommonJS dependencies of an external framework during a server render in
 * development.
 *
 * An adapter resolves the framework it owns to a file of its own installation, because the project
 * does not list that framework itself. The development server then takes that file for source and
 * evaluates it itself, as an ES module, where `module` and `exports` do not exist: a page with a
 * component of that framework answered 500. A production build is not affected, it converts CommonJS.
 *
 * The module is handed to Node by this package and not by the adapter: an optional library is not
 * allowed to import `node:module`.
 */
export function nativeCommonJsDependencies(): Plugin {
  let serving = false;
  return {
    name: 'vx:native-commonjs-dependencies',
    enforce: 'pre',
    config(_config, environment) { serving = environment.command === 'serve'; },
    async resolveId(source, importer, options) {
      // Relative imports are followed too: a framework can enter through an ES module that re-exports a CommonJS file.
      if (!serving || options.ssr !== true || source.startsWith('\0') || /^[a-z][a-z0-9+.-]+:/u.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external || !isInstalledCommonJs(resolved.id)) return resolved;
      return `${NATIVE_COMMONJS_PREFIX}${resolved.id}`;
    },
    load(id) {
      if (!id.startsWith(NATIVE_COMMONJS_PREFIX)) return null;
      const file = id.slice(NATIVE_COMMONJS_PREFIX.length);
      const names = Object.keys(createRequire(pathToFileURL(file))(file) as object).filter((name) => name !== 'default' && /^[A-Za-z_$][\w$]*$/u.test(name));
      return [
        `import { createRequire } from 'node:module';`,
        // Required from its own location, so it is the instance the rest of the server already loaded.
        `const loaded = createRequire(${JSON.stringify(pathToFileURL(file).href)})(${JSON.stringify(file)});`,
        `export default loaded;`,
        ...(names.length > 0 ? [`export const { ${names.join(', ')} } = loaded;`] : [])
      ].join('\n');
    }
  };
}

/** A file of an installed package that Node treats as CommonJS: `.cjs`, or `.js` in a package that is not `"type": "module"`. */
function isInstalledCommonJs(id: string): boolean {
  const file = id.split('?')[0]!;
  if (!/[\\/]node_modules[\\/]/u.test(file)) return false;
  const extension = extname(file);
  if (extension === '.cjs') return true;
  if (extension !== '.js') return false;
  for (let directory = dirname(file); ; directory = dirname(directory)) {
    const manifest = join(directory, 'package.json');
    if (existsSync(manifest)) {
      try { return (JSON.parse(readFileSync(manifest, 'utf8')) as { type?: string }).type !== 'module'; }
      catch { return false; }
    }
    if (dirname(directory) === directory) return false;
  }
}
