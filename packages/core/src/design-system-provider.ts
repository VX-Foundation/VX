import { canonicalizeDesignSystemValue, parseDesignSystemIR, toVisualDesignSystem, validateDesignComponentMappings, validateDesignSystemContrast } from '@vx-foundation/design-system';
import { createHash } from 'node:crypto';
import type { RemoteDesignSystemAcquisition, RemoteHttpTransport } from '@vx-foundation/design-system-acquisition';
import type { DesignSystemFileWatcher, DesignSystemProviderResult } from '@vx-foundation/design-system-providers';
import type { DesignSystemIR, DesignSystemProviderConfig, DesignSystemSecurityConfig, PluginDesignSystemPublication, VisualDesignRoleDefinition, VisualDesignSystem } from '@vx-foundation/types';
import type * as DesignSystemAcquisitionPackage from '@vx-foundation/design-system-acquisition';
import type * as DesignSystemProvidersPackage from '@vx-foundation/design-system-providers';
import type * as DesignSystemSecurityPackage from '@vx-foundation/design-system-security';
import { isPackageAvailable, optionalPackage } from './optional-package.js';

const { acquireRemoteDesignSystemSource, validateRemoteSource } = await optionalPackage<typeof DesignSystemAcquisitionPackage>('@vx-foundation/design-system-acquisition', 'Remote design-system acquisition');
const supplyChain = await optionalPackage<typeof DesignSystemSecurityPackage>('@vx-foundation/design-system-security', 'Design-system supply-chain verification');
const supplyChainAvailable = isPackageAvailable(supplyChain);
const { createDesignSystemImportCacheKey, designSystemSourceIntegrity, preflightDesignSystemSupplyChain, readDesignSystemImportCache, readDesignSystemSource, verifyDesignSystemAssets, verifyDesignSystemSupplyChain, writeDesignSystemImportCache } = supplyChain;
const { importDtcgDesignTokens, importFigmaVariables, importStyleDictionary, importTokensStudio, importVxDesignSystemIR, watchDesignSystemFile } = await optionalPackage<typeof DesignSystemProvidersPackage>('@vx-foundation/design-system-providers', 'Design-system providers');

const PROVIDER_FIELDS = new Set(['format', 'path', 'remote', 'name', 'version', 'tokensStudioFormat', 'collection', 'includeCollectionPrefix', 'mappings', 'contrast', 'watch']);
const PROVIDER_FORMATS = new Set(['vx-ir', 'dtcg', 'tokens-studio', 'figma-variables', 'style-dictionary']);

export type DesignSystemImportCacheMode = 'normal' | 'bypass' | 'verify';

export interface LoadedDesignSystemProvider {
  result: DesignSystemProviderResult;
  source: string;
  sourceId: string;
  remote?: RemoteDesignSystemAcquisition;
}

export function validateDesignSystemProviderConfig(input: DesignSystemProviderConfig): DesignSystemProviderConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('VX designSystemProvider must be a plain object.');
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError('VX designSystemProvider must use a plain object prototype.');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (descriptor.get || descriptor.set) throw new TypeError(`VX designSystemProvider field '${key}' cannot be an accessor.`);
    if (!PROVIDER_FIELDS.has(key)) throw new TypeError(`Unknown VX designSystemProvider field '${key}'.`);
  }
  if (typeof input.format !== 'string' || !PROVIDER_FORMATS.has(input.format)) throw new TypeError(`VX designSystemProvider.format '${String(input.format)}' is unsupported.`);
  const hasPath = typeof input.path === 'string'; const hasRemote = input.remote !== undefined;
  if (hasPath === hasRemote) throw new TypeError('VX designSystemProvider must configure exactly one source: path or remote.');
  if (hasPath && (!input.path || input.path.length > 4096)) throw new TypeError('VX designSystemProvider.path must be a non-empty project-relative string.');
  if (hasRemote) validateRemoteSource(input.remote!);
  if (typeof input.name !== 'string' || !input.name) throw new TypeError('VX designSystemProvider.name must be a non-empty string.');
  if (typeof input.version !== 'string' || !input.version) throw new TypeError('VX designSystemProvider.version must be a non-empty string.');
  if (input.watch !== undefined && typeof input.watch !== 'boolean') throw new TypeError('VX designSystemProvider.watch must be boolean.');
  if (hasRemote && input.watch !== undefined) throw new TypeError('VX designSystemProvider.watch is available only for local file providers. Remote acquisition does not poll automatically.');
  if (input.mappings !== undefined && !Array.isArray(input.mappings)) throw new TypeError('VX designSystemProvider.mappings must be an array.');
  if (input.contrast !== undefined && !Array.isArray(input.contrast)) throw new TypeError('VX designSystemProvider.contrast must be an array.');
  if (input.tokensStudioFormat !== undefined) {
    if (input.format !== 'tokens-studio') throw new TypeError('VX designSystemProvider.tokensStudioFormat is valid only for tokens-studio providers.');
    if (!['auto', 'legacy', 'dtcg'].includes(input.tokensStudioFormat)) throw new TypeError(`VX designSystemProvider.tokensStudioFormat '${String(input.tokensStudioFormat)}' is unsupported.`);
  }
  if (input.collection !== undefined || input.includeCollectionPrefix !== undefined) {
    if (input.format !== 'figma-variables') throw new TypeError('VX designSystemProvider.collection/includeCollectionPrefix are valid only for figma-variables providers.');
    if (input.collection !== undefined && (typeof input.collection !== 'string' || !input.collection.trim())) throw new TypeError('VX designSystemProvider.collection must be a non-empty string.');
    if (input.includeCollectionPrefix !== undefined && typeof input.includeCollectionPrefix !== 'boolean') throw new TypeError('VX designSystemProvider.includeCollectionPrefix must be boolean.');
  }
  if (input.remote?.kind === 'figma' && input.format !== 'figma-variables') throw new TypeError('VX remote kind figma requires designSystemProvider.format="figma-variables".');
  return input;
}

/** Synchronous local-file loader retained for compatibility. Remote sources require loadDesignSystemProviderAsync(). */
export function loadDesignSystemProvider(root: string, configInput: DesignSystemProviderConfig, security?: DesignSystemSecurityConfig): DesignSystemProviderResult {
  const config = validateDesignSystemProviderConfig(configInput);
  if (!config.path) throw new Error('VX_DESIGN_REMOTE_ASYNC_REQUIRED: Remote design-system sources require loadDesignSystemProviderAsync().');
  return processProviderSource(root, config, readDesignSystemSource(root, config.path), config.path, security).result;
}

export async function loadDesignSystemProviderAsync(root: string, configInput: DesignSystemProviderConfig, security?: DesignSystemSecurityConfig, transport?: RemoteHttpTransport): Promise<DesignSystemProviderResult> {
  return (await loadDesignSystemProviderWithSource(root, configInput, security, { verifySupplyChain: true, ...(transport ? { transport } : {}) })).result;
}

export async function loadDesignSystemProviderWithSource(root: string, configInput: DesignSystemProviderConfig, security?: DesignSystemSecurityConfig, options: { verifySupplyChain?: boolean; transport?: RemoteHttpTransport; cacheMode?: DesignSystemImportCacheMode } = {}): Promise<LoadedDesignSystemProvider> {
  const config = validateDesignSystemProviderConfig(configInput);
  preflightDesignSystemSupplyChain({ configuredFormat: config.format, name: config.name, ...(security ? { policy: security } : {}) });
  if (config.path) {
    const source = readDesignSystemSource(root, config.path);
    return processProviderSource(root, config, source, config.path, security, options.verifySupplyChain !== false, false, options.cacheMode ?? 'normal');
  }
  if (!security?.remote) throw new Error('VX_DESIGN_REMOTE_POLICY_REQUIRED: Remote design-system sources require designSystemSecurity.remote.');
  if (security.remote.offline === true && security.frozenLockfile !== true) throw new Error('VX_DESIGN_REMOTE_OFFLINE_REQUIRES_FROZEN_LOCK: Offline remote acquisition requires designSystemSecurity.frozenLockfile=true.');
  const cacheMode=options.cacheMode??'normal';
  const remote = await acquireRemoteDesignSystemSource({ root, remote: config.remote!, policy: security.remote, ...(cacheMode==='bypass' ? { cacheMode: 'bypass' as const } : {}) }, options.transport);
  const remoteVerificationPolicy: DesignSystemSecurityConfig = { ...security, requireLockfile: true };
  const loaded = processProviderSource(root, config, remote.source, remote.sourceId, remoteVerificationPolicy, options.verifySupplyChain !== false, true, cacheMode);
  return Object.freeze({ ...loaded, remote });
}

export interface LoadedPluginDesignSystemPublication {
  result: DesignSystemProviderResult;
  source: string;
  sourceId: string;
}

export function materializePluginDesignSystemPublication(publication: PluginDesignSystemPublication): LoadedPluginDesignSystemPublication {
  if (!publication || typeof publication !== 'object' || Array.isArray(publication)) throw new TypeError('VX plugin design-system publication must be an object.');
  if (publication.plugin !== publication.provenance?.name) throw new Error('VX_DESIGN_PLUGIN_PROVENANCE_MISMATCH: Plugin publication identity does not match its provenance.');
  const system = parseDesignSystemIR(publication.system as DesignSystemIR);
  const mappings = validateDesignComponentMappings(system, publication.mappings);
  const expectedRevision = `sha256-${createHash('sha256').update(canonicalizeDesignSystemValue({ system, mappings })).digest('base64')}`;
  if (publication.revision !== expectedRevision) throw new Error(`VX_DESIGN_PLUGIN_REVISION_MISMATCH: Plugin '${publication.plugin}' published a design system with an invalid semantic revision.`);
  const provenance = validatePluginPublicationProvenance(publication.provenance);
  const source = canonicalizeDesignSystemValue({
    schema: 'https://vx.veellv.tech/schemas/plugin-design-system-publication/v1',
    publicationVersion: 1,
    plugin: provenance,
    system,
    mappings
  });
  const sourceId = `plugin/${createHash('sha256').update(source).digest('hex')}`;
  const result: DesignSystemProviderResult = Object.freeze({
    metadata: Object.freeze({ id: `plugin:${publication.plugin}`, format: 'vx-ir' as const, source: sourceId, deterministic: true as const, pipelineVersion: 1 as const }),
    system, mappings, revision: expectedRevision, warnings: Object.freeze([])
  });
  return Object.freeze({ result, source, sourceId });
}

export function resolveActiveDesignSystem(
  configured: VisualDesignSystem | undefined,
  fileProvider: DesignSystemProviderResult | undefined,
  publications: readonly PluginDesignSystemPublication[],
  security?: DesignSystemSecurityConfig,
  root: string = process.cwd()
): VisualDesignSystem | undefined {
  const sources = Number(Boolean(configured)) + Number(Boolean(fileProvider)) + publications.length;
  if (sources > 1) throw new Error('VX_DESIGN_SYSTEM_SOURCE_CONFLICT: Configure exactly one design-system source (designSystem, designSystemProvider, or one plugin publication).');
  if (configured) {
    const inline = validateInlineVisualDesignSystem(configured);
    // Without a policy and without the security package there is nothing to enforce for an inline object.
    if (security || supplyChainAvailable) preflightDesignSystemSupplyChain({ name: inline.name, sourceKind: 'inline', ...(security ? { policy: security } : {}) });
    if (security && (security.requireLockfile || security.frozenLockfile || security.requireSignatures)) {
      throw new Error('VX_DESIGN_INLINE_UNATTESTABLE: Inline designSystem objects cannot satisfy lock/signature policy. Use designSystemProvider or a governed plugin publication.');
    }
    return inline;
  }
  if (fileProvider) return toGovernedVisualDesignSystem(root, fileProvider.system, security);
  const publication = publications[0];
  if (!publication) return undefined;
  const loaded = materializePluginDesignSystemPublication(publication);
  verifyDesignSystemSupplyChain({
    root, sourcePath: loaded.sourceId, configuredFormat: 'vx-ir', sourceKind: 'plugin', source: loaded.source, result: loaded.result,
    ...(security ? { policy: security } : {})
  });
  return toGovernedVisualDesignSystem(root, loaded.result.system, security);
}

export async function watchConfiguredDesignSystem(root: string, configInput: DesignSystemProviderConfig, onUpdate: (system: VisualDesignSystem) => void | Promise<void>, onError?: (error: Error) => void | Promise<void>, security?: DesignSystemSecurityConfig): Promise<DesignSystemFileWatcher | undefined> {
  const config = validateDesignSystemProviderConfig(configInput);
  if (!config.path || config.watch === false) return undefined;
  return watchDesignSystemFile({ root, path: config.path, import: (source) => { const result = enforceProviderPolicies(importSource(source, config, config.path!), config); verifyDesignSystemSupplyChain({ root, sourcePath: config.path!, configuredFormat: config.format, sourceKind: 'file', source, result, ...(security ? { policy: security } : {}) }); verifyDesignSystemAssets({ root, system: result.system, ...(security ? { policy: security } : {}) }); return result; }, onUpdate: (update) => onUpdate(toGovernedVisualDesignSystem(root, update.current.system, security)), ...(onError ? { onError } : {}) });
}

function processProviderSource(root:string, config:DesignSystemProviderConfig, source:string, sourceId:string, security?:DesignSystemSecurityConfig, verify=true, remote=false, cacheMode:DesignSystemImportCacheMode='normal'):LoadedDesignSystemProvider {
  if (cacheMode!=='normal'&&cacheMode!=='bypass'&&cacheMode!=='verify') throw new TypeError(`VX design-system import cache mode '${String(cacheMode)}' is unsupported.`);
  const sourceKind = remote ? 'remote' as const : 'file' as const;
  if (verify) preflightDesignSystemSupplyChain({ configuredFormat: config.format, name: config.name, sourceKind, ...(security ? { policy: security } : {}) });
  const cacheConfigured = Boolean(security) && security?.cacheImports !== false;
  const cacheKey = cacheConfigured ? createDesignSystemImportCacheKey({ sourceIntegrity: designSystemSourceIntegrity(source), configuredFormat: config.format, name: config.name, version: config.version, providerOptions: providerCacheOptions(config), pipelineVersion: 1 }) : undefined;
  const cached = cacheKey && cacheMode!=='bypass' ? readDesignSystemImportCache(root, cacheKey) : undefined;
  const fresh = cacheMode==='normal' && cached ? undefined : importSource(source, config, sourceId);
  if (cacheMode==='verify' && cached && fresh && !sameImportedDesignSystem(cached, fresh)) throw new Error('VX_DESIGN_IMPORT_CACHE_MISMATCH: Cached design-system semantics differ from a fresh deterministic import.');
  const result = fresh ?? cached ?? importSource(source, config, sourceId);
  enforceProviderPolicies(result, config);
  if (verify) verifyDesignSystemSupplyChain({ root, sourcePath: sourceId, configuredFormat: config.format, sourceKind, source, result, ...(security ? { policy: security } : {}), ...(remote ? { remote: true } : {}) });
  verifyDesignSystemAssets({ root, system: result.system, ...(security ? { policy: security } : {}) });
  if (cacheKey && cacheMode!=='bypass' && !cached) writeDesignSystemImportCache(root, cacheKey, result);
  return Object.freeze({ result, source, sourceId });
}

function toGovernedVisualDesignSystem(root: string, system: Readonly<DesignSystemIR>, security?: DesignSystemSecurityConfig): VisualDesignSystem {
  const verifiedAssets = verifyDesignSystemAssets({ root, system, ...(security ? { policy: security } : {}) });
  const visual = toVisualDesignSystem(system);
  if (verifiedAssets.length === 0) return visual;
  const assets = Object.freeze(Object.fromEntries(verifiedAssets.map((asset) => [asset.name, Object.freeze({
    kind: asset.kind,
    sourcePath: asset.path,
    publicPath: asset.publicPath,
    integrity: asset.integrity!,
    ...(asset.mediaType ? { mediaType: asset.mediaType } : {})
  })])));
  return Object.freeze({ ...visual, assets });
}

function sameImportedDesignSystem(left:DesignSystemProviderResult,right:DesignSystemProviderResult):boolean { return canonicalizeDesignSystemValue(left)===canonicalizeDesignSystemValue(right); }
function validatePluginPublicationProvenance(input: PluginDesignSystemPublication['provenance']): PluginDesignSystemPublication['provenance'] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('VX plugin design-system provenance must be a plain object.');
  const p = Object.getPrototypeOf(input); if (p !== Object.prototype && p !== null) throw new TypeError('VX plugin design-system provenance must use a plain object prototype.');
  const allowed = new Set(['name','version','execution','deterministic','source','sourceKind','sourceIntegrity','packageVersion','detachedManifest','signer','manifestIntegrity']);
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))) { if (descriptor.get || descriptor.set || !allowed.has(key)) throw new TypeError(`VX plugin design-system provenance field '${key}' is invalid.`); }
  if (typeof input.name !== 'string' || !input.name || input.name.length > 256 || /[\0\r\n]/u.test(input.name)) throw new TypeError('VX plugin design-system provenance name is invalid.');
  if (typeof input.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u.test(input.version)) throw new TypeError('VX plugin design-system provenance version is invalid.');
  if (input.execution !== 'sandboxed' && input.execution !== 'trusted') throw new TypeError('VX plugin design-system provenance execution is invalid.');
  if (typeof input.deterministic !== 'boolean') throw new TypeError('VX plugin design-system provenance deterministic flag is invalid.');
  if (input.sourceKind !== undefined && !['package','workspace','local'].includes(input.sourceKind)) throw new TypeError('VX plugin design-system provenance source kind is invalid.');
  for (const key of ['source','packageVersion','signer'] as const) if (input[key] !== undefined && (typeof input[key] !== 'string' || !input[key] || input[key]!.length > 4096 || /[\0\r\n]/u.test(input[key]!))) throw new TypeError(`VX plugin design-system provenance ${key} is invalid.`);
  for (const key of ['sourceIntegrity','manifestIntegrity'] as const) if (input[key] !== undefined && (typeof input[key] !== 'string' || !/^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}$/u.test(input[key]!))) throw new TypeError(`VX plugin design-system provenance ${key} is invalid.`);
  if (input.detachedManifest !== undefined && typeof input.detachedManifest !== 'boolean') throw new TypeError('VX plugin design-system provenance detachedManifest is invalid.');
  return Object.freeze({ ...input });
}

function validateInlineVisualDesignSystem(input: VisualDesignSystem): VisualDesignSystem {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('VX inline designSystem must be a plain object.');
  const p = Object.getPrototypeOf(input); if (p !== Object.prototype && p !== null) throw new TypeError('VX inline designSystem must use a plain object prototype.');
  const allowed = new Set(['name','roles','tokens','modes','breakpoints']);
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))) { if (descriptor.get || descriptor.set || !allowed.has(key)) throw new TypeError(`VX inline designSystem field '${key}' is invalid.`); }
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 256 || /[\0\r\n]/u.test(input.name)) throw new TypeError('VX inline designSystem.name is invalid.');
  validateVisualRecord(input.tokens, 'tokens', 8192);
  validateVisualRecord(input.breakpoints, 'breakpoints', 512);
  if (input.modes !== undefined) {
    assertPlainRecord(input.modes, 'modes', 256);
    for (const [name, values] of Object.entries(input.modes)) { safeKey(name, 'mode'); validateVisualRecord(values, `modes.${name}`, 8192); }
  }
  if (input.roles !== undefined) validateVisualRoles(input.roles);
  return deepFreezeVisual({ ...input });
}

function validateVisualRoles(roles: NonNullable<VisualDesignSystem['roles']>): void {
  assertPlainRecord(roles, 'roles', 2048);
  for (const [name, role] of Object.entries(roles)) {
    safeKey(name, 'role'); assertPlainRecord(role as unknown as Record<string, unknown>, `role '${name}'`, 8);
    const value = role as VisualDesignRoleDefinition;
    if (typeof value.category !== 'string' || !value.category || value.category.length > 128) throw new TypeError(`VX inline designSystem role '${name}' category is invalid.`);
    validateInlineRolePropertyMap(value.properties, `role '${name}'.properties`, 256);
    if (value.states !== undefined) { assertPlainRecord(value.states, `role '${name}'.states`, 64); for (const [state, properties] of Object.entries(value.states)) { safeKey(state, 'state'); validateInlineRolePropertyMap(properties, `role '${name}'.states.${state}`, 256); } }
    if (value.arguments !== undefined) validateStringMap(value.arguments, `role '${name}'.arguments`, 64);
    if (value.uses !== undefined && (!Array.isArray(value.uses) || value.uses.length > 64 || value.uses.some((item) => typeof item !== 'string' || !item || item.length > 256 || /[\0\r\n]/u.test(item)))) throw new TypeError(`VX inline designSystem role '${name}'.uses is invalid.`);
  }
}

const INLINE_RESOURCE_PROPERTIES = new Set(['backgroundImage','mask','cursor','filter','backdropFilter','clip','clipPath']);
function validateInlineRolePropertyMap(value: Readonly<Record<string,string>>, label: string, max: number): void { assertPlainRecord(value, label, max); for (const [key, scalar] of Object.entries(value)) { safeKey(key, label); safeCssScalar(scalar, `${label}.${key}`); if (INLINE_RESOURCE_PROPERTIES.has(key) && (/url\s*\(/iu.test(scalar) || /^asset\./u.test(scalar.trim()))) throw new TypeError(`VX inline designSystem ${label}.${key} cannot reference external resources. Use a governed design-system asset.`); } }

function validateVisualRecord(value: Readonly<Record<string, string | number>> | undefined, label: string, max: number): void { if (value === undefined) return; assertPlainRecord(value, label, max); for (const [key, scalar] of Object.entries(value)) { safeKey(key, label); safeCssScalar(scalar, `${label}.${key}`); } }
function validateStringMap(value: Readonly<Record<string,string>>, label: string, max: number): void { assertPlainRecord(value, label, max); for (const [key, scalar] of Object.entries(value)) { safeKey(key, label); safeCssScalar(scalar, `${label}.${key}`); } }
function assertPlainRecord(value: unknown, label: string, max: number): asserts value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`VX inline designSystem ${label} must be an object.`); const p=Object.getPrototypeOf(value); if(p!==Object.prototype&&p!==null) throw new TypeError(`VX inline designSystem ${label} must use a plain object prototype.`); const descriptors=Object.getOwnPropertyDescriptors(value); if(Object.keys(descriptors).length>max) throw new Error(`VX inline designSystem ${label} exceeds ${max} entries.`); for(const [key,d] of Object.entries(descriptors)) if(d.get||d.set) throw new TypeError(`VX inline designSystem ${label}.${key} cannot be an accessor.`); }
function safeKey(value:string,label:string):void { if(!value||value.length>256||value==='__proto__'||value==='prototype'||value==='constructor'||/[\0\r\n]/u.test(value)) throw new TypeError(`VX inline designSystem ${label} key '${value}' is invalid.`); }
function safeCssScalar(value:string|number,label:string):void { if(typeof value==='number'){if(!Number.isFinite(value)) throw new TypeError(`VX inline designSystem ${label} must be finite.`);return;} if(typeof value!=='string'||value.length>4096||value.includes(';')||value.includes('{')||value.includes('}')||hasControlCharacter(value)||value.includes('/*')||value.includes('*/')) throw new TypeError(`VX inline designSystem ${label} contains an unsafe CSS scalar.`); }
function hasControlCharacter(value: string): boolean { for (const character of value) { const code = character.charCodeAt(0); if (code <= 31 || code === 127) return true; } return false; }
function deepFreezeVisual<T>(value:T):T { if(!value||typeof value!=='object') return value; Object.freeze(value); for(const child of Object.values(value as Record<string,unknown>)) deepFreezeVisual(child); return value; }

function providerCacheOptions(config: DesignSystemProviderConfig): Readonly<Record<string, unknown>> { return Object.freeze({ format: config.format, name: config.name, version: config.version, ...(config.tokensStudioFormat ? { tokensStudioFormat: config.tokensStudioFormat } : {}), ...(config.collection ? { collection: config.collection } : {}), ...(config.includeCollectionPrefix !== undefined ? { includeCollectionPrefix: config.includeCollectionPrefix } : {}), ...(config.mappings ? { mappings: config.mappings } : {}), ...(config.contrast ? { contrast: config.contrast } : {}) }); }
function importSource(source: string, config: DesignSystemProviderConfig, sourceId: string): DesignSystemProviderResult {
  const options = { name: config.name, version: config.version, source: sourceId, ...(config.mappings ? { mappings: config.mappings } : {}) };
  let result: DesignSystemProviderResult;
  if (config.format === 'dtcg') result = importDtcgDesignTokens(source, options);
  else if (config.format === 'tokens-studio') result = importTokensStudio(source, { ...options, format: config.tokensStudioFormat ?? 'auto' });
  else if (config.format === 'figma-variables') result = importFigmaVariables(source, { ...options, ...(config.collection ? { collection: config.collection } : {}), ...(config.includeCollectionPrefix !== undefined ? { includeCollectionPrefix: config.includeCollectionPrefix } : {}) });
  else if (config.format === 'style-dictionary') result = importStyleDictionary(source, options);
  else if (config.format === 'vx-ir') result = importVxDesignSystemIR(source, options);
  else throw new TypeError(`VX designSystemProvider.format '${String(config.format)}' is unsupported.`);
  return result;
}

function enforceProviderPolicies(result: DesignSystemProviderResult, config: DesignSystemProviderConfig): DesignSystemProviderResult {
  validateDesignSystemContrast(result.system, config.contrast ?? []);
  return result;
}
