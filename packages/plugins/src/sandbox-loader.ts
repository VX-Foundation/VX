import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { builtinModules, type LoadHookSync, type ResolveHookSync } from 'node:module';
import { extname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

let internalRoot = process.env['VX_PLUGIN_INTERNAL_ROOT'] ? safeRealpath(resolvePath(process.env['VX_PLUGIN_INTERNAL_ROOT'])) : '';
let allowedRoots = parseAllowedRoots(process.env['VX_PLUGIN_ALLOWED_ROOTS']);
let allowedFiles = parseAllowedFiles(process.env['VX_PLUGIN_ALLOWED_FILES']);
let integrityManifestPath = process.env['VX_PLUGIN_INTEGRITY_MANIFEST'] ? resolvePath(process.env['VX_PLUGIN_INTEGRITY_MANIFEST']) : '';
let moduleDigests = integrityManifestPath ? parseIntegrityManifest(integrityManifestPath) : new Map<string, string>();

export const initialize = (data: { internalRoot?: string; allowedRoots?: string; allowedFiles?: string; integrityManifest?: string } = {}): void => {
  if (data.internalRoot) internalRoot = safeRealpath(resolvePath(data.internalRoot));
  if (data.allowedRoots) allowedRoots = parseAllowedRoots(data.allowedRoots);
  if (data.allowedFiles) allowedFiles = parseAllowedFiles(data.allowedFiles);
  if (data.integrityManifest) {
    integrityManifestPath = resolvePath(data.integrityManifest);
    moduleDigests = parseIntegrityManifest(integrityManifestPath);
  }
};
const sensitive = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const safeBuiltins = new Set([
  'assert', 'node:assert', 'assert/strict', 'node:assert/strict',
  'events', 'node:events',
  'path', 'node:path', 'path/posix', 'node:path/posix', 'path/win32', 'node:path/win32',
  'querystring', 'node:querystring', 'string_decoder', 'node:string_decoder',
  'url', 'node:url', 'util', 'node:util'
]);
const BLOCKED_EXTENSIONS = new Set(['.cjs', '.node', '.wasm']);
const MAX_MODULE_BYTES = 16 * 1024 * 1024;

export const resolve: ResolveHookSync = (specifier, context, nextResolve) => {
  if (/^(?:https?|data):/i.test(specifier)) throw new Error(`VX plugin sandbox blocked remote module '${specifier}'.`);
  if (sensitive.has(specifier)) {
    const parent = context.parentURL?.startsWith('file:') ? safeRealpath(fileURLToPath(context.parentURL)) : '';
    if (!within(parent, internalRoot) && !safeBuiltins.has(specifier)) {
      throw new Error(`VX plugin sandbox blocked sensitive module '${specifier}'. Use the capability-mediated plugin API instead.`);
    }
  }
  const result = nextResolve(specifier, context);
  if (result?.url?.startsWith('file:')) {
    validateFileModule(result.url, context.parentURL);
  }
  return result;
};

export const load: LoadHookSync = (url, context, nextLoad) => {
  if (/^(?:https?|data):/i.test(url)) throw new Error(`VX plugin sandbox blocked remote module '${url}'.`);
  if (url.startsWith('file:')) validateFileModule(url, (context as { parentURL?: string }).parentURL);
  const result = nextLoad(url, context);
  const format = result.format ?? context.format;
  if (format === 'commonjs' || format === 'commonjs-typescript') throw new Error(`VX plugin sandbox requires ESM-only dependencies; CommonJS module '${url}' was blocked.`);
  if (format === 'wasm') throw new Error(`VX plugin sandbox blocked WebAssembly module '${url}'.`);
  return result;
};

function validateFileModule(url: string, parentURL?: string): void {
  const unresolved = resolvePath(fileURLToPath(url));
  const extension = extname(unresolved).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(extension)) throw new Error(`VX plugin sandbox blocked executable module type '${extension}' for '${unresolved}'.`);
  const target = safeRealpath(unresolved);
  const parent = parentURL?.startsWith('file:') ? safeRealpath(fileURLToPath(parentURL)) : '';
  if (within(target, internalRoot)) {
    if (parent && !within(parent, internalRoot)) throw new Error(`VX plugin sandbox blocked import of internal VX module '${target}'.`);
    return;
  }
  if (integrityManifestPath && target === integrityManifestPath) throw new Error('VX plugin sandbox blocked its integrity control manifest.');
  if (!within(target, internalRoot) && !allowedFiles.has(target) && !allowedRoots.some((root) => within(target, root))) {
    throw new Error(`VX plugin sandbox blocked file module '${target}' outside the plugin dependency graph.`);
  }
  const stats = lstatSync(target);
  if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`VX plugin sandbox blocked non-regular module '${target}'.`);
  if (statSync(target).size > MAX_MODULE_BYTES) throw new Error(`VX plugin sandbox blocked oversized module '${target}'.`);
  if (!within(target, internalRoot)) {
    const expected = moduleDigests.get(target);
    if (!expected) throw new Error(`VX plugin sandbox blocked unpinned module '${target}'.`);
    const actual = createHash('sha256').update(readFileSync(target)).digest('hex');
    if (actual !== expected) throw new Error(`VX_PLUGIN_SOURCE_CHANGED_AFTER_SNAPSHOT: module '${target}' changed after source integrity approval.`);
  }
}

function parseAllowedRoots(value: string | undefined): string[] {
  if (!value) return internalRoot ? [safeRealpath(internalRoot)] : [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) throw new TypeError('Invalid roots.');
    return [...new Set(parsed.filter(Boolean).map((item) => safeRealpath(resolvePath(item))))];
  } catch {
    throw new Error('VX plugin sandbox received invalid allowed module roots.');
  }
}

function parseAllowedFiles(value: string | undefined): Set<string> {
  if (!value) return new Set();
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) throw new TypeError('Invalid files.');
    return new Set(parsed.map((item) => safeRealpath(resolvePath(item))));
  } catch {
    throw new Error('VX plugin sandbox received invalid allowed module files.');
  }
}

function safeRealpath(path: string): string { try { return realpathSync(path); } catch { return resolvePath(path); } }
function within(path: string, root: string): boolean {
  if (!root) return false;
  const cleanPath = (process.platform === 'win32' ? path.toLowerCase() : path).replaceAll('/', '\\');
  const cleanRoot = (process.platform === 'win32' ? root.toLowerCase() : root).replaceAll('/', '\\').replace(/[/\\]+$/, '');
  return cleanPath === cleanRoot || cleanPath.startsWith(`${cleanRoot}\\`);
}

function parseIntegrityManifest(path: string): Map<string, string> {
  if (!path) throw new Error('VX plugin sandbox integrity manifest is missing.');
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('Invalid integrity manifest.');
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.length > 50_000 || entries.some(([file, digest]) => !file || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest))) throw new TypeError('Invalid integrity manifest entries.');
    return new Map(entries.map(([file, digest]) => [safeRealpath(resolvePath(file)), digest as string]));
  } catch (cause) {
    throw new Error(`VX plugin sandbox received invalid integrity manifest: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}
