import { readFileSync } from 'node:fs';
import { canonicalizeGovernanceValue, sha256Integrity } from './signing.js';
import { parseStrictGovernanceJson } from './json.js';
import {
  ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA,
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  type OrganizationGovernanceHistoryRecord,
  type OrganizationGovernanceState
} from './types.js';

const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;

export function validateOrganizationGovernanceState(value: unknown): OrganizationGovernanceState {
  const raw = record(value, 'governance state');
  exact(raw, new Set(['schema','stateVersion','organization','policyEpoch','trustEpoch','bundleHash','policyFingerprint','trustStoreFingerprint','historySequence','historyHead','updatedAt']), 'governance state');
  if (raw['schema'] !== ORGANIZATION_GOVERNANCE_STATE_SCHEMA || raw['stateVersion'] !== 1) throw new TypeError('VX governance state schema/version is unsupported.');
  return Object.freeze({
    schema: ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
    stateVersion: 1,
    organization: text(raw['organization'], 'state.organization', 256),
    policyEpoch: positive(raw['policyEpoch'], 'state.policyEpoch'),
    trustEpoch: positive(raw['trustEpoch'], 'state.trustEpoch'),
    bundleHash: hash(raw['bundleHash'], 'state.bundleHash'),
    policyFingerprint: hash(raw['policyFingerprint'], 'state.policyFingerprint'),
    trustStoreFingerprint: hash(raw['trustStoreFingerprint'], 'state.trustStoreFingerprint'),
    historySequence: nonNegative(raw['historySequence'], 'state.historySequence'),
    historyHead: raw['historyHead'] === null ? null : hash(raw['historyHead'], 'state.historyHead'),
    updatedAt: iso(raw['updatedAt'], 'state.updatedAt')
  });
}

export function validateOrganizationGovernanceHistoryRecord(value: unknown): OrganizationGovernanceHistoryRecord {
  const raw = record(value, 'history record');
  exact(raw, new Set(['schema','historyVersion','sequence','recordedAt','event','organization','policyEpoch','trustEpoch','bundleHash','policyFingerprint','trustStoreFingerprint','previousHash','hash']), 'history record');
  if (raw['schema'] !== ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA || raw['historyVersion'] !== 1) throw new TypeError('VX governance history schema/version is unsupported.');
  if (raw['event'] !== 'bundle-accepted' && raw['event'] !== 'evidence-created') throw new TypeError(`VX governance history event '${String(raw['event'])}' is unsupported.`);
  return Object.freeze({
    schema: ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA,
    historyVersion: 1,
    sequence: positive(raw['sequence'], 'history.sequence'),
    recordedAt: iso(raw['recordedAt'], 'history.recordedAt'),
    event: raw['event'],
    organization: text(raw['organization'], 'history.organization', 256),
    policyEpoch: positive(raw['policyEpoch'], 'history.policyEpoch'),
    trustEpoch: positive(raw['trustEpoch'], 'history.trustEpoch'),
    bundleHash: hash(raw['bundleHash'], 'history.bundleHash'),
    policyFingerprint: hash(raw['policyFingerprint'], 'history.policyFingerprint'),
    trustStoreFingerprint: hash(raw['trustStoreFingerprint'], 'history.trustStoreFingerprint'),
    previousHash: raw['previousHash'] === null ? null : hash(raw['previousHash'], 'history.previousHash'),
    hash: hash(raw['hash'], 'history.hash')
  });
}

export function createOrganizationGovernanceHistoryRecord(input: Omit<OrganizationGovernanceHistoryRecord, 'schema'|'historyVersion'|'hash'>): OrganizationGovernanceHistoryRecord {
  const unsigned = {
    schema: ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA,
    historyVersion: 1 as const,
    ...input
  };
  const digest = sha256Integrity(canonicalizeGovernanceValue(unsigned));
  return validateOrganizationGovernanceHistoryRecord({ ...unsigned, hash: digest });
}

export function verifyOrganizationGovernanceHistory(recordsInput: readonly unknown[]): Readonly<{ records: readonly OrganizationGovernanceHistoryRecord[]; sequence: number; head: string | null }> {
  let previousHash: string | null = null;
  const records = recordsInput.map((entry, index) => {
    const recordValue = validateOrganizationGovernanceHistoryRecord(entry);
    if (recordValue.sequence !== index + 1) throw new Error(`VX_GOVERNANCE_HISTORY_SEQUENCE_INVALID: Expected history sequence ${index + 1}, received ${recordValue.sequence}.`);
    if (recordValue.previousHash !== previousHash) throw new Error(`VX_GOVERNANCE_HISTORY_CHAIN_BROKEN: History record ${recordValue.sequence} has an invalid previousHash.`);
    const { hash: _hash, ...unsigned } = recordValue;
    const expected = sha256Integrity(canonicalizeGovernanceValue(unsigned));
    if (expected !== recordValue.hash) throw new Error(`VX_GOVERNANCE_HISTORY_TAMPERED: History record ${recordValue.sequence} hash is invalid.`);
    previousHash = recordValue.hash;
    return recordValue;
  });
  return Object.freeze({ records: Object.freeze(records), sequence: records.length, head: previousHash });
}

export function readOrganizationGovernanceHistory(file: string): Readonly<{ records: readonly OrganizationGovernanceHistoryRecord[]; sequence: number; head: string | null }> {
  const source = readFileSync(file, 'utf8');
  const lines = source.split(/\r?\n/u).filter((line) => line.trim().length > 0);
  if (lines.length > 100_000) throw new Error('VX_GOVERNANCE_HISTORY_TOO_LARGE: Governance history exceeds 100000 records.');
  return verifyOrganizationGovernanceHistory(lines.map((line) => parseStrictGovernanceJson(line)));
}

export function assertGovernanceStateMatches(
  state: OrganizationGovernanceState,
  current: { organization: string; policyEpoch: number; trustEpoch: number; bundleHash: string; policyFingerprint: string; trustStoreFingerprint: string },
  history?: { sequence: number; head: string | null },
  options: { allowAdvance?: boolean } = {}
): void {
  if (state.organization !== current.organization) throw new Error('VX_GOVERNANCE_STATE_ORGANIZATION_MISMATCH: Governance state belongs to another organization.');
  if (current.policyEpoch < state.policyEpoch || current.trustEpoch < state.trustEpoch) throw new Error(`VX_GOVERNANCE_ROLLBACK_DENIED: Distribution epoch ${current.policyEpoch}/${current.trustEpoch} is older than accepted state ${state.policyEpoch}/${state.trustEpoch}.`);
  if (current.policyEpoch > state.policyEpoch && !options.allowAdvance) {
    throw new Error(`VX_GOVERNANCE_STATE_BEHIND: Distribution policy epoch ${current.policyEpoch} has not been committed to governance state ${state.policyEpoch}. Run governance:sync through the authority-controlled path.`);
  }
  if (current.policyEpoch === state.policyEpoch) {
    if (current.trustEpoch !== state.trustEpoch || current.bundleHash !== state.bundleHash || current.policyFingerprint !== state.policyFingerprint || current.trustStoreFingerprint !== state.trustStoreFingerprint) {
      throw new Error('VX_GOVERNANCE_EPOCH_EQUIVOCATION: Current distribution conflicts with the previously accepted state at the same policy epoch.');
    }
  }
  if (history && (history.sequence !== state.historySequence || history.head !== state.historyHead)) {
    throw new Error('VX_GOVERNANCE_HISTORY_STATE_MISMATCH: Tamper-evident history does not match the externally accepted governance state.');
  }
}

function record(value: unknown, label: string): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX ${label} must be an object.`); const prototype = Object.getPrototypeOf(value); if (prototype !== Object.prototype && prototype !== null) throw new TypeError(`VX ${label} must use a plain object prototype.`); for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) if (descriptor.get || descriptor.set) throw new TypeError(`VX ${label} field '${key}' cannot be an accessor.`); return value as Record<string, unknown>; }
function exact(raw: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void { for (const key of Object.keys(raw)) if (!allowed.has(key)) throw new TypeError(`Unknown VX ${label} field '${key}'.`); }
function text(value: unknown, label: string, max: number): string { if (typeof value !== 'string' || !value.trim() || value.length > max || /[\0\r\n]/u.test(value)) throw new TypeError(`VX ${label} is invalid.`); return value; }
function positive(value: unknown, label: string): number { if (!Number.isSafeInteger(value) || Number(value) < 1) throw new TypeError(`VX ${label} must be a positive safe integer.`); return Number(value); }
function nonNegative(value: unknown, label: string): number { if (!Number.isSafeInteger(value) || Number(value) < 0) throw new TypeError(`VX ${label} must be a non-negative safe integer.`); return Number(value); }
function hash(value: unknown, label: string): string { const result = text(value, label, 128); if (!HASH.test(result)) throw new TypeError(`VX ${label} must be sha256 integrity.`); return result; }
function iso(value: unknown, label: string): string { const result = text(value, label, 64); const time = Date.parse(result); if (!Number.isFinite(time) || new Date(time).toISOString() !== result) throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`); return result; }
