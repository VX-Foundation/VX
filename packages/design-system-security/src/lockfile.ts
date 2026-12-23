import { parseStrictDesignJson } from '@vx-foundation/design-system';
import type { DesignSystemProviderConfigFormat } from '@vx-foundation/types';
import { isSha512Integrity } from './integrity.js';
import { DESIGN_SYSTEM_ATTESTATION_SCHEMA, DESIGN_SYSTEM_LOCK_SCHEMA, type DesignSystemAttestation, type DesignSystemLockEntry, type DesignSystemLockfile } from './types.js';
import { readVerifiedProjectFile, writeProjectFileAtomic } from './filesystem.js';

export const DEFAULT_DESIGN_SYSTEM_LOCKFILE = 'vx.design.lock.json';
const FORMATS = new Set(['vx-ir', 'dtcg', 'tokens-studio', 'figma-variables', 'style-dictionary']);
const PROVIDER_FORMATS = new Set(['vx-ir', 'dtcg', 'tokens-studio-legacy', 'tokens-studio-dtcg', 'figma-variables', 'style-dictionary']);
const MAX_LOCKFILE_BYTES = 2 * 1024 * 1024;
const MAX_LOCK_ENTRIES = 1024;
const ATT_FIELDS = new Set(['schema','attestationVersion','provider','designSystem','sourceIntegrity','revision','signer','signatureAlgorithm','signature']);

export function parseDesignSystemLockfile(source: string): DesignSystemLockfile {
  if (Buffer.byteLength(source, 'utf8') > MAX_LOCKFILE_BYTES) throw new Error(`VX design-system lockfile exceeds ${MAX_LOCKFILE_BYTES} bytes.`);
  const raw = parseStrictDesignJson(source);
  if (!plain(raw)) throw new TypeError('VX design-system lockfile must be a JSON object.');
  exact(raw, new Set(['schema','lockVersion','entries']), 'lockfile');
  if (raw['schema'] !== DESIGN_SYSTEM_LOCK_SCHEMA || raw['lockVersion'] !== 1 || !plain(raw['entries'])) throw new TypeError('VX design-system lockfile schema/version is unsupported.');
  if (Object.keys(raw['entries']).length > MAX_LOCK_ENTRIES) throw new Error(`VX design-system lockfile exceeds ${MAX_LOCK_ENTRIES} entries.`);
  const entries: Record<string, DesignSystemLockEntry> = Object.create(null) as Record<string, DesignSystemLockEntry>;
  for (const [name, value] of Object.entries(raw['entries'])) {
    if (!safeIdentity(name) || !plain(value)) throw new TypeError(`VX design-system lock entry '${name}' is invalid.`);
    exact(value, new Set(['path','configuredFormat','attestation']), `lock entry '${name}'`);
    const path = safePath(value['path']);
    const configuredFormat = value['configuredFormat'];
    if (typeof configuredFormat !== 'string' || !FORMATS.has(configuredFormat)) throw new TypeError(`VX design-system lock entry '${name}' has an unsupported configuredFormat.`);
    const attestation = parseAttestation(value['attestation'], name);
    if (attestation.designSystem.name !== name) throw new Error(`VX design-system lock key '${name}' does not match attested identity '${attestation.designSystem.name}'.`);
    entries[name] = Object.freeze({ path, configuredFormat: configuredFormat as DesignSystemProviderConfigFormat, attestation });
  }
  return Object.freeze({ schema: DESIGN_SYSTEM_LOCK_SCHEMA, lockVersion: 1 as const, entries: Object.freeze(entries) });
}

export function readDesignSystemLockfile(root: string, relative = DEFAULT_DESIGN_SYSTEM_LOCKFILE): DesignSystemLockfile | undefined {
  const safe = safePath(relative);
  const result = readVerifiedProjectFile(root, safe, MAX_LOCKFILE_BYTES, 'VX design-system lockfile', false);
  return result ? parseDesignSystemLockfile(result.source) : undefined;
}

export function writeDesignSystemLockfile(root: string, lockfile: DesignSystemLockfile, relative = DEFAULT_DESIGN_SYSTEM_LOCKFILE): string {
  const safe = safePath(relative);
  const serialized = `${JSON.stringify(lockfile, null, 2)}\n`;
  return writeProjectFileAtomic(root, safe, serialized, MAX_LOCKFILE_BYTES, 'VX design-system lockfile');
}

export function createDesignSystemLockfile(entries: readonly DesignSystemLockEntry[]): DesignSystemLockfile {
  const record: Record<string, DesignSystemLockEntry> = Object.create(null) as Record<string, DesignSystemLockEntry>;
  for (const entry of entries) {
    const name = entry.attestation.designSystem.name;
    if (record[name]) throw new Error(`Duplicate design-system lock identity '${name}'.`);
    record[name] = Object.freeze({ ...entry });
  }
  return Object.freeze({ schema: DESIGN_SYSTEM_LOCK_SCHEMA, lockVersion: 1 as const, entries: Object.freeze(record) });
}

function parseAttestation(value: unknown, label: string): DesignSystemAttestation {
  if (!plain(value)) throw new TypeError(`VX design-system attestation '${label}' must be an object.`);
  exact(value, ATT_FIELDS, `attestation '${label}'`);
  if (value['schema'] !== DESIGN_SYSTEM_ATTESTATION_SCHEMA || value['attestationVersion'] !== 1) throw new TypeError(`VX design-system attestation '${label}' schema/version is unsupported.`);
  const provider = value['provider'], system = value['designSystem'];
  if (!plain(provider) || !plain(system)) throw new TypeError(`VX design-system attestation '${label}' has invalid identity metadata.`);
  exact(provider, new Set(['id','format','source','pipelineVersion']), `attestation provider '${label}'`); exact(system, new Set(['name','version']), `attestation designSystem '${label}'`);
  if (typeof provider['id'] !== 'string' || !provider['id'] || typeof provider['format'] !== 'string' || !PROVIDER_FORMATS.has(provider['format']) || typeof provider['source'] !== 'string' || provider['pipelineVersion'] !== 1) throw new TypeError(`VX design-system attestation '${label}' provider is invalid.`);
  if (!safeIdentity(system['name']) || typeof system['version'] !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/u.test(system['version'])) throw new TypeError(`VX design-system attestation '${label}' design-system identity is invalid.`);
  if (typeof value['sourceIntegrity'] !== 'string' || !isSha512Integrity(value['sourceIntegrity']) || typeof value['revision'] !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/u.test(value['revision'])) throw new TypeError(`VX design-system attestation '${label}' integrity metadata is invalid.`);
  const hasSignature = value['signer'] !== undefined || value['signatureAlgorithm'] !== undefined || value['signature'] !== undefined;
  if (hasSignature && (typeof value['signer'] !== 'string' || value['signatureAlgorithm'] !== 'ed25519' || typeof value['signature'] !== 'string' || value['signature'].length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value['signature']))) throw new TypeError(`VX design-system attestation '${label}' signature metadata is incomplete.`);
  return Object.freeze({ schema: DESIGN_SYSTEM_ATTESTATION_SCHEMA, attestationVersion: 1 as const, provider: Object.freeze({ id: provider['id'], format: provider['format'] as never, source: safePath(provider['source']), pipelineVersion: 1 as const }), designSystem: Object.freeze({ name: system['name'], version: system['version'] }), sourceIntegrity: value['sourceIntegrity'], revision: value['revision'], ...(hasSignature ? { signer: value['signer'] as string, signatureAlgorithm: 'ed25519' as const, signature: value['signature'] as string } : {}) });
}

function safePath(value: unknown): string { if (typeof value !== 'string' || !value || value.length > 4096 || value.startsWith('/') || value.includes('\\') || value.split('/').includes('..') || /[\0\r\n]/u.test(value)) throw new TypeError('VX design-system lock path must be a safe project-relative path.'); return value; }
function plain(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const p = Object.getPrototypeOf(value); return (p === Object.prototype || p === null) && Object.values(Object.getOwnPropertyDescriptors(value)).every((d) => !d.get && !d.set); }
function exact(value: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void { for (const key of Object.keys(value)) if (!allowed.has(key)) throw new TypeError(`Unknown field '${key}' in VX design-system ${label}.`); }
function safeIdentity(value: unknown): value is string { return typeof value === 'string' && /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u.test(value); }
