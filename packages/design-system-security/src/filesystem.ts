import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import type { Stats } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';

export interface VerifiedProjectFile {
  readonly path: string;
  readonly source: string;
}

export interface VerifiedProjectBytes {
  readonly path: string;
  readonly bytes: Buffer;
}

export function readVerifiedProjectFile(
  root: string,
  relative: string,
  maxBytes: number,
  label: string,
  required = true
): VerifiedProjectFile | undefined {
  const result = readVerifiedProjectBytes(root, relative, maxBytes, label, required);
  if (!result) return undefined;
  return Object.freeze({ path: result.path, source: result.bytes.toString('utf8') });
}

export function readVerifiedProjectBytes(
  root: string,
  relative: string,
  maxBytes: number,
  label: string,
  required = true
): VerifiedProjectBytes | undefined {
  const canonicalRoot = realpathSync(resolve(root));
  const target = resolve(canonicalRoot, relative);
  assertWithin(target, canonicalRoot, label);
  return readVerifiedBytesWithin(canonicalRoot, target, maxBytes, label, required);
}

export function readVerifiedBytesWithin(
  boundaryRoot: string,
  targetInput: string,
  maxBytes: number,
  label: string,
  required = true
): VerifiedProjectBytes | undefined {
  const canonicalRoot = realpathSync(resolve(boundaryRoot));
  const target = resolve(targetInput);
  assertWithin(target, canonicalRoot, label);

  try {
    const before = lstatSync(target);
    if (before.isSymbolicLink() || !before.isFile()) throw new Error(`${label} must be a regular non-symlink file.`);
    const realBefore = realpathSync(target);
    assertWithin(realBefore, canonicalRoot, label);
    if (realBefore !== target) throw new Error(`${label} cannot traverse symlinks.`);

    let fd: number | undefined;
    try {
      fd = openSync(target, readNoFollowFlags());
      const opened = fstatSync(fd);
      if (!opened.isFile()) throw new Error(`${label} must be a regular file.`);
      if (opened.size > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes.`);

      const realAfterOpen = realpathSync(target);
      assertWithin(realAfterOpen, canonicalRoot, label);
      if (realAfterOpen !== target) throw new Error(`${label} path changed during verification.`);
      const pathAfterOpen = statSync(realAfterOpen);
      if (!sameFileIdentity(opened, pathAfterOpen)) throw new Error(`${label} changed during verification.`);

      const bytes = readFileSync(fd);
      if (bytes.byteLength > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes.`);

      const realAfterRead = realpathSync(target);
      assertWithin(realAfterRead, canonicalRoot, label);
      if (realAfterRead !== target) throw new Error(`${label} path changed while being read.`);
      const pathAfterRead = statSync(realAfterRead);
      if (!sameFileIdentity(opened, pathAfterRead)) throw new Error(`${label} changed while being read.`);

      return Object.freeze({ path: target, bytes: Buffer.from(bytes) });
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  } catch (error) {
    if (!required && isErrno(error, 'ENOENT')) return undefined;
    throw error;
  }
}

export function writeProjectFileAtomic(
  root: string,
  relative: string,
  source: string,
  maxBytes: number,
  label: string
): string {
  const canonicalRoot = realpathSync(resolve(root));
  const target = resolve(canonicalRoot, relative);
  assertWithin(target, canonicalRoot, label);
  if (Buffer.byteLength(source, 'utf8') > maxBytes) throw new Error(`${label} exceeds ${maxBytes} bytes.`);

  const parent = dirname(target);
  ensureSafeDirectory(canonicalRoot, parent, label);
  assertStableDirectory(parent, canonicalRoot, label);

  if (existsSync(target)) {
    const existing = lstatSync(target);
    if (existing.isSymbolicLink() || !existing.isFile()) throw new Error(`${label} target must be a regular non-symlink file.`);
    const real = realpathSync(target);
    assertWithin(real, canonicalRoot, label);
    if (real !== target) throw new Error(`${label} target cannot traverse symlinks.`);
  }

  const temp = resolve(parent, `.${target.slice(parent.length + 1)}.${process.pid}.${randomBytes(12).toString('hex')}.tmp`);
  assertWithin(temp, parent, label);
  let fd: number | undefined;
  try {
    fd = openSync(temp, writeExclusiveNoFollowFlags(), 0o600);
    const opened = fstatSync(fd);
    if (!opened.isFile()) throw new Error(`${label} temporary target must be a regular file.`);
    writeFileSync(fd, source, { encoding: 'utf8' });
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;

    assertStableDirectory(parent, canonicalRoot, label);
    renameSync(temp, target);
    assertStableDirectory(parent, canonicalRoot, label);

    const committed = readVerifiedProjectFile(canonicalRoot, target.slice(canonicalRoot.length + 1), maxBytes, label, true);
    if (!committed || committed.source !== source) throw new Error(`${label} atomic commit verification failed.`);
    fsyncDirectory(parent);
    return target;
  } catch (error) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    try { if (existsSync(temp)) unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

export function ensureSafeDirectory(root: string, target: string, label: string): void {
  assertWithin(target, root, label);
  const relative = target === root ? '' : target.slice(root.length + 1);
  let current = root;
  for (const part of relative.split(sep).filter(Boolean)) {
    current = resolve(current, part);
    if (existsSync(current)) {
      const stats = lstatSync(current);
      if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`${label} path cannot traverse symlink/non-directory ancestors.`);
      const real = realpathSync(current);
      if (real !== current) throw new Error(`${label} directory path changed during verification.`);
    } else {
      mkdirSync(current, { mode: 0o700 });
      const created = lstatSync(current);
      if (created.isSymbolicLink() || !created.isDirectory()) throw new Error(`${label} directory creation was not stable.`);
    }
  }
}

function assertStableDirectory(path: string, root: string, label: string): void {
  const stats = lstatSync(path);
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`${label} parent directory is not a regular directory.`);
  const real = realpathSync(path);
  assertWithin(real, root, label);
  if (real !== path) throw new Error(`${label} parent directory changed during verification.`);
}

function readNoFollowFlags(): number {
  return constants.O_RDONLY | noFollowFlag();
}

function writeExclusiveNoFollowFlags(): number {
  return constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollowFlag();
}

function noFollowFlag(): number {
  return typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0;
}

function sameFileIdentity(left: Stats, right: Stats): boolean {
  const devMatch = process.platform === 'win32' ? (left.dev === right.dev || left.dev === 0 || right.dev === 0) : (left.dev === right.dev);
  if (!devMatch || left.ino !== right.ino) return false;
  return left.size === right.size && left.mode === right.mode && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
}

function assertWithin(path: string, root: string, label: string): void {
  if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error(`${label} escapes project root.`);
}

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === code;
}

function fsyncDirectory(path: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY);
    fsyncSync(fd);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? (error as NodeJS.ErrnoException).code : undefined;
    if (!code || !['EINVAL', 'ENOTSUP', 'EPERM', 'EISDIR', 'EBADF'].includes(code)) throw error;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}
