import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicalizeDesignSystemValue } from '../packages/design-system/dist/index.js';
import { materializePluginDesignSystemPublication, resolveActiveDesignSystem } from '../packages/core/dist/design-system-provider.js';
import { createDesignSystemAttestation, createDesignSystemLockfile, signDesignSystemAttestation, writeDesignSystemLockfile } from '../packages/design-system-security/dist/index.js';
import { signOrganizationPolicyDraft } from '../packages/governance/dist/index.js';

const system = Object.freeze({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1,
  name: '@acme/plugin-design', version: '1.0.0',
  tokens: Object.freeze({ 'color.brand': Object.freeze({ kind: 'color', value: '#3366ff' }) })
});
const mappings = Object.freeze([]);
const revision = `sha256-${createHash('sha256').update(canonicalizeDesignSystemValue({ system, mappings })).digest('base64')}`;
const publication = Object.freeze({
  plugin: '@acme/design-plugin',
  provenance: Object.freeze({
    name: '@acme/design-plugin', version: '2.1.0', execution: 'sandboxed', deterministic: true,
    source: '@acme/design-plugin', sourceKind: 'package', packageVersion: '2.1.0', detachedManifest: true,
    sourceIntegrity: `sha512-${Buffer.alloc(64, 7).toString('base64')}`,
    manifestIntegrity: `sha512-${Buffer.alloc(64, 7).toString('base64')}`,
    signer: 'org:plugin'
  }),
  system, mappings, revision
});

const loaded = materializePluginDesignSystemPublication(publication);
assert.equal(loaded.result.system.name, system.name);
assert.match(loaded.sourceId, /^plugin\/[a-f0-9]{64}$/);
assert.equal(loaded.result.metadata.id, 'plugin:@acme/design-plugin');

const root = mkdtempSync(join(tmpdir(), 'vx-p01-'));
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const payload = createDesignSystemAttestation({ sourcePath: loaded.sourceId, source: loaded.source, result: loaded.result });
const signed = signDesignSystemAttestation(payload, { signer: 'org:design', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: loaded.sourceId, configuredFormat: 'vx-ir', attestation: signed }]));
const policy = {
  requireLockfile: true, frozenLockfile: true, requireSignatures: true,
  allowedSourceKinds: ['plugin'], allowedFormats: ['vx-ir'], allowedDesignSystems: [system.name],
  allowedSigners: ['org:design'], publicKeys: { 'org:design': publicKey.export({ type: 'spki', format: 'pem' }).toString() }
};
const active = resolveActiveDesignSystem(undefined, undefined, [publication], policy, root);
assert.equal(active?.tokens?.['color.brand'], '#3366ff');

const drifted = Object.freeze({ ...publication, provenance: Object.freeze({ ...publication.provenance, sourceIntegrity: `sha512-${Buffer.alloc(64, 8).toString('base64')}` }) });
assert.throws(() => resolveActiveDesignSystem(undefined, undefined, [drifted], policy, root), /VX_DESIGN_LOCK_MISMATCH/);
assert.throws(() => resolveActiveDesignSystem({ name: '@acme/inline', tokens: { x: 'red' } }, undefined, [], policy, root), /SOURCE_DENIED/);
assert.throws(() => resolveActiveDesignSystem({ name: '@acme/inline', tokens: { x: 'red' } }, undefined, [], { allowedSourceKinds: ['inline'], requireLockfile: true }, root), /INLINE_UNATTESTABLE/);
assert.throws(() => resolveActiveDesignSystem({ name: '@acme/inline', tokens: { x: 'red; background:url\(https:\/\/evil.example\)' } }, undefined, []), /unsafe CSS scalar/);
assert.throws(() => materializePluginDesignSystemPublication({ ...publication, plugin: '@acme/other' }), /PROVENANCE_MISMATCH/);
assert.throws(() => materializePluginDesignSystemPublication({ ...publication, revision: `sha256-${Buffer.alloc(32).toString('base64')}` }), /REVISION_MISMATCH/);

const { privateKey: orgKey } = generateKeyPairSync('ed25519');
assert.throws(() => signOrganizationPolicyDraft({
  schema: 'https://vx.veellv.tech/schemas/organization-policy/v1', policyVersion: 1,
  organization: 'acme', profile: 'strict', designSystems: { allowedSourceKinds: ['inline'] }
}, 'org:root', orgKey.export({ type: 'pkcs8', format: 'pem' }).toString()), /cannot allow inline/);

console.log('P0.1 unified design-system trust boundary: PASS');
