import {
  ORGANIZATION_TRANSPARENCY_EQUIVOCATION_PROOF_SCHEMA,
  ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA,
  type OrganizationTransparencyConsistencyProof,
  type OrganizationTransparencyEquivocationProof,
  type OrganizationTransparencyLogCheckpoint,
  type OrganizationTransparencyReplicaReceipt,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { validateOrganizationTransparencyLogCheckpoint, verifyOrganizationTransparencyConsistencyProof, verifyOrganizationTransparencyLogCheckpoint } from './transparency-log.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;

interface ReplicaReceiptDraft {
  schema: typeof ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA;
  receiptVersion: 1;
  issuedAt: string;
  organization: string;
  replica: string;
  checkpointDigest: string;
  treeSize: number;
  rootHash: string;
}

export function createOrganizationTransparencyReplicaReceipt(checkpointInput: unknown, replica: string, privateKey: string, issuedAt = new Date().toISOString()): OrganizationTransparencyReplicaReceipt {
  const checkpoint = validateCheckpointWithoutTrust(checkpointInput);
  const draft = replicaDraft(checkpoint, replica, issuedAt);
  return Object.freeze({ ...draft, signatureAlgorithm: 'ed25519', signature: signDetachedEd25519(canonicalizeGovernanceValue(draft), privateKey) });
}

export async function createOrganizationTransparencyReplicaReceiptWithProvider(checkpointInput: unknown, provider: GovernanceSigningProvider, issuedAt = new Date().toISOString()): Promise<OrganizationTransparencyReplicaReceipt> {
  const checkpoint = validateCheckpointWithoutTrust(checkpointInput);
  const draft = replicaDraft(checkpoint, provider.signer, issuedAt);
  const signature = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return Object.freeze({ ...draft, signatureAlgorithm: 'ed25519', signature: signature.signature });
}

export function validateOrganizationTransparencyReplicaReceipt(value: unknown): OrganizationTransparencyReplicaReceipt {
  const raw = record(value, 'transparency replica receipt');
  exact(raw,new Set(['schema','receiptVersion','issuedAt','organization','replica','checkpointDigest','treeSize','rootHash','signatureAlgorithm','signature']),'transparency replica receipt');
  if(raw['schema']!==ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA||raw['receiptVersion']!==1)throw new TypeError('VX transparency replica receipt schema/version is unsupported.');
  if(raw['signatureAlgorithm']!=='ed25519')throw new TypeError('VX transparency replica signatureAlgorithm must be ed25519.');
  return Object.freeze({schema:ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA,receiptVersion:1,issuedAt:canonicalTime(raw['issuedAt'],'replica.issuedAt'),organization:safeText(raw['organization'],'replica.organization',256),replica:safeIdentity(raw['replica'],'replica.replica'),checkpointDigest:integrity(raw['checkpointDigest'],'replica.checkpointDigest'),treeSize:nonNegative(raw['treeSize'],'replica.treeSize'),rootHash:integrity(raw['rootHash'],'replica.rootHash'),signatureAlgorithm:'ed25519',signature:signature64(raw['signature'],'replica.signature')});
}

export function verifyOrganizationTransparencyReplicaQuorum(receiptsInput: readonly unknown[], options: {
  trustStore: OrganizationTrustStore;
  checkpoint: unknown;
  now?: Date;
  minimumTreeSize?: number;
}): Readonly<{ checkpoint: OrganizationTransparencyLogCheckpoint; receipts: readonly OrganizationTransparencyReplicaReceipt[]; replicas: readonly string[] }> {
  const trustStore=validateOrganizationTrustStore(options.trustStore); const service=trustStore.transparencyService;if(!service)throw new Error('VX_GOVERNANCE_TRANSPARENCY_SERVICE_TRUST_REQUIRED: Trust store does not define transparency-service replicas.');
  const checkpoint=verifyOrganizationTransparencyLogCheckpoint(options.checkpoint,{trustStore});
  if(!Array.isArray(receiptsInput)||receiptsInput.length===0||receiptsInput.length>64)throw new TypeError('VX transparency replica quorum requires 1..64 receipts.');
  const receipts=receiptsInput.map(validateOrganizationTransparencyReplicaReceipt); const seen=new Set<string>(); const valid:string[]=[];
  const now=(options.now??new Date()).getTime();
  for(const receipt of receipts){
    if(seen.has(receipt.replica))throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_DUPLICATE: Duplicate receipt from '${receipt.replica}'.`);seen.add(receipt.replica);
    if(receipt.organization!==checkpoint.organization||receipt.checkpointDigest!==checkpoint.digest||receipt.treeSize!==checkpoint.treeSize||receipt.rootHash!==checkpoint.rootHash)throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_CHECKPOINT_MISMATCH: Replica '${receipt.replica}' acknowledged a different checkpoint.`);
    if(Date.parse(receipt.issuedAt)<Date.parse(checkpoint.issuedAt))throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_TIME_INVALID: Replica '${receipt.replica}' receipt predates its checkpoint.`);
    if(Date.parse(receipt.issuedAt)>now)throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_FUTURE: Replica '${receipt.replica}' receipt is in the future.`);
    const key=ownString(service.publicKeys,receipt.replica);if(!key)throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_DENIED: Replica '${receipt.replica}' is not trusted.`);
    const draft=receiptDraft(receipt);if(!verifyDetachedEd25519(canonicalizeGovernanceValue(draft),receipt.signature,key))throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_SIGNATURE_INVALID: Replica '${receipt.replica}' signature is invalid.`); valid.push(receipt.replica);
  }
  if(valid.length<service.threshold)throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_QUORUM_NOT_MET: ${valid.length} valid replica receipts; ${service.threshold} required.`);
  assertOrganizationRegionalQuorum(valid,service.federation,'VX_GOVERNANCE_TRANSPARENCY_REPLICA_FEDERATION_NOT_MET','Transparency replica quorum');
  if(options.minimumTreeSize!==undefined){if(!Number.isSafeInteger(options.minimumTreeSize)||options.minimumTreeSize<0)throw new TypeError('VX minimumTreeSize must be a non-negative safe integer.');if(checkpoint.treeSize+service.maxLagEntries<options.minimumTreeSize)throw new Error(`VX_GOVERNANCE_TRANSPARENCY_REPLICA_LAG_EXCEEDED: Replica checkpoint treeSize ${checkpoint.treeSize} lags minimum ${options.minimumTreeSize} by more than ${service.maxLagEntries}.`);}
  return Object.freeze({checkpoint,receipts:Object.freeze(receipts),replicas:Object.freeze(valid)});
}

export function verifyOrganizationTransparencyCheckpointProgression(previousInput: unknown, nextInput: unknown, consistencyInput: unknown, trustStore: OrganizationTrustStore): OrganizationTransparencyConsistencyProof {
  const previous=verifyOrganizationTransparencyLogCheckpoint(previousInput,{trustStore}); const next=verifyOrganizationTransparencyLogCheckpoint(nextInput,{trustStore});
  if(previous.organization!==next.organization)throw new Error('VX_GOVERNANCE_TRANSPARENCY_PROGRESSION_ORGANIZATION_MISMATCH: Checkpoints belong to different organizations.');
  if(next.treeSize<=previous.treeSize)throw new Error('VX_GOVERNANCE_TRANSPARENCY_PROGRESSION_SIZE_INVALID: New checkpoint must have a larger tree size.');
  if(Date.parse(next.issuedAt)<=Date.parse(previous.issuedAt))throw new Error('VX_GOVERNANCE_TRANSPARENCY_PROGRESSION_TIME_INVALID: New checkpoint must be issued later.');
  const proof=verifyOrganizationTransparencyConsistencyProof(consistencyInput);
  if(proof.organization!==previous.organization||proof.firstSize!==previous.treeSize||proof.secondSize!==next.treeSize||proof.firstRootHash!==previous.rootHash||proof.secondRootHash!==next.rootHash)throw new Error('VX_GOVERNANCE_TRANSPARENCY_PROGRESSION_PROOF_MISMATCH: Consistency proof does not bind the two signed checkpoints.');
  return proof;
}

export function createOrganizationTransparencyEquivocationProof(leftInput: unknown, rightInput: unknown, trustStore: OrganizationTrustStore, detectedAt = new Date().toISOString()): OrganizationTransparencyEquivocationProof {
  const left=verifyOrganizationTransparencyLogCheckpoint(leftInput,{trustStore}); const right=verifyOrganizationTransparencyLogCheckpoint(rightInput,{trustStore});
  const draft=equivocationDraft(left,right,detectedAt); const digest=sha256Integrity(canonicalizeGovernanceValue({...draft,digestAlgorithm:'sha256'}));
  return validateOrganizationTransparencyEquivocationProof({...draft,digestAlgorithm:'sha256',digest});
}

export function validateOrganizationTransparencyEquivocationProof(value: unknown): OrganizationTransparencyEquivocationProof {
  const raw=record(value,'transparency equivocation proof');exact(raw,new Set(['schema','proofVersion','detectedAt','organization','treeSize','leftCheckpoint','rightCheckpoint','conflictingWitnesses','digestAlgorithm','digest']),'transparency equivocation proof');
  if(raw['schema']!==ORGANIZATION_TRANSPARENCY_EQUIVOCATION_PROOF_SCHEMA||raw['proofVersion']!==1)throw new TypeError('VX transparency equivocation proof schema/version is unsupported.');
  const left=validateCheckpointWithoutTrust(raw['leftCheckpoint']); const right=validateCheckpointWithoutTrust(raw['rightCheckpoint']); const draft=equivocationDraft(left,right,raw['detectedAt']);
  if(raw['organization']!==draft.organization||raw['treeSize']!==draft.treeSize||!sameStrings(raw['conflictingWitnesses'],draft.conflictingWitnesses))throw new Error('VX_GOVERNANCE_TRANSPARENCY_EQUIVOCATION_STATE_MISMATCH: Equivocation summary does not match its checkpoints.');
  if(raw['digestAlgorithm']!=='sha256')throw new TypeError('VX transparency equivocation digestAlgorithm must be sha256.');const digest=integrity(raw['digest'],'equivocation.digest');const expected=sha256Integrity(canonicalizeGovernanceValue({...draft,digestAlgorithm:'sha256'}));if(digest!==expected)throw new Error('VX_GOVERNANCE_TRANSPARENCY_EQUIVOCATION_TAMPERED: Equivocation proof digest is invalid.');
  return Object.freeze({...draft,digestAlgorithm:'sha256',digest});
}

export function verifyOrganizationTransparencyEquivocationProof(value: unknown, trustStore: OrganizationTrustStore): OrganizationTransparencyEquivocationProof {
  const proof=validateOrganizationTransparencyEquivocationProof(value); verifyOrganizationTransparencyLogCheckpoint(proof.leftCheckpoint,{trustStore});verifyOrganizationTransparencyLogCheckpoint(proof.rightCheckpoint,{trustStore}); return proof;
}

function equivocationDraft(left:OrganizationTransparencyLogCheckpoint,right:OrganizationTransparencyLogCheckpoint,detectedAtInput:unknown){
  if(left.organization!==right.organization||left.treeSize!==right.treeSize)throw new Error('VX_GOVERNANCE_TRANSPARENCY_EQUIVOCATION_NOT_COMPARABLE: Checkpoints must share organization and treeSize.');if(left.rootHash===right.rootHash)throw new Error('VX_GOVERNANCE_TRANSPARENCY_EQUIVOCATION_ABSENT: Checkpoints have the same root.');
  const rightSigners=new Set(right.signatures.map((x)=>x.signer));const conflictingWitnesses=Object.freeze(left.signatures.map((x)=>x.signer).filter((x)=>rightSigners.has(x)).sort());if(conflictingWitnesses.length===0)throw new Error('VX_GOVERNANCE_TRANSPARENCY_EQUIVOCATION_NO_COMMON_WITNESS: No witness signed both conflicting roots.');
  return Object.freeze({schema:ORGANIZATION_TRANSPARENCY_EQUIVOCATION_PROOF_SCHEMA,proofVersion:1 as const,detectedAt:canonicalTime(detectedAtInput,'equivocation.detectedAt'),organization:left.organization,treeSize:left.treeSize,leftCheckpoint:left,rightCheckpoint:right,conflictingWitnesses});
}
function replicaDraft(checkpoint:OrganizationTransparencyLogCheckpoint,replica:string,issuedAt:unknown):ReplicaReceiptDraft{return Object.freeze({schema:ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA,receiptVersion:1,issuedAt:canonicalTime(issuedAt,'replica.issuedAt'),organization:checkpoint.organization,replica:safeIdentity(replica,'replica.replica'),checkpointDigest:checkpoint.digest,treeSize:checkpoint.treeSize,rootHash:checkpoint.rootHash});}
function receiptDraft(receipt:OrganizationTransparencyReplicaReceipt):ReplicaReceiptDraft{const{signatureAlgorithm:_a,signature:_s,...draft}=receipt;return draft;}
function validateCheckpointWithoutTrust(value:unknown):OrganizationTransparencyLogCheckpoint{return validateOrganizationTransparencyLogCheckpoint(value);}
function sameStrings(value:unknown,expected:readonly string[]):boolean{return Array.isArray(value)&&value.length===expected.length&&value.every((x,i)=>x===expected[i]);}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const t=Date.parse(text);if(!Number.isFinite(t)||new Date(t).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function nonNegative(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw new TypeError(`VX ${label} must be a non-negative safe integer.`);return Number(value);}
function signature64(value:unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
