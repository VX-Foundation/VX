import { createPublicKey, randomUUID, verify as cryptoVerify } from 'node:crypto';
import type { GovernanceSigningProvider } from './signing-provider.js';
import { sha256Integrity } from './signing.js';

export type ManagedEd25519ProviderKind = 'aws-kms' | 'azure-key-vault' | 'gcp-kms' | 'vault-transit' | 'pkcs11';

/**
 * Small provider-neutral boundary implemented by infrastructure-specific SDK code.
 * VX never receives private-key bytes, credentials, sessions, or key material.
 */
export interface ManagedEd25519SigningClient {
  signEd25519(input: Readonly<{
    provider: ManagedEd25519ProviderKind;
    keyId: string;
    requestId: string;
    payload: Uint8Array;
    payloadDigest: string;
  }>): Promise<Readonly<{ signature: Uint8Array | string; keyId?: string }>>;
}

export interface ManagedEd25519ProviderInput {
  signer: string;
  keyId: string;
  publicKey: string;
  client: ManagedEd25519SigningClient;
}

export function createAwsKmsGovernanceSigningProvider(input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  return managedProvider('aws-kms', input);
}
export function createAzureKeyVaultGovernanceSigningProvider(input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  return managedProvider('azure-key-vault', input);
}
export function createGcpKmsGovernanceSigningProvider(input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  return managedProvider('gcp-kms', input);
}
export function createVaultTransitGovernanceSigningProvider(input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  return managedProvider('vault-transit', input);
}
export function createPkcs11GovernanceSigningProvider(input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  return managedProvider('pkcs11', input);
}

function managedProvider(kind: ManagedEd25519ProviderKind, input: ManagedEd25519ProviderInput): GovernanceSigningProvider {
  const signer = identity(input.signer, `${kind}.signer`);
  const keyId = text(input.keyId, `${kind}.keyId`, 1024);
  if (!input.publicKey.trim()) throw new TypeError(`VX ${kind} publicKey is required for local verification.`);
  createPublicKey(input.publicKey); // eagerly reject malformed keys
  return Object.freeze({
    signer,
    keyId,
    async signEd25519(payload: Uint8Array): Promise<Uint8Array> {
      if (!(payload instanceof Uint8Array) || payload.byteLength === 0 || payload.byteLength > 1024 * 1024) {
        throw new TypeError('VX managed signing payload must contain 1..1048576 bytes.');
      }
      const result = await input.client.signEd25519(Object.freeze({
        provider: kind,
        keyId,
        requestId: randomUUID(),
        payload: Buffer.from(payload),
        payloadDigest: sha256Integrity(Buffer.from(payload))
      }));
      if (result.keyId !== undefined && result.keyId !== keyId) {
        throw new Error(`VX_GOVERNANCE_MANAGED_SIGNING_KEY_MISMATCH: ${kind} answered for '${result.keyId}', expected '${keyId}'.`);
      }
      const signature = decodeSignature(result.signature, kind);
      if (!cryptoVerify(null, Buffer.from(payload), createPublicKey(input.publicKey), signature)) {
        throw new Error(`VX_GOVERNANCE_MANAGED_SIGNING_SIGNATURE_INVALID: ${kind} signature failed local Ed25519 verification.`);
      }
      return signature;
    }
  });
}

function decodeSignature(value: Uint8Array | string, kind: ManagedEd25519ProviderKind): Buffer {
  const bytes = typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value);
  if (bytes.length !== 64) throw new Error(`VX_GOVERNANCE_MANAGED_SIGNING_SIGNATURE_FORMAT: ${kind} must return a raw 64-byte Ed25519 signature.`);
  return bytes;
}
function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\0\r\n]/u.test(value)) throw new TypeError(`VX ${label} is invalid.`);
  return value;
}
function identity(value: unknown, label: string): string {
  const v = text(value, label, 256);
  if (!/^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u.test(v)) throw new TypeError(`VX ${label} identity '${v}' is invalid.`);
  return v;
}
