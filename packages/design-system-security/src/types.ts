import type { DesignSystemProviderFormat, DesignSystemProviderResult } from '@vx-foundation/design-system-providers';
import type { DesignSystemProviderConfigFormat, DesignSystemSecurityConfig, DesignSystemSourceKind } from '@vx-foundation/types';

export const DESIGN_SYSTEM_ATTESTATION_SCHEMA = 'https://vx.veellv.tech/schemas/design-system-attestation/v1' as const;
export const DESIGN_SYSTEM_LOCK_SCHEMA = 'https://vx.veellv.tech/schemas/design-system-lock/v1' as const;

export interface DesignSystemAttestationPayload {
  schema: typeof DESIGN_SYSTEM_ATTESTATION_SCHEMA;
  attestationVersion: 1;
  provider: Readonly<{ id: string; format: DesignSystemProviderFormat; source: string; pipelineVersion: 1 }>;
  designSystem: Readonly<{ name: string; version: string }>;
  sourceIntegrity: string;
  revision: string;
}

export interface SignedDesignSystemAttestation extends DesignSystemAttestationPayload {
  signer: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export type DesignSystemAttestation = DesignSystemAttestationPayload | SignedDesignSystemAttestation;

export interface DesignSystemLockEntry {
  path: string;
  configuredFormat: DesignSystemProviderConfigFormat;
  attestation: DesignSystemAttestation;
}

export interface DesignSystemLockfile {
  schema: typeof DESIGN_SYSTEM_LOCK_SCHEMA;
  lockVersion: 1;
  entries: Readonly<Record<string, DesignSystemLockEntry>>;
}

export interface DesignSystemSupplyChainInput {
  root: string;
  sourcePath: string;
  configuredFormat: DesignSystemProviderConfigFormat;
  source: string | Uint8Array;
  result: DesignSystemProviderResult;
  policy?: DesignSystemSecurityConfig;
  /** Explicit trust-boundary source kind. Defaults to remote/file for backwards compatibility. */
  sourceKind?: DesignSystemSourceKind;
  /** True when bytes originated from controlled remote acquisition. */
  remote?: boolean;
}

export interface DesignSystemSupplyChainVerification {
  attestation: DesignSystemAttestationPayload;
  locked: boolean;
  signed: boolean;
  signer?: string;
}
