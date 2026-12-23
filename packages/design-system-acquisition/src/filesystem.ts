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

export function readVerifiedCacheFile(root: string, relative: string, maxBytes: number): string | undefined {
  const canonicalRoot = realpathSync(resolve(root));
  const target = resolve(canonicalRoot, relative);
  within(target, canonicalRoot);
  try {
    const before = lstatSync(target);
    if (before.isSymbolicLink() || !before.isFile()) return undefined;
    const realBefore = realpathSync(target);
    if (realBefore !== target) return undefined;
    within(realBefore, canonicalRoot);
    let fd: number | undefined;
    try {
      fd = openSync(target, constants.O_RDONLY | noFollowFlag());
      const opened = fstatSync(fd);
      if (!opened.isFile() || opened.size > maxBytes) return undefined;
      const realAfterOpen = realpathSync(target);
      if (realAfterOpen !== target) return undefined;
      within(realAfterOpen, canonicalRoot);
      if (!sameFileIdentity(opened, statSync(realAfterOpen))) return undefined;
      const source = readFileSync(fd, 'utf8');
      if (Buffer.byteLength(source, 'utf8') > maxBytes) return undefined;
      const realAfterRead = realpathSync(target);
      if (realAfterRead !== target) return undefined;
      within(realAfterRead, canonicalRoot);
      if (!sameFileIdentity(opened, statSync(realAfterRead))) return undefined;
      return source;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  } catch (error) {
    if (isErrno(error, 'ENOENT') || isErrno(error, 'ELOOP')) return undefined;
    throw error;
  }
}

export function writeCacheFileAtomic(root: string, relative: string, source: string, maxBytes: number): void {
  const canonicalRoot = realpathSync(resolve(root));
  const target = resolve(canonicalRoot, relative);
  within(target, canonicalRoot);
  if (Buffer.byteLength(source, 'utf8') > maxBytes) throw new Error(`VX remote design-system cache entry exceeds ${maxBytes} bytes.`);
  const parent = dirname(target);
  ensureDir(canonicalRoot, parent);
  assertStableDirectory(parent, canonicalRoot);
  if (existsSync(target)) {
    const current = lstatSync(target);
    if (current.isSymbolicLink() || !current.isFile()) throw new Error('VX remote cache target must be a regular non-symlink file.');
    const real = realpathSync(target);
    if (real !== target) throw new Error('VX remote cache target cannot traverse symlinks.');
    within(real, canonicalRoot);
  }
  const temp = resolve(parent, `.${target.slice(parent.length + 1)}.${process.pid}.${randomBytes(12).toString('hex')}.tmp`);
  within(temp, parent);
  let fd: number | undefined;
  try {
    fd = openSync(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollowFlag(), 0o600);
    if (!fstatSync(fd).isFile()) throw new Error('VX remote cache temporary target must be a regular file.');
    writeFileSync(fd, source, { encoding: 'utf8' });
    fsyncSync(fd);
    closeSync(fd); fd = undefined;
    assertStableDirectory(parent, canonicalRoot);
    renameSync(temp, target);
    assertStableDirectory(parent, canonicalRoot);
    const committed = readVerifiedCacheFile(canonicalRoot, target.slice(canonicalRoot.length + 1), maxBytes);
    if (committed !== source) throw new Error('VX remote cache atomic commit verification failed.');
    fsyncDirectory(parent);
  } catch (error) {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* ignore */ } }
    try { if (existsSync(temp)) unlinkSync(temp); } catch { /* ignore */ }
    throw error;
  }
}

function ensureDir(root: string, target: string): void {
  within(target, root);
  const rel = target === root ? '' : target.slice(root.length + 1);
  let cur = root;
  for (const part of rel.split(sep).filter(Boolean)) {
    cur = resolve(cur, part);
    if (existsSync(cur)) {
      const st = lstatSync(cur);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('VX remote cache cannot traverse symlink/non-directory ancestors.');
      if (realpathSync(cur) !== cur) throw new Error('VX remote cache directory path changed during verification.');
    } else {
      mkdirSync(cur, { mode: 0o700 });
      const st = lstatSync(cur);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('VX remote cache directory creation was not stable.');
    }
  }
}

function assertStableDirectory(path: string, root: string): void {
  const st = lstatSync(path);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('VX remote cache parent directory is not stable.');
  const real = realpathSync(path);
  within(real, root);
  if (real !== path) throw new Error('VX remote cache parent directory changed during verification.');
}

function sameFileIdentity(left: Stats, right: Stats): boolean {
  const devMatch = process.platform === 'win32' ? (left.dev === right.dev || left.dev === 0 || right.dev === 0) : (left.dev === right.dev);
  return devMatch && left.ino === right.ino && left.size === right.size && left.mode === right.mode && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
}
function noFollowFlag(): number { return typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0; }
function within(path: string, root: string): void { if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error('VX remote cache escapes project root.'); }
function isErrno(error: unknown, code: string): boolean { return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === code; }
function fsyncDirectory(path: string): void {
  let fd: number | undefined;
  try { fd = openSync(path, constants.O_RDONLY); fsyncSync(fd); }
  catch (error) { const code = error instanceof Error && 'code' in error ? (error as NodeJS.ErrnoException).code : undefined; if (!code || !['EINVAL','ENOTSUP','EPERM','EISDIR','EBADF'].includes(code)) throw error; }
  finally { if (fd !== undefined) try { closeSync(fd); } catch { /* ignore */ } }
}
