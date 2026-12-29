import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  APPLICATION_DEPENDENCY_SECTIONS,
  loadOfficialExternalFrameworkDependencyPolicies,
  validateApplicationDependencyIsolation,
  verifyWorkspaceDependencyIsolation
} from '../../scripts/architecture/official-optional-library-dependency-isolation.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const json = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const policies = loadOfficialExternalFrameworkDependencyPolicies(root);
const byPackage = new Map(policies.map((policy) => [policy.integrationPackage, policy]));

test('P10 each official external integration publishes encapsulated technical dependency ownership', () => {
  assert.equal(policies.length, 3);
  for (const policy of policies) {
    assert.ok(policy.integrationPackage.startsWith('@vx-foundation/'));
    assert.ok(policy.encapsulatedDependencies.length > 0);
    const manifest = json(policy.manifestPath);
    for (const dependency of policy.encapsulatedDependencies) assert.ok(manifest.dependencies[dependency], `${policy.integrationPackage} must own ${dependency}`);
  }
});

test('P10 Pure VX manifests contain neither integrations nor encapsulated framework dependencies', () => {
  const manifest = { dependencies: { '@vx-foundation/core': '^0.2.0', '@vx-foundation/runtime': '^0.2.0' }, devDependencies: { typescript: '^5.8.3' } };
  const result = validateApplicationDependencyIsolation(manifest, policies);
  assert.equal(result.valid, true);
  assert.equal(result.mode, 'pure-vx');
  assert.equal(result.selectedIntegration, undefined);
});

test('P10 integrated application exposes only the selected official integration package', () => {
  for (const policy of policies) {
    const manifest = { dependencies: { '@vx-foundation/core': '^0.2.0', [policy.integrationPackage]: '^0.2.0' }, devDependencies: { typescript: '^5.8.3' } };
    const result = validateApplicationDependencyIsolation(manifest, policies);
    assert.equal(result.valid, true, policy.integrationPackage);
    assert.equal(result.mode, 'external-framework');
    assert.equal(result.selectedIntegration, policy.integrationPackage);
  }
});

test('P10 direct technical framework dependencies fail closed in every dependency section', () => {
  for (const policy of policies) {
    for (const section of APPLICATION_DEPENDENCY_SECTIONS) {
      for (const dependency of policy.encapsulatedDependencies) {
        const result = validateApplicationDependencyIsolation({ dependencies: { [policy.integrationPackage]: '^0.2.0' }, [section]: { [dependency]: '1.0.0' } }, policies);
        assert.equal(result.valid, false);
        assert.ok(result.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_DEPENDENCY_LEAK'));
      }
    }
  }
});

test('P10 multiple official integrations fail with the existing exclusivity diagnostic', () => {
  const [first, second] = policies;
  const result = validateApplicationDependencyIsolation({ dependencies: { [first.integrationPackage]: '^0.2.0', [second.integrationPackage]: '^0.2.0' } }, policies);
  assert.equal(result.valid, false);
  assert.ok(result.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_CONFLICT'));
});

test('P10 official integration belongs in application dependencies rather than peer/dev/optional dependencies', () => {
  for (const policy of policies) {
    const result = validateApplicationDependencyIsolation({ devDependencies: { [policy.integrationPackage]: '^0.2.0' } }, policies);
    assert.equal(result.valid, false);
    assert.ok(result.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_INTEGRATION_DEPENDENCY_SECTION_INVALID'));
  }
});

test('P10 all current create-vx source templates are Pure VX and workspace owners do not leak encapsulated dependencies', () => {
  for (const template of ['basic', 'starter', 'fullstack', 'library']) {
    const result = validateApplicationDependencyIsolation(json(`packages/core/templates/${template}/package.json`), policies);
    assert.equal(result.valid, true, template);
    assert.equal(result.mode, 'pure-vx', template);
  }
  assert.deepEqual(verifyWorkspaceDependencyIsolation(root, policies), []);
});

test('P10 dependency isolation does not reintroduce concrete framework catalogs into compiler or bundler', () => {
  const forbidden = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i;
  for (const path of ['packages/compiler/src/components/external-source-ownership.ts', 'packages/bundler/src/interop.ts']) {
    assert.doesNotMatch(readFileSync(resolve(root, path), 'utf8'), forbidden, path);
  }
  assert.equal(byPackage.size, 3);
});
