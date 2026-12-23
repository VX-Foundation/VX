import { generateKeyPairSync } from 'node:crypto';
import {
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  assertGovernanceStateMatches,
  createOrganizationGovernanceEvidenceBundle,
  createOrganizationGovernanceHistoryRecord,
  organizationPolicyBundleHash,
  organizationPolicyFingerprint,
  organizationTrustStoreFingerprint,
  signOrganizationPolicyBundleDraft,
  signOrganizationPolicyDraft,
  verifyOrganizationGovernanceEvidenceBundle,
  verifyOrganizationGovernanceHistory,
  verifyOrganizationPolicyDistribution
} from '../packages/governance/dist/index.js';

const key = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString()
  };
};
const a = key(), b = key();
const bootstrap = { schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1, allowedSigners: ['root-a'], publicKeys: { 'root-a': a.publicKey } };
const policy1 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-a', a.privateKey);
const bundle1 = signOrganizationPolicyBundleDraft({ schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 1, trustEpoch: 1, issuedAt: '2026-08-11T12:00:00.000Z', policy: policy1, trustStore: bootstrap }, 'root-a', a.privateKey);
const trust2 = { schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1, allowedSigners: ['root-b'], publicKeys: { 'root-b': b.publicKey } };
const policy2 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-b', b.privateKey);
const bundle2 = signOrganizationPolicyBundleDraft({ schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 2, trustEpoch: 2, issuedAt: '2026-08-11T12:05:00.000Z', previousBundleHash: organizationPolicyBundleHash(bundle1), policy: policy2, trustStore: trust2 }, 'root-a', a.privateKey);
const policy3 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-b', b.privateKey);
const bundle3 = signOrganizationPolicyBundleDraft({ schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 3, trustEpoch: 2, issuedAt: '2026-08-11T12:10:00.000Z', previousBundleHash: organizationPolicyBundleHash(bundle2), policy: policy3, trustStore: trust2 }, 'root-b', b.privateKey);
const distribution = { schema: ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA, distributionVersion: 1, organization: 'Acme', bundles: [bundle1, bundle2, bundle3] };
const verified = verifyOrganizationPolicyDistribution(distribution, { bootstrapTrustStore: bootstrap, now: new Date('2026-08-11T12:11:00.000Z') });
if (verified.latest.policyEpoch !== 3 || verified.latest.trustEpoch !== 2) throw new Error('enterprise epoch/trust rotation verification failed');

let forgedDenied = false;
try {
  const forged = signOrganizationPolicyBundleDraft({ schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 2, trustEpoch: 2, issuedAt: '2026-08-11T12:05:00.000Z', previousBundleHash: organizationPolicyBundleHash(bundle1), policy: policy2, trustStore: trust2 }, 'root-b', b.privateKey);
  verifyOrganizationPolicyDistribution({ schema: ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA, distributionVersion: 1, organization: 'Acme', bundles: [bundle1, forged] }, { bootstrapTrustStore: bootstrap });
} catch (error) { forgedDenied = String(error).includes('BUNDLE_SIGNER_DENIED'); }
if (!forgedDenied) throw new Error('candidate trust root self-authorized a rotation');

const current = { organization: 'Acme', policyEpoch: 3, trustEpoch: 2, bundleHash: verified.bundleHash, policyFingerprint: verified.policyFingerprint, trustStoreFingerprint: verified.trustStoreFingerprint };
const historyRecord = createOrganizationGovernanceHistoryRecord({ sequence: 1, recordedAt: '2026-08-11T12:12:00.000Z', event: 'bundle-accepted', ...current, previousHash: null });
const history = verifyOrganizationGovernanceHistory([historyRecord]);
let tamperDenied = false;
try { verifyOrganizationGovernanceHistory([{ ...historyRecord, trustEpoch: 3 }]); } catch (error) { tamperDenied = String(error).includes('HISTORY_TAMPERED'); }
if (!tamperDenied) throw new Error('governance history tampering escaped verification');
const state = { schema: ORGANIZATION_GOVERNANCE_STATE_SCHEMA, stateVersion: 1, ...current, historySequence: history.sequence, historyHead: history.head, updatedAt: '2026-08-11T12:12:00.000Z' };
let rollbackDenied = false;
try { assertGovernanceStateMatches(state, { ...current, policyEpoch: 2 }, history); } catch (error) { rollbackDenied = String(error).includes('ROLLBACK_DENIED'); }
if (!rollbackDenied) throw new Error('governance rollback escaped state verification');

const loaded = { policy: bundle3.policy, trustStore: bundle3.trustStore, reference: { distributionFile: '/authority/distribution.json', bootstrapTrustStoreFile: '/authority/bootstrap.json', required: true, source: 'environment' }, fingerprint: organizationPolicyFingerprint(bundle3.policy), trustStoreFingerprint: organizationTrustStoreFingerprint(bundle3.trustStore), bundle: bundle3, distribution, state };
const evidence = createOrganizationGovernanceEvidenceBundle({ loaded, generatedAt: '2026-08-11T12:13:00.000Z', checks: [{ name: 'enterprise-chain', status: 'passed' }] });
verifyOrganizationGovernanceEvidenceBundle(evidence, { bootstrapTrustStore: bootstrap, now: new Date('2026-08-11T12:13:00.000Z') });
let evidenceBootstrapDenied = false;
try { verifyOrganizationGovernanceEvidenceBundle(evidence); } catch (error) { evidenceBootstrapDenied = String(error).includes('EVIDENCE_BOOTSTRAP_REQUIRED'); }
if (!evidenceBootstrapDenied) throw new Error('distributed governance evidence verified without bootstrap trust');
let evidenceTamperDenied = false;
try { verifyOrganizationGovernanceEvidenceBundle({ ...evidence, warnings: ['edited'] }, { bootstrapTrustStore: bootstrap }); } catch (error) { evidenceTamperDenied = String(error).includes('EVIDENCE_TAMPERED'); }
if (!evidenceTamperDenied) throw new Error('governance evidence tampering escaped verification');

console.log('VX enterprise governance distribution verification passed.');
