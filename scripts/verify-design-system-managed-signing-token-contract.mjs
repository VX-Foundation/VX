import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { parse } from '../packages/language/dist/index.js';
import { analyze } from '../packages/compiler/dist/index.js';
import { visualPropertyToCss, UNSAFE_VALUE_SENTINEL } from '../packages/compiler/dist/visual/properties.js';
import { inspectVisualThemeToken } from '../packages/compiler/dist/visual/token-contract.js';
import { emitThemeCss } from '../packages/compiler/dist/visual/resolver-css.js';
import { resolveDesignSystemIR } from '../packages/design-system/dist/index.js';
import {
  assertDesignSystemSigningMode,
  createDesignSystemAttestation,
  signDesignSystemAttestationWithProvider,
  verifyDesignSystemAttestation
} from '../packages/design-system-security/dist/index.js';
import { applyOrganizationPolicy, createAwsKmsGovernanceSigningProvider, validateOrganizationPolicy } from '../packages/governance/dist/index.js';

const pair = generateKeyPairSync('ed25519');
const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const result = {
  metadata: { id: 'vx-ir', format: 'vx-ir', source: 'design.json', pipelineVersion: 1 },
  system: { name: '@acme/typed', version: '1.0.0' },
  revision: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
};
const payload = createDesignSystemAttestation({ sourcePath: 'design.json', source: '{"ok":true}', result });
const managed = createAwsKmsGovernanceSigningProvider({
  signer: 'design-prod',
  keyId: 'arn:aws:kms:example:key/design-prod',
  publicKey,
  client: {
    async signEd25519(input) {
      return { keyId: input.keyId, signature: cryptoSign(null, Buffer.from(input.payload), pair.privateKey) };
    }
  }
});
const signed = await signDesignSystemAttestationWithProvider(payload, managed);
assert.equal(signed.signer, 'design-prod');
assert.equal(verifyDesignSystemAttestation(signed, publicKey), true);

const wrongKeyIdProvider = createAwsKmsGovernanceSigningProvider({
  signer: 'design-prod',
  keyId: 'expected-key',
  publicKey,
  client: { async signEd25519(input) { return { keyId: 'substituted-key', signature: cryptoSign(null, Buffer.from(input.payload), pair.privateKey) }; } }
});
await assert.rejects(() => signDesignSystemAttestationWithProvider(payload, wrongKeyIdProvider), /KEY_MISMATCH/);

assert.throws(() => assertDesignSystemSigningMode({ requireSignatures: true, managedSigningRequired: true }, 'local-key'), /MANAGED_SIGNING_REQUIRED/);
assert.throws(() => assertDesignSystemSigningMode({ requireSignatures: true, managedSigningRequired: true }, 'unsigned'), /MANAGED_SIGNING_REQUIRED/);
assert.doesNotThrow(() => assertDesignSystemSigningMode({ requireSignatures: true, managedSigningRequired: true }, 'provider'));
assert.doesNotThrow(() => assertDesignSystemSigningMode({ requireSignatures: true }, 'local-key'));

const applied = applyOrganizationPolicy({
  governance: {
    policy: { profile: 'strict' },
    trustStore: {},
    reference: { policyFile: 'policy.json', trustStoreFile: 'trust.json', required: true, source: 'project' },
    fingerprint: 'sha256-test'
  }
});
assert.equal(applied.designSystems.managedSigningRequired, true);
assert.equal(applied.designSystems.requireSignatures, true);

const validatedManagedBaselinePolicy = validateOrganizationPolicy({ schema: 'https://vx.veellv.tech/schemas/organization-policy/v1', policyVersion: 1, organization: 'acme', profile: 'baseline', designSystems: { managedSigningRequired: true }, signer: 'policy-root', signatureAlgorithm: 'ed25519', signature: Buffer.alloc(64).toString('base64') });
assert.equal(validatedManagedBaselinePolicy.designSystems?.managedSigningRequired, true);

const centrallyManagedBaseline = applyOrganizationPolicy({
  governance: {
    policy: validatedManagedBaselinePolicy,
    trustStore: {},
    reference: { policyFile: 'policy.json', trustStoreFile: 'trust.json', required: false, source: 'project' },
    fingerprint: 'sha256-test-baseline-managed'
  }
});
assert.equal(centrallyManagedBaseline.designSystems.managedSigningRequired, true);

const ir = {
  schema: 'https://vx.veellv.tech/schemas/design-system/v1',
  schemaVersion: 1,
  name: '@acme/typed',
  version: '1.0.0',
  tokens: {
    'color.brand': { kind: 'color', value: '#3366ff' },
    'space.md': { kind: 'dimension', value: '1rem' },
    'image.remote': { kind: 'string', value: 'url(https://example.invalid/a.png)' },
    'brand.alias': { ref: 'color.brand' }
  },
  roles: {
    good: { category: 'semantic', properties: { surface: 'theme.color.brand', gap: 'theme.space.md' } },
    badKind: { category: 'semantic', properties: { gap: 'theme.color.brand' } },
    badResource: { category: 'semantic', properties: { backgroundImage: 'theme.image.remote' } }
  }
};

assert.throws(() => resolveDesignSystemIR({
  ...ir,
  tokens: {
    'color.brand': { kind: 'color', value: '#3366ff' },
    'color-brand': { kind: 'color', value: '#ff3366' }
  },
  roles: {}
}), /VX_DESIGN_TOKEN_CSS_VARIABLE_COLLISION/);

assert.throws(() => emitThemeCss({ name: 'legacy-collision', tokens: { 'color.brand': '#3366ff', 'color-brand': '#ff3366' } }), /VX_VISUAL_TOKEN_CSS_VARIABLE_COLLISION/);

const resolved = resolveDesignSystemIR(ir);
assert.equal(resolved.visual.tokenKinds['color.brand'], 'color');
assert.equal(resolved.visual.tokenKinds['brand.alias'], 'color');
assert.deepEqual(inspectVisualThemeToken('surface', 'theme.color.brand', resolved.visual).reference, { name: 'color.brand', kind: 'color' });
assert.equal(inspectVisualThemeToken('gap', 'theme.color.brand', resolved.visual).issue?.code, 'VX_VISUAL_TOKEN_KIND_MISMATCH');
assert.equal(inspectVisualThemeToken('backgroundImage', 'theme.image.remote', resolved.visual).issue?.code, 'VX_VISUAL_TOKEN_UNTYPED_PROPERTY');
assert.equal(visualPropertyToCss('surface', 'theme.color.brand')?.[0]?.value, 'var(--vx-color-brand)');
assert.equal(visualPropertyToCss('backgroundImage', 'var(--vx-image-remote)')?.[0]?.value, UNSAFE_VALUE_SENTINEL);
assert.equal(visualPropertyToCss('backgroundImage', 'url(var(--vx-image-remote))')?.[0]?.value, UNSAFE_VALUE_SENTINEL);
assert.equal(visualPropertyToCss('backgroundImage', 'var(/**/--vx-image-remote)')?.[0]?.value, UNSAFE_VALUE_SENTINEL);
assert.equal(visualPropertyToCss('transform', 'translateX(var( --vx-space-md))')?.[0]?.value, UNSAFE_VALUE_SENTINEL);

const goodAst = parse('#view\n  Button("ok") @good\n#end view', 'typed-good.vx');
assert.deepEqual(goodAst.diagnostics, []);
const goodAnalysis = analyze(goodAst.ast, { designSystem: resolved.visual });
assert.deepEqual(goodAnalysis.diagnostics, []);
const semantic = goodAnalysis.visual?.nodes[0]?.semantic;
assert.equal(semantic?.properties.find((property) => property.name === 'surface')?.tokenKind, 'color');
assert.equal(semantic?.properties.find((property) => property.name === 'gap')?.tokenKind, 'dimension');

const badKindAst = parse('#view\n  Button("bad") @badKind\n#end view', 'typed-bad-kind.vx');
const badKindAnalysis = analyze(badKindAst.ast, { designSystem: resolved.visual });
assert(badKindAnalysis.diagnostics.some((d) => d.code === 'VX_VISUAL_TOKEN_KIND_MISMATCH'));

const badResourceAst = parse('#view\n  Button("bad") @badResource\n#end view', 'typed-bad-resource.vx');
const badResourceAnalysis = analyze(badResourceAst.ast, { designSystem: resolved.visual });
assert(badResourceAnalysis.diagnostics.some((d) => d.code === 'VX_VISUAL_TOKEN_UNTYPED_PROPERTY'));

console.log('VX Design System P1 managed signing + typed compiler contract verification passed.');
