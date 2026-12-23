import { createHash, createPublicKey } from 'node:crypto';
import type { DesignSystemProviderConfigFormat, DesignSystemSourceKind, PluginCapability, PluginExecutionMode, PluginPermission } from '@vx-foundation/types';
import {
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  type OrganizationPolicyDocument,
  type OrganizationRegionalQuorumPolicy,
  type OrganizationTrustStore
} from './types.js';

const CAPABILITIES = new Set<PluginCapability>(['config','view-transform','route-middleware','build','emit-file','adapter','design-system-provider']);
const PERMISSIONS = new Set<PluginPermission>(['read-project','write-output']);
const FORMATS = new Set<DesignSystemProviderConfigFormat>(['vx-ir','dtcg','tokens-studio','figma-variables', 'style-dictionary']);
const DESIGN_SOURCE_KINDS = new Set<DesignSystemSourceKind>(['inline','file','remote','plugin']);
const PROFILES = new Set(['baseline','strict','locked-down']);
const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;
const INTEGRITY = /^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}$/u;

export function validateOrganizationPolicy(value: unknown): OrganizationPolicyDocument {
  const raw=record(value,'organization policy'); exact(raw,new Set(['schema','policyVersion','organization','profile','plugins','designSystems','approvals','ci','signer','signatureAlgorithm','signature']),'organization policy');
  if(raw['schema']!==ORGANIZATION_POLICY_SCHEMA||raw['policyVersion']!==1) throw new TypeError('VX organization policy schema/version is unsupported.');
  const organization=safeText(raw['organization'],'organization',256); const profile=safeEnum(raw['profile'],PROFILES,'profile') as OrganizationPolicyDocument['profile'];
  const plugins=raw['plugins']===undefined?undefined:pluginPolicy(raw['plugins']); const designSystems=raw['designSystems']===undefined?undefined:designPolicy(raw['designSystems']); const approvals=raw['approvals']===undefined?undefined:approvalPolicy(raw['approvals']); const ci=raw['ci']===undefined?undefined:ciPolicy(raw['ci']);
  const signer=safeText(raw['signer'],'signer',256); if(raw['signatureAlgorithm']!=='ed25519') throw new TypeError('VX organization policy signatureAlgorithm must be ed25519.'); const signature=safeSignature(raw['signature']);
  enforceProfile(profile, plugins, designSystems);
  return Object.freeze({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization,profile,...(plugins?{plugins}:{}),...(designSystems?{designSystems}:{}),...(approvals?{approvals}:{}),...(ci?{ci}:{}),signer,signatureAlgorithm:'ed25519',signature});
}

export function validateOrganizationTrustStore(value: unknown): OrganizationTrustStore {
  const raw = record(value, 'organization trust store');
  exact(raw, new Set(['schema', 'trustStoreVersion', 'allowedSigners', 'publicKeys', 'authority', 'transparency', 'release', 'rootCeremony', 'breakGlass', 'recovery', 'transparencyService', 'pluginPublicKeys', 'designSystemPublicKeys']), 'organization trust store');
  if (raw['schema'] !== ORGANIZATION_TRUST_STORE_SCHEMA || raw['trustStoreVersion'] !== 1) {
    throw new TypeError('VX organization trust-store schema/version is unsupported.');
  }
  const allowedSigners = strings(raw['allowedSigners'], 'allowedSigners', 64, 256);
  if (allowedSigners.length === 0) throw new Error('VX organization trust store requires at least one allowed signer.');
  const publicKeys = trustKeyMap(raw['publicKeys'], 'publicKeys', 64, allowedSigners);
  for (const signer of allowedSigners) {
    if (!Object.prototype.hasOwnProperty.call(publicKeys, signer)) {
      throw new Error(`VX organization trust store has no key for allowed signer '${signer}'.`);
    }
  }
  const authority = raw['authority'] === undefined ? undefined : thresholdPolicy(raw['authority'], 'authority', allowedSigners);
  const transparency = raw['transparency'] === undefined ? undefined : witnessTrustPolicy(raw['transparency'], 'transparency');
  const release = raw['release'] === undefined ? undefined : witnessTrustPolicy(raw['release'], 'release');
  const rootCeremony = raw['rootCeremony'] === undefined ? undefined : witnessTrustPolicy(raw['rootCeremony'], 'rootCeremony');
  const breakGlass = raw['breakGlass'] === undefined ? undefined : breakGlassTrustPolicy(raw['breakGlass']);
  const recovery = raw['recovery'] === undefined ? undefined : witnessTrustPolicy(raw['recovery'], 'recovery');
  const transparencyService = raw['transparencyService'] === undefined ? undefined : transparencyServiceTrustPolicy(raw['transparencyService']);
  if (recovery) assertTrustKeySetsDisjoint(publicKeys, recovery.publicKeys, 'authority', 'recovery');
  const pluginPublicKeys = raw['pluginPublicKeys'] === undefined
    ? undefined
    : trustKeyMap(raw['pluginPublicKeys'], 'pluginPublicKeys', 256);
  const designSystemPublicKeys = raw['designSystemPublicKeys'] === undefined
    ? undefined
    : trustKeyMap(raw['designSystemPublicKeys'], 'designSystemPublicKeys', 256);
  return Object.freeze({
    schema: ORGANIZATION_TRUST_STORE_SCHEMA,
    trustStoreVersion: 1,
    allowedSigners: Object.freeze(allowedSigners),
    publicKeys,
    ...(authority ? { authority } : {}),
    ...(transparency ? { transparency } : {}),
    ...(release ? { release } : {}),
    ...(rootCeremony ? { rootCeremony } : {}),
    ...(breakGlass ? { breakGlass } : {}),
    ...(recovery ? { recovery } : {}),
    ...(transparencyService ? { transparencyService } : {}),
    ...(pluginPublicKeys ? { pluginPublicKeys } : {}),
    ...(designSystemPublicKeys ? { designSystemPublicKeys } : {})
  });
}

function thresholdPolicy(value: unknown, label: string, members: readonly string[]): Readonly<{ threshold: number; federation?: OrganizationRegionalQuorumPolicy }> {
  const raw = record(value, label);
  exact(raw, new Set(['threshold','federation']), label);
  const threshold = positiveBounded(raw['threshold'], `${label}.threshold`, members.length);
  const federation = raw['federation'] === undefined ? undefined : regionalQuorumPolicy(raw['federation'], `${label}.federation`, members);
  return Object.freeze({ threshold, ...(federation ? { federation } : {}) });
}

function witnessTrustPolicy(value: unknown, label: 'transparency' | 'release' | 'rootCeremony' | 'recovery'): Readonly<{ threshold: number; publicKeys: Readonly<Record<string, string>>; federation?: OrganizationRegionalQuorumPolicy }> {
  const raw = record(value, label);
  exact(raw, new Set(['threshold','publicKeys','federation']), label);
  const publicKeys = trustKeyMap(raw['publicKeys'], `${label}.publicKeys`, 64);
  const names = Object.keys(publicKeys);
  const threshold = positiveBounded(raw['threshold'], `${label}.threshold`, names.length);
  const federation = raw['federation'] === undefined ? undefined : regionalQuorumPolicy(raw['federation'], `${label}.federation`, names);
  return Object.freeze({ threshold, publicKeys, ...(federation ? { federation } : {}) });
}

function transparencyServiceTrustPolicy(value: unknown): NonNullable<OrganizationTrustStore['transparencyService']> {
  const raw = record(value, 'transparencyService');
  exact(raw, new Set(['threshold','publicKeys','federation','maxLagEntries']), 'transparencyService');
  const publicKeys = trustKeyMap(raw['publicKeys'], 'transparencyService.publicKeys', 64);
  const names = Object.keys(publicKeys);
  const threshold = positiveBounded(raw['threshold'], 'transparencyService.threshold', names.length);
  const federation = raw['federation'] === undefined ? undefined : regionalQuorumPolicy(raw['federation'], 'transparencyService.federation', names);
  const maxLagEntries = positiveBounded(raw['maxLagEntries'], 'transparencyService.maxLagEntries', 1_000_000);
  return Object.freeze({ threshold, publicKeys, maxLagEntries, ...(federation ? { federation } : {}) });
}

function breakGlassTrustPolicy(value: unknown): NonNullable<OrganizationTrustStore['breakGlass']> {
  const raw = record(value, 'breakGlass');
  exact(raw, new Set(['threshold','publicKeys','federation','maxTtlSeconds']), 'breakGlass');
  const publicKeys = trustKeyMap(raw['publicKeys'], 'breakGlass.publicKeys', 64);
  const names = Object.keys(publicKeys);
  const threshold = positiveBounded(raw['threshold'], 'breakGlass.threshold', names.length);
  const federation = raw['federation'] === undefined ? undefined : regionalQuorumPolicy(raw['federation'], 'breakGlass.federation', names);
  const maxTtlSeconds = positiveBounded(raw['maxTtlSeconds'], 'breakGlass.maxTtlSeconds', 24 * 60 * 60);
  return Object.freeze({ threshold, publicKeys, maxTtlSeconds, ...(federation ? { federation } : {}) });
}

function regionalQuorumPolicy(value: unknown, label: string, allowedSigners: readonly string[]): OrganizationRegionalQuorumPolicy {
  const raw = record(value, label);
  exact(raw, new Set(['regionThreshold','regions']), label);
  const regionsRaw = record(raw['regions'], `${label}.regions`);
  const regionNames = Object.keys(regionsRaw);
  if (regionNames.length === 0 || regionNames.length > 32) throw new TypeError(`VX organization ${label}.regions must contain 1..32 regions.`);
  const regions: Record<string, { signers: readonly string[]; threshold: number }> = Object.create(null) as Record<string, { signers: readonly string[]; threshold: number }>;
  const assigned = new Set<string>();
  for (const regionName of regionNames.sort()) {
    if (!IDENT.test(regionName)) throw new TypeError(`VX organization ${label} region '${regionName}' is invalid.`);
    const region = record(regionsRaw[regionName], `${label}.regions.${regionName}`);
    exact(region, new Set(['signers','threshold']), `${label}.regions.${regionName}`);
    const signers = strings(region['signers'], `${label}.regions.${regionName}.signers`, 64, 256);
    if (signers.length === 0) throw new Error(`VX organization ${label} region '${regionName}' requires at least one signer.`);
    for (const signer of signers) {
      if (!allowedSigners.includes(signer)) throw new Error(`VX_GOVERNANCE_FEDERATION_SIGNER_UNKNOWN: Signer '${signer}' in region '${regionName}' is not a member of the parent trust policy.`);
      if (assigned.has(signer)) throw new Error(`VX_GOVERNANCE_FEDERATION_SIGNER_REUSED: Signer '${signer}' cannot count in more than one region.`);
      assigned.add(signer);
    }
    const threshold = positiveBounded(region['threshold'], `${label}.regions.${regionName}.threshold`, signers.length);
    regions[regionName] = Object.freeze({ signers: Object.freeze(signers), threshold });
  }
  const regionThreshold = positiveBounded(raw['regionThreshold'], `${label}.regionThreshold`, regionNames.length);
  return Object.freeze({ regionThreshold, regions: Object.freeze(regions) });
}

function trustKeyMap(value: unknown, label: string, maxEntries: number, allowedNames?: readonly string[]): Readonly<Record<string, string>> {
  const keys = record(value, label);
  const descriptors = Object.getOwnPropertyDescriptors(keys);
  const names = Object.keys(descriptors);
  if (names.length === 0 || names.length > maxEntries) {
    throw new TypeError(`VX organization trust store ${label} must contain 1..${maxEntries} public keys.`);
  }
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  const keyOwners = new Map<string, string>();
  for (const [name, descriptor] of Object.entries(descriptors)) {
    if (descriptor.get || descriptor.set) throw new TypeError(`VX organization trust-store key '${name}' cannot be an accessor.`);
    if (!IDENT.test(name)) throw new TypeError(`VX organization trust-store key identity '${name}' is invalid.`);
    if (allowedNames && !allowedNames.includes(name)) throw new Error(`VX organization trust-store key '${name}' is not in allowedSigners.`);
    const publicKey = safePublicKey(descriptor.value, `${label}.${name}`);
    const fingerprint = ed25519PublicKeyFingerprint(publicKey, `${label}.${name}`);
    const existing = keyOwners.get(fingerprint);
    if (existing) throw new Error(`VX_GOVERNANCE_TRUST_KEY_REUSED: Signers '${existing}' and '${name}' in ${label} resolve to the same Ed25519 public key.`);
    keyOwners.set(fingerprint, name);
    out[name] = publicKey;
  }
  return Object.freeze(out);
}

function assertTrustKeySetsDisjoint(left: Readonly<Record<string,string>>, right: Readonly<Record<string,string>>, leftLabel: string, rightLabel: string): void {
  const owners = new Map<string,string>();
  for (const [name,key] of Object.entries(left)) owners.set(ed25519PublicKeyFingerprint(key, `${leftLabel}.${name}`), `${leftLabel}:${name}`);
  for (const [name,key] of Object.entries(right)) {
    const fingerprint = ed25519PublicKeyFingerprint(key, `${rightLabel}.${name}`);
    const existing = owners.get(fingerprint);
    if (existing) throw new Error(`VX_GOVERNANCE_TRUST_DOMAIN_KEY_REUSED: ${existing} and ${rightLabel}:${name} resolve to the same Ed25519 public key.`);
  }
}

function pluginPolicy(value:unknown):NonNullable<OrganizationPolicyDocument['plugins']>{const r=record(value,'plugins');exact(r,new Set(['allowed','denied','allowedCapabilities','deniedCapabilities','allowedPermissions','deniedPermissions','allowedSigners','requireSignatures','requireIntegrityPins','allowLocalPlugins','allowWorkspacePlugins','allowTrustedPlugins','approvalMode']),'plugins');const allowed=ids(r['allowed'],'plugins.allowed');const denied=ids(r['denied'],'plugins.denied');overlap(allowed,denied,'plugin');const allowedCapabilities=enums(r['allowedCapabilities'],CAPABILITIES,'plugins.allowedCapabilities');const deniedCapabilities=enums(r['deniedCapabilities'],CAPABILITIES,'plugins.deniedCapabilities');overlap(allowedCapabilities,deniedCapabilities,'plugin capability');const allowedPermissions=enums(r['allowedPermissions'],PERMISSIONS,'plugins.allowedPermissions');const deniedPermissions=enums(r['deniedPermissions'],PERMISSIONS,'plugins.deniedPermissions');overlap(allowedPermissions,deniedPermissions,'plugin permission');const allowedSigners=stringsOptional(r['allowedSigners'],'plugins.allowedSigners',64,256);const approvalMode=r['approvalMode']===undefined?undefined:safeEnum(r['approvalMode'],new Set(['trusted','all']),'plugins.approvalMode') as 'trusted'|'all';return Object.freeze({...opt('allowed',allowed),...opt('denied',denied),...opt('allowedCapabilities',allowedCapabilities),...opt('deniedCapabilities',deniedCapabilities),...opt('allowedPermissions',allowedPermissions),...opt('deniedPermissions',deniedPermissions),...opt('allowedSigners',allowedSigners),...bools(r,['requireSignatures','requireIntegrityPins','allowLocalPlugins','allowWorkspacePlugins','allowTrustedPlugins']),...(approvalMode?{approvalMode}:{})});}
function designPolicy(value:unknown):NonNullable<OrganizationPolicyDocument['designSystems']>{const r=record(value,'designSystems');exact(r,new Set(['allowed','denied','allowedSourceKinds','deniedSourceKinds','allowedFormats','deniedFormats','allowedSigners','requireLockfile','frozenLockfile','requireSignatures','managedSigningRequired','requireAssetIntegrity','approvalMode','remote']),'designSystems');const allowed=ids(r['allowed'],'designSystems.allowed');const denied=ids(r['denied'],'designSystems.denied');overlap(allowed,denied,'design system');const allowedSourceKinds=enums(r['allowedSourceKinds'],DESIGN_SOURCE_KINDS,'designSystems.allowedSourceKinds');const deniedSourceKinds=enums(r['deniedSourceKinds'],DESIGN_SOURCE_KINDS,'designSystems.deniedSourceKinds');overlap(allowedSourceKinds,deniedSourceKinds,'design-system source kind');const allowedFormats=enums(r['allowedFormats'],FORMATS,'designSystems.allowedFormats');const deniedFormats=enums(r['deniedFormats'],FORMATS,'designSystems.deniedFormats');overlap(allowedFormats,deniedFormats,'design-system format');const allowedSigners=stringsOptional(r['allowedSigners'],'designSystems.allowedSigners',64,256);const approvalMode=r['approvalMode']===undefined?undefined:safeEnum(r['approvalMode'],new Set(['remote','all']),'designSystems.approvalMode') as 'remote'|'all';const remote=r['remote']===undefined?undefined:remotePolicy(r['remote']);return Object.freeze({...opt('allowed',allowed),...opt('denied',denied),...opt('allowedSourceKinds',allowedSourceKinds),...opt('deniedSourceKinds',deniedSourceKinds),...opt('allowedFormats',allowedFormats),...opt('deniedFormats',deniedFormats),...opt('allowedSigners',allowedSigners),...bools(r,['requireLockfile','frozenLockfile','requireSignatures','managedSigningRequired','requireAssetIntegrity']),...(approvalMode?{approvalMode}:{}),...(remote?{remote}:{})});}
function remotePolicy(value:unknown):NonNullable<NonNullable<OrganizationPolicyDocument['designSystems']>['remote']>{const r=record(value,'designSystems.remote');exact(r,new Set(['enabled','allowedHosts','deniedHosts','allowPrivateNetwork','maxBytes','timeoutMs','offline']),'designSystems.remote');const allowedHosts=hosts(r['allowedHosts'],'allowedHosts');const deniedHosts=hosts(r['deniedHosts'],'deniedHosts');overlap(allowedHosts,deniedHosts,'remote host');const maxBytes=boundedOptional(r['maxBytes'],1024,16*1024*1024,'maxBytes');const timeoutMs=boundedOptional(r['timeoutMs'],250,30000,'timeoutMs');return Object.freeze({...opt('allowedHosts',allowedHosts),...opt('deniedHosts',deniedHosts),...bools(r,['enabled','allowPrivateNetwork','offline']),...(maxBytes?{maxBytes}:{}),...(timeoutMs?{timeoutMs}:{})});}
function approvalPolicy(value:unknown):NonNullable<OrganizationPolicyDocument['approvals']>{const r=record(value,'approvals');exact(r,new Set(['plugins','designSystems']),'approvals');const plugins=r['plugins']===undefined?undefined:approvalRecord(r['plugins'],'plugin',true);const designSystems=r['designSystems']===undefined?undefined:approvalRecord(r['designSystems'],'design system',false);return Object.freeze({...opt('plugins',plugins),...opt('designSystems',designSystems)});}
function approvalRecord(value:unknown,label:string,plugin:boolean):Readonly<Record<string,unknown>>{const r=record(value,`${label} approvals`);if(Object.keys(r).length>2048)throw new Error(`VX organization ${label} approvals exceed 2048 entries.`);const out:Record<string,unknown>=Object.create(null);for(const [name,v] of Object.entries(r)){if(!IDENT.test(name))throw new TypeError(`VX organization ${label} approval identity '${name}' is invalid.`);const a=record(v,`${label} approval '${name}'`);exact(a,plugin?new Set(['version','integrity','execution']):new Set(['version','revision','sourceIntegrity']),`${label} approval '${name}'`);const entry:Record<string,string>={};if(a['version']!==undefined){const version=safeText(a['version'],'version',128);if(!SEMVER.test(version))throw new TypeError(`VX organization ${label} approval '${name}' has invalid version.`);entry['version']=version;}if(plugin){if(a['integrity']!==undefined){const integrity=safeText(a['integrity'],'integrity',256);if(!INTEGRITY.test(integrity))throw new TypeError(`VX organization plugin approval '${name}' has invalid integrity.`);entry['integrity']=integrity;}if(a['execution']!==undefined){const execution=safeEnum(a['execution'],new Set(['sandboxed','trusted']),'execution') as PluginExecutionMode;entry['execution']=execution;}}else{for(const key of ['revision','sourceIntegrity'] as const)if(a[key]!==undefined){const integrity=safeText(a[key],key,256);if(!INTEGRITY.test(integrity))throw new TypeError(`VX organization design-system approval '${name}' has invalid ${key}.`);entry[key]=integrity;}}out[name]=Object.freeze(entry);}return Object.freeze(out);}
function ciPolicy(value:unknown):NonNullable<OrganizationPolicyDocument['ci']>{const r=record(value,'ci');exact(r,new Set(['failOnWarnings','requirePluginVerification','requireDesignSystemVerification']),'ci');return Object.freeze(bools(r,['failOnWarnings','requirePluginVerification','requireDesignSystemVerification']));}
function enforceProfile(profile:OrganizationPolicyDocument['profile'],plugins:OrganizationPolicyDocument['plugins']|undefined,design:OrganizationPolicyDocument['designSystems']|undefined):void{if(profile==='baseline')return;if(plugins?.allowLocalPlugins===true||plugins?.allowWorkspacePlugins===true)throw new Error(`VX organization profile '${profile}' cannot enable local/workspace plugins.`);if(plugins?.requireSignatures===false||plugins?.requireIntegrityPins===false)throw new Error(`VX organization profile '${profile}' cannot disable plugin signatures/integrity pins.`);if(design?.requireLockfile===false||design?.frozenLockfile===false||design?.requireSignatures===false||design?.managedSigningRequired===false||design?.requireAssetIntegrity===false)throw new Error(`VX organization profile '${profile}' cannot disable design-system lock/signature/managed-signing/asset-integrity requirements.`);if(design?.allowedSourceKinds?.includes('inline'))throw new Error(`VX organization profile '${profile}' cannot allow inline design-system sources.`);if(design?.remote?.allowPrivateNetwork===true)throw new Error(`VX organization profile '${profile}' cannot allow private-network design-system acquisition.`);if(profile==='locked-down'){if(plugins?.allowTrustedPlugins===true)throw new Error('VX locked-down profile cannot allow trusted in-process plugins.');if(design?.allowedSourceKinds?.includes('remote'))throw new Error('VX locked-down profile cannot allow remote design-system sources.');if(design?.remote?.enabled===true)throw new Error('VX locked-down profile cannot enable remote design-system acquisition.');}}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX organization ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX organization ${label} must use a plain object prototype.`);for(const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(value))){if(d.get||d.set)throw new TypeError(`VX organization ${label} field '${k}' cannot be an accessor.`);}return value as Record<string,unknown>;}
function exact(r:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const k of Object.keys(r))if(!allowed.has(k))throw new TypeError(`Unknown VX organization ${label} field '${k}'.`);}
function safeText(v:unknown,label:string,max:number):string{if(typeof v!=='string'||!v.trim()||v.length>max||/[\0\r\n]/u.test(v))throw new TypeError(`VX organization ${label} is invalid.`);return v;}
function safeSignature(v:unknown):string{const s=safeText(v,'signature',16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(s)||Buffer.from(s,'base64').length!==64)throw new TypeError('VX organization policy signature is invalid.');return s;}
function safeEnum(v:unknown,set:ReadonlySet<string>,label:string):string{if(typeof v!=='string'||!set.has(v))throw new TypeError(`VX organization ${label} '${String(v)}' is unsupported.`);return v;}
function strings(v:unknown,label:string,maxItems:number,maxLen:number):string[]{if(!Array.isArray(v)||v.length>maxItems)throw new TypeError(`VX organization ${label} must be an array with at most ${maxItems} entries.`);const out=v.map((x)=>safeText(x,label,maxLen));if(new Set(out).size!==out.length)throw new Error(`VX organization ${label} contains duplicates.`);return out;}
function stringsOptional(v:unknown,label:string,maxItems:number,maxLen:number):string[]|undefined{return v===undefined?undefined:strings(v,label,maxItems,maxLen);}
function ids(v:unknown,label:string):string[]|undefined{const out=stringsOptional(v,label,2048,256);if(out)for(const x of out)if(!IDENT.test(x))throw new TypeError(`VX organization ${label} contains invalid identity '${x}'.`);return out;}
function enums<T extends string>(v:unknown,set:ReadonlySet<T>,label:string):T[]|undefined{const out=stringsOptional(v,label,64,128);if(!out)return undefined;for(const x of out)if(!set.has(x as T))throw new TypeError(`VX organization ${label} contains unsupported value '${x}'.`);return out as T[];}
function hosts(v:unknown,label:string):string[]|undefined{const out=stringsOptional(v,label,64,253);if(out)for(const h of out)if(h!==h.toLowerCase()||h.includes('*')||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/u.test(h))throw new TypeError(`VX organization ${label} contains invalid exact host '${h}'.`);return out;}
function overlap(a:readonly string[]|undefined,b:readonly string[]|undefined,label:string):void{if(a&&b){const right=new Set(b);const x=a.find((v)=>right.has(v));if(x)throw new Error(`VX organization ${label} '${x}' is both allowed and denied.`);}}
function bools(r:Record<string,unknown>,keys:readonly string[]):Record<string,boolean>{const out:Record<string,boolean>={};for(const k of keys)if(r[k]!==undefined){if(typeof r[k]!=='boolean')throw new TypeError(`VX organization ${k} must be boolean.`);out[k]=r[k] as boolean;}return out;}
function boundedOptional(v:unknown,min:number,max:number,label:string):number|undefined{if(v===undefined)return undefined;if(!Number.isSafeInteger(v)||Number(v)<min||Number(v)>max)throw new TypeError(`VX organization ${label} must be between ${min} and ${max}.`);return Number(v);}
function positiveBounded(v:unknown,label:string,max:number):number{if(!Number.isSafeInteger(v)||Number(v)<1||Number(v)>max)throw new TypeError(`VX organization ${label} must be between 1 and ${max}.`);return Number(v);}
function opt<T>(key:string,value:T|undefined):Record<string,T>{return value===undefined?{}:{[key]:value};}

function ed25519PublicKeyFingerprint(publicKey: string, label: string): string {
  try {
    const key = createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'ed25519') throw new TypeError(`VX organization ${label} must be an Ed25519 public key.`);
    const der = key.export({ type: 'spki', format: 'der' });
    return createHash('sha256').update(der).digest('hex');
  } catch (error) {
    if (error instanceof TypeError && error.message.startsWith('VX organization ')) throw error;
    throw new TypeError(`VX organization ${label} is not a valid Ed25519 public key.`);
  }
}

function safePublicKey(v:unknown,label:string):string{if(typeof v!=='string'||!v.trim()||v.length>65536||v.includes('\0')||!v.includes('-----BEGIN PUBLIC KEY-----')||!v.includes('-----END PUBLIC KEY-----'))throw new TypeError(`VX organization ${label} is invalid.`);return v;}
