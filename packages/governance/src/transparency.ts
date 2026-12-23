import {
  ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationTransparencyCheckpoint,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;

export interface OrganizationTransparencyCheckpointDraft {
  schema: typeof ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA;
  checkpointVersion: 1;
  issuedAt: string;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  bundleHash: string;
  trustStoreFingerprint: string;
  historySequence: number;
  historyHead: string | null;
}

export function createOrganizationTransparencyCheckpointDraft(input: Omit<OrganizationTransparencyCheckpointDraft, 'schema'|'checkpointVersion'>): OrganizationTransparencyCheckpointDraft {
  return normalizeDraft({ schema: ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA, checkpointVersion: 1, ...input });
}

export function signOrganizationTransparencyCheckpointDraft(value: unknown, signer: string, privateKey: string): OrganizationTransparencyCheckpoint {
  const draft = normalizeDraft(value);
  const signature = signCheckpointPayload(draft, signer, privateKey);
  return finalizeCheckpoint(draft, [signature]);
}

export async function signOrganizationTransparencyCheckpointDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationTransparencyCheckpoint> {
  const draft = normalizeDraft(value);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeCheckpoint(draft, [signature]);
}

export function authorizeOrganizationTransparencyCheckpoint(value: unknown, signer: string, privateKey: string): OrganizationTransparencyCheckpoint {
  const checkpoint = validateOrganizationTransparencyCheckpoint(value);
  const identity = safeIdentity(signer, 'checkpoint.signer');
  if (checkpoint.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNATURE_DUPLICATE: Checkpoint already has a signature from '${identity}'.`);
  const draft = checkpointDraft(checkpoint);
  const signature = signCheckpointPayload(draft, identity, privateKey);
  return finalizeCheckpoint(draft, [...checkpoint.signatures, signature]);
}

export async function authorizeOrganizationTransparencyCheckpointWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationTransparencyCheckpoint> {
  const checkpoint = validateOrganizationTransparencyCheckpoint(value);
  const identity = safeIdentity(provider.signer, 'checkpoint.signer');
  if (checkpoint.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNATURE_DUPLICATE: Checkpoint already has a signature from '${identity}'.`);
  const draft = checkpointDraft(checkpoint);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeCheckpoint(draft, [...checkpoint.signatures, signature]);
}

export function validateOrganizationTransparencyCheckpoint(value: unknown): OrganizationTransparencyCheckpoint {
  const raw = record(value, 'transparency checkpoint');
  exact(raw, new Set(['schema','checkpointVersion','issuedAt','organization','policyEpoch','trustEpoch','bundleHash','trustStoreFingerprint','historySequence','historyHead','signatures','digestAlgorithm','digest']), 'transparency checkpoint');
  const draft = normalizeDraft({ schema: raw['schema'], checkpointVersion: raw['checkpointVersion'], issuedAt: raw['issuedAt'], organization: raw['organization'], policyEpoch: raw['policyEpoch'], trustEpoch: raw['trustEpoch'], bundleHash: raw['bundleHash'], trustStoreFingerprint: raw['trustStoreFingerprint'], historySequence: raw['historySequence'], historyHead: raw['historyHead'] });
  if (raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX transparency checkpoint digestAlgorithm must be sha256.');
  const signatures = signaturesArray(raw['signatures'], 'checkpoint.signatures');
  const digest = integrity(raw['digest'], 'checkpoint.digest');
  const expected = checkpointDigest(draft, signatures);
  if (digest !== expected) throw new Error('VX_GOVERNANCE_TRANSPARENCY_TAMPERED: Transparency checkpoint digest is invalid.');
  return Object.freeze({ ...draft, signatures, digestAlgorithm: 'sha256', digest });
}

export function verifyOrganizationTransparencyCheckpoint(
  value: unknown,
  options: {
    trustStore: OrganizationTrustStore;
    expected?: Partial<Pick<OrganizationTransparencyCheckpoint, 'organization'|'policyEpoch'|'trustEpoch'|'bundleHash'|'trustStoreFingerprint'|'historySequence'|'historyHead'>>;
  }
): OrganizationTransparencyCheckpoint {
  const checkpoint = validateOrganizationTransparencyCheckpoint(value);
  const trustStore = validateOrganizationTrustStore(options.trustStore);
  const witnesses = trustStore.transparency;
  if (!witnesses) throw new Error('VX_GOVERNANCE_TRANSPARENCY_TRUST_REQUIRED: Trust store does not define transparency witnesses.');
  const payload = canonicalizeGovernanceValue(checkpointDraft(checkpoint));
  const seen = new Set<string>();
  const validSigners: string[] = [];
  let valid = 0;
  for (const signature of checkpoint.signatures) {
    if (seen.has(signature.signer)) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNATURE_DUPLICATE: Duplicate witness '${signature.signer}'.`);
    seen.add(signature.signer);
    const key = ownString(witnesses.publicKeys, signature.signer);
    if (!key) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNER_DENIED: Witness '${signature.signer}' is not trusted by the active trust store.`);
    if (!verifyDetachedEd25519(payload, signature.signature, key)) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNATURE_INVALID: Witness '${signature.signer}' signature is invalid.`);
    valid += 1;
    validSigners.push(signature.signer);
  }
  if (valid < witnesses.threshold) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_QUORUM_NOT_MET: Checkpoint has ${valid} valid witness signatures; ${witnesses.threshold} required.`);
  assertOrganizationRegionalQuorum(validSigners, witnesses.federation, 'VX_GOVERNANCE_TRANSPARENCY_FEDERATION_NOT_MET', 'Transparency checkpoint');
  if (options.expected) assertExpected(checkpoint, options.expected);
  return checkpoint;
}

function finalizeCheckpoint(draft: OrganizationTransparencyCheckpointDraft, signatures: readonly OrganizationAuthoritySignature[]): OrganizationTransparencyCheckpoint {
  const normalized = Object.freeze([...signatures].sort((left, right) => left.signer.localeCompare(right.signer)));
  const digest = checkpointDigest(draft, normalized);
  return validateOrganizationTransparencyCheckpoint({ ...draft, signatures: normalized, digestAlgorithm: 'sha256', digest });
}
function checkpointDigest(draft: OrganizationTransparencyCheckpointDraft, signatures: readonly OrganizationAuthoritySignature[]): string {
  return sha256Integrity(canonicalizeGovernanceValue({ ...draft, signatures, digestAlgorithm: 'sha256' }));
}
function signCheckpointPayload(draft: OrganizationTransparencyCheckpointDraft, signer: string, privateKey: string): OrganizationAuthoritySignature {
  const identity = safeIdentity(signer, 'checkpoint.signer');
  return Object.freeze({ signer: identity, signatureAlgorithm: 'ed25519', signature: signDetachedEd25519(canonicalizeGovernanceValue(draft), privateKey) });
}
function checkpointDraft(value: OrganizationTransparencyCheckpoint): OrganizationTransparencyCheckpointDraft {
  const { signatures: _signatures, digestAlgorithm: _algorithm, digest: _digest, ...draft } = value;
  return draft;
}
function normalizeDraft(value: unknown): OrganizationTransparencyCheckpointDraft {
  const raw = record(value, 'transparency checkpoint draft');
  const allowed = new Set(['schema','checkpointVersion','issuedAt','organization','policyEpoch','trustEpoch','bundleHash','trustStoreFingerprint','historySequence','historyHead']);
  for (const key of Object.keys(raw)) if (!allowed.has(key)) throw new TypeError(`Unknown VX transparency checkpoint draft field '${key}'.`);
  if (raw['schema'] !== ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA || raw['checkpointVersion'] !== 1) throw new TypeError('VX transparency checkpoint schema/version is unsupported.');
  return Object.freeze({
    schema: ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA,
    checkpointVersion: 1,
    issuedAt: canonicalTime(raw['issuedAt'], 'checkpoint.issuedAt'),
    organization: safeText(raw['organization'], 'checkpoint.organization', 256),
    policyEpoch: positive(raw['policyEpoch'], 'checkpoint.policyEpoch'),
    trustEpoch: positive(raw['trustEpoch'], 'checkpoint.trustEpoch'),
    bundleHash: integrity(raw['bundleHash'], 'checkpoint.bundleHash'),
    trustStoreFingerprint: integrity(raw['trustStoreFingerprint'], 'checkpoint.trustStoreFingerprint'),
    historySequence: nonNegative(raw['historySequence'], 'checkpoint.historySequence'),
    historyHead: raw['historyHead'] === null ? null : integrity(raw['historyHead'], 'checkpoint.historyHead')
  });
}
function signaturesArray(value: unknown, label: string): readonly OrganizationAuthoritySignature[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 64) throw new TypeError(`VX ${label} must contain 1..64 signatures.`);
  const seen = new Set<string>();
  return Object.freeze(value.map((entry, index) => {
    const raw = record(entry, `${label}[${index}]`); exact(raw, new Set(['signer','signatureAlgorithm','signature']), `${label}[${index}]`);
    const signer = safeIdentity(raw['signer'], `${label}[${index}].signer`);
    if (seen.has(signer)) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_SIGNATURE_DUPLICATE: Duplicate witness '${signer}'.`);
    seen.add(signer);
    if (raw['signatureAlgorithm'] !== 'ed25519') throw new TypeError(`VX ${label}[${index}].signatureAlgorithm must be ed25519.`);
    return Object.freeze({ signer, signatureAlgorithm: 'ed25519' as const, signature: signature64(raw['signature'], `${label}[${index}].signature`) });
  }));
}
function assertExpected(checkpoint: OrganizationTransparencyCheckpoint, expected: NonNullable<Parameters<typeof verifyOrganizationTransparencyCheckpoint>[1]['expected']>): void {
  for (const key of ['organization','policyEpoch','trustEpoch','bundleHash','trustStoreFingerprint','historySequence','historyHead'] as const) {
    if (expected[key] !== undefined && checkpoint[key] !== expected[key]) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_STATE_MISMATCH: Checkpoint ${key} does not match the expected governance state.`);
  }
}
function record(value: unknown, label: string): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX ${label} must be an object.`); const p=Object.getPrototypeOf(value); if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`); for(const [key,d] of Object.entries(Object.getOwnPropertyDescriptors(value))) if(d.get||d.set) throw new TypeError(`VX ${label} field '${key}' cannot be an accessor.`); return value as Record<string,unknown>; }
function exact(raw: Record<string,unknown>, allowed: ReadonlySet<string>, label: string): void { for(const key of Object.keys(raw)) if(!allowed.has(key)) throw new TypeError(`Unknown VX ${label} field '${key}'.`); }
function safeText(value: unknown, label: string, max: number): string { if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value)) throw new TypeError(`VX ${label} is invalid.`); return value; }
function safeIdentity(value: unknown, label: string): string { const text=safeText(value,label,256); if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`); return text; }
function positive(value: unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<1)throw new TypeError(`VX ${label} must be a positive safe integer.`);return Number(value);}
function nonNegative(value: unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw new TypeError(`VX ${label} must be a non-negative safe integer.`);return Number(value);}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const time=Date.parse(text);if(!Number.isFinite(time)||new Date(time).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function signature64(value: unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(recordValue:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(recordValue,key))return undefined;const d=Object.getOwnPropertyDescriptor(recordValue,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
