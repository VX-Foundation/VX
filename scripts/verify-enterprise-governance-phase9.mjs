import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import {
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  authorizeOrganizationBreakGlassAuthorization,
  authorizeOrganizationPolicyBundle,
  authorizeOrganizationReleaseAttestation,
  authorizeOrganizationRootCeremony,
  authorizeOrganizationTransparencyLogCheckpoint,
  createOrganizationBreakGlassAuthorizationDraft,
  createOrganizationGovernanceEvidenceBundle,
  createOrganizationReleaseAttestationDraft,
  createOrganizationRootCeremonyDraft,
  createOrganizationTransparencyConsistencyProof,
  createOrganizationTransparencyInclusionProof,
  createOrganizationTransparencyLogCheckpointDraftFromEntries,
  createOrganizationTransparencyLogEntry,
  organizationPolicyBundleHash,
  organizationPolicyFingerprint,
  organizationTrustStoreFingerprint,
  sha256Integrity,
  signOrganizationBreakGlassAuthorizationDraft,
  signOrganizationPolicyBundleDraft,
  signOrganizationPolicyDraft,
  signOrganizationReleaseAttestationDraft,
  signOrganizationRootCeremonyDraft,
  signOrganizationRootCeremonyDraftWithProvider,
  signOrganizationTransparencyLogCheckpointDraft,
  validateOrganizationTrustStore,
  verifyOrganizationBreakGlassAuthorization,
  verifyOrganizationGovernanceEvidenceBundle,
  verifyOrganizationPolicyDistribution,
  verifyOrganizationReleaseAttestation,
  verifyOrganizationRootCeremony,
  verifyOrganizationTransparencyConsistencyProof,
  verifyOrganizationTransparencyInclusionProof,
  verifyOrganizationTransparencyLogCheckpoint
} from '../packages/governance/dist/index.js';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey,
    privatePem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  };
};
const a=key(), b=key(), c=key(), d=key(), e=key(), f=key();
const rc1=key(), rc2=key(), rc3=key();
const w1=key(), w2=key(), w3=key();
const r1=key(), r2=key(), r3=key();
const bg1=key(), bg2=key(), bg3=key();

const federation = (left, right) => ({
  regionThreshold: 2,
  regions: {
    'us-east': { signers: left, threshold: 1 },
    'eu-west': { signers: right, threshold: 1 }
  }
});

const bootstrap = validateOrganizationTrustStore({
  schema: ORGANIZATION_TRUST_STORE_SCHEMA,
  trustStoreVersion: 1,
  allowedSigners: ['root-a','root-b','root-c'],
  publicKeys: {'root-a':a.publicPem,'root-b':b.publicPem,'root-c':c.publicPem},
  authority: { threshold: 2, federation: federation(['root-a','root-b'], ['root-c']) },
  rootCeremony: {
    threshold: 2,
    publicKeys: {'ceremony-1':rc1.publicPem,'ceremony-2':rc2.publicPem,'ceremony-3':rc3.publicPem},
    federation: federation(['ceremony-1','ceremony-2'], ['ceremony-3'])
  },
  transparency: {
    threshold: 2,
    publicKeys: {'witness-1':w1.publicPem,'witness-2':w2.publicPem,'witness-3':w3.publicPem},
    federation: federation(['witness-1','witness-2'], ['witness-3'])
  },
  release: {
    threshold: 2,
    publicKeys: {'release-1':r1.publicPem,'release-2':r2.publicPem,'release-3':r3.publicPem},
    federation: federation(['release-1','release-2'], ['release-3'])
  },
  breakGlass: {
    threshold: 2,
    maxTtlSeconds: 900,
    publicKeys: {'emergency-1':bg1.publicPem,'emergency-2':bg2.publicPem,'emergency-3':bg3.publicPem},
    federation: federation(['emergency-1','emergency-2'], ['emergency-3'])
  }
});

assert.throws(() => validateOrganizationTrustStore({
  ...bootstrap,
  authority: { threshold: 2, federation: { regionThreshold: 2, regions: {
    one: { signers: ['root-a'], threshold: 1 }, two: { signers: ['root-a','root-c'], threshold: 1 }
  } } }
}), /FEDERATION_SIGNER_REUSED/);

assert.throws(() => validateOrganizationTrustStore({
  ...bootstrap,
  publicKeys: {'root-a':a.publicPem,'root-b':a.publicPem,'root-c':c.publicPem}
}), /TRUST_KEY_REUSED/);

const policy1 = signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'locked-down'},'root-a',a.privatePem);
let bundle1 = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,
  issuedAt:'2026-08-11T14:00:00.000Z',policy:policy1,trustStore:bootstrap
},'root-a',a.privatePem);
bundle1 = authorizeOrganizationPolicyBundle(bundle1,'root-b',b.privatePem);
assert.throws(() => verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1]},{bootstrapTrustStore:bootstrap}), /AUTHORITY_FEDERATION_NOT_MET/);
// Replace the same-region authorization with a cross-region signer.
bundle1 = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,
  issuedAt:'2026-08-11T14:00:00.000Z',policy:policy1,trustStore:bootstrap
},'root-a',a.privatePem);
bundle1 = authorizeOrganizationPolicyBundle(bundle1,'root-c',c.privatePem);
verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1]},{bootstrapTrustStore:bootstrap});

const trust2 = validateOrganizationTrustStore({
  ...bootstrap,
  allowedSigners:['root-d','root-e','root-f'],
  publicKeys:{'root-d':d.publicPem,'root-e':e.publicPem,'root-f':f.publicPem},
  authority:{threshold:2,federation:federation(['root-d','root-e'],['root-f'])}
});
const policy2 = signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'locked-down'},'root-d',d.privatePem);

let noCeremony = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,
  issuedAt:'2026-08-11T14:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2
},'root-a',a.privatePem);
noCeremony = authorizeOrganizationPolicyBundle(noCeremony,'root-c',c.privatePem);
assert.throws(() => verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,noCeremony]},{bootstrapTrustStore:bootstrap}), /ROOT_CEREMONY_REQUIRED/);

let sameEpochChanged = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:1,
  issuedAt:'2026-08-11T14:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2
},'root-a',a.privatePem);
sameEpochChanged = authorizeOrganizationPolicyBundle(sameEpochChanged,'root-c',c.privatePem);
assert.throws(() => verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,sameEpochChanged]},{bootstrapTrustStore:bootstrap}), /TRUST_STORE_CHANGED_WITHOUT_EPOCH/);

const ceremonyDraft = createOrganizationRootCeremonyDraft({
  ceremonyId:'rotation-2026-0001',performedAt:'2026-08-11T14:04:00.000Z',organization:'Acme',policyEpoch:2,
  fromTrustEpoch:1,toTrustEpoch:2,candidateTrustStoreFingerprint:organizationTrustStoreFingerprint(trust2)
});
let sameRegionCeremony = signOrganizationRootCeremonyDraft(ceremonyDraft,'ceremony-1',rc1.privatePem);
sameRegionCeremony = authorizeOrganizationRootCeremony(sameRegionCeremony,'ceremony-2',rc2.privatePem);
assert.throws(() => verifyOrganizationRootCeremony(sameRegionCeremony,{trustStore:bootstrap}), /ROOT_CEREMONY_FEDERATION_NOT_MET/);

// Provider-backed signing models an HSM/KMS adapter: VX receives signatures, never a private-key path.
let ceremony = await signOrganizationRootCeremonyDraftWithProvider(ceremonyDraft, {
  signer:'ceremony-1', keyId:'hsm://offline/root-1',
  async signEd25519(payload) { return cryptoSign(null, Buffer.from(payload), rc1.privateKey); }
});
ceremony = authorizeOrganizationRootCeremony(ceremony,'ceremony-3',rc3.privatePem);
verifyOrganizationRootCeremony(ceremony,{trustStore:bootstrap,expected:{organization:'Acme',policyEpoch:2,fromTrustEpoch:1,toTrustEpoch:2,candidateTrustStoreFingerprint:organizationTrustStoreFingerprint(trust2)}});
assert.throws(() => verifyOrganizationRootCeremony({...ceremony,candidateTrustStoreFingerprint:sha256Integrity('forged')},{trustStore:bootstrap}), /ROOT_CEREMONY_TAMPERED/);

let bundle2 = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,
  issuedAt:'2026-08-11T14:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,rootCeremony:ceremony
},'root-a',a.privatePem);
bundle2 = authorizeOrganizationPolicyBundle(bundle2,'root-c',c.privatePem);
const distribution={schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,bundle2]};
const verified=verifyOrganizationPolicyDistribution(distribution,{bootstrapTrustStore:bootstrap});
assert.equal(verified.latest.trustEpoch,2);
assert.throws(()=>verifyOrganizationPolicyDistribution(distribution,{bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:04:59.000Z')}),/BUNDLE_NOT_YET_VALID/);

let futureRevocationBundle = signOrganizationPolicyBundleDraft({
  schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,
  issuedAt:'2026-08-11T14:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,rootCeremony:ceremony,
  revocations:[{kind:'plugin',signer:'plugin-compromised',effectivePolicyEpoch:2,revokedAt:'2026-08-11T14:06:00.000Z'}]
},'root-a',a.privatePem);
futureRevocationBundle=authorizeOrganizationPolicyBundle(futureRevocationBundle,'root-c',c.privatePem);
assert.throws(()=>verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,futureRevocationBundle]},{bootstrapTrustStore:bootstrap}),/REVOCATION_TIME_INVALID/);

const logEntries=[
  createOrganizationTransparencyLogEntry({index:0,recordedAt:'2026-08-11T14:06:00.000Z',organization:'Acme',artifactKind:'policy-bundle',artifactDigest:organizationPolicyBundleHash(bundle1)}),
  createOrganizationTransparencyLogEntry({index:1,recordedAt:'2026-08-11T14:07:00.000Z',organization:'Acme',artifactKind:'policy-bundle',artifactDigest:organizationPolicyBundleHash(bundle2)}),
  createOrganizationTransparencyLogEntry({index:2,recordedAt:'2026-08-11T14:08:00.000Z',organization:'Acme',artifactKind:'root-ceremony',artifactDigest:ceremony.digest})
];
const inclusion=createOrganizationTransparencyInclusionProof(logEntries,1);
verifyOrganizationTransparencyInclusionProof(inclusion);
assert.throws(() => verifyOrganizationTransparencyInclusionProof({...inclusion,auditPath:[...inclusion.auditPath.slice(0,-1),sha256Integrity('tamper')]}), /INCLUSION_(?:PROOF_INVALID|FAILED)/);
const consistency=createOrganizationTransparencyConsistencyProof(logEntries,1,3);
verifyOrganizationTransparencyConsistencyProof(consistency);
assert.throws(() => verifyOrganizationTransparencyConsistencyProof({...consistency,path:[sha256Integrity('tamper'),...consistency.path.slice(1)]}), /CONSISTENCY_(?:PROOF_INVALID|FAILED)/);

// Exhaust the small-tree proof surface so odd/even RFC6962 splits stay covered permanently.
const proofCorpus=Array.from({length:32},(_,index)=>createOrganizationTransparencyLogEntry({
  index,recordedAt:new Date(Date.parse('2026-08-11T15:00:00.000Z')+index*1000).toISOString(),organization:'ProofLab',artifactKind:'policy-bundle',artifactDigest:sha256Integrity(`proof-${index}`)
}));
for(let size=1;size<=proofCorpus.length;size+=1){
  for(let leaf=0;leaf<size;leaf+=1) verifyOrganizationTransparencyInclusionProof(createOrganizationTransparencyInclusionProof(proofCorpus,leaf,size));
  for(let first=1;first<=size;first+=1) verifyOrganizationTransparencyConsistencyProof(createOrganizationTransparencyConsistencyProof(proofCorpus,first,size));
}

assert.throws(()=>createOrganizationTransparencyLogCheckpointDraftFromEntries(logEntries,'2026-08-11T14:07:59.000Z'),/CHECKPOINT_TIME_INVALID/);
const logCheckpointDraft=createOrganizationTransparencyLogCheckpointDraftFromEntries(logEntries,'2026-08-11T14:09:00.000Z');
let sameRegionCheckpoint=signOrganizationTransparencyLogCheckpointDraft(logCheckpointDraft,'witness-1',w1.privatePem);
sameRegionCheckpoint=authorizeOrganizationTransparencyLogCheckpoint(sameRegionCheckpoint,'witness-2',w2.privatePem);
assert.throws(()=>verifyOrganizationTransparencyLogCheckpoint(sameRegionCheckpoint,{trustStore:trust2}),/TRANSPARENCY_FEDERATION_NOT_MET/);
let logCheckpoint=signOrganizationTransparencyLogCheckpointDraft(logCheckpointDraft,'witness-1',w1.privatePem);
logCheckpoint=authorizeOrganizationTransparencyLogCheckpoint(logCheckpoint,'witness-3',w3.privatePem);
verifyOrganizationTransparencyLogCheckpoint(logCheckpoint,{trustStore:trust2});

const breakDraft=createOrganizationBreakGlassAuthorizationDraft({
  authorizationId:'incident-2026-0001',issuedAt:'2026-08-11T14:10:00.000Z',expiresAt:'2026-08-11T14:20:00.000Z',
  organization:'Acme',policyEpoch:2,trustEpoch:2,scopes:['release'],ticket:'INC-2026-42',reason:'Primary release signer region unavailable during incident.'
});
let sameRegionBreak=signOrganizationBreakGlassAuthorizationDraft(breakDraft,'emergency-1',bg1.privatePem);
sameRegionBreak=authorizeOrganizationBreakGlassAuthorization(sameRegionBreak,'emergency-2',bg2.privatePem);
assert.throws(()=>verifyOrganizationBreakGlassAuthorization(sameRegionBreak,{trustStore:trust2,now:new Date('2026-08-11T14:11:00.000Z')}),/BREAK_GLASS_FEDERATION_NOT_MET/);
let breakGlass=signOrganizationBreakGlassAuthorizationDraft(breakDraft,'emergency-1',bg1.privatePem);
breakGlass=authorizeOrganizationBreakGlassAuthorization(breakGlass,'emergency-3',bg3.privatePem);
verifyOrganizationBreakGlassAuthorization(breakGlass,{trustStore:trust2,now:new Date('2026-08-11T14:11:00.000Z'),requiredScope:'release',expected:{organization:'Acme',policyEpoch:2,trustEpoch:2}});
assert.throws(()=>verifyOrganizationBreakGlassAuthorization(breakGlass,{trustStore:trust2,now:new Date('2026-08-11T14:21:00.000Z')}),/BREAK_GLASS_EXPIRED/);
assert.throws(()=>verifyOrganizationBreakGlassAuthorization(breakGlass,{trustStore:trust2,now:new Date('2026-08-11T14:11:00.000Z'),requiredScope:'transparency'}),/BREAK_GLASS_SCOPE_DENIED/);

const state={schema:ORGANIZATION_GOVERNANCE_STATE_SCHEMA,stateVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,bundleHash:verified.bundleHash,policyFingerprint:verified.policyFingerprint,trustStoreFingerprint:verified.trustStoreFingerprint,historySequence:2,historyHead:sha256Integrity('history-phase9'),updatedAt:'2026-08-11T14:11:00.000Z'};
const loaded={policy:verified.latest.policy,trustStore:verified.latest.trustStore,reference:{distributionFile:'/authority/distribution.json',bootstrapTrustStoreFile:'/authority/bootstrap.json',stateFile:'/authority/state.json',historyFile:'/authority/history.json',required:true,source:'environment'},fingerprint:organizationPolicyFingerprint(verified.latest.policy),trustStoreFingerprint:organizationTrustStoreFingerprint(verified.latest.trustStore),bundle:verified.latest,distribution:verified.distribution,state,revocations:verified.revocations};
let futureLogCheckpoint=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraftFromEntries(logEntries,'2026-08-11T14:30:00.000Z'),'witness-1',w1.privatePem);
futureLogCheckpoint=authorizeOrganizationTransparencyLogCheckpoint(futureLogCheckpoint,'witness-3',w3.privatePem);
assert.throws(()=>createOrganizationGovernanceEvidenceBundle({loaded,generatedAt:'2026-08-11T14:12:00.000Z',transparencyLogCheckpoint:futureLogCheckpoint,transparencyInclusionProof:inclusion,breakGlassAuthorization:breakGlass}),/TRANSPARENCY_LOG_TIME_INVALID/);
const evidence=createOrganizationGovernanceEvidenceBundle({loaded,generatedAt:'2026-08-11T14:12:00.000Z',transparencyLogCheckpoint:logCheckpoint,transparencyInclusionProof:inclusion,breakGlassAuthorization:breakGlass,checks:[{name:'phase9-federation',status:'passed'}]});
const verifiedEvidence=verifyOrganizationGovernanceEvidenceBundle(evidence,{bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:12:00.000Z')});
assert.equal(verifiedEvidence.transparencyLogCheckpoint?.digest,logCheckpoint.digest);
verifyOrganizationGovernanceEvidenceBundle(evidence,{bootstrapTrustStore:bootstrap,now:new Date('2027-08-11T14:12:00.000Z')});
assert.throws(()=>verifyOrganizationGovernanceEvidenceBundle(evidence,{bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:11:59.000Z')}),/EVIDENCE_NOT_YET_VALID/);
assert.equal(verifiedEvidence.breakGlassAuthorization?.digest,breakGlass.digest);
assert.throws(()=>verifyOrganizationGovernanceEvidenceBundle({...evidence,warnings:['changed']},{bootstrapTrustStore:bootstrap}),/EVIDENCE_TAMPERED/);

const releaseDraftBase={
  generatedAt:'2026-08-11T14:13:00.000Z',organization:'Acme',policyEpoch:2,trustEpoch:2,
  governanceEvidenceDigest:evidence.digest,transparencyLogCheckpointDigest:logCheckpoint.digest,
  subjects:[{name:'vx-source.zip',digest:sha256Integrity('phase9-artifact')}],sbom:{format:'spdx-json',digest:sha256Integrity('phase9-sbom')},provenance:{digest:sha256Integrity('phase9-provenance')}
};
const releaseDraftNoBreakGlass=createOrganizationReleaseAttestationDraft(releaseDraftBase);
let sameRegionWithoutEmergency=signOrganizationReleaseAttestationDraft(releaseDraftNoBreakGlass,'release-1',r1.privatePem);
sameRegionWithoutEmergency=authorizeOrganizationReleaseAttestation(sameRegionWithoutEmergency,'release-2',r2.privatePem);
assert.throws(()=>verifyOrganizationReleaseAttestation(sameRegionWithoutEmergency,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:13:00.000Z')}),/RELEASE_FEDERATION_NOT_MET/);

const releaseDraft=createOrganizationReleaseAttestationDraft({...releaseDraftBase,breakGlassAuthorizationDigest:breakGlass.digest});
const oneSignerEmergencyRelease=signOrganizationReleaseAttestationDraft(releaseDraft,'release-1',r1.privatePem);
assert.throws(()=>verifyOrganizationReleaseAttestation(oneSignerEmergencyRelease,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:13:00.000Z')}),/RELEASE_QUORUM_NOT_MET/);
let sameRegionRelease=signOrganizationReleaseAttestationDraft(releaseDraft,'release-1',r1.privatePem);
sameRegionRelease=authorizeOrganizationReleaseAttestation(sameRegionRelease,'release-2',r2.privatePem);
verifyOrganizationReleaseAttestation(sameRegionRelease,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:13:00.000Z')});

let wrongScope=signOrganizationBreakGlassAuthorizationDraft(createOrganizationBreakGlassAuthorizationDraft({
  authorizationId:'bg-wrong-scope',organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T14:10:00.000Z',expiresAt:'2026-08-11T14:15:00.000Z',
  scopes:['policy-distribution'],ticket:'INC-2026-43',reason:'Distribution control-plane emergency only.'
}),'emergency-1',bg1.privatePem);
wrongScope=authorizeOrganizationBreakGlassAuthorization(wrongScope,'emergency-3',bg3.privatePem);
const wrongScopeDraft=createOrganizationReleaseAttestationDraft({...releaseDraftBase,breakGlassAuthorizationDigest:wrongScope.digest});
let wrongScopeRelease=signOrganizationReleaseAttestationDraft(wrongScopeDraft,'release-1',r1.privatePem);
wrongScopeRelease=authorizeOrganizationReleaseAttestation(wrongScopeRelease,'release-2',r2.privatePem);
assert.throws(()=>verifyOrganizationReleaseAttestation(wrongScopeRelease,{trustStore:trust2,breakGlassAuthorization:wrongScope,now:new Date('2026-08-11T14:13:00.000Z')}),/BREAK_GLASS_SCOPE_DENIED/);

let release=signOrganizationReleaseAttestationDraft(releaseDraftNoBreakGlass,'release-1',r1.privatePem);
release=authorizeOrganizationReleaseAttestation(release,'release-3',r3.privatePem);
verifyOrganizationReleaseAttestation(release,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:13:00.000Z')});
verifyOrganizationReleaseAttestation(release,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2027-08-11T14:13:00.000Z')});
assert.throws(()=>verifyOrganizationReleaseAttestation(release,{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap,now:new Date('2026-08-11T14:12:59.000Z')}),/RELEASE_NOT_YET_VALID/);
assert.throws(()=>verifyOrganizationReleaseAttestation({...release,provenance:{digest:sha256Integrity('mutated')}},{trustStore:trust2,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap}),/RELEASE_ATTESTATION_TAMPERED/);

console.log('VX Phase 9 enterprise federation verification passed: regional quorum, offline root ceremony, HSM/KMS provider signing, governed break-glass, append-only Merkle transparency proofs, witness federation, evidence binding, and federated release attestation.');
