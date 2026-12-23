import {
  ORGANIZATION_ROOT_CEREMONY_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationRootCeremony,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const CEREMONY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u;

export interface OrganizationRootCeremonyDraft {
  schema: typeof ORGANIZATION_ROOT_CEREMONY_SCHEMA;
  ceremonyVersion: 1;
  ceremonyId: string;
  performedAt: string;
  organization: string;
  policyEpoch: number;
  fromTrustEpoch: number;
  toTrustEpoch: number;
  candidateTrustStoreFingerprint: string;
}

export function createOrganizationRootCeremonyDraft(input: Omit<OrganizationRootCeremonyDraft, 'schema'|'ceremonyVersion'>): OrganizationRootCeremonyDraft {
  return normalizeDraft({ schema: ORGANIZATION_ROOT_CEREMONY_SCHEMA, ceremonyVersion: 1, ...input });
}

export function signOrganizationRootCeremonyDraft(value: unknown, signer: string, privateKey: string): OrganizationRootCeremony {
  const draft = normalizeDraft(value);
  return finalizeCeremony(draft, [signatureFor(draft, signer, privateKey)]);
}

export async function signOrganizationRootCeremonyDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationRootCeremony> {
  const draft = normalizeDraft(value);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeCeremony(draft, [signature]);
}

export function authorizeOrganizationRootCeremony(value: unknown, signer: string, privateKey: string): OrganizationRootCeremony {
  const ceremony = validateOrganizationRootCeremony(value);
  const identity = safeIdentity(signer, 'rootCeremony.signer');
  if (ceremony.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_SIGNATURE_DUPLICATE: Ceremony already has a signature from '${identity}'.`);
  return finalizeCeremony(ceremonyDraft(ceremony), [...ceremony.signatures, signatureFor(ceremonyDraft(ceremony), identity, privateKey)]);
}

export async function authorizeOrganizationRootCeremonyWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationRootCeremony> {
  const ceremony = validateOrganizationRootCeremony(value);
  const identity = safeIdentity(provider.signer, 'rootCeremony.signer');
  if (ceremony.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_SIGNATURE_DUPLICATE: Ceremony already has a signature from '${identity}'.`);
  const draft = ceremonyDraft(ceremony);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeCeremony(draft, [...ceremony.signatures, signature]);
}

export function validateOrganizationRootCeremony(value: unknown): OrganizationRootCeremony {
  const raw = record(value, 'root ceremony');
  exact(raw, new Set(['schema','ceremonyVersion','ceremonyId','performedAt','organization','policyEpoch','fromTrustEpoch','toTrustEpoch','candidateTrustStoreFingerprint','signatures','digestAlgorithm','digest']), 'root ceremony');
  const draft = normalizeDraft({
    schema: raw['schema'], ceremonyVersion: raw['ceremonyVersion'], ceremonyId: raw['ceremonyId'], performedAt: raw['performedAt'], organization: raw['organization'],
    policyEpoch: raw['policyEpoch'], fromTrustEpoch: raw['fromTrustEpoch'], toTrustEpoch: raw['toTrustEpoch'], candidateTrustStoreFingerprint: raw['candidateTrustStoreFingerprint']
  });
  if (raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX root ceremony digestAlgorithm must be sha256.');
  const signatures = signaturesArray(raw['signatures']);
  const digest = integrity(raw['digest'], 'rootCeremony.digest');
  if (digest !== ceremonyDigest(draft, signatures)) throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_TAMPERED: Root ceremony digest is invalid.');
  return Object.freeze({ ...draft, signatures, digestAlgorithm: 'sha256', digest });
}

export function verifyOrganizationRootCeremony(value: unknown, options: {
  trustStore: OrganizationTrustStore;
  expected?: Partial<Pick<OrganizationRootCeremony, 'organization'|'policyEpoch'|'fromTrustEpoch'|'toTrustEpoch'|'candidateTrustStoreFingerprint'>>;
}): OrganizationRootCeremony {
  const ceremony = validateOrganizationRootCeremony(value);
  const trustStore = validateOrganizationTrustStore(options.trustStore);
  const roots = trustStore.rootCeremony;
  if (!roots) throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_TRUST_REQUIRED: Previous trust store does not define offline root-ceremony authority.');
  const payload = canonicalizeGovernanceValue(ceremonyDraft(ceremony));
  const validSigners: string[] = [];
  for (const signature of ceremony.signatures) {
    const key = ownString(roots.publicKeys, signature.signer);
    if (!key) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_SIGNER_DENIED: Root-ceremony signer '${signature.signer}' is not trusted.`);
    if (!verifyDetachedEd25519(payload, signature.signature, key)) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_SIGNATURE_INVALID: Signature from '${signature.signer}' is invalid.`);
    validSigners.push(signature.signer);
  }
  if (validSigners.length < roots.threshold) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_QUORUM_NOT_MET: Ceremony has ${validSigners.length} valid signatures; ${roots.threshold} required.`);
  assertOrganizationRegionalQuorum(validSigners, roots.federation, 'VX_GOVERNANCE_ROOT_CEREMONY_FEDERATION_NOT_MET', 'Root ceremony');
  if (options.expected) {
    for (const key of ['organization','policyEpoch','fromTrustEpoch','toTrustEpoch','candidateTrustStoreFingerprint'] as const) {
      if (options.expected[key] !== undefined && ceremony[key] !== options.expected[key]) throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_STATE_MISMATCH: Ceremony ${key} does not match the trust rotation.`);
    }
  }
  if (ceremony.toTrustEpoch !== ceremony.fromTrustEpoch + 1) throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_EPOCH_INVALID: Root ceremony must authorize exactly one trust-epoch transition.');
  return ceremony;
}

function finalizeCeremony(draft: OrganizationRootCeremonyDraft, signatures: readonly OrganizationAuthoritySignature[]): OrganizationRootCeremony {
  const normalized = Object.freeze([...signatures].sort((a,b)=>a.signer.localeCompare(b.signer)));
  return validateOrganizationRootCeremony({ ...draft, signatures: normalized, digestAlgorithm: 'sha256', digest: ceremonyDigest(draft, normalized) });
}
function ceremonyDigest(draft: OrganizationRootCeremonyDraft, signatures: readonly OrganizationAuthoritySignature[]): string { return sha256Integrity(canonicalizeGovernanceValue({ ...draft, signatures, digestAlgorithm: 'sha256' })); }
function signatureFor(draft: OrganizationRootCeremonyDraft, signer: string, privateKey: string): OrganizationAuthoritySignature { const identity=safeIdentity(signer,'rootCeremony.signer'); return Object.freeze({ signer: identity, signatureAlgorithm:'ed25519', signature:signDetachedEd25519(canonicalizeGovernanceValue(draft),privateKey) }); }
function ceremonyDraft(value: OrganizationRootCeremony): OrganizationRootCeremonyDraft { const {signatures:_s,digestAlgorithm:_a,digest:_d,...draft}=value; return draft; }
function normalizeDraft(value: unknown): OrganizationRootCeremonyDraft {
  const raw=record(value,'root ceremony draft'); exact(raw,new Set(['schema','ceremonyVersion','ceremonyId','performedAt','organization','policyEpoch','fromTrustEpoch','toTrustEpoch','candidateTrustStoreFingerprint']),'root ceremony draft');
  if(raw['schema']!==ORGANIZATION_ROOT_CEREMONY_SCHEMA||raw['ceremonyVersion']!==1)throw new TypeError('VX root ceremony schema/version is unsupported.');
  const ceremonyId=safeText(raw['ceremonyId'],'rootCeremony.ceremonyId',128); if(!CEREMONY_ID.test(ceremonyId))throw new TypeError('VX root ceremony ceremonyId is invalid.');
  const fromTrustEpoch=positive(raw['fromTrustEpoch'],'rootCeremony.fromTrustEpoch'); const toTrustEpoch=positive(raw['toTrustEpoch'],'rootCeremony.toTrustEpoch');
  if(toTrustEpoch!==fromTrustEpoch+1)throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_EPOCH_INVALID: Root ceremony must advance exactly one trust epoch.');
  return Object.freeze({schema:ORGANIZATION_ROOT_CEREMONY_SCHEMA,ceremonyVersion:1,ceremonyId,performedAt:canonicalTime(raw['performedAt'],'rootCeremony.performedAt'),organization:safeText(raw['organization'],'rootCeremony.organization',256),policyEpoch:positive(raw['policyEpoch'],'rootCeremony.policyEpoch'),fromTrustEpoch,toTrustEpoch,candidateTrustStoreFingerprint:integrity(raw['candidateTrustStoreFingerprint'],'rootCeremony.candidateTrustStoreFingerprint')});
}
function signaturesArray(value:unknown):readonly OrganizationAuthoritySignature[]{if(!Array.isArray(value)||value.length===0||value.length>64)throw new TypeError('VX root ceremony signatures must contain 1..64 entries.');const seen=new Set<string>();return Object.freeze(value.map((entry,index)=>{const raw=record(entry,`rootCeremony.signatures[${index}]`);exact(raw,new Set(['signer','signatureAlgorithm','signature']),`rootCeremony.signatures[${index}]`);const signer=safeIdentity(raw['signer'],`rootCeremony.signatures[${index}].signer`);if(seen.has(signer))throw new Error(`VX_GOVERNANCE_ROOT_CEREMONY_SIGNATURE_DUPLICATE: Duplicate signer '${signer}'.`);seen.add(signer);if(raw['signatureAlgorithm']!=='ed25519')throw new TypeError('VX root ceremony signatureAlgorithm must be ed25519.');return Object.freeze({signer,signatureAlgorithm:'ed25519' as const,signature:signature64(raw['signature'],`rootCeremony.signatures[${index}].signature`)});}));}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const [k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function positive(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<1)throw new TypeError(`VX ${label} must be a positive safe integer.`);return Number(value);}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const t=Date.parse(text);if(!Number.isFinite(t)||new Date(t).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function signature64(value:unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
