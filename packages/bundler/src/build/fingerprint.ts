import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ALWAYS_EXCLUDED = new Set(['.git', '.turbo', '.vx', 'node_modules']);

export function sourceFingerprint(root: string, extra: unknown, excludedPaths: readonly string[] = []): string {
  const hash = createHash('sha256');
  for (const filePath of sourceFiles(root, excludedPaths)) {
    const relative = path.relative(root, filePath).split(path.sep).join('/');
    try {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath);
      hash.update(relative); hash.update('\0'); hash.update(content); hash.update('\0');
    } catch {
      continue;
    }
  }
  hash.update(stableJson(extra));
  return hash.digest('hex');
}

export function artifactFingerprint(root: string): string {
  const hash = createHash('sha256');
  for (const filePath of allFiles(root)) {
    const relative = path.relative(root, filePath).split(path.sep).join('/');
    if (relative === 'vx.build.json') continue;
    try {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath);
      hash.update(relative); hash.update('\0'); hash.update(content); hash.update('\0');
    } catch {
      continue;
    }
  }
  return hash.digest('hex');
}

const LOCKFILES = ['pnpm-lock.yaml', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const LINKED_PACKAGE_EXCLUDED = new Set(['.git', '.turbo', '.vx', 'node_modules', 'test', 'tests', 'coverage']);

/**
 * Identifies everything a build consumes from outside the application sources: the lockfile
 * that pins installed packages, the resolved version of each declared dependency, and the
 * current files of packages linked from a workspace. Without it an incremental build would
 * replay artifacts produced by an older framework or dependency version.
 */
export function dependencyFingerprint(root: string): string {
  const hash = createHash('sha256');
  const lockfile = nearestLockfile(root);
  if (lockfile) { hash.update(path.basename(lockfile)); hash.update('\0'); hash.update(fs.readFileSync(lockfile)); hash.update('\0'); }
  const visited = new Set<string>();
  const pending: string[] = [root];
  while (pending.length) {
    const packageRoot = pending.pop()!;
    const manifest = readManifest(packageRoot);
    if (!manifest) continue;
    for (const name of declaredDependencies(manifest)) {
      const installed = resolveInstalledPackage(packageRoot, name);
      if (!installed || visited.has(installed)) continue;
      visited.add(installed);
      const dependencyManifest = readManifest(installed);
      hash.update(name); hash.update('@'); hash.update(String(dependencyManifest?.['version'] ?? 'unknown')); hash.update('\0');
      if (installed.split(path.sep).includes('node_modules')) continue;
      for (const [relative, size, modified] of linkedPackageFiles(installed)) {
        hash.update(relative); hash.update('\0'); hash.update(`${size}:${modified}`); hash.update('\0');
      }
      pending.push(installed);
    }
  }
  return hash.digest('hex');
}

/**
 * Identifies application sources that live outside the project folder and are reached through tsconfig
 * `paths` (a shared folder next to the app, for example). The source walk never sees them, so without
 * this an incremental build would keep replaying the old output after such a file changes.
 */
export function externalSourceFingerprint(root: string, aliasTargets: readonly string[]): string {
  const hash = createHash('sha256');
  const projectRoot = path.resolve(root);
  const folders = new Set<string>();
  for (const target of aliasTargets) {
    const star = target.indexOf('*');
    const resolved = path.resolve(star < 0 ? target : target.slice(0, star));
    let folder = resolved;
    try {
      if (!fs.statSync(resolved).isDirectory()) folder = path.dirname(resolved);
    } catch {
      // `shared/src/index` names a file without its extension, and `shared/src/pre*` a name prefix: watch the folder.
      folder = path.dirname(resolved);
    }
    if (folder === projectRoot || folder.startsWith(`${projectRoot}${path.sep}`)) continue;
    if (projectRoot.startsWith(`${folder}${path.sep}`) || path.dirname(folder) === folder) continue;
    if (folder.split(path.sep).includes('node_modules')) continue;
    folders.add(folder);
  }
  for (const folder of [...folders].sort()) {
    hash.update(path.relative(projectRoot, folder).split(path.sep).join('/')); hash.update('\0');
    for (const [relative, size, modified] of linkedPackageFiles(folder)) {
      hash.update(relative); hash.update('\0'); hash.update(`${size}:${modified}`); hash.update('\0');
    }
  }
  return hash.digest('hex');
}

function nearestLockfile(root: string): string | undefined {
  let current = path.resolve(root);
  for (;;) {
    for (const name of LOCKFILES) {
      const candidate = path.join(current, name);
      if (fs.existsSync(candidate)) return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

function readManifest(packageRoot: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

function declaredDependencies(manifest: Record<string, unknown>): string[] {
  const names = new Set<string>();
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    const group = manifest[field];
    if (group && typeof group === 'object' && !Array.isArray(group)) for (const name of Object.keys(group)) names.add(name);
  }
  return [...names].sort();
}

function resolveInstalledPackage(from: string, name: string): string | undefined {
  let current = path.resolve(from);
  for (;;) {
    const candidate = path.join(current, 'node_modules', name);
    try {
      if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
    } catch { /* an unreadable candidate is treated as not installed */ }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

function linkedPackageFiles(packageRoot: string): Array<[string, number, number]> {
  const output: Array<[string, number, number]> = [];
  const stack = [packageRoot];
  while (stack.length) {
    const current = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        // A folder with its own package.json is another project (a template, an example): it is not this package's
        // code, and walking it while its own build rewrites it makes sibling builds invalidate and block each other.
        if (!LINKED_PACKAGE_EXCLUDED.has(entry.name) && !fs.existsSync(path.join(full, 'package.json'))) stack.push(full);
        continue;
      }
      if (!entry.isFile() || entry.name.endsWith('.tsbuildinfo') || entry.name.endsWith('.log')) continue;
      try {
        const stats = fs.statSync(full);
        output.push([path.relative(packageRoot, full).split(path.sep).join('/'), stats.size, Math.trunc(stats.mtimeMs)]);
      } catch { /* a file removed mid-walk does not belong to the fingerprint */ }
    }
  }
  return output.sort(([a], [b]) => a.localeCompare(b));
}

export function fileHash(content: Uint8Array): string { return createHash('sha256').update(content).digest('hex'); }

function sourceFiles(root: string, excludedPaths: readonly string[]): string[] {
  const excluded = excludedPaths.map((entry) => path.resolve(entry));
  return allFiles(root).filter((filePath) => {
    const relative = path.relative(root, filePath).split(path.sep).join('/');
    if (excluded.some((entry) => filePath === entry || filePath.startsWith(`${entry}${path.sep}`))) return false;
    return !relative.startsWith('release/') && !relative.endsWith('.log');
  });
}

function allFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const output: string[] = [];
  const stack = [root];
  while (stack.length) {
    const current = stack.pop()!;
    if (!fs.existsSync(current)) continue;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Deterministic build refuses symbolic link '${full}'.`);
      if (entry.isDirectory() && (ALWAYS_EXCLUDED.has(entry.name) || (current === root && entry.name === 'dist'))) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) output.push(full);
    }
  }
  return output.sort();
}

function stableJson(value: unknown): string { return JSON.stringify(sortValue(value)); }
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
