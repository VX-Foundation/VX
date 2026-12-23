import type { DesignSystemSecurityConfig, DesignSystemSourceKind } from '@vx-foundation/types';
import { createDesignSystemAttestation, verifyDesignSystemAttestation } from './attestation.js';
import { DEFAULT_DESIGN_SYSTEM_LOCKFILE, readDesignSystemLockfile } from './lockfile.js';
import type { DesignSystemAttestation, DesignSystemLockfile, DesignSystemSupplyChainInput, DesignSystemSupplyChainVerification, SignedDesignSystemAttestation } from './types.js';

const POLICY_FIELDS = new Set(['lockfile','requireLockfile','frozenLockfile','requireSignatures','managedSigningRequired','requireAssetIntegrity','publicKeys','allowedSigners','allowedSourceKinds','deniedSourceKinds','allowedFormats','deniedFormats','allowedDesignSystems','deniedDesignSystems','approvalMode','approvals','cacheImports','remote']);
const FORMATS = new Set(['vx-ir','dtcg','tokens-studio','figma-variables', 'style-dictionary']);
const SOURCE_KINDS = new Set<DesignSystemSourceKind>(['inline','file','remote','plugin']);

export function validateDesignSystemSecurityConfig(input: DesignSystemSecurityConfig): DesignSystemSecurityConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('VX designSystemSecurity must be a plain object.');
  const p = Object.getPrototypeOf(input); if (p !== Object.prototype && p !== null) throw new TypeError('VX designSystemSecurity must use a plain object prototype.');
  for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(input)) as [string, PropertyDescriptor][]) { if (d.get || d.set) throw new TypeError(`VX designSystemSecurity field '${key}' cannot be an accessor.`); if (!POLICY_FIELDS.has(key)) throw new TypeError(`Unknown VX designSystemSecurity field '${key}'.`); }
  if (input.lockfile !== undefined) safePath(input.lockfile);
  for (const field of ['requireLockfile','frozenLockfile','requireSignatures','managedSigningRequired','requireAssetIntegrity','cacheImports'] as const) if (input[field] !== undefined && typeof input[field] !== 'boolean') throw new TypeError(`VX designSystemSecurity.${field} must be boolean.`);
  if (input.publicKeys !== undefined) validateStringRecord(input.publicKeys, 'publicKeys');
  if (input.allowedSigners !== undefined) validateStringArray(input.allowedSigners, 'allowedSigners');
  if (input.allowedSourceKinds !== undefined) { validateStringArray(input.allowedSourceKinds, 'allowedSourceKinds'); for (const kind of input.allowedSourceKinds) if (!SOURCE_KINDS.has(kind)) throw new TypeError(`VX designSystemSecurity.allowedSourceKinds contains unsupported source kind '${kind}'.`); }
  if (input.deniedSourceKinds !== undefined) { validateStringArray(input.deniedSourceKinds, 'deniedSourceKinds'); for (const kind of input.deniedSourceKinds) if (!SOURCE_KINDS.has(kind)) throw new TypeError(`VX designSystemSecurity.deniedSourceKinds contains unsupported source kind '${kind}'.`); }
  if (input.allowedSourceKinds && input.deniedSourceKinds) { const denied=new Set(input.deniedSourceKinds); const overlap=input.allowedSourceKinds.find((kind)=>denied.has(kind)); if(overlap) throw new Error(`VX designSystemSecurity source kind '${overlap}' is both allowed and denied.`); }
  if (input.allowedDesignSystems !== undefined) validateStringArray(input.allowedDesignSystems, 'allowedDesignSystems');
  if (input.deniedDesignSystems !== undefined) validateStringArray(input.deniedDesignSystems, 'deniedDesignSystems');
  if (input.approvalMode !== undefined && input.approvalMode !== 'all' && input.approvalMode !== 'remote') throw new TypeError('VX designSystemSecurity.approvalMode must be all or remote.');
  if (input.approvals !== undefined) validateApprovals(input.approvals);
  if (input.allowedFormats !== undefined) { validateStringArray(input.allowedFormats, 'allowedFormats'); for (const format of input.allowedFormats) if (!FORMATS.has(format)) throw new TypeError(`VX designSystemSecurity.allowedFormats contains unsupported format '${format}'.`); }
  if (input.deniedFormats !== undefined) { validateStringArray(input.deniedFormats, 'deniedFormats'); for (const format of input.deniedFormats) if (!FORMATS.has(format)) throw new TypeError(`VX designSystemSecurity.deniedFormats contains unsupported format '${format}'.`); }
  if (input.remote !== undefined) validateRemotePolicyShape(input.remote);
  return input;
}


export function preflightDesignSystemSupplyChain(input: { configuredFormat?: string; name: string; sourceKind?: DesignSystemSourceKind; policy?: DesignSystemSecurityConfig }): void {
  if (!input.policy) return;
  const policy = validateDesignSystemSecurityConfig(input.policy);
  const sourceKind = input.sourceKind ?? 'file';
  if (policy.deniedSourceKinds?.includes(sourceKind)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_SOURCE_DENIED: Design-system source kind '${sourceKind}' is explicitly denied by organization policy.`);
  if (policy.allowedSourceKinds && !policy.allowedSourceKinds.includes(sourceKind)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_SOURCE_DENIED: Design-system source kind '${sourceKind}' is not allowed by organization policy.`);
  if (input.configuredFormat !== undefined) {
    if (policy.deniedFormats?.includes(input.configuredFormat as never)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_FORMAT_DENIED: Provider format '${input.configuredFormat}' is explicitly denied by organization policy.`);
    if (policy.allowedFormats && !policy.allowedFormats.includes(input.configuredFormat as never)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_FORMAT_DENIED: Provider format '${input.configuredFormat}' is not allowed by organization policy.`);
  }
  if (policy.deniedDesignSystems?.includes(input.name)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_IDENTITY_DENIED: Design system '${input.name}' is explicitly denied by organization policy.`);
  if (policy.allowedDesignSystems && !policy.allowedDesignSystems.includes(input.name)) throw new Error(`VX_DESIGN_SUPPLY_CHAIN_IDENTITY_DENIED: Design system '${input.name}' is not allowed by organization policy.`);
}

export function verifyDesignSystemSupplyChain(input: DesignSystemSupplyChainInput): DesignSystemSupplyChainVerification {
  const attestation = createDesignSystemAttestation({ sourcePath: input.sourcePath, source: input.source, result: input.result });
  if (!input.policy) return Object.freeze({ attestation, locked: false, signed: false });
  const policy = validateDesignSystemSecurityConfig(input.policy);
  const sourceKind = input.sourceKind ?? (input.remote === true ? 'remote' : 'file');
  verifyPreLockPolicy(input, policy, sourceKind, attestation);
  const requiresLock = policy.requireLockfile === true || policy.frozenLockfile === true || policy.requireSignatures === true;
  const usesLock = requiresLock || policy.lockfile !== undefined;
  const lockfile = usesLock ? readDesignSystemLockfile(input.root, policy.lockfile ?? DEFAULT_DESIGN_SYSTEM_LOCKFILE) : undefined;
  if (!lockfile) { if (requiresLock) throw new Error('VX_DESIGN_LOCK_REQUIRED: Design-system security policy requires a lockfile.'); return Object.freeze({ attestation, locked: false, signed: false }); }
  return verifyAgainstLockfile(input, policy, attestation, lockfile, requiresLock);
}

/** Verifies a newly minted lockfile entirely in memory before it is committed to disk. */
export function verifyDesignSystemLockCandidate(input: DesignSystemSupplyChainInput & { candidateLockfile: DesignSystemLockfile }): DesignSystemSupplyChainVerification {
  const attestation = createDesignSystemAttestation({ sourcePath: input.sourcePath, source: input.source, result: input.result });
  const policy = validateDesignSystemSecurityConfig(input.policy ?? {});
  const sourceKind = input.sourceKind ?? (input.remote === true ? 'remote' : 'file');
  verifyPreLockPolicy(input, policy, sourceKind, attestation);
  return verifyAgainstLockfile(input, policy, attestation, input.candidateLockfile, true);
}

function verifyPreLockPolicy(input:DesignSystemSupplyChainInput, policy:DesignSystemSecurityConfig, sourceKind:DesignSystemSourceKind, attestation:DesignSystemAttestation):void {
  preflightDesignSystemSupplyChain({ configuredFormat: input.configuredFormat, name: input.result.system.name, sourceKind, policy });
  const approvalRequired = policy.approvalMode === 'all' || (policy.approvalMode === 'remote' && sourceKind === 'remote');
  if (approvalRequired) verifyApproval(policy, attestation);
}

function verifyAgainstLockfile(input:DesignSystemSupplyChainInput, policy:DesignSystemSecurityConfig, attestation:DesignSystemAttestation, lockfile:DesignSystemLockfile, requireEntry:boolean):DesignSystemSupplyChainVerification {
  const entry = lockfile.entries[input.result.system.name];
  if (!entry) { if (requireEntry || policy.frozenLockfile || policy.requireLockfile) throw new Error(`VX_DESIGN_LOCK_MISSING: Lockfile has no entry for '${input.result.system.name}'.`); return Object.freeze({ attestation, locked: false, signed: false }); }
  assertLockMatches(entry.attestation, attestation, entry.path, input.sourcePath, entry.configuredFormat, input.configuredFormat);
  const lockedAttestation = entry.attestation;
  const signed = isSigned(lockedAttestation);
  if (policy.requireSignatures && !signed) throw new Error(`VX_DESIGN_SIGNATURE_REQUIRED: '${input.result.system.name}' lock entry is unsigned.`);
  let signer: string | undefined;
  if (signed) {
    signer = lockedAttestation.signer;
    if (policy.allowedSigners && !policy.allowedSigners.includes(signer)) throw new Error(`VX_DESIGN_SIGNER_DENIED: Signer '${signer}' is not allowed by policy.`);
    const key = ownString(policy.publicKeys, signer);
    if (!key) throw new Error(`VX_DESIGN_TRUST_ROOT_MISSING: No public key is configured for signer '${signer}'.`);
    if (!verifyDesignSystemAttestation(lockedAttestation, key)) throw new Error(`VX_DESIGN_SIGNATURE_INVALID: Signature verification failed for '${input.result.system.name}'.`);
  }
  return Object.freeze({ attestation, locked: true, signed, ...(signer ? { signer } : {}) });
}

function assertLockMatches(locked: DesignSystemAttestation, actual: DesignSystemAttestation, lockedPath: string, actualPath: string, lockedFormat: string, actualFormat: string): void {
  const mismatch = lockedPath !== actualPath || lockedFormat !== actualFormat || locked.provider.id !== actual.provider.id || locked.provider.format !== actual.provider.format || locked.provider.source !== actual.provider.source || locked.provider.pipelineVersion !== actual.provider.pipelineVersion || locked.designSystem.name !== actual.designSystem.name || locked.designSystem.version !== actual.designSystem.version || locked.sourceIntegrity !== actual.sourceIntegrity || locked.revision !== actual.revision;
  if (mismatch) throw new Error(`VX_DESIGN_LOCK_MISMATCH: Design-system source, identity, provider, or semantic revision differs from the exact lockfile entry for '${actual.designSystem.name}'.`);
}
function isSigned(value: DesignSystemAttestation): value is SignedDesignSystemAttestation { return 'signature' in value && typeof value.signature === 'string'; }
function validateStringArray(value: readonly string[], label: string): void { if (!Array.isArray(value) || value.length > 1024 || value.some((v) => typeof v !== 'string' || !v || v.length > 4096 || /[\0\r\n]/u.test(v))) throw new TypeError(`VX designSystemSecurity.${label} must be an array of safe strings.`); }
function validateStringRecord(value: Readonly<Record<string,string>>, label: string): void { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX designSystemSecurity.${label} must be an object.`); const p = Object.getPrototypeOf(value); if (p !== Object.prototype && p !== null) throw new TypeError(`VX designSystemSecurity.${label} must use a plain object prototype.`); const entries = Object.entries(Object.getOwnPropertyDescriptors(value)) as [string, PropertyDescriptor][]; if (entries.length > 64) throw new TypeError(`VX designSystemSecurity.${label} exceeds 64 trust roots.`); for (const [k,d] of entries) { if (d.get || d.set || typeof d.value !== 'string' || d.value.length > 65536 || !k || k.length > 256 || !d.value.trim()) throw new TypeError(`VX designSystemSecurity.${label} contains an invalid entry.`); } }
function ownString(record: Readonly<Record<string,string>> | undefined, key: string): string | undefined { if (!record || !Object.prototype.hasOwnProperty.call(record, key)) return undefined; const descriptor = Object.getOwnPropertyDescriptor(record, key); return descriptor && !descriptor.get && !descriptor.set && typeof descriptor.value === 'string' ? descriptor.value : undefined; }
function safePath(value: string): void { if (!value || value.length > 4096 || value.startsWith('/') || value.includes('\\') || value.split('/').includes('..') || /[\0\r\n]/u.test(value)) throw new TypeError('VX designSystemSecurity.lockfile must be a safe project-relative path.'); }

function validateRemotePolicyShape(value: NonNullable<DesignSystemSecurityConfig['remote']>): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX designSystemSecurity.remote must be a plain object.');
  const p=Object.getPrototypeOf(value); if(p!==Object.prototype&&p!==null) throw new TypeError('VX designSystemSecurity.remote must use a plain object prototype.');
  const allowed=new Set(['enabled','allowedHosts','deniedHosts','allowPrivateNetwork','maxBytes','timeoutMs','cache','offline']);
  for(const [key,d] of Object.entries(Object.getOwnPropertyDescriptors(value)) as [string,PropertyDescriptor][]) { if(d.get||d.set) throw new TypeError(`VX designSystemSecurity.remote field '${key}' cannot be an accessor.`); if(!allowed.has(key)) throw new TypeError(`Unknown VX designSystemSecurity.remote field '${key}'.`); }
  for(const key of ['enabled','allowPrivateNetwork','cache','offline'] as const) if(value[key]!==undefined&&typeof value[key]!=='boolean') throw new TypeError(`VX designSystemSecurity.remote.${key} must be boolean.`);
  if(value.allowedHosts!==undefined) { validateStringArray(value.allowedHosts,'remote.allowedHosts'); if(value.allowedHosts.length===0||value.allowedHosts.length>64) throw new TypeError('VX designSystemSecurity.remote.allowedHosts must contain 1..64 exact hosts.'); }
  if(value.deniedHosts!==undefined) { validateStringArray(value.deniedHosts,'remote.deniedHosts'); if(value.deniedHosts.length>64) throw new TypeError('VX designSystemSecurity.remote.deniedHosts exceeds 64 exact hosts.'); }
  if(value.maxBytes!==undefined&&(!Number.isSafeInteger(value.maxBytes)||value.maxBytes<1024||value.maxBytes>16*1024*1024)) throw new TypeError('VX designSystemSecurity.remote.maxBytes must be between 1024 and 16777216.');
  if(value.timeoutMs!==undefined&&(!Number.isSafeInteger(value.timeoutMs)||value.timeoutMs<250||value.timeoutMs>30000)) throw new TypeError('VX designSystemSecurity.remote.timeoutMs must be between 250 and 30000.');
}


function validateApprovals(value: NonNullable<DesignSystemSecurityConfig['approvals']>): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX designSystemSecurity.approvals must be an object.');
  const p=Object.getPrototypeOf(value); if(p!==Object.prototype&&p!==null) throw new TypeError('VX designSystemSecurity.approvals must use a plain object prototype.');
  const entries=Object.entries(Object.getOwnPropertyDescriptors(value)) as [string,PropertyDescriptor][]; if(entries.length>2048) throw new Error('VX designSystemSecurity.approvals exceeds 2048 entries.');
  for(const [name,d] of entries){ if(d.get||d.set||!d.value||typeof d.value!=='object'||Array.isArray(d.value)) throw new TypeError(`VX designSystemSecurity approval '${name}' is invalid.`); const a=d.value as Record<string,unknown>; for(const key of Object.keys(a)) if(!['version','revision','sourceIntegrity'].includes(key)) throw new TypeError(`Unknown VX designSystemSecurity approval field '${key}'.`); if(a['version']!==undefined&&(typeof a['version']!=='string'||!/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$/u.test(a['version']))) throw new TypeError(`VX designSystemSecurity approval '${name}' has invalid version.`); for(const key of ['revision','sourceIntegrity'] as const) if(a[key]!==undefined&&(typeof a[key]!=='string'||!/^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}$/u.test(a[key] as string))) throw new TypeError(`VX designSystemSecurity approval '${name}' has invalid ${key}.`); }
}
function verifyApproval(policy: DesignSystemSecurityConfig, attestation: DesignSystemAttestation): void {
  const name=attestation.designSystem.name; const approval=policy.approvals&&Object.prototype.hasOwnProperty.call(policy.approvals,name)?policy.approvals[name]:undefined;
  if(!approval) throw new Error(`VX_DESIGN_APPROVAL_REQUIRED: Design system '${name}' requires an organization approval.`);
  if(approval.version&&approval.version!==attestation.designSystem.version) throw new Error(`VX_DESIGN_APPROVAL_VERSION_MISMATCH: Design system '${name}' version is not approved.`);
  if(approval.revision&&approval.revision!==attestation.revision) throw new Error(`VX_DESIGN_APPROVAL_REVISION_MISMATCH: Design system '${name}' semantic revision is not approved.`);
  if(approval.sourceIntegrity&&approval.sourceIntegrity!==attestation.sourceIntegrity) throw new Error(`VX_DESIGN_APPROVAL_INTEGRITY_MISMATCH: Design system '${name}' source integrity is not approved.`);
}
