import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { OrganizationTransparencyArtifactKind, OrganizationTransparencyLogEntry } from '@vx-foundation/governance';
import type * as GovernancePackage from '@vx-foundation/governance';
import { optionalPackage } from '../../optional-package.js';

const { organizationPolicyBundleHash, parseStrictGovernanceJson, sha256Integrity, validateOrganizationBreakGlassAuthorization, validateOrganizationPolicyBundle, validateOrganizationReleaseAttestation, validateOrganizationRootCeremony, validateOrganizationRecoveryCeremony, validateOrganizationTransparencyLog, validateOrganizationTrustStore, verifyOrganizationGovernanceEvidenceBundle } = await optionalPackage<typeof GovernancePackage>('@vx-foundation/governance', 'Organization governance commands');

export async function readTransparencyLogFile(path: string, allowMissing: boolean): Promise<readonly OrganizationTransparencyLogEntry[]> {
  if (!existsSync(path)) {
    if (allowMissing) return Object.freeze([]);
    throw new Error(`VX transparency log does not exist: ${path}`);
  }
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 256 * 1024 * 1024) throw new Error('VX transparency log must be a regular non-symlink file <= 256 MiB.');
  const source = await readFile(path, 'utf8');
  const entries = source.split(/\r?\n/u).filter((line)=>line.trim().length > 0).map((line)=>parseStrictGovernanceJson(line));
  return validateOrganizationTransparencyLog(entries);
}

export async function governanceTransparencyArtifactDigest(path: string, kind: OrganizationTransparencyArtifactKind, bootstrapTrustStoreFile?: string): Promise<string> {
  const details = await lstat(path);
  if (!details.isFile() || details.isSymbolicLink()) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_ARTIFACT_INVALID: '${path}' must be a regular non-symlink file.`);
  if (details.size > 256 * 1024 * 1024) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_ARTIFACT_TOO_LARGE: '${path}' exceeds 256 MiB.`);
  const value = parseStrictGovernanceJson(await readFile(path, 'utf8'));
  if (kind === 'policy-bundle') return organizationPolicyBundleHash(validateOrganizationPolicyBundle(value));
  if (kind === 'root-ceremony') return validateOrganizationRootCeremony(value).digest;
  if (kind === 'recovery-ceremony') return validateOrganizationRecoveryCeremony(value).digest;
  if (kind === 'break-glass') return validateOrganizationBreakGlassAuthorization(value).digest;
  if (kind === 'release-attestation') return validateOrganizationReleaseAttestation(value).digest;
  if (kind === 'governance-evidence') {
    let bootstrapTrustStore;
    if (bootstrapTrustStoreFile) bootstrapTrustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(await readFile(bootstrapTrustStoreFile, 'utf8')));
    return verifyOrganizationGovernanceEvidenceBundle(value, bootstrapTrustStore ? { bootstrapTrustStore } : {}).digest;
  }
  throw new Error(`VX_GOVERNANCE_TRANSPARENCY_ARTIFACT_KIND_UNSUPPORTED: Unsupported artifact kind '${kind}'.`);
}


export function positiveCliInteger(value: string, label: string): number {
  if (!/^[1-9]\d*$/u.test(value)) throw new Error(`VX ${label} must be a positive integer.`);
  const parsed = Number(value); if (!Number.isSafeInteger(parsed)) throw new Error(`VX ${label} exceeds the safe integer range.`); return parsed;
}
export function nonNegativeCliInteger(value: string, label: string): number {
  if (!/^(?:0|[1-9]\d*)$/u.test(value)) throw new Error(`VX ${label} must be a non-negative integer.`);
  const parsed = Number(value); if (!Number.isSafeInteger(parsed)) throw new Error(`VX ${label} exceeds the safe integer range.`); return parsed;
}

export async function readReleaseMetadataFile(path: string, maxBytes: number, label: string): Promise<Buffer> {
  const stat = await lstat(path);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > maxBytes) {
    throw new Error(`VX governance ${label} must be a regular non-symlink file <= ${maxBytes} bytes.`);
  }
  return readFile(path);
}

export function validateReleaseSbom(bytes: Buffer, format: 'spdx-json'|'cyclonedx-json'): void {
  const value = parseStrictGovernanceJson(bytes.toString('utf8'));
  const document = plainRecord(value, 'SBOM');
  if (format === 'spdx-json') {
    if (typeof document['spdxVersion'] !== 'string' || !/^SPDX-2\.[0-9]+$/u.test(document['spdxVersion']) || document['SPDXID'] !== 'SPDXRef-DOCUMENT') {
      throw new Error('VX_GOVERNANCE_RELEASE_SBOM_INVALID: SPDX JSON must declare SPDX-2.x and SPDXRef-DOCUMENT.');
    }
    return;
  }
  if (document['bomFormat'] !== 'CycloneDX' || typeof document['specVersion'] !== 'string' || !/^1\.[0-9]+$/u.test(document['specVersion']) || !Number.isInteger(document['version']) || Number(document['version']) < 1) {
    throw new Error('VX_GOVERNANCE_RELEASE_SBOM_INVALID: CycloneDX JSON must declare bomFormat=CycloneDX, specVersion=1.x, and a positive integer version.');
  }
}

export function validateVxReleaseProvenance(bytes: Buffer): void {
  const document = plainRecord(parseStrictGovernanceJson(bytes.toString('utf8')), 'VX release provenance');
  if (document['schema'] !== 'https://vx.veellv.tech/schemas/release-provenance/v1' || document['version'] !== 1 || typeof document['packageName'] !== 'string' || typeof document['packageVersion'] !== 'string' || typeof document['sourceRevision'] !== 'string' || !Array.isArray(document['files']) || typeof document['integrity'] !== 'string') {
    throw new Error('VX_GOVERNANCE_RELEASE_PROVENANCE_INVALID: Expected VX release provenance v1.');
  }
  for (const [index, entry] of document['files'].entries()) {
    const file = plainRecord(entry, `VX release provenance files[${index}]`);
    if (typeof file['path'] !== 'string' || file['path'].length === 0 || file['path'].startsWith('/') || file['path'].split(/[\\/]+/u).includes('..') || !Number.isSafeInteger(file['size']) || Number(file['size']) < 0 || typeof file['integrity'] !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/u.test(file['integrity'])) {
      throw new Error(`VX_GOVERNANCE_RELEASE_PROVENANCE_INVALID: Invalid provenance file entry at index ${index}.`);
    }
  }
  const expected = sha256Integrity(JSON.stringify({ packageName: document['packageName'], packageVersion: document['packageVersion'], sourceRevision: document['sourceRevision'], files: document['files'] }));
  if (document['integrity'] !== expected) throw new Error('VX_GOVERNANCE_RELEASE_PROVENANCE_TAMPERED: VX provenance integrity does not match its payload.');
}

export function plainRecord(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error(`VX_GOVERNANCE_RELEASE_METADATA_INVALID: ${label} must be a plain JSON object.`);
  }
  return value as Record<string, unknown>;
}

export async function parseReleaseSubjects(specification: string): Promise<readonly { name: string; digest: string }[]> {
  const entries = specification.split(',').map((item)=>item.trim()).filter(Boolean);
  if (entries.length === 0 || entries.length > 4096) throw new Error('VX governance release --subject must contain 1..4096 name=path entries.');
  const out: { name: string; digest: string }[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    if (separator <= 0 || separator === entry.length - 1) throw new Error(`VX governance release subject '${entry}' must use name=path.`);
    const name = entry.slice(0, separator).trim(); const path = resolve(entry.slice(separator + 1).trim());
    if (!name || name.length > 512 || /[\0\r\n]/u.test(name) || seen.has(name)) throw new Error(`VX governance release subject name '${name}' is invalid or duplicated.`);
    const stat = await lstat(path); if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`VX governance release subject '${name}' must reference a regular non-symlink file.`);
    seen.add(name); out.push({ name, digest: sha256Integrity(await readFile(path)) });
  }
  return Object.freeze(out);
}

export async function readSigningKey(keyPath: string): Promise<string> {
  const keyStat = await lstat(keyPath);
  if (keyStat.isSymbolicLink() || !keyStat.isFile() || keyStat.size > 64 * 1024) throw new Error('VX governance signing key must be a regular non-symlink file <= 64 KiB.');
  return readFile(keyPath, 'utf8');
}

export async function readSigningInputs(sourcePath: string, keyPath: string, sourceMax: number, label: string): Promise<[string, string]> {
  const [sourceStat,keyStat]=await Promise.all([lstat(sourcePath),lstat(keyPath)]);
  if(sourceStat.isSymbolicLink()||!sourceStat.isFile()||sourceStat.size>sourceMax)throw new Error(`VX ${label} must be a regular non-symlink file <= ${sourceMax} bytes.`);
  if(keyStat.isSymbolicLink()||!keyStat.isFile()||keyStat.size>64*1024)throw new Error('VX governance signing key must be a regular non-symlink file <= 64 KiB.');
  return Promise.all([readFile(sourcePath,'utf8'),readFile(keyPath,'utf8')]);
}

export async function writeSecureText(path: string, value: string): Promise<void> {
  if (existsSync(path)) {
    const current = await lstat(path);
    if (current.isSymbolicLink() || !current.isFile()) throw new Error('VX governance output must be a regular non-symlink file.');
  }
  const temporary = `${path}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`;
  try {
    await writeFile(temporary, value, {encoding:'utf8',mode:0o600,flag:'wx'});
    await rename(temporary, path);
  } finally {
    if (existsSync(temporary)) await unlink(temporary);
  }
}

export async function writeSecureJson(path: string, value: unknown): Promise<void> {
  if (existsSync(path)) {
    const current = await lstat(path);
    if (current.isSymbolicLink() || !current.isFile()) throw new Error('VX governance output must be a regular non-symlink file.');
  }
  const temporary = `${path}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`;
  try {
    await writeFile(temporary, `${JSON.stringify(value,null,2)}\n`, {encoding:'utf8',mode:0o600,flag:'wx'});
    await rename(temporary, path);
  } finally {
    if (existsSync(temporary)) await unlink(temporary);
  }
}
