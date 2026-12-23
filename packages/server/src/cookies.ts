import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F]/;

export type SameSite = 'Strict' | 'Lax' | 'None';
export type CookiePriority = 'Low' | 'Medium' | 'High';
export type CookieSecret = string | Uint8Array | readonly (string | Uint8Array)[];

export interface CookieOptions {
  domain?: string;
  path?: string;
  expires?: Date;
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: SameSite;
  partitioned?: boolean;
  priority?: CookiePriority;
}

export class CookieJar {
  readonly #values = new Map<string, string>();
  readonly #pending: string[] = [];

  constructor(header?: string | null) {
    if (!header) return;
    for (const segment of header.split(';')) {
      const index = segment.indexOf('=');
      if (index <= 0) continue;
      const name = segment.slice(0, index).trim();
      const raw = segment.slice(index + 1).trim();
      if (!COOKIE_NAME.test(name) || this.#values.has(name)) continue;
      try { this.#values.set(name, decodeURIComponent(raw)); } catch { this.#values.set(name, raw); }
    }
  }

  get(name: string): string | undefined { return this.#values.get(name); }
  has(name: string): boolean { return this.#values.has(name); }
  entries(): IterableIterator<[string, string]> { return this.#values.entries(); }

  getSigned(name: string, secret: CookieSecret): string | undefined {
    const raw = this.#values.get(name);
    if (raw === undefined) return undefined;
    return unsignCookieValue(name, raw, secret);
  }

  set(name: string, value: string, options: CookieOptions = {}): void {
    validateCookie(name, value, options);
    this.#values.set(name, value);
    this.#pending.push(serializeCookie(name, value, options));
  }

  setSigned(name: string, value: string, secret: CookieSecret, options: CookieOptions = {}): void {
    const signed = signCookieValue(name, value, secret);
    this.set(name, signed, options);
  }

  delete(name: string, options: Omit<CookieOptions, 'expires' | 'maxAge'> = {}): void {
    this.#values.delete(name);
    this.#pending.push(serializeCookie(name, '', { ...options, expires: new Date(0), maxAge: 0 }));
  }

  apply(headers: Headers): void {
    if (this.#pending.length === 0) return;
    const flushed = this.#pending.splice(0, this.#pending.length);
    for (const value of flushed) headers.append('set-cookie', value);
  }

  pending(): readonly string[] { return Object.freeze([...this.#pending]); }
}

/**
 * Signs a cookie value with HMAC-SHA256 bound to the cookie name (`name=value`)
 * to prevent cross-cookie substitution (cookie tossing) attacks.
 */
export function signCookieValue(name: string, value: string, secret: CookieSecret): string {
  if (!COOKIE_NAME.test(name)) throw new TypeError(`Invalid cookie name '${name}'.`);
  const secrets = normalizeCookieSecrets(secret);
  const primarySecret = secrets[0]!;
  const mac = createHmac('sha256', primarySecret).update(`${name}=${value}`, 'utf8').digest('base64url');
  return `s:${value}.${mac}`;
}

/**
 * Verifies and extracts a signed cookie value bound to `name`. Supports key rotation
 * when an array of secrets is supplied.
 */
export function unsignCookieValue(name: string, signedValue: string, secret: CookieSecret): string | undefined {
  if (!signedValue.startsWith('s:')) return undefined;
  const body = signedValue.slice(2);
  const lastDot = body.lastIndexOf('.');
  if (lastDot < 0) return undefined;
  const value = body.slice(0, lastDot);
  const signatureB64 = body.slice(lastDot + 1);
  if (!signatureB64) return undefined;

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(signatureB64, 'base64url');
  } catch {
    return undefined;
  }
  if (actualSig.byteLength !== 32) return undefined;

  const secrets = normalizeCookieSecrets(secret);
  const signingInput = `${name}=${value}`;
  for (const keyBytes of secrets) {
    const expectedSig = createHmac('sha256', keyBytes).update(signingInput, 'utf8').digest();
    if (expectedSig.byteLength === actualSig.byteLength && timingSafeEqual(expectedSig, actualSig)) {
      return value;
    }
  }
  return undefined;
}

function normalizeCookieSecrets(secret: CookieSecret): readonly Uint8Array[] {
  const list = Array.isArray(secret) ? secret : [secret as string | Uint8Array];
  if (list.length === 0) {
    throw new TypeError('At least one cookie signing secret is required.');
  }
  return list.map((item) => {
    const bytes = typeof item === 'string' ? new TextEncoder().encode(item) : item;
    if (bytes.byteLength < 16) {
      throw new TypeError('Cookie signing secret must be at least 16 bytes.');
    }
    return bytes;
  });
}

export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  validateCookie(name, value, options);
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.partitioned) parts.push('Partitioned');
  if (options.priority) parts.push(`Priority=${options.priority}`);
  return parts.join('; ');
}

function validateCookie(name: string, value: string, options: CookieOptions): void {
  if (!COOKIE_NAME.test(name)) throw new TypeError(`Invalid cookie name '${name}'.`);
  if (CONTROL.test(value)) throw new TypeError(`Cookie '${name}' contains control characters.`);
  if (options.domain && (CONTROL.test(options.domain) || /[;,\s]/.test(options.domain))) throw new TypeError('Invalid cookie domain.');
  if (options.path && (CONTROL.test(options.path) || options.path.includes(';'))) throw new TypeError('Invalid cookie path.');
  if (options.sameSite === 'None' && !options.secure) throw new TypeError('SameSite=None cookies must be Secure.');
  if (options.partitioned && !options.secure) throw new TypeError('Partitioned cookies must be Secure.');
  if (name.startsWith('__Host-') && (!options.secure || options.domain || options.path !== '/')) {
    throw new TypeError('__Host- cookies require Secure, Path=/, and no Domain.');
  }
  if (name.startsWith('__Secure-') && !options.secure) throw new TypeError('__Secure- cookies require Secure.');
}
