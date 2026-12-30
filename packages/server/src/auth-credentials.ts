import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual
} from 'node:crypto';
import { resolveRequestPrincipal } from './authorization.js';
import {
  normalizeSecret,
  verifyJwt,
  type JwtClaims,
  type VerifyJwtOptions
} from './auth.js';
import { CookieJar } from './cookies.js';
import { defineGuard, type ServerGuard } from './guards.js';
import { forbiddenProblem, unauthorizedProblem } from './problem.js';
import type { Awaitable, ServerPrincipal, ServerRequestContext } from './types.js';

export interface PasswordHashOptions {
  readonly cost?: number;
  readonly blockSize?: number;
  readonly parallelization?: number;
  readonly keyLength?: number;
}

export async function hashPassword(password: string, options: PasswordHashOptions = {}): Promise<string> {
  if (!password || password.length > 1024) {
    throw new TypeError('Password must be a non-empty string of at most 1024 characters.');
  }
  const N = options.cost ?? 16384;
  const r = options.blockSize ?? 8;
  const p = options.parallelization ?? 1;
  const keyLen = options.keyLength ?? 64;
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, keyLen, { N, r, p });
  return `$vx-scrypt$v=1$n=${N},r=${r},p=${p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  if (!password || password.length > 1024 || typeof encodedHash !== 'string') return false;
  const parts = encodedHash.split('$');
  if (parts.length !== 6 || parts[1] !== 'vx-scrypt' || parts[2] !== 'v=1') return false;
  const paramStr = parts[3]!;
  const saltB64 = parts[4]!;
  const hashB64 = parts[5]!;

  const paramMatch = /^n=(\d+),r=(\d+),p=(\d+)$/.exec(paramStr);
  if (!paramMatch) return false;
  const N = Number(paramMatch[1]);
  const r = Number(paramMatch[2]);
  const p = Number(paramMatch[3]);
  if (!Number.isSafeInteger(N) || N < 1024 || N > 1048576) return false;

  try {
    const salt = Buffer.from(saltB64, 'base64url');
    const expected = Buffer.from(hashB64, 'base64url');
    const actual = await scryptAsync(password, salt, expected.byteLength, { N, r, p });
    return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export interface BearerAuthGuardOptions extends VerifyJwtOptions {
  readonly id?: string;
  readonly cookieName?: string;
  readonly mapPrincipal?: (claims: JwtClaims, context: ServerRequestContext) => Awaitable<ServerPrincipal>;
}

export function createBearerAuthGuard(options: BearerAuthGuardOptions): ServerGuard {
  return defineGuard({
    id: options.id ?? 'vx.auth.bearer',
    async canActivate({ context }) {
      const authHeader = context.request.headers.get('authorization') ?? '';
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      let rawToken = match?.[1]?.trim();
      if (!rawToken && options.cookieName) {
        const cookies = new CookieJar(context.request.headers.get('cookie'));
        rawToken = cookies.get(options.cookieName)?.trim();
      }
      if (!rawToken) {
        throw unauthorizedProblem('Missing or invalid Authorization Bearer header.', 'VX_BEARER_MISSING');
      }
      const claims = await verifyJwt(rawToken, options);
      const principal: ServerPrincipal = options.mapPrincipal
        ? await options.mapPrincipal(claims, context)
        : Object.freeze({
            id: typeof claims.sub === 'string' && claims.sub ? claims.sub : 'jwt-subject',
            ...(Array.isArray(claims.roles) ? { roles: Object.freeze([...claims.roles]) } : {}),
            ...(Array.isArray(claims.permissions) ? { permissions: Object.freeze([...claims.permissions]) } : {}),
            claims
          });
      context.locals['principal'] = principal;
      context.locals['user'] = claims;
      context.locals['jwtClaims'] = claims;
      if (context.session) {
        context.session.principal = principal;
      }
      return true;
    }
  });
}

export interface GenerateApiKeyOptions {
  /** Identifiable prefix for secret scanning and environment separation. Defaults to `'vx_live'`. */
  readonly prefix?: string;
  /** Optional explicit public key identifier. Defaults to 8 random base64url characters. */
  readonly keyId?: string;
  /** Entropy byte length for the secret portion. Defaults to 24 bytes (192 bits). */
  readonly secretBytes?: number;
}

export interface GeneratedApiKey {
  /** Full plaintext API key (`<prefix>_<keyId>_<secret>`). Must only be shown once to the caller. */
  readonly key: string;
  /** Public identifier embedded in the key for fast indexed lookup or audit logging. */
  readonly keyId: string;
  /** Environment/type prefix (e.g. `'vx_live'` or `'vx_test'`). */
  readonly prefix: string;
  /** Hex-encoded SHA-256 hash of the full key for persistence in any database or ORM. */
  readonly hash: string;
}

export interface ParsedApiKey {
  readonly prefix: string;
  readonly keyId: string;
  readonly secret: string;
}

export interface HashedApiKeyRecord {
  readonly id: string;
  /** Hex-encoded SHA-256 hash produced by `hashApiKey(rawKey)`. */
  readonly keyHash: string;
  /** Optional public `keyId` for constant-lookup matching before hash verification. */
  readonly keyId?: string;
  readonly scopes?: readonly string[];
  readonly roles?: readonly string[];
  readonly tenantId?: string;
  readonly expiresAt?: number;
  readonly revokedAt?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export function generateApiKey(options: GenerateApiKeyOptions = {}): GeneratedApiKey {
  const prefix = cleanApiKeyPrefix((options.prefix ?? 'vx_live').trim());
  if (!/^[A-Za-z0-9_]{2,32}$/.test(prefix)) {
    throw new TypeError(`Invalid API key prefix '${options.prefix}'.`);
  }
  const keyId = options.keyId?.trim() || randomBytes(6).toString('hex');
  if (!/^[A-Za-z0-9-]{4,64}$/.test(keyId)) {
    throw new TypeError(`Invalid API key identifier '${keyId}' (must not contain underscores).`);
  }
  const secretByteLength = options.secretBytes ?? 24;
  if (!Number.isSafeInteger(secretByteLength) || secretByteLength < 16 || secretByteLength > 128) {
    throw new TypeError('API key secretBytes must be between 16 and 128.');
  }
  const secret = randomBytes(secretByteLength).toString('base64url').replace(/_/g, 'x');
  const key = `${prefix}_${keyId}_${secret}`;
  const hash = hashApiKey(key);
  return Object.freeze({ key, keyId, prefix, hash });
}

export function parseApiKey(rawKey: string): ParsedApiKey | undefined {
  const trimmed = rawKey.trim();
  const lastUnderscore = trimmed.lastIndexOf('_');
  if (lastUnderscore <= 0) return undefined;
  const beforeSecret = trimmed.slice(0, lastUnderscore);
  const secret = trimmed.slice(lastUnderscore + 1);
  const secondLastUnderscore = beforeSecret.lastIndexOf('_');
  if (secondLastUnderscore <= 0) return undefined;
  const prefix = beforeSecret.slice(0, secondLastUnderscore);
  const keyId = beforeSecret.slice(secondLastUnderscore + 1);
  if (!prefix || !keyId || secret.length < 16) return undefined;
  return Object.freeze({ prefix, keyId, secret });
}

export function hashApiKey(rawKey: string): string {
  return createHash('sha256').update(rawKey.trim(), 'utf8').digest('hex');
}

export function verifyApiKeyHash(rawKey: string, expectedSha256Hex: string): boolean {
  if (!rawKey || !/^[0-9a-f]{64}$/i.test(expectedSha256Hex)) return false;
  const actual = createHash('sha256').update(rawKey.trim(), 'utf8').digest();
  const expected = Buffer.from(expectedSha256Hex, 'hex');
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
}

export interface ApiKeyGuardOptions {
  readonly id?: string;
  readonly headerName?: string;
  /** Optional prefix constraint (e.g. `'vx_live'`); keys without this prefix are rejected early. */
  readonly requiredPrefix?: string;
  /** Plaintext static keys (useful for internal service-to-service keys from environment variables). */
  readonly keys?: readonly string[];
  /** Hashed API key records or SHA-256 hex digests (zero plaintext keys in memory or storage). */
  readonly hashedKeys?: readonly (string | HashedApiKeyRecord)[];
  /** Required granular scopes/permissions (`permissions` on the resolved `ServerPrincipal`). */
  readonly requiredScopes?: readonly string[];
  readonly scopeMode?: 'all' | 'any';
  /** Database/ORM-agnostic verifier callback receiving the raw key, its SHA-256 hash, and parsed prefix/keyId metadata. */
  readonly verify?: (
    key: string,
    context: ServerRequestContext,
    meta: { readonly hash: string; readonly parsed?: ParsedApiKey }
  ) => Awaitable<boolean | ServerPrincipal | HashedApiKeyRecord | undefined>;
  readonly now?: () => number;
}

export function createApiKeyGuard(options: ApiKeyGuardOptions): ServerGuard {
  const headerName = (options.headerName ?? 'x-api-key').toLowerCase();
  const keyBuffers = (options.keys ?? []).map((key) => Buffer.from(key, 'utf8'));
  const scopeMode = options.scopeMode ?? 'all';

  return defineGuard({
    id: options.id ?? 'vx.auth.api-key',
    async canActivate({ context }) {
      const candidate = context.request.headers.get(headerName)?.trim();
      if (!candidate) {
        throw unauthorizedProblem(`Missing required '${headerName}' API key header.`, 'VX_API_KEY_MISSING');
      }

      const parsed = parseApiKey(candidate);
      if (options.requiredPrefix && parsed?.prefix !== options.requiredPrefix) {
        throw forbiddenProblem(`API key must use the '${options.requiredPrefix}' prefix.`, 'VX_API_KEY_PREFIX');
      }

      const candidateHash = hashApiKey(candidate);
      const nowMs = options.now?.() ?? Date.now();
      let resolvedPrincipal: ServerPrincipal | undefined;

      if (options.verify) {
        const verified = await options.verify(candidate, context, {
          hash: candidateHash,
          ...(parsed ? { parsed } : {})
        });
        if (!verified) throw forbiddenProblem('Invalid API key.', 'VX_API_KEY_INVALID');
        if (typeof verified === 'object') {
          if ('keyHash' in verified) {
            if (verified.revokedAt !== undefined) {
              throw forbiddenProblem('API key has been revoked.', 'VX_API_KEY_REVOKED');
            }
            if (verified.expiresAt !== undefined && nowMs >= verified.expiresAt) {
              throw forbiddenProblem('API key has expired.', 'VX_API_KEY_EXPIRED');
            }
            if (!verifyApiKeyHash(candidate, verified.keyHash)) {
              throw forbiddenProblem('Invalid API key.', 'VX_API_KEY_INVALID');
            }
            resolvedPrincipal = recordToPrincipal(verified, parsed);
          } else {
            resolvedPrincipal = verified;
          }
        }
      } else if (options.hashedKeys?.length) {
        let matchedRecord: HashedApiKeyRecord | undefined;
        let matchedSimple = false;
        for (const entry of options.hashedKeys) {
          if (typeof entry === 'string') {
            if (verifyApiKeyHash(candidate, entry)) {
              matchedSimple = true;
              break;
            }
          } else {
            if (entry.keyId && parsed?.keyId && entry.keyId !== parsed.keyId) continue;
            if (verifyApiKeyHash(candidate, entry.keyHash)) {
              matchedRecord = entry;
              break;
            }
          }
        }
        if (!matchedRecord && !matchedSimple) {
          throw forbiddenProblem('Invalid API key.', 'VX_API_KEY_INVALID');
        }
        if (matchedRecord) {
          if (matchedRecord.revokedAt !== undefined) {
            throw forbiddenProblem('API key has been revoked.', 'VX_API_KEY_REVOKED');
          }
          if (matchedRecord.expiresAt !== undefined && nowMs >= matchedRecord.expiresAt) {
            throw forbiddenProblem('API key has expired.', 'VX_API_KEY_EXPIRED');
          }
          resolvedPrincipal = recordToPrincipal(matchedRecord, parsed);
        } else {
          resolvedPrincipal = Object.freeze({
            id: parsed?.keyId ?? 'api-key',
            ...(parsed ? { claims: Object.freeze({ keyId: parsed.keyId, prefix: parsed.prefix }) } : {})
          });
        }
      } else {
        const candidateBuf = Buffer.from(candidate, 'utf8');
        const matched = keyBuffers.some(
          (expected) => expected.byteLength === candidateBuf.byteLength && timingSafeEqual(expected, candidateBuf)
        );
        if (!matched) {
          throw forbiddenProblem('Invalid API key.', 'VX_API_KEY_INVALID');
        }
      }

      if (options.requiredScopes?.length) {
        const granted = new Set(resolvedPrincipal?.permissions ?? []);
        const allowed = scopeMode === 'all'
          ? options.requiredScopes.every((scope) => granted.has(scope))
          : options.requiredScopes.some((scope) => granted.has(scope));
        if (!allowed) {
          throw forbiddenProblem(
            `API key lacks required scopes (${scopeMode}): ${options.requiredScopes.join(', ')}.`,
            'VX_API_KEY_INSUFFICIENT_SCOPE'
          );
        }
      }

      if (resolvedPrincipal) {
        context.locals['principal'] = resolvedPrincipal;
        if (context.session) {
          context.session.principal = resolvedPrincipal;
        }
      }
      return true;
    }
  });
}

function recordToPrincipal(record: HashedApiKeyRecord, parsed: ParsedApiKey | undefined): ServerPrincipal {
  return Object.freeze({
    id: record.id,
    ...(record.roles?.length ? { roles: Object.freeze([...record.roles]) } : {}),
    ...(record.scopes?.length ? { permissions: Object.freeze([...record.scopes]) } : {}),
    claims: Object.freeze({
      ...(record.metadata ?? {}),
      ...(record.keyId ?? parsed?.keyId ? { keyId: record.keyId ?? parsed?.keyId } : {}),
      ...(record.tenantId ? { tenantId: record.tenantId } : {})
    })
  });
}

export function createRolesGuard(roles: readonly string[], mode: 'all' | 'any' = 'all'): ServerGuard {
  return defineGuard({
    id: `vx.auth.roles.${roles.join('_') || 'none'}`,
    canActivate({ context }) {
      const principal = resolveRequestPrincipal(context);
      if (!principal) {
        throw unauthorizedProblem('Authentication is required.', 'VX_UNAUTHORIZED');
      }
      const granted = new Set(principal.roles ?? []);
      const allowed = mode === 'all'
        ? roles.every((role) => granted.has(role))
        : roles.some((role) => granted.has(role));
      if (!allowed) {
        throw forbiddenProblem(`Insufficient role permissions. Required (${mode}): ${roles.join(', ')}.`, 'VX_FORBIDDEN_ROLE');
      }
      return true;
    }
  });
}

export interface VerifyWebhookSignatureOptions {
  readonly payload: string | Uint8Array;
  readonly signatureHeader: string | null | undefined;
  readonly secret: string | Uint8Array;
  readonly timestampHeader?: string | null | undefined;
  readonly toleranceSeconds?: number;
  readonly now?: () => number;
}

export function verifyWebhookSignature(options: VerifyWebhookSignatureOptions): boolean {
  if (!options.signatureHeader) return false;
  const secretBytes = normalizeSecret(options.secret);
  const rawSig = options.signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[0-9a-f]{64}$/i.test(rawSig)) return false;

  if (options.timestampHeader !== undefined) {
    const ts = Number(options.timestampHeader);
    const nowSec = Math.floor((options.now?.() ?? Date.now()) / 1000);
    const tolerance = options.toleranceSeconds ?? 300;
    if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > tolerance) return false;
  }

  const mac = createHmac('sha256', secretBytes);
  if (options.timestampHeader) {
    mac.update(`${options.timestampHeader}.`);
  }
  mac.update(options.payload);
  const expected = mac.digest();
  const actual = Buffer.from(rawSig, 'hex');
  return expected.byteLength === actual.byteLength && timingSafeEqual(expected, actual);
}

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLen: number,
  options: { N: number; r: number; p: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, keyLen, { N: options.N, r: options.r, p: options.p, maxmem: 128 * options.N * options.r * 2 }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Removes the underscores at the start and at the end of a prefix, and every run of two or more of
 * them: a single underscore between two other characters is the only one kept. It reads the text once.
 */
function cleanApiKeyPrefix(value: string): string {
  let result = '';
  let index = 0;
  while (index < value.length) {
    if (value[index] !== '_') {
      result += value[index];
      index += 1;
      continue;
    }
    let end = index;
    while (end < value.length && value[end] === '_') end += 1;
    if (end - index === 1 && index > 0 && end < value.length) result += '_';
    index = end;
  }
  return result;
}
