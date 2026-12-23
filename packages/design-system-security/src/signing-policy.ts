import type { DesignSystemSecurityConfig } from '@vx-foundation/types';

export type DesignSystemSigningMode = 'unsigned' | 'local-key' | 'provider';

/**
 * Enforces the custody class independently from the CLI so alternate enterprise
 * tooling cannot bypass managed-signing policy by calling lower-level APIs.
 */
export function assertDesignSystemSigningMode(
  policy: DesignSystemSecurityConfig | undefined,
  mode: DesignSystemSigningMode
): void {
  if (policy?.managedSigningRequired === true && mode !== 'provider') {
    throw new Error('VX_DESIGN_MANAGED_SIGNING_REQUIRED: Enterprise design-system policy requires provider-backed HSM/KMS/Vault/PKCS#11/remote signing and forbids private-key files.');
  }
  if (policy?.requireSignatures === true && mode === 'unsigned') {
    throw new Error('VX_DESIGN_SIGNATURE_REQUIRED: Design-system policy requires an Ed25519 attestation.');
  }
}
