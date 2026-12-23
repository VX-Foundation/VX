import { createHash } from 'node:crypto';

export function designSystemSourceIntegrity(source: string | Uint8Array): string {
  return `sha512-${createHash('sha512').update(source).digest('base64')}`;
}

export function isSha512Integrity(value: string): boolean {
  return /^sha512-[A-Za-z0-9+/]{86}==$/.test(value);
}
