import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import type { DesignSystemProviderResult } from '@vx-foundation/design-system-providers';
import type { GovernanceSigningProvider } from '@vx-foundation/governance';
import { canonicalizeDesignSystemAttestation } from './canonical.js';
import { designSystemSourceIntegrity } from './integrity.js';
import { DESIGN_SYSTEM_ATTESTATION_SCHEMA, type DesignSystemAttestationPayload, type SignedDesignSystemAttestation } from './types.js';

const SAFE_SIGNER = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,255}$/u;

export function createDesignSystemAttestation(input: { sourcePath: string; source: string | Uint8Array; result: DesignSystemProviderResult }): DesignSystemAttestationPayload {
  const sourcePath = safeSourcePath(input.sourcePath);
  return deepFreeze({
    schema: DESIGN_SYSTEM_ATTESTATION_SCHEMA,
    attestationVersion: 1 as const,
    provider: { id: input.result.metadata.id, format: input.result.metadata.format, source: sourcePath, pipelineVersion: input.result.metadata.pipelineVersion },
    designSystem: { name: input.result.system.name, version: input.result.system.version },
    sourceIntegrity: designSystemSourceIntegrity(input.source),
    revision: input.result.revision
  });
}

export function signDesignSystemAttestation(payload: DesignSystemAttestationPayload, options: { signer: string; privateKey: string | Buffer }): SignedDesignSystemAttestation {
  if (!SAFE_SIGNER.test(options.signer)) throw new TypeError('VX design-system signer identity is invalid.');
  const signature = sign(null, Buffer.from(canonicalizeDesignSystemAttestation(payload)), createPrivateKey(options.privateKey)).toString('base64');
  return deepFreeze({ ...payload, signer: options.signer, signatureAlgorithm: 'ed25519' as const, signature });
}


export async function signDesignSystemAttestationWithProvider(
  payload: DesignSystemAttestationPayload,
  provider: GovernanceSigningProvider
): Promise<SignedDesignSystemAttestation> {
  if (!SAFE_SIGNER.test(provider.signer)) throw new TypeError('VX design-system signing provider signer identity is invalid.');
  const result = await provider.signEd25519(Buffer.from(canonicalizeDesignSystemAttestation(payload), 'utf8'));
  const bytes = typeof result === 'string' ? decodeProviderSignature(result) : Buffer.from(result);
  if (bytes.length !== 64) throw new Error(`VX_DESIGN_SIGNING_PROVIDER_INVALID_SIGNATURE: Provider for '${provider.signer}' returned a non-Ed25519 signature.`);
  return deepFreeze({ ...payload, signer: provider.signer, signatureAlgorithm: 'ed25519' as const, signature: bytes.toString('base64') });
}

function decodeProviderSignature(value: string): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) throw new Error('VX_DESIGN_SIGNING_PROVIDER_INVALID_SIGNATURE: Provider returned non-base64 signature data.');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) throw new Error('VX_DESIGN_SIGNING_PROVIDER_INVALID_SIGNATURE: Provider returned non-canonical base64 signature data.');
  return bytes;
}

export function verifyDesignSystemAttestation(attestation: SignedDesignSystemAttestation, publicKey: string | Buffer): boolean {
  if (attestation.signatureAlgorithm !== 'ed25519' || !SAFE_SIGNER.test(attestation.signer) || typeof attestation.signature !== 'string') return false;
  const { signer: _signer, signatureAlgorithm: _algorithm, signature, ...payload } = attestation;
  try {
    return verify(null, Buffer.from(canonicalizeDesignSystemAttestation(payload)), createPublicKey(publicKey), Buffer.from(signature, 'base64'));
  } catch { return false; }
}

function safeSourcePath(value: string): string {
  if (typeof value !== 'string' || !value || value.length > 4096 || value.startsWith('/') || value.includes('\\') || value.split('/').includes('..') || /[\0\r\n]/u.test(value)) throw new TypeError('VX design-system attestation source must be a safe project-relative path.');
  return value;
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return value;
}
