export const VX_MUTATION_ID_HEADER = 'x-vx-mutation-id';
export const VX_MUTATION_REPLAYED_HEADER = 'x-vx-mutation-replayed';
export const VX_MUTATION_SCHEMA = 'vx.mutation-result' as const;
export const VX_MUTATION_VERSION = 1 as const;

export type MutationKind = 'action' | 'form';

export interface MutationStoredResponse {
  status: number;
  statusText: string;
  headers: readonly (readonly [string, string])[];
  body: string;
}

export interface MutationLedgerRecord {
  schema: typeof VX_MUTATION_SCHEMA;
  version: typeof VX_MUTATION_VERSION;
  key: string;
  fingerprint: string;
  committedAt: number;
  expiresAt: number;
  response: MutationStoredResponse;
}

export type MutationClaim =
  | Readonly<{ status: 'acquired'; key: string; fingerprint: string; lease: string }>
  | Readonly<{ status: 'committed'; record: MutationLedgerRecord }>
  | Readonly<{ status: 'pending'; key: string; fingerprint: string }>
  | Readonly<{ status: 'conflict'; key: string; expectedFingerprint: string; actualFingerprint: string }>;

export interface MutationLedger {
  claim(key: string, fingerprint: string, ttlMs: number): MutationClaim | Promise<MutationClaim>;
  commit(claim: Extract<MutationClaim, { status: 'acquired' }>, response: MutationStoredResponse): void | Promise<void>;
  abort(claim: Extract<MutationClaim, { status: 'acquired' }>): void | Promise<void>;
  wait?(key: string, fingerprint: string, timeoutMs: number): MutationLedgerRecord | undefined | Promise<MutationLedgerRecord | undefined>;
  purgeExpired?(now?: number): void | Promise<void>;
}

interface PendingMutation {
  fingerprint: string;
  lease: string;
  expiresAt: number;
  waiters: Set<(record: MutationLedgerRecord | undefined) => void>;
}

/**
 * Process-local mutation ledger. It is safe against concurrent duplicate execution in one
 * application process. Deployments with multiple instances must provide a durable atomic
 * MutationLedger if they need replay protection across instances/restarts.
 */
export function createMemoryMutationLedger(options: { maxEntries?: number } = {}): MutationLedger {
  const maxEntries = normalizePositiveInteger(options.maxEntries ?? 10_000, 'maxEntries', 1, 100_000);
  const committed = new Map<string, MutationLedgerRecord>();
  const pending = new Map<string, PendingMutation>();

  const purge = (now = Date.now()): void => {
    for (const [key, record] of committed) if (record.expiresAt <= now) committed.delete(key);
    for (const [key, value] of pending) {
      if (value.expiresAt > now) continue;
      pending.delete(key);
      for (const resolve of value.waiters) resolve(undefined);
    }
    while (committed.size > maxEntries) committed.delete(committed.keys().next().value as string);
  };

  return {
    claim(key, fingerprint, ttlMs) {
      validateMutationLedgerKey(key);
      validateMutationFingerprint(fingerprint);
      const ttl = normalizePositiveInteger(ttlMs, 'ttlMs', 1_000, 7 * 24 * 60 * 60 * 1000);
      purge();
      const existing = committed.get(key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return Object.freeze({ status: 'conflict', key, expectedFingerprint: existing.fingerprint, actualFingerprint: fingerprint });
        }
        return Object.freeze({ status: 'committed', record: existing });
      }
      const active = pending.get(key);
      if (active) {
        if (active.fingerprint !== fingerprint) {
          return Object.freeze({ status: 'conflict', key, expectedFingerprint: active.fingerprint, actualFingerprint: fingerprint });
        }
        return Object.freeze({ status: 'pending', key, fingerprint });
      }
      const lease = cryptoRandomId();
      pending.set(key, { fingerprint, lease, expiresAt: Date.now() + ttl, waiters: new Set() });
      return Object.freeze({ status: 'acquired', key, fingerprint, lease });
    },
    commit(claim, response) {
      purge();
      const active = pending.get(claim.key);
      if (!active || active.lease !== claim.lease || active.fingerprint !== claim.fingerprint) {
        throw new Error(`Mutation lease '${claim.key}' is no longer owned by this execution.`);
      }
      const record: MutationLedgerRecord = Object.freeze({
        schema: VX_MUTATION_SCHEMA,
        version: VX_MUTATION_VERSION,
        key: claim.key,
        fingerprint: claim.fingerprint,
        committedAt: Date.now(),
        expiresAt: active.expiresAt,
        response: freezeStoredResponse(response)
      });
      pending.delete(claim.key);
      committed.set(claim.key, record);
      for (const resolve of active.waiters) resolve(record);
      purge();
    },
    abort(claim) {
      const active = pending.get(claim.key);
      if (!active || active.lease !== claim.lease) return;
      pending.delete(claim.key);
      for (const resolve of active.waiters) resolve(undefined);
    },
    wait(key, fingerprint, timeoutMs) {
      validateMutationLedgerKey(key);
      validateMutationFingerprint(fingerprint);
      const timeout = normalizePositiveInteger(timeoutMs, 'timeoutMs', 1, 30_000);
      purge();
      const record = committed.get(key);
      if (record) return Promise.resolve(record.fingerprint === fingerprint ? record : undefined);
      const active = pending.get(key);
      if (!active || active.fingerprint !== fingerprint) return Promise.resolve(undefined);
      return new Promise<MutationLedgerRecord | undefined>((resolve) => {
        let settled = false;
        const finish = (value: MutationLedgerRecord | undefined): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          active.waiters.delete(finish);
          resolve(value);
        };
        active.waiters.add(finish);
        const timer = setTimeout(() => finish(undefined), timeout);
      });
    },
    purgeExpired(now) { purge(now); }
  };
}

export function mutationLedgerKey(input: { applicationId?: string; scope: string; kind: MutationKind; operationId: string; mutationId: string }): string {
  const applicationId = cleanPart(input.applicationId ?? 'vx');
  const scope = cleanPart(input.scope);
  const operationId = cleanPart(input.operationId);
  const mutationId = normalizeMutationId(input.mutationId);
  return `${applicationId}:${input.kind}:${scope}:${operationId}:${mutationId}`;
}

export function normalizeMutationId(value: string): string {
  const normalized = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(normalized)) throw new TypeError('Mutation id must be 8-128 URL/header-safe characters.');
  if (normalized === '__proto__' || normalized === 'prototype' || normalized === 'constructor') throw new TypeError('Mutation id uses a reserved value.');
  return normalized;
}

export function mutationStoredResponse(response: Response, body: string): MutationStoredResponse {
  const headers: [string, string][] = [];
  for (const [name, value] of response.headers) {
    const lower = name.toLowerCase();
    if (lower === 'set-cookie' || lower === 'set-cookie2' || lower === 'content-length') continue;
    headers.push([lower, value]);
  }
  return freezeStoredResponse({ status: response.status, statusText: response.statusText, headers, body });
}

export function replayMutationResponse(record: MutationLedgerRecord, mutationId: string): Response {
  const headers = new Headers();
  for (const [name, value] of record.response.headers) headers.append(name, value);
  headers.set(VX_MUTATION_ID_HEADER, normalizeMutationId(mutationId));
  headers.set(VX_MUTATION_REPLAYED_HEADER, '1');
  headers.set('cache-control', 'no-store');
  return new Response(record.response.body || null, { status: record.response.status, statusText: record.response.statusText, headers });
}

function freezeStoredResponse(response: MutationStoredResponse): MutationStoredResponse {
  return Object.freeze({
    status: response.status,
    statusText: response.statusText,
    headers: Object.freeze(response.headers.map(([name, value]) => Object.freeze([name, value] as const))),
    body: response.body
  });
}

function validateMutationLedgerKey(value: string): void {
  if (!value || value.length > 1024 || /[\r\n\0]/.test(value)) throw new TypeError('Invalid mutation ledger key.');
}
function validateMutationFingerprint(value: string): void {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new TypeError('Mutation fingerprint must be a SHA-256 hex digest.');
}
function cleanPart(value: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 256 || /[\r\n\0]/.test(normalized)) throw new TypeError('Invalid mutation ledger key component.');
  return encodeURIComponent(normalized);
}
function normalizePositiveInteger(value: number, name: string, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new RangeError(`${name} must be an integer between ${minimum} and ${maximum}.`);
  return value;
}
function cryptoRandomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export async function mutationRequestFingerprint(input: { method: string; pathname: string; operationId: string; contentType?: string; body: ArrayBuffer | Uint8Array | string }): Promise<string> {
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`${input.method.toUpperCase()}\n${input.pathname}\n${input.operationId}\n${input.contentType ?? ''}\n`);
  const body = typeof input.body === 'string' ? encoder.encode(input.body) : input.body instanceof Uint8Array ? input.body : new Uint8Array(input.body);
  const combined = new Uint8Array(prefix.byteLength + body.byteLength);
  combined.set(prefix, 0);
  combined.set(body, prefix.byteLength);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', combined);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
