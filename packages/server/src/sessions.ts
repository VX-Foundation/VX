import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';
import { CookieJar, type CookieOptions } from './cookies.js';
import type { Awaitable, ServerPrincipal, ServerSession } from './types.js';

export interface SessionRecord<TData extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  data: TData;
  principal?: ServerPrincipal;
  createdAt: number;
  expiresAt: number;
}

export interface SessionStore<TData extends Record<string, unknown> = Record<string, unknown>> {
  get(id: string): Awaitable<SessionRecord<TData> | undefined>;
  set(record: SessionRecord<TData>): Awaitable<void>;
  delete(id: string): Awaitable<void>;
  touch?(id: string, expiresAt: number): Awaitable<void>;
}

export type SessionSecretInput =
  | string
  | Uint8Array
  | readonly (string | Uint8Array)[]
  | {
      readonly current: string | Uint8Array;
      readonly previous?: readonly (string | Uint8Array)[];
    };

export type SessionStorageMode = 'stateful' | 'stateless';

export interface SessionManagerOptions<TData extends Record<string, unknown>> {
  secret: SessionSecretInput;
  mode?: SessionStorageMode;
  /** When enabled or in `stateless` mode, session cookies are encrypted with AES-256-GCM. */
  encrypt?: boolean;
  store?: SessionStore<TData>;
  cookie?: CookieOptions & { name?: string };
  ttlMs?: number;
  rolling?: boolean;
  /** Persist new sessions even when no session data or principal was modified. Defaults to false to prevent session-flooding DoS. */
  saveUninitialized?: boolean;
  maxMemoryEntries?: number;
  createData?: () => TData;
  now?: () => number;
}

export interface ResolvedSession<TData extends Record<string, unknown>> {
  session: ServerSession<TData>;
  commit(headers: Headers): Promise<void>;
}

export interface SessionManager<TData extends Record<string, unknown> = Record<string, unknown>> {
  readonly mode: SessionStorageMode;
  readonly isEncrypted: boolean;
  resolve(request: Request, cookies?: CookieJar): Promise<ResolvedSession<TData>>;
  destroy(request: Request, headers: Headers, cookies?: CookieJar): Promise<void>;
}

export class MemorySessionStore<TData extends Record<string, unknown> = Record<string, unknown>>
  implements SessionStore<TData> {
  readonly #records = new Map<string, SessionRecord<TData>>();
  readonly #maxEntries: number;
  constructor(private readonly now: () => number = Date.now, maxEntries = 10_000) {
    if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
      throw new TypeError('MemorySessionStore maxEntries must be a positive safe integer.');
    }
    this.#maxEntries = maxEntries;
  }
  async get(id: string): Promise<SessionRecord<TData> | undefined> {
    const record = this.#records.get(id);
    if (!record) return undefined;
    if (record.expiresAt <= this.now()) {
      this.#records.delete(id);
      return undefined;
    }
    this.#records.delete(id);
    this.#records.set(id, record);
    return cloneRecord(record);
  }
  async set(record: SessionRecord<TData>): Promise<void> {
    if (this.#records.has(record.id)) this.#records.delete(record.id);
    else if (this.#records.size >= this.#maxEntries) this.#prune();
    this.#records.set(record.id, cloneRecord(record));
  }
  async delete(id: string): Promise<void> {
    this.#records.delete(id);
  }
  async touch(id: string, expiresAt: number): Promise<void> {
    const record = this.#records.get(id);
    if (record) {
      record.expiresAt = expiresAt;
      this.#records.delete(id);
      this.#records.set(id, record);
    }
  }
  size(): number {
    return this.#records.size;
  }
  #prune(): void {
    const current = this.now();
    for (const [key, entry] of this.#records) {
      if (entry.expiresAt <= current) this.#records.delete(key);
    }
    while (this.#records.size >= this.#maxEntries) {
      const oldest = this.#records.keys().next().value;
      if (oldest === undefined) break;
      this.#records.delete(oldest);
    }
  }
}

export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { EX?: number; PX?: number }): Promise<unknown>;
  del(key: string): Promise<number | unknown>;
}

export type RedisClientInterface = RedisClientLike;

export interface RedisSessionStoreOptions {
  readonly client?: RedisClientLike;
  readonly prefix?: string;
  readonly keyPrefix?: string;
}

export function createRedisSessionStore<TData extends Record<string, unknown> = Record<string, unknown>>(
  clientOrOptions: RedisClientLike | RedisSessionStoreOptions,
  options: { readonly prefix?: string; readonly keyPrefix?: string } = {}
): SessionStore<TData> {
  const isDirectClient = typeof (clientOrOptions as RedisClientLike)?.get === 'function';
  const redis = isDirectClient
    ? (clientOrOptions as RedisClientLike)
    : (clientOrOptions as RedisSessionStoreOptions).client;
  if (!redis || typeof redis.get !== 'function') {
    throw new TypeError('createRedisSessionStore requires a valid Redis client with get, set, and del methods.');
  }
  const prefix =
    (isDirectClient
      ? (options.prefix ?? options.keyPrefix)
      : ((clientOrOptions as RedisSessionStoreOptions).prefix ?? (clientOrOptions as RedisSessionStoreOptions).keyPrefix)) ?? 'vx:session:';
  return {
    async get(id) {
      const raw = await redis.get(`${prefix}${id}`);
      if (!raw) return undefined;
      try {
        const record = JSON.parse(raw) as SessionRecord<TData>;
        if (record.expiresAt <= Date.now()) {
          await redis.del(`${prefix}${id}`);
          return undefined;
        }
        return record;
      } catch {
        return undefined;
      }
    },
    async set(record) {
      const ttlMs = Math.max(1000, record.expiresAt - Date.now());
      await redis.set(`${prefix}${record.id}`, JSON.stringify(record), { PX: ttlMs });
    },
    async delete(id) {
      await redis.del(`${prefix}${id}`);
    },
    async touch(id, expiresAt) {
      const raw = await redis.get(`${prefix}${id}`);
      if (!raw) return;
      try {
        const record = JSON.parse(raw) as SessionRecord<TData>;
        record.expiresAt = expiresAt;
        const ttlMs = Math.max(1000, expiresAt - Date.now());
        await redis.set(`${prefix}${id}`, JSON.stringify(record), { PX: ttlMs });
      } catch {
        // Ignore
      }
    }
  };
}

export function createSessionManager<TData extends Record<string, unknown> = Record<string, unknown>>(
  options: SessionManagerOptions<TData>
): SessionManager<TData> {
  const keys = normalizeKeyRotation(options.secret);
  const now = options.now ?? Date.now;
  const mode: SessionStorageMode = options.mode ?? (options.store ? 'stateful' : 'stateful');
  const isEncrypted = options.encrypt ?? (mode === 'stateless');
  const store =
    mode === 'stateful'
      ? options.store ?? new MemorySessionStore<TData>(now, options.maxMemoryEntries ?? 10_000)
      : undefined;

  const ttlMs = options.ttlMs ?? 7 * 24 * 60 * 60_000;
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new TypeError('Session TTL must be a positive safe integer.');
  }
  const cookieName = options.cookie?.name ?? '__Host-vx-session';
  const cookieOptions: CookieOptions = {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    ...withoutName(options.cookie)
  };

  return {
    mode,
    isEncrypted,
    async resolve(request, suppliedCookies) {
      const cookies = suppliedCookies ?? new CookieJar(request.headers.get('cookie'));
      const rawCookie = cookies.get(cookieName);
      const timestamp = now();

      let stored: SessionRecord<TData> | undefined;
      let rotatedKeyUsed = false;
      let resolvedId: string | undefined;

      if (rawCookie) {
        if (mode === 'stateless' || (isEncrypted && rawCookie.startsWith('v1.'))) {
          const decrypted = decryptSessionPayload<TData>(rawCookie, keys);
          if (decrypted && decrypted.record.expiresAt > timestamp) {
            if (mode === 'stateful' && store) {
              const persisted = await store.get(decrypted.record.id);
              if (persisted && persisted.expiresAt > timestamp) {
                stored = persisted;
                resolvedId = persisted.id;
                rotatedKeyUsed = decrypted.isPreviousKey;
              }
            } else {
              stored = decrypted.record;
              resolvedId = decrypted.record.id;
              rotatedKeyUsed = decrypted.isPreviousKey;
            }
          }
        } else {
          const verified = verifySignedIdWithRotation(rawCookie, keys);
          if (verified) {
            resolvedId = verified.id;
            rotatedKeyUsed = verified.isPreviousKey;
            if (store) {
              stored = await store.get(verified.id);
            }
          }
        }
      }

      let currentId = stored?.id ?? resolvedId ?? randomId();
      let createdAt = stored?.createdAt ?? timestamp;
      let expiresAt = stored?.expiresAt ?? timestamp + ttlMs;
      let data = stored ? structuredCloneSafe(stored.data) : options.createData?.() ?? ({} as TData);
      let principal = stored?.principal;
      let isNew = !stored;
      let dirty = Boolean((options.saveUninitialized && !stored) || rotatedKeyUsed);
      let destroyed = false;
      let regenerate = false;

      const session: ServerSession<TData> = {
        get id() {
          return currentId;
        },
        get data() {
          return data;
        },
        set data(value: TData) {
          data = value;
          dirty = true;
        },
        get principal() {
          return principal;
        },
        set principal(value: ServerPrincipal | undefined) {
          principal = value;
          dirty = true;
        },
        get createdAt() {
          return createdAt;
        },
        get expiresAt() {
          return expiresAt;
        },
        get isNew() {
          return isNew;
        },
        get isDirty() {
          return dirty;
        },
        get isDestroyed() {
          return destroyed;
        },
        set(key, value) {
          data[key] = value;
          dirty = true;
        },
        delete(key) {
          delete data[key];
          dirty = true;
        },
        regenerate() {
          regenerate = true;
          dirty = true;
        },
        destroy() {
          destroyed = true;
          dirty = true;
        }
      };

      return {
        session,
        async commit(headers) {
          if (destroyed) {
            if (store && (!isNew || resolvedId)) await store.delete(currentId);
            cookies.delete(cookieName, cookieOptions);
            cookies.apply(headers);
            return;
          }

          if (regenerate) {
            if (store && (!isNew || resolvedId)) await store.delete(currentId);
            currentId = randomId();
            createdAt = now();
            isNew = true;
            dirty = true;
          }

          const nextExpiry = now() + ttlMs;
          const shouldUpdate = dirty || (!isNew && expiresAt <= now()) || rotatedKeyUsed;

          if (shouldUpdate) {
            expiresAt = nextExpiry;
            const record: SessionRecord<TData> = {
              id: currentId,
              data: structuredCloneSafe(data),
              ...(principal ? { principal } : {}),
              createdAt,
              expiresAt
            };

            if (store) {
              await store.set(record);
            }

            const cookieValue =
              mode === 'stateless' || isEncrypted
                ? encryptSessionPayload(record, keys.current)
                : signId(currentId, keys.current);

            cookies.set(cookieName, cookieValue, {
              ...cookieOptions,
              maxAge: Math.ceil(ttlMs / 1000)
            });
            isNew = false;
            dirty = false;
          } else if (!isNew && options.rolling) {
            expiresAt = nextExpiry;
            if (store) {
              if (store.touch) await store.touch(currentId, expiresAt);
              else {
                await store.set({
                  id: currentId,
                  data: structuredCloneSafe(data),
                  ...(principal ? { principal } : {}),
                  createdAt,
                  expiresAt
                });
              }
            }

            const record: SessionRecord<TData> = {
              id: currentId,
              data: structuredCloneSafe(data),
              ...(principal ? { principal } : {}),
              createdAt,
              expiresAt
            };

            const cookieValue =
              mode === 'stateless' || isEncrypted
                ? encryptSessionPayload(record, keys.current)
                : signId(currentId, keys.current);

            cookies.set(cookieName, cookieValue, {
              ...cookieOptions,
              maxAge: Math.ceil(ttlMs / 1000)
            });
          }
          cookies.apply(headers);
        }
      };
    },
    async destroy(request, headers, suppliedCookies) {
      const cookies = suppliedCookies ?? new CookieJar(request.headers.get('cookie'));
      const rawCookie = cookies.get(cookieName);
      if (rawCookie) {
        if (store) {
          if (isEncrypted && rawCookie.startsWith('v1.')) {
            const decrypted = decryptSessionPayload<TData>(rawCookie, keys);
            if (decrypted) await store.delete(decrypted.record.id);
          } else {
            const verified = verifySignedIdWithRotation(rawCookie, keys);
            if (verified) await store.delete(verified.id);
          }
        }
      }
      cookies.delete(cookieName, cookieOptions);
      cookies.apply(headers);
    }
  };
}

interface NormalizedSessionKeys {
  readonly current: Uint8Array;
  readonly previous: readonly Uint8Array[];
}

function normalizeKeyRotation(input: SessionSecretInput): NormalizedSessionKeys {
  if (typeof input === 'string' || input instanceof Uint8Array) {
    return { current: normalizeSecret(input), previous: Object.freeze([]) };
  }
  if (Array.isArray(input)) {
    if (input.length === 0) throw new TypeError('Session secret array cannot be empty.');
    const [current, ...previous] = input;
    return {
      current: normalizeSecret(current!),
      previous: Object.freeze(previous.map((k) => normalizeSecret(k)))
    };
  }
  if (typeof input === 'object' && input !== null && 'current' in input) {
    return {
      current: normalizeSecret(input.current),
      previous: Object.freeze((input.previous ?? []).map((k) => normalizeSecret(k)))
    };
  }
  throw new TypeError('Invalid session secret configuration.');
}

function normalizeSecret(secret: string | Uint8Array): Uint8Array {
  const bytes = typeof secret === 'string' ? new TextEncoder().encode(secret) : secret;
  if (bytes.byteLength < 32) {
    throw new TypeError('Session signing secrets must contain at least 32 bytes.');
  }
  return bytes;
}

function deriveEncryptionKey(secret: Uint8Array): Buffer {
  return createHash('sha256').update(secret).digest();
}

function encryptSessionPayload<TData extends Record<string, unknown>>(
  record: SessionRecord<TData>,
  secret: Uint8Array
): string {
  const key = deriveEncryptionKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(record);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${ciphertext.toString('base64url')}.${tag.toString('base64url')}`;
}

function decryptSessionPayload<TData extends Record<string, unknown>>(
  cookieValue: string,
  keys: NormalizedSessionKeys
): { record: SessionRecord<TData>; isPreviousKey: boolean } | undefined {
  if (!cookieValue.startsWith('v1.')) return undefined;
  const parts = cookieValue.split('.');
  if (parts.length !== 4) return undefined;
  const iv = Buffer.from(parts[1]!, 'base64url');
  const ciphertext = Buffer.from(parts[2]!, 'base64url');
  const tag = Buffer.from(parts[3]!, 'base64url');
  if (iv.byteLength !== 12 || tag.byteLength !== 16) return undefined;

  const tryDecrypt = (secret: Uint8Array): SessionRecord<TData> | undefined => {
    try {
      const key = deriveEncryptionKey(secret);
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      const parsed = JSON.parse(plaintext) as SessionRecord<TData>;
      if (!parsed || typeof parsed.id !== 'string' || typeof parsed.expiresAt !== 'number') {
        return undefined;
      }
      return parsed;
    } catch {
      return undefined;
    }
  };

  const currentResult = tryDecrypt(keys.current);
  if (currentResult) return { record: currentResult, isPreviousKey: false };

  for (const prevKey of keys.previous) {
    const prevResult = tryDecrypt(prevKey);
    if (prevResult) return { record: prevResult, isPreviousKey: true };
  }
  return undefined;
}

function signId(id: string, secret: Uint8Array): string {
  const signature = createHmac('sha256', secret).update(id).digest('base64url');
  return `${id}.${signature}`;
}

function verifySignedIdWithRotation(
  value: string,
  keys: NormalizedSessionKeys
): { id: string; isPreviousKey: boolean } | undefined {
  const separator = value.lastIndexOf('.');
  if (separator <= 0) return undefined;
  const id = value.slice(0, separator);
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(id)) return undefined;
  const supplied = Buffer.from(value.slice(separator + 1), 'base64url');

  const check = (secret: Uint8Array): boolean => {
    const expected = createHmac('sha256', secret).update(id).digest();
    return supplied.byteLength === expected.byteLength && timingSafeEqual(supplied, expected);
  };

  if (check(keys.current)) return { id, isPreviousKey: false };
  for (const prev of keys.previous) {
    if (check(prev)) return { id, isPreviousKey: true };
  }
  return undefined;
}

function randomId(): string {
  return randomBytes(32).toString('base64url');
}

function structuredCloneSafe<T>(value: T): T {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}

function cloneRecord<TData extends Record<string, unknown>>(
  record: SessionRecord<TData>
): SessionRecord<TData> {
  return {
    ...record,
    data: structuredCloneSafe(record.data),
    ...(record.principal ? { principal: { ...record.principal } } : {})
  };
}

function withoutName(options: (CookieOptions & { name?: string }) | undefined): CookieOptions {
  if (!options) return {};
  const { name: _name, ...cookie } = options;
  return cookie;
}
