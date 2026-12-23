import type {
  PluginCapability,
  PluginExecutionMode,
  PluginSourceKind,
  PluginGrantConfig,
  PluginManifest,
  PluginPermission,
  PluginPolicyConfig
} from '@vx-foundation/types';
import { validatePluginVersionRange } from './version-range.js';

export const KNOWN_PLUGIN_CAPABILITIES: readonly PluginCapability[] = Object.freeze([
  'config', 'view-transform', 'route-middleware', 'build', 'emit-file', 'adapter', 'design-system-provider', 'document-metadata', 'service-worker'
]);
export const KNOWN_PLUGIN_PERMISSIONS: readonly PluginPermission[] = Object.freeze(['read-project', 'write-output']);
export const PRIVILEGED_PLUGIN_CAPABILITIES: ReadonlySet<PluginCapability> = new Set(['view-transform', 'route-middleware', 'adapter']);

const CAPABILITIES = new Set<string>(KNOWN_PLUGIN_CAPABILITIES);
const PERMISSIONS = new Set<string>(KNOWN_PLUGIN_PERMISSIONS);
const INTEGRITY = /^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}$/;
const PLUGIN_NAME = /^(?:@[a-z0-9._-]+\/[a-z0-9._-]+|[a-z0-9][a-z0-9._-]*)(?:\/[A-Za-z0-9._-]+)*$/;

export interface PluginSourceIdentity {
  moduleSpecifier: string;
  sourceIntegrity?: string;
  packageName?: string;
  packageVersion?: string;
  local: boolean;
  sourceKind: PluginSourceKind;
  detachedManifest: boolean;
}

export interface ResolvedPluginGrant {
  name: string;
  execution: PluginExecutionMode;
  capabilities: readonly PluginCapability[];
  permissions: readonly PluginPermission[];
  projectRead: readonly string[];
  outputWrite: readonly string[];
  integrity?: string;
  signer?: string;
  source?: string;
}

export function validatePluginManifest(manifest: PluginManifest): void {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new TypeError('VX plugin manifest must be an object.');
  assertAllowedKeys(manifest as unknown as Record<string, unknown>, new Set(['manifestVersion','name','version','apiVersion','framework','requires','capabilities','permissions','deterministic','timeoutMs','cacheVersion','integrity','signatureAlgorithm','signature','signer']), 'plugin manifest');
  if (manifest.manifestVersion !== 1) throw new Error(`Plugin '${String(manifest.name ?? '<unknown>')}' uses unsupported manifest version '${String(manifest.manifestVersion)}'.`);
  if (manifest.apiVersion !== '1') throw new Error(`Plugin '${manifest.name}' uses unsupported API version '${String(manifest.apiVersion)}'.`);
  if (typeof manifest.name !== 'string' || !PLUGIN_NAME.test(manifest.name)) throw new Error(`Invalid plugin name '${String(manifest.name)}'.`);
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw new Error(`Plugin '${manifest.name}' has invalid version '${String(manifest.version)}'.`);
  validatePluginVersionRange(manifest.framework, `Plugin '${manifest.name}' framework range`);
  validatePluginRequirements(manifest.name, manifest.requires);
  validateDeclaredList(manifest.name, 'capabilities', manifest.capabilities, CAPABILITIES);
  validateDeclaredList(manifest.name, 'permissions', manifest.permissions, PERMISSIONS);
  if (typeof manifest.deterministic !== 'boolean') throw new Error(`Plugin '${manifest.name}' must declare deterministic as a boolean.`);
  if (manifest.timeoutMs !== undefined && (!Number.isSafeInteger(manifest.timeoutMs) || manifest.timeoutMs < 1 || manifest.timeoutMs > 120_000)) throw new Error(`Plugin '${manifest.name}' has invalid timeoutMs.`);
  if (manifest.integrity !== undefined && (typeof manifest.integrity !== 'string' || !INTEGRITY.test(manifest.integrity))) throw new Error(`Plugin '${manifest.name}' has invalid source integrity.`);
  if (manifest.cacheVersion !== undefined && (typeof manifest.cacheVersion !== 'string' || !manifest.cacheVersion.trim() || manifest.cacheVersion.length > 128 || /[\0\r\n]/.test(manifest.cacheVersion))) throw new Error(`Plugin '${manifest.name}' has invalid cacheVersion.`);
  const hasSigningMetadata = manifest.signature !== undefined || manifest.signer !== undefined || manifest.signatureAlgorithm !== undefined;
  if (hasSigningMetadata && (!manifest.signature || !manifest.signer || !manifest.integrity || (manifest.signatureAlgorithm ?? 'ed25519') !== 'ed25519')) throw new Error(`Plugin '${manifest.name}' has incomplete signature metadata.`);
  if (manifest.signatureAlgorithm !== undefined && manifest.signatureAlgorithm !== 'ed25519') throw new Error(`Plugin '${manifest.name}' uses unsupported signature algorithm '${String(manifest.signatureAlgorithm)}'.`);
  if (manifest.signer !== undefined && (typeof manifest.signer !== 'string' || !manifest.signer.trim() || manifest.signer.length > 256 || /[\0\r\n]/.test(manifest.signer))) throw new Error(`Plugin '${manifest.name}' has invalid signer identity.`);
  if (manifest.signature !== undefined && (typeof manifest.signature !== 'string' || manifest.signature.length > 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(manifest.signature))) throw new Error(`Plugin '${manifest.name}' has invalid signature encoding.`);
}

export function resolvePluginGrant(
  policy: PluginPolicyConfig,
  manifest: PluginManifest,
  source: PluginSourceIdentity | undefined,
  execution: PluginExecutionMode
): ResolvedPluginGrant {
  if (policy.deniedPlugins?.includes(manifest.name)) throw new Error(`VX_PLUGIN_ORGANIZATION_DENIED: Plugin '${manifest.name}' is explicitly denied by policy.`);
  if (policy.allowedPlugins && !policy.allowedPlugins.includes(manifest.name)) throw new Error(`VX_PLUGIN_ORGANIZATION_NOT_ALLOWED: Plugin '${manifest.name}' is outside the organization allowlist.`);
  if (execution === 'trusted' && policy.allowTrustedPlugins === false) throw new Error(`VX_PLUGIN_TRUSTED_EXECUTION_DENIED: Trusted execution for '${manifest.name}' is disabled by policy.`);
  const raw = policy.grants && Object.prototype.hasOwnProperty.call(policy.grants, manifest.name) ? policy.grants[manifest.name] : undefined;
  if (!raw) throw new Error(`VX_PLUGIN_GRANT_REQUIRED: Plugin '${manifest.name}' has no explicit security grant.`);
  validateGrant(manifest.name, raw);

  const grant: ResolvedPluginGrant = Object.freeze({
    name: manifest.name,
    execution: raw.execution ?? 'sandboxed',
    capabilities: Object.freeze([...raw.capabilities]),
    permissions: Object.freeze([...(raw.permissions ?? [])]),
    projectRead: Object.freeze([...(raw.projectRead ?? [])]),
    outputWrite: Object.freeze([...(raw.outputWrite ?? [])]),
    ...(raw.integrity ? { integrity: raw.integrity } : {}),
    ...(raw.signer ? { signer: raw.signer } : {}),
    ...(raw.source ? { source: raw.source } : {})
  });

  if (grant.execution !== execution) throw new Error(`VX_PLUGIN_EXECUTION_DENIED: Plugin '${manifest.name}' is granted '${grant.execution}' execution but attempted '${execution}'.`);
  assertExactSet(manifest.name, 'capabilities', manifest.capabilities, grant.capabilities);
  assertExactSet(manifest.name, 'permissions', manifest.permissions, grant.permissions);

  if (policy.allowedCapabilities) assertSubset(manifest.name, 'capability', manifest.capabilities, new Set(policy.allowedCapabilities));
  if (policy.allowedPermissions) assertSubset(manifest.name, 'permission', manifest.permissions, new Set(policy.allowedPermissions));

  if (execution === 'sandboxed') {
    for (const capability of manifest.capabilities) {
      if (PRIVILEGED_PLUGIN_CAPABILITIES.has(capability)) {
        throw new Error(`VX_PLUGIN_PRIVILEGED_CAPABILITY: Sandboxed plugin '${manifest.name}' cannot use privileged capability '${capability}'.`);
      }
    }
  }

  if (manifest.permissions.includes('read-project') && grant.projectRead.length === 0) throw new Error(`VX_PLUGIN_READ_SCOPE_REQUIRED: Plugin '${manifest.name}' requires explicit projectRead scopes.`);
  if (!manifest.permissions.includes('read-project') && grant.projectRead.length > 0) throw new Error(`Plugin '${manifest.name}' grants projectRead scopes without declaring read-project permission.`);
  if (manifest.permissions.includes('write-output') && grant.outputWrite.length === 0) throw new Error(`VX_PLUGIN_WRITE_SCOPE_REQUIRED: Plugin '${manifest.name}' requires explicit outputWrite scopes.`);
  if (!manifest.permissions.includes('write-output') && grant.outputWrite.length > 0) throw new Error(`Plugin '${manifest.name}' grants outputWrite scopes without declaring write-output permission.`);

  if (source) {
    if (!source.local && manifest.name !== source.moduleSpecifier) {
      throw new Error(`VX_PLUGIN_IDENTITY_MISMATCH: Plugin source '${source.moduleSpecifier}' attempted to claim identity '${manifest.name}'.`);
    }
    if ((source.sourceKind === 'package' || source.sourceKind === 'workspace') && source.packageVersion && manifest.version !== source.packageVersion) {
      throw new Error(`VX_PLUGIN_PACKAGE_VERSION_MISMATCH: Plugin '${manifest.name}' manifest version '${manifest.version}' does not match package version '${source.packageVersion}'.`);
    }
    if (source.sourceKind === 'local' || source.sourceKind === 'workspace') {
      if (!grant.source || grant.source !== source.moduleSpecifier) throw new Error(`VX_PLUGIN_SOURCE_PIN_REQUIRED: ${source.sourceKind === 'local' ? 'Local' : 'Workspace'} plugin '${manifest.name}' must pin source '${source.moduleSpecifier}' in its grant.`);
    } else if (grant.source && grant.source !== source.moduleSpecifier) {
      throw new Error(`VX_PLUGIN_SOURCE_MISMATCH: Plugin '${manifest.name}' is loaded from '${source.moduleSpecifier}', not granted source '${grant.source}'.`);
    }
    if (grant.integrity && (!source.sourceIntegrity || !constantStringEqual(grant.integrity, source.sourceIntegrity))) {
      throw new Error(`VX_PLUGIN_INTEGRITY_PIN_MISMATCH: Plugin '${manifest.name}' source does not match its granted integrity pin.`);
    }
  } else if (grant.integrity) {
    throw new Error(`VX_PLUGIN_INTEGRITY_UNVERIFIABLE: Trusted plugin '${manifest.name}' cannot satisfy a source integrity pin without isolated source metadata.`);
  }

  if (grant.signer && manifest.signer !== grant.signer) throw new Error(`VX_PLUGIN_SIGNER_MISMATCH: Plugin '${manifest.name}' is not signed by granted signer '${grant.signer}'.`);
  if (policy.requireIntegrityPins && !grant.integrity) throw new Error(`VX_PLUGIN_INTEGRITY_PIN_REQUIRED: Plugin '${manifest.name}' requires an exact integrity pin by policy.`);
  if (policy.allowedSigners && (!manifest.signer || !policy.allowedSigners.includes(manifest.signer))) throw new Error(`VX_PLUGIN_SIGNER_DENIED: Plugin '${manifest.name}' signer '${manifest.signer ?? '<unsigned>'}' is outside the signer allowlist.`);
  if (policy.requireSignatures && (!manifest.signature || !manifest.signer || !manifest.integrity)) throw new Error(`Plugin '${manifest.name}' must be signed and include source integrity.`);
  const approvalRequired = policy.approvalMode === 'all' || (policy.approvalMode === 'trusted' && execution === 'trusted');
  if (approvalRequired) {
    const approval = policy.approvals && Object.prototype.hasOwnProperty.call(policy.approvals, manifest.name) ? policy.approvals[manifest.name] : undefined;
    if (!approval) throw new Error(`VX_PLUGIN_APPROVAL_REQUIRED: Plugin '${manifest.name}' requires an organization approval.`);
    if (approval.version && approval.version !== manifest.version) throw new Error(`VX_PLUGIN_APPROVAL_VERSION_MISMATCH: Plugin '${manifest.name}' version '${manifest.version}' is not the approved '${approval.version}'.`);
    if (approval.execution && approval.execution !== execution) throw new Error(`VX_PLUGIN_APPROVAL_EXECUTION_MISMATCH: Plugin '${manifest.name}' execution '${execution}' is not approved.`);
    if (approval.integrity && (!source?.sourceIntegrity || !constantStringEqual(approval.integrity, source.sourceIntegrity))) throw new Error(`VX_PLUGIN_APPROVAL_INTEGRITY_MISMATCH: Plugin '${manifest.name}' source integrity is not organization-approved.`);
  }
  return grant;
}

export function scopeAllows(path: string, scopes: readonly string[]): boolean {
  return scopes.some((scope) => scope.endsWith('/**') ? path === scope.slice(0, -3) || path.startsWith(scope.slice(0, -2)) : path === scope);
}

export function validateScope(scope: string, label: string): string {
  if (typeof scope !== 'string' || !scope || scope.length > 4096 || /[\0\r\n\\]/.test(scope) || scope.startsWith('/') || scope.startsWith('./') || scope.split('/').includes('..')) throw new TypeError(`${label} contains unsafe scope '${String(scope)}'.`);
  const stars = [...scope].filter((character) => character === '*').length;
  if (stars > 0 && !(stars === 2 && scope.endsWith('/**') && !scope.slice(0, -3).includes('*'))) throw new TypeError(`${label} scope '${scope}' may only use a trailing '/**' prefix rule.`);
  return scope;
}


function validatePluginRequirements(name: string, requires: Readonly<Record<string, string>> | undefined): void {
  if (requires === undefined) return;
  if (!requires || typeof requires !== 'object' || Array.isArray(requires)) throw new TypeError(`Plugin '${name}' requires must be an object.`);
  const entries = Object.entries(requires);
  if (entries.length > 64) throw new Error(`Plugin '${name}' requires exceeds 64 entries.`);
  for (const [dependency, range] of entries) {
    if (!PLUGIN_NAME.test(dependency)) throw new Error(`Plugin '${name}' requires invalid plugin '${dependency}'.`);
    if (dependency === name) throw new Error(`Plugin '${name}' cannot require itself.`);
    validatePluginVersionRange(range, `Plugin '${name}' dependency '${dependency}' range`);
  }
}

function validateGrant(name: string, grant: PluginGrantConfig): void {
  if (!grant || typeof grant !== 'object' || Array.isArray(grant)) throw new TypeError(`Plugin grant '${name}' must be an object.`);
  assertAllowedKeys(grant as unknown as Record<string, unknown>, new Set(['capabilities','permissions','execution','projectRead','outputWrite','integrity','signer','source']), `plugin grant '${name}'`);
  validateDeclaredList(name, 'grant capabilities', grant.capabilities, CAPABILITIES);
  validateDeclaredList(name, 'grant permissions', grant.permissions ?? [], PERMISSIONS);
  if (grant.execution !== undefined && grant.execution !== 'sandboxed' && grant.execution !== 'trusted') throw new TypeError(`Plugin '${name}' grant has invalid execution mode.`);
  for (const scope of grant.projectRead ?? []) validateScope(scope, `Plugin '${name}' projectRead`);
  for (const scope of grant.outputWrite ?? []) validateScope(scope, `Plugin '${name}' outputWrite`);
  if (new Set(grant.projectRead ?? []).size !== (grant.projectRead ?? []).length) throw new Error(`Plugin '${name}' grant contains duplicate projectRead scopes.`);
  if (new Set(grant.outputWrite ?? []).size !== (grant.outputWrite ?? []).length) throw new Error(`Plugin '${name}' grant contains duplicate outputWrite scopes.`);
  if (grant.integrity !== undefined && !INTEGRITY.test(grant.integrity)) throw new TypeError(`Plugin '${name}' grant has invalid integrity pin.`);
  if (grant.signer !== undefined && (!grant.signer.trim() || grant.signer.length > 256 || /[\0\r\n]/.test(grant.signer))) throw new TypeError(`Plugin '${name}' grant has invalid signer pin.`);
  if (grant.source !== undefined && (!grant.source.trim() || grant.source.length > 2048 || /[\0\r\n]/.test(grant.source))) throw new TypeError(`Plugin '${name}' grant has invalid source pin.`);
}

function validateDeclaredList(name: string, field: string, value: readonly string[], allowed: ReadonlySet<string>): void {
  if (!Array.isArray(value)) throw new Error(`Plugin '${name}' ${field} must be an array.`);
  if (value.length > 64) throw new Error(`Plugin '${name}' ${field} exceeds 64 entries.`);
  if (new Set(value).size !== value.length) throw new Error(`Plugin '${name}' declares duplicate ${field}.`);
  for (const item of value) if (typeof item !== 'string' || !allowed.has(item)) throw new Error(`Plugin '${name}' declares unknown ${field.replace(/s$/, '')} '${String(item)}'.`);
}
function assertExactSet(name: string, field: string, declared: readonly string[], granted: readonly string[]): void {
  const left = [...declared].sort(); const right = [...granted].sort();
  if (left.length !== right.length || left.some((value, index) => value !== right[index])) throw new Error(`VX_PLUGIN_GRANT_MISMATCH: Plugin '${name}' declared ${field} [${left.join(', ')}] but its explicit grant is [${right.join(', ')}].`);
}
function assertSubset(name: string, label: string, values: readonly string[], allowed: ReadonlySet<string>): void {
  for (const value of values) if (!allowed.has(value)) throw new Error(`Plugin '${name}' ${label} '${value}' exceeds the project policy ceiling.`);
}
function constantStringEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

function assertAllowedKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>, label: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`Unknown ${label} field '${key}'.`);
}
