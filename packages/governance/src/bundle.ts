import {
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationPolicyBundle,
  type OrganizationPolicyDistribution,
  type OrganizationRevocation,
  type OrganizationRevocationKind,
  type OrganizationRootCeremony as _OrganizationRootCeremony,
  type OrganizationRecoveryCeremony as _OrganizationRecoveryCeremony,
  type OrganizationTrustStore
} from './types.js';
import { validateOrganizationPolicy, validateOrganizationTrustStore } from './validate.js';
import { validateOrganizationRootCeremony, verifyOrganizationRootCeremony } from './root-ceremony.js';
import { validateOrganizationRecoveryCeremony, verifyOrganizationRecoveryCeremony } from './recovery-ceremony.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';
import {
  canonicalizeOrganizationPolicyBundle,
  organizationPolicyBundleHash,
  organizationPolicyFingerprint,
  organizationTrustStoreFingerprint,
  signDetachedEd25519,
  verifyDetachedEd25519,
  verifyOrganizationPolicySignature
} from './signing.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const REVOCATION_KINDS = new Set<OrganizationRevocationKind>(['policy', 'plugin', 'design-system']);

export interface VerifiedOrganizationDistribution {
  distribution: OrganizationPolicyDistribution;
  latest: OrganizationPolicyBundle;
  policyFingerprint: string;
  trustStoreFingerprint: string;
  bundleHash: string;
  /** Cumulative, monotonic revocation set across the verified chain. */
  revocations: readonly OrganizationRevocation[];
  authoritySignatures: number;
  authorityThreshold: number;
}

export function validateOrganizationPolicyBundle(value: unknown): OrganizationPolicyBundle {
  const raw = record(value, 'policy bundle');
  exact(raw, new Set([
    'schema','bundleVersion','organization','policyEpoch','trustEpoch','issuedAt','expiresAt','previousBundleHash',
    'policy','trustStore','revocations','rootCeremony','recoveryCeremony','authorizations','signer','signatureAlgorithm','signature'
  ]), 'policy bundle');
  if (raw['schema'] !== ORGANIZATION_POLICY_BUNDLE_SCHEMA || raw['bundleVersion'] !== 1) {
    throw new TypeError('VX organization policy-bundle schema/version is unsupported.');
  }
  const organization = safeText(raw['organization'], 'bundle.organization', 256);
  const policyEpoch = positiveInt(raw['policyEpoch'], 'bundle.policyEpoch');
  const trustEpoch = positiveInt(raw['trustEpoch'], 'bundle.trustEpoch');
  const issuedAt = isoTime(raw['issuedAt'], 'bundle.issuedAt');
  const expiresAt = raw['expiresAt'] === undefined ? undefined : isoTime(raw['expiresAt'], 'bundle.expiresAt');
  if (expiresAt && Date.parse(expiresAt) <= Date.parse(issuedAt)) throw new Error('VX_GOVERNANCE_BUNDLE_EXPIRY_INVALID: expiresAt must be after issuedAt.');
  const previousBundleHash = raw['previousBundleHash'] === undefined ? undefined : hash(raw['previousBundleHash'], 'bundle.previousBundleHash');
  const policy = validateOrganizationPolicy(raw['policy']);
  const trustStore = validateOrganizationTrustStore(raw['trustStore']);
  if (policy.organization !== organization) throw new Error('VX_GOVERNANCE_BUNDLE_ORGANIZATION_MISMATCH: Embedded policy organization does not match bundle organization.');
  const revocations = raw['revocations'] === undefined ? undefined : validateRevocations(raw['revocations']);
  const rootCeremony = raw['rootCeremony'] === undefined ? undefined : validateOrganizationRootCeremony(raw['rootCeremony']);
  const recoveryCeremony = raw['recoveryCeremony'] === undefined ? undefined : validateOrganizationRecoveryCeremony(raw['recoveryCeremony']);
  if (rootCeremony && recoveryCeremony) throw new Error('VX_GOVERNANCE_TRUST_CEREMONY_CONFLICT: A trust transition cannot carry both rootCeremony and recoveryCeremony.');
  const authorizations = raw['authorizations'] === undefined ? undefined : validateAuthoritySignatures(raw['authorizations'], 'bundle.authorizations');
  const signer = safeIdentity(raw['signer'], 'bundle.signer');
  if (raw['signatureAlgorithm'] !== 'ed25519') throw new TypeError('VX organization policy bundle signatureAlgorithm must be ed25519.');
  const signature = signature64(raw['signature'], 'bundle.signature');
  return Object.freeze({
    schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA,
    bundleVersion: 1,
    organization,
    policyEpoch,
    trustEpoch,
    issuedAt,
    ...(expiresAt ? { expiresAt } : {}),
    ...(previousBundleHash ? { previousBundleHash } : {}),
    policy,
    trustStore,
    ...(revocations ? { revocations } : {}),
    ...(rootCeremony ? { rootCeremony } : {}),
    ...(recoveryCeremony ? { recoveryCeremony } : {}),
    ...(authorizations ? { authorizations } : {}),
    signer,
    signatureAlgorithm: 'ed25519',
    signature
  });
}

export function validateOrganizationPolicyDistribution(value: unknown): OrganizationPolicyDistribution {
  const raw = record(value, 'policy distribution');
  exact(raw, new Set(['schema','distributionVersion','organization','bundles']), 'policy distribution');
  if (raw['schema'] !== ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA || raw['distributionVersion'] !== 1) {
    throw new TypeError('VX organization policy-distribution schema/version is unsupported.');
  }
  const organization = safeText(raw['organization'], 'distribution.organization', 256);
  if (!Array.isArray(raw['bundles']) || raw['bundles'].length === 0 || raw['bundles'].length > 4096) {
    throw new TypeError('VX organization policy distribution must contain 1..4096 bundles.');
  }
  const bundles = raw['bundles'].map((entry) => validateOrganizationPolicyBundle(entry));
  if (bundles.some((bundle) => bundle.organization !== organization)) {
    throw new Error('VX_GOVERNANCE_DISTRIBUTION_ORGANIZATION_MISMATCH: Distribution contains a bundle for another organization.');
  }
  return Object.freeze({
    schema: ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
    distributionVersion: 1,
    organization,
    bundles: Object.freeze(bundles)
  });
}

export function signOrganizationPolicyBundleDraft(value: unknown, signer: string, privateKey: string): OrganizationPolicyBundle {
  const raw = record(value, 'policy bundle draft');
  const candidate = validateOrganizationPolicyBundle({
    ...raw,
    signer,
    signatureAlgorithm: 'ed25519',
    signature: Buffer.alloc(64).toString('base64')
  });
  const signature = signDetachedEd25519(canonicalizeOrganizationPolicyBundle(candidate), privateKey);
  return validateOrganizationPolicyBundle({ ...candidate, signature });
}

export async function signOrganizationPolicyBundleDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationPolicyBundle> {
  const raw = record(value, 'policy bundle draft');
  const candidate = validateOrganizationPolicyBundle({ ...raw, signer: provider.signer, signatureAlgorithm: 'ed25519', signature: Buffer.alloc(64).toString('base64') });
  const authorization = await signDetachedEd25519WithProvider(canonicalizeOrganizationPolicyBundle(candidate), provider);
  return validateOrganizationPolicyBundle({ ...candidate, signature: authorization.signature });
}

export function verifyOrganizationPolicyDistribution(
  distributionInput: unknown,
  options: {
    bootstrapTrustStore: OrganizationTrustStore;
    previousBundle?: OrganizationPolicyBundle;
    now?: Date;
  }
): VerifiedOrganizationDistribution {
  const distribution = validateOrganizationPolicyDistribution(distributionInput);
  const bootstrap = validateOrganizationTrustStore(options.bootstrapTrustStore);
  let previous = options.previousBundle ? validateOrganizationPolicyBundle(options.previousBundle) : undefined;
  let authorityTrust = previous?.trustStore ?? bootstrap;
  const cumulativeRevocations = new Map<string, OrganizationRevocation>();
  if (previous?.revocations) mergeCumulativeRevocations(cumulativeRevocations, previous.revocations, previous.policyEpoch, previous.issuedAt);
  let latestAuthoritySignatureCount = 0;
  let latestAuthorityThreshold = authorityTrust.authority?.threshold ?? 1;

  for (const bundle of distribution.bundles) {
    if (previous) {
      const previousHash = organizationPolicyBundleHash(previous);
      if (bundle.previousBundleHash !== previousHash) {
        throw new Error(`VX_GOVERNANCE_CHAIN_BROKEN: Policy epoch ${bundle.policyEpoch} does not reference the previously accepted bundle.`);
      }
      if (bundle.policyEpoch !== previous.policyEpoch + 1) {
        throw new Error(`VX_GOVERNANCE_POLICY_EPOCH_GAP: Expected policy epoch ${previous.policyEpoch + 1}, received ${bundle.policyEpoch}.`);
      }
      if (Date.parse(bundle.issuedAt) <= Date.parse(previous.issuedAt)) {
        throw new Error(`VX_GOVERNANCE_BUNDLE_TIME_NON_MONOTONIC: Policy epoch ${bundle.policyEpoch} must be issued after policy epoch ${previous.policyEpoch}.`);
      }
      if (bundle.trustEpoch < previous.trustEpoch || bundle.trustEpoch > previous.trustEpoch + 1) {
        throw new Error(`VX_GOVERNANCE_TRUST_EPOCH_INVALID: Trust epoch ${bundle.trustEpoch} cannot follow ${previous.trustEpoch}.`);
      }
    } else {
      if (bundle.previousBundleHash !== undefined) throw new Error('VX_GOVERNANCE_CHAIN_BOOTSTRAP_INVALID: First accepted bundle cannot declare previousBundleHash.');
      if (bundle.policyEpoch !== 1 || bundle.trustEpoch !== 1) throw new Error('VX_GOVERNANCE_CHAIN_BOOTSTRAP_EPOCH_INVALID: Initial enterprise bundle must start at policyEpoch=1 and trustEpoch=1.');
    }

    const transitionMode = previous ? verifyTrustTransition(previous, bundle, authorityTrust) : 'normal';
    // Normal rotations are authorized by the previously trusted authority. Disaster recovery is
    // authorized by the independent recovery ceremony and then requires quorum from the candidate
    // authority, so loss/compromise of the old authority does not make recovery impossible.
    const bundleAuthorityTrust = transitionMode === 'recovery' ? bundle.trustStore : authorityTrust;
    const authorizationResult = verifyBundleAuthority(bundle, bundleAuthorityTrust, cumulativeRevocations);
    latestAuthoritySignatureCount = authorizationResult.validSignatures;
    latestAuthorityThreshold = authorizationResult.threshold;
    mergeCumulativeRevocations(cumulativeRevocations, bundle.revocations ?? [], bundle.policyEpoch, bundle.issuedAt);

    verifyEmbeddedPolicy(bundle, cumulativeRevocations);
    previous = bundle;
    authorityTrust = bundle.trustStore;
  }

  const latest = previous!;
  if (options.now && options.now.getTime() < Date.parse(latest.issuedAt)) {
    throw new Error(`VX_GOVERNANCE_BUNDLE_NOT_YET_VALID: Active policy bundle is issued for ${latest.issuedAt}.`);
  }
  if (options.now && latest.expiresAt && options.now.getTime() >= Date.parse(latest.expiresAt)) {
    throw new Error(`VX_GOVERNANCE_BUNDLE_EXPIRED: Active policy bundle expired at ${latest.expiresAt}.`);
  }
  return Object.freeze({
    distribution,
    latest,
    policyFingerprint: organizationPolicyFingerprint(latest.policy),
    trustStoreFingerprint: organizationTrustStoreFingerprint(latest.trustStore),
    bundleHash: organizationPolicyBundleHash(latest),
    revocations: Object.freeze([...cumulativeRevocations.values()].sort(compareRevocations)),
    authoritySignatures: latestAuthoritySignatureCount,
    authorityThreshold: latestAuthorityThreshold
  });
}

export function isSignerRevoked(
  bundle: OrganizationPolicyBundle,
  kind: OrganizationRevocationKind,
  signer: string,
  policyEpoch = bundle.policyEpoch
): boolean {
  return Boolean(bundle.revocations?.some((revocation) =>
    revocation.kind === kind && revocation.signer === signer && revocation.effectivePolicyEpoch <= policyEpoch
  ));
}

export function activeArtifactKeys(
  bundle: OrganizationPolicyBundle,
  kind: 'plugin' | 'design-system',
  cumulativeRevocations: readonly OrganizationRevocation[] = bundle.revocations ?? []
): Readonly<Record<string, string>> | undefined {
  const source = kind === 'plugin' ? bundle.trustStore.pluginPublicKeys : bundle.trustStore.designSystemPublicKeys;
  if (!source) return undefined;
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [signer, publicKey] of Object.entries(source)) {
    if (!revokedBySet(cumulativeRevocations, kind, signer, bundle.policyEpoch)) out[signer] = publicKey;
  }
  return Object.freeze(out);
}

export function authorizeOrganizationPolicyBundle(bundleInput: unknown, signer: string, privateKey: string): OrganizationPolicyBundle {
  const bundle = validateOrganizationPolicyBundle(bundleInput);
  const identity = safeIdentity(signer, 'bundle.authorization.signer');
  if (identity === bundle.signer || bundle.authorizations?.some((entry) => entry.signer === identity)) {
    throw new Error(`VX_GOVERNANCE_AUTHORIZATION_DUPLICATE: Bundle already contains an authority signature from '${identity}'.`);
  }
  const authorization: OrganizationAuthoritySignature = Object.freeze({
    signer: identity,
    signatureAlgorithm: 'ed25519',
    signature: signDetachedEd25519(canonicalizeOrganizationPolicyBundle(bundle), privateKey)
  });
  return validateOrganizationPolicyBundle({ ...bundle, authorizations: [...(bundle.authorizations ?? []), authorization] });
}

export async function authorizeOrganizationPolicyBundleWithProvider(bundleInput: unknown, provider: GovernanceSigningProvider): Promise<OrganizationPolicyBundle> {
  const bundle = validateOrganizationPolicyBundle(bundleInput);
  const identity = safeIdentity(provider.signer, 'bundle.authorization.signer');
  if (identity === bundle.signer || bundle.authorizations?.some((entry) => entry.signer === identity)) throw new Error(`VX_GOVERNANCE_AUTHORIZATION_DUPLICATE: Bundle already contains an authority signature from '${identity}'.`);
  const authorization = await signDetachedEd25519WithProvider(canonicalizeOrganizationPolicyBundle(bundle), provider);
  return validateOrganizationPolicyBundle({ ...bundle, authorizations: [...(bundle.authorizations ?? []), authorization] });
}

function verifyBundleAuthority(
  bundle: OrganizationPolicyBundle,
  authorityTrust: OrganizationTrustStore,
  revocations: ReadonlyMap<string, OrganizationRevocation>
): Readonly<{ validSignatures: number; threshold: number }> {
  const threshold = authorityTrust.authority?.threshold ?? 1;
  const signatures: readonly OrganizationAuthoritySignature[] = [
    Object.freeze({ signer: bundle.signer, signatureAlgorithm: 'ed25519', signature: bundle.signature }),
    ...(bundle.authorizations ?? [])
  ];
  const seen = new Set<string>();
  const payload = canonicalizeOrganizationPolicyBundle(bundle);
  let validSignatures = 0;
  const validSigners: string[] = [];
  for (const authorization of signatures) {
    if (seen.has(authorization.signer)) throw new Error(`VX_GOVERNANCE_AUTHORIZATION_DUPLICATE: Duplicate authority signature from '${authorization.signer}'.`);
    seen.add(authorization.signer);
    if (!authorityTrust.allowedSigners.includes(authorization.signer)) {
      throw new Error(`VX_GOVERNANCE_BUNDLE_SIGNER_DENIED: Bundle authority signer '${authorization.signer}' is not trusted by the previous authority state.`);
    }
    if (revokedByMap(revocations, 'policy', authorization.signer, bundle.policyEpoch)) {
      throw new Error(`VX_GOVERNANCE_BUNDLE_SIGNER_REVOKED: Bundle authority signer '${authorization.signer}' was revoked before policy epoch ${bundle.policyEpoch}.`);
    }
    const authorityKey = ownString(authorityTrust.publicKeys, authorization.signer);
    if (!authorityKey) throw new Error(`VX_GOVERNANCE_BUNDLE_TRUST_ROOT_MISSING: No previous authority key exists for bundle signer '${authorization.signer}'.`);
    if (!verifyDetachedEd25519(payload, authorization.signature, authorityKey)) {
      throw new Error(`VX_GOVERNANCE_BUNDLE_SIGNATURE_INVALID: Signature verification failed for '${authorization.signer}' at policy epoch ${bundle.policyEpoch}.`);
    }
    validSignatures += 1;
    validSigners.push(authorization.signer);
  }
  if (validSignatures < threshold) {
    throw new Error(`VX_GOVERNANCE_AUTHORITY_QUORUM_NOT_MET: Policy epoch ${bundle.policyEpoch} has ${validSignatures} valid authority signatures; ${threshold} required.`);
  }
  assertOrganizationRegionalQuorum(validSigners, authorityTrust.authority?.federation, 'VX_GOVERNANCE_AUTHORITY_FEDERATION_NOT_MET', `Policy epoch ${bundle.policyEpoch}`);
  return Object.freeze({ validSignatures, threshold });
}

function verifyTrustTransition(previous: OrganizationPolicyBundle, bundle: OrganizationPolicyBundle, previousTrust: OrganizationTrustStore): 'normal'|'recovery' {
  const previousFingerprint = organizationTrustStoreFingerprint(previous.trustStore);
  const candidateFingerprint = organizationTrustStoreFingerprint(bundle.trustStore);
  const changed = previousFingerprint !== candidateFingerprint;
  if (!changed && bundle.trustEpoch !== previous.trustEpoch) {
    throw new Error(`VX_GOVERNANCE_TRUST_EPOCH_SPURIOUS: Trust epoch advanced from ${previous.trustEpoch} to ${bundle.trustEpoch} without changing the trust store.`);
  }
  if (changed && bundle.trustEpoch !== previous.trustEpoch + 1) {
    throw new Error(`VX_GOVERNANCE_TRUST_STORE_CHANGED_WITHOUT_EPOCH: Trust-store fingerprint changed without advancing trust epoch exactly once.`);
  }
  if (!changed) {
    if (bundle.rootCeremony || bundle.recoveryCeremony) throw new Error('VX_GOVERNANCE_TRUST_CEREMONY_UNEXPECTED: Trust ceremonies are only valid on a trust-store rotation.');
    return 'normal';
  }
  if (bundle.recoveryCeremony) {
    if (!previousTrust.recovery) throw new Error('VX_GOVERNANCE_RECOVERY_UNTRUSTED: Bundle carries a recovery ceremony but the previous trust store has no recovery authority.');
    const recovery = verifyOrganizationRecoveryCeremony(bundle.recoveryCeremony, {
      trustStore: previousTrust,
      expected: {
        organization: bundle.organization,
        policyEpoch: bundle.policyEpoch,
        fromTrustEpoch: previous.trustEpoch,
        toTrustEpoch: bundle.trustEpoch,
        lastKnownGoodBundleHash: organizationPolicyBundleHash(previous),
        candidateTrustStoreFingerprint: candidateFingerprint
      }
    });
    const recoveryTime = Date.parse(recovery.performedAt);
    if (recoveryTime < Date.parse(previous.issuedAt) || recoveryTime > Date.parse(bundle.issuedAt)) {
      throw new Error('VX_GOVERNANCE_RECOVERY_TIME_INVALID: Recovery ceremony must occur after the last known-good bundle and no later than the recovering bundle.');
    }
    return 'recovery';
  }
  if (previousTrust.rootCeremony) {
    if (!bundle.rootCeremony) throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_REQUIRED: Previous trust store requires an offline ceremony for trust-root rotation unless a separately governed recovery ceremony is used.');
    const ceremony = verifyOrganizationRootCeremony(bundle.rootCeremony, {
      trustStore: previousTrust,
      expected: {
        organization: bundle.organization,
        policyEpoch: bundle.policyEpoch,
        fromTrustEpoch: previous.trustEpoch,
        toTrustEpoch: bundle.trustEpoch,
        candidateTrustStoreFingerprint: candidateFingerprint
      }
    });
    const ceremonyTime = Date.parse(ceremony.performedAt);
    if (ceremonyTime < Date.parse(previous.issuedAt) || ceremonyTime > Date.parse(bundle.issuedAt)) {
      throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_TIME_INVALID: Root ceremony must occur after the previous bundle was issued and no later than the rotating bundle.');
    }
  } else if (bundle.rootCeremony) {
    throw new Error('VX_GOVERNANCE_ROOT_CEREMONY_UNTRUSTED: Bundle carries a ceremony but the previous trust store has no offline ceremony roots.');
  }
  return 'normal';
}

function mergeCumulativeRevocations(target: Map<string, OrganizationRevocation>, entries: readonly OrganizationRevocation[], currentPolicyEpoch: number, bundleIssuedAt: string): void {
  for (const revocation of entries) {
    if (revocation.effectivePolicyEpoch > currentPolicyEpoch) {
      throw new Error(`VX_GOVERNANCE_REVOCATION_FUTURE_EPOCH: Revocation '${revocation.kind}:${revocation.signer}' cannot become effective after its containing policy epoch ${currentPolicyEpoch}.`);
    }
    if (Date.parse(revocation.revokedAt) > Date.parse(bundleIssuedAt)) {
      throw new Error(`VX_GOVERNANCE_REVOCATION_TIME_INVALID: Revocation '${revocation.kind}:${revocation.signer}' cannot be timestamped after its containing bundle.`);
    }
    const key = `${revocation.kind}:${revocation.signer}`;
    const existing = target.get(key);
    if (existing && (existing.effectivePolicyEpoch !== revocation.effectivePolicyEpoch || existing.revokedAt !== revocation.revokedAt || existing.reason !== revocation.reason)) {
      throw new Error(`VX_GOVERNANCE_REVOCATION_EQUIVOCATION: Revocation '${key}' changed after it was recorded.`);
    }
    if (!existing) target.set(key, revocation);
  }
}

function revokedByMap(revocations: ReadonlyMap<string, OrganizationRevocation>, kind: OrganizationRevocationKind, signer: string, policyEpoch: number): boolean {
  const revocation = revocations.get(`${kind}:${signer}`);
  return Boolean(revocation && revocation.effectivePolicyEpoch <= policyEpoch);
}
function revokedBySet(revocations: readonly OrganizationRevocation[], kind: OrganizationRevocationKind, signer: string, policyEpoch: number): boolean {
  return revocations.some((entry) => entry.kind === kind && entry.signer === signer && entry.effectivePolicyEpoch <= policyEpoch);
}
function compareRevocations(left: OrganizationRevocation, right: OrganizationRevocation): number {
  return left.effectivePolicyEpoch - right.effectivePolicyEpoch || left.kind.localeCompare(right.kind) || left.signer.localeCompare(right.signer);
}

function verifyEmbeddedPolicy(bundle: OrganizationPolicyBundle, cumulativeRevocations: ReadonlyMap<string, OrganizationRevocation>): void {
  const { policy, trustStore } = bundle;
  if (!trustStore.allowedSigners.includes(policy.signer)) {
    throw new Error(`VX_GOVERNANCE_SIGNER_DENIED: Organization policy signer '${policy.signer}' is not allowed by the candidate trust store.`);
  }
  if (revokedByMap(cumulativeRevocations, 'policy', policy.signer, bundle.policyEpoch)) {
    throw new Error(`VX_GOVERNANCE_POLICY_SIGNER_REVOKED: Organization policy signer '${policy.signer}' is revoked at policy epoch ${bundle.policyEpoch}.`);
  }
  const policyKey = ownString(trustStore.publicKeys, policy.signer);
  if (!policyKey) throw new Error(`VX_GOVERNANCE_TRUST_ROOT_MISSING: No public key exists for organization signer '${policy.signer}'.`);
  if (!verifyOrganizationPolicySignature(policy, policyKey)) throw new Error('VX_GOVERNANCE_SIGNATURE_INVALID: Organization policy signature verification failed.');
  assertArtifactRoots(bundle, policy.plugins?.allowedSigners, 'plugin', cumulativeRevocations);
  assertArtifactRoots(bundle, policy.designSystems?.allowedSigners, 'design-system', cumulativeRevocations);
}

function assertArtifactRoots(bundle: OrganizationPolicyBundle, signers: readonly string[] | undefined, kind: 'plugin' | 'design-system', cumulativeRevocations: ReadonlyMap<string, OrganizationRevocation>): void {
  if (!signers) return;
  const keys = kind === 'plugin' ? bundle.trustStore.pluginPublicKeys : bundle.trustStore.designSystemPublicKeys;
  for (const signer of signers) {
    if (revokedByMap(cumulativeRevocations, kind, signer, bundle.policyEpoch)) {
      throw new Error(`VX_GOVERNANCE_ARTIFACT_SIGNER_REVOKED: Organization ${kind} signer '${signer}' is revoked at policy epoch ${bundle.policyEpoch}.`);
    }
    if (!ownString(keys ?? {}, signer)) {
      throw new Error(`VX_GOVERNANCE_ARTIFACT_TRUST_ROOT_MISSING: Organization ${kind} signer '${signer}' has no enterprise-pinned public key.`);
    }
  }
}

function validateAuthoritySignatures(value: unknown, label: string): readonly OrganizationAuthoritySignature[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 63) throw new TypeError(`VX organization ${label} must be an array with 1..63 signatures.`);
  const seen = new Set<string>();
  return Object.freeze(value.map((entry, index) => {
    const raw = record(entry, `${label}[${index}]`);
    exact(raw, new Set(['signer','signatureAlgorithm','signature']), `${label}[${index}]`);
    const signer = safeIdentity(raw['signer'], `${label}[${index}].signer`);
    if (seen.has(signer)) throw new Error(`VX_GOVERNANCE_AUTHORIZATION_DUPLICATE: Duplicate authority signature from '${signer}'.`);
    seen.add(signer);
    if (raw['signatureAlgorithm'] !== 'ed25519') throw new TypeError(`VX organization ${label}[${index}].signatureAlgorithm must be ed25519.`);
    return Object.freeze({ signer, signatureAlgorithm: 'ed25519' as const, signature: signature64(raw['signature'], `${label}[${index}].signature`) });
  }));
}

function validateRevocations(value: unknown): readonly OrganizationRevocation[] {
  if (!Array.isArray(value) || value.length > 4096) throw new TypeError('VX organization bundle revocations must be an array with at most 4096 entries.');
  const seen = new Set<string>();
  const out = value.map((entry, index) => {
    const raw = record(entry, `revocations[${index}]`);
    exact(raw, new Set(['kind','signer','effectivePolicyEpoch','revokedAt','reason']), `revocations[${index}]`);
    if (typeof raw['kind'] !== 'string' || !REVOCATION_KINDS.has(raw['kind'] as OrganizationRevocationKind)) throw new TypeError(`VX organization revocations[${index}].kind is unsupported.`);
    const kind = raw['kind'] as OrganizationRevocationKind;
    const signer = safeIdentity(raw['signer'], `revocations[${index}].signer`);
    const key = `${kind}:${signer}`;
    if (seen.has(key)) throw new Error(`VX_GOVERNANCE_REVOCATION_DUPLICATE: Duplicate revocation '${key}'.`);
    seen.add(key);
    const effectivePolicyEpoch = positiveInt(raw['effectivePolicyEpoch'], `revocations[${index}].effectivePolicyEpoch`);
    const revokedAt = isoTime(raw['revokedAt'], `revocations[${index}].revokedAt`);
    const reason = raw['reason'] === undefined ? undefined : safeText(raw['reason'], `revocations[${index}].reason`, 512);
    return Object.freeze({ kind, signer, effectivePolicyEpoch, revokedAt, ...(reason ? { reason } : {}) });
  });
  return Object.freeze(out);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX organization ${label} must be an object.`);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError(`VX organization ${label} must use a plain object prototype.`);
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (descriptor.get || descriptor.set) throw new TypeError(`VX organization ${label} field '${key}' cannot be an accessor.`);
  }
  return value as Record<string, unknown>;
}
function exact(raw: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void { for (const key of Object.keys(raw)) if (!allowed.has(key)) throw new TypeError(`Unknown VX organization ${label} field '${key}'.`); }
function safeText(value: unknown, label: string, max: number): string { if (typeof value !== 'string' || !value.trim() || value.length > max || /[\0\r\n]/u.test(value)) throw new TypeError(`VX organization ${label} is invalid.`); return value; }
function safeIdentity(value: unknown, label: string): string { const text = safeText(value, label, 256); if (!IDENT.test(text)) throw new TypeError(`VX organization ${label} identity '${text}' is invalid.`); return text; }
function positiveInt(value: unknown, label: string): number { if (!Number.isSafeInteger(value) || Number(value) < 1) throw new TypeError(`VX organization ${label} must be a positive safe integer.`); return Number(value); }
function isoTime(value: unknown, label: string): string { const text = safeText(value, label, 64); const time = Date.parse(text); if (!Number.isFinite(time) || new Date(time).toISOString() !== text) throw new TypeError(`VX organization ${label} must be canonical ISO-8601 UTC time.`); return text; }
function hash(value: unknown, label: string): string { const text = safeText(value, label, 128); if (!HASH.test(text)) throw new TypeError(`VX organization ${label} must be sha256 integrity.`); return text; }
function signature64(value: unknown, label: string): string { const text = safeText(value, label, 16384); if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(text) || Buffer.from(text, 'base64').length !== 64) throw new TypeError(`VX organization ${label} is invalid.`); return text; }
function ownString(recordValue: Readonly<Record<string, string>>, key: string): string | undefined { if (!Object.prototype.hasOwnProperty.call(recordValue, key)) return undefined; const descriptor = Object.getOwnPropertyDescriptor(recordValue, key); return descriptor && !descriptor.get && !descriptor.set && typeof descriptor.value === 'string' ? descriptor.value : undefined; }
