import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import {
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA,
  authorizeOrganizationPolicyBundle,
  authorizeOrganizationRecoveryCeremony,
  authorizeOrganizationTransparencyLogCheckpoint,
  createRemoteGovernanceSigningProvider,
  createHsmGovernanceSigningProvider,
  createKmsGovernanceSigningProvider,
  createOrganizationRecoveryCeremonyDraft,
  createOrganizationTransparencyConsistencyProof,
  createOrganizationTransparencyEquivocationProof,
  createOrganizationTransparencyLogCheckpointDraft,
  createOrganizationTransparencyLogCheckpointDraftFromEntries,
  createOrganizationTransparencyLogEntry,
  createOrganizationTransparencyReplicaReceipt,
  organizationPolicyBundleHash,
  organizationTrustStoreFingerprint,
  sha256Integrity,
  signOrganizationPolicyBundleDraft,
  signOrganizationPolicyDraft,
  signOrganizationRecoveryCeremonyDraft,
  signOrganizationTransparencyLogCheckpointDraft,
  validateOrganizationTrustStore,
  verifyOrganizationPolicyDistribution,
  verifyOrganizationRecoveryCeremony,
  verifyOrganizationTransparencyCheckpointProgression,
  verifyOrganizationTransparencyEquivocationProof,
  verifyOrganizationTransparencyReplicaQuorum
} from '../packages/governance/dist/index.js';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey,
    privatePem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  };
};
const oldA=key(), oldB=key(), newA=key(), newB=key();
const recovery1=key(), recovery2=key(), witness1=key(), witness2=key(), witness3=key();
const replica1=key(), replica2=key(), replica3=key(), remoteKey=key();

const twoRegions=(left,right)=>({regionThreshold:2,regions:{'us-east':{signers:left,threshold:1},'eu-west':{signers:right,threshold:1}}});
const bootstrap=validateOrganizationTrustStore({
  schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,
  allowedSigners:['old-a','old-b'],publicKeys:{'old-a':oldA.publicPem,'old-b':oldB.publicPem},
  authority:{threshold:2},
  recovery:{threshold:2,publicKeys:{'recovery-1':recovery1.publicPem,'recovery-2':recovery2.publicPem},federation:twoRegions(['recovery-1'],['recovery-2'])},
  transparency:{threshold:2,publicKeys:{'witness-1':witness1.publicPem,'witness-2':witness2.publicPem,'witness-3':witness3.publicPem},federation:twoRegions(['witness-1','witness-2'],['witness-3'])},
  transparencyService:{threshold:2,publicKeys:{'replica-1':replica1.publicPem,'replica-2':replica2.publicPem,'replica-3':replica3.publicPem},federation:twoRegions(['replica-1','replica-2'],['replica-3']),maxLagEntries:2}
});
assert.throws(()=>validateOrganizationTrustStore({...bootstrap,recovery:{threshold:1,publicKeys:{'recovery-alias':oldA.publicPem}}}),/TRUST_DOMAIN_KEY_REUSED/);

const policy1=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'locked-down'},'old-a',oldA.privatePem);
let bundle1=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,issuedAt:'2026-08-11T15:00:00.000Z',policy:policy1,trustStore:bootstrap},'old-a',oldA.privatePem);
bundle1=authorizeOrganizationPolicyBundle(bundle1,'old-b',oldB.privatePem);
verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1]},{bootstrapTrustStore:bootstrap});

const trust2=validateOrganizationTrustStore({...bootstrap,allowedSigners:['new-a','new-b'],publicKeys:{'new-a':newA.publicPem,'new-b':newB.publicPem},authority:{threshold:2}});
const policy2=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'locked-down'},'new-a',newA.privatePem);
const recoveryDraft=createOrganizationRecoveryCeremonyDraft({recoveryId:'recovery-2026-0001',performedAt:'2026-08-11T15:04:00.000Z',organization:'Acme',policyEpoch:2,fromTrustEpoch:1,toTrustEpoch:2,lastKnownGoodBundleHash:organizationPolicyBundleHash(bundle1),lastKnownGoodCheckpointDigest:sha256Integrity('checkpoint-last-known-good'),candidateTrustStoreFingerprint:organizationTrustStoreFingerprint(trust2),reason:'authority-compromise',ticket:'INC-2026-100'});
let recovery=signOrganizationRecoveryCeremonyDraft(recoveryDraft,'recovery-1',recovery1.privatePem);
recovery=authorizeOrganizationRecoveryCeremony(recovery,'recovery-2',recovery2.privatePem);
verifyOrganizationRecoveryCeremony(recovery,{trustStore:bootstrap,expected:{lastKnownGoodBundleHash:organizationPolicyBundleHash(bundle1),candidateTrustStoreFingerprint:organizationTrustStoreFingerprint(trust2)}});

// Recovery is real: the recovering bundle is authorized by the new authority, not the unavailable old authority.
let bundle2=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T15:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,recoveryCeremony:recovery},'new-a',newA.privatePem);
bundle2=authorizeOrganizationPolicyBundle(bundle2,'new-b',newB.privatePem);
const recovered=verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle1,bundle2]},{bootstrapTrustStore:bootstrap});
assert.equal(recovered.latest.trustEpoch,2);

const forgedRecovery={...recovery,lastKnownGoodBundleHash:sha256Integrity('other-bundle')};
assert.throws(()=>signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T15:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(bundle1),policy:policy2,trustStore:trust2,recoveryCeremony:forgedRecovery},'new-a',newA.privatePem),/RECOVERY_TAMPERED/);

const entries=[0,1,2,3].map((index)=>createOrganizationTransparencyLogEntry({index,recordedAt:new Date(Date.parse('2026-08-11T15:10:00.000Z')+index*1000).toISOString(),organization:'Acme',artifactKind:'policy-bundle',artifactDigest:sha256Integrity(`artifact-${index}`)}));
let cp2=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraftFromEntries(entries.slice(0,2),'2026-08-11T15:12:00.000Z'),'witness-1',witness1.privatePem);
cp2=authorizeOrganizationTransparencyLogCheckpoint(cp2,'witness-3',witness3.privatePem);
let cp4=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraftFromEntries(entries,'2026-08-11T15:14:00.000Z'),'witness-1',witness1.privatePem);
cp4=authorizeOrganizationTransparencyLogCheckpoint(cp4,'witness-3',witness3.privatePem);
const consistency=createOrganizationTransparencyConsistencyProof(entries,2,4);
verifyOrganizationTransparencyCheckpointProgression(cp2,cp4,consistency,trust2);
assert.throws(()=>verifyOrganizationTransparencyCheckpointProgression(cp2,cp4,{...consistency,secondRootHash:sha256Integrity('tampered')},trust2),/CONSISTENCY|PROGRESSION/);

// Same witness signs two roots for the same tree size -> cryptographic equivocation proof.
let conflicting=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraft({issuedAt:'2026-08-11T15:14:30.000Z',organization:'Acme',treeSize:4,rootHash:sha256Integrity('evil-root')}),'witness-1',witness1.privatePem);
conflicting=authorizeOrganizationTransparencyLogCheckpoint(conflicting,'witness-3',witness3.privatePem);
const equivocation=createOrganizationTransparencyEquivocationProof(cp4,conflicting,trust2,'2026-08-11T15:15:00.000Z');
assert.deepEqual(equivocation.conflictingWitnesses,['witness-1','witness-3']);
verifyOrganizationTransparencyEquivocationProof(equivocation,trust2);
assert.throws(()=>verifyOrganizationTransparencyEquivocationProof({...equivocation,digest:sha256Integrity('tampered')},trust2),/EQUIVOCATION_TAMPERED/);

const receipt1=createOrganizationTransparencyReplicaReceipt(cp4,'replica-1',replica1.privatePem,'2026-08-11T15:15:10.000Z');
const receipt2=createOrganizationTransparencyReplicaReceipt(cp4,'replica-2',replica2.privatePem,'2026-08-11T15:15:11.000Z');
const receipt3=createOrganizationTransparencyReplicaReceipt(cp4,'replica-3',replica3.privatePem,'2026-08-11T15:15:12.000Z');
assert.throws(()=>verifyOrganizationTransparencyReplicaQuorum([receipt1,receipt2],{trustStore:trust2,checkpoint:cp4,now:new Date('2026-08-11T15:16:00.000Z')}),/REPLICA_FEDERATION_NOT_MET/);
verifyOrganizationTransparencyReplicaQuorum([receipt1,receipt3],{trustStore:trust2,checkpoint:cp4,now:new Date('2026-08-11T15:16:00.000Z'),minimumTreeSize:6});
assert.throws(()=>verifyOrganizationTransparencyReplicaQuorum([{...receipt3,rootHash:sha256Integrity('tamper')},receipt1],{trustStore:trust2,checkpoint:cp4,now:new Date('2026-08-11T15:16:00.000Z')}),/REPLICA_CHECKPOINT_MISMATCH/);
assert.throws(()=>verifyOrganizationTransparencyReplicaQuorum([receipt1,receipt3],{trustStore:trust2,checkpoint:cp4,now:new Date('2026-08-11T15:16:00.000Z'),minimumTreeSize:7}),/REPLICA_LAG_EXCEEDED/);

// HSM/KMS adapters locally verify the returned signature; wrong devices cannot smuggle arbitrary bytes.
const hsm=createHsmGovernanceSigningProvider({signer:'remote-signer',keyId:'hsm:slot-1:key-7',publicKey:remoteKey.publicPem,hsm:{async sign(payload){return cryptoSign(null,Buffer.from(payload),remoteKey.privateKey);}}});
assert.equal(Buffer.from(await hsm.signEd25519(Buffer.from('hsm-payload'))).length,64);
const kmsBad=createKmsGovernanceSigningProvider({signer:'remote-signer',keyId:'kms:key-7',publicKey:remoteKey.publicPem,kms:{async sign(){return Buffer.alloc(64);}}});
await assert.rejects(()=>kmsBad.signEd25519(Buffer.from('kms-payload')),/KMS_SIGNATURE_INVALID/);

let lastRequest;
const remote=createRemoteGovernanceSigningProvider({signer:'remote-signer',keyId:'remote:key-7',publicKey:remoteKey.publicPem,clock:()=>new Date('2026-08-11T15:20:00.000Z'),transport:{async send(request){lastRequest=request;const payload=Buffer.from(request.payload,'base64');return {schema:ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA,responseVersion:1,requestId:request.requestId,signer:request.signer,keyId:request.keyId,payloadDigest:request.payloadDigest,challenge:request.challenge,signatureAlgorithm:'ed25519',signature:cryptoSign(null,payload,remoteKey.privateKey).toString('base64')};}}});
assert.equal(Buffer.from(await remote.signEd25519(Buffer.from('remote-payload'))).length,64);
assert.ok(lastRequest?.challenge);
const mismatched=createRemoteGovernanceSigningProvider({signer:'remote-signer',keyId:'remote:key-7',publicKey:remoteKey.publicPem,clock:()=>new Date('2026-08-11T15:20:00.000Z'),transport:{async send(request){const payload=Buffer.from(request.payload,'base64');return {schema:ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA,responseVersion:1,requestId:request.requestId,signer:request.signer,keyId:request.keyId,payloadDigest:request.payloadDigest,challenge:Buffer.alloc(32,1).toString('base64'),signatureAlgorithm:'ed25519',signature:cryptoSign(null,payload,remoteKey.privateKey).toString('base64')};}}});
await assert.rejects(()=>mismatched.signEd25519(Buffer.from('remote-payload')),/REMOTE_SIGNING_RESPONSE_MISMATCH/);

console.log('VX Phase 10 enterprise governance verification passed: recoverable authority transition, replicated transparency quorum, checkpoint consistency, witness equivocation proof, locally verified HSM/KMS adapters, and challenge-bound remote signing.');
