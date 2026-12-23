import type {
  DesignSystemSecurityConfig,
  DesignSystemSourceKind,
  PluginCapability,
  PluginPermission,
  PluginPolicyConfig
} from '@vx-foundation/types';
import type { LoadedOrganizationPolicy, OrganizationPolicyDocument } from './types.js';
import { activeArtifactKeys } from './bundle.js';

const ALL_CAPABILITIES: readonly PluginCapability[] = [
  'config',
  'view-transform',
  'route-middleware',
  'build',
  'emit-file',
  'adapter',
  'design-system-provider'
];
const ALL_PERMISSIONS: readonly PluginPermission[] = ['read-project', 'write-output'];
const ALL_DESIGN_SOURCE_KINDS: readonly DesignSystemSourceKind[] = ['inline', 'file', 'remote', 'plugin'];

export interface AppliedOrganizationPolicy {
  plugins: PluginPolicyConfig;
  designSystems: DesignSystemSecurityConfig;
  governance: LoadedOrganizationPolicy;
}

export function applyOrganizationPolicy(input: {
  plugins?: PluginPolicyConfig;
  designSystems?: DesignSystemSecurityConfig;
  governance: LoadedOrganizationPolicy;
}): AppliedOrganizationPolicy {
  const { policy, trustStore } = input.governance;
  return Object.freeze({
    plugins: applyPlugins(input.plugins ?? {}, policy, input.governance.bundle ? activeArtifactKeys(input.governance.bundle, 'plugin', input.governance.revocations) : trustStore.pluginPublicKeys),
    designSystems: applyDesign(input.designSystems ?? {}, policy, input.governance.bundle ? activeArtifactKeys(input.governance.bundle, 'design-system', input.governance.revocations) : trustStore.designSystemPublicKeys),
    governance: input.governance
  });
}

function applyPlugins(
  project: PluginPolicyConfig,
  policy: OrganizationPolicyDocument,
  organizationKeys: Readonly<Record<string, string>> | undefined
): PluginPolicyConfig {
  const organization = policy.plugins;
  const strict = policy.profile !== 'baseline';
  const lockedDown = policy.profile === 'locked-down';
  const organizationAllowed = minus(organization?.allowed, organization?.denied);
  const allowedPlugins = intersection(project.allowedPlugins, organizationAllowed);
  const allowedCapabilities = intersection(
    project.allowedCapabilities,
    minus(organization?.allowedCapabilities ?? ALL_CAPABILITIES, organization?.deniedCapabilities)
  );
  const allowedPermissions = intersection(
    project.allowedPermissions,
    minus(organization?.allowedPermissions ?? ALL_PERMISSIONS, organization?.deniedPermissions)
  );
  const signerCeiling = strict ? (organization?.allowedSigners ?? []) : organization?.allowedSigners;
  const allowedSigners = intersection(project.allowedSigners, signerCeiling);
  const approvals = mergeApprovals(project.approvals, policy.approvals?.plugins);
  const approvalMode = lockedDown ? 'all' as const : (organization?.approvalMode ?? project.approvalMode);
  const publicKeys = signerCeiling === undefined
    ? project.publicKeys
    : selectTrustedKeys(organizationKeys, allowedSigners ?? signerCeiling);

  return Object.freeze({
    ...project,
    ...(allowedPlugins ? { allowedPlugins } : {}),
    ...(organization?.denied ? { deniedPlugins: union(project.deniedPlugins, organization.denied) } : {}),
    ...(allowedCapabilities ? { allowedCapabilities } : {}),
    ...(allowedPermissions ? { allowedPermissions } : {}),
    ...(allowedSigners ? { allowedSigners } : {}),
    ...(publicKeys ? { publicKeys } : signerCeiling !== undefined ? { publicKeys: Object.freeze({}) } : {}),
    requireSignatures: Boolean(project.requireSignatures || organization?.requireSignatures || strict),
    allowLocalPlugins: Boolean(project.allowLocalPlugins && organization?.allowLocalPlugins === true && !strict),
    allowWorkspacePlugins: Boolean(project.allowWorkspacePlugins && organization?.allowWorkspacePlugins === true && !strict),
    allowTrustedPlugins: Boolean((project.allowTrustedPlugins ?? true) && (organization?.allowTrustedPlugins ?? true) && !strict),
    requireIntegrityPins: Boolean(project.requireIntegrityPins || organization?.requireIntegrityPins || strict),
    ...(approvalMode ? { approvalMode } : {}),
    ...(approvals ? { approvals } : {})
  });
}

function applyDesign(
  project: DesignSystemSecurityConfig,
  policy: OrganizationPolicyDocument,
  organizationKeys: Readonly<Record<string, string>> | undefined
): DesignSystemSecurityConfig {
  const organization = policy.designSystems;
  const strict = policy.profile !== 'baseline';
  const lockedDown = policy.profile === 'locked-down';
  const profileSourceCeiling: readonly DesignSystemSourceKind[] | undefined = lockedDown
    ? ['file', 'plugin']
    : strict ? ['file', 'remote', 'plugin'] : undefined;
  const centralSourceKinds = intersection(organization?.allowedSourceKinds, profileSourceCeiling);
  const organizationSourceCeiling = minus(centralSourceKinds ?? profileSourceCeiling ?? organization?.allowedSourceKinds ?? ALL_DESIGN_SOURCE_KINDS, organization?.deniedSourceKinds);
  const sourceKinds = intersection(project.allowedSourceKinds, organizationSourceCeiling);
  const formats = intersection(project.allowedFormats, minus(organization?.allowedFormats, organization?.deniedFormats));
  const systems = intersection(project.allowedDesignSystems, minus(organization?.allowed, organization?.denied));
  const signerCeiling = strict ? (organization?.allowedSigners ?? []) : organization?.allowedSigners;
  const allowedSigners = intersection(project.allowedSigners, signerCeiling);
  const publicKeys = signerCeiling === undefined
    ? project.publicKeys
    : selectTrustedKeys(organizationKeys, allowedSigners ?? signerCeiling);
  const approvals = mergeApprovals(project.approvals, policy.approvals?.designSystems);
  const remote = mergeRemote(project.remote, organization?.remote, lockedDown);

  return Object.freeze({
    ...project,
    ...(sourceKinds ? { allowedSourceKinds: sourceKinds } : {}),
    ...(organization?.deniedSourceKinds || strict ? { deniedSourceKinds: union(project.deniedSourceKinds, [...(organization?.deniedSourceKinds ?? []), ...(strict ? ['inline' as const] : [])]) } : {}),
    ...(formats ? { allowedFormats: formats } : {}),
    ...(organization?.deniedFormats ? { deniedFormats: union(project.deniedFormats, organization.deniedFormats) } : {}),
    ...(systems ? { allowedDesignSystems: systems } : {}),
    ...(organization?.denied ? { deniedDesignSystems: union(project.deniedDesignSystems, organization.denied) } : {}),
    ...(allowedSigners ? { allowedSigners } : {}),
    ...(publicKeys ? { publicKeys } : signerCeiling !== undefined ? { publicKeys: Object.freeze({}) } : {}),
    requireLockfile: Boolean(project.requireLockfile || organization?.requireLockfile || strict),
    frozenLockfile: Boolean(project.frozenLockfile || organization?.frozenLockfile || strict),
    requireSignatures: Boolean(project.requireSignatures || organization?.requireSignatures || strict),
    managedSigningRequired: Boolean(project.managedSigningRequired || organization?.managedSigningRequired || strict),
    requireAssetIntegrity: Boolean(project.requireAssetIntegrity || organization?.requireAssetIntegrity || strict),
    ...(organization?.approvalMode
      ? { approvalMode: organization.approvalMode }
      : project.approvalMode ? { approvalMode: project.approvalMode } : {}),
    ...(approvals ? { approvals } : {}),
    ...(remote ? { remote } : {})
  });
}

function mergeRemote(
  project: DesignSystemSecurityConfig['remote'],
  organization: NonNullable<NonNullable<OrganizationPolicyDocument['designSystems']>['remote']> | undefined,
  lockedDown: boolean
): DesignSystemSecurityConfig['remote'] | undefined {
  if (!project && !organization && !lockedDown) return undefined;
  const local = project ?? {};
  const central = (organization ?? {}) as NonNullable<DesignSystemSecurityConfig['remote']>;
  const allowedHosts = intersection(local.allowedHosts, central.allowedHosts);
  const maxBytes = minDefined(local.maxBytes, central.maxBytes);
  const timeoutMs = minDefined(local.timeoutMs, central.timeoutMs);
  return Object.freeze({
    ...local,
    ...(allowedHosts ? { allowedHosts } : {}),
    ...(central.deniedHosts ? { deniedHosts: union(local.deniedHosts, central.deniedHosts) } : {}),
    enabled: Boolean(local.enabled && (central.enabled ?? true) && !lockedDown),
    allowPrivateNetwork: Boolean(local.allowPrivateNetwork && central.allowPrivateNetwork === true && !lockedDown),
    cache: local.cache ?? true,
    offline: Boolean(local.offline || central.offline),
    ...(maxBytes === undefined ? {} : { maxBytes }),
    ...(timeoutMs === undefined ? {} : { timeoutMs })
  });
}

function mergeApprovals<T extends Readonly<Record<string, unknown>>>(project: T | undefined, organization: T | undefined): T | undefined {
  if (!project && !organization) return undefined;
  if (!organization) return project;
  if (!project) return organization;
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [name, approval] of Object.entries(organization)) {
    if (!Object.prototype.hasOwnProperty.call(project, name)) continue;
    const local = project[name];
    if (!isRecord(local) || !isRecord(approval)) {
      throw new Error(`VX_GOVERNANCE_APPROVAL_CONFLICT: Approval '${name}' is malformed.`);
    }
    for (const [key, value] of Object.entries(approval)) {
      if (local[key] !== undefined && local[key] !== value) {
        throw new Error(`VX_GOVERNANCE_APPROVAL_CONFLICT: Project approval '${name}' field '${key}' conflicts with signed organization approval.`);
      }
    }
    out[name] = Object.freeze({ ...local, ...approval });
  }
  return Object.freeze(out) as T;
}

function selectTrustedKeys(
  keys: Readonly<Record<string, string>> | undefined,
  allowedSigners: readonly string[]
): Readonly<Record<string, string>> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const signer of allowedSigners) {
    const key = ownString(keys, signer);
    if (key !== undefined) out[signer] = key;
  }
  return Object.freeze(out);
}

function intersection<T extends string>(a: readonly T[] | undefined, b: readonly T[] | undefined): readonly T[] | undefined {
  if (!a && !b) return undefined;
  if (!a) return b ? Object.freeze([...b]) : undefined;
  if (!b) return Object.freeze([...a]);
  const set = new Set(b);
  return Object.freeze(a.filter((value) => set.has(value)));
}

function minus<T extends string>(a: readonly T[] | undefined, b: readonly T[] | undefined): readonly T[] | undefined {
  if (!a) return undefined;
  if (!b) return Object.freeze([...a]);
  const set = new Set(b);
  return Object.freeze(a.filter((value) => !set.has(value)));
}

function union<T extends string>(a: readonly T[] | undefined, b: readonly T[] | undefined): readonly T[] {
  return Object.freeze([...new Set([...(a ?? []), ...(b ?? [])])]);
}

function minDefined(a: number | undefined, b: number | undefined): number | undefined {
  return a === undefined ? b : b === undefined ? a : Math.min(a, b);
}

function ownString(record: Readonly<Record<string, string>> | undefined, key: string): string | undefined {
  if (!record || !Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor && !descriptor.get && !descriptor.set && typeof descriptor.value === 'string'
    ? descriptor.value
    : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
