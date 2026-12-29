import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import pc from 'picocolors';
import { addPackage, emptyLockfile, removePackage, updateLockedPackage, updatePackage, writeLockfile, type DependencyKind, type VXLockPackage } from '@vx-foundation/package-system';
import { detectPackageManager, run } from './environment.js';
import { OFFICIAL_EXTRAS, resolveOfficialExtra } from './extras.js';
export interface DependencyCommandOptions {
  dev?: boolean; peer?: boolean; optional?: boolean; noInstall?: boolean;
  /** Version of the running command, used for an official extra when the project has no framework installed yet. */
  frameworkVersion?: string;
}

export function addDependencyCommand(specification: string, options: DependencyCommandOptions = {}, root = process.cwd()): void {
  // `vx add icons`: the short name of an official extra is the package at the project's framework version.
  const official = resolveOfficialExtra(specification, root, options.frameworkVersion ?? '0.0.0');
  const kind = official?.extra.development && !options.peer && !options.optional ? 'devDependencies' : dependencyKind(options);
  transact(root, () => addPackage(root, official?.specification ?? specification, { kind }), options.noInstall ?? false);
}

export function removeDependencyCommand(name: string, options: DependencyCommandOptions = {}, root = process.cwd()): void {
  // The short name `vx add` takes removes the same package.
  const packageName = Object.hasOwn(OFFICIAL_EXTRAS, name) ? OFFICIAL_EXTRAS[name]!.packageName : name;
  transact(root, () => removePackage(root, packageName), options.noInstall ?? false);
}

export function updateDependencyCommand(specification: string | undefined, options: DependencyCommandOptions = {}, root = process.cwd()): void {
  if (specification) transact(root, () => updatePackage(root, specification), options.noInstall ?? false);
  else {
    const manifest = readManifest(root);
    const names = allDependencies(manifest).filter((name) => name.startsWith('@vx-foundation/') || name === 'vx');
    if (names.length === 0) throw new Error('No VX packages are declared in this project.');
    transact(root, () => {
      const results = names.map((name) => updatePackage(root, `${name}@latest`));
      return { changed: results.some((result) => result.changed), manifestPath: resolve(root, 'package.json'), mutations: results.flatMap((result) => result.mutations) };
    }, options.noInstall ?? false);
  }
}

type AppliedMutation = { name: string; kind?: string; next?: string; action?: string };

function transact(root: string, mutation: () => { changed: boolean; mutations: readonly AppliedMutation[] }, noInstall: boolean): void {
  const manifestPath = resolve(root, 'package.json');
  const before = readFileSync(manifestPath, 'utf8');
  try {
    const result = mutation();
    if (!result.changed) { console.log(pc.yellow('No dependency changes were required.')); return; }
    if (noInstall) {
      // The lockfile describes what is installed, so without an install there is nothing new to record.
      console.log(pc.yellow('Skipped installation: run your package manager install to download the packages and refresh vx.lock.'));
    } else {
      install(root);
      pinResolvedTags(root, result.mutations);
      synchronizeLockfile(root);
    }
    for (const item of result.mutations) console.log(pc.green(`updated ${item.name}`));
  } catch (cause) {
    writeFileSync(manifestPath, before, 'utf8');
    throw cause;
  }
}

function install(root: string): void {
  const manager = detectPackageManager(root);
  run(manager, ['install'], root);
}

/**
 * Replaces a distribution tag written to the manifest (`latest`, `next`) with the version it resolved to.
 * A tag left in package.json means every later install may bring a different, possibly breaking, release.
 */
export function pinResolvedTags(root: string, mutations: readonly AppliedMutation[]): void {
  const manifestPath = resolve(root, 'package.json');
  const manifest = readManifest(root);
  let changed = false;
  for (const mutation of mutations) {
    if (mutation.action === 'remove' || !mutation.kind || !mutation.next || !/^[a-z][a-z0-9._-]*$/i.test(mutation.next)) continue;
    const group = manifest[mutation.kind];
    if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
    const installedManifest = resolve(root, 'node_modules', ...mutation.name.split('/'), 'package.json');
    if (!existsSync(installedManifest)) continue;
    const version = (JSON.parse(readFileSync(installedManifest, 'utf8')) as { version?: unknown }).version;
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) continue;
    if ((group as Record<string, unknown>)[mutation.name] !== mutation.next) continue;
    (group as Record<string, unknown>)[mutation.name] = `^${version}`;
    changed = true;
  }
  if (changed) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/** Writes vx.lock again from what is installed. */
export function synchronizeLockfile(root: string): void {
  const manifest = readManifest(root);
  let lockfile = emptyLockfile('.');
  for (const name of allDependencies(manifest)) {
    const packageRoot = resolve(root, 'node_modules', ...name.split('/'));
    if (!existsSync(packageRoot)) throw new Error(`Installed package '${name}' was not found after dependency mutation.`);
    const packageManifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as Record<string, unknown>;
    const version = typeof packageManifest['version'] === 'string' ? packageManifest['version'] : '0.0.0';
    const dependencies = stringRecord(packageManifest['dependencies']);
    const entry: VXLockPackage = {
      name,
      version,
      integrity: directoryIntegrity(packageRoot),
      resolved: lockedLocation(root, packageRoot),
      dependencies
    };
    lockfile = updateLockedPackage(lockfile, `${name}@${version}`, entry);
  }
  writeLockfile(root, lockfile);
}

/**
 * Where the package lives, relative to the project. In a workspace the real folder sits in a store above the
 * project (`../../node_modules/.pnpm/...`), which the lockfile refuses: the link inside the project is recorded instead.
 */
function lockedLocation(root: string, packageRoot: string): string {
  const real = relative(resolve(root), realpathSync(packageRoot)).replaceAll('\\', '/');
  if (real && !real.startsWith('../') && real !== '..' && !/^[A-Za-z]:/.test(real)) return real;
  return relative(resolve(root), packageRoot).replaceAll('\\', '/');
}

function directoryIntegrity(root: string): string {
  const hash = createHash('sha512');
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.push(path);
      if (files.length > 20_000) throw new Error(`Package '${root}' contains too many files to lock safely.`);
    }
  };
  visit(root);
  for (const file of files.sort()) {
    hash.update(relative(root, file).replaceAll('\\', '/'));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return `sha512-${hash.digest('base64')}`;
}

function dependencyKind(options: DependencyCommandOptions): DependencyKind {
  const selected = [options.dev ? 'devDependencies' : undefined, options.peer ? 'peerDependencies' : undefined, options.optional ? 'optionalDependencies' : undefined].filter(Boolean);
  if (selected.length > 1) throw new Error('Choose only one of --dev, --peer, or --optional.');
  return (selected[0] ?? 'dependencies') as DependencyKind;
}
function readManifest(root: string): Record<string, unknown> { const value: unknown = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('package.json must contain an object.'); return value as Record<string, unknown>; }
function allDependencies(manifest: Record<string, unknown>): string[] { const names = new Set<string>(); for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) for (const name of Object.keys(stringRecord(manifest[field]))) names.add(name); return [...names].sort(); }
function stringRecord(value: unknown): Record<string, string> { if (!value || typeof value !== 'object' || Array.isArray(value)) return {}; return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')); }
