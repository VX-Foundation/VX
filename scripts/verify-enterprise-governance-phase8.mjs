import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  activeArtifactKeys,
  authorizeOrganizationPolicyBundle,
  authorizeOrganizationReleaseAttestation,
  authorizeOrganizationTransparencyCheckpoint,
  createOrganizationGovernanceEvidenceBundle,
  createOrganizationReleaseAttestationDraft,
  createOrganizationTransparencyCheckpointDraft,
  organizationPolicyBundleHash,
  organizationPolicyFingerprint,
  organizationTrustStoreFingerprint,
  sha256Integrity,
  signOrganizationPolicyBundleDraft,
  signOrganizationPolicyDraft,
  signOrganizationReleaseAttestationDraft,
  signOrganizationTransparencyCheckpointDraft,
  validateOrganizationTrustStore,
  verifyOrganizationGovernanceEvidenceBundle,
  verifyOrganizationPolicyDistribution,
  verifyOrganizationReleaseAttestation,
  verifyOrganizationTransparencyCheckpoint
} from '../packages/governance/dist/index.js';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  };
};
const a=key(), b=key(), c=key(), d=key(), e=key(), w1=key(), w2=key(), r1=key(), r2=key(), plugin=key();
const bootstrap = validateOrganizationTrustStore({
  schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1,
  allowedSigners: ['root-a','root-b','root-c'], publicKeys: {'root-a':a.publicKey,'root-b':b.publicKey,'root-c':c.publicKey},
  authority: { threshold: 2 },
  transparency: { threshold: 2, publicKeys: { 'witness-1': w1.publicKey, 'witness-2': w2.publicKey } },
  release: { threshold: 2, publicKeys: { 'release-1': r1.publicKey, 'release-2': r2.publicKey } },
  pluginPublicKeys: { 'plugin-old': plugin.publicKey }
});
assert.throws(() => validateOrganizationTrustStore({ ...bootstrap, authority: { threshold: 4 } }), /between 1 and 3/);

const policy1=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root-a',a.privateKey);
let bundle1=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,issuedAt:'2026-08-11T13:00:00.000Z',policy:policy1,trustStore:bootstrap},'root-a',a.privateKey);
const dist1=()=>({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1]});
assert.throws(()=>verifyOrganizationPolicyDistribution(dist1(),{bootstrapTrustStore:bootstrap}),/AUTHORITY_QUORUM_NOT_MET/);
bundle1=authorizeOrganizationPolicyBundle(bundle1,'root-b',b.privateKey);
assert.throws(()=>authorizeOrganizationPolicyBundle(bundle1,'root-b',b.privateKey),/DUPLICATE|already/i);
let verified=verifyOrganizationPolicyDistribution(dist1(),{bootstrapTrustStore:bootstrap});
assert.equal(verified.authoritySignatures,2); assert.equal(verified.authorityThreshold,2);
assert.throws(()=>verifyOrganizationPolicyDistribution({...dist1(),bundles:[{...bundle1,policyEpoch:2}]},{bootstrapTrustStore:bootstrap}),/SIGNATURE_INVALID|CHAIN_BOOTSTRAP_EPOCH_INVALID/);

const trust2=validateOrganizationTrustStore({
  schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,
  allowedSigners:['root-d','root-e'],publicKeys:{'root-d':d.publicKey,'root-e':e.publicKey},authority:{threshold:2},
  transparency:bootstrap.transparency,release:bootstrap.release,pluginPublicKeys:bootstrap.pluginPublicKeys
});
const policy2=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root-d',d.privateKey);
let bundle2=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T13:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,revocations:[{kind:'plugin',signer:'plugin-old',effectivePolicyEpoch:2,revokedAt:'2026-08-11T13:05:00.000Z',reason:'compromised'}]},'root-a',a.privateKey);
bundle2=authorizeOrganizationPolicyBundle(bundle2,'root-b',b.privateKey);
const futureRevocationDraft={schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T13:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,revocations:[{kind:'plugin',signer:'plugin-old',effectivePolicyEpoch:3,revokedAt:'2026-08-11T13:05:00.000Z'}]};
let futureRevocation=signOrganizationPolicyBundleDraft(futureRevocationDraft,'root-a',a.privateKey);
futureRevocation=authorizeOrganizationPolicyBundle(futureRevocation,'root-b',b.privateKey);
assert.throws(()=>verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,futureRevocation]},{bootstrapTrustStore:bootstrap}),/REVOCATION_FUTURE_EPOCH/);
const policy3=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root-d',d.privateKey);
let bundle3=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:3,trustEpoch:2,issuedAt:'2026-08-11T13:10:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle2),policy:policy3,trustStore:trust2},'root-d',d.privateKey);
assert.throws(()=>verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,bundle2,bundle3]},{bootstrapTrustStore:bootstrap}),/AUTHORITY_QUORUM_NOT_MET/);
bundle3=authorizeOrganizationPolicyBundle(bundle3,'root-e',e.privateKey);
let equivocationBundle3=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:3,trustEpoch:2,issuedAt:'2026-08-11T13:10:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle2),policy:policy3,trustStore:trust2,revocations:[{kind:'plugin',signer:'plugin-old',effectivePolicyEpoch:2,revokedAt:'2026-08-11T13:05:00.000Z',reason:'different-history'}]},'root-d',d.privateKey);
equivocationBundle3=authorizeOrganizationPolicyBundle(equivocationBundle3,'root-e',e.privateKey);
assert.throws(()=>verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,bundle2,equivocationBundle3]},{bootstrapTrustStore:bootstrap}),/REVOCATION_EQUIVOCATION/);
const distribution={schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,bundle2,bundle3]};
verified=verifyOrganizationPolicyDistribution(distribution,{bootstrapTrustStore:bootstrap});
assert.equal(verified.latest.policyEpoch,3); assert.equal(verified.latest.trustEpoch,2); assert.equal(verified.revocations.length,1);
assert.equal(activeArtifactKeys(verified.latest,'plugin',verified.revocations)?.['plugin-old'],undefined);

const state={schema:ORGANIZATION_GOVERNANCE_STATE_SCHEMA,stateVersion:1,organization:'Acme',policyEpoch:3,trustEpoch:2,bundleHash:verified.bundleHash,policyFingerprint:verified.policyFingerprint,trustStoreFingerprint:verified.trustStoreFingerprint,historySequence:3,historyHead:sha256Integrity('history-head'),updatedAt:'2026-08-11T13:11:00.000Z'};
const checkpointDraft=createOrganizationTransparencyCheckpointDraft({issuedAt:'2026-08-11T13:12:00.000Z',organization:'Acme',policyEpoch:3,trustEpoch:2,bundleHash:verified.bundleHash,trustStoreFingerprint:verified.trustStoreFingerprint,historySequence:3,historyHead:state.historyHead});
let checkpoint=signOrganizationTransparencyCheckpointDraft(checkpointDraft,'witness-1',w1.privateKey);
assert.throws(()=>verifyOrganizationTransparencyCheckpoint(checkpoint,{trustStore:verified.latest.trustStore}),/TRANSPARENCY_QUORUM_NOT_MET/);
checkpoint=authorizeOrganizationTransparencyCheckpoint(checkpoint,'witness-2',w2.privateKey);
assert.throws(()=>authorizeOrganizationTransparencyCheckpoint(checkpoint,'witness-2',w2.privateKey),/DUPLICATE|already/i);
verifyOrganizationTransparencyCheckpoint(checkpoint,{trustStore:verified.latest.trustStore,expected:{organization:'Acme',policyEpoch:3,bundleHash:verified.bundleHash,historySequence:3,historyHead:state.historyHead}});
assert.throws(()=>verifyOrganizationTransparencyCheckpoint({...checkpoint,historySequence:4},{trustStore:verified.latest.trustStore}),/TRANSPARENCY_TAMPERED/);

const loaded={policy:verified.latest.policy,trustStore:verified.latest.trustStore,reference:{distributionFile:'/authority/distribution.json',bootstrapTrustStoreFile:'/authority/bootstrap.json',stateFile:'/authority/state.json',historyFile:'/authority/history.json',required:true,source:'environment'},fingerprint:organizationPolicyFingerprint(verified.latest.policy),trustStoreFingerprint:organizationTrustStoreFingerprint(verified.latest.trustStore),bundle:verified.latest,distribution:verified.distribution,state,revocations:verified.revocations};
const evidence=createOrganizationGovernanceEvidenceBundle({loaded,transparencyCheckpoint:checkpoint,generatedAt:'2026-08-11T13:13:00.000Z',checks:[{name:'phase8',status:'passed'}]});
const verifiedEvidence=verifyOrganizationGovernanceEvidenceBundle(evidence,{bootstrapTrustStore:bootstrap});
assert.equal(verifiedEvidence.transparencyCheckpoint?.digest,checkpoint.digest);

const releaseDraft=createOrganizationReleaseAttestationDraft({generatedAt:'2026-08-11T13:14:00.000Z',organization:'Acme',policyEpoch:3,trustEpoch:2,governanceEvidenceDigest:evidence.digest,transparencyCheckpointDigest:checkpoint.digest,subjects:[{name:'vx-source.zip',digest:sha256Integrity('artifact')}],sbom:{format:'spdx-json',digest:sha256Integrity('sbom')},provenance:{digest:sha256Integrity('provenance')}});
let release=signOrganizationReleaseAttestationDraft(releaseDraft,'release-1',r1.privateKey);
assert.throws(()=>verifyOrganizationReleaseAttestation(release,{trustStore:verified.latest.trustStore,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap}),/RELEASE_QUORUM_NOT_MET/);
release=authorizeOrganizationReleaseAttestation(release,'release-2',r2.privateKey);
assert.throws(()=>authorizeOrganizationReleaseAttestation(release,'release-2',r2.privateKey),/DUPLICATE|already/i);
verifyOrganizationReleaseAttestation(release,{trustStore:verified.latest.trustStore,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap});
assert.throws(()=>verifyOrganizationReleaseAttestation({...release,subjects:[{name:'vx-source.zip',digest:sha256Integrity('tampered')}]},{trustStore:verified.latest.trustStore,evidence:verifiedEvidence,bootstrapTrustStore:bootstrap}),/RELEASE_ATTESTATION_TAMPERED/);

console.log('VX Phase 8 enterprise governance verification passed: authority quorum, threshold root rotation, cumulative revocation, transparency witness quorum, evidence binding, and governed release attestation.');
