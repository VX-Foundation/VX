import {
  ORGANIZATION_RELEASE_ATTESTATION_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationGovernanceEvidenceBundle,
  type OrganizationReleaseAttestation,
  type OrganizationReleaseMaterial,
  type OrganizationReleaseSbom,
  type OrganizationReleaseSubject,
  type OrganizationSbomFormat,
  type OrganizationBreakGlassAuthorization,
  type OrganizationTransparencyCheckpoint,
  type OrganizationTransparencyLogCheckpoint,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { evaluateOrganizationRegionalQuorum } from './federation.js';
import { verifyOrganizationTransparencyCheckpoint } from './transparency.js';
import { verifyOrganizationTransparencyLogCheckpoint } from './transparency-log.js';
import { verifyOrganizationBreakGlassAuthorization } from './break-glass.js';
import { verifyOrganizationGovernanceEvidenceBundle } from './evidence.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const SBOM_FORMATS = new Set<OrganizationSbomFormat>(['spdx-json','cyclonedx-json']);

export type OrganizationReleaseAttestationDraft = Omit<OrganizationReleaseAttestation, 'signatures'|'digestAlgorithm'|'digest'>;

export function createOrganizationReleaseAttestationDraft(input: Omit<OrganizationReleaseAttestationDraft, 'schema'|'attestationVersion'>): OrganizationReleaseAttestationDraft {
  return normalizeDraft({ schema: ORGANIZATION_RELEASE_ATTESTATION_SCHEMA, attestationVersion: 1, ...input });
}

export function signOrganizationReleaseAttestationDraft(value: unknown, signer: string, privateKey: string): OrganizationReleaseAttestation {
  const draft = normalizeDraft(value);
  const signature = signReleasePayload(draft, signer, privateKey);
  return finalizeAttestation(draft, [signature]);
}

export async function signOrganizationReleaseAttestationDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationReleaseAttestation> {
  const draft = normalizeDraft(value);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeAttestation(draft, [signature]);
}

export function authorizeOrganizationReleaseAttestation(value: unknown, signer: string, privateKey: string): OrganizationReleaseAttestation {
  const attestation = validateOrganizationReleaseAttestation(value);
  const identity = safeIdentity(signer, 'release.signer');
  if (attestation.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_RELEASE_SIGNATURE_DUPLICATE: Release attestation already has a signature from '${identity}'.`);
  const draft = attestationDraft(attestation);
  return finalizeAttestation(draft, [...attestation.signatures, signReleasePayload(draft, identity, privateKey)]);
}

export async function authorizeOrganizationReleaseAttestationWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationReleaseAttestation> {
  const attestation = validateOrganizationReleaseAttestation(value);
  const identity = safeIdentity(provider.signer, 'release.signer');
  if (attestation.signatures.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_RELEASE_SIGNATURE_DUPLICATE: Release attestation already has a signature from '${identity}'.`);
  const draft = attestationDraft(attestation);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return finalizeAttestation(draft, [...attestation.signatures, signature]);
}

export function validateOrganizationReleaseAttestation(value: unknown): OrganizationReleaseAttestation {
  const raw = record(value, 'release attestation');
  exact(raw, new Set(['schema','attestationVersion','generatedAt','organization','policyEpoch','trustEpoch','governanceEvidenceDigest','transparencyCheckpointDigest','transparencyLogCheckpointDigest','breakGlassAuthorizationDigest','subjects','sbom','provenance','signatures','digestAlgorithm','digest']), 'release attestation');
  const draft = normalizeDraft({ schema: raw['schema'], attestationVersion: raw['attestationVersion'], generatedAt: raw['generatedAt'], organization: raw['organization'], policyEpoch: raw['policyEpoch'], trustEpoch: raw['trustEpoch'], governanceEvidenceDigest: raw['governanceEvidenceDigest'], ...(raw['transparencyCheckpointDigest'] === undefined ? {} : { transparencyCheckpointDigest: raw['transparencyCheckpointDigest'] }), ...(raw['transparencyLogCheckpointDigest'] === undefined ? {} : { transparencyLogCheckpointDigest: raw['transparencyLogCheckpointDigest'] }), ...(raw['breakGlassAuthorizationDigest'] === undefined ? {} : { breakGlassAuthorizationDigest: raw['breakGlassAuthorizationDigest'] }), subjects: raw['subjects'], sbom: raw['sbom'], provenance: raw['provenance'] });
  if (raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX release attestation digestAlgorithm must be sha256.');
  const signatures = signaturesArray(raw['signatures']);
  const digest = integrity(raw['digest'], 'release.digest');
  const expected = releaseDigest(draft, signatures);
  if (digest !== expected) throw new Error('VX_GOVERNANCE_RELEASE_ATTESTATION_TAMPERED: Release attestation digest is invalid.');
  return Object.freeze({ ...draft, signatures, digestAlgorithm: 'sha256', digest });
}

export function verifyOrganizationReleaseAttestation(
  value: unknown,
  options: {
    trustStore: OrganizationTrustStore;
    evidence?: OrganizationGovernanceEvidenceBundle;
    bootstrapTrustStore?: OrganizationTrustStore;
    requireEvidence?: boolean;
    transparencyCheckpoint?: OrganizationTransparencyCheckpoint;
    transparencyLogCheckpoint?: OrganizationTransparencyLogCheckpoint;
    breakGlassAuthorization?: OrganizationBreakGlassAuthorization;
    now?: Date;
  }
): OrganizationReleaseAttestation {
  const attestation = validateOrganizationReleaseAttestation(value);
  if (options.now && Date.parse(attestation.generatedAt) > options.now.getTime()) throw new Error('VX_GOVERNANCE_RELEASE_NOT_YET_VALID: Release attestation generatedAt is in the future.');
  const attestationTime = new Date(attestation.generatedAt);
  const trustStore = validateOrganizationTrustStore(options.trustStore);
  const releaseTrust = trustStore.release;
  if (!releaseTrust) throw new Error('VX_GOVERNANCE_RELEASE_TRUST_REQUIRED: Trust store does not define release attestors.');
  const payload = canonicalizeGovernanceValue(attestationDraft(attestation));
  let valid = 0;
  const validSigners: string[] = [];
  const seen = new Set<string>();
  for (const signature of attestation.signatures) {
    if (seen.has(signature.signer)) throw new Error(`VX_GOVERNANCE_RELEASE_SIGNATURE_DUPLICATE: Duplicate release attestor '${signature.signer}'.`);
    seen.add(signature.signer);
    const key = ownString(releaseTrust.publicKeys, signature.signer);
    if (!key) throw new Error(`VX_GOVERNANCE_RELEASE_SIGNER_DENIED: Release attestor '${signature.signer}' is not trusted by the active trust store.`);
    if (!verifyDetachedEd25519(payload, signature.signature, key)) throw new Error(`VX_GOVERNANCE_RELEASE_SIGNATURE_INVALID: Release attestor '${signature.signer}' signature is invalid.`);
    valid += 1;
    validSigners.push(signature.signer);
  }
  if (valid < releaseTrust.threshold) throw new Error(`VX_GOVERNANCE_RELEASE_QUORUM_NOT_MET: Release attestation has ${valid} valid signatures; ${releaseTrust.threshold} required.`);
  if (options.requireEvidence && !options.evidence) throw new Error('VX_GOVERNANCE_RELEASE_EVIDENCE_REQUIRED: Governed release verification requires the referenced governance evidence.');
  const verifiedEvidence = options.evidence
    ? verifyOrganizationGovernanceEvidenceBundle(options.evidence, options.bootstrapTrustStore ? { bootstrapTrustStore: options.bootstrapTrustStore, now: attestationTime } : { now: attestationTime })
    : undefined;
  if (verifiedEvidence) assertEvidence(attestation, verifiedEvidence);

  let verifiedBreakGlass: OrganizationBreakGlassAuthorization | undefined;
  if (attestation.breakGlassAuthorizationDigest) {
    const suppliedAuthorization = options.breakGlassAuthorization ?? verifiedEvidence?.breakGlassAuthorization;
    if (!suppliedAuthorization) throw new Error('VX_GOVERNANCE_RELEASE_BREAK_GLASS_REQUIRED: Attestation references a break-glass authorization that was not supplied.');
    verifiedBreakGlass = verifyOrganizationBreakGlassAuthorization(suppliedAuthorization, {
      trustStore,
      now: attestationTime,
      requiredScope: 'release',
      expected: { organization: attestation.organization, policyEpoch: attestation.policyEpoch, trustEpoch: attestation.trustEpoch }
    });
    if (verifiedBreakGlass.digest !== attestation.breakGlassAuthorizationDigest) throw new Error('VX_GOVERNANCE_RELEASE_BREAK_GLASS_MISMATCH: Break-glass authorization digest does not match release attestation.');
  }

  const federation = evaluateOrganizationRegionalQuorum(validSigners, releaseTrust.federation);
  if (federation && federation.satisfiedRegions.length < federation.requiredRegions && !verifiedBreakGlass) {
    throw new Error(`VX_GOVERNANCE_RELEASE_FEDERATION_NOT_MET: Release attestation satisfied ${federation.satisfiedRegions.length} regions; ${federation.requiredRegions} required. A digest-bound, independently authorized release break-glass is required to waive regional diversity; the global release threshold is never waived.`);
  }
  if (attestation.transparencyCheckpointDigest) {
    const suppliedCheckpoint = options.transparencyCheckpoint ?? verifiedEvidence?.transparencyCheckpoint;
    if (!suppliedCheckpoint) throw new Error('VX_GOVERNANCE_RELEASE_CHECKPOINT_REQUIRED: Attestation references a transparency checkpoint that was not supplied for verification.');
    const checkpoint = verifyOrganizationTransparencyCheckpoint(suppliedCheckpoint, {
      trustStore,
      expected: { organization: attestation.organization, policyEpoch: attestation.policyEpoch, trustEpoch: attestation.trustEpoch }
    });
    if (Date.parse(checkpoint.issuedAt) > Date.parse(attestation.generatedAt)) throw new Error('VX_GOVERNANCE_RELEASE_CHECKPOINT_TIME_INVALID: Transparency checkpoint cannot be issued after the release attestation.');
    if (checkpoint.digest !== attestation.transparencyCheckpointDigest) throw new Error('VX_GOVERNANCE_RELEASE_CHECKPOINT_MISMATCH: Transparency checkpoint digest does not match release attestation.');
  }
  if (attestation.transparencyLogCheckpointDigest) {
    const suppliedLogCheckpoint = options.transparencyLogCheckpoint ?? verifiedEvidence?.transparencyLogCheckpoint;
    if (!suppliedLogCheckpoint) throw new Error('VX_GOVERNANCE_RELEASE_LOG_CHECKPOINT_REQUIRED: Attestation references a transparency-log checkpoint that was not supplied.');
    const checkpoint = verifyOrganizationTransparencyLogCheckpoint(suppliedLogCheckpoint, { trustStore, expected: { organization: attestation.organization } });
    if (Date.parse(checkpoint.issuedAt) > Date.parse(attestation.generatedAt)) throw new Error('VX_GOVERNANCE_RELEASE_LOG_CHECKPOINT_TIME_INVALID: Transparency-log checkpoint cannot be issued after the release attestation.');
    if (checkpoint.digest !== attestation.transparencyLogCheckpointDigest) throw new Error('VX_GOVERNANCE_RELEASE_LOG_CHECKPOINT_MISMATCH: Transparency-log checkpoint digest does not match release attestation.');
  }
  return attestation;
}

function assertEvidence(attestation: OrganizationReleaseAttestation, evidence: OrganizationGovernanceEvidenceBundle): void {
  if (evidence.digest !== attestation.governanceEvidenceDigest) throw new Error('VX_GOVERNANCE_RELEASE_EVIDENCE_MISMATCH: Governance evidence digest does not match release attestation.');
  if (evidence.organization !== attestation.organization || evidence.policyEpoch !== attestation.policyEpoch || evidence.trustEpoch !== attestation.trustEpoch) {
    throw new Error('VX_GOVERNANCE_RELEASE_EPOCH_MISMATCH: Governance evidence organization/epochs do not match release attestation.');
  }
  if (Date.parse(evidence.generatedAt) > Date.parse(attestation.generatedAt)) throw new Error('VX_GOVERNANCE_RELEASE_EVIDENCE_TIME_INVALID: Governance evidence cannot be generated after the release attestation.');
  if (attestation.transparencyLogCheckpointDigest && evidence.transparencyLogCheckpoint?.digest !== attestation.transparencyLogCheckpointDigest) throw new Error('VX_GOVERNANCE_RELEASE_LOG_CHECKPOINT_MISMATCH: Evidence transparency-log checkpoint differs from release attestation.');
  if (attestation.breakGlassAuthorizationDigest && evidence.breakGlassAuthorization?.digest !== attestation.breakGlassAuthorizationDigest) throw new Error('VX_GOVERNANCE_RELEASE_BREAK_GLASS_MISMATCH: Evidence break-glass authorization differs from release attestation.');
}
function finalizeAttestation(draft: OrganizationReleaseAttestationDraft, signatures: readonly OrganizationAuthoritySignature[]): OrganizationReleaseAttestation {
  const normalized = Object.freeze([...signatures].sort((left,right)=>left.signer.localeCompare(right.signer)));
  return validateOrganizationReleaseAttestation({ ...draft, signatures: normalized, digestAlgorithm: 'sha256', digest: releaseDigest(draft, normalized) });
}
function releaseDigest(draft: OrganizationReleaseAttestationDraft, signatures: readonly OrganizationAuthoritySignature[]): string {
  return sha256Integrity(canonicalizeGovernanceValue({ ...draft, signatures, digestAlgorithm: 'sha256' }));
}
function signReleasePayload(draft: OrganizationReleaseAttestationDraft, signer: string, privateKey: string): OrganizationAuthoritySignature {
  const identity=safeIdentity(signer,'release.signer');
  return Object.freeze({ signer: identity, signatureAlgorithm:'ed25519', signature: signDetachedEd25519(canonicalizeGovernanceValue(draft),privateKey) });
}
function attestationDraft(value: OrganizationReleaseAttestation): OrganizationReleaseAttestationDraft { const {signatures:_s,digestAlgorithm:_a,digest:_d,...draft}=value; return draft; }
function normalizeDraft(value: unknown): OrganizationReleaseAttestationDraft {
  const raw=record(value,'release attestation draft');
  const allowed=new Set(['schema','attestationVersion','generatedAt','organization','policyEpoch','trustEpoch','governanceEvidenceDigest','transparencyCheckpointDigest','transparencyLogCheckpointDigest','breakGlassAuthorizationDigest','subjects','sbom','provenance']);
  for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX release attestation draft field '${key}'.`);
  if(raw['schema']!==ORGANIZATION_RELEASE_ATTESTATION_SCHEMA||raw['attestationVersion']!==1)throw new TypeError('VX release attestation schema/version is unsupported.');
  const subjects=subjectsArray(raw['subjects']);
  const sbom=sbomValue(raw['sbom']);
  const provenance=material(raw['provenance'],'release.provenance');
  return Object.freeze({
    schema:ORGANIZATION_RELEASE_ATTESTATION_SCHEMA,attestationVersion:1,
    generatedAt:canonicalTime(raw['generatedAt'],'release.generatedAt'),organization:safeText(raw['organization'],'release.organization',256),
    policyEpoch:positive(raw['policyEpoch'],'release.policyEpoch'),trustEpoch:positive(raw['trustEpoch'],'release.trustEpoch'),
    governanceEvidenceDigest:integrity(raw['governanceEvidenceDigest'],'release.governanceEvidenceDigest'),
    ...(raw['transparencyCheckpointDigest']===undefined?{}:{transparencyCheckpointDigest:integrity(raw['transparencyCheckpointDigest'],'release.transparencyCheckpointDigest')}),
    ...(raw['transparencyLogCheckpointDigest']===undefined?{}:{transparencyLogCheckpointDigest:integrity(raw['transparencyLogCheckpointDigest'],'release.transparencyLogCheckpointDigest')}),
    ...(raw['breakGlassAuthorizationDigest']===undefined?{}:{breakGlassAuthorizationDigest:integrity(raw['breakGlassAuthorizationDigest'],'release.breakGlassAuthorizationDigest')}),
    subjects,sbom,provenance
  });
}
function subjectsArray(value: unknown): readonly OrganizationReleaseSubject[] {
  if(!Array.isArray(value)||value.length===0||value.length>4096)throw new TypeError('VX release subjects must contain 1..4096 entries.');
  const seen=new Set<string>();
  const result=value.map((entry,index)=>{const raw=record(entry,`release.subjects[${index}]`);exact(raw,new Set(['name','digest']),`release.subjects[${index}]`);const name=safeText(raw['name'],`release.subjects[${index}].name`,512);if(seen.has(name))throw new Error(`VX_GOVERNANCE_RELEASE_SUBJECT_DUPLICATE: Duplicate release subject '${name}'.`);seen.add(name);return Object.freeze({name,digest:integrity(raw['digest'],`release.subjects[${index}].digest`)});});
  return Object.freeze(result.sort((a,b)=>a.name.localeCompare(b.name)));
}
function sbomValue(value:unknown):OrganizationReleaseSbom{const raw=record(value,'release.sbom');exact(raw,new Set(['format','digest']),'release.sbom');if(typeof raw['format']!=='string'||!SBOM_FORMATS.has(raw['format'] as OrganizationSbomFormat))throw new TypeError('VX release SBOM format must be spdx-json or cyclonedx-json.');return Object.freeze({format:raw['format'] as OrganizationSbomFormat,digest:integrity(raw['digest'],'release.sbom.digest')});}
function material(value:unknown,label:string):OrganizationReleaseMaterial{const raw=record(value,label);exact(raw,new Set(['digest']),label);return Object.freeze({digest:integrity(raw['digest'],`${label}.digest`)});}
function signaturesArray(value: unknown): readonly OrganizationAuthoritySignature[]{if(!Array.isArray(value)||value.length===0||value.length>64)throw new TypeError('VX release signatures must contain 1..64 entries.');const seen=new Set<string>();return Object.freeze(value.map((entry,index)=>{const raw=record(entry,`release.signatures[${index}]`);exact(raw,new Set(['signer','signatureAlgorithm','signature']),`release.signatures[${index}]`);const signer=safeIdentity(raw['signer'],`release.signatures[${index}].signer`);if(seen.has(signer))throw new Error(`VX_GOVERNANCE_RELEASE_SIGNATURE_DUPLICATE: Duplicate release attestor '${signer}'.`);seen.add(signer);if(raw['signatureAlgorithm']!=='ed25519')throw new TypeError('VX release signatureAlgorithm must be ed25519.');return Object.freeze({signer,signatureAlgorithm:'ed25519' as const,signature:signature64(raw['signature'],`release.signatures[${index}].signature`)});}));}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const [key,d] of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${key}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function positive(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<1)throw new TypeError(`VX ${label} must be a positive safe integer.`);return Number(value);}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const time=Date.parse(text);if(!Number.isFinite(time)||new Date(time).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function signature64(value:unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(recordValue:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(recordValue,key))return undefined;const d=Object.getOwnPropertyDescriptor(recordValue,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
