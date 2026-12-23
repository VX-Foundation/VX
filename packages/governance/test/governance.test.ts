import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  ORGANIZATION_POLICY_BUNDLE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  ORGANIZATION_POLICY_SCHEMA,
  ORGANIZATION_TRUST_STORE_SCHEMA,
  applyOrganizationPolicy,
  assertGovernanceStateMatches,
  createOrganizationGovernanceEvidenceBundle,
  createOrganizationGovernanceHistoryRecord,
  loadOrganizationPolicy,
  organizationPolicyBundleHash,
  organizationPolicyFingerprint,
  organizationTrustStoreFingerprint,
  parseStrictGovernanceJson,
  signOrganizationPolicyBundleDraft,
  signOrganizationPolicyDraft,
  verifyOrganizationGovernanceEvidenceBundle,
  verifyOrganizationGovernanceHistory,
  verifyOrganizationPolicyDistribution
} from '../src/index.js';

function fixture(profile: 'baseline'|'strict'|'locked-down' = 'strict') {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const draft = {
    schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile,
    plugins: { denied: ['evil-plugin'], allowedCapabilities: ['build','emit-file'], allowedPermissions: ['read-project','write-output'], allowedSigners: ['acme-plugin'], requireSignatures: true, requireIntegrityPins: true, allowLocalPlugins: false, allowWorkspacePlugins: false, allowTrustedPlugins: profile !== 'locked-down', approvalMode: profile === 'locked-down' ? 'all' : 'trusted' },
    designSystems: { denied: ['evil-design'], allowedFormats: ['dtcg'], allowedSigners: ['acme-design'], requireLockfile: true, frozenLockfile: true, requireSignatures: true, approvalMode: 'all', remote: { enabled: profile !== 'locked-down', allowedHosts: ['design.acme.test'], allowPrivateNetwork: false } },
    approvals: { plugins: { good: { version: '1.0.0', integrity: 'sha512-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==' } }, designSystems: { '@acme/design': { version: '1.0.0' } } },
    ci: { failOnWarnings: true, requirePluginVerification: true, requireDesignSystemVerification: true }
  } as const;
  const signed = signOrganizationPolicyDraft(draft, 'org-security', privateKey.export({type:'pkcs8',format:'pem'}).toString());
  const artifactKey = publicKey.export({type:'spki',format:'pem'}).toString();
  const trust = { schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1, allowedSigners: ['org-security'], publicKeys: { 'org-security': artifactKey }, pluginPublicKeys: { 'acme-plugin': artifactKey }, designSystemPublicKeys: { 'acme-design': artifactKey } };
  return { signed, trust };
}

describe('organization governance', () => {
  it('loads a signed external policy and makes project policy only more restrictive', () => {
    const root=mkdtempSync(join(tmpdir(),'vx-project-')); const authority=mkdtempSync(join(tmpdir(),'vx-authority-')); const {signed,trust}=fixture('strict');
    const policy=join(authority,'policy.json'), trustFile=join(authority,'trust.json'); writeFileSync(policy,JSON.stringify(signed)); writeFileSync(trustFile,JSON.stringify(trust));
    const loaded=loadOrganizationPolicy(root, undefined, {VX_ORGANIZATION_POLICY_FILE:policy,VX_ORGANIZATION_TRUST_STORE_FILE:trustFile,VX_ORGANIZATION_POLICY_REQUIRED:'1'}); expect(loaded?.policy.organization).toBe('Acme');
    const effective=applyOrganizationPolicy({plugins:{allowLocalPlugins:true,allowWorkspacePlugins:true,allowedCapabilities:['build','adapter']},designSystems:{remote:{enabled:true,allowedHosts:['design.acme.test'],allowPrivateNetwork:true}},governance:loaded!});
    expect(effective.plugins.allowLocalPlugins).toBe(false); expect(effective.plugins.allowWorkspacePlugins).toBe(false); expect(effective.plugins.allowedCapabilities).toEqual(['build']); expect(effective.plugins.requireIntegrityPins).toBe(true);
    expect(effective.plugins.publicKeys?.['acme-plugin']).toBe(trust.pluginPublicKeys['acme-plugin']);
    expect(effective.designSystems.publicKeys?.['acme-design']).toBe(trust.designSystemPublicKeys['acme-design']);
    expect(effective.designSystems.frozenLockfile).toBe(true); expect(effective.designSystems.remote?.allowPrivateNetwork).toBe(false);
  });

  it('pins artifact trust roots outside project control', () => {
    const root=mkdtempSync(join(tmpdir(),'vx-project-')); const authority=mkdtempSync(join(tmpdir(),'vx-authority-')); const {signed,trust}=fixture('strict');
    const policy=join(authority,'p.json'), t=join(authority,'t.json'); writeFileSync(policy,JSON.stringify(signed)); writeFileSync(t,JSON.stringify(trust));
    const loaded=loadOrganizationPolicy(root,undefined,{VX_ORGANIZATION_POLICY_FILE:policy,VX_ORGANIZATION_TRUST_STORE_FILE:t})!;
    const effective=applyOrganizationPolicy({plugins:{publicKeys:{'acme-plugin':'-----BEGIN PUBLIC KEY-----\nPROJECT\n-----END PUBLIC KEY-----'}},designSystems:{publicKeys:{'acme-design':'-----BEGIN PUBLIC KEY-----\nPROJECT\n-----END PUBLIC KEY-----'}},governance:loaded});
    expect(effective.plugins.publicKeys?.['acme-plugin']).toBe(trust.pluginPublicKeys['acme-plugin']);
    expect(effective.designSystems.publicKeys?.['acme-design']).toBe(trust.designSystemPublicKeys['acme-design']);
  });

  it('rejects strict external authority files located inside the project', () => {
    const root=mkdtempSync(join(tmpdir(),'vx-project-')); const {signed,trust}=fixture('strict');
    const policy=join(root,'policy.json'), t=join(root,'trust.json'); writeFileSync(policy,JSON.stringify(signed)); writeFileSync(t,JSON.stringify(trust));
    expect(()=>loadOrganizationPolicy(root,undefined,{VX_ORGANIZATION_POLICY_FILE:policy,VX_ORGANIZATION_TRUST_STORE_FILE:t})).toThrow(/EXTERNAL_AUTHORITY_INSIDE_PROJECT/);
  });
  it('rejects relative paths for external authority', () => {
    const root=mkdtempSync(join(tmpdir(),'vx-project-'));
    expect(()=>loadOrganizationPolicy(root,undefined,{VX_ORGANIZATION_POLICY_FILE:'policy.json',VX_ORGANIZATION_TRUST_STORE_FILE:'trust.json'})).toThrow(/EXTERNAL_PATH_ABSOLUTE_REQUIRED/);
  });
  it('rejects duplicate JSON keys', () => { expect(()=>parseStrictGovernanceJson('{"profile":"strict","profile":"baseline"}')).toThrow(/DUPLICATE_KEY/); });
  it('rejects a project approval conflicting with the signed approval', () => { const {signed,trust}=fixture(); const root=mkdtempSync(join(tmpdir(),'vx-project-')); const authority=mkdtempSync(join(tmpdir(),'vx-authority-')); const policy=join(authority,'p.json'), t=join(authority,'t.json');writeFileSync(policy,JSON.stringify(signed));writeFileSync(t,JSON.stringify(trust));const loaded=loadOrganizationPolicy(root,undefined,{VX_ORGANIZATION_POLICY_FILE:policy,VX_ORGANIZATION_TRUST_STORE_FILE:t})!; expect(()=>applyOrganizationPolicy({plugins:{approvals:{good:{version:'2.0.0'}}},governance:loaded})).toThrow(/APPROVAL_CONFLICT/); });
});


describe('enterprise governance distribution', () => {
  it('rotates trust roots only through a bundle signed by the previous authority', () => {
    const a = generateKeyPairSync('ed25519');
    const b = generateKeyPairSync('ed25519');
    const aPrivate = a.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const aPublic = a.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const bPrivate = b.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const bPublic = b.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const bootstrap = { schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1, allowedSigners: ['root-a'], publicKeys: { 'root-a': aPublic } } as const;
    const policy1 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-a', aPrivate);
    const bundle1 = signOrganizationPolicyBundleDraft({
      schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 1, trustEpoch: 1,
      issuedAt: '2026-08-11T12:00:00.000Z', policy: policy1, trustStore: bootstrap
    }, 'root-a', aPrivate);
    const trust2 = { schema: ORGANIZATION_TRUST_STORE_SCHEMA, trustStoreVersion: 1, allowedSigners: ['root-b'], publicKeys: { 'root-b': bPublic } } as const;
    const policy2 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-b', bPrivate);
    const bundle2 = signOrganizationPolicyBundleDraft({
      schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 2, trustEpoch: 2,
      issuedAt: '2026-08-11T12:05:00.000Z', previousBundleHash: organizationPolicyBundleHash(bundle1), policy: policy2, trustStore: trust2
    }, 'root-a', aPrivate);
    const policy3 = signOrganizationPolicyDraft({ schema: ORGANIZATION_POLICY_SCHEMA, policyVersion: 1, organization: 'Acme', profile: 'strict' }, 'root-b', bPrivate);
    const bundle3 = signOrganizationPolicyBundleDraft({
      schema: ORGANIZATION_POLICY_BUNDLE_SCHEMA, bundleVersion: 1, organization: 'Acme', policyEpoch: 3, trustEpoch: 2,
      issuedAt: '2026-08-11T12:10:00.000Z', previousBundleHash: organizationPolicyBundleHash(bundle2), policy: policy3, trustStore: trust2
    }, 'root-b', bPrivate);
    const distribution = { schema: ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA, distributionVersion: 1, organization: 'Acme', bundles: [bundle1, bundle2, bundle3] } as const;
    const verified = verifyOrganizationPolicyDistribution(distribution, { bootstrapTrustStore: bootstrap, now: new Date('2026-08-11T12:11:00.000Z') });
    expect(verified.latest.policyEpoch).toBe(3);
    expect(verified.latest.trustEpoch).toBe(2);
    expect(verified.latest.signer).toBe('root-b');
  });

  it('denies a forged trust-root rotation signed only by the candidate root', () => {
    const a = generateKeyPairSync('ed25519'); const b = generateKeyPairSync('ed25519');
    const aPrivate=a.privateKey.export({type:'pkcs8',format:'pem'}).toString(), aPublic=a.publicKey.export({type:'spki',format:'pem'}).toString();
    const bPrivate=b.privateKey.export({type:'pkcs8',format:'pem'}).toString(), bPublic=b.publicKey.export({type:'spki',format:'pem'}).toString();
    const bootstrap={schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,allowedSigners:['root-a'],publicKeys:{'root-a':aPublic}} as const;
    const p1=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root-a',aPrivate);
    const b1=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,issuedAt:'2026-08-11T12:00:00.000Z',policy:p1,trustStore:bootstrap},'root-a',aPrivate);
    const trust2={schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,allowedSigners:['root-b'],publicKeys:{'root-b':bPublic}} as const;
    const p2=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root-b',bPrivate);
    const forged=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:2,trustEpoch:2,issuedAt:'2026-08-11T12:05:00.000Z',previousBundleHash:organizationPolicyBundleHash(b1),policy:p2,trustStore:trust2},'root-b',bPrivate);
    expect(()=>verifyOrganizationPolicyDistribution({schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[b1,forged]},{bootstrapTrustStore:bootstrap})).toThrow(/BUNDLE_SIGNER_DENIED/);
  });

  it('detects rollback, equivocation, and tampering in the external history chain', () => {
    const current = { organization: 'Acme', policyEpoch: 3, trustEpoch: 2, bundleHash: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', policyFingerprint: 'sha256-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=', trustStoreFingerprint: 'sha256-CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC=' };
    const state = { schema: ORGANIZATION_GOVERNANCE_STATE_SCHEMA, stateVersion: 1, ...current, historySequence: 0, historyHead: null, updatedAt: '2026-08-11T12:00:00.000Z' } as const;
    expect(()=>assertGovernanceStateMatches(state,{...current,policyEpoch:2})).toThrow(/ROLLBACK_DENIED/);
    expect(()=>assertGovernanceStateMatches(state,{...current,bundleHash:'sha256-DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD='})).toThrow(/EPOCH_EQUIVOCATION/);
    const record=createOrganizationGovernanceHistoryRecord({sequence:1,recordedAt:'2026-08-11T12:00:00.000Z',event:'bundle-accepted',...current,previousHash:null});
    expect(verifyOrganizationGovernanceHistory([record]).head).toBe(record.hash);
    expect(()=>verifyOrganizationGovernanceHistory([{...record,trustEpoch:3}])).toThrow(/HISTORY_TAMPERED/);
  });

  it('binds CI evidence to the verified distribution and detects evidence edits', () => {
    const a=generateKeyPairSync('ed25519'); const priv=a.privateKey.export({type:'pkcs8',format:'pem'}).toString(), pub=a.publicKey.export({type:'spki',format:'pem'}).toString();
    const trust={schema:ORGANIZATION_TRUST_STORE_SCHEMA,trustStoreVersion:1,allowedSigners:['root'],publicKeys:{root:pub}} as const;
    const policy=signOrganizationPolicyDraft({schema:ORGANIZATION_POLICY_SCHEMA,policyVersion:1,organization:'Acme',profile:'strict'},'root',priv);
    const bundle=signOrganizationPolicyBundleDraft({schema:ORGANIZATION_POLICY_BUNDLE_SCHEMA,bundleVersion:1,organization:'Acme',policyEpoch:1,trustEpoch:1,issuedAt:'2026-08-11T12:00:00.000Z',policy,trustStore:trust},'root',priv);
    const distribution={schema:ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,distributionVersion:1,organization:'Acme',bundles:[bundle]} as const;
    const loaded={policy,trustStore:trust,reference:{distributionFile:'/authority/distribution.json',bootstrapTrustStoreFile:'/authority/bootstrap.json',required:true,source:'environment' as const},fingerprint:organizationPolicyFingerprint(policy),trustStoreFingerprint:organizationTrustStoreFingerprint(trust),bundle,distribution};
    const evidence=createOrganizationGovernanceEvidenceBundle({loaded,generatedAt:'2026-08-11T12:01:00.000Z',checks:[{name:'policy',status:'passed'}]});
    expect(verifyOrganizationGovernanceEvidenceBundle(evidence,{bootstrapTrustStore:trust}).digest).toBe(evidence.digest);
    expect(()=>verifyOrganizationGovernanceEvidenceBundle({...evidence,warnings:['edited']},{bootstrapTrustStore:trust})).toThrow(/EVIDENCE_TAMPERED/);
  });
});
