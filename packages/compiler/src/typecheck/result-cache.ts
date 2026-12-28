// Type-check results kept on disk, so a file is only checked again when something it depends on changed.
//
// A result is stored under a key made of everything the check reads from memory (the generated
// TypeScript of the script, the declarations of the components it imports, the compiler options).
// What it reads from disk — the TypeScript and JavaScript modules it imports, directly or not — is
// recorded next to the result with size and modification time, and compared again before reuse.
// Installed packages are covered by the lockfile: when it changes, every result is dropped.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '@vx-foundation/types';

/** A file read from disk during the check: path, size and modification time. */
export type CheckedFileStamp = readonly [path: string, size: number, modified: number];

interface StoredResult { files: readonly CheckedFileStamp[]; diagnostics: readonly Diagnostic[] }
interface Store { readonly file: string; readonly header: string; readonly results: Map<string, StoredResult>; readonly used: Set<string>; dirty: boolean; flushedAt: number }

const FORMAT = 1;
const MAX_RESULTS = 4000;
const FLUSH_INTERVAL_MS = 2000;
const LOCKFILES = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'];
const stores = new Map<string, Store>();
let exitHookInstalled = false;

function enabled(): boolean {
  return process.env['VX_TYPECHECK_CACHE'] !== '0';
}

function stamp(path: string): CheckedFileStamp | undefined {
  try {
    const stats = statSync(path);
    return stats.isFile() ? [path, stats.size, stats.mtimeMs] : undefined;
  } catch {
    return undefined;
  }
}

function lockfileStamp(rootDir: string): string {
  let directory = resolve(rootDir);
  for (;;) {
    for (const name of LOCKFILES) {
      const found = stamp(join(directory, name));
      if (found) return `${found[0]}:${found[1]}:${found[2]}`;
    }
    const parent = dirname(directory);
    if (parent === directory) return '';
    directory = parent;
  }
}

function open(rootDir: string): Store {
  const root = resolve(rootDir);
  const existing = stores.get(root);
  if (existing) return existing;
  const file = join(root, '.vx', 'cache', 'typecheck.json');
  const header = JSON.stringify({ format: FORMAT, typescript: ts.version, lockfile: lockfileStamp(root) });
  const store: Store = { file, header, results: new Map(), used: new Set(), dirty: false, flushedAt: Date.now() };
  try {
    if (existsSync(file)) {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as { header?: unknown; results?: Record<string, StoredResult> };
      if (saved.header === header && saved.results) for (const [key, result] of Object.entries(saved.results)) store.results.set(key, result);
    }
  } catch {
    // An unreadable cache is the same as no cache.
  }
  stores.set(root, store);
  if (!exitHookInstalled) {
    exitHookInstalled = true;
    process.once('exit', () => flushTypeCheckResults(true));
  }
  return store;
}

/** The key of a result: a digest of everything the check reads from memory. */
export function typeCheckResultKey(material: string): string {
  return createHash('sha256').update(material).digest('hex');
}

/** The stored diagnostics for `key`, if every file the check read from disk is unchanged. */
export function readTypeCheckResult(rootDir: string, key: string): readonly Diagnostic[] | undefined {
  if (!enabled()) return undefined;
  const store = open(rootDir);
  const result = store.results.get(key);
  if (!result) return undefined;
  for (const [path, size, modified] of result.files) {
    const current = stamp(path);
    if (!current || current[1] !== size || current[2] !== modified) {
      store.results.delete(key);
      store.dirty = true;
      return undefined;
    }
  }
  store.used.add(key);
  return result.diagnostics;
}

/** Stores the diagnostics of a finished check together with the files it read from disk. */
export function writeTypeCheckResult(rootDir: string, key: string, files: readonly string[], diagnostics: readonly Diagnostic[]): void {
  if (!enabled()) return;
  const stamps: CheckedFileStamp[] = [];
  for (const path of files) {
    const current = stamp(path);
    // A file that cannot be read now cannot be compared later: the result is not kept.
    if (!current) return;
    stamps.push(current);
  }
  const store = open(rootDir);
  store.results.set(key, { files: stamps, diagnostics });
  store.used.add(key);
  store.dirty = true;
  if (Date.now() - store.flushedAt >= FLUSH_INTERVAL_MS) flush(store);
}

function flush(store: Store): void {
  if (!store.dirty) return;
  store.dirty = false;
  store.flushedAt = Date.now();
  // Results of scripts that no longer exist would pile up; past the limit only the ones used by this process stay.
  const keep = store.results.size > MAX_RESULTS ? [...store.results].filter(([key]) => store.used.has(key)) : [...store.results];
  try {
    mkdirSync(dirname(store.file), { recursive: true });
    const temporary = `${store.file}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify({ header: store.header, results: Object.fromEntries(keep) }));
    renameSync(temporary, store.file);
  } catch {
    // The cache is an optimisation: a folder that cannot be written only means the next run checks again.
  }
}

/** Writes pending results to disk. Runs by itself when the process ends. */
export function flushTypeCheckResults(force = false): void {
  for (const store of stores.values()) if (force || Date.now() - store.flushedAt >= FLUSH_INTERVAL_MS) flush(store);
}

/** Forgets the results held in memory; the ones on disk are read again when needed. */
export function clearTypeCheckResults(): void {
  flushTypeCheckResults(true);
  stores.clear();
}
