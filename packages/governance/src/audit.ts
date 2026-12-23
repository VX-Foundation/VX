import type { LoadedOrganizationPolicy, OrganizationGovernanceAudit } from './types.js';
import { organizationPolicyBundleHash, organizationTrustStoreFingerprint } from './signing.js';

export function createOrganizationGovernanceAudit(loaded: LoadedOrganizationPolicy): OrganizationGovernanceAudit {
  const policy = loaded.policy;
  const bundle = loaded.bundle;
  return Object.freeze({
    organization: policy.organization,
    profile: policy.profile,
    signer: policy.signer,
    fingerprint: loaded.fingerprint,
    trustStoreFingerprint: loaded.trustStoreFingerprint ?? organizationTrustStoreFingerprint(loaded.trustStore),
    policySource: loaded.reference.source,
    distribution: Boolean(bundle),
    policyEpoch: bundle?.policyEpoch ?? null,
    trustEpoch: bundle?.trustEpoch ?? null,
    bundleHash: bundle ? organizationPolicyBundleHash(bundle) : null,
    pluginApprovalMode: policy.plugins?.approvalMode ?? (policy.profile === 'locked-down' ? 'all' : 'none'),
    designSystemApprovalMode: policy.designSystems?.approvalMode ?? 'none',
    pluginApprovals: Object.keys(policy.approvals?.plugins ?? {}).length,
    designSystemApprovals: Object.keys(policy.approvals?.designSystems ?? {}).length,
    revocations: loaded.revocations?.length ?? bundle?.revocations?.length ?? 0,
    ci: Object.freeze({
      failOnWarnings: policy.ci?.failOnWarnings ?? false,
      requirePluginVerification: policy.ci?.requirePluginVerification ?? false,
      requireDesignSystemVerification: policy.ci?.requireDesignSystemVerification ?? false
    })
  });
}
