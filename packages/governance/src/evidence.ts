import {
  ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA,
  type LoadedOrganizationPolicy,
  type OrganizationGovernanceCheck,
  type OrganizationGovernanceEvidenceBundle,
  type OrganizationBreakGlassAuthorization,
  type OrganizationTransparencyCheckpoint,
  type OrganizationTransparencyInclusionProof,
  type OrganizationTransparencyLogCheckpoint,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, organizationPolicyBundleHash, organizationTrustStoreFingerprint, sha256Integrity } from './signing.js';
import { verifyOrganizationPolicyDistribution } from './bundle.js';
import { validateOrganizationTransparencyCheckpoint, verifyOrganizationTransparencyCheckpoint } from './transparency.js';
import {
  validateOrganizationTransparencyInclusionProof,
  validateOrganizationTransparencyLogCheckpoint,
  verifyOrganizationTransparencyInclusionProof,
  verifyOrganizationTransparencyLogCheckpoint
} from './transparency-log.js';
import { validateOrganizationBreakGlassAuthorization, verifyOrganizationBreakGlassAuthorization } from './break-glass.js';

export function createOrganizationGovernanceEvidenceBundle(input: {
  loaded: LoadedOrganizationPolicy;
  checks?: readonly OrganizationGovernanceCheck[];
  warnings?: readonly string[];
  transparencyCheckpoint?: OrganizationTransparencyCheckpoint;
  transparencyLogCheckpoint?: OrganizationTransparencyLogCheckpoint;
  transparencyInclusionProof?: OrganizationTransparencyInclusionProof;
  breakGlassAuthorization?: OrganizationBreakGlassAuthorization;
  generatedAt?: string;
}): OrganizationGovernanceEvidenceBundle {
  const { loaded } = input;
  const generatedAt = canonicalTime(input.generatedAt ?? new Date().toISOString(), 'generatedAt');
  const checks = Object.freeze((input.checks ?? []).map(validateCheck));
  const warnings = Object.freeze((input.warnings ?? []).map((warning) => safeText(warning, 'warning', 4096)));
  let transparencyCheckpoint: OrganizationTransparencyCheckpoint | undefined;
  if (input.transparencyCheckpoint) {
    if (!loaded.bundle || !loaded.state) throw new Error('VX_GOVERNANCE_TRANSPARENCY_STATE_REQUIRED: Transparency-backed evidence requires distributed governance state.');
    transparencyCheckpoint = verifyOrganizationTransparencyCheckpoint(input.transparencyCheckpoint, {
      trustStore: loaded.trustStore,
      expected: {
        organization: loaded.policy.organization, policyEpoch: loaded.bundle.policyEpoch, trustEpoch: loaded.bundle.trustEpoch,
        bundleHash: organizationPolicyBundleHash(loaded.bundle), trustStoreFingerprint: loaded.trustStoreFingerprint ?? organizationTrustStoreFingerprint(loaded.trustStore),
        historySequence: loaded.state.historySequence, historyHead: loaded.state.historyHead
      }
    });
    if (Date.parse(transparencyCheckpoint.issuedAt) > Date.parse(generatedAt)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_TIME_INVALID: State/history checkpoint cannot be issued after the evidence it supports.');
  }
  let transparencyLogCheckpoint: OrganizationTransparencyLogCheckpoint | undefined;
  let transparencyInclusionProof: OrganizationTransparencyInclusionProof | undefined;
  if (input.transparencyLogCheckpoint || input.transparencyInclusionProof) {
    if (!input.transparencyLogCheckpoint || !input.transparencyInclusionProof || !loaded.bundle) {
      throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_PROOF_REQUIRED: Transparency-log evidence requires both checkpoint and inclusion proof for a distributed bundle.');
    }
    transparencyLogCheckpoint = verifyOrganizationTransparencyLogCheckpoint(input.transparencyLogCheckpoint, { trustStore: loaded.trustStore });
    if (Date.parse(transparencyLogCheckpoint.issuedAt) > Date.parse(generatedAt)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_TIME_INVALID: Transparency-log checkpoint cannot be issued after the evidence it supports.');
    transparencyInclusionProof = verifyOrganizationTransparencyInclusionProof(input.transparencyInclusionProof, transparencyLogCheckpoint.rootHash);
    const activeBundleHash = organizationPolicyBundleHash(loaded.bundle);
    if (transparencyInclusionProof.organization !== loaded.policy.organization || transparencyInclusionProof.treeSize !== transparencyLogCheckpoint.treeSize || transparencyInclusionProof.leaf.artifactKind !== 'policy-bundle' || transparencyInclusionProof.leaf.artifactDigest !== activeBundleHash) {
      throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_BUNDLE_MISMATCH: Inclusion proof does not publish the active policy bundle under the supplied checkpoint.');
    }
  }
  let breakGlassAuthorization: OrganizationBreakGlassAuthorization | undefined;
  if (input.breakGlassAuthorization) {
    if (!loaded.bundle) throw new Error('VX_GOVERNANCE_BREAK_GLASS_DISTRIBUTION_REQUIRED: Break-glass evidence requires distributed governance epochs.');
    breakGlassAuthorization = verifyOrganizationBreakGlassAuthorization(input.breakGlassAuthorization, {
      trustStore: loaded.trustStore,
      now: new Date(generatedAt),
      expected: { organization: loaded.policy.organization, policyEpoch: loaded.bundle.policyEpoch, trustEpoch: loaded.bundle.trustEpoch }
    });
  }
  const unsigned = {
    schema: ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA,
    evidenceVersion: 1 as const,
    generatedAt,
    organization: loaded.policy.organization,
    profile: loaded.policy.profile,
    policyEpoch: loaded.bundle?.policyEpoch ?? null,
    trustEpoch: loaded.bundle?.trustEpoch ?? null,
    policyFingerprint: loaded.fingerprint,
    trustStoreFingerprint: loaded.trustStoreFingerprint ?? organizationTrustStoreFingerprint(loaded.trustStore),
    bundleHash: loaded.bundle ? organizationPolicyBundleHash(loaded.bundle) : null,
    ...(loaded.distribution ? { distribution: loaded.distribution } : {}),
    ...(loaded.state ? { history: Object.freeze({ sequence: loaded.state.historySequence, head: loaded.state.historyHead }) } : {}),
    ...(transparencyCheckpoint ? { transparencyCheckpoint } : {}),
    ...(transparencyLogCheckpoint ? { transparencyLogCheckpoint } : {}),
    ...(transparencyInclusionProof ? { transparencyInclusionProof } : {}),
    ...(breakGlassAuthorization ? { breakGlassAuthorization } : {}),
    checks,
    warnings,
    digestAlgorithm: 'sha256' as const
  };
  const digest = sha256Integrity(canonicalizeGovernanceValue(unsigned));
  return Object.freeze({ ...unsigned, digest });
}

export function verifyOrganizationGovernanceEvidenceBundle(
  value: unknown,
  options: { bootstrapTrustStore?: OrganizationTrustStore; now?: Date } = {}
): OrganizationGovernanceEvidenceBundle {
  const raw = record(value, 'governance evidence');
  exact(raw, new Set(['schema','evidenceVersion','generatedAt','organization','profile','policyEpoch','trustEpoch','policyFingerprint','trustStoreFingerprint','bundleHash','distribution','history','transparencyCheckpoint','transparencyLogCheckpoint','transparencyInclusionProof','breakGlassAuthorization','checks','warnings','digestAlgorithm','digest']), 'governance evidence');
  if (raw['schema'] !== ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA || raw['evidenceVersion'] !== 1 || raw['digestAlgorithm'] !== 'sha256') throw new TypeError('VX governance evidence schema/version/digest is unsupported.');
  const generatedAt = canonicalTime(raw['generatedAt'], 'generatedAt');
  if (options.now && Date.parse(generatedAt) > options.now.getTime()) throw new Error('VX_GOVERNANCE_EVIDENCE_NOT_YET_VALID: Evidence generatedAt is in the future.');
  const evidenceTime = new Date(generatedAt);
  const organization = safeText(raw['organization'], 'organization', 256);
  if (raw['profile'] !== 'baseline' && raw['profile'] !== 'strict' && raw['profile'] !== 'locked-down') throw new TypeError('VX governance evidence profile is invalid.');
  const policyEpoch = nullablePositive(raw['policyEpoch'], 'policyEpoch');
  const trustEpoch = nullablePositive(raw['trustEpoch'], 'trustEpoch');
  const policyFingerprint = integrity(raw['policyFingerprint'], 'policyFingerprint');
  const trustStoreFingerprint = integrity(raw['trustStoreFingerprint'], 'trustStoreFingerprint');
  const bundleHash = raw['bundleHash'] === null ? null : integrity(raw['bundleHash'], 'bundleHash');
  const checks = array(raw['checks'], 'checks', 4096).map(validateCheck);
  const warnings = array(raw['warnings'], 'warnings', 4096).map((warning) => safeText(warning, 'warning', 4096));
  let history: { sequence: number; head: string | null } | undefined;
  if (raw['history'] !== undefined) {
    const h = record(raw['history'], 'evidence.history'); exact(h, new Set(['sequence','head']), 'evidence.history');
    history = { sequence: nonNegative(h['sequence'], 'history.sequence'), head: h['head'] === null ? null : integrity(h['head'], 'history.head') };
  }
  const transparencyCheckpoint = raw['transparencyCheckpoint'] === undefined ? undefined : validateOrganizationTransparencyCheckpoint(raw['transparencyCheckpoint']);
  const transparencyLogCheckpoint = raw['transparencyLogCheckpoint'] === undefined ? undefined : validateOrganizationTransparencyLogCheckpoint(raw['transparencyLogCheckpoint']);
  const transparencyInclusionProof = raw['transparencyInclusionProof'] === undefined ? undefined : validateOrganizationTransparencyInclusionProof(raw['transparencyInclusionProof']);
  const breakGlassAuthorization = raw['breakGlassAuthorization'] === undefined ? undefined : validateOrganizationBreakGlassAuthorization(raw['breakGlassAuthorization']);
  if ((transparencyLogCheckpoint === undefined) !== (transparencyInclusionProof === undefined)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_PROOF_REQUIRED: Evidence must contain both transparency log checkpoint and inclusion proof.');
  if (transparencyCheckpoint && Date.parse(transparencyCheckpoint.issuedAt) > Date.parse(generatedAt)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_TIME_INVALID: State/history checkpoint cannot be issued after the evidence it supports.');
  if (transparencyLogCheckpoint && Date.parse(transparencyLogCheckpoint.issuedAt) > Date.parse(generatedAt)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_TIME_INVALID: Transparency-log checkpoint cannot be issued after the evidence it supports.');
  const unsigned: Record<string, unknown> = {
    schema: ORGANIZATION_GOVERNANCE_EVIDENCE_SCHEMA,
    evidenceVersion: 1,
    generatedAt,
    organization,
    profile: raw['profile'],
    policyEpoch,
    trustEpoch,
    policyFingerprint,
    trustStoreFingerprint,
    bundleHash,
    ...(raw['distribution'] !== undefined ? { distribution: raw['distribution'] } : {}),
    ...(history ? { history } : {}),
    ...(transparencyCheckpoint ? { transparencyCheckpoint } : {}),
    ...(transparencyLogCheckpoint ? { transparencyLogCheckpoint } : {}),
    ...(transparencyInclusionProof ? { transparencyInclusionProof } : {}),
    ...(breakGlassAuthorization ? { breakGlassAuthorization } : {}),
    checks,
    warnings,
    digestAlgorithm: 'sha256'
  };
  const digest = integrity(raw['digest'], 'digest');
  if (sha256Integrity(canonicalizeGovernanceValue(unsigned)) !== digest) throw new Error('VX_GOVERNANCE_EVIDENCE_TAMPERED: Evidence digest verification failed.');

  if (raw['distribution'] === undefined && (transparencyLogCheckpoint || transparencyInclusionProof || breakGlassAuthorization)) {
    throw new Error('VX_GOVERNANCE_PHASE9_DISTRIBUTION_REQUIRED: Transparency-log and break-glass evidence require a verified distribution chain.');
  }

  if (raw['distribution'] !== undefined && !options.bootstrapTrustStore) {
    throw new Error('VX_GOVERNANCE_EVIDENCE_BOOTSTRAP_REQUIRED: Distributed governance evidence must be verified against the bootstrap trust store.');
  }
  if (raw['distribution'] !== undefined && options.bootstrapTrustStore) {
    const verified = verifyOrganizationPolicyDistribution(raw['distribution'], { bootstrapTrustStore: options.bootstrapTrustStore, now: evidenceTime });
    if (verified.latest.organization !== organization || verified.latest.policy.profile !== raw['profile'] || verified.latest.policyEpoch !== policyEpoch || verified.latest.trustEpoch !== trustEpoch || verified.policyFingerprint !== policyFingerprint || verified.trustStoreFingerprint !== trustStoreFingerprint || verified.bundleHash !== bundleHash) {
      throw new Error('VX_GOVERNANCE_EVIDENCE_DISTRIBUTION_MISMATCH: Evidence metadata does not match its signed distribution chain.');
    }
    if (transparencyCheckpoint) {
      verifyOrganizationTransparencyCheckpoint(transparencyCheckpoint, {
        trustStore: verified.latest.trustStore,
        expected: {
          organization, policyEpoch: verified.latest.policyEpoch, trustEpoch: verified.latest.trustEpoch,
          bundleHash: verified.bundleHash, trustStoreFingerprint: verified.trustStoreFingerprint,
          ...(history ? { historySequence: history.sequence, historyHead: history.head } : {})
        }
      });
    }
    if (transparencyLogCheckpoint && transparencyInclusionProof) {
      verifyOrganizationTransparencyLogCheckpoint(transparencyLogCheckpoint, { trustStore: verified.latest.trustStore });
      verifyOrganizationTransparencyInclusionProof(transparencyInclusionProof, transparencyLogCheckpoint.rootHash);
      if (transparencyInclusionProof.organization !== organization || transparencyInclusionProof.treeSize !== transparencyLogCheckpoint.treeSize || transparencyInclusionProof.leaf.artifactKind !== 'policy-bundle' || transparencyInclusionProof.leaf.artifactDigest !== verified.bundleHash) {
        throw new Error('VX_GOVERNANCE_TRANSPARENCY_LOG_BUNDLE_MISMATCH: Evidence inclusion proof does not publish the verified active bundle.');
      }
    }
    if (breakGlassAuthorization) {
      verifyOrganizationBreakGlassAuthorization(breakGlassAuthorization, {
        trustStore: verified.latest.trustStore,
        now: evidenceTime,
        expected: { organization, policyEpoch: verified.latest.policyEpoch, trustEpoch: verified.latest.trustEpoch }
      });
    }
  }

  return Object.freeze({
    ...(unsigned as Omit<OrganizationGovernanceEvidenceBundle, 'digest'>),
    digest
  });
}

function validateCheck(value: OrganizationGovernanceCheck | unknown): OrganizationGovernanceCheck {
  const raw = record(value, 'governance check'); exact(raw, new Set(['name','status','detail']), 'governance check');
  const name = safeText(raw['name'], 'check.name', 256);
  if (raw['status'] !== 'passed' && raw['status'] !== 'warning' && raw['status'] !== 'failed' && raw['status'] !== 'skipped') throw new TypeError(`VX governance check '${name}' has invalid status.`);
  const detail = raw['detail'] === undefined ? undefined : safeText(raw['detail'], 'check.detail', 4096);
  return Object.freeze({ name, status: raw['status'], ...(detail ? { detail } : {}) });
}
function record(value: unknown, label: string): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX ${label} must be an object.`); const p = Object.getPrototypeOf(value); if (p !== Object.prototype && p !== null) throw new TypeError(`VX ${label} must use a plain object prototype.`); return value as Record<string, unknown>; }
function exact(raw: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void { for (const key of Object.keys(raw)) if (!allowed.has(key)) throw new TypeError(`Unknown VX ${label} field '${key}'.`); }
function safeText(value: unknown, label: string, max: number): string { if (typeof value !== 'string' || !value.trim() || value.length > max || /[\0\r\n]/u.test(value)) throw new TypeError(`VX ${label} is invalid.`); return value; }
function canonicalTime(value: unknown, label: string): string { const text = safeText(value, label, 64); const time = Date.parse(text); if (!Number.isFinite(time) || new Date(time).toISOString() !== text) throw new TypeError(`VX governance ${label} must be canonical ISO-8601 UTC time.`); return text; }
function nullablePositive(value: unknown, label: string): number | null { if (value === null) return null; if (!Number.isSafeInteger(value) || Number(value) < 1) throw new TypeError(`VX governance ${label} must be null or a positive safe integer.`); return Number(value); }
function nonNegative(value: unknown, label: string): number { if (!Number.isSafeInteger(value) || Number(value) < 0) throw new TypeError(`VX governance ${label} must be a non-negative safe integer.`); return Number(value); }
function integrity(value: unknown, label: string): string { const text = safeText(value, label, 128); if (!/^sha256-[A-Za-z0-9+/]{43}=$/u.test(text)) throw new TypeError(`VX governance ${label} must be sha256 integrity.`); return text; }
function array(value: unknown, label: string, max: number): readonly unknown[] { if (!Array.isArray(value) || value.length > max) throw new TypeError(`VX governance ${label} must be an array with at most ${max} entries.`); return value; }
