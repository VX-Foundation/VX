import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync, statSync, watch, type FSWatcher, type Stats } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type { DesignSystemProviderResult, DesignSystemProviderSessionOptions } from './types.js';
import { DesignSystemProviderSession } from './session.js';
import { MAX_PROVIDER_INPUT_BYTES } from './common.js';

export interface DesignSystemFileWatchOptions extends DesignSystemProviderSessionOptions {
  root: string;
  path: string;
  import(source: string): DesignSystemProviderResult | Promise<DesignSystemProviderResult>;
  debounceMs?: number;
}

export interface DesignSystemFileWatcher {
  readonly session: DesignSystemProviderSession;
  reload(): Promise<void>;
  close(): void;
}

export async function watchDesignSystemFile(options: DesignSystemFileWatchOptions): Promise<DesignSystemFileWatcher> {
  const root = canonicalDirectory(options.root);
  const target = safeFile(root, options.path);
  const debounceMs = bounded(options.debounceMs ?? 75, 10, 2_000, 'VX design-system hot-reload debounce');
  const session = new DesignSystemProviderSession(options);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher | undefined;

  let closed = false;
  let previousSource = '';
  let generation = 0;

  const reload = async (): Promise<void> => {
    if (closed) return;
    const requestedGeneration = ++generation;
    try {
      const source = readBoundedVerified(root, target);
      previousSource = source;
      const imported = await options.import(source);
      // A later source event won while this import was in flight. Never publish or
      // report the older generation after a newer generation has begun.
      if (closed || requestedGeneration !== generation) return;
      await session.publish(imported);
    } catch (cause) {
      if (!closed && requestedGeneration === generation) await session.fail(cause);
    }
  };
  const schedule = (): void => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void reload(); }, debounceMs);
  };

  await reload();
  // eslint-disable-next-line prefer-const
  watcher = watch(dirname(target), { persistent: false }, (_event: string, filename: string | Uint8Array | null) => {
    if (filename && resolve(dirname(target), filename.toString()) !== target) return;
    schedule();
  });
  const poller = setInterval(() => {
    if (closed) return;
    try {
      const source = readBoundedVerified(root, target);
      if (source === previousSource) return;
      previousSource = source;
      schedule();
    } catch {
      schedule();
    }
  }, Math.max(20, debounceMs));
  poller.unref?.();
  return Object.freeze({
    session,
    reload,
    close() {
      if (closed) return;
      closed = true;
      generation += 1;
      if (timer) clearTimeout(timer);
      watcher?.close();
      if (poller) clearInterval(poller);
      session.close();
    }
  });
}

function readBoundedVerified(root: string, path: string): string {
  const before = lstatSync(path);
  if (before.isSymbolicLink() || !before.isFile()) throw new Error('VX design-system hot-reload source must remain a regular non-symlink file.');
  const realBefore = realpathSync(path);
  assertWithin(realBefore, root);
  if (realBefore !== path) throw new Error('VX design-system hot-reload source cannot traverse symlinks.');

  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | noFollowFlag());
    const opened = fstatSync(fd);
    if (!opened.isFile()) throw new Error('VX design-system hot-reload source must remain a regular file.');
    if (opened.size > MAX_PROVIDER_INPUT_BYTES) throw new Error(`VX design-system provider input exceeds ${MAX_PROVIDER_INPUT_BYTES} bytes.`);
    assertPathMatchesFd(root, path, opened, 'opened');
    const source = readFileSync(fd, 'utf8');
    if (Buffer.byteLength(source, 'utf8') > MAX_PROVIDER_INPUT_BYTES) throw new Error(`VX design-system provider input exceeds ${MAX_PROVIDER_INPUT_BYTES} bytes.`);
    assertPathMatchesFd(root, path, opened, 'read');
    return source;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function assertPathMatchesFd(root: string, path: string, opened: Stats, phase: string): void {
  const real = realpathSync(path);
  assertWithin(real, root);
  if (real !== path) throw new Error(`VX design-system hot-reload source path changed while being ${phase}.`);
  if (!sameFileIdentity(opened, statSync(real))) throw new Error(`VX design-system hot-reload source changed while being ${phase}.`);
}

function safeFile(root: string, relative: string): string {
  if (typeof relative !== 'string' || !relative || relative.length > 4096 || relative.includes('\\') || relative.startsWith('/') || relative.split('/').includes('..') || /[\0\r\n]/u.test(relative)) throw new TypeError('VX design-system hot-reload path must be a safe project-relative path.');
  const target = resolve(root, relative); assertWithin(target, root);
  const real = realpathSync(target); assertWithin(real, root);
  if (lstatSync(target).isSymbolicLink() || real !== target) throw new Error('VX design-system hot-reload source cannot traverse symlinks.');
  return real;
}
function canonicalDirectory(path: string): string { const value = realpathSync(resolve(path)); if (!lstatSync(value).isDirectory()) throw new TypeError('VX design-system hot-reload root must be a directory.'); return value; }
function assertWithin(path: string, root: string): void { if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error('VX design-system hot-reload path escapes project root.'); }
function bounded(value: number, min: number, max: number, label: string): number { if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError(`${label} must be between ${min} and ${max}.`); return value; }
function noFollowFlag(): number { return typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0; }
function sameFileIdentity(left: Stats, right: Stats): boolean { return left.ino === right.ino && left.size === right.size; }
