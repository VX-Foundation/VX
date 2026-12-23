import type { DesignSystemProviderConfigFormat, DesignSystemSourceKind, PluginCapability, PluginExecutionMode, PluginPermission } from '@vx-foundation/types';

export const ORGANIZATION_POLICY_SCHEMA = 'https://vx.veellv.tech/schemas/organization-policy/v1' as const;
export const ORGANIZATION_TRUST_STORE_SCHEMA = 'https://vx.veellv.tech/schemas/organization-trust-store/v1' as const;
export const ORGANIZATION_POLICY_BUNDLE_SCHEMA = 'https://vx.veellv.tech/schemas/organization-policy-bundle/v1' as const;
export const ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA = 'https://vx.veellv.tech/schemas/organization-policy-distribution/v1' as const;
export const ORGANIZATION_GOVERNANCE_STATE_SCHEMA = 'https://vx.veellv.tech/schemas/organization-governance-state/v1' as const;
export const ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA = 'https://vx.veellv.tech/schemas/organization-governance-history/v1' as const;
export const ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA = 'https://vx.veellv.tech/schemas/organization-governance-evidence/v1' as const;
export const ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-checkpoint/v1' as const;
export const ORGANIZATION_RELEASE_ATTESTATION_SCHEMA = 'https://vx.veellv.tech/schemas/organization-release-attestation/v1' as const;
export const ORGANIZATION_ROOT_CEREMONY_SCHEMA = 'https://vx.veellv.tech/schemas/organization-root-ceremony/v1' as const;
export const ORGANIZATION_BREAK_GLASS_SCHEMA = 'https://vx.veellv.tech/schemas/organization-break-glass/v1' as const;
export const ORGANIZATION_TRANSPARENCY_LOG_ENTRY_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-log-entry/v1' as const;
export const ORGANIZATION_TRANSPARENCY_LOG_CHECKPOINT_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-log-checkpoint/v1' as const;
export const ORGANIZATION_TRANSPARENCY_INCLUSION_PROOF_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-inclusion-proof/v1' as const;
export const ORGANIZATION_TRANSPARENCY_CONSISTENCY_PROOF_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-consistency-proof/v1' as const;
export const ORGANIZATION_RECOVERY_CEREMONY_SCHEMA = 'https://vx.veellv.tech/schemas/organization-recovery-ceremony/v1' as const;
export const ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-replica-receipt/v1' as const;
export const ORGANIZATION_TRANSPARENCY_EQUIVOCATION_PROOF_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-equivocation-proof/v1' as const;
export const ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA = 'https://vx.veellv.tech/schemas/governance-remote-signing-request/v1' as const;
export const ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA = 'https://vx.veellv.tech/schemas/governance-remote-signing-response/v1' as const;
export const ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA = 'https://vx.veellv.tech/schemas/organization-transparency-gossip/v1' as const;
export const ORGANIZATION_RECOVERY_STATE_SCHEMA = 'https://vx.veellv.tech/schemas/organization-recovery-state/v1' as const;
export const ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA = 'https://vx.veellv.tech/schemas/organization-operational-audit/v1' as const;
export const ORGANIZATION_SECURITY_ALERT_SCHEMA = 'https://vx.veellv.tech/schemas/organization-security-alert/v1' as const;

export type OrganizationTrustProfile = 'baseline' | 'strict' | 'locked-down';
export type OrganizationPluginApprovalMode = 'trusted' | 'all';
export type OrganizationDesignApprovalMode = 'remote' | 'all';
export type OrganizationRevocationKind = 'policy' | 'plugin' | 'design-system';
export type OrganizationSbomFormat = 'spdx-json' | 'cyclonedx-json';
export type OrganizationBreakGlassScope = 'policy-distribution' | 'transparency' | 'release';
export type OrganizationTransparencyArtifactKind = 'policy-bundle' | 'governance-evidence' | 'release-attestation' | 'root-ceremony' | 'recovery-ceremony' | 'break-glass';
export type OrganizationRecoveryReason = 'authority-loss' | 'authority-compromise' | 'regional-disaster' | 'control-plane-loss';
export type OrganizationRecoveryStateStatus = 'authorized' | 'applying' | 'committed' | 'aborted';
export type OrganizationSecuritySeverity = 'info' | 'warning' | 'high' | 'critical';
export type OrganizationSecurityEventCode = 'transparency-split-view' | 'transparency-replica-lag' | 'remote-signing-failure' | 'recovery-authorized' | 'recovery-applying' | 'recovery-committed' | 'recovery-aborted' | 'break-glass-used';

export interface OrganizationPluginApproval {
  version?: string;
  integrity?: string;
  execution?: PluginExecutionMode;
}

export interface OrganizationDesignSystemApproval {
  version?: string;
  revision?: string;
  sourceIntegrity?: string;
}

export interface OrganizationPluginPolicy {
  allowed?: readonly string[];
  denied?: readonly string[];
  allowedCapabilities?: readonly PluginCapability[];
  deniedCapabilities?: readonly PluginCapability[];
  allowedPermissions?: readonly PluginPermission[];
  deniedPermissions?: readonly PluginPermission[];
  allowedSigners?: readonly string[];
  requireSignatures?: boolean;
  requireIntegrityPins?: boolean;
  allowLocalPlugins?: boolean;
  allowWorkspacePlugins?: boolean;
  allowTrustedPlugins?: boolean;
  approvalMode?: OrganizationPluginApprovalMode;
}

export interface OrganizationDesignSystemPolicy {
  allowed?: readonly string[];
  denied?: readonly string[];
  allowedSourceKinds?: readonly DesignSystemSourceKind[];
  deniedSourceKinds?: readonly DesignSystemSourceKind[];
  allowedFormats?: readonly DesignSystemProviderConfigFormat[];
  deniedFormats?: readonly DesignSystemProviderConfigFormat[];
  allowedSigners?: readonly string[];
  requireLockfile?: boolean;
  frozenLockfile?: boolean;
  requireSignatures?: boolean;
  managedSigningRequired?: boolean;
  /** Require every design-system asset to be pinned by SRI and verified against its bytes. */
  requireAssetIntegrity?: boolean;
  approvalMode?: OrganizationDesignApprovalMode;
  remote?: Readonly<{
    enabled?: boolean;
    allowedHosts?: readonly string[];
    deniedHosts?: readonly string[];
    allowPrivateNetwork?: boolean;
    maxBytes?: number;
    timeoutMs?: number;
    offline?: boolean;
  }>;
}

export interface OrganizationPolicyDocument {
  schema: typeof ORGANIZATION_POLICY_SCHEMA;
  policyVersion: 1;
  organization: string;
  profile: OrganizationTrustProfile;
  plugins?: OrganizationPluginPolicy;
  designSystems?: OrganizationDesignSystemPolicy;
  approvals?: Readonly<{
    plugins?: Readonly<Record<string, OrganizationPluginApproval>>;
    designSystems?: Readonly<Record<string, OrganizationDesignSystemApproval>>;
  }>;
  ci?: Readonly<{
    failOnWarnings?: boolean;
    requirePluginVerification?: boolean;
    requireDesignSystemVerification?: boolean;
  }>;
  signer: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationRegionalQuorumRegion {
  /** Distinct signer identities assigned exclusively to this region. */
  signers: readonly string[];
  /** Number of valid regional signers required for the region to count. */
  threshold: number;
}

export interface OrganizationRegionalQuorumPolicy {
  /** Number of independently satisfied regions required. */
  regionThreshold: number;
  regions: Readonly<Record<string, OrganizationRegionalQuorumRegion>>;
}

export interface OrganizationThresholdPolicy {
  /** Number of distinct valid signatures required globally. */
  threshold: number;
  /** Optional region-level quorum layered on top of the global threshold. */
  federation?: OrganizationRegionalQuorumPolicy;
}

export type OrganizationAuthorityTrustPolicy = OrganizationThresholdPolicy;

export interface OrganizationWitnessTrustPolicy extends OrganizationThresholdPolicy {
  /** Public keys for independent transparency witnesses. */
  publicKeys: Readonly<Record<string, string>>;
}

export interface OrganizationReleaseTrustPolicy extends OrganizationThresholdPolicy {
  /** Public keys authorized to attest governed release artifacts. */
  publicKeys: Readonly<Record<string, string>>;
}

export interface OrganizationRootCeremonyTrustPolicy extends OrganizationThresholdPolicy {
  /** Offline root-ceremony public keys. Private keys are expected to remain offline/HSM-backed. */
  publicKeys: Readonly<Record<string, string>>;
}

export interface OrganizationRecoveryTrustPolicy extends OrganizationThresholdPolicy {
  /** Independent recovery/custody keys. These keys must not overlap normal policy authority keys. */
  publicKeys: Readonly<Record<string, string>>;
}

export interface OrganizationTransparencyServiceTrustPolicy extends OrganizationThresholdPolicy {
  /** Public keys for independently operated transparency replicas. */
  publicKeys: Readonly<Record<string, string>>;
  /** Maximum permitted lag from the largest receipt in one verified replica set. */
  maxLagEntries: number;
}

export interface OrganizationBreakGlassTrustPolicy extends OrganizationThresholdPolicy {
  /** Independent emergency-authorization public keys. */
  publicKeys: Readonly<Record<string, string>>;
  /** Maximum authorization lifetime, bounded to 24 hours by validation. */
  maxTtlSeconds: number;
}

export interface OrganizationTrustStore {
  schema: typeof ORGANIZATION_TRUST_STORE_SCHEMA;
  trustStoreVersion: 1;
  /** Trust roots allowed to sign organization policies and enterprise bundles. */
  allowedSigners: readonly string[];
  /** Public keys for organization-policy and bundle-authority signers. */
  publicKeys: Readonly<Record<string, string>>;
  /** Optional M-of-N policy for bundle authority. Defaults to 1 when absent. */
  authority?: OrganizationAuthorityTrustPolicy;
  /** Independent transparency witnesses. */
  transparency?: OrganizationWitnessTrustPolicy;
  /** Release-attestation signers, separate from policy authority roots. */
  release?: OrganizationReleaseTrustPolicy;
  /** Offline trust-root ceremony authority required for trust-epoch rotation when configured. */
  rootCeremony?: OrganizationRootCeremonyTrustPolicy;
  /** Emergency authority. A break-glass document never silently bypasses policy and must be explicitly consumed. */
  breakGlass?: OrganizationBreakGlassTrustPolicy;
  /** Independent disaster-recovery authority used only when ordinary root ceremony cannot be completed. */
  recovery?: OrganizationRecoveryTrustPolicy;
  /** Independently operated transparency-service replica identities. */
  transparencyService?: OrganizationTransparencyServiceTrustPolicy;
  /** Enterprise-pinned public keys for executable plugin signers. */
  pluginPublicKeys?: Readonly<Record<string, string>>;
  /** Enterprise-pinned public keys for design-system attestation signers. */
  designSystemPublicKeys?: Readonly<Record<string, string>>;
}

export interface OrganizationAuthoritySignature {
  signer: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationRevocation {
  kind: OrganizationRevocationKind;
  signer: string;
  effectivePolicyEpoch: number;
  revokedAt: string;
  reason?: string;
}

/**
 * Signed enterprise distribution unit. The signature authorizes both the policy
 * and the candidate trust-store snapshot. When advancing an existing chain the
 * signer is verified against the previous bundle's trust store, not the new one.
 */
export interface OrganizationPolicyBundle {
  schema: typeof ORGANIZATION_POLICY_BUNDLE_SCHEMA;
  bundleVersion: 1;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  issuedAt: string;
  expiresAt?: string;
  previousBundleHash?: string;
  policy: OrganizationPolicyDocument;
  trustStore: OrganizationTrustStore;
  revocations?: readonly OrganizationRevocation[];
  /** Offline ceremony authorizing a normal trust-store change when the previous trust store requires it. */
  rootCeremony?: OrganizationRootCeremony;
  /** Independent disaster-recovery ceremony; mutually exclusive with rootCeremony. */
  recoveryCeremony?: OrganizationRecoveryCeremony;
  /** Additional authority signatures over the exact same canonical bundle payload. */
  authorizations?: readonly OrganizationAuthoritySignature[];
  signer: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationPolicyDistribution {
  schema: typeof ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA;
  distributionVersion: 1;
  organization: string;
  bundles: readonly OrganizationPolicyBundle[];
}

export interface OrganizationGovernanceState {
  schema: typeof ORGANIZATION_GOVERNANCE_STATE_SCHEMA;
  stateVersion: 1;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  bundleHash: string;
  policyFingerprint: string;
  trustStoreFingerprint: string;
  historySequence: number;
  historyHead: string | null;
  updatedAt: string;
}

export interface OrganizationGovernanceHistoryRecord {
  schema: typeof ORGANIZATION_GOVERNANCE_HISTORY_SCHEMA;
  historyVersion: 1;
  sequence: number;
  recordedAt: string;
  event: 'bundle-accepted' | 'evidence-created';
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  bundleHash: string;
  policyFingerprint: string;
  trustStoreFingerprint: string;
  previousHash: string | null;
  hash: string;
}

export interface OrganizationGovernanceCheck {
  name: string;
  status: 'passed' | 'warning' | 'failed' | 'skipped';
  detail?: string;
}

export interface OrganizationTransparencyCheckpoint {
  schema: typeof ORGANIZATION_TRANSPARENCY_CHECKPOINT_SCHEMA;
  checkpointVersion: 1;
  issuedAt: string;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  bundleHash: string;
  trustStoreFingerprint: string;
  historySequence: number;
  historyHead: string | null;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationRootCeremony {
  schema: typeof ORGANIZATION_ROOT_CEREMONY_SCHEMA;
  ceremonyVersion: 1;
  ceremonyId: string;
  performedAt: string;
  organization: string;
  policyEpoch: number;
  fromTrustEpoch: number;
  toTrustEpoch: number;
  candidateTrustStoreFingerprint: string;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}


export interface OrganizationRecoveryCeremony {
  schema: typeof ORGANIZATION_RECOVERY_CEREMONY_SCHEMA;
  ceremonyVersion: 1;
  recoveryId: string;
  performedAt: string;
  organization: string;
  policyEpoch: number;
  fromTrustEpoch: number;
  toTrustEpoch: number;
  lastKnownGoodBundleHash: string;
  lastKnownGoodCheckpointDigest?: string;
  candidateTrustStoreFingerprint: string;
  reason: OrganizationRecoveryReason;
  ticket: string;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationTransparencyReplicaReceipt {
  schema: typeof ORGANIZATION_TRANSPARENCY_REPLICA_RECEIPT_SCHEMA;
  receiptVersion: 1;
  issuedAt: string;
  organization: string;
  replica: string;
  checkpointDigest: string;
  treeSize: number;
  rootHash: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationTransparencyEquivocationProof {
  schema: typeof ORGANIZATION_TRANSPARENCY_EQUIVOCATION_PROOF_SCHEMA;
  proofVersion: 1;
  detectedAt: string;
  organization: string;
  treeSize: number;
  leftCheckpoint: OrganizationTransparencyLogCheckpoint;
  rightCheckpoint: OrganizationTransparencyLogCheckpoint;
  conflictingWitnesses: readonly string[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface GovernanceRemoteSigningRequest {
  schema: typeof ORGANIZATION_REMOTE_SIGNING_REQUEST_SCHEMA;
  requestVersion: 1;
  requestId: string;
  issuedAt: string;
  expiresAt: string;
  signer: string;
  keyId: string;
  payloadEncoding: 'base64';
  payload: string;
  payloadDigest: string;
  challenge: string;
}

export interface GovernanceRemoteSigningResponse {
  schema: typeof ORGANIZATION_REMOTE_SIGNING_RESPONSE_SCHEMA;
  responseVersion: 1;
  requestId: string;
  signer: string;
  keyId: string;
  payloadDigest: string;
  challenge: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationTransparencyGossipMessage {
  schema: typeof ORGANIZATION_TRANSPARENCY_GOSSIP_SCHEMA;
  gossipVersion: 1;
  sentAt: string;
  organization: string;
  peer: string;
  checkpoint: OrganizationTransparencyLogCheckpoint;
  checkpointDigest: string;
  signatureAlgorithm: 'ed25519';
  signature: string;
}

export interface OrganizationRecoveryState {
  schema: typeof ORGANIZATION_RECOVERY_STATE_SCHEMA;
  stateVersion: 1;
  recoveryId: string;
  organization: string;
  status: OrganizationRecoveryStateStatus;
  revision: number;
  updatedAt: string;
  ceremonyDigest: string;
  candidateTrustStoreFingerprint: string;
  ticket: string;
  previousStateDigest: string | null;
  recoveredBundleHash?: string;
  transparencyCheckpointDigest?: string;
  reason?: string;
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationOperationalAuditRecord {
  schema: typeof ORGANIZATION_OPERATIONAL_AUDIT_SCHEMA;
  auditVersion: 1;
  sequence: number;
  observedAt: string;
  organization: string;
  code: OrganizationSecurityEventCode;
  severity: OrganizationSecuritySeverity;
  subject: string;
  artifactDigest?: string;
  detail?: string;
  previousHash: string | null;
  hash: string;
}

export interface OrganizationSecurityAlert {
  schema: typeof ORGANIZATION_SECURITY_ALERT_SCHEMA;
  alertVersion: 1;
  createdAt: string;
  organization: string;
  severity: 'warning' | 'high' | 'critical';
  code: OrganizationSecurityEventCode;
  subject: string;
  sourceSequence: number;
  fingerprint: string;
}

export interface OrganizationBreakGlassAuthorization {
  schema: typeof ORGANIZATION_BREAK_GLASS_SCHEMA;
  authorizationVersion: 1;
  authorizationId: string;
  issuedAt: string;
  expiresAt: string;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  scopes: readonly OrganizationBreakGlassScope[];
  ticket: string;
  reason: string;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationTransparencyLogEntry {
  schema: typeof ORGANIZATION_TRANSPARENCY_LOG_ENTRY_SCHEMA;
  logEntryVersion: 1;
  index: number;
  recordedAt: string;
  organization: string;
  artifactKind: OrganizationTransparencyArtifactKind;
  artifactDigest: string;
}

export interface OrganizationTransparencyLogCheckpoint {
  schema: typeof ORGANIZATION_TRANSPARENCY_LOG_CHECKPOINT_SCHEMA;
  checkpointVersion: 1;
  issuedAt: string;
  organization: string;
  treeSize: number;
  rootHash: string;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationTransparencyInclusionProof {
  schema: typeof ORGANIZATION_TRANSPARENCY_INCLUSION_PROOF_SCHEMA;
  proofVersion: 1;
  organization: string;
  treeSize: number;
  leafIndex: number;
  leaf: OrganizationTransparencyLogEntry;
  rootHash: string;
  auditPath: readonly string[];
}

export interface OrganizationTransparencyConsistencyProof {
  schema: typeof ORGANIZATION_TRANSPARENCY_CONSISTENCY_PROOF_SCHEMA;
  proofVersion: 1;
  organization: string;
  firstSize: number;
  secondSize: number;
  firstRootHash: string;
  secondRootHash: string;
  path: readonly string[];
}

export interface OrganizationReleaseSubject {
  name: string;
  digest: string;
}

export interface OrganizationReleaseMaterial {
  digest: string;
}

export interface OrganizationReleaseSbom extends OrganizationReleaseMaterial {
  format: OrganizationSbomFormat;
}

export interface OrganizationReleaseAttestation {
  schema: typeof ORGANIZATION_RELEASE_ATTESTATION_SCHEMA;
  attestationVersion: 1;
  generatedAt: string;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  governanceEvidenceDigest: string;
  transparencyCheckpointDigest?: string;
  transparencyLogCheckpointDigest?: string;
  breakGlassAuthorizationDigest?: string;
  subjects: readonly OrganizationReleaseSubject[];
  sbom: OrganizationReleaseSbom;
  provenance: OrganizationReleaseMaterial;
  signatures: readonly OrganizationAuthoritySignature[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationGovernanceEvidenceBundle {
  schema: typeof ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA;
  evidenceVersion: 1;
  generatedAt: string;
  organization: string;
  profile: OrganizationTrustProfile;
  policyEpoch: number | null;
  trustEpoch: number | null;
  policyFingerprint: string;
  trustStoreFingerprint: string;
  bundleHash: string | null;
  distribution?: OrganizationPolicyDistribution;
  history?: Readonly<{ sequence: number; head: string | null }>;
  transparencyCheckpoint?: OrganizationTransparencyCheckpoint;
  /** Witness-federated append-only log checkpoint proving the active policy bundle was published. */
  transparencyLogCheckpoint?: OrganizationTransparencyLogCheckpoint;
  /** Inclusion proof for the active policy bundle in transparencyLogCheckpoint. */
  transparencyInclusionProof?: OrganizationTransparencyInclusionProof;
  /** Explicitly consumed emergency authorization, always verified and digest-bound into evidence. */
  breakGlassAuthorization?: OrganizationBreakGlassAuthorization;
  checks: readonly OrganizationGovernanceCheck[];
  warnings: readonly string[];
  digestAlgorithm: 'sha256';
  digest: string;
}

export interface OrganizationPolicyReference {
  policyFile: string;
  trustStoreFile: string;
  required: boolean;
  source: 'project' | 'environment';
}

export interface OrganizationDistributionReference {
  distributionFile: string;
  bootstrapTrustStoreFile: string;
  stateFile?: string;
  historyFile?: string;
  required: boolean;
  source: 'environment';
}

export interface LoadedOrganizationPolicy {
  policy: OrganizationPolicyDocument;
  trustStore: OrganizationTrustStore;
  reference: OrganizationPolicyReference | OrganizationDistributionReference;
  fingerprint: string;
  trustStoreFingerprint?: string;
  bundle?: OrganizationPolicyBundle;
  distribution?: OrganizationPolicyDistribution;
  state?: OrganizationGovernanceState;
  /** Cumulative revocations verified across every accepted distribution epoch. */
  revocations?: readonly OrganizationRevocation[];
}

export interface OrganizationGovernanceAudit {
  organization: string;
  profile: OrganizationTrustProfile;
  signer: string;
  fingerprint: string;
  trustStoreFingerprint: string | null;
  policySource: 'project' | 'environment';
  distribution: boolean;
  policyEpoch: number | null;
  trustEpoch: number | null;
  bundleHash: string | null;
  pluginApprovalMode: OrganizationPluginApprovalMode | 'none';
  designSystemApprovalMode: OrganizationDesignApprovalMode | 'none';
  pluginApprovals: number;
  designSystemApprovals: number;
  revocations: number;
  ci: Readonly<{ failOnWarnings: boolean; requirePluginVerification: boolean; requireDesignSystemVerification: boolean }>;
}
