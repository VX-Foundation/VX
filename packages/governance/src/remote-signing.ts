import { createPublicKey, randomBytes, randomUUID, verify as cryptoVerify } from 'node:crypto';
import {
  ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA,
  ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA,
  type GovernanceRemoteSigningRequest,
  type GovernanceRemoteSigningResponse
} from './types.js';
import { sha256Integrity } from './signing.js';
import type { GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/u;

export interface GovernanceRemoteSigningTransport {
  send(request: GovernanceRemoteSigningRequest): Promise<unknown>;
}

export interface VerifiedExternalEd25519Signer {
  sign(payload: Uint8Array, context: Readonly<{ signer: string; keyId: string }>): Promise<Uint8Array | string>;
}

export function createGovernanceRemoteSigningRequest(payload: Uint8Array, input: {
  signer: string;
  keyId: string;
  now?: Date;
  ttlMs?: number;
  requestId?: string;
  challenge?: string;
}): GovernanceRemoteSigningRequest {
  if (!(payload instanceof Uint8Array) || payload.byteLength === 0 || payload.byteLength > 1024 * 1024) throw new TypeError('VX remote signing payload must contain 1..1048576 bytes.');
  const now = input.now ?? new Date();
  const ttlMs = input.ttlMs ?? 30_000;
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1000 || ttlMs > 300_000) throw new TypeError('VX remote signing ttlMs must be between 1000 and 300000.');
  const request: GovernanceRemoteSigningRequest = {
    schema: ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA,
    requestVersion: 1,
    requestId: input.requestId ?? randomUUID(),
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttlMs).toISOString(),
    signer: input.signer,
    keyId: input.keyId,
    payloadEncoding: 'base64',
    payload: Buffer.from(payload).toString('base64'),
    payloadDigest: sha256Integrity(Buffer.from(payload)),
    challenge: input.challenge ?? randomBytes(32).toString('base64')
  };
  return validateGovernanceRemoteSigningRequest(request);
}

export function validateGovernanceRemoteSigningRequest(value: unknown): GovernanceRemoteSigningRequest {
  const raw = record(value, 'remote signing request');
  exact(raw, new Set(['schema','requestVersion','requestId','issuedAt','expiresAt','signer','keyId','payloadEncoding','payload','payloadDigest','challenge']), 'remote signing request');
  if (raw['schema'] !== ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA || raw['requestVersion'] !== 1) throw new TypeError('VX remote signing request schema/version is unsupported.');
  const requestId = safeToken(raw['requestId'], 'remoteSigning.requestId', 128);
  const issuedAt = canonicalTime(raw['issuedAt'], 'remoteSigning.issuedAt');
  const expiresAt = canonicalTime(raw['expiresAt'], 'remoteSigning.expiresAt');
  if (Date.parse(expiresAt) <= Date.parse(issuedAt) || Date.parse(expiresAt) - Date.parse(issuedAt) > 300_000) throw new Error('VX_GOVERNANCE_REMOTE_SIGNING_EXPIRY_INVALID: Remote signing request lifetime must be positive and no more than five minutes.');
  const signer = safeIdentity(raw['signer'], 'remoteSigning.signer');
  const keyId = safeToken(raw['keyId'], 'remoteSigning.keyId', 512);
  if (raw['payloadEncoding'] !== 'base64') throw new TypeError('VX remote signing payloadEncoding must be base64.');
  const payload = base64(raw['payload'], 'remoteSigning.payload', 2 * 1024 * 1024);
  const payloadBytes = Buffer.from(payload, 'base64');
  if (payloadBytes.length === 0 || payloadBytes.length > 1024 * 1024) throw new TypeError('VX remote signing payload must decode to 1..1048576 bytes.');
  const payloadDigest = integrity(raw['payloadDigest'], 'remoteSigning.payloadDigest');
  if (payloadDigest !== sha256Integrity(payloadBytes)) throw new Error('VX_GOVERNANCE_REMOTE_SIGNING_PAYLOAD_TAMPERED: payloadDigest does not match payload bytes.');
  const challenge = base64(raw['challenge'], 'remoteSigning.challenge', 256);
  if (Buffer.from(challenge, 'base64').length < 32) throw new TypeError('VX remote signing challenge must contain at least 256 bits.');
  return Object.freeze({ schema: ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA, requestVersion: 1, requestId, issuedAt, expiresAt, signer, keyId, payloadEncoding: 'base64', payload, payloadDigest, challenge });
}

export function validateGovernanceRemoteSigningResponse(value: unknown): GovernanceRemoteSigningResponse {
  const raw = record(value, 'remote signing response');
  exact(raw, new Set(['schema','responseVersion','requestId','signer','keyId','payloadDigest','challenge','signatureAlgorithm','signature']), 'remote signing response');
  if (raw['schema'] !== ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA || raw['responseVersion'] !== 1) throw new TypeError('VX remote signing response schema/version is unsupported.');
  if (raw['signatureAlgorithm'] !== 'ed25519') throw new TypeError('VX remote signing response signatureAlgorithm must be ed25519.');
  const signature = base64(raw['signature'], 'remoteSigning.signature', 16384);
  if (Buffer.from(signature, 'base64').length !== 64) throw new TypeError('VX remote signing response signature must contain exactly 64 bytes.');
  return Object.freeze({
    schema: ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA,
    responseVersion: 1,
    requestId: safeToken(raw['requestId'], 'remoteSigning.requestId', 128),
    signer: safeIdentity(raw['signer'], 'remoteSigning.signer'),
    keyId: safeToken(raw['keyId'], 'remoteSigning.keyId', 512),
    payloadDigest: integrity(raw['payloadDigest'], 'remoteSigning.payloadDigest'),
    challenge: base64(raw['challenge'], 'remoteSigning.challenge', 256),
    signatureAlgorithm: 'ed25519',
    signature
  });
}

export function createRemoteGovernanceSigningProvider(input: {
  signer: string;
  keyId: string;
  publicKey: string;
  transport: GovernanceRemoteSigningTransport;
  ttlMs?: number;
  clock?: () => Date;
}): GovernanceSigningProvider {
  const signer = safeIdentity(input.signer, 'remoteSigning.signer');
  const keyId = safeToken(input.keyId, 'remoteSigning.keyId', 512);
  if (!input.publicKey.trim()) throw new TypeError('VX remote signing publicKey is required for local response verification.');
  return Object.freeze({
    signer,
    keyId,
    async signEd25519(payload: Uint8Array): Promise<Uint8Array> {
      const now = input.clock?.() ?? new Date();
      const request = createGovernanceRemoteSigningRequest(payload, { signer, keyId, now, ...(input.ttlMs === undefined ? {} : { ttlMs: input.ttlMs }) });
      const response = validateGovernanceRemoteSigningResponse(await input.transport.send(request));
      if ((input.clock?.() ?? new Date()).getTime() >= Date.parse(request.expiresAt)) throw new Error('VX_GOVERNANCE_REMOTE_SIGNING_RESPONSE_EXPIRED: Remote signer response arrived after request expiry.');
      if (response.requestId !== request.requestId || response.signer !== request.signer || response.keyId !== request.keyId || response.payloadDigest !== request.payloadDigest || response.challenge !== request.challenge) {
        throw new Error('VX_GOVERNANCE_REMOTE_SIGNING_RESPONSE_MISMATCH: Remote signer response is not bound to the exact request/challenge/payload.');
      }
      if (!verifyRawEd25519(payload, response.signature, input.publicKey)) {
        throw new Error('VX_GOVERNANCE_REMOTE_SIGNING_SIGNATURE_INVALID: Remote signature failed local Ed25519 verification.');
      }
      return Buffer.from(response.signature, 'base64');
    }
  });
}

export function createHsmGovernanceSigningProvider(input: { signer: string; keyId: string; publicKey: string; hsm: VerifiedExternalEd25519Signer }): GovernanceSigningProvider {
  return externalProvider('HSM', input.signer, input.keyId, input.publicKey, input.hsm);
}

export function createKmsGovernanceSigningProvider(input: { signer: string; keyId: string; publicKey: string; kms: VerifiedExternalEd25519Signer }): GovernanceSigningProvider {
  return externalProvider('KMS', input.signer, input.keyId, input.publicKey, input.kms);
}

function externalProvider(kind: 'HSM'|'KMS', signerInput: string, keyIdInput: string, publicKey: string, delegate: VerifiedExternalEd25519Signer): GovernanceSigningProvider {
  const signer = safeIdentity(signerInput, `${kind}.signer`);
  const keyId = safeToken(keyIdInput, `${kind}.keyId`, 512);
  if (!publicKey.trim()) throw new TypeError(`VX ${kind} publicKey is required for local signature verification.`);
  return Object.freeze({
    signer,
    keyId,
    async signEd25519(payload: Uint8Array): Promise<Uint8Array> {
      const result = await delegate.sign(payload, Object.freeze({ signer, keyId }));
      const bytes = typeof result === 'string' ? Buffer.from(result, 'base64') : Buffer.from(result);
      if (bytes.length !== 64) throw new Error(`VX_GOVERNANCE_${kind}_INVALID_SIGNATURE: ${kind} returned a non-Ed25519 signature.`);
      const signature = bytes.toString('base64');
      if (!verifyRawEd25519(payload, signature, publicKey)) throw new Error(`VX_GOVERNANCE_${kind}_SIGNATURE_INVALID: ${kind} signature failed local verification.`);
      return bytes;
    }
  });
}


function verifyRawEd25519(payload: Uint8Array, signatureBase64: string, publicKey: string): boolean {
  try {
    const signature = Buffer.from(signatureBase64, 'base64');
    if (signature.length !== 64) return false;
    return cryptoVerify(null, Buffer.from(payload), createPublicKey(publicKey), signature);
  } catch { return false; }
}

function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function safeToken(value:unknown,label:string,max:number):string{const text=safeText(value,label,max);if(!/^[A-Za-z0-9][A-Za-z0-9._:/?#@+%=~-]*$/u.test(text))throw new TypeError(`VX ${label} is invalid.`);return text;}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const t=Date.parse(text);if(!Number.isFinite(t)||new Date(t).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function base64(value:unknown,label:string,max:number):string{const text=safeText(value,label,max);if(!B64.test(text))throw new TypeError(`VX ${label} must be canonical base64.`);const bytes=Buffer.from(text,'base64');if(bytes.toString('base64')!==text)throw new TypeError(`VX ${label} must be canonical base64.`);return text;}
