import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ORGANIZATION_TRUST_STORE_SCHEMA,
  authorizeOrganizationRecoveryCeremony,
  authorizeOrganizationTransparencyLogCheckpoint,
  createAwsKmsGovernanceSigningProvider,
  createOrganizationOperationalAuditRecord,
  createOrganizationRecoveryCeremonyDraft,
  createOrganizationRecoveryState,
  createOrganizationTransparencyConsistencyProof,
  createOrganizationTransparencyGossipDraft,
  createOrganizationTransparencyHttpServer,
  createOrganizationTransparencyLogCheckpointDraft,
  createOrganizationTransparencyLogCheckpointDraftFromEntries,
  createOrganizationTransparencyLogEntry,
  createPkcs11GovernanceSigningProvider,
  createVaultTransitGovernanceSigningProvider,
  evaluateOrganizationSecurityAlerts,
  InMemoryOrganizationTransparencyStore,
  organizationTrustStoreFingerprint,
  sha256Integrity,
  signOrganizationRecoveryCeremonyDraft,
  signOrganizationTransparencyGossipDraft,
  signOrganizationTransparencyLogCheckpointDraft,
  transitionOrganizationRecoveryState,
  validateOrganizationRecoveryState,
  validateOrganizationTrustStore,
  verifyOrganizationOperationalAuditTrail,
  verifyOrganizationRecoveryStateChain,
  verifyOrganizationTransparencyGossipPair,
  writeOrganizationRecoveryStateFile,
  readOrganizationRecoveryStateFile
} from '../packages/governance/dist/index.js';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return {
    privateKey: pair.privateKey,
    privatePem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString()
  };
};
const authority=key(), recovery=key(), witness=key(), replicaA=key(), replicaB=key(), managed=key();
const trustStore=validateOrganizationTrustStore({
  schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,
  allowedSigners:['authority'],publicKeys:{authority:authority.publicPem},
  recovery:{threshold:1,publicKeys:{recovery:recovery.publicPem}},
  transparency:{threshold:1,publicKeys:{witness:witness.publicPem}},
  transparencyService:{threshold:2,publicKeys:{'replica-a':replicaA.publicPem,'replica-b':replicaB.publicPem},maxLagEntries:4}
});

// Managed providers never expose private keys to VX and locally verify every returned Ed25519 signature.
const client={async signEd25519(input){return {keyId:input.keyId,signature:cryptoSign(null,Buffer.from(input.payload),managed.privateKey)};}};
for(const provider of [
  createAwsKmsGovernanceSigningProvider({signer:'managed',keyId:'aws:key/1',publicKey:managed.publicPem,client}),
  createVaultTransitGovernanceSigningProvider({signer:'managed',keyId:'vault:transit/key/1',publicKey:managed.publicPem,client}),
  createPkcs11GovernanceSigningProvider({signer:'managed',keyId:'pkcs11:slot/1/object/7',publicKey:managed.publicPem,client})
]) assert.equal(Buffer.from(await provider.signEd25519(Buffer.from('phase11-managed-signing'))).length,64);
const wrongKey=createAwsKmsGovernanceSigningProvider({signer:'managed',keyId:'aws:key/1',publicKey:managed.publicPem,client:{async signEd25519(input){return {keyId:'aws:key/other',signature:cryptoSign(null,Buffer.from(input.payload),managed.privateKey)};}}});
await assert.rejects(()=>wrongKey.signEd25519(Buffer.from('payload')),/MANAGED_SIGNING_KEY_MISMATCH/);
const wrongSig=createAwsKmsGovernanceSigningProvider({signer:'managed',keyId:'aws:key/1',publicKey:managed.publicPem,client:{async signEd25519(){return {signature:Buffer.alloc(64)}}}});
await assert.rejects(()=>wrongSig.signEd25519(Buffer.from('payload')),/MANAGED_SIGNING_SIGNATURE_INVALID/);

// Gossip: signed replica observations require consistency for growth and reject same-size split views.
const entries=[0,1,2,3].map(index=>createOrganizationTransparencyLogEntry({index,recordedAt:new Date(Date.parse('2026-08-11T16:00:00.000Z')+index*1000).toISOString(),organization:'Acme',artifactKind:'policy-bundle',artifactDigest:sha256Integrity(`artifact-${index}`)}));
let cp2=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraftFromEntries(entries.slice(0,2),'2026-08-11T16:02:00.000Z'),'witness',witness.privatePem);
let cp4=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraftFromEntries(entries,'2026-08-11T16:04:00.000Z'),'witness',witness.privatePem);
const gossip2=signOrganizationTransparencyGossipDraft(createOrganizationTransparencyGossipDraft(cp2,'replica-a','2026-08-11T16:05:00.000Z'),replicaA.privatePem);
const gossip4=signOrganizationTransparencyGossipDraft(createOrganizationTransparencyGossipDraft(cp4,'replica-b','2026-08-11T16:05:01.000Z'),replicaB.privatePem);
const consistency=createOrganizationTransparencyConsistencyProof(entries,2,4);
assert.equal(verifyOrganizationTransparencyGossipPair(gossip2,gossip4,{trustStore,consistencyProof:consistency,now:new Date('2026-08-11T16:06:00.000Z')}).status,'consistent-advance');
assert.throws(()=>verifyOrganizationTransparencyGossipPair(gossip2,gossip4,{trustStore,now:new Date('2026-08-11T16:06:00.000Z')}),/GOSSIP_CONSISTENCY_REQUIRED/);
const evil=signOrganizationTransparencyLogCheckpointDraft(createOrganizationTransparencyLogCheckpointDraft({issuedAt:'2026-08-11T16:04:30.000Z',organization:'Acme',treeSize:4,rootHash:sha256Integrity('evil-root')}),'witness',witness.privatePem);
const evilGossip=signOrganizationTransparencyGossipDraft(createOrganizationTransparencyGossipDraft(evil,'replica-a','2026-08-11T16:05:02.000Z'),replicaA.privatePem);
assert.throws(()=>verifyOrganizationTransparencyGossipPair(gossip4,evilGossip,{trustStore,now:new Date('2026-08-11T16:06:00.000Z')}),/GOSSIP_SPLIT_VIEW/);

// Recovery state machine is digest chained and persisted with compare-and-swap.
const candidate=validateOrganizationTrustStore({...trustStore,allowedSigners:['authority-next'],publicKeys:{'authority-next':key().publicPem}});
const recoveryDraft=createOrganizationRecoveryCeremonyDraft({recoveryId:'DR-2026-001',performedAt:'2026-08-11T16:10:00.000Z',organization:'Acme',policyEpoch:7,fromTrustEpoch:3,toTrustEpoch:4,lastKnownGoodBundleHash:sha256Integrity('last-good-bundle'),candidateTrustStoreFingerprint:organizationTrustStoreFingerprint(candidate),reason:'control-plane-loss',ticket:'INC-2026-77'});
const ceremony=signOrganizationRecoveryCeremonyDraft(recoveryDraft,'recovery',recovery.privatePem);
const state0=createOrganizationRecoveryState(ceremony,{trustStore,updatedAt:'2026-08-11T16:10:01.000Z'});
const state1=transitionOrganizationRecoveryState(state0,{status:'applying',updatedAt:'2026-08-11T16:11:00.000Z'});
const state2=transitionOrganizationRecoveryState(state1,{status:'committed',updatedAt:'2026-08-11T16:12:00.000Z',recoveredBundleHash:sha256Integrity('recovered-bundle'),transparencyCheckpointDigest:cp4.digest});
assert.equal(verifyOrganizationRecoveryStateChain([state0,state1,state2],ceremony,trustStore).at(-1).status,'committed');
assert.throws(()=>validateOrganizationRecoveryState({...state2,ticket:'INC-TAMPERED'}),/RECOVERY_STATE_TAMPERED/);
assert.throws(()=>transitionOrganizationRecoveryState(state2,{status:'applying',updatedAt:'2026-08-11T16:13:00.000Z'}),/TRANSITION_DENIED/);
const dir=await mkdtemp(join(tmpdir(),'vx-phase11-'));const stateFile=join(dir,'recovery-state.json');
try{
  await writeOrganizationRecoveryStateFile(stateFile,state0,null);
  await writeOrganizationRecoveryStateFile(stateFile,state1,state0.digest);
  await assert.rejects(()=>writeOrganizationRecoveryStateFile(stateFile,state2,state0.digest),/RECOVERY_STATE_CAS_FAILED/);
  assert.equal((await readOrganizationRecoveryStateFile(stateFile))?.digest,state1.digest);
}finally{await rm(dir,{recursive:true,force:true});}

// Operational audit is hash-chained; critical/high events autonomously surface stable alerts.
const op0=createOrganizationOperationalAuditRecord({observedAt:'2026-08-11T16:20:00.000Z',organization:'Acme',code:'transparency-split-view',subject:'treeSize:4',artifactDigest:cp4.digest});
const op1=createOrganizationOperationalAuditRecord({observedAt:'2026-08-11T16:20:01.000Z',organization:'Acme',code:'remote-signing-failure',subject:'managed/aws:key/1'},op0);
assert.equal(verifyOrganizationOperationalAuditTrail([op0,op1]).length,2);
assert.equal(evaluateOrganizationSecurityAlerts([op0,op1],{createdAt:'2026-08-11T16:21:00.000Z'}).length,2);
assert.throws(()=>verifyOrganizationOperationalAuditTrail([op0,{...op1,subject:'tampered'}]),/OPERATIONAL_AUDIT_TAMPERED/);

// The HTTP transparency surface is bounded, write-authorized, append-only, and proof-capable.
const store=new InMemoryOrganizationTransparencyStore();
const checkpointSigner=createPkcs11GovernanceSigningProvider({signer:'witness',keyId:'pkcs11:witness',publicKey:witness.publicPem,client:{async signEd25519(input){return {keyId:input.keyId,signature:cryptoSign(null,Buffer.from(input.payload),witness.privateKey)};}}});
const server=createOrganizationTransparencyHttpServer({organization:'Acme',store,checkpointSigner,trustStore,authorizeWrite:ctx=>ctx.authorization==='Bearer phase11-test',now:()=>new Date('2026-08-11T16:30:00.000Z')});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
try{
  const address=server.address();assert.ok(address&&typeof address==='object');const base=`http://127.0.0.1:${address.port}`;
  let res=await fetch(`${base}/v1/entries`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({artifactKind:'policy-bundle',artifactDigest:sha256Integrity('http-artifact')})});assert.equal(res.status,403);
  res=await fetch(`${base}/v1/entries`,{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer phase11-test'},body:JSON.stringify({artifactKind:'policy-bundle',artifactDigest:sha256Integrity('http-artifact')})});assert.equal(res.status,201);
  res=await fetch(`${base}/v1/checkpoint`);assert.equal(res.status,200);const httpCheckpoint=await res.json();assert.equal(httpCheckpoint.treeSize,1);
  res=await fetch(`${base}/v1/proofs/inclusion?index=0&treeSize=1`);assert.equal(res.status,200);const proof=await res.json();assert.equal(proof.leafIndex,0);
  res=await fetch(`${base}/v1/entries?from=0&limit=100000`);assert.equal(res.status,200);const listing=await res.json();assert.equal(listing.entries.length,1);
}finally{await new Promise(resolve=>server.close(resolve));}

console.log('VX Phase 11 enterprise governance verification passed: managed KMS/HSM adapters, signed gossip anti-split-view, persistent CAS recovery state machine, bounded transparency HTTP service, and tamper-evident operational alerts.');
