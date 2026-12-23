import type { OrganizationAuthoritySignature } from './types.js';

export interface GovernanceSigningProvider {
  /** Stable public signer identity represented in governance documents. */
  readonly signer: string;
  /** Optional provider-specific non-secret key identifier, e.g. KMS key ARN or HSM object label. */
  readonly keyId?: string;
  /** Providers receive the exact UTF-8 payload bytes that must be signed with Ed25519. */
  signEd25519(payload: Uint8Array): Promise<Uint8Array | string>;
}

export async function signDetachedEd25519WithProvider(payload: string, provider: GovernanceSigningProvider): Promise<OrganizationAuthoritySignature> {
  const result = await provider.signEd25519(Buffer.from(payload, 'utf8'));
  const signature = typeof result === 'string' ? result : Buffer.from(result).toString('base64');
  const bytes = Buffer.from(signature, 'base64');
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(signature) || bytes.length !== 64) {
    throw new Error(`VX_GOVERNANCE_SIGNING_PROVIDER_INVALID_SIGNATURE: Provider for '${provider.signer}' returned a non-Ed25519 signature.`);
  }
  return Object.freeze({ signer: provider.signer, signatureAlgorithm: 'ed25519', signature });
}
