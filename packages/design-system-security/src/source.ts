import { readVerifiedProjectFile } from './filesystem.js';

export const MAX_DESIGN_SYSTEM_SOURCE_BYTES = 4 * 1024 * 1024;

export function readDesignSystemSource(root: string, relative: string): string {
  const safe = safeRelative(relative);
  const result = readVerifiedProjectFile(root, safe, MAX_DESIGN_SYSTEM_SOURCE_BYTES, 'VX design-system source', true);
  if (!result) throw new Error('VX design-system source is missing.');
  return result.source;
}

function safeRelative(value: string): string {
  if (typeof value !== 'string' || !value || value.length > 4096 || value.startsWith('/') || value.includes('\\') || value.split('/').includes('..') || /[\0\r\n]/u.test(value)) throw new TypeError('VX design-system source path must be a safe project-relative path.');
  return value;
}
