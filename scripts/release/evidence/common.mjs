import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const root = process.cwd();
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export function readJson(relativePath) {
  return JSON.parse(readFileSync(resolve(root, relativePath), 'utf8'));
}
export function requireFile(relativePath, code) {
  const path = resolve(root, relativePath);
  if (!existsSync(path)) throw new Error(`${code}: missing '${relativePath}'.`);
  return path;
}
export function verifyJsonIntegrity(evidence, code) {
  if (typeof evidence.integrity !== 'string' || !/^[a-f0-9]{64}$/u.test(evidence.integrity)) throw new Error(`${code}: evidence has no valid SHA-256 integrity.`);
  const core = { ...evidence }; delete core.integrity;
  const actual = sha256(JSON.stringify(core));
  if (actual !== evidence.integrity) throw new Error(`${code}: evidence integrity does not match its content.`);
}
export function verifyReleaseBinding(evidence, code) {
  for (const field of ['sourceRevision','sourceRepository']) {
    if (!evidence[field] || evidence[field] === 'unbound') throw new Error(`${code}: evidence is not bound to ${field}.`);
  }
  if (process.env.GITHUB_SHA && evidence.sourceRevision !== process.env.GITHUB_SHA) throw new Error(`${code}: source revision differs from current release.`);
  if (process.env.GITHUB_REPOSITORY && evidence.sourceRepository !== process.env.GITHUB_REPOSITORY) throw new Error(`${code}: source repository differs from current release.`);
}
export function daysBetween(start, end) {
  const a=Date.parse(start), b=Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return NaN;
  return (b-a)/86_400_000;
}
