import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const matrix = json('quality/official-optional-libraries/phase16-compatibility-matrix.json');
const contract = json('quality/official-optional-libraries/phase16-compatibility-matrix-contract.json');

test('P16 covers the four legal application profiles and the full scenario contract', () => {
  assert.deepEqual(matrix.profiles, ['pure-vx', 'react', 'vue', 'svelte']);
  for (const scenario of ['dev-start','dev-hmr','production-build','source-maps','spa','ssr','external-islands','hydration','lazy-hydration','error-boundary','router-navigation','forms','render-fabric','diagnostics','devtools','security-boundary']) assert.ok(matrix.scenarios.includes(scenario), scenario);
  assert.equal(matrix.profiles.length * matrix.scenarios.length, 64);
});

test('P16 requires three real browser engines and separate installed/browser evidence', () => {
  assert.deepEqual(matrix.browserEngines, ['chromium', 'firefox', 'webkit']);
  for (const path of Object.values(matrix.evidence)) assert.ok(existsSync(resolve(root, path)), path);
  assert.equal(matrix.stableEvidence.installedArtifact, 'artifacts/optional-libraries/phase16-installed-evidence.json');
  assert.equal(matrix.stableEvidence.browserArtifact, 'artifacts/optional-libraries/phase16-browser-evidence.json');
  assert.equal(matrix.stableEvidence.integrityRequired, true);
  assert.deepEqual(matrix.stableEvidence.binding, ['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository','matrixDigest','evidenceDigest']);
});

test('P16 negative matrix rejects mixed toolchains and cross-owned sources', () => {
  for (const value of ['react+vue','react+svelte','vue+svelte','react+vue+svelte','react-imports-vue-source','vue-imports-svelte-source','technical-dependency-leak']) assert.ok(matrix.negativeCases.includes(value), value);
  assert.match(read('packages/interop/src/external-framework-state.ts'), /VX_EXTERNAL_FRAMEWORK_CONFLICT/);
  assert.match(read('packages/compiler/src/components/external-source-contract.ts'), /VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER/);
});

test('P16 installed runner uses real adapters and real CLI build/dev contracts', () => {
  const source = read('tests/optional-libraries/run-installed-matrix.mjs');
  for (const token of ['packages/core/dist/cli/cli.js', 'reactExternalFrameworkAdapter', 'vueExternalFrameworkAdapter', 'svelteExternalFrameworkAdapter', "'compile'", "'hmr'", "'source-map'", "'hydration'", 'buildProfile']) assert.ok(source.includes(token), token);
});

test('P16 browser suite exercises each profile plus navigation and lazy activation', () => {
  const source = read('tests/optional-libraries/compatibility.spec.ts');
  for (const token of ["'pure-vx'", "'react'", "'vue'", "'svelte'", 'data-vx-compat-probe', '/about', 'interaction']) assert.ok(source.includes(token), token);
  const config = read('tests/playwright.optional-libraries.config.ts');
  for (const browser of ['Desktop Chrome', 'Desktop Firefox', 'Desktop Safari']) assert.ok(config.includes(browser));
});

test('P16 keeps Router, Forms and Render Fabric as shared VX contracts', () => {
  const runner = read('tests/optional-libraries/run-installed-matrix.mjs');
  for (const token of ['@vx-foundation/router', '@vx-foundation/forms', 'Render Fabric']) assert.ok(runner.includes(token), token);
  for (const pkg of ['react','vue','svelte']) {
    const manifest = json(`packages/${pkg}/package.json`);
    for (const forbidden of ['@vx-foundation/router','@vx-foundation/forms','@vx-foundation/cache']) assert.equal(Boolean(manifest.dependencies?.[forbidden]), false, `${pkg}/${forbidden}`);
  }
});

test('P16 release workflows make Stable evidence non-optional', () => {
  const rootManifest = json('package.json');
  assert.ok(rootManifest.scripts['verify:conformance'].includes('verify:optional-libraries:phase16'));
  assert.ok(rootManifest.scripts['release:stable:check'].includes('phase16.mjs --stable-evidence'));
  const ci = read('.github/workflows/ci.yml');
  const release = read('.github/workflows/release.yml');
  assert.ok(ci.includes('pnpm test:optional-libraries:installed'));
  assert.ok(ci.includes('pnpm test:optional-libraries:browser'));
  assert.ok(!release.includes('VX_OPTIONAL_LIBRARIES_INSTALLED_MATRIX_VERIFIED'));
  assert.ok(!release.includes('VX_OPTIONAL_LIBRARIES_BROWSER_E2E_VERIFIED'));
  assert.ok(release.includes('node scripts/verify-official-optional-libraries-phase16.mjs --stable-evidence'));
  assert.ok(release.includes('phase16-compatibility-evidence'));
  assert.ok(ci.includes('phase16-compatibility-evidence'));
});

test('P16 contract explicitly leaves migration to P17', () => {
  assert.equal(contract.phase, 'P16');
  assert.equal(contract.contract, 'ExternalFrameworkCompatibilityMatrix');
  assert.equal(contract.rules.phase17MigrationNotImplemented, true);
});

test('P16 stable verifier validates evidence cells rather than trusting status flags', () => {
  const verifier = read('scripts/verify-official-optional-libraries-phase16.mjs');
  for (const token of ['validateInstalledEvidence', 'validateBrowserEvidence', 'duplicate cell', 'one result cell per legal profile']) assert.ok(verifier.includes(token), token);
  const runner = read('tests/optional-libraries/run-installed-matrix.mjs');
  assert.ok(runner.includes('cells: results.map'));
});

test('P16 Stable requires authoritative evidence for every declared scenario', () => {
  assert.deepEqual(matrix.scenarioEvidence.installed, ['dev-start','production-build','source-maps','diagnostics','security-boundary']);
  assert.deepEqual(matrix.scenarioEvidence.browser, ['dev-hmr','spa','ssr','external-islands','hydration','lazy-hydration','error-boundary','router-navigation','forms','render-fabric','devtools']);
  assert.deepEqual([...matrix.scenarioEvidence.installed, ...matrix.scenarioEvidence.browser].sort(), [...matrix.scenarios].sort());
  const verifier = read('scripts/verify-official-optional-libraries-phase16.mjs');
  for (const token of ['validateScenarioEvidence', 'scenarioCells', 'concrete assertions', 'authoritative scenario cells']) assert.ok(verifier.includes(token), token);
});


test('P16 dev-hmr proof requires a live source edit and cannot regress to adapter acceptance flags', () => {
  assert.ok(matrix.scenarioEvidence.browser.includes('dev-hmr'));
  assert.ok(!matrix.scenarioEvidence.installed.includes('dev-hmr'));
  const installed = read('tests/optional-libraries/run-installed-matrix.mjs');
  assert.ok(!installed.includes('assert.equal(hmr.accepted, true)'), 'adapter acceptance flag must not be release evidence');
  const browser = read('tests/optional-libraries/compatibility.spec.ts');
  for (const token of ['[dev-hmr]', "original.replace('HMR0', 'HMR1')", "toContainText('HMR1:1'", 'startDev']) assert.ok(browser.includes(token), token);
  const reporter = read('tests/optional-libraries/phase16-evidence-reporter.ts');
  for (const token of ["'dev-hmr'", 'scenarioCells', 'requiredScenarioCells', "status: complete ? 'passed' : 'blocked'"]) assert.ok(reporter.includes(token), token);
});
