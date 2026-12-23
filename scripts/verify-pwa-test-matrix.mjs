import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.cwd();
const matrixPath = resolve(root, 'quality/pwa-stable-test-matrix.json');
const matrixText = readFileSync(matrixPath, 'utf8');
const matrix = JSON.parse(matrixText);
assert.equal(matrix.schema, 'vx.pwa-stable-test-matrix');
assert.equal(matrix.version, 1);
assert.equal(matrix.phase, 14);
assert.equal(matrix.stableRequired, true);
assert.deepEqual(matrix.browsers, ['chromium', 'firefox', 'webkit']);

const expectedScenarios = [
  'install', 'update', 'offline', 'recovery', 'cache', 'navigation', 'assets', 'forms', 'auth', 'storage',
  'multiple-tabs', 'service-worker-replacement', 'corrupted-cache', 'network-timeout', 'slow-network',
  'reload-during-update', 'uninstall-reinstall'
];
assert.deepEqual([...matrix.scenarios].sort(), [...expectedScenarios].sort());

const javascript = matrix.dimensions?.javascript ?? [];
const network = matrix.dimensions?.network ?? [];
const installation = matrix.dimensions?.installation ?? [];
assert.deepEqual(javascript, ['on', 'off']);
assert.deepEqual(network, ['online', 'offline', 'flaky']);
assert.deepEqual(installation, ['fresh', 'existing', 'update-available']);
const expectedCells = javascript.length * network.length * installation.length;
assert.equal(expectedCells, 18);
assert.equal(matrix.environmentExpectations?.length, expectedCells);
const seen = new Set();
for (const cell of matrix.environmentExpectations) {
  assert.ok(javascript.includes(cell.javascript));
  assert.ok(network.includes(cell.network));
  assert.ok(installation.includes(cell.installation));
  assert.equal(typeof cell.expected, 'string');
  assert.ok(cell.expected.length > 8);
  const key = `${cell.javascript}/${cell.network}/${cell.installation}`;
  assert.ok(!seen.has(key), `Duplicate P14 matrix cell '${key}'.`);
  seen.add(key);
}
assert.equal(seen.size, 18);

for (const suite of matrix.realBrowserSuites ?? []) assert.ok(existsSync(resolve(root, suite)), `Missing P14 browser suite '${suite}'.`);
const lifecycle = read('tests/pwa/lifecycle.spec.ts');
const offline = read('tests/pwa/offline-cache.spec.ts');
const forms = read('tests/pwa/forms-auth.spec.ts');
const environment = read('tests/pwa/environment-matrix.spec.ts');
const config = read('tests/playwright.pwa.config.ts');
const reporter = read('tests/pwa/evidence-reporter.ts');
for (const phrase of ['fresh install', 'existing install', 'update available', 'multiple tabs', 'reload during update', 'uninstall and reinstall']) assert.ok(lifecycle.includes(phrase));
for (const phrase of ['offline navigation', 'network recovery', 'runtime image cache', 'corrupted document cache', 'network timeout', 'slow network', 'flaky network']) assert.ok(offline.includes(phrase));
for (const phrase of ['duplicate delivery', 'JavaScript-off', 'offline foreground replay', 'authenticated private document']) assert.ok(forms.includes(phrase));
for (const phrase of ["['online', 'offline', 'flaky']", "['fresh', 'existing', 'update-available']", 'launchPersistentContext', 'javaScriptEnabled: false']) assert.ok(environment.includes(phrase));
for (const browser of ['Desktop Chrome', 'Desktop Firefox', 'Desktop Safari']) assert.ok(config.includes(browser));
assert.ok(config.includes("serviceWorkers: 'allow'"));
assert.ok(config.includes('workers: 1'));
assert.ok(config.includes('evidence-reporter.ts'));
for (const token of ['vx.pwa-browser-evidence', 'scenarioCells', 'environmentCells', 'GITHUB_SHA', 'GITHUB_RUN_ID', 'matrixDigest', 'evidenceDigest']) assert.ok(reporter.includes(token), token);

const packageJson = JSON.parse(read('package.json'));
const testPackage = JSON.parse(read('tests/package.json'));
assert.ok(packageJson.scripts?.['test:pwa:browser']?.includes('test:pwa:e2e'));
assert.ok(packageJson.scripts?.['verify:pwa:stable']?.includes('verify-pwa-test-matrix.mjs'));
assert.ok(packageJson.scripts?.['release:stable:check']?.includes('verify-pwa-test-matrix.mjs --stable-evidence'));
assert.ok(testPackage.scripts?.['test:pwa:e2e']?.includes('playwright.pwa.config.ts'));

const ci = read('.github/workflows/ci.yml');
const release = read('.github/workflows/release.yml');
assert.ok(ci.includes('pnpm test:pwa:browser'));
assert.ok(release.includes('pnpm test:pwa:browser'));
assert.ok(release.includes('phase14-pwa-browser-evidence'));
assert.ok(!release.includes('VX_PWA_BROWSER_E2E_VERIFIED'), 'P14 release workflow must not use a boolean environment variable as browser evidence.');

assert.equal(matrix.browserEvidence?.artifact, 'artifacts/pwa/phase14-browser-evidence.json');
assert.equal(matrix.browserEvidence?.schema, 'vx.pwa-browser-evidence');
assert.equal(matrix.browserEvidence?.requiredScenarioCells, matrix.browsers.length * matrix.scenarios.length);
assert.equal(matrix.browserEvidence?.requiredEnvironmentCells, matrix.browsers.length * matrix.environmentExpectations.length);
assert.equal(matrix.nativeInstallSurface?.automation, 'manual-device-evidence');
assert.equal(matrix.nativeInstallSurface?.stableEvidence, 'release/evidence/pwa-native-installation.json');
assert.ok(existsSync(resolve(root, matrix.nativeInstallSurface.stableEvidence)), 'Missing P14 native installation evidence record.');

if (process.argv.includes('--browser-evidence') || process.argv.includes('--stable-evidence')) {
  validateBrowserEvidence();
}

if (process.argv.includes('--stable-evidence')) {
  const evidence = JSON.parse(readFileSync(resolve(root, matrix.nativeInstallSurface.stableEvidence), 'utf8'));
  assert.equal(evidence.status, 'complete', 'Stable release requires completed native PWA installation/uninstall/reinstall device evidence.');
  assert.match(String(evidence.integrity ?? ''), /^[a-f0-9]{64}$/u, 'Native installation evidence requires SHA-256 integrity.');
}

console.log(`VX PWA P14 stable test matrix verified: ${expectedScenarios.length} scenarios, ${seen.size} environment cells, ${matrix.browsers.length} real browser engines.`);

function validateBrowserEvidence() {
  const evidencePath = resolve(root, matrix.browserEvidence.artifact);
  assert.ok(existsSync(evidencePath), `VX_PWA_BROWSER_EVIDENCE_MISSING: Stable release requires '${matrix.browserEvidence.artifact}'.`);
  const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
  assert.equal(evidence.schema, matrix.browserEvidence.schema, 'VX_PWA_BROWSER_EVIDENCE_INVALID: unexpected schema.');
  assert.equal(evidence.version, matrix.browserEvidence.version, 'VX_PWA_BROWSER_EVIDENCE_INVALID: unexpected version.');
  assert.equal(evidence.phase, 14, 'VX_PWA_BROWSER_EVIDENCE_INVALID: unexpected phase.');
  assert.equal(evidence.status, 'passed', 'VX_PWA_BROWSER_EVIDENCE_INCOMPLETE: browser matrix is not fully passing.');
  assert.deepEqual(evidence.browsers, matrix.browsers, 'VX_PWA_BROWSER_EVIDENCE_INVALID: browser engine set differs from the release matrix.');
  assert.equal(evidence.matrixDigest, sha256(matrixText), 'VX_PWA_BROWSER_EVIDENCE_STALE: evidence was produced for a different matrix revision.');
  assert.notEqual(evidence.sourceRevision, 'local-unbound', 'VX_PWA_BROWSER_EVIDENCE_UNBOUND: evidence is not bound to a source revision.');
  assert.notEqual(evidence.workflowRunId, 'local-unbound', 'VX_PWA_BROWSER_EVIDENCE_UNBOUND: evidence is not bound to a workflow run.');
  assert.notEqual(evidence.workflowRunAttempt, 'local-unbound', 'VX_PWA_BROWSER_EVIDENCE_UNBOUND: evidence is not bound to a workflow attempt.');
  assert.notEqual(evidence.sourceRepository, 'local-unbound', 'VX_PWA_BROWSER_EVIDENCE_UNBOUND: evidence is not bound to a repository.');
  if (process.env.GITHUB_SHA) assert.equal(evidence.sourceRevision, process.env.GITHUB_SHA, 'VX_PWA_BROWSER_EVIDENCE_STALE: evidence source revision differs from the release revision.');
  if (process.env.GITHUB_RUN_ID) assert.equal(evidence.workflowRunId, process.env.GITHUB_RUN_ID, 'VX_PWA_BROWSER_EVIDENCE_REUSED: evidence belongs to another workflow run.');
  if (process.env.GITHUB_RUN_ATTEMPT) assert.equal(evidence.workflowRunAttempt, process.env.GITHUB_RUN_ATTEMPT, 'VX_PWA_BROWSER_EVIDENCE_REUSED: evidence belongs to another workflow attempt.');
  if (process.env.GITHUB_REPOSITORY) assert.equal(evidence.sourceRepository, process.env.GITHUB_REPOSITORY, 'VX_PWA_BROWSER_EVIDENCE_FOREIGN: evidence belongs to another repository.');
  const core = { ...evidence };
  delete core.evidenceDigest;
  assert.equal(evidence.evidenceDigest, sha256(JSON.stringify(core)), 'VX_PWA_BROWSER_EVIDENCE_TAMPERED: evidence digest does not match its content.');
  validateScenarioCells(evidence.scenarioCells);
  validateEnvironmentCells(evidence.environmentCells);
}

function validateScenarioCells(cells) {
  assert.ok(Array.isArray(cells), 'VX_PWA_BROWSER_EVIDENCE_INVALID: scenarioCells is missing.');
  assert.equal(cells.length, matrix.browserEvidence.requiredScenarioCells, 'VX_PWA_BROWSER_EVIDENCE_INCOMPLETE: wrong scenario cell count.');
  const keys = new Set();
  for (const cell of cells) {
    assert.ok(matrix.browsers.includes(cell.browser));
    assert.ok(matrix.scenarios.includes(cell.scenario));
    assert.equal(cell.status, 'passed');
    assert.equal(typeof cell.title, 'string');
    assert.ok(cell.title.length > 0, 'Scenario evidence must name its proving Playwright test.');
    const key = `${cell.browser}:${cell.scenario}`;
    assert.ok(!keys.has(key), `Duplicate PWA scenario evidence '${key}'.`);
    keys.add(key);
  }
  for (const browser of matrix.browsers) for (const scenario of matrix.scenarios) assert.ok(keys.has(`${browser}:${scenario}`), `Missing PWA scenario evidence '${browser}:${scenario}'.`);
}

function validateEnvironmentCells(cells) {
  assert.ok(Array.isArray(cells), 'VX_PWA_BROWSER_EVIDENCE_INVALID: environmentCells is missing.');
  assert.equal(cells.length, matrix.browserEvidence.requiredEnvironmentCells, 'VX_PWA_BROWSER_EVIDENCE_INCOMPLETE: wrong environment cell count.');
  const keys = new Set();
  for (const cell of cells) {
    assert.ok(matrix.browsers.includes(cell.browser));
    const expectation = matrix.environmentExpectations.find((entry) => entry.javascript === cell.javascript && entry.network === cell.network && entry.installation === cell.installation);
    assert.ok(expectation, 'Unexpected PWA environment evidence cell.');
    assert.equal(cell.expected, expectation.expected);
    assert.equal(cell.status, 'passed');
    assert.equal(typeof cell.title, 'string');
    assert.ok(cell.title.length > 0, 'Environment evidence must name its proving Playwright test.');
    const key = `${cell.browser}:${cell.javascript}:${cell.network}:${cell.installation}`;
    assert.ok(!keys.has(key), `Duplicate PWA environment evidence '${key}'.`);
    keys.add(key);
  }
  assert.equal(keys.size, matrix.browserEvidence.requiredEnvironmentCells);
}

function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function read(path) { return readFileSync(join(root, path), 'utf8'); }
