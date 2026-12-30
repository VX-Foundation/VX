import type {
  SharedCacheBackend,
  SharedCacheIndex,
  SharedCacheNamespace,
  SharedCacheRecord
} from '@vx-foundation/router/server';

export interface RedisCommandExecutor {
  /** Executes one raw Redis command and returns the decoded RESP value. */
  execute(command: readonly string[]): Promise<unknown>;
}

export interface RedisSendCommandClient { sendCommand(command: readonly string[]): Promise<unknown>; }
export interface RedisCallClient { call(command: string, ...args: readonly string[]): Promise<unknown>; }

export function redisExecutorFromSendCommand(client: RedisSendCommandClient): RedisCommandExecutor {
  return Object.freeze({ execute: (command: readonly string[]) => client.sendCommand(command) });
}

export function redisExecutorFromCall(client: RedisCallClient): RedisCommandExecutor {
  return Object.freeze({ execute: (command: readonly string[]) => {
    const [name, ...args] = command;
    if (!name) throw new TypeError('Redis command cannot be empty.');
    return client.call(name, ...args);
  } });
}

export interface RedisSharedCacheBackendOptions {
  /** Human-readable prefix outside the Redis Cluster hash tag. */
  prefix?: string;
  /** All VX cache keys share this hash tag so multi-key scripts stay in one cluster slot. */
  clusterHashTag?: string;
  /** Poll interval used by waitForVersion. */
  pollIntervalMs?: number;
}

interface RedisEnvelope {
  readonly record: SharedCacheRecord;
  /** Members stored in the namespace's single secondary-index sorted set. */
  readonly indexMembers: readonly string[];
}

const PUT_SCRIPT = `-- vx:render-cache:put:v2
local token = ARGV[1]
local nextValue = ARGV[2]
local previous = redis.call('HGET', KEYS[1], token)
if previous then
  local decoded = cjson.decode(previous)
  if decoded['indexMembers'] then
    for _, member in ipairs(decoded['indexMembers']) do redis.call('ZREM', KEYS[2], member) end
  end
end
redis.call('HSET', KEYS[1], token, nextValue)
local nextDecoded = cjson.decode(nextValue)
if nextDecoded['indexMembers'] then
  for _, member in ipairs(nextDecoded['indexMembers']) do redis.call('ZADD', KEYS[2], 0, member) end
end
return 1`;

const DELETE_SCRIPT = `-- vx:render-cache:delete:v2
local token = ARGV[1]
local previous = redis.call('HGET', KEYS[1], token)
if not previous then return 0 end
local decoded = cjson.decode(previous)
if decoded['indexMembers'] then
  for _, member in ipairs(decoded['indexMembers']) do redis.call('ZREM', KEYS[2], member) end
end
redis.call('HDEL', KEYS[1], token)
return 1`;

const INVALIDATE_SCRIPT = `-- vx:render-cache:invalidate:v2
local seen = {}
local count = 0
for argument = 1, #ARGV do
  local prefix = ARGV[argument]
  local members = redis.call('ZRANGEBYLEX', KEYS[2], '[' .. prefix, '[' .. prefix .. 'g')
  for _, member in ipairs(members) do
    local token = string.sub(member, string.len(prefix) + 1)
    if not seen[token] then
      seen[token] = true
      local previous = redis.call('HGET', KEYS[1], token)
      if previous then
        local decoded = cjson.decode(previous)
        if decoded['indexMembers'] then
          for _, oldMember in ipairs(decoded['indexMembers']) do redis.call('ZREM', KEYS[2], oldMember) end
        end
        redis.call('HDEL', KEYS[1], token)
        count = count + 1
      else
        redis.call('ZREM', KEYS[2], member)
      end
    end
  end
end
return count`;

const CLEAR_SCRIPT = `-- vx:render-cache:clear:v2
redis.call('DEL', KEYS[1])
redis.call('DEL', KEYS[2])
redis.call('INCR', KEYS[3])
return 1`;

const ACQUIRE_LEASE_SCRIPT = `-- vx:render-cache:lease-acquire:v2
local owner = ARGV[1]
local ttl = ARGV[2]
local epoch = redis.call('GET', KEYS[2]) or '0'
local previous = redis.call('GET', KEYS[1])
if previous then
  local decoded = cjson.decode(previous)
  if tostring(decoded['epoch']) == tostring(epoch) and tostring(decoded['owner']) ~= tostring(owner) then return 0 end
end
redis.call('SET', KEYS[1], cjson.encode({ owner = owner, epoch = epoch }), 'PX', ttl)
return 1`;

const RENEW_LEASE_SCRIPT = `-- vx:render-cache:lease-renew:v2
local owner = ARGV[1]
local ttl = ARGV[2]
local epoch = redis.call('GET', KEYS[2]) or '0'
local previous = redis.call('GET', KEYS[1])
if not previous then return 0 end
local decoded = cjson.decode(previous)
if tostring(decoded['epoch']) == tostring(epoch) and tostring(decoded['owner']) == tostring(owner) then
  redis.call('PEXPIRE', KEYS[1], ttl)
  return 1
end
return 0`;

const RELEASE_LEASE_SCRIPT = `-- vx:render-cache:lease-release:v2
local owner = ARGV[1]
local epoch = redis.call('GET', KEYS[2]) or '0'
local previous = redis.call('GET', KEYS[1])
if not previous then return 0 end
local decoded = cjson.decode(previous)
if tostring(decoded['epoch']) == tostring(epoch) and tostring(decoded['owner']) == tostring(owner) then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0`;

/**
 * Redis implementation of the Render Fabric shared-cache backend.
 *
 * Cache records live in one hash per namespace and secondary-index memberships in
 * one sorted set per namespace. This keeps every key touched by Lua explicit in
 * KEYS while the common Redis hash tag co-locates multi-key operations in one
 * Redis Cluster slot. Lease epochs make `clear()` invalidate outstanding leases
 * immediately without discovering or deleting programmatically generated keys.
 */
export class RedisSharedCacheBackend implements SharedCacheBackend {
  readonly #executor: RedisCommandExecutor;
  readonly #prefix: string;
  readonly #hashTag: string;
  readonly #pollIntervalMs: number;

  constructor(executor: RedisCommandExecutor, options: RedisSharedCacheBackendOptions = {}) {
    this.#executor = executor;
    this.#prefix = normalizePrefix(options.prefix ?? 'vx:render');
    this.#hashTag = normalizeHashTag(options.clusterHashTag ?? 'vx-render-cache');
    this.#pollIntervalMs = clamp(options.pollIntervalMs ?? 25, 5, 1000);
  }

  async get(namespace: SharedCacheNamespace, key: string): Promise<SharedCacheRecord | undefined> {
    const raw = await this.#executor.execute(['HGET', this.#recordsKey(namespace), encodeToken(key)]);
    if (raw === null || raw === undefined) return undefined;
    return parseEnvelope(asString(raw)).record;
  }

  async put(namespace: SharedCacheNamespace, key: string, record: SharedCacheRecord): Promise<void> {
    const token = encodeToken(key);
    const envelope: RedisEnvelope = Object.freeze({
      record: normalizeRecord(record),
      indexMembers: Object.freeze(this.#indexMembers(record.indexes, token))
    });
    await this.#eval(PUT_SCRIPT, [this.#recordsKey(namespace), this.#indexesKey(namespace)], [token, JSON.stringify(envelope)]);
  }

  async delete(namespace: SharedCacheNamespace, key: string): Promise<boolean> {
    const result = await this.#eval(DELETE_SCRIPT, [this.#recordsKey(namespace), this.#indexesKey(namespace)], [encodeToken(key)]);
    return asInteger(result) > 0;
  }

  async clear(namespace: SharedCacheNamespace): Promise<void> {
    await this.#eval(CLEAR_SCRIPT, [this.#recordsKey(namespace), this.#indexesKey(namespace), this.#leaseEpochKey(namespace)], []);
  }

  async invalidate(namespace: SharedCacheNamespace, index: SharedCacheIndex, values: readonly string[]): Promise<number> {
    const prefixes = clean(values).map((value) => indexPrefix(index, value));
    if (prefixes.length === 0) return 0;
    const result = await this.#eval(INVALIDATE_SCRIPT, [this.#recordsKey(namespace), this.#indexesKey(namespace)], prefixes);
    return asInteger(result);
  }

  async tryAcquireLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): Promise<boolean> {
    const result = await this.#eval(
      ACQUIRE_LEASE_SCRIPT,
      [this.#leaseKey(namespace, key), this.#leaseEpochKey(namespace)],
      [owner, String(clampTtl(ttlMs))]
    );
    return asInteger(result) === 1;
  }

  async renewLease(namespace: SharedCacheNamespace, key: string, owner: string, ttlMs: number): Promise<boolean> {
    const result = await this.#eval(
      RENEW_LEASE_SCRIPT,
      [this.#leaseKey(namespace, key), this.#leaseEpochKey(namespace)],
      [owner, String(clampTtl(ttlMs))]
    );
    return asInteger(result) === 1;
  }

  async releaseLease(namespace: SharedCacheNamespace, key: string, owner: string): Promise<void> {
    await this.#eval(RELEASE_LEASE_SCRIPT, [this.#leaseKey(namespace, key), this.#leaseEpochKey(namespace)], [owner]);
  }

  async waitForVersion(namespace: SharedCacheNamespace, key: string, afterVersion: number, timeoutMs: number): Promise<SharedCacheRecord | undefined> {
    const deadline = Date.now() + Math.max(1, timeoutMs);
    while (Date.now() < deadline) {
      const current = await this.get(namespace, key);
      if (current && current.version > afterVersion) return current;
      await sleep(Math.min(this.#pollIntervalMs, Math.max(1, deadline - Date.now())));
    }
    const current = await this.get(namespace, key);
    return current && current.version > afterVersion ? current : undefined;
  }

  #base(namespace: SharedCacheNamespace): string { return `${this.#prefix}:{${this.#hashTag}}:${namespace}`; }
  #recordsKey(namespace: SharedCacheNamespace): string { return `${this.#base(namespace)}:records`; }
  #indexesKey(namespace: SharedCacheNamespace): string { return `${this.#base(namespace)}:indexes`; }
  #leaseEpochKey(namespace: SharedCacheNamespace): string { return `${this.#base(namespace)}:lease-epoch`; }
  #leaseKey(namespace: SharedCacheNamespace, key: string): string { return `${this.#base(namespace)}:lease:${encodeToken(key)}`; }

  #indexMembers(indexes: SharedCacheRecord['indexes'], token: string): string[] {
    const members: string[] = [];
    for (const [index, values] of Object.entries(indexes) as [SharedCacheIndex, readonly string[]][]) {
      for (const value of clean(values)) members.push(`${indexPrefix(index, value)}${token}`);
    }
    return [...new Set(members)].sort();
  }

  #eval(script: string, keys: readonly string[], args: readonly string[]): Promise<unknown> {
    return this.#executor.execute(['EVAL', script, String(keys.length), ...keys, ...args]);
  }
}

function parseEnvelope(raw: string): RedisEnvelope {
  const decoded = JSON.parse(raw) as Partial<RedisEnvelope>;
  if (!decoded.record || typeof decoded.record.value !== 'string' || !Number.isFinite(decoded.record.version)) {
    throw new TypeError('Redis Render Fabric cache entry is malformed.');
  }
  return Object.freeze({
    record: normalizeRecord(decoded.record),
    indexMembers: Object.freeze(clean(decoded.indexMembers ?? []))
  });
}

function normalizeRecord(record: SharedCacheRecord): SharedCacheRecord {
  const indexes: Partial<Record<SharedCacheIndex, readonly string[]>> = {};
  for (const [index, values] of Object.entries(record.indexes) as [SharedCacheIndex, readonly string[]][]) indexes[index] = Object.freeze(clean(values));
  return Object.freeze({ value: record.value, version: Math.max(0, Math.floor(record.version)), indexes: Object.freeze(indexes) });
}

function indexPrefix(index: SharedCacheIndex, value: string): string { return `i:${index}:${encodeToken(value)}:`; }
function encodeToken(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let result = '';
  for (const byte of bytes) result += byte.toString(16).padStart(2, '0');
  return result;
}

function clean(values: readonly string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(); }
function normalizePrefix(value: string): string { const normalized = stripTrailing(value.trim(), ':'); if (!normalized) throw new TypeError('Redis cache prefix cannot be empty.'); return normalized; }
function normalizeHashTag(value: string): string { const normalized = value.trim().replace(/[{}]/g, ''); if (!normalized) throw new TypeError('Redis cluster hash tag cannot be empty.'); return normalized; }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, Math.floor(value))); }
function clampTtl(ttlMs: number): number { return clamp(ttlMs, 1, 24 * 60 * 60_000); }
function asString(value: unknown): string { if (typeof value === 'string') return value; if (value instanceof Uint8Array) return new TextDecoder().decode(value); throw new TypeError('Redis command returned a non-string value.'); }
function asInteger(value: unknown): number { const number = typeof value === 'number' ? value : Number(value); if (!Number.isFinite(number)) throw new TypeError('Redis command returned a non-numeric value.'); return Math.floor(number); }
function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }

/** Removes every `:` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
