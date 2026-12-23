import {
  ORGANIZATION_RECOVERY_CEREMONY_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationRecoveryCeremony,
  type OrganizationRecoveryReason,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const RECOVERY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u;
const REASONS = new Set<OrganizationRecoveryReason>(['authority-loss','authority-compromise','regional-disaster','control-plane-loss']);

export interface OrganizationRecoveryCeremonyDraft {
  schema: typeof ORGANIZATION_RECOVERY_CEREMONY_SCHEMA;
  ceremonyVersion: 1;
  recoveryId: string;
  performedAt: string;
  organization: string;
  policyEpoch: number;
  fromTrustEpoch: number;
  toTrustEpoch: number;
  lastKnownGoodBundleHash: string;
  lastKnownGoodCheckpointDigest?: string;
  candidateTrustStoreFingerprint: string;
  reason: OrganizationRecoveryReason;
  ticket: string;
}

export function createOrganizationRecoveryCeremonyDraft(input: Omit<OrganizationRecoveryCeremonyDraft,'schema'|'ceremonyVersion'>): OrganizationRecoveryCeremonyDraft {
  return normalizeDraft({ schema: ORGANIZATION_RECOVERY_CEREMONY_SCHEMA, ceremonyVersion: 1, ...input });
}

export function signOrganizationRecoveryCeremonyDraft(value: unknown, signer: string, privateKey: string): OrganizationRecoveryCeremony {
  const draft = normalizeDraft(value);
  return finalize(draft, [signFor(draft, signer, privateKey)]);
}

export async function signOrganizationRecoveryCeremonyDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationRecoveryCeremony> {
  const draft = normalizeDraft(value);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalize(draft, [signature]);
}

export function authorizeOrganizationRecoveryCeremony(value: unknown, signer: string, privateKey: string): OrganizationRecoveryCeremony {
  const ceremony = validateOrganizationRecoveryCeremony(value);
  const identity = safeIdentity(signer, 'recovery.signer');
  if (ceremony.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_RECOVERY_SIGNATURE_DUPLICATE: Recovery ceremony already has a signature from '${identity}'.`);
  const draft = ceremonyDraft(ceremony);
  return finalize(draft, [...ceremony.signatures, signFor(draft, identity, privateKey)]);
}

export async function authorizeOrganizationRecoveryCeremonyWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationRecoveryCeremony> {
  const ceremony = validateOrganizationRecoveryCeremony(value);
  const identity = safeIdentity(provider.signer, 'recovery.signer');
  if (ceremony.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_RECOVERY_SIGNATURE_DUPLICATE: Recovery ceremony already has a signature from '${identity}'.`);
  const draft = ceremonyDraft(ceremony);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalize(draft, [...ceremony.signatures, signature]);
}

export function validateOrganizationRecoveryCeremony(value: unknown): OrganizationRecoveryCeremony {
  const raw = record(value, 'recovery ceremony');
  exact(raw, new Set(['schema','ceremonyVersion','recoveryId','performedAt','organization','policyEpoch','fromTrustEpoch','toTrustEpoch','lastKnownGoodBundleHash','lastKnownGoodCheckpointDigest','candidateTrustStoreFingerprint','reason','ticket','signatures','digestAlgorithm','digest']), 'recovery ceremony');
  const draft = normalizeDraft({
    schema: raw['schema'], ceremonyVersion: raw['ceremonyVersion'], recoveryId: raw['recoveryId'], performedAt: raw['performedAt'], organization: raw['organization'],
    policyEpoch: raw['policyEpoch'], fromTrustEpoch: raw['fromTrustEpoch'], toTrustEpoch: raw['toTrustEpoch'], lastKnownGoodBundleHash: raw['lastKnownGoodBundleHash'],
    lastKnownGoodCheckpointDigest: raw['lastKnownGoodCheckpointDigest'], candidateTrustStoreFingerprint: raw['candidateTrustStoreFingerprint'], reason: raw['reason'], ticket: raw['ticket']
  });
  if (raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX recovery ceremony digestAlgorithm must be sha256.');
  const signatures = signaturesArray(raw['signatures']);
  const digest = integrity(raw['digest'], 'recovery.digest');
  if (digest !== ceremonyDigest(draft, signatures)) throw new Error('VX_GOVERNANCE_RECOVERY_TAMPERED: Recovery ceremony digest is invalid.');
  return Object.freeze({ ...draft, signatures, digestAlgorithm: 'sha256', digest });
}

export function verifyOrganizationRecoveryCeremony(value: unknown, options: {
  trustStore: OrganizationTrustStore;
  expected?: Partial<Pick<OrganizationRecoveryCeremony,'organization'|'policyEpoch'|'fromTrustEpoch'|'toTrustEpoch'|'lastKnownGoodBundleHash'|'lastKnownGoodCheckpointDigest'|'candidateTrustStoreFingerprint'>>;
}): OrganizationRecoveryCeremony {
  const ceremony = validateOrganizationRecoveryCeremony(value);
  const trustStore = validateOrganizationTrustStore(options.trustStore);
  const recovery = trustStore.recovery;
  if (!recovery) throw new Error('VX_GOVERNANCE_RECOVERY_TRUST_REQUIRED: Previous trust store does not define an independent recovery authority.');
  const payload = canonicalizeGovernanceValue(ceremonyDraft(ceremony));
  const validSigners: string[] = [];
  for (const signature of ceremony.signatures) {
    const key = ownString(recovery.publicKeys, signature.signer);
    if (!key) throw new Error(`VX_GOVERNANCE_RECOVERY_SIGNER_DENIED: Recovery signer '${signature.signer}' is not trusted.`);
    if (!verifyDetachedEd25519(payload, signature.signature, key)) throw new Error(`VX_GOVERNANCE_RECOVERY_SIGNATURE_INVALID: Signature from '${signature.signer}' is invalid.`);
    validSigners.push(signature.signer);
  }
  if (validSigners.length < recovery.threshold) throw new Error(`VX_GOVERNANCE_RECOVERY_QUORUM_NOT_MET: Recovery ceremony has ${validSigners.length} valid signatures; ${recovery.threshold} required.`);
  assertOrganizationRegionalQuorum(validSigners, recovery.federation, 'VX_GOVERNANCE_RECOVERY_FEDERATION_NOT_MET', 'Recovery ceremony');
  if (ceremony.toTrustEpoch !== ceremony.fromTrustEpoch + 1) throw new Error('VX_GOVERNANCE_RECOVERY_EPOCH_INVALID: Recovery must advance exactly one trust epoch.');
  if (options.expected) {
    for (const key of ['organization','policyEpoch','fromTrustEpoch','toTrustEpoch','lastKnownGoodBundleHash','lastKnownGoodCheckpointDigest','candidateTrustStoreFingerprint'] as const) {
      if (options.expected[key] !== undefined && ceremony[key] !== options.expected[key]) throw new Error(`VX_GOVERNANCE_RECOVERY_STATE_MISMATCH: Recovery ${key} does not match the failover transition.`);
    }
  }
  return ceremony;
}

function finalize(draft: OrganizationRecoveryCeremonyDraft, signatures: readonly OrganizationAuthoritySignature[]): OrganizationRecoveryCeremony {
  const normalized = Object.freeze([...signatures].sort((a,b)=>a.signer.localeCompare(b.signer)));
  return validateOrganizationRecoveryCeremony({ ...draft, signatures: normalized, digestAlgorithm: 'sha256', digest: ceremonyDigest(draft, normalized) });
}
function ceremonyDigest(draft: OrganizationRecoveryCeremonyDraft, signatures: readonly OrganizationAuthoritySignature[]): string { return sha256Integrity(canonicalizeGovernanceValue({ ...draft, signatures, digestAlgorithm: 'sha256' })); }
function signFor(draft: OrganizationRecoveryCeremonyDraft, signer: string, privateKey: string): OrganizationAuthoritySignature { const identity=safeIdentity(signer,'recovery.signer'); return Object.freeze({ signer: identity, signatureAlgorithm:'ed25519', signature:signDetachedEd25519(canonicalizeGovernanceValue(draft),privateKey) }); }
function ceremonyDraft(value: OrganizationRecoveryCeremony): OrganizationRecoveryCeremonyDraft { const {signatures:_s,digestAlgorithm:_a,digest:_d,...draft}=value; return draft; }
function normalizeDraft(value: unknown): OrganizationRecoveryCeremonyDraft {
  const raw=record(value,'recovery ceremony draft'); exact(raw,new Set(['schema','ceremonyVersion','recoveryId','performedAt','organization','policyEpoch','fromTrustEpoch','toTrustEpoch','lastKnownGoodBundleHash','lastKnownGoodCheckpointDigest','candidateTrustStoreFingerprint','reason','ticket']),'recovery ceremony draft');
  if(raw['schema']!==ORGANIZATION_RECOVERY_CEREMONY_SCHEMA||raw['ceremonyVersion']!==1)throw new TypeError('VX recovery ceremony schema/version is unsupported.');
  const recoveryId=safeText(raw['recoveryId'],'recovery.recoveryId',128); if(!RECOVERY_ID.test(recoveryId))throw new TypeError('VX recovery recoveryId is invalid.');
  const fromTrustEpoch=positive(raw['fromTrustEpoch'],'recovery.fromTrustEpoch'); const toTrustEpoch=positive(raw['toTrustEpoch'],'recovery.toTrustEpoch'); if(toTrustEpoch!==fromTrustEpoch+1)throw new Error('VX_GOVERNANCE_RECOVERY_EPOCH_INVALID: Recovery must advance exactly one trust epoch.');
  const reason=raw['reason']; if(typeof reason!=='string'||!REASONS.has(reason as OrganizationRecoveryReason))throw new TypeError(`VX recovery reason '${String(reason)}' is unsupported.`);
  return Object.freeze({schema:ORGANIZATION_RECOVERY_CEREMONY_SCHEMA,ceremonyVersion:1,recoveryId,performedAt:canonicalTime(raw['performedAt'],'recovery.performedAt'),organization:safeText(raw['organization'],'recovery.organization',256),policyEpoch:positive(raw['policyEpoch'],'recovery.policyEpoch'),fromTrustEpoch,toTrustEpoch,lastKnownGoodBundleHash:integrity(raw['lastKnownGoodBundleHash'],'recovery.lastKnownGoodBundleHash'),...(raw['lastKnownGoodCheckpointDigest']===undefined?{}:{lastKnownGoodCheckpointDigest:integrity(raw['lastKnownGoodCheckpointDigest'],'recovery.lastKnownGoodCheckpointDigest')}),candidateTrustStoreFingerprint:integrity(raw['candidateTrustStoreFingerprint'],'recovery.candidateTrustStoreFingerprint'),reason:reason as OrganizationRecoveryReason,ticket:safeText(raw['ticket'],'recovery.ticket',256)});
}
function signaturesArray(value:unknown):readonly OrganizationAuthoritySignature[]{if(!Array.isArray(value)||value.length===0||value.length>64)throw new TypeError('VX recovery signatures must contain 1..64 entries.');const seen=new Set<string>();return Object.freeze(value.map((entry,index)=>{const raw=record(entry,`recovery.signatures[${index}]`);exact(raw,new Set(['signer','signatureAlgorithm','signature']),`recovery.signatures[${index}]`);const signer=safeIdentity(raw['signer'],`recovery.signatures[${index}].signer`);if(seen.has(signer))throw new Error(`VX_GOVERNANCE_RECOVERY_SIGNATURE_DUPLICATE: Duplicate signer '${signer}'.`);seen.add(signer);if(raw['signatureAlgorithm']!=='ed25519')throw new TypeError('VX recovery signatureAlgorithm must be ed25519.');return Object.freeze({signer,signatureAlgorithm:'ed25519' as const,signature:signature64(raw['signature'],`recovery.signatures[${index}].signature`)});}));}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function positive(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<1)throw new TypeError(`VX ${label} must be a positive safe integer.`);return Number(value);}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const t=Date.parse(text);if(!Number.isFinite(t)||new Date(t).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function signature64(value:unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
