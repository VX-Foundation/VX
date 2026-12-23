import type { DesignSystemSecurityConfig } from '@vx-foundation/types';
import type { DesignSystemSupplyChainVerification } from './types.js';

export interface DesignSystemSecurityAudit {
  identity: string;
  provider: string;
  format: string;
  pipelineVersion: number;
  sourceIntegrity: string;
  revision: string;
  locked: boolean;
  signed: boolean;
  signer?: string;
  policy: Readonly<{ requireLockfile: boolean; frozenLockfile: boolean; requireSignatures: boolean; managedSigningRequired: boolean; cacheImports: boolean }>;
  warnings: readonly string[];
}

export function createDesignSystemSecurityAudit(input: { verification: DesignSystemSupplyChainVerification; policy?: DesignSystemSecurityConfig; warnings?: readonly string[] }): DesignSystemSecurityAudit {
  const a = input.verification.attestation; const p = input.policy;
  return Object.freeze({
    identity: `${a.designSystem.name}@${a.designSystem.version}`,
    provider: a.provider.id,
    format: a.provider.format,
    pipelineVersion: a.provider.pipelineVersion,
    sourceIntegrity: a.sourceIntegrity,
    revision: a.revision,
    locked: input.verification.locked,
    signed: input.verification.signed,
    ...(input.verification.signer ? { signer: input.verification.signer } : {}),
    policy: Object.freeze({ requireLockfile: p?.requireLockfile === true, frozenLockfile: p?.frozenLockfile === true, requireSignatures: p?.requireSignatures === true, managedSigningRequired: p?.managedSigningRequired === true, cacheImports: p?.cacheImports !== false }),
    warnings: Object.freeze([...(input.warnings ?? [])])
  });
}
