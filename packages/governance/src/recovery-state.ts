import { open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  ORGANIZATION_RECOVERY_STATE_SCHEMA,
  type OrganizationRecoveryCeremony,
  type OrganizationRecoveryState,
  type OrganizationRecoveryStateStatus,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity } from './signing.js';
import { verifyOrganizationRecoveryCeremony } from './recovery-ceremony.js';
import { parseStrictGovernanceJson } from './json.js';

export interface OrganizationRecoveryStateTransition {
  status: OrganizationRecoveryStateStatus;
  updatedAt: string;
  recoveredBundleHash?: string;
  transparencyCheckpointDigest?: string;
  reason?: string;
}

export function createOrganizationRecoveryState(ceremonyInput: unknown, options: { trustStore: OrganizationTrustStore; updatedAt?: string }): OrganizationRecoveryState {
  const ceremony = verifyOrganizationRecoveryCeremony(ceremonyInput, { trustStore: options.trustStore });
  const updatedAt = canonicalTime(options.updatedAt ?? ceremony.performedAt, 'recoveryState.updatedAt');
  if (Date.parse(updatedAt) < Date.parse(ceremony.performedAt)) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_TIME_INVALID: Recovery state cannot predate its ceremony.');
  return finalize({
    schema: ORGANIZATION_RECOVERY_STATE_SCHEMA,
    stateVersion: 1,
    recoveryId: ceremony.recoveryId,
    organization: ceremony.organization,
    status: 'authorized',
    revision: 0,
    updatedAt,
    ceremonyDigest: ceremony.digest,
    candidateTrustStoreFingerprint: ceremony.candidateTrustStoreFingerprint,
    ticket: ceremony.ticket,
    previousStateDigest: null
  });
}

export function transitionOrganizationRecoveryState(currentInput: unknown, transition: OrganizationRecoveryStateTransition): OrganizationRecoveryState {
  const current = validateOrganizationRecoveryState(currentInput);
  const nextStatus = transition.status;
  const allowed: Readonly<Record<OrganizationRecoveryStateStatus, readonly OrganizationRecoveryStateStatus[]>> = {
    authorized: ['applying', 'aborted'],
    applying: ['committed', 'aborted'],
    committed: [],
    aborted: []
  };
  if (!allowed[current.status].includes(nextStatus)) throw new Error(`VX_GOVERNANCE_RECOVERY_STATE_TRANSITION_DENIED: '${current.status}' cannot transition to '${nextStatus}'.`);
  const updatedAt = canonicalTime(transition.updatedAt, 'recoveryState.updatedAt');
  if (Date.parse(updatedAt) <= Date.parse(current.updatedAt)) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_TIME_INVALID: Recovery state timestamps must strictly increase.');
  const recoveredBundleHash = transition.recoveredBundleHash === undefined ? current.recoveredBundleHash : integrity(transition.recoveredBundleHash, 'recoveryState.recoveredBundleHash');
  const transparencyCheckpointDigest = transition.transparencyCheckpointDigest === undefined ? current.transparencyCheckpointDigest : integrity(transition.transparencyCheckpointDigest, 'recoveryState.transparencyCheckpointDigest');
  if (nextStatus === 'committed' && !recoveredBundleHash) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_COMMIT_INCOMPLETE: committed recovery requires recoveredBundleHash.');
  const reason = transition.reason === undefined ? current.reason : text(transition.reason, 'recoveryState.reason', 512);
  return finalize({
    schema: ORGANIZATION_RECOVERY_STATE_SCHEMA,
    stateVersion: 1,
    recoveryId: current.recoveryId,
    organization: current.organization,
    status: nextStatus,
    revision: current.revision + 1,
    updatedAt,
    ceremonyDigest: current.ceremonyDigest,
    candidateTrustStoreFingerprint: current.candidateTrustStoreFingerprint,
    ticket: current.ticket,
    previousStateDigest: current.digest,
    ...(recoveredBundleHash ? { recoveredBundleHash } : {}),
    ...(transparencyCheckpointDigest ? { transparencyCheckpointDigest } : {}),
    ...(reason ? { reason } : {})
  });
}

export function validateOrganizationRecoveryState(value: unknown): OrganizationRecoveryState {
  const raw = record(value, 'recovery state');
  exact(raw, new Set(['schema','stateVersion','recoveryId','organization','status','revision','updatedAt','ceremonyDigest','candidateTrustStoreFingerprint','ticket','previousStateDigest','recoveredBundleHash','transparencyCheckpointDigest','reason','digestAlgorithm','digest']), 'recovery state');
  if (raw['schema'] !== ORGANIZATION_RECOVERY_STATE_SCHEMA || raw['stateVersion'] !== 1) throw new TypeError('VX recovery state schema/version is unsupported.');
  const status = recoveryStatus(raw['status']);
  const base = {
    schema: ORGANIZATION_RECOVERY_STATE_SCHEMA,
    stateVersion: 1 as const,
    recoveryId: text(raw['recoveryId'], 'recoveryState.recoveryId', 128),
    organization: text(raw['organization'], 'recoveryState.organization', 256),
    status,
    revision: nonNegative(raw['revision'], 'recoveryState.revision'),
    updatedAt: canonicalTime(raw['updatedAt'], 'recoveryState.updatedAt'),
    ceremonyDigest: integrity(raw['ceremonyDigest'], 'recoveryState.ceremonyDigest'),
    candidateTrustStoreFingerprint: integrity(raw['candidateTrustStoreFingerprint'], 'recoveryState.candidateTrustStoreFingerprint'),
    ticket: text(raw['ticket'], 'recoveryState.ticket', 256),
    previousStateDigest: raw['previousStateDigest'] === null ? null : integrity(raw['previousStateDigest'], 'recoveryState.previousStateDigest'),
    ...(raw['recoveredBundleHash'] === undefined ? {} : { recoveredBundleHash: integrity(raw['recoveredBundleHash'], 'recoveryState.recoveredBundleHash') }),
    ...(raw['transparencyCheckpointDigest'] === undefined ? {} : { transparencyCheckpointDigest: integrity(raw['transparencyCheckpointDigest'], 'recoveryState.transparencyCheckpointDigest') }),
    ...(raw['reason'] === undefined ? {} : { reason: text(raw['reason'], 'recoveryState.reason', 512) })
  };
  if (raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX recovery state digestAlgorithm must be sha256.');
  const digest = integrity(raw['digest'], 'recoveryState.digest');
  const expected = digestState(base);
  if (digest !== expected) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_TAMPERED: Recovery state digest is invalid.');
  if (base.revision === 0 && base.previousStateDigest !== null) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_INVALID: Revision 0 must not have previousStateDigest.');
  if (base.revision > 0 && base.previousStateDigest === null) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_INVALID: Nonzero revision requires previousStateDigest.');
  if (base.status === 'committed' && !base.recoveredBundleHash) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_COMMIT_INCOMPLETE: committed recovery requires recoveredBundleHash.');
  return Object.freeze({ ...base, digestAlgorithm: 'sha256', digest });
}

export function verifyOrganizationRecoveryState(value: unknown, ceremonyInput: unknown, trustStore: OrganizationTrustStore): OrganizationRecoveryState {
  const state = validateOrganizationRecoveryState(value);
  const ceremony = verifyOrganizationRecoveryCeremony(ceremonyInput, { trustStore });
  assertCeremonyBinding(state, ceremony);
  if (Date.parse(state.updatedAt) < Date.parse(ceremony.performedAt)) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_TIME_INVALID: Recovery state predates its ceremony.');
  return state;
}

export function verifyOrganizationRecoveryStateChain(statesInput: readonly unknown[], ceremonyInput: unknown, trustStore: OrganizationTrustStore): readonly OrganizationRecoveryState[] {
  if (!Array.isArray(statesInput) || statesInput.length === 0) throw new TypeError('VX recovery state chain must contain at least one state.');
  const ceremony = verifyOrganizationRecoveryCeremony(ceremonyInput, { trustStore });
  const states = statesInput.map(validateOrganizationRecoveryState);
  const first = states[0]!;
  if (first.revision !== 0 || first.status !== 'authorized' || first.previousStateDigest !== null) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_INVALID: Chain must start at authorized revision 0.');
  assertCeremonyBinding(first, ceremony);
  for (let i = 1; i < states.length; i += 1) {
    const previous = states[i - 1]!, current = states[i]!;
    if (current.recoveryId !== first.recoveryId || current.organization !== first.organization || current.ceremonyDigest !== first.ceremonyDigest || current.candidateTrustStoreFingerprint !== first.candidateTrustStoreFingerprint || current.ticket !== first.ticket) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_IDENTITY_CHANGED: Immutable recovery state fields changed.');
    if (current.revision !== previous.revision + 1 || current.previousStateDigest !== previous.digest) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_INVALID: Revision/hash chain is discontinuous.');
    if (Date.parse(current.updatedAt) <= Date.parse(previous.updatedAt)) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_TIME_INVALID: Recovery state timestamps are not strictly increasing.');
    const expected = transitionOrganizationRecoveryState(previous, { status: current.status, updatedAt: current.updatedAt, ...(current.recoveredBundleHash ? { recoveredBundleHash: current.recoveredBundleHash } : {}), ...(current.transparencyCheckpointDigest ? { transparencyCheckpointDigest: current.transparencyCheckpointDigest } : {}), ...(current.reason ? { reason: current.reason } : {}) });
    if (expected.digest !== current.digest) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CHAIN_INVALID: State is not a valid transition from its predecessor.');
  }
  return Object.freeze(states);
}

export async function readOrganizationRecoveryStateFile(pathInput: string): Promise<OrganizationRecoveryState | null> {
  try {
    const source = await readFile(resolve(pathInput), 'utf8');
    return validateOrganizationRecoveryState(parseStrictGovernanceJson(source));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Atomic compare-and-swap persistence. expectedDigest=null means the state file must not exist. */
export async function writeOrganizationRecoveryStateFile(pathInput: string, stateInput: unknown, expectedDigest: string | null): Promise<OrganizationRecoveryState> {
  const path = resolve(pathInput);
  const state = validateOrganizationRecoveryState(stateInput);
  const current = await readOrganizationRecoveryStateFile(path);
  if ((current?.digest ?? null) !== expectedDigest) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CAS_FAILED: Recovery state changed since it was read.');
  const temp = resolve(dirname(path), `.${path.split(/[\\/]/u).pop()}.${process.pid}.${Date.now()}.tmp`);
  const handle = await open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temp, path);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
  return state;
}

function finalize(base: Omit<OrganizationRecoveryState, 'digestAlgorithm'|'digest'>): OrganizationRecoveryState {
  return Object.freeze({ ...base, digestAlgorithm: 'sha256', digest: digestState(base) });
}
function digestState(base: Omit<OrganizationRecoveryState, 'digestAlgorithm'|'digest'>): string { return sha256Integrity(canonicalizeGovernanceValue({ ...base, digestAlgorithm: 'sha256' })); }
function assertCeremonyBinding(state: OrganizationRecoveryState, ceremony: OrganizationRecoveryCeremony): void { if (state.recoveryId !== ceremony.recoveryId || state.organization !== ceremony.organization || state.ceremonyDigest !== ceremony.digest || state.candidateTrustStoreFingerprint !== ceremony.candidateTrustStoreFingerprint || state.ticket !== ceremony.ticket) throw new Error('VX_GOVERNANCE_RECOVERY_STATE_CEREMONY_MISMATCH: Recovery state is not bound to the verified ceremony.'); }
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function text(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function canonicalTime(value:unknown,label:string):string{const v=text(value,label,64);const t=Date.parse(v);if(!Number.isFinite(t)||new Date(t).toISOString()!==v)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return v;}
function integrity(value:unknown,label:string):string{const v=text(value,label,128);if(!/^sha256-[A-Za-z0-9+/]{43}=$/u.test(v))throw new TypeError(`VX ${label} must be sha256 integrity.`);return v;}
function nonNegative(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw new TypeError(`VX ${label} must be a non-negative safe integer.`);return Number(value);}
function recoveryStatus(value:unknown):OrganizationRecoveryStateStatus{if(value!=='authorized'&&value!=='applying'&&value!=='committed'&&value!=='aborted')throw new TypeError('VX recoveryState.status is invalid.');return value;}
