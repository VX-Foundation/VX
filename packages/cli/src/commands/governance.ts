import pc from 'picocolors';
import { resolve } from 'node:path';
import { lstat, readFile } from 'node:fs/promises';
import { loadConfig, loadDesignSystemProviderWithSource, resolveActiveDesignSystem, runIntegrations } from '@vx-foundation/core';
import type { OrganizationGovernanceCheck, OrganizationTransparencyArtifactKind } from '@vx-foundation/governance';
import type { PluginDesignSystemPublication } from '@vx-foundation/types';

import { readTransparencyLogFile, governanceTransparencyArtifactDigest, positiveCliInteger, nonNegativeCliInteger, readReleaseMetadataFile, validateReleaseSbom, validateVxReleaseProvenance, parseReleaseSubjects, readSigningKey, readSigningInputs, writeSecureText, writeSecureJson } from './governance-io.js';
import type * as GovernancePackage from '@vx-foundation/governance';
import { optionalPackage } from '../optional-package.js';

const { createOrganizationGovernanceAudit, authorizeOrganizationBreakGlassAuthorization, authorizeOrganizationRootCeremony, authorizeOrganizationRecoveryCeremony, authorizeOrganizationTransparencyLogCheckpoint, authorizeOrganizationPolicyBundle, authorizeOrganizationReleaseAttestation, authorizeOrganizationTransparencyCheckpoint, createOrganizationGovernanceEvidenceBundle, createOrganizationBreakGlassAuthorizationDraft, createOrganizationRootCeremonyDraft, createOrganizationRecoveryCeremonyDraft, createOrganizationTransparencyConsistencyProof, createOrganizationTransparencyInclusionProof, createOrganizationTransparencyLogCheckpointDraftFromEntries, createOrganizationTransparencyLogEntry, createOrganizationTransparencyReplicaReceipt, createOrganizationTransparencyEquivocationProof, createOrganizationReleaseAttestationDraft, createOrganizationTransparencyCheckpointDraft, createOrganizationRecoveryState, loadOrganizationPolicy, organizationPolicyBundleHash, organizationTrustStoreFingerprint, parseStrictGovernanceJson, sha256Integrity, signOrganizationPolicyBundleDraft, signOrganizationBreakGlassAuthorizationDraft, signOrganizationRootCeremonyDraft, signOrganizationRecoveryCeremonyDraft, signOrganizationTransparencyLogCheckpointDraft, signOrganizationReleaseAttestationDraft, signOrganizationTransparencyCheckpointDraft, signOrganizationPolicyDraft, syncOrganizationPolicyDistribution, validateOrganizationBreakGlassAuthorization, validateOrganizationPolicyBundle, validateOrganizationTransparencyConsistencyProof, validateOrganizationTransparencyInclusionProof, validateOrganizationTransparencyLog, validateOrganizationTransparencyLogCheckpoint, validateOrganizationTrustStore, validateOrganizationTransparencyCheckpoint, validateOrganizationRecoveryState, verifyOrganizationBreakGlassAuthorization, verifyOrganizationGovernanceEvidenceBundle, verifyOrganizationRootCeremony, verifyOrganizationRecoveryCeremony, verifyOrganizationTransparencyReplicaQuorum, verifyOrganizationTransparencyEquivocationProof, verifyOrganizationTransparencyCheckpointProgression, verifyOrganizationTransparencyGossipPair, verifyOrganizationRecoveryState, verifyOrganizationOperationalAuditTrail, evaluateOrganizationSecurityAlerts, transitionOrganizationRecoveryState, readOrganizationRecoveryStateFile, writeOrganizationRecoveryStateFile, verifyOrganizationTransparencyConsistencyProof, verifyOrganizationTransparencyInclusionProof, verifyOrganizationTransparencyLogCheckpoint, verifyOrganizationReleaseAttestation, verifyOrganizationTransparencyCheckpoint } = await optionalPackage<typeof GovernancePackage>('@vx-foundation/governance', 'Organization governance commands');

export async function auditGovernanceCommand(root = process.cwd()): Promise<void> {
  const config = await loadConfig(resolve(root));
  const loaded = loadOrganizationPolicy(config.root, config.organizationPolicy);
  if (!loaded) throw new Error('VX_GOVERNANCE_POLICY_MISSING: No organization policy is active.');
  const audit = createOrganizationGovernanceAudit(loaded);
  console.log(`organization: ${audit.organization}`);
  console.log(`profile: ${audit.profile}`);
  console.log(`signer: ${audit.signer}`);
  console.log(`fingerprint: ${audit.fingerprint}`);
  console.log(`trust-store: ${audit.trustStoreFingerprint ?? 'legacy-unavailable'}`);
  console.log(`source: ${audit.policySource}${audit.distribution ? ' (central-distribution)' : ''}`);
  console.log(`epochs: policy=${audit.policyEpoch ?? 'legacy'}, trust=${audit.trustEpoch ?? 'legacy'}`);
  console.log(`bundle: ${audit.bundleHash ?? 'legacy'}`);
  console.log(`revocations: ${audit.revocations}`);
  console.log(`plugin-approval: ${audit.pluginApprovalMode} (${audit.pluginApprovals} approvals)`);
  console.log(`design-system-approval: ${audit.designSystemApprovalMode} (${audit.designSystemApprovals} approvals)`);
  console.log(`ci: plugins=${audit.ci.requirePluginVerification ? 'required' : 'optional'}, design-system=${audit.ci.requireDesignSystemVerification ? 'required' : 'optional'}, warnings=${audit.ci.failOnWarnings ? 'fail' : 'allow'}`);
}

export async function verifyGovernanceCommand(root = process.cwd(), options: { evidenceOut?: string; checkpoint?: string; logCheckpoint?: string; inclusionProof?: string; breakGlass?: string } = {}): Promise<void> {
  const config = await loadConfig(resolve(root));
  const loaded = loadOrganizationPolicy(config.root, config.organizationPolicy);
  if (!loaded) throw new Error('VX_GOVERNANCE_POLICY_MISSING: No organization policy is active.');
  const audit = createOrganizationGovernanceAudit(loaded);
  const warnings: string[] = [];
  const checks: OrganizationGovernanceCheck[] = [
    Object.freeze({ name: 'policy-signature-and-authority-chain', status: 'passed', detail: audit.distribution ? `policyEpoch=${audit.policyEpoch}, trustEpoch=${audit.trustEpoch}` : 'legacy signed policy verified' })
  ];

  let pluginDesignSystems: readonly PluginDesignSystemPublication[] = Object.freeze([]);
  const needPluginHost = audit.ci.requirePluginVerification || config.integrations.length > 0 || audit.ci.requireDesignSystemVerification;
  if (needPluginHost) {
    const host = await runIntegrations(config, { pluginCacheMode: 'verify' });
    try {
      pluginDesignSystems = Object.freeze([...host.designSystems]);
      for (const diagnostic of host.diagnostics) if (diagnostic.severity === 'warning') warnings.push(`plugin:${diagnostic.plugin}:${diagnostic.code}`);
      checks.push(Object.freeze({ name: 'plugin-verification', status: 'passed', detail: `${host.diagnostics.length} diagnostics` }));
    } finally { await host.runHook('close', { root: config.root }); }
  } else {
    checks.push(Object.freeze({ name: 'plugin-verification', status: 'skipped' }));
  }

  if (audit.ci.requireDesignSystemVerification || config.designSystemSecurity?.requireLockfile) {
    const activeDesignSourceCount = Number(Boolean(config.designSystem)) + Number(Boolean(config.designSystemProvider)) + pluginDesignSystems.length;
    if (activeDesignSourceCount > 1) throw new Error('VX_DESIGN_SYSTEM_SOURCE_CONFLICT: Configure exactly one design-system source (designSystem, designSystemProvider, or one plugin publication).');
    if (config.designSystemProvider) {
      const loadedDesign = await loadDesignSystemProviderWithSource(config.root, config.designSystemProvider, config.designSystemSecurity, { verifySupplyChain: true });
      for (const warning of loadedDesign.result.warnings) warnings.push(`design-system:${warning}`);
      checks.push(Object.freeze({ name: 'design-system-verification', status: 'passed', detail: `${loadedDesign.result.warnings.length} warnings` }));
    } else {
      resolveActiveDesignSystem(config.designSystem, undefined, pluginDesignSystems, config.designSystemSecurity, config.root);
      checks.push(Object.freeze({ name: 'design-system-verification', status: 'passed', detail: pluginDesignSystems.length > 0 ? 'plugin publication verified' : 'inline/no design system policy checked' }));
    }
  } else {
    checks.push(Object.freeze({ name: 'design-system-verification', status: 'skipped' }));
  }

  if (warnings.length > 0) checks.push(Object.freeze({ name: 'warning-policy', status: audit.ci.failOnWarnings ? 'failed' : 'warning', detail: `${warnings.length} warnings` }));
  else checks.push(Object.freeze({ name: 'warning-policy', status: 'passed' }));

  if (options.evidenceOut) {
    const transparencyCheckpoint = options.checkpoint ? validateOrganizationTransparencyCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.checkpoint), 'utf8'))) : undefined;
    const transparencyLogCheckpoint = options.logCheckpoint ? validateOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.logCheckpoint), 'utf8'))) : undefined;
    const transparencyInclusionProof = options.inclusionProof ? validateOrganizationTransparencyInclusionProof(parseStrictGovernanceJson(await readFile(resolve(options.inclusionProof), 'utf8'))) : undefined;
    const breakGlassAuthorization = options.breakGlass ? validateOrganizationBreakGlassAuthorization(parseStrictGovernanceJson(await readFile(resolve(options.breakGlass), 'utf8'))) : undefined;
    const evidence = createOrganizationGovernanceEvidenceBundle({ loaded, checks, warnings, ...(transparencyCheckpoint ? { transparencyCheckpoint } : {}), ...(transparencyLogCheckpoint ? { transparencyLogCheckpoint } : {}), ...(transparencyInclusionProof ? { transparencyInclusionProof } : {}), ...(breakGlassAuthorization ? { breakGlassAuthorization } : {}) });
    await writeSecureJson(resolve(options.evidenceOut), evidence);
    console.log(`evidence: ${resolve(options.evidenceOut)}`);
    console.log(`evidence-digest: ${evidence.digest}`);
  }

  if (audit.ci.failOnWarnings && warnings.length > 0) throw new Error(`VX_GOVERNANCE_WARNINGS_DENIED: ${warnings.join('; ')}`);
  console.log(pc.green(`VX organization governance verified for '${audit.organization}' (${audit.profile}).`));
  console.log(`policy: ${audit.fingerprint}`);
  console.log(`warnings: ${warnings.length}`);
}

export async function syncGovernanceDistributionCommand(root: string, options: {
  url?: string;
  bootstrapTrustStore?: string;
  distributionFile?: string;
  stateFile?: string;
  historyFile?: string;
  tokenEnv?: string;
  allowPrivateNetwork?: boolean;
}): Promise<void> {
  if (!options.url || !options.bootstrapTrustStore || !options.distributionFile || !options.stateFile || !options.historyFile) {
    throw new Error('VX governance:sync requires --url, --bootstrap-trust-store, --distribution-file, --state-file, and --history-file.');
  }
  const result = await syncOrganizationPolicyDistribution({
    url: options.url,
    bootstrapTrustStoreFile: resolve(options.bootstrapTrustStore),
    distributionFile: resolve(options.distributionFile),
    stateFile: resolve(options.stateFile),
    historyFile: resolve(options.historyFile),
    ...(options.tokenEnv ? { tokenEnv: options.tokenEnv } : {}),
    ...(options.allowPrivateNetwork ? { allowPrivateNetwork: true } : {}),
    root: resolve(root)
  });
  console.log(pc.green(`VX central governance synchronized for '${result.organization}'.`));
  console.log(`policy-epoch: ${result.policyEpoch}`);
  console.log(`trust-epoch: ${result.trustEpoch}`);
  console.log(`accepted-bundles: ${result.acceptedBundles}`);
  console.log(`bundle: ${result.bundleHash}`);
}

export async function signGovernancePolicyCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:sign requires --signing-key and --signer.');
  const sourcePath = resolve(file); const keyPath = resolve(options.signingKey);
  const [source,key] = await readSigningInputs(sourcePath, keyPath, 2 * 1024 * 1024, 'organization policy draft');
  const raw=parseStrictGovernanceJson(source); const signed=signOrganizationPolicyDraft(raw,options.signer,key);
  const out=resolve(options.out??file); await writeSecureJson(out, signed);
  console.log(pc.green(`VX organization policy signed: ${out}`));
  console.log(`signer: ${signed.signer}`);
}

export async function signGovernanceBundleCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:bundle:sign requires --signing-key and --signer.');
  const sourcePath = resolve(file); const keyPath = resolve(options.signingKey);
  const [source,key] = await readSigningInputs(sourcePath, keyPath, 32 * 1024 * 1024, 'organization policy bundle draft');
  const raw = parseStrictGovernanceJson(source);
  const signed = signOrganizationPolicyBundleDraft(raw, options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, signed);
  console.log(pc.green(`VX organization policy bundle signed: ${out}`));
  console.log(`signer: ${signed.signer}`);
  console.log(`policy-epoch: ${signed.policyEpoch}`);
  console.log(`trust-epoch: ${signed.trustEpoch}`);
}

export async function authorizeGovernanceBundleCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:bundle:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 32 * 1024 * 1024, 'organization policy bundle');
  const authorized = authorizeOrganizationPolicyBundle(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, authorized);
  console.log(pc.green(`VX organization policy bundle co-signed: ${out}`));
  console.log(`authority-signatures: ${1 + (authorized.authorizations?.length ?? 0)}`);
}

export async function createGovernanceCheckpointCommand(root: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer || !options.out) throw new Error('VX governance:checkpoint:create requires --signing-key, --signer, and --out.');
  const config = await loadConfig(resolve(root));
  const loaded = loadOrganizationPolicy(config.root, config.organizationPolicy);
  if (!loaded?.bundle || !loaded.state) throw new Error('VX_GOVERNANCE_TRANSPARENCY_STATE_REQUIRED: Active distributed governance state is required to create a checkpoint.');
  const key = await readSigningKey(resolve(options.signingKey));
  const draft = createOrganizationTransparencyCheckpointDraft({
    issuedAt: new Date().toISOString(), organization: loaded.policy.organization,
    policyEpoch: loaded.bundle.policyEpoch, trustEpoch: loaded.bundle.trustEpoch,
    bundleHash: loaded.state.bundleHash,
    trustStoreFingerprint: loaded.state.trustStoreFingerprint,
    historySequence: loaded.state.historySequence, historyHead: loaded.state.historyHead
  });
  const checkpoint = signOrganizationTransparencyCheckpointDraft(draft, options.signer, key);
  await writeSecureJson(resolve(options.out), checkpoint);
  console.log(pc.green(`VX transparency checkpoint created: ${resolve(options.out)}`));
  console.log(`digest: ${checkpoint.digest}`);
}

export async function authorizeGovernanceCheckpointCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:checkpoint:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 2 * 1024 * 1024, 'transparency checkpoint');
  const checkpoint = authorizeOrganizationTransparencyCheckpoint(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, checkpoint);
  console.log(pc.green(`VX transparency checkpoint co-signed: ${out}`));
  console.log(`witness-signatures: ${checkpoint.signatures.length}`);
  console.log(`digest: ${checkpoint.digest}`);
}

export async function verifyGovernanceCheckpointCommand(file: string, options: { trustStore?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:checkpoint:verify requires --trust-store.');
  const [source, trustSource] = await Promise.all([readFile(resolve(file),'utf8'), readFile(resolve(options.trustStore),'utf8')]);
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(trustSource));
  const checkpoint = verifyOrganizationTransparencyCheckpoint(parseStrictGovernanceJson(source), { trustStore });
  console.log(pc.green(`VX transparency checkpoint verified for '${checkpoint.organization}'.`));
  console.log(`digest: ${checkpoint.digest}`);
  console.log(`witness-signatures: ${checkpoint.signatures.length}`);
}

export async function signGovernanceReleaseAttestationCommand(options: {
  evidence?: string; sbom?: string; sbomFormat?: 'spdx-json'|'cyclonedx-json'; provenance?: string; subject?: string;
  bootstrapTrustStore?: string; checkpoint?: string; signingKey?: string; signer?: string; out?: string;
}): Promise<void> {
  if (!options.evidence || !options.bootstrapTrustStore || !options.sbom || !options.sbomFormat || !options.provenance || !options.subject || !options.signingKey || !options.signer || !options.out) {
    throw new Error('VX governance:release:attest requires --evidence, --bootstrap-trust-store, --sbom, --sbom-format, --provenance, --subject, --signing-key, --signer, and --out.');
  }
  const evidenceRaw = parseStrictGovernanceJson(await readFile(resolve(options.evidence),'utf8'));
  let bootstrap;
  if (options.bootstrapTrustStore) bootstrap = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.bootstrapTrustStore),'utf8')));
  const evidence = verifyOrganizationGovernanceEvidenceBundle(evidenceRaw, bootstrap ? { bootstrapTrustStore: bootstrap, now: new Date() } : { now: new Date() });
  if (evidence.policyEpoch === null || evidence.trustEpoch === null) throw new Error('VX_GOVERNANCE_RELEASE_DISTRIBUTED_EVIDENCE_REQUIRED: Governed release attestation requires epoch-bound evidence.');
  let checkpointDigest: string | undefined = evidence.transparencyCheckpoint?.digest;
  if (options.checkpoint) {
    const latestTrust = evidence.distribution?.bundles.at(-1)?.trustStore;
    if (!latestTrust) throw new Error('VX_GOVERNANCE_RELEASE_DISTRIBUTED_EVIDENCE_REQUIRED: External checkpoint verification requires distributed governance evidence.');
    const checkpoint = verifyOrganizationTransparencyCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.checkpoint),'utf8')), { trustStore: latestTrust, expected: { organization: evidence.organization, policyEpoch: evidence.policyEpoch, trustEpoch: evidence.trustEpoch } });
    checkpointDigest = checkpoint.digest;
  }
  const subjects = await parseReleaseSubjects(options.subject);
  const sbomBytes = await readReleaseMetadataFile(resolve(options.sbom), 64 * 1024 * 1024, 'SBOM');
  validateReleaseSbom(sbomBytes, options.sbomFormat);
  const provenanceBytes = await readReleaseMetadataFile(resolve(options.provenance), 256 * 1024 * 1024, 'VX release provenance');
  validateVxReleaseProvenance(provenanceBytes);
  const draft = createOrganizationReleaseAttestationDraft({
    generatedAt: new Date().toISOString(), organization: evidence.organization, policyEpoch: evidence.policyEpoch, trustEpoch: evidence.trustEpoch,
    governanceEvidenceDigest: evidence.digest,
    ...(checkpointDigest ? { transparencyCheckpointDigest: checkpointDigest } : {}),
    ...(evidence.transparencyLogCheckpoint ? { transparencyLogCheckpointDigest: evidence.transparencyLogCheckpoint.digest } : {}),
    ...(evidence.breakGlassAuthorization ? { breakGlassAuthorizationDigest: evidence.breakGlassAuthorization.digest } : {}),
    subjects,
    sbom: { format: options.sbomFormat, digest: sha256Integrity(sbomBytes) },
    provenance: { digest: sha256Integrity(provenanceBytes) }
  });
  const attestation = signOrganizationReleaseAttestationDraft(draft, options.signer, await readSigningKey(resolve(options.signingKey)));
  await writeSecureJson(resolve(options.out), attestation);
  console.log(pc.green(`VX governed release attestation created: ${resolve(options.out)}`));
  console.log(`digest: ${attestation.digest}`);
  console.log(`subjects: ${attestation.subjects.length}`);
}

export async function authorizeGovernanceReleaseAttestationCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:release:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 8 * 1024 * 1024, 'release attestation');
  const attestation = authorizeOrganizationReleaseAttestation(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, attestation);
  console.log(pc.green(`VX governed release attestation co-signed: ${out}`));
  console.log(`release-signatures: ${attestation.signatures.length}`);
  console.log(`digest: ${attestation.digest}`);
}

export async function verifyGovernanceReleaseAttestationCommand(file: string, options: { trustStore?: string; evidence?: string; checkpoint?: string; bootstrapTrustStore?: string }): Promise<void> {
  if (!options.trustStore || !options.evidence || !options.bootstrapTrustStore) throw new Error('VX governance:release:verify requires --trust-store, --evidence, and --bootstrap-trust-store for full governed verification.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore),'utf8')));
  let bootstrap;
  if (options.bootstrapTrustStore) bootstrap = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.bootstrapTrustStore),'utf8')));
  const evidence = options.evidence ? verifyOrganizationGovernanceEvidenceBundle(parseStrictGovernanceJson(await readFile(resolve(options.evidence),'utf8')), bootstrap ? { bootstrapTrustStore: bootstrap, now: new Date() } : { now: new Date() }) : undefined;
  const checkpoint = options.checkpoint ? verifyOrganizationTransparencyCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.checkpoint),'utf8')), { trustStore }) : undefined;
  const attestation = verifyOrganizationReleaseAttestation(parseStrictGovernanceJson(await readFile(resolve(file),'utf8')), { trustStore, ...(evidence ? { evidence } : {}), ...(bootstrap ? { bootstrapTrustStore: bootstrap } : {}), requireEvidence: true, ...(checkpoint ? { transparencyCheckpoint: checkpoint } : {}) });
  console.log(pc.green(`VX governed release attestation verified for '${attestation.organization}'.`));
  console.log(`digest: ${attestation.digest}`);
  console.log(`release-signatures: ${attestation.signatures.length}`);
}

export async function verifyGovernanceEvidenceCommand(file: string, options: { bootstrapTrustStore?: string }): Promise<void> {
  const sourcePath = resolve(file);
  const source = await readFile(sourcePath, 'utf8');
  let bootstrap;
  if (options.bootstrapTrustStore) {
    const trustSource = await readFile(resolve(options.bootstrapTrustStore), 'utf8');
    bootstrap = validateOrganizationTrustStore(parseStrictGovernanceJson(trustSource));
  }
  const evidence = verifyOrganizationGovernanceEvidenceBundle(parseStrictGovernanceJson(source), bootstrap ? { bootstrapTrustStore: bootstrap, now: new Date() } : { now: new Date() });
  console.log(pc.green(`VX governance evidence verified for '${evidence.organization}'.`));
  console.log(`digest: ${evidence.digest}`);
  console.log(`policy-epoch: ${evidence.policyEpoch ?? 'legacy'}`);
  console.log(`trust-epoch: ${evidence.trustEpoch ?? 'legacy'}`);
  if (evidence.transparencyCheckpoint) console.log(`transparency-checkpoint: ${evidence.transparencyCheckpoint.digest}`);
  if (evidence.transparencyLogCheckpoint) console.log(`transparency-log-checkpoint: ${evidence.transparencyLogCheckpoint.digest}`);
  if (evidence.breakGlassAuthorization) console.log(`break-glass: ${evidence.breakGlassAuthorization.digest}`);
}


export async function createGovernanceRootCeremonyCommand(candidateTrustStoreFile: string, options: {
  organization?: string; policyEpoch?: string; fromTrustEpoch?: string; toTrustEpoch?: string; ceremonyId?: string;
  signingKey?: string; signer?: string; out?: string;
}): Promise<void> {
  if (!options.organization || !options.policyEpoch || !options.fromTrustEpoch || !options.toTrustEpoch || !options.ceremonyId || !options.signingKey || !options.signer || !options.out) {
    throw new Error('VX governance:root-ceremony:create requires --organization, --policy-epoch, --from-trust-epoch, --to-trust-epoch, --ceremony-id, --signing-key, --signer, and --out.');
  }
  const candidate = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(candidateTrustStoreFile), 'utf8')));
  const draft = createOrganizationRootCeremonyDraft({
    ceremonyId: options.ceremonyId,
    performedAt: new Date().toISOString(),
    organization: options.organization,
    policyEpoch: positiveCliInteger(options.policyEpoch, 'policy epoch'),
    fromTrustEpoch: positiveCliInteger(options.fromTrustEpoch, 'from trust epoch'),
    toTrustEpoch: positiveCliInteger(options.toTrustEpoch, 'to trust epoch'),
    candidateTrustStoreFingerprint: organizationTrustStoreFingerprint(candidate)
  });
  const ceremony = signOrganizationRootCeremonyDraft(draft, options.signer, await readSigningKey(resolve(options.signingKey)));
  await writeSecureJson(resolve(options.out), ceremony);
  console.log(pc.green(`VX offline root ceremony created: ${resolve(options.out)}`));
  console.log(`digest: ${ceremony.digest}`);
  console.log(`candidate-trust-store: ${ceremony.candidateTrustStoreFingerprint}`);
}

export async function authorizeGovernanceRootCeremonyCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:root-ceremony:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 2 * 1024 * 1024, 'root ceremony');
  const ceremony = authorizeOrganizationRootCeremony(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, ceremony);
  console.log(pc.green(`VX offline root ceremony co-signed: ${out}`));
  console.log(`root-signatures: ${ceremony.signatures.length}`);
  console.log(`digest: ${ceremony.digest}`);
}

export async function verifyGovernanceRootCeremonyCommand(file: string, options: { trustStore?: string; candidateTrustStore?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:root-ceremony:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const ceremony = verifyOrganizationRootCeremony(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), { trustStore });
  if (options.candidateTrustStore) {
    const candidate = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.candidateTrustStore), 'utf8')));
    if (organizationTrustStoreFingerprint(candidate) !== ceremony.candidateTrustStoreFingerprint) throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_CANDIDATE_MISMATCH: Candidate trust store does not match ceremony fingerprint.');
  }
  console.log(pc.green(`VX offline root ceremony verified for '${ceremony.organization}'.`));
  console.log(`transition: trust ${ceremony.fromTrustEpoch} -> ${ceremony.toTrustEpoch}`);
  console.log(`root-signatures: ${ceremony.signatures.length}`);
}


export async function createGovernanceRecoveryCeremonyCommand(candidateTrustStoreFile: string, options: {
  previousBundle?: string; lastCheckpoint?: string; organization?: string; policyEpoch?: string; fromTrustEpoch?: string; toTrustEpoch?: string;
  recoveryId?: string; reason?: 'authority-loss'|'authority-compromise'|'regional-disaster'|'control-plane-loss'; ticket?: string;
  signingKey?: string; signer?: string; out?: string;
}): Promise<void> {
  if (!options.previousBundle || !options.organization || !options.policyEpoch || !options.fromTrustEpoch || !options.toTrustEpoch || !options.recoveryId || !options.reason || !options.ticket || !options.signingKey || !options.signer || !options.out) {
    throw new Error('VX governance:recovery:create requires --previous-bundle, --organization, --policy-epoch, --from-trust-epoch, --to-trust-epoch, --recovery-id, --reason, --ticket, --signing-key, --signer, and --out.');
  }
  const candidate = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(candidateTrustStoreFile), 'utf8')));
  const previous = validateOrganizationPolicyBundle(parseStrictGovernanceJson(await readFile(resolve(options.previousBundle), 'utf8')));
  let checkpointDigest: string | undefined;
  if (options.lastCheckpoint) checkpointDigest = validateOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.lastCheckpoint), 'utf8'))).digest;
  const draft = createOrganizationRecoveryCeremonyDraft({
    recoveryId: options.recoveryId, performedAt: new Date().toISOString(), organization: options.organization,
    policyEpoch: positiveCliInteger(options.policyEpoch, 'policy epoch'), fromTrustEpoch: positiveCliInteger(options.fromTrustEpoch, 'from trust epoch'), toTrustEpoch: positiveCliInteger(options.toTrustEpoch, 'to trust epoch'),
    lastKnownGoodBundleHash: organizationPolicyBundleHash(previous), ...(checkpointDigest ? { lastKnownGoodCheckpointDigest: checkpointDigest } : {}),
    candidateTrustStoreFingerprint: organizationTrustStoreFingerprint(candidate), reason: options.reason, ticket: options.ticket
  });
  const ceremony = signOrganizationRecoveryCeremonyDraft(draft, options.signer, await readSigningKey(resolve(options.signingKey)));
  await writeSecureJson(resolve(options.out), ceremony);
  console.log(pc.green(`VX disaster-recovery ceremony created: ${resolve(options.out)}`));
  console.log(`digest: ${ceremony.digest}`);
  console.log(`last-known-good-bundle: ${ceremony.lastKnownGoodBundleHash}`);
}

export async function authorizeGovernanceRecoveryCeremonyCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:recovery:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 2 * 1024 * 1024, 'recovery ceremony');
  const ceremony = authorizeOrganizationRecoveryCeremony(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, ceremony);
  console.log(pc.green(`VX disaster-recovery ceremony co-signed: ${out}`));
  console.log(`recovery-signatures: ${ceremony.signatures.length}`);
}

export async function verifyGovernanceRecoveryCeremonyCommand(file: string, options: { trustStore?: string; candidateTrustStore?: string; previousBundle?: string; lastCheckpoint?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:recovery:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const ceremony = verifyOrganizationRecoveryCeremony(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), { trustStore });
  if (options.candidateTrustStore) {
    const candidate = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.candidateTrustStore), 'utf8')));
    if (organizationTrustStoreFingerprint(candidate) !== ceremony.candidateTrustStoreFingerprint) throw new Error('VX_GOVERNANCE_RECOVERY_CANDIDATE_MISMATCH: Candidate trust store does not match recovery ceremony fingerprint.');
  }
  if (options.previousBundle) {
    const previous = validateOrganizationPolicyBundle(parseStrictGovernanceJson(await readFile(resolve(options.previousBundle), 'utf8')));
    if (organizationPolicyBundleHash(previous) !== ceremony.lastKnownGoodBundleHash) throw new Error('VX_GOVERNANCE_RECOVERY_BUNDLE_MISMATCH: Previous bundle does not match recovery ceremony.');
  }
  if (options.lastCheckpoint) {
    const checkpoint = validateOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.lastCheckpoint), 'utf8')));
    if (checkpoint.digest !== ceremony.lastKnownGoodCheckpointDigest) throw new Error('VX_GOVERNANCE_RECOVERY_CHECKPOINT_MISMATCH: Last-known-good checkpoint does not match recovery ceremony.');
  }
  console.log(pc.green(`VX disaster-recovery ceremony verified for '${ceremony.organization}'.`));
  console.log(`transition: trust ${ceremony.fromTrustEpoch} -> ${ceremony.toTrustEpoch}`);
  console.log(`reason: ${ceremony.reason}`);
}

export async function createGovernanceTransparencyReplicaReceiptCommand(checkpointFile: string, options: { signingKey?: string; replica?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.replica || !options.out) throw new Error('VX governance:transparency-replica:receipt requires --signing-key, --replica, and --out.');
  const checkpoint = validateOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(checkpointFile), 'utf8')));
  const receipt = createOrganizationTransparencyReplicaReceipt(checkpoint, options.replica, await readSigningKey(resolve(options.signingKey)), new Date().toISOString());
  await writeSecureJson(resolve(options.out), receipt);
  console.log(pc.green(`VX transparency replica receipt created: ${resolve(options.out)}`));
  console.log(`checkpoint: ${receipt.checkpointDigest}`);
}

export async function verifyGovernanceTransparencyReplicaQuorumCommand(checkpointFile: string, options: { trustStore?: string; receipts?: string; minimumTreeSize?: string }): Promise<void> {
  if (!options.trustStore || !options.receipts) throw new Error('VX governance:transparency-replica:verify requires --trust-store and --receipts.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const checkpoint = parseStrictGovernanceJson(await readFile(resolve(checkpointFile), 'utf8'));
  const receiptFiles = options.receipts.split(',').map((entry)=>entry.trim()).filter(Boolean);
  const receipts = await Promise.all(receiptFiles.map(async (file)=>parseStrictGovernanceJson(await readFile(resolve(file), 'utf8'))));
  const verified = verifyOrganizationTransparencyReplicaQuorum(receipts, { trustStore, checkpoint, now: new Date(), ...(options.minimumTreeSize === undefined ? {} : { minimumTreeSize: nonNegativeCliInteger(options.minimumTreeSize, 'minimum tree size') }) });
  console.log(pc.green(`VX transparency replica quorum verified for '${verified.checkpoint.organization}'.`));
  console.log(`replicas: ${verified.replicas.join(',')}`);
  console.log(`tree-size: ${verified.checkpoint.treeSize}`);
}

export async function createGovernanceTransparencyEquivocationProofCommand(leftFile: string, rightFile: string, options: { trustStore?: string; out?: string }): Promise<void> {
  if (!options.trustStore || !options.out) throw new Error('VX governance:transparency-equivocation:prove requires --trust-store and --out.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const [left,right] = await Promise.all([readFile(resolve(leftFile),'utf8'),readFile(resolve(rightFile),'utf8')]);
  const proof = createOrganizationTransparencyEquivocationProof(parseStrictGovernanceJson(left), parseStrictGovernanceJson(right), trustStore, new Date().toISOString());
  await writeSecureJson(resolve(options.out), proof);
  console.log(pc.green(`VX transparency equivocation proof created: ${resolve(options.out)}`));
  console.log(`conflicting-witnesses: ${proof.conflictingWitnesses.join(',')}`);
}

export async function verifyGovernanceTransparencyEquivocationProofCommand(file: string, options: { trustStore?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:transparency-equivocation:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const proof = verifyOrganizationTransparencyEquivocationProof(parseStrictGovernanceJson(await readFile(resolve(file),'utf8')), trustStore);
  console.log(pc.green(`VX transparency equivocation proof verified for tree size ${proof.treeSize}.`));
  console.log(`conflicting-witnesses: ${proof.conflictingWitnesses.join(',')}`);
}

export async function verifyGovernanceTransparencyProgressionCommand(firstFile: string, secondFile: string, consistencyFile: string, options: { trustStore?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:transparency-progression:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const [first,second,proof] = await Promise.all([readFile(resolve(firstFile),'utf8'),readFile(resolve(secondFile),'utf8'),readFile(resolve(consistencyFile),'utf8')]);
  const verified = verifyOrganizationTransparencyCheckpointProgression(parseStrictGovernanceJson(first), parseStrictGovernanceJson(second), parseStrictGovernanceJson(proof), trustStore);
  console.log(pc.green(`VX transparency checkpoint progression verified: ${verified.firstSize} -> ${verified.secondSize}.`));
}

export async function createGovernanceBreakGlassCommand(options: {
  trustStore?: string; organization?: string; policyEpoch?: string; trustEpoch?: string; scope?: string; ticket?: string; reason?: string;
  ttlSeconds?: string; authorizationId?: string; signingKey?: string; signer?: string; out?: string;
}): Promise<void> {
  if (!options.trustStore || !options.organization || !options.policyEpoch || !options.trustEpoch || !options.scope || !options.ticket || !options.reason || !options.ttlSeconds || !options.authorizationId || !options.signingKey || !options.signer || !options.out) {
    throw new Error('VX governance:break-glass:create requires --trust-store, --organization, --policy-epoch, --trust-epoch, --scope, --ticket, --reason, --ttl-seconds, --authorization-id, --signing-key, --signer, and --out.');
  }
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const emergency = trustStore.breakGlass;
  if (!emergency) throw new Error('VX_GOVERNANCE_BREAK_GLASS_TRUST_REQUIRED: Trust store does not define break-glass authority.');
  const ttlSeconds = positiveCliInteger(options.ttlSeconds, 'break-glass TTL');
  if (ttlSeconds > emergency.maxTtlSeconds) throw new Error(`VX_GOVERNANCE_BREAK_GLASS_TTL_EXCEEDED: Requested ${ttlSeconds}s exceeds configured maximum ${emergency.maxTtlSeconds}s.`);
  const scopes = options.scope.split(',').map((entry)=>entry.trim()).filter(Boolean) as ('policy-distribution'|'transparency'|'release')[];
  const issuedAt = new Date();
  const draft = createOrganizationBreakGlassAuthorizationDraft({
    authorizationId: options.authorizationId, issuedAt: issuedAt.toISOString(), expiresAt: new Date(issuedAt.getTime() + ttlSeconds * 1000).toISOString(),
    organization: options.organization, policyEpoch: positiveCliInteger(options.policyEpoch, 'policy epoch'), trustEpoch: positiveCliInteger(options.trustEpoch, 'trust epoch'),
    scopes, ticket: options.ticket, reason: options.reason
  });
  const authorization = signOrganizationBreakGlassAuthorizationDraft(draft, options.signer, await readSigningKey(resolve(options.signingKey)));
  await writeSecureJson(resolve(options.out), authorization);
  console.log(pc.green(`VX governed break-glass authorization created: ${resolve(options.out)}`));
  console.log(`digest: ${authorization.digest}`);
  console.log(`expires-at: ${authorization.expiresAt}`);
}

export async function authorizeGovernanceBreakGlassCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:break-glass:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 2 * 1024 * 1024, 'break-glass authorization');
  const authorization = authorizeOrganizationBreakGlassAuthorization(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, authorization);
  console.log(pc.green(`VX governed break-glass authorization co-signed: ${out}`));
  console.log(`emergency-signatures: ${authorization.signatures.length}`);
  console.log(`digest: ${authorization.digest}`);
}

export async function verifyGovernanceBreakGlassCommand(file: string, options: { trustStore?: string; scope?: 'policy-distribution'|'transparency'|'release' }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:break-glass:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const authorization = verifyOrganizationBreakGlassAuthorization(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), { trustStore, now: new Date(), ...(options.scope ? { requiredScope: options.scope } : {}) });
  console.log(pc.green(`VX governed break-glass authorization verified for '${authorization.organization}'.`));
  console.log(`scopes: ${authorization.scopes.join(',')}`);
  console.log(`expires-at: ${authorization.expiresAt}`);
}

export async function appendGovernanceTransparencyLogCommand(options: { logFile?: string; organization?: string; kind?: OrganizationTransparencyArtifactKind; artifact?: string; bootstrapTrustStore?: string }): Promise<void> {
  if (!options.logFile || !options.organization || !options.kind || !options.artifact) throw new Error('VX governance:transparency-log:append requires --log-file, --organization, --kind, and --artifact.');
  const logPath = resolve(options.logFile);
  const entries = await readTransparencyLogFile(logPath, true);
  if (entries.length > 0 && entries[0]?.organization !== options.organization) throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_ORGANIZATION_MISMATCH: Existing log belongs to another organization.');
  const artifactDigest = await governanceTransparencyArtifactDigest(resolve(options.artifact), options.kind, options.bootstrapTrustStore ? resolve(options.bootstrapTrustStore) : undefined);
  const entry = createOrganizationTransparencyLogEntry({ index: entries.length, recordedAt: new Date().toISOString(), organization: options.organization, artifactKind: options.kind, artifactDigest });
  const next = validateOrganizationTransparencyLog([...entries, entry]);
  await writeSecureText(logPath, next.map((item)=>JSON.stringify(item)).join('\n') + '\n');
  console.log(pc.green(`VX transparency log appended at index ${entry.index}.`));
  console.log(`artifact: ${entry.artifactDigest}`);
}

export async function createGovernanceTransparencyLogCheckpointCommand(options: { logFile?: string; signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.logFile || !options.signingKey || !options.signer || !options.out) throw new Error('VX governance:transparency-log:checkpoint requires --log-file, --signing-key, --signer, and --out.');
  const entries = await readTransparencyLogFile(resolve(options.logFile), false);
  const draft = createOrganizationTransparencyLogCheckpointDraftFromEntries(entries, new Date().toISOString());
  const checkpoint = signOrganizationTransparencyLogCheckpointDraft(draft, options.signer, await readSigningKey(resolve(options.signingKey)));
  await writeSecureJson(resolve(options.out), checkpoint);
  console.log(pc.green(`VX transparency-log checkpoint created: ${resolve(options.out)}`));
  console.log(`tree-size: ${checkpoint.treeSize}`);
  console.log(`root: ${checkpoint.rootHash}`);
}

export async function authorizeGovernanceTransparencyLogCheckpointCommand(file: string, options: { signingKey?: string; signer?: string; out?: string }): Promise<void> {
  if (!options.signingKey || !options.signer) throw new Error('VX governance:transparency-log:authorize requires --signing-key and --signer.');
  const [source,key] = await readSigningInputs(resolve(file), resolve(options.signingKey), 2 * 1024 * 1024, 'transparency log checkpoint');
  const checkpoint = authorizeOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(source), options.signer, key);
  const out = resolve(options.out ?? file); await writeSecureJson(out, checkpoint);
  console.log(pc.green(`VX transparency-log checkpoint co-signed: ${out}`));
  console.log(`witness-signatures: ${checkpoint.signatures.length}`);
}

export async function verifyGovernanceTransparencyLogCheckpointCommand(file: string, options: { trustStore?: string; logFile?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:transparency-log:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const checkpoint = verifyOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), { trustStore });
  if (options.logFile) {
    const entries = await readTransparencyLogFile(resolve(options.logFile), false);
    const expected = createOrganizationTransparencyLogCheckpointDraftFromEntries(entries, checkpoint.issuedAt);
    if (expected.treeSize !== checkpoint.treeSize || expected.rootHash !== checkpoint.rootHash || expected.organization !== checkpoint.organization) throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_CHECKPOINT_STATE_MISMATCH: Signed checkpoint does not match the supplied log.');
  }
  console.log(pc.green(`VX transparency-log checkpoint verified for '${checkpoint.organization}'.`));
  console.log(`tree-size: ${checkpoint.treeSize}`);
  console.log(`root: ${checkpoint.rootHash}`);
}

export async function createGovernanceTransparencyInclusionProofCommand(options: { logFile?: string; index?: string; treeSize?: string; out?: string }): Promise<void> {
  if (!options.logFile || options.index === undefined || !options.out) throw new Error('VX governance:transparency-log:inclusion requires --log-file, --index, and --out.');
  const entries = await readTransparencyLogFile(resolve(options.logFile), false);
  const proof = createOrganizationTransparencyInclusionProof(entries, nonNegativeCliInteger(options.index, 'leaf index'), options.treeSize === undefined ? undefined : positiveCliInteger(options.treeSize, 'tree size'));
  await writeSecureJson(resolve(options.out), proof);
  console.log(pc.green(`VX transparency inclusion proof created: ${resolve(options.out)}`));
  console.log(`leaf-index: ${proof.leafIndex}`);
  console.log(`tree-size: ${proof.treeSize}`);
}

export async function verifyGovernanceTransparencyInclusionProofCommand(file: string, options: { checkpoint?: string; trustStore?: string }): Promise<void> {
  let expectedRoot: string | undefined;
  let expectedTreeSize: number | undefined;
  let expectedOrganization: string | undefined;
  if (options.checkpoint) {
    if (!options.trustStore) throw new Error('VX governance:transparency-log:inclusion:verify with --checkpoint also requires --trust-store.');
    const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
    const checkpoint = verifyOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.checkpoint), 'utf8')), { trustStore });
    expectedRoot = checkpoint.rootHash; expectedTreeSize = checkpoint.treeSize; expectedOrganization = checkpoint.organization;
  }
  const proof = verifyOrganizationTransparencyInclusionProof(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), expectedRoot);
  if (expectedTreeSize !== undefined && (proof.treeSize !== expectedTreeSize || proof.organization !== expectedOrganization)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_INCLUSION_CHECKPOINT_MISMATCH: Inclusion proof does not match signed checkpoint metadata.');
  console.log(pc.green(`VX transparency inclusion proof verified for leaf ${proof.leafIndex}.`));
}

export async function createGovernanceTransparencyConsistencyProofCommand(options: { logFile?: string; firstSize?: string; secondSize?: string; out?: string }): Promise<void> {
  if (!options.logFile || !options.firstSize || !options.out) throw new Error('VX governance:transparency-log:consistency requires --log-file, --first-size, and --out.');
  const entries = await readTransparencyLogFile(resolve(options.logFile), false);
  const proof = createOrganizationTransparencyConsistencyProof(entries, positiveCliInteger(options.firstSize, 'first tree size'), options.secondSize === undefined ? undefined : positiveCliInteger(options.secondSize, 'second tree size'));
  await writeSecureJson(resolve(options.out), proof);
  console.log(pc.green(`VX transparency consistency proof created: ${resolve(options.out)}`));
  console.log(`sizes: ${proof.firstSize} -> ${proof.secondSize}`);
}

export async function verifyGovernanceTransparencyConsistencyProofCommand(file: string, options: { firstCheckpoint?: string; secondCheckpoint?: string; trustStore?: string }): Promise<void> {
  let expected: { firstRootHash?: string; secondRootHash?: string } | undefined;
  let firstSize: number | undefined; let secondSize: number | undefined; let organization: string | undefined;
  if (options.firstCheckpoint || options.secondCheckpoint) {
    if (!options.firstCheckpoint || !options.secondCheckpoint || !options.trustStore) throw new Error('VX governance:transparency-log:consistency:verify requires --first-checkpoint, --second-checkpoint, and --trust-store together.');
    const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
    const first = verifyOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.firstCheckpoint), 'utf8')), { trustStore });
    const second = verifyOrganizationTransparencyLogCheckpoint(parseStrictGovernanceJson(await readFile(resolve(options.secondCheckpoint), 'utf8')), { trustStore });
    if (first.organization !== second.organization || first.treeSize > second.treeSize) throw new Error('VX_GOVERNANCE_TRANSPARENCY_CHECKPOINT_ORDER_INVALID: Checkpoints must belong to one organization and increase in size.');
    expected = { firstRootHash: first.rootHash, secondRootHash: second.rootHash }; firstSize = first.treeSize; secondSize = second.treeSize; organization = first.organization;
  }
  const proof = verifyOrganizationTransparencyConsistencyProof(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')), expected);
  if (firstSize !== undefined && (proof.firstSize !== firstSize || proof.secondSize !== secondSize || proof.organization !== organization)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_CONSISTENCY_CHECKPOINT_MISMATCH: Consistency proof metadata does not match signed checkpoints.');
  console.log(pc.green(`VX transparency consistency proof verified: ${proof.firstSize} -> ${proof.secondSize}.`));
}

export async function verifyGovernanceTransparencyGossipCommand(leftFile: string, rightFile: string, options: { trustStore?: string; consistency?: string }): Promise<void> {
  if (!options.trustStore) throw new Error('VX governance:transparency-gossip:verify requires --trust-store.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const left = parseStrictGovernanceJson(await readFile(resolve(leftFile), 'utf8'));
  const right = parseStrictGovernanceJson(await readFile(resolve(rightFile), 'utf8'));
  const consistencyProof = options.consistency ? validateOrganizationTransparencyConsistencyProof(parseStrictGovernanceJson(await readFile(resolve(options.consistency), 'utf8'))) : undefined;
  const result = verifyOrganizationTransparencyGossipPair(left, right, { trustStore, ...(consistencyProof ? { consistencyProof } : {}), now: new Date() });
  console.log(pc.green(`VX transparency gossip verified: ${result.status}.`));
  console.log(`head: treeSize=${result.head.checkpoint.treeSize} digest=${result.head.checkpointDigest}`);
}

export async function createGovernanceRecoveryStateCommand(ceremonyFile: string, options: { trustStore?: string; out?: string }): Promise<void> {
  if (!options.trustStore || !options.out) throw new Error('VX governance:recovery-state:create requires --trust-store and --out.');
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const ceremony = parseStrictGovernanceJson(await readFile(resolve(ceremonyFile), 'utf8'));
  const state = createOrganizationRecoveryState(ceremony, { trustStore, updatedAt: new Date().toISOString() });
  await writeOrganizationRecoveryStateFile(resolve(options.out), state, null);
  console.log(pc.green(`VX recovery state initialized: ${resolve(options.out)}`));
  console.log(`status: ${state.status}; revision: ${state.revision}; digest: ${state.digest}`);
}

export async function transitionGovernanceRecoveryStateCommand(file: string, options: { status?: 'applying'|'committed'|'aborted'; bundleHash?: string; checkpointDigest?: string; reason?: string; out?: string }): Promise<void> {
  if (!options.status) throw new Error('VX governance:recovery-state:transition requires --status applying|committed|aborted.');
  const path = resolve(file);
  const current = await readOrganizationRecoveryStateFile(path);
  if (!current) throw new Error(`VX recovery state does not exist: ${path}`);
  const next = transitionOrganizationRecoveryState(current, { status: options.status, updatedAt: new Date().toISOString(), ...(options.bundleHash ? { recoveredBundleHash: options.bundleHash } : {}), ...(options.checkpointDigest ? { transparencyCheckpointDigest: options.checkpointDigest } : {}), ...(options.reason ? { reason: options.reason } : {}) });
  const out = options.out ? resolve(options.out) : path;
  if (out === path) await writeOrganizationRecoveryStateFile(path, next, current.digest);
  else await writeSecureJson(out, next);
  console.log(pc.green(`VX recovery state advanced: ${out}`));
  console.log(`status: ${next.status}; revision: ${next.revision}; digest: ${next.digest}`);
}

export async function verifyGovernanceRecoveryStateCommand(file: string, options: { ceremony?: string; trustStore?: string }): Promise<void> {
  if (!options.ceremony || !options.trustStore) throw new Error('VX governance:recovery-state:verify requires --ceremony and --trust-store.');
  const state = validateOrganizationRecoveryState(parseStrictGovernanceJson(await readFile(resolve(file), 'utf8')));
  const trustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(resolve(options.trustStore), 'utf8')));
  const ceremony = parseStrictGovernanceJson(await readFile(resolve(options.ceremony), 'utf8'));
  verifyOrganizationRecoveryState(state, ceremony, trustStore);
  console.log(pc.green(`VX recovery state verified: ${state.status} revision ${state.revision}.`));
  console.log(`digest: ${state.digest}`);
}

export async function verifyGovernanceOperationalAuditCommand(file: string, options: { includeWarnings?: boolean }): Promise<void> {
  const path = resolve(file);
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 256 * 1024 * 1024) throw new Error('VX operational audit must be a regular non-symlink JSONL file <= 256 MiB.');
  const source = await readFile(path, 'utf8');
  const values = source.split(/\r?\n/u).filter((line)=>line.trim().length>0).map((line)=>parseStrictGovernanceJson(line));
  const records = verifyOrganizationOperationalAuditTrail(values);
  const alerts = evaluateOrganizationSecurityAlerts(records, { includeWarnings: options.includeWarnings === true, createdAt: new Date().toISOString() });
  console.log(pc.green(`VX operational audit verified: ${records.length} records.`));
  console.log(`alerts: ${alerts.length}`);
  for (const alert of alerts) console.log(`${alert.severity}: ${alert.code} ${alert.subject} (${alert.fingerprint})`);
}
