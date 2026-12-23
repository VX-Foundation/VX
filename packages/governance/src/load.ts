import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve, sep } from 'node:path';
import type { OrganizationPolicyReferenceConfig } from '@vx-foundation/types';
import { parseStrictGovernanceJson } from './json.js';
import { organizationPolicyFingerprint, organizationTrustStoreFingerprint, verifyOrganizationPolicySignature } from './signing.js';
import { validateOrganizationPolicy, validateOrganizationTrustStore } from './validate.js';
import { verifyOrganizationPolicyDistribution } from './bundle.js';
import { assertGovernanceStateMatches, readOrganizationGovernanceHistory, validateOrganizationGovernanceState } from './history.js';
import type { LoadedOrganizationPolicy, OrganizationDistributionReference, OrganizationPolicyReference } from './types.js';

const MAX_POLICY_BYTES = 2 * 1024 * 1024;
const MAX_TRUST_BYTES = 2 * 1024 * 1024;
const MAX_DISTRIBUTION_BYTES = 32 * 1024 * 1024;
const MAX_STATE_BYTES = 256 * 1024;
const MAX_HISTORY_BYTES = 64 * 1024 * 1024;

export interface OrganizationPolicyEnvironment {
  VX_ORGANIZATION_POLICY_FILE?: string;
  VX_ORGANIZATION_TRUST_STORE_FILE?: string;
  VX_ORGANIZATION_POLICY_REQUIRED?: string;
  VX_ORGANIZATION_DISTRIBUTION_FILE?: string;
  VX_ORGANIZATION_BOOTSTRAP_TRUST_STORE_FILE?: string;
  VX_ORGANIZATION_STATE_FILE?: string;
  VX_ORGANIZATION_HISTORY_FILE?: string;
}

export function resolveOrganizationPolicyReference(root:string, config:OrganizationPolicyReferenceConfig|undefined, env:OrganizationPolicyEnvironment=process.env as OrganizationPolicyEnvironment):OrganizationPolicyReference|undefined {
  const externalPolicy=cleanEnv(env.VX_ORGANIZATION_POLICY_FILE); const externalTrust=cleanEnv(env.VX_ORGANIZATION_TRUST_STORE_FILE); const forcedRequired=parseRequired(env.VX_ORGANIZATION_POLICY_REQUIRED);
  if(Boolean(externalPolicy)!==Boolean(externalTrust)) throw new Error('VX_GOVERNANCE_EXTERNAL_REFERENCE_INCOMPLETE: VX_ORGANIZATION_POLICY_FILE and VX_ORGANIZATION_TRUST_STORE_FILE must be configured together.');
  if(externalPolicy&&externalTrust){
    if(!isAbsolute(externalPolicy)||!isAbsolute(externalTrust)) throw new Error('VX_GOVERNANCE_EXTERNAL_PATH_ABSOLUTE_REQUIRED: External organization policy and trust-store paths must be absolute.');
    return Object.freeze({policyFile:externalPolicy,trustStoreFile:externalTrust,required:forcedRequired??true,source:'environment'});
  }
  if(!config){if(forcedRequired)throw new Error('VX_GOVERNANCE_POLICY_REQUIRED: CI requires an organization policy but no external policy was supplied.');return undefined;}
  validateReferenceConfig(config); const required=forcedRequired??config.required??false; if(!config.policyFile||!config.trustStoreFile){if(required)throw new Error('VX_GOVERNANCE_POLICY_REQUIRED: organizationPolicy requires policyFile and trustStoreFile.');return undefined;}
  return Object.freeze({policyFile:projectPath(root,config.policyFile),trustStoreFile:projectPath(root,config.trustStoreFile),required,source:'project'});
}

export function resolveOrganizationDistributionReference(root: string, env: OrganizationPolicyEnvironment = process.env as OrganizationPolicyEnvironment): OrganizationDistributionReference | undefined {
  const distributionFile = cleanEnv(env.VX_ORGANIZATION_DISTRIBUTION_FILE);
  const bootstrapTrustStoreFile = cleanEnv(env.VX_ORGANIZATION_BOOTSTRAP_TRUST_STORE_FILE);
  const stateFile = cleanEnv(env.VX_ORGANIZATION_STATE_FILE);
  const historyFile = cleanEnv(env.VX_ORGANIZATION_HISTORY_FILE);
  const required = parseRequired(env.VX_ORGANIZATION_POLICY_REQUIRED) ?? true;
  if (!distributionFile && !bootstrapTrustStoreFile && !stateFile && !historyFile) return undefined;
  if (!distributionFile || !bootstrapTrustStoreFile) throw new Error('VX_GOVERNANCE_DISTRIBUTION_REFERENCE_INCOMPLETE: VX_ORGANIZATION_DISTRIBUTION_FILE and VX_ORGANIZATION_BOOTSTRAP_TRUST_STORE_FILE must be configured together.');
  for (const [label, value] of [['distribution', distributionFile], ['bootstrap trust store', bootstrapTrustStoreFile], ['state', stateFile], ['history', historyFile]] as const) {
    if (value && !isAbsolute(value)) throw new Error(`VX_GOVERNANCE_EXTERNAL_PATH_ABSOLUTE_REQUIRED: External organization ${label} path must be absolute.`);
  }
  return Object.freeze({ distributionFile, bootstrapTrustStoreFile, ...(stateFile ? { stateFile } : {}), ...(historyFile ? { historyFile } : {}), required, source: 'environment' });
}

export function loadOrganizationPolicy(root:string, config:OrganizationPolicyReferenceConfig|undefined, env:OrganizationPolicyEnvironment=process.env as OrganizationPolicyEnvironment):LoadedOrganizationPolicy|undefined {
  const distributionReference = resolveOrganizationDistributionReference(root, env);
  const hasLegacyExternal = Boolean(cleanEnv(env.VX_ORGANIZATION_POLICY_FILE) || cleanEnv(env.VX_ORGANIZATION_TRUST_STORE_FILE));
  if (distributionReference && hasLegacyExternal) throw new Error('VX_GOVERNANCE_AUTHORITY_MODE_CONFLICT: Distribution mode cannot be combined with legacy external policy/trust-store mode.');
  if (distributionReference) return loadDistributedOrganizationPolicy(root, distributionReference);

  const reference=resolveOrganizationPolicyReference(root,config,env); if(!reference)return undefined;
  const policyFile=secureFile(root,reference.policyFile,MAX_POLICY_BYTES,reference.source==='environment'); const trustFile=secureFile(root,reference.trustStoreFile,MAX_TRUST_BYTES,reference.source==='environment');
  if(!policyFile||!trustFile){if(reference.required)throw new Error('VX_GOVERNANCE_POLICY_REQUIRED: Organization policy/trust store is missing.');return undefined;}
  const policy=validateOrganizationPolicy(parseStrictGovernanceJson(readFileSync(policyFile,'utf8'))); const trustStore=validateOrganizationTrustStore(parseStrictGovernanceJson(readFileSync(trustFile,'utf8')));
  if(reference.source==='project'&&policy.profile!=='baseline') throw new Error(`VX_GOVERNANCE_EXTERNAL_ENFORCEMENT_REQUIRED: Organization profile '${policy.profile}' requires policy and trust store supplied by external environment/CI authority.`);
  if(reference.source==='environment'&&policy.profile!=='baseline') {
    assertOutsideProject(root, policyFile, 'policy');
    assertOutsideProject(root, trustFile, 'trust store');
  }
  verifyLegacyPolicy(policy, trustStore);
  return Object.freeze({policy,trustStore,reference,fingerprint:organizationPolicyFingerprint(policy),trustStoreFingerprint:organizationTrustStoreFingerprint(trustStore)});
}

function loadDistributedOrganizationPolicy(root: string, reference: OrganizationDistributionReference): LoadedOrganizationPolicy {
  const distributionFile = secureFile(root, reference.distributionFile, MAX_DISTRIBUTION_BYTES, true);
  const bootstrapFile = secureFile(root, reference.bootstrapTrustStoreFile, MAX_TRUST_BYTES, true);
  if (!distributionFile || !bootstrapFile) throw new Error('VX_GOVERNANCE_POLICY_REQUIRED: Organization distribution/bootstrap trust store is missing.');
  assertOutsideProject(root, distributionFile, 'distribution');
  assertOutsideProject(root, bootstrapFile, 'bootstrap trust store');
  const bootstrapTrustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(readFileSync(bootstrapFile, 'utf8')));
  const distribution = parseStrictGovernanceJson(readFileSync(distributionFile, 'utf8'));
  const verified = verifyOrganizationPolicyDistribution(distribution, { bootstrapTrustStore, now: new Date() });

  let state;
  let history;
  if (reference.stateFile) {
    const stateFile = secureFile(root, reference.stateFile, MAX_STATE_BYTES, true);
    if (!stateFile) throw new Error('VX_GOVERNANCE_STATE_REQUIRED: Governance state file is missing.');
    assertOutsideProject(root, stateFile, 'state');
    state = validateOrganizationGovernanceState(parseStrictGovernanceJson(readFileSync(stateFile, 'utf8')));
  }
  if (reference.historyFile) {
    const historyFile = secureFile(root, reference.historyFile, MAX_HISTORY_BYTES, true);
    if (!historyFile) throw new Error('VX_GOVERNANCE_HISTORY_REQUIRED: Governance history file is missing.');
    assertOutsideProject(root, historyFile, 'history');
    history = readOrganizationGovernanceHistory(historyFile);
  }
  if (verified.latest.policy.profile !== 'baseline' && (!state || !history)) {
    throw new Error('VX_GOVERNANCE_ENTERPRISE_STATE_REQUIRED: strict/locked-down distribution requires external state and tamper-evident history files.');
  }
  if (state) {
    assertGovernanceStateMatches(state, {
      organization: verified.latest.organization,
      policyEpoch: verified.latest.policyEpoch,
      trustEpoch: verified.latest.trustEpoch,
      bundleHash: verified.bundleHash,
      policyFingerprint: verified.policyFingerprint,
      trustStoreFingerprint: verified.trustStoreFingerprint
    }, history);
  }
  return Object.freeze({
    policy: verified.latest.policy,
    trustStore: verified.latest.trustStore,
    reference,
    fingerprint: verified.policyFingerprint,
    trustStoreFingerprint: verified.trustStoreFingerprint,
    bundle: verified.latest,
    distribution: verified.distribution,
    revocations: verified.revocations,
    ...(state ? { state } : {})
  });
}

function verifyLegacyPolicy(policy: ReturnType<typeof validateOrganizationPolicy>, trustStore: ReturnType<typeof validateOrganizationTrustStore>): void {
  if(!trustStore.allowedSigners.includes(policy.signer))throw new Error(`VX_GOVERNANCE_SIGNER_DENIED: Organization policy signer '${policy.signer}' is not allowed by the trust store.`);
  const key=ownString(trustStore.publicKeys,policy.signer); if(!key)throw new Error(`VX_GOVERNANCE_TRUST_ROOT_MISSING: No public key exists for organization signer '${policy.signer}'.`);
  if(!verifyOrganizationPolicySignature(policy,key))throw new Error('VX_GOVERNANCE_SIGNATURE_INVALID: Organization policy signature verification failed.');
  assertArtifactTrustRoots(policy.plugins?.allowedSigners, trustStore.pluginPublicKeys, 'plugin');
  assertArtifactTrustRoots(policy.designSystems?.allowedSigners, trustStore.designSystemPublicKeys, 'design-system');
}
function validateReferenceConfig(config:OrganizationPolicyReferenceConfig):void{if(!config||typeof config!=='object'||Array.isArray(config))throw new TypeError('VX organizationPolicy must be a plain object.');const p=Object.getPrototypeOf(config);if(p!==Object.prototype&&p!==null)throw new TypeError('VX organizationPolicy must use a plain object prototype.');const allowed=new Set(['policyFile','trustStoreFile','required']);for(const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(config))){if(d.get||d.set)throw new TypeError(`VX organizationPolicy field '${k}' cannot be an accessor.`);if(!allowed.has(k))throw new TypeError(`Unknown VX organizationPolicy field '${k}'.`);}for(const k of ['policyFile','trustStoreFile'] as const)if(config[k]!==undefined)safeProjectRelative(config[k]);if(config.required!==undefined&&typeof config.required!=='boolean')throw new TypeError('VX organizationPolicy.required must be boolean.');}
function projectPath(root:string,relative:string):string{return resolve(realpathSync(resolve(root)),safeProjectRelative(relative));}
function safeProjectRelative(v:string):string{if(typeof v!=='string'||!v||v.length>4096||isAbsolute(v)||v.includes('\\')||v.split('/').includes('..')||/[\0\r\n]/u.test(v))throw new TypeError('VX organizationPolicy paths must be safe project-relative paths.');return v;}
function secureFile(root:string,input:string,max:number,external:boolean):string|undefined{const path=resolve(input);if(!existsSync(path))return undefined;const st=lstatSync(path);if(st.isSymbolicLink()||!st.isFile())throw new Error('VX organization governance inputs must be regular non-symlink files.');if(st.size>max)throw new Error(`VX organization governance input exceeds ${max} bytes.`);const real=realpathSync(path);if(!external){const canonical=realpathSync(resolve(root));if(real!==canonical&&!real.startsWith(`${canonical}${sep}`))throw new Error('VX organization policy path escapes project root.');}return real;}
function ownString(r:Readonly<Record<string,string>>,k:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(r,k))return undefined;const d=Object.getOwnPropertyDescriptor(r,k);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
function cleanEnv(v:string|undefined):string|undefined{if(v===undefined)return undefined;if(!v||v.length>4096||/[\0\r\n]/u.test(v))throw new TypeError('VX organization policy environment path is invalid.');return v;}
function parseRequired(v:string|undefined):boolean|undefined{if(v===undefined)return undefined;if(v==='1'||v==='true')return true;if(v==='0'||v==='false')return false;throw new TypeError('VX_ORGANIZATION_POLICY_REQUIRED must be 1/0/true/false.');}
function assertArtifactTrustRoots(signers: readonly string[] | undefined, keys: Readonly<Record<string, string>> | undefined, kind: 'plugin' | 'design-system'): void { if (!signers) return; for (const signer of signers) if (!ownString(keys ?? {}, signer)) throw new Error(`VX_GOVERNANCE_ARTIFACT_TRUST_ROOT_MISSING: Organization ${kind} signer '${signer}' has no externally pinned public key.`); }
function assertOutsideProject(root: string, file: string, label: string): void { const canonical = realpathSync(resolve(root)); const real = realpathSync(file); if (real === canonical || real.startsWith(`${canonical}${sep}`)) throw new Error(`VX_GOVERNANCE_EXTERNAL_AUTHORITY_INSIDE_PROJECT: External organization ${label} for enterprise governance must reside outside the project root.`); }
