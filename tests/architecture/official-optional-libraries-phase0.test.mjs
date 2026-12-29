import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolve } from 'node:path';
import { scanOfficialOptionalLibraryCoupling } from '../../scripts/architecture/official-optional-libraries-audit.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const baseline = JSON.parse(readFileSync(resolve(root, 'quality/official-optional-libraries/phase0-coupling-baseline.json'), 'utf8'));

test('P0 scanner preserves the historical ceiling while allowing governed extraction and neutral additions', () => {
  const report = scanOfficialOptionalLibraryCoupling(root);
  const baselineSpecific = new Map(baseline.frameworkSpecificFiles.map((entry) => [entry.path, entry]));
  const delivery = JSON.parse(readFileSync(resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json'), 'utf8'));
  const governedSpecific = new Set((delivery.phases ?? []).filter((entry) => entry.id !== 'P0').flatMap((entry) => ['implementation', 'tests', 'docs', 'appsDocs', 'examples'].flatMap((key) => entry[key] ?? [])));
  const governedProductChoiceSpecific = new Set((delivery.phases ?? []).filter((entry) => entry.id !== 'P0').flatMap((entry) => entry.allowedFrameworkSpecificEvidence ?? []));
  const nonFoundation = new Set(['tests', 'docs', 'apps-docs', 'verification-scripts', 'quality', 'release', 'rfcs']);
  for (const current of report.frameworkSpecific) {
    const expected = baselineSpecific.get(current.path);
    if (!expected) {
      const governedNonFoundation = governedSpecific.has(current.path) && nonFoundation.has(current.area);
      const governedProductChoice = governedProductChoiceSpecific.has(current.path) && current.area === 'cli-templates';
      assert.ok(governedNonFoundation || governedProductChoice, `unmapped framework-specific coupling ${current.path}`);
      continue;
    }
    assert.equal(current.area, expected.area);
    for (const framework of current.frameworks) assert.ok(expected.frameworks.includes(framework), `${current.path} gained ${framework}`);
  }
  const governedEvidence = new Set((delivery.phases ?? []).filter((entry) => entry.id !== 'P0').flatMap((entry) => ['implementation', 'tests', 'docs', 'appsDocs', 'examples'].flatMap((key) => entry[key] ?? [])));
  const governedFoundation = new Set((delivery.phases ?? []).filter((entry) => entry.id !== 'P0').flatMap((entry) => entry.implementation ?? []).filter((path) => path.startsWith('packages/') && path.endsWith('.ts')));
  const baselinePaths = new Set(baseline.protocolTouchpoints.map((entry) => entry.path));
  const additions = report.protocolTouchpoints.filter((entry) => !baselinePaths.has(entry.path));
  for (const entry of additions) {
    const allowed = (entry.path.startsWith('packages/') && governedFoundation.has(entry.path))
      || (nonFoundation.has(entry.area) && governedEvidence.has(entry.path));
    assert.ok(allowed, `ungoverned neutral protocol touchpoint ${entry.path}`);
  }
});

test('Pure VX source templates contain no direct React, Vue or Svelte coupling', () => {
  const report = scanOfficialOptionalLibraryCoupling(root);
  assert.deepEqual(report.frameworkSpecific.filter((entry) => entry.path.startsWith('packages/core/templates/')), []);
});

test('P0 records transitive build, dev-server, SSR, hydration and HMR touchpoints', () => {
  const report = scanOfficialOptionalLibraryCoupling(root);
  const paths = new Set(report.protocolTouchpoints.map((entry) => entry.path));
  for (const path of [
    'packages/bundler/src/build.ts',
    'packages/bundler/src/dev-server.ts',
    'packages/compiler/src/codegen/server.ts',
    'packages/compiler/src/codegen/dom-emitter.ts',
    'packages/runtime/src/external-islands.ts',
    'packages/runtime/src/islands.ts',
    'packages/devtools/src/protocol.ts'
  ]) assert.ok(paths.has(path), `missing protocol touchpoint ${path}`);
});

test('every preservation contract has concrete source evidence', () => {
  assert.ok(baseline.contractsToPreserve.length >= 12);
  for (const contract of baseline.contractsToPreserve) {
    assert.ok(contract.id);
    assert.ok(contract.preserve.length > 20);
    assert.ok(contract.futureOwner.length > 3);
    assert.ok(contract.evidence.length > 0);
  }
});
