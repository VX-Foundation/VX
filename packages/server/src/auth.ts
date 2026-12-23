import {
  createHmac,
  createPrivateKey,
  createPublicKey,
  KeyObject,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
  type JsonWebKey as NodeJsonWebKey
} from 'node:crypto';
import { unauthorizedProblem } from './problem.js';
import type { Awaitable } from './types.js';

export * from './auth-credentials.js';

export type JwtSymmetricAlgorithm = 'HS256' | 'HS384' | 'HS512';
export type JwtAsymmetricAlgorithm = 'RS256' | 'RS384' | 'RS512' | 'ES256' | 'ES384' | 'ES512' | 'EdDSA';
export type JwtAlgorithm = JwtSymmetricAlgorithm | JwtAsymmetricAlgorithm;

export type JwtKeyInput = string | Uint8Array | KeyObject | NodeJsonWebKey;

export interface JwtClaims extends Record<string, unknown> {
  readonly sub?: string;
  readonly iss?: string;
  readonly aud?: string | readonly string[];
  readonly exp?: number;
  readonly nbf?: number;
  readonly iat?: number;
  readonly jti?: string;
  readonly roles?: readonly string[];
  readonly permissions?: readonly string[];
}

export interface SignJwtOptions {
  readonly secret: JwtKeyInput;
  readonly algorithm?: JwtAlgorithm;
  readonly expiresInSeconds?: number;
  readonly notBeforeSeconds?: number;
  readonly issuer?: string;
  readonly audience?: string | readonly string[];
  readonly subject?: string;
  readonly jwtId?: string;
  readonly keyId?: string;
  readonly now?: () => number;
}

export type JwtKeyResolver = (
  keyId?: string,
  header?: Readonly<Record<string, unknown>>
) => Awaitable<JwtKeyInput | undefined>;

export interface VerifyJwtOptions {
  readonly secret:
    | JwtKeyInput
    | Readonly<Record<string, JwtKeyInput>>
    | JwtKeyResolver;
  readonly algorithms?: readonly JwtAlgorithm[];
  readonly issuer?: string | readonly string[];
  readonly audience?: string | readonly string[];
  readonly clockToleranceSeconds?: number;
  /** Rejects tokens that carry no `exp` claim, so a leaked token cannot stay valid forever. */
  readonly requireExpiration?: boolean;
  readonly now?: () => number;
}

const HMAC_ALG_MAP: Readonly<Record<JwtSymmetricAlgorithm, string>> = Object.freeze({
  HS256: 'sha256',
  HS384: 'sha384',
  HS512: 'sha512'
});

const ASYMMETRIC_ALG_MAP: Readonly<Record<JwtAsymmetricAlgorithm, { readonly digest: string | null; readonly ecdsa?: boolean }>> = Object.freeze({
  RS256: { digest: 'RSA-SHA256' },
  RS384: { digest: 'RSA-SHA384' },
  RS512: { digest: 'RSA-SHA512' },
  ES256: { digest: 'sha256', ecdsa: true },
  ES384: { digest: 'sha384', ecdsa: true },
  ES512: { digest: 'sha512', ecdsa: true },
  EdDSA: { digest: null }
});

export function signJwt(
  payload: Record<string, unknown>,
  secretOrOptions: JwtKeyInput | SignJwtOptions,
  extraOptions: Omit<SignJwtOptions, 'secret'> = {}
): string {
  const options: SignJwtOptions =
    typeof secretOrOptions === 'object' &&
    secretOrOptions !== null &&
    !(secretOrOptions instanceof Uint8Array) &&
    !(secretOrOptions instanceof KeyObject) &&
    'secret' in secretOrOptions
      ? (secretOrOptions as SignJwtOptions)
      : { ...extraOptions, secret: secretOrOptions as JwtKeyInput };
  const alg: JwtAlgorithm = options.algorithm ?? 'HS256';
  const nowSec = Math.floor((options.now?.() ?? Date.now()) / 1000);

  const header: Record<string, unknown> = {
    alg,
    typ: 'JWT',
    ...(options.keyId ? { kid: options.keyId } : {})
  };

  const claims: Record<string, unknown> = {
    iat: nowSec,
    ...payload,
    ...(options.issuer !== undefined ? { iss: options.issuer } : {}),
    ...(options.audience !== undefined ? { aud: options.audience } : {}),
    ...(options.subject !== undefined ? { sub: options.subject } : {}),
    ...(options.jwtId !== undefined ? { jti: options.jwtId } : {}),
    ...(options.notBeforeSeconds !== undefined ? { nbf: nowSec + options.notBeforeSeconds } : {}),
    ...(options.expiresInSeconds !== undefined ? { exp: nowSec + options.expiresInSeconds } : {})
  };

  const encodedHeader = base64UrlEncodeString(JSON.stringify(header));
  const encodedPayload = base64UrlEncodeString(JSON.stringify(claims));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  if (alg in HMAC_ALG_MAP) {
    const hmacAlg = HMAC_ALG_MAP[alg as JwtSymmetricAlgorithm];
    const secretBytes = normalizeSecret(options.secret);
    const signature = createHmac(hmacAlg, secretBytes).update(signingInput).digest();
    return `${signingInput}.${base64UrlEncodeBytes(signature)}`;
  }

  if (alg in ASYMMETRIC_ALG_MAP) {
    const spec = ASYMMETRIC_ALG_MAP[alg as JwtAsymmetricAlgorithm];
    const privateKey = toPrivateKeyObject(options.secret);
    const signature = cryptoSign(
      spec.digest,
      Buffer.from(signingInput, 'utf8'),
      spec.ecdsa ? { key: privateKey, dsaEncoding: 'ieee-p1363' } : privateKey
    );
    return `${signingInput}.${base64UrlEncodeBytes(signature)}`;
  }

  throw new TypeError(`Unsupported JWT algorithm '${alg}'.`);
}

export async function verifyJwt<TClaims extends JwtClaims = JwtClaims>(
  token: string,
  options: VerifyJwtOptions
): Promise<TClaims> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw unauthorizedProblem('Malformed JWT token.', 'VX_JWT_MALFORMED');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecodeString(encodedHeader)) as Record<string, unknown>;
    claims = JSON.parse(base64UrlDecodeString(encodedPayload)) as Record<string, unknown>;
  } catch {
    throw unauthorizedProblem('Invalid JWT encoding.', 'VX_JWT_INVALID_ENCODING');
  }

  const alg = header['alg'] as JwtAlgorithm;
  const isSymmetric = alg in HMAC_ALG_MAP;
  const isAsymmetric = alg in ASYMMETRIC_ALG_MAP;
  if (!alg || (!isSymmetric && !isAsymmetric)) {
    throw unauthorizedProblem('Unsupported or disallowed JWT algorithm.', 'VX_JWT_ALGORITHM');
  }
  const allowedAlgorithms = options.algorithms ?? (isAsymmetric ? [alg] : ['HS256', 'HS384', 'HS512']);
  if (!allowedAlgorithms.includes(alg)) {
    throw unauthorizedProblem('Unsupported or disallowed JWT algorithm.', 'VX_JWT_ALGORITHM');
  }

  const kid = typeof header['kid'] === 'string' ? header['kid'] : undefined;
  let resolvedSecret: JwtKeyInput | undefined;
  if (typeof options.secret === 'function') {
    resolvedSecret = await options.secret(kid, header);
  } else if (
    typeof options.secret === 'string' ||
    options.secret instanceof Uint8Array ||
    options.secret instanceof KeyObject ||
    isJwkObject(options.secret)
  ) {
    resolvedSecret = options.secret as JwtKeyInput;
  } else if (options.secret && typeof options.secret === 'object') {
    const keyMap = options.secret as Readonly<Record<string, JwtKeyInput>>;
    // Own-property lookup only: a `kid` such as `__proto__` must never resolve to inherited members.
    resolvedSecret = kid ? (Object.hasOwn(keyMap, kid) ? keyMap[kid] : undefined) : Object.values(keyMap)[0];
  }
  if (!resolvedSecret) {
    throw unauthorizedProblem('Unknown JWT signing key.', 'VX_JWT_UNKNOWN_KEY');
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const actualSig = base64UrlDecodeBytes(encodedSignature);

  if (isSymmetric) {
    // The token header chooses the algorithm, so the key itself must prove it is symmetric.
    // Without this, an attacker can sign an HS256 token using a published RSA/EC public key
    // (PEM text) as the HMAC secret and have it accepted (algorithm confusion).
    let secretBytes: Uint8Array;
    try {
      secretBytes = symmetricVerificationKey(resolvedSecret);
    } catch {
      throw unauthorizedProblem('JWT algorithm does not match the configured key type.', 'VX_JWT_ALGORITHM');
    }
    const expectedSig = createHmac(HMAC_ALG_MAP[alg as JwtSymmetricAlgorithm], secretBytes).update(signingInput).digest();
    if (expectedSig.byteLength !== actualSig.byteLength || !timingSafeEqual(expectedSig, actualSig)) {
      throw unauthorizedProblem('Invalid JWT signature.', 'VX_JWT_SIGNATURE');
    }
  } else {
    const spec = ASYMMETRIC_ALG_MAP[alg as JwtAsymmetricAlgorithm];
    let verified = false;
    try {
      const publicKey = toPublicKeyObject(resolvedSecret);
      verified = cryptoVerify(
        spec.digest,
        Buffer.from(signingInput, 'utf8'),
        spec.ecdsa ? { key: publicKey, dsaEncoding: 'ieee-p1363' } : publicKey,
        actualSig
      );
    } catch {
      verified = false;
    }
    if (!verified) {
      throw unauthorizedProblem('Invalid JWT signature.', 'VX_JWT_SIGNATURE');
    }
  }

  const nowSec = Math.floor((options.now?.() ?? Date.now()) / 1000);
  const tolerance = options.clockToleranceSeconds ?? 0;

  // Time claims must be numbers: a string such as "9999999999" would otherwise be ignored
  // and the token treated as if it never expired.
  for (const claim of ['exp', 'nbf'] as const) {
    if (claims[claim] !== undefined && (typeof claims[claim] !== 'number' || !Number.isFinite(claims[claim]))) {
      throw unauthorizedProblem(`JWT ${claim} claim must be a number.`, 'VX_JWT_MALFORMED');
    }
  }
  if (options.requireExpiration && claims['exp'] === undefined) {
    throw unauthorizedProblem('JWT token has no expiration.', 'VX_JWT_EXPIRATION_REQUIRED');
  }
  if (typeof claims['exp'] === 'number' && nowSec - tolerance >= claims['exp']) {
    throw unauthorizedProblem('JWT token has expired.', 'VX_JWT_EXPIRED');
  }
  if (typeof claims['nbf'] === 'number' && nowSec + tolerance < claims['nbf']) {
    throw unauthorizedProblem('JWT token is not active yet.', 'VX_JWT_NOT_BEFORE');
  }

  if (options.issuer !== undefined) {
    const allowedIssuers = Array.isArray(options.issuer) ? options.issuer : [options.issuer];
    if (typeof claims['iss'] !== 'string' || !allowedIssuers.includes(claims['iss'])) {
      throw unauthorizedProblem('JWT issuer mismatch.', 'VX_JWT_ISSUER');
    }
  }

  if (options.audience !== undefined) {
    const expectedAud = Array.isArray(options.audience) ? options.audience : [options.audience];
    const tokenAud = Array.isArray(claims['aud'])
      ? (claims['aud'] as unknown[]).filter((x): x is string => typeof x === 'string')
      : typeof claims['aud'] === 'string' ? [claims['aud']] : [];
    if (!tokenAud.some((aud) => expectedAud.includes(aud))) {
      throw unauthorizedProblem('JWT audience mismatch.', 'VX_JWT_AUDIENCE');
    }
  }

  return Object.freeze(claims) as TClaims;
}

export interface JwksKeyEntry extends NodeJsonWebKey {
  readonly kid?: string;
  readonly use?: string;
  readonly alg?: string;
}

export interface JwksKeyResolverOptions {
  readonly jwksUri?: string;
  readonly keys?: readonly JwksKeyEntry[];
  readonly cacheTtlMs?: number;
  readonly cooldownMs?: number;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

export function createJwksKeyResolver(options: JwksKeyResolverOptions): JwtKeyResolver {
  if (!options.jwksUri && !options.keys?.length) {
    throw new TypeError('createJwksKeyResolver requires either jwksUri or static keys.');
  }
  const cacheTtlMs = options.cacheTtlMs ?? 10 * 60 * 1000;
  const cooldownMs = options.cooldownMs ?? 30 * 1000;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  let cachedKeys = new Map<string, KeyObject>();
  let fallbackKey: KeyObject | undefined;
  let expiresAt = 0;
  let lastFetchAt = 0;
  let inFlight: Promise<void> | undefined;

  const indexKeys = (entries: readonly JwksKeyEntry[]): void => {
    const nextMap = new Map<string, KeyObject>();
    let firstKey: KeyObject | undefined;
    for (const entry of entries) {
      if (entry.use && entry.use !== 'sig') continue;
      try {
        const keyObject = createPublicKey({ key: entry, format: 'jwk' });
        firstKey ??= keyObject;
        if (entry.kid) {
          nextMap.set(entry.kid, keyObject);
        }
      } catch {
        // Ignore unsupported JWK entries in a multi-key set.
      }
    }
    cachedKeys = nextMap;
    fallbackKey = firstKey;
  };

  if (options.keys?.length) {
    indexKeys(options.keys);
    expiresAt = Number.POSITIVE_INFINITY;
  }

  const refreshKeys = async (now: number): Promise<void> => {
    if (!options.jwksUri) return;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const response = await fetchImpl(options.jwksUri!);
        if (!response.ok) {
          throw new Error(`JWKS fetch failed with status ${response.status}.`);
        }
        const body = (await response.json()) as { keys?: readonly JwksKeyEntry[] };
        if (!body || !Array.isArray(body.keys)) {
          throw new Error('Invalid JWKS document: missing keys array.');
        }
        indexKeys(body.keys);
        lastFetchAt = now;
        expiresAt = now + cacheTtlMs;
      } finally {
        inFlight = undefined;
      }
    })();
    return inFlight;
  };

  return async (keyId?: string) => {
    const now = options.now?.() ?? Date.now();
    if (options.jwksUri && now >= expiresAt) {
      await refreshKeys(now);
    }
    const found = keyId ? cachedKeys.get(keyId) : fallbackKey;
    if (found) return found;
    if (options.jwksUri && keyId && now - lastFetchAt >= cooldownMs) {
      await refreshKeys(now);
      return cachedKeys.get(keyId);
    }
    return undefined;
  };
}

export interface RefreshTokenRecord {
  readonly tokenId: string;
  readonly familyId: string;
  readonly subject: string;
  readonly expiresAt: number;
  readonly revokedAt?: number;
  readonly replacedByTokenId?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface RefreshTokenStore {
  save(record: RefreshTokenRecord): Awaitable<void>;
  find(tokenId: string): Awaitable<RefreshTokenRecord | undefined>;
  markRotated(tokenId: string, replacedByTokenId: string, rotatedAt: number): Awaitable<void>;
  /**
   * Atomically claims a token for rotation: marks it revoked and returns true only for the
   * first caller. Stores backed by a database should implement this as a single conditional
   * update (`... WHERE token_id = ? AND revoked_at IS NULL`). Without it, two concurrent
   * requests carrying the same refresh token can both be rotated.
   */
  claimRotation?(tokenId: string, rotatedAt: number): Awaitable<boolean>;
  revokeFamily(familyId: string, revokedAt: number): Awaitable<void>;
}

export function createMemoryRefreshTokenStore(): RefreshTokenStore {
  const records = new Map<string, RefreshTokenRecord>();
  const store: RefreshTokenStore = {
    save(record: RefreshTokenRecord) {
      records.set(record.tokenId, Object.freeze({ ...record }));
    },
    find(tokenId: string) {
      return records.get(tokenId);
    },
    markRotated(tokenId: string, replacedByTokenId: string, rotatedAt: number) {
      const existing = records.get(tokenId);
      if (!existing) return;
      records.set(tokenId, Object.freeze({ ...existing, revokedAt: rotatedAt, replacedByTokenId }));
    },
    claimRotation(tokenId: string, rotatedAt: number) {
      const existing = records.get(tokenId);
      if (!existing || existing.revokedAt !== undefined) return false;
      records.set(tokenId, Object.freeze({ ...existing, revokedAt: rotatedAt }));
      return true;
    },
    revokeFamily(familyId: string, revokedAt: number) {
      for (const [id, record] of records.entries()) {
        if (record.familyId === familyId && !record.revokedAt) {
          records.set(id, Object.freeze({ ...record, revokedAt }));
        }
      }
    }
  };
  return Object.freeze(store);
}

export interface TokenPairOptions {
  readonly subject: string;
  readonly claims?: Readonly<Record<string, unknown>>;
  readonly accessSecret: JwtKeyInput;
  readonly refreshSecret: JwtKeyInput;
  readonly accessAlgorithm?: JwtAlgorithm;
  readonly refreshAlgorithm?: JwtAlgorithm;
  readonly accessExpiresInSeconds?: number;
  readonly refreshExpiresInSeconds?: number;
  readonly issuer?: string;
  readonly audience?: string | readonly string[];
  readonly store: RefreshTokenStore;
  readonly familyId?: string;
  readonly now?: () => number;
}

export interface IssuedTokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessExpiresInSeconds: number;
  readonly refreshExpiresInSeconds: number;
  readonly tokenId: string;
  readonly familyId: string;
}

export async function issueTokenPair(options: TokenPairOptions): Promise<IssuedTokenPair> {
  const nowMs = options.now?.() ?? Date.now();
  const accessExpiresInSeconds = options.accessExpiresInSeconds ?? 900;
  const refreshExpiresInSeconds = options.refreshExpiresInSeconds ?? 7 * 24 * 3600;
  const tokenId = randomBytes(16).toString('base64url');
  const familyId = options.familyId ?? randomBytes(16).toString('base64url');

  const accessToken = signJwt(
    { ...(options.claims ?? {}) },
    {
      secret: options.accessSecret,
      algorithm: options.accessAlgorithm ?? 'HS256',
      subject: options.subject,
      expiresInSeconds: accessExpiresInSeconds,
      jwtId: randomBytes(12).toString('base64url'),
      ...(options.issuer !== undefined ? { issuer: options.issuer } : {}),
      ...(options.audience !== undefined ? { audience: options.audience } : {}),
      ...(options.now ? { now: options.now } : {})
    }
  );

  const refreshToken = signJwt(
    { typ: 'refresh', fid: familyId, ...(options.claims ?? {}) },
    {
      secret: options.refreshSecret,
      algorithm: options.refreshAlgorithm ?? 'HS256',
      subject: options.subject,
      expiresInSeconds: refreshExpiresInSeconds,
      jwtId: tokenId,
      ...(options.issuer !== undefined ? { issuer: options.issuer } : {}),
      ...(options.audience !== undefined ? { audience: options.audience } : {}),
      ...(options.now ? { now: options.now } : {})
    }
  );

  await options.store.save({
    tokenId,
    familyId,
    subject: options.subject,
    expiresAt: nowMs + refreshExpiresInSeconds * 1000,
    ...(options.claims ? { metadata: options.claims } : {})
  });

  return Object.freeze({
    accessToken,
    refreshToken,
    accessExpiresInSeconds,
    refreshExpiresInSeconds,
    tokenId,
    familyId
  });
}

export interface RotateTokenPairOptions extends Omit<TokenPairOptions, 'subject' | 'familyId'> {
  readonly refreshToken: string;
  readonly verifyRefreshSecret?: VerifyJwtOptions['secret'];
}

export async function rotateTokenPair(options: RotateTokenPairOptions): Promise<IssuedTokenPair> {
  const nowMs = options.now?.() ?? Date.now();
  const claims = await verifyJwt<JwtClaims & { readonly fid?: string; readonly typ?: string }>(options.refreshToken, {
    secret: options.verifyRefreshSecret ?? options.refreshSecret,
    ...(options.refreshAlgorithm ? { algorithms: [options.refreshAlgorithm] } : {}),
    ...(options.issuer !== undefined ? { issuer: options.issuer } : {}),
    ...(options.audience !== undefined ? { audience: options.audience } : {}),
    ...(options.now ? { now: options.now } : {})
  });
  if (claims.typ !== 'refresh' || !claims.jti || !claims.sub) {
    throw unauthorizedProblem('Invalid refresh token payload.', 'VX_REFRESH_TOKEN_INVALID');
  }
  const existing = await options.store.find(claims.jti);
  if (!existing) {
    throw unauthorizedProblem('Refresh token is not recognized.', 'VX_REFRESH_TOKEN_UNKNOWN');
  }
  if (existing.revokedAt !== undefined) {
    await options.store.revokeFamily(existing.familyId, nowMs);
    throw unauthorizedProblem('Refresh token reuse detected; session family revoked.', 'VX_REFRESH_TOKEN_REUSED');
  }
  if (nowMs >= existing.expiresAt) {
    throw unauthorizedProblem('Refresh token has expired.', 'VX_REFRESH_TOKEN_EXPIRED');
  }
  if (options.store.claimRotation && !(await options.store.claimRotation(existing.tokenId, nowMs))) {
    // Another request rotated this token between the lookup and the claim: treat it as reuse.
    await options.store.revokeFamily(existing.familyId, nowMs);
    throw unauthorizedProblem('Refresh token reuse detected; session family revoked.', 'VX_REFRESH_TOKEN_REUSED');
  }
  const mergedClaims = options.claims ?? existing.metadata;
  const nextPair = await issueTokenPair({
    ...options,
    subject: existing.subject,
    familyId: existing.familyId,
    ...(mergedClaims ? { claims: mergedClaims } : {})
  });
  await options.store.markRotated(existing.tokenId, nextPair.tokenId, nowMs);
  return nextPair;
}

function isJwkObject(value: unknown): value is NodeJsonWebKey {
  return typeof value === 'object' && value !== null && typeof (value as NodeJsonWebKey).kty === 'string';
}

function toPrivateKeyObject(input: JwtKeyInput): KeyObject {
  if (input instanceof KeyObject) return input;
  if (isJwkObject(input)) return createPrivateKey({ key: input, format: 'jwk' });
  if (typeof input === 'string') return createPrivateKey(input);
  return createPrivateKey(Buffer.from(input));
}

function toPublicKeyObject(input: JwtKeyInput): KeyObject {
  if (input instanceof KeyObject) {
    return input.type === 'private' ? createPublicKey(input) : input;
  }
  if (isJwkObject(input)) return createPublicKey({ key: input, format: 'jwk' });
  if (typeof input === 'string') return createPublicKey(input);
  return createPublicKey(Buffer.from(input));
}

const PEM_ARMOR = '-----BEGIN ';

/**
 * Resolves HMAC key bytes for verification and refuses asymmetric key material.
 * KeyObjects and JWKs are type-checked by `normalizeSecret`; raw strings and bytes are
 * rejected when they carry PEM armor, because that is how public keys are configured
 * for RS, ES, and EdDSA verification.
 */
function symmetricVerificationKey(secret: JwtKeyInput): Uint8Array {
  const bytes = normalizeSecret(secret);
  if (typeof secret === 'string' || secret instanceof Uint8Array) {
    if (Buffer.from(bytes).includes(PEM_ARMOR)) {
      throw new TypeError('PEM-encoded keys cannot be used as HMAC secrets for JWT verification.');
    }
  }
  return bytes;
}

export function normalizeSecret(secret: JwtKeyInput): Uint8Array {
  if (secret instanceof KeyObject) {
    if (secret.type !== 'secret') {
      throw new TypeError('Symmetric HMAC JWT algorithms require a secret KeyObject, string, or Uint8Array.');
    }
    return secret.export();
  }
  if (isJwkObject(secret)) {
    if (secret.kty !== 'oct' || typeof secret.k !== 'string') {
      throw new TypeError('Symmetric HMAC JWT algorithms require an oct JWK with a k parameter.');
    }
    return Buffer.from(secret.k, 'base64url');
  }
  const bytes = typeof secret === 'string' ? new TextEncoder().encode(secret) : secret;
  if (bytes.byteLength < 16) {
    throw new TypeError('Cryptographic signing secret must be at least 16 bytes.');
  }
  return bytes;
}

function base64UrlEncodeString(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function base64UrlEncodeBytes(value: Uint8Array): string {
  return Buffer.from(value).toString('base64url');
}

function base64UrlDecodeString(value: string): string {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function base64UrlDecodeBytes(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}


