import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root = process.cwd();
const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const matrix = readJson('quality/official-optional-libraries/phase16-compatibility-matrix.json');
const contract = readJson('quality/official-optional-libraries/phase16-compatibility-matrix-contract.json');
const delivery = readJson('quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
try {
  assert.equal(matrix.schema, 'vx.external-framework-compatibility-matrix'); assert.equal(matrix.version, 1); assert.equal(matrix.phase, 16); assert.equal(matrix.stableRequired, true);
  assert.deepEqual(matrix.profiles, ['pure-vx','react','vue','svelte']); assert.deepEqual(matrix.browserEngines, ['chromium','firefox','webkit']);
  if (matrix.profiles.length * matrix.scenarios.length !== 64) fail('VX_EXTERNAL_COMPATIBILITY_MATRIX_INCOMPLETE', 'P16 must govern all 64 profile/scenario cells.');
  for (const path of Object.values(matrix.evidence)) if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_COMPATIBILITY_MATRIX_INCOMPLETE', `Missing P16 evidence path '${path}'.`);
  const phase = delivery.phases?.find((entry) => entry.id === 'P16'); if (!phase) fail('VX_EXTERNAL_COMPATIBILITY_MATRIX_INCOMPLETE', 'P16 delivery evidence is missing.');
  for (const key of ['implementation','tests','docs','appsDocs','examples']) for (const path of phase[key] ?? []) if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_COMPATIBILITY_MATRIX_INCOMPLETE', `Missing P16 ${key} evidence '${path}'.`);
  if (contract.rules?.phase17MigrationNotImplemented !== true) fail('VX_EXTERNAL_COMPATIBILITY_MATRIX_INVALID', 'P16 must preserve the P17 migration boundary.');
  const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase16.test.mjs'], { cwd: root, encoding: 'utf8' });
  if (tests.status !== 0) { process.stdout.write(tests.stdout || ''); process.stderr.write(tests.stderr || ''); fail('VX_EXTERNAL_COMPATIBILITY_PHASE16_TEST_FAILURE', 'P16 architecture suite failed.'); }
  if (process.argv.includes('--stable-evidence')) {
    const installedEvidence = readRuntimeEvidence(matrix.stableEvidence.installedArtifact, 'vx.external-framework-installed-evidence', 'VX_EXTERNAL_COMPATIBILITY_INSTALLED_EVIDENCE_MISSING');
    const browserEvidence = readRuntimeEvidence(matrix.stableEvidence.browserArtifact, 'vx.external-framework-browser-evidence', 'VX_EXTERNAL_COMPATIBILITY_BROWSER_EVIDENCE_MISSING');
    validateEvidenceIntegrity(installedEvidence, 'installed');
    validateEvidenceIntegrity(browserEvidence, 'browser');
    validateInstalledEvidence(installedEvidence);
    validateBrowserEvidence(browserEvidence);
    validateScenarioEvidence(installedEvidence, browserEvidence);
  }
  console.log(`VX Official Optional Libraries P16 verified: ${matrix.profiles.length} profiles × ${matrix.scenarios.length} scenarios, ${matrix.browserEngines.length} browser engines, ${matrix.negativeCases.length} negative cases.`);
} catch (error) { if (!process.exitCode) throw error; }

function readRuntimeEvidence(path, schema, code) {
  if (!path || !existsSync(resolve(root, path))) fail(code, `Stable release evidence artifact '${path ?? '<missing>'}' does not exist.`);
  const evidence = readJson(path);
  if (evidence.schema !== schema || evidence.version !== 1 || evidence.phase !== 16 || evidence.status !== 'passed') fail(code, `Stable release evidence artifact '${path}' is invalid.`);
  return evidence;
}


function validateInstalledEvidence(evidence) {
  assert.deepEqual(evidence.profiles, matrix.profiles);
  assert.equal(evidence.developmentBuilds, matrix.profiles.length);
  assert.equal(evidence.productionBuilds, matrix.profiles.length);
  assert.deepEqual(evidence.sharedContracts, ['router','forms','render-fabric']);
  if (!Array.isArray(evidence.cells) || evidence.cells.length !== matrix.profiles.length) fail('VX_EXTERNAL_COMPATIBILITY_INSTALLED_EVIDENCE_MISSING', 'Installed evidence must contain one result cell per legal profile.');
  for (const profile of matrix.profiles) {
    const cells = evidence.cells.filter((cell) => cell?.profile === profile);
    if (cells.length !== 1 || cells[0].developmentBuild !== 'passed' || cells[0].productionBuild !== 'passed') fail('VX_EXTERNAL_COMPATIBILITY_INSTALLED_EVIDENCE_MISSING', `Installed evidence does not prove both builds for '${profile}'.`);
    if (profile !== 'pure-vx' && JSON.stringify(cells[0].adapterCapabilities) !== JSON.stringify(['compile','source-map','hmr','hydration'])) fail('VX_EXTERNAL_COMPATIBILITY_INSTALLED_EVIDENCE_MISSING', `Installed evidence does not prove adapter capabilities for '${profile}'.`);
  }
}
function validateBrowserEvidence(evidence) {
  assert.deepEqual(evidence.profiles, matrix.profiles);
  assert.deepEqual(evidence.browserEngines, matrix.browserEngines);
  const expected = matrix.profiles.length * matrix.browserEngines.length;
  if (!Array.isArray(evidence.cells) || evidence.cells.length !== expected) fail('VX_EXTERNAL_COMPATIBILITY_BROWSER_EVIDENCE_MISSING', `Browser evidence must contain exactly ${expected} engine/profile cells.`);
  const seen = new Set();
  for (const cell of evidence.cells) {
    if (!matrix.browserEngines.includes(cell?.project) || !matrix.profiles.includes(cell?.profile) || cell?.status !== 'passed') fail('VX_EXTERNAL_COMPATIBILITY_BROWSER_EVIDENCE_MISSING', 'Browser evidence contains an invalid or non-passing cell.');
    const key = `${cell.project}:${cell.profile}`; if (seen.has(key)) fail('VX_EXTERNAL_COMPATIBILITY_BROWSER_EVIDENCE_MISSING', `Browser evidence contains duplicate cell '${key}'.`); seen.add(key);
  }
  if (seen.size !== expected) fail('VX_EXTERNAL_COMPATIBILITY_BROWSER_EVIDENCE_MISSING', 'Browser evidence is missing an engine/profile cell.');
}

function validateScenarioEvidence(installedEvidence, browserEvidence) {
  const requiredInstalled = matrix.scenarioEvidence?.installed ?? [];
  const requiredBrowser = matrix.scenarioEvidence?.browser ?? [];
  if (JSON.stringify([...requiredInstalled, ...requiredBrowser].sort()) !== JSON.stringify([...matrix.scenarios].sort())) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_CONTRACT_INVALID', 'Every P16 scenario must have exactly one authoritative evidence owner.');
  validateScenarioCells(installedEvidence.scenarioCells, requiredInstalled, false, 'installed');
  validateScenarioCells(browserEvidence.scenarioCells, requiredBrowser, true, 'browser');
}
function validateScenarioCells(cells, scenarios, perBrowser, owner) {
  if (!Array.isArray(cells)) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence is missing scenarioCells.`);
  const expected = matrix.profiles.length * scenarios.length * (perBrowser ? matrix.browserEngines.length : 1);
  if (cells.length !== expected) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence must contain exactly ${expected} authoritative scenario cells; found ${cells.length}.`);
  const seen = new Set();
  for (const cell of cells) {
    if (!matrix.profiles.includes(cell?.profile) || !scenarios.includes(cell?.scenario) || cell?.status !== 'passed') fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence contains an invalid or non-passing scenario cell.`);
    if (!Array.isArray(cell.assertions) || cell.assertions.length === 0 || cell.assertions.some((value) => typeof value !== 'string' || value.length === 0)) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} scenario '${cell?.scenario}' for '${cell?.profile}' has no concrete assertions.`);
    const engine = perBrowser ? cell.browser : undefined;
    if (perBrowser && !matrix.browserEngines.includes(engine)) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence contains an invalid browser engine.`);
    const key = perBrowser ? `${engine}:${cell.profile}:${cell.scenario}` : `${cell.profile}:${cell.scenario}`;
    if (seen.has(key)) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence contains duplicate scenario cell '${key}'.`);
    seen.add(key);
  }
  if (seen.size !== expected) fail('VX_EXTERNAL_COMPATIBILITY_SCENARIO_EVIDENCE_MISSING', `${owner} evidence is missing scenario cells.`);
}

function validateEvidenceIntegrity(evidence, owner) {
  const matrixText = readFileSync(resolve(root, 'quality/official-optional-libraries/phase16-compatibility-matrix.json'), 'utf8');
  if (evidence.matrixDigest !== sha256(matrixText)) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_STALE', `${owner} evidence belongs to a different compatibility matrix.`);
  for (const field of ['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository']) {
    if (!evidence[field] || evidence[field] === 'local-unbound') fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_UNBOUND', `${owner} evidence is not bound to CI field '${field}'.`);
  }
  if (process.env.GITHUB_SHA && evidence.sourceRevision !== process.env.GITHUB_SHA) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_STALE', `${owner} evidence belongs to source revision '${evidence.sourceRevision}', expected '${process.env.GITHUB_SHA}'.`);
  if (process.env.GITHUB_RUN_ID && evidence.workflowRunId !== process.env.GITHUB_RUN_ID) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_REUSED', `${owner} evidence belongs to workflow run '${evidence.workflowRunId}', expected '${process.env.GITHUB_RUN_ID}'.`);
  if (process.env.GITHUB_RUN_ATTEMPT && evidence.workflowRunAttempt !== process.env.GITHUB_RUN_ATTEMPT) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_REUSED', `${owner} evidence belongs to workflow attempt '${evidence.workflowRunAttempt}', expected '${process.env.GITHUB_RUN_ATTEMPT}'.`);
  if (process.env.GITHUB_REPOSITORY && evidence.sourceRepository !== process.env.GITHUB_REPOSITORY) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_FOREIGN', `${owner} evidence belongs to repository '${evidence.sourceRepository}'.`);
  const core = { ...evidence }; delete core.evidenceDigest;
  if (evidence.evidenceDigest !== sha256(JSON.stringify(core))) fail('VX_EXTERNAL_COMPATIBILITY_EVIDENCE_TAMPERED', `${owner} evidence digest does not match its content.`);
}
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
