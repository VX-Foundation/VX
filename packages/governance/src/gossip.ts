import { verify as cryptoVerify, createPublicKey } from 'node:crypto';
import {
  ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA,
  type OrganizationTransparencyConsistencyProof,
  type OrganizationTransparencyGossipMessage,
  type OrganizationTransparencyLogCheckpoint,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, signDetachedEd25519, sha256Integrity as _sha256Integrity } from './signing.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';
import { verifyOrganizationTransparencyLogCheckpoint } from './transparency-log.js';
import { verifyOrganizationTransparencyCheckpointProgression } from './transparency-service.js';

export type OrganizationTransparencyGossipPairResult = Readonly<{ status: 'same' | 'consistent-advance'; head: OrganizationTransparencyGossipMessage }>;

type GossipDraft = Omit<OrganizationTransparencyGossipMessage, 'signatureAlgorithm' | 'signature'>;

export function createOrganizationTransparencyGossipDraft(checkpointInput: unknown, peer: string, sentAt: string): GossipDraft {
  const checkpoint = verifyCheckpointShape(checkpointInput);
  return Object.freeze({
    schema: ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA,
    gossipVersion: 1,
    sentAt: canonicalTime(sentAt, 'gossip.sentAt'),
    organization: checkpoint.organization,
    peer: identity(peer, 'gossip.peer'),
    checkpoint,
    checkpointDigest: checkpoint.digest
  });
}

export function signOrganizationTransparencyGossipDraft(draftInput: unknown, privateKey: string): OrganizationTransparencyGossipMessage {
  const draft = validateDraft(draftInput);
  const sig = signDetachedEd25519(canonicalizeGovernanceValue(draft), privateKey);
  return Object.freeze({ ...draft, signatureAlgorithm: 'ed25519', signature: sig });
}

export async function signOrganizationTransparencyGossipDraftWithProvider(draftInput: unknown, provider: GovernanceSigningProvider): Promise<OrganizationTransparencyGossipMessage> {
  const draft = validateDraft(draftInput);
  if (provider.signer !== draft.peer) throw new Error(`VX_GOVERNANCE_GOSSIP_SIGNER_MISMATCH: Provider '${provider.signer}' cannot sign gossip for '${draft.peer}'.`);
  const sig = await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft), provider);
  return Object.freeze({ ...draft, signatureAlgorithm: 'ed25519', signature: sig.signature });
}

export function validateOrganizationTransparencyGossipMessage(value: unknown): OrganizationTransparencyGossipMessage {
  const raw = record(value, 'transparency gossip');
  exact(raw, new Set(['schema','gossipVersion','sentAt','organization','peer','checkpoint','checkpointDigest','signatureAlgorithm','signature']), 'transparency gossip');
  if (raw['signatureAlgorithm'] !== 'ed25519') throw new TypeError('VX transparency gossip signatureAlgorithm must be ed25519.');
  const draft = validateDraft(raw);
  const signature = signature64(raw['signature'], 'gossip.signature');
  return Object.freeze({ ...draft, signatureAlgorithm: 'ed25519', signature });
}

export function verifyOrganizationTransparencyGossipMessage(value: unknown, options: { trustStore: OrganizationTrustStore; now?: Date }): OrganizationTransparencyGossipMessage {
  const message = validateOrganizationTransparencyGossipMessage(value);
  const service = options.trustStore.transparencyService;
  if (!service) throw new Error('VX_GOVERNANCE_GOSSIP_TRUST_MISSING: trust store has no transparencyService authority.');
  const key = ownString(service.publicKeys, message.peer);
  if (!key) throw new Error(`VX_GOVERNANCE_GOSSIP_PEER_DENIED: Peer '${message.peer}' is not a trusted transparency replica.`);
  const { signatureAlgorithm: _a, signature: _s, ...draft } = message;
  if (!cryptoVerify(null, Buffer.from(canonicalizeGovernanceValue(draft), 'utf8'), createPublicKey(key), Buffer.from(message.signature, 'base64'))) {
    throw new Error(`VX_GOVERNANCE_GOSSIP_SIGNATURE_INVALID: Peer '${message.peer}' signature is invalid.`);
  }
  const checkpoint = verifyOrganizationTransparencyLogCheckpoint(message.checkpoint, { trustStore: options.trustStore });
  if (checkpoint.digest !== message.checkpointDigest || checkpoint.organization !== message.organization) throw new Error('VX_GOVERNANCE_GOSSIP_CHECKPOINT_MISMATCH: Gossip summary does not bind its checkpoint.');
  const now = (options.now ?? new Date()).getTime();
  if (Date.parse(message.sentAt) < Date.parse(checkpoint.issuedAt)) throw new Error('VX_GOVERNANCE_GOSSIP_TIME_INVALID: Gossip predates its checkpoint.');
  if (Date.parse(message.sentAt) > now) throw new Error('VX_GOVERNANCE_GOSSIP_FUTURE: Gossip message is dated in the future.');
  return message;
}

export function verifyOrganizationTransparencyGossipPair(leftInput: unknown, rightInput: unknown, options: { trustStore: OrganizationTrustStore; consistencyProof?: OrganizationTransparencyConsistencyProof; now?: Date }): OrganizationTransparencyGossipPairResult {
  const left = verifyOrganizationTransparencyGossipMessage(leftInput, { trustStore: options.trustStore, ...(options.now ? { now: options.now } : {}) });
  const right = verifyOrganizationTransparencyGossipMessage(rightInput, { trustStore: options.trustStore, ...(options.now ? { now: options.now } : {}) });
  if (left.organization !== right.organization) throw new Error('VX_GOVERNANCE_GOSSIP_ORGANIZATION_MISMATCH: Gossip messages belong to different organizations.');
  const a = left.checkpoint, b = right.checkpoint;
  if (a.treeSize === b.treeSize) {
    if (a.rootHash !== b.rootHash) throw new Error(`VX_GOVERNANCE_GOSSIP_SPLIT_VIEW: Trusted peers observed different roots for treeSize ${a.treeSize}.`);
    return Object.freeze({ status: 'same', head: Date.parse(left.sentAt) >= Date.parse(right.sentAt) ? left : right });
  }
  const previous = a.treeSize < b.treeSize ? left : right;
  const next = a.treeSize < b.treeSize ? right : left;
  if (!options.consistencyProof) throw new Error('VX_GOVERNANCE_GOSSIP_CONSISTENCY_REQUIRED: Different tree sizes require a consistency proof.');
  verifyOrganizationTransparencyCheckpointProgression(previous.checkpoint, next.checkpoint, options.consistencyProof, options.trustStore);
  return Object.freeze({ status: 'consistent-advance', head: next });
}

function validateDraft(value: unknown): GossipDraft {
  const raw = record(value, 'transparency gossip draft');
  const allowed = new Set(['schema','gossipVersion','sentAt','organization','peer','checkpoint','checkpointDigest','signatureAlgorithm','signature']);
  exact(raw, allowed, 'transparency gossip draft');
  if (raw['schema'] !== ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA || raw['gossipVersion'] !== 1) throw new TypeError('VX transparency gossip schema/version is unsupported.');
  const checkpoint = verifyCheckpointShape(raw['checkpoint']);
  const organization = text(raw['organization'], 'gossip.organization', 256);
  if (checkpoint.organization !== organization) throw new Error('VX_GOVERNANCE_GOSSIP_ORGANIZATION_MISMATCH: Checkpoint organization differs from gossip organization.');
  const digest = integrity(raw['checkpointDigest'], 'gossip.checkpointDigest');
  if (digest !== checkpoint.digest) throw new Error('VX_GOVERNANCE_GOSSIP_CHECKPOINT_MISMATCH: checkpointDigest differs from checkpoint digest.');
  return Object.freeze({ schema: ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA, gossipVersion: 1, sentAt: canonicalTime(raw['sentAt'],'gossip.sentAt'), organization, peer: identity(raw['peer'],'gossip.peer'), checkpoint, checkpointDigest: digest });
}
function verifyCheckpointShape(value: unknown) {
  const raw = record(value, 'gossip checkpoint');
  const digest = integrity(raw['digest'], 'gossip.checkpoint.digest');
  const organization = text(raw['organization'], 'gossip.checkpoint.organization', 256);
  const treeSize = nonNegative(raw['treeSize'], 'gossip.checkpoint.treeSize');
  const rootHash = integrity(raw['rootHash'], 'gossip.checkpoint.rootHash');
  // Full checkpoint validation occurs in the trust-aware verifier. Preserve exact supplied object here.
  return Object.freeze({ ...(raw as unknown as OrganizationTransparencyLogCheckpoint), organization, treeSize, rootHash, digest });
}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function text(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function identity(value:unknown,label:string):string{const v=text(value,label,256);if(!/^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u.test(v))throw new TypeError(`VX ${label} identity '${v}' is invalid.`);return v;}
function canonicalTime(value:unknown,label:string):string{const v=text(value,label,64);const t=Date.parse(v);if(!Number.isFinite(t)||new Date(t).toISOString()!==v)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return v;}
function integrity(value:unknown,label:string):string{const v=text(value,label,128);if(!/^sha256-[A-Za-z0-9+/]{43}=$/u.test(v))throw new TypeError(`VX ${label} must be sha256 integrity.`);return v;}
function nonNegative(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<0)throw new TypeError(`VX ${label} must be a non-negative safe integer.`);return Number(value);}
function signature64(value:unknown,label:string):string{const v=text(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(v)||Buffer.from(v,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return v;}
function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
