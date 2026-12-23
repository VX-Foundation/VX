import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface VXViewTransformContext {
  code: string;
  id: string;
  filePath: string;
  target: 'client' | 'server';
}

export type VXViewTransformResult = string | { code: string } | undefined;
export type VXViewTransformer = (context: Readonly<VXViewTransformContext>) => VXViewTransformResult | Promise<VXViewTransformResult>;

const moduleCache = new Map<string, Promise<VXViewTransformer>>();

export async function runViewTransformers(
  root: string,
  identifiers: readonly string[],
  context: VXViewTransformContext
): Promise<string> {
  let code = context.code;
  for (const identifier of identifiers) {
    const transform = await loadViewTransformer(root, identifier);
    const result = await transform(Object.freeze({ ...context, code }));
    if (result === undefined) continue;
    const next = typeof result === 'string' ? result : result.code;
    if (typeof next !== 'string') throw new TypeError(`VX view transformer '${identifier}' must return source code, { code }, or undefined.`);
    code = next;
  }
  return code;
}

export function parseOperationIdentifier(identifier: string): { module: string; exportName: string } {
  if (typeof identifier !== 'string' || identifier.length === 0 || identifier.length > 2048 || /[\0\r\n\\]/.test(identifier)) throw new TypeError('VX plugin operation identifier is invalid.');
  const hash = identifier.indexOf('#');
  const module = hash < 0 ? identifier : identifier.slice(0, hash);
  const exportName = hash < 0 ? 'default' : identifier.slice(hash + 1);
  if (!module || /^(?:https?|data|node|file):/i.test(module) || isAbsolute(module) || module.split('/').includes('..')) throw new TypeError(`VX plugin operation module '${module}' is unsafe.`);
  if (exportName !== 'default' && !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exportName)) throw new TypeError(`VX plugin operation export '${exportName}' is invalid.`);
  return { module, exportName };
}

async function loadViewTransformer(root: string, identifier: string): Promise<VXViewTransformer> {
  const cacheKey = `${realpathSync(root)}\0${identifier}`;
  const cached = moduleCache.get(cacheKey);
  if (cached) return cached;
  const loaded = loadViewTransformerUncached(root, identifier);
  moduleCache.set(cacheKey, loaded);
  loaded.catch(() => moduleCache.delete(cacheKey));
  return loaded;
}

async function loadViewTransformerUncached(root: string, identifier: string): Promise<VXViewTransformer> {
  const parsed = parseOperationIdentifier(identifier);
  const projectRoot = realpathSync(root);
  let modulePath: string;
  if (parsed.module.startsWith('./')) {
    const target = resolve(projectRoot, parsed.module);
    if (!within(target, projectRoot)) throw new Error(`VX view transformer '${parsed.module}' escapes the project root.`);
    modulePath = target;
  } else {
    const require = createRequire(pathToFileURL(resolve(projectRoot, 'package.json')));
    modulePath = require.resolve(parsed.module);
  }
  if (!existsSync(modulePath)) throw new Error(`VX view transformer module '${parsed.module}' does not exist.`);
  const stats = lstatSync(modulePath);
  if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`VX view transformer module '${parsed.module}' must resolve to a regular file.`);
  const namespace = await import(pathToFileURL(realpathSync(modulePath)).href) as Record<string, unknown>;
  const transform = namespace[parsed.exportName];
  if (typeof transform !== 'function') throw new TypeError(`VX view transformer '${identifier}' does not export a function named '${parsed.exportName}'.`);
  return transform as VXViewTransformer;
}

function within(path: string, root: string): boolean { return path === root || path.startsWith(`${root}${sep}`); }
