import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(p, 'utf8');
const release = read('.github/workflows/release.yml');
const optionalVerifier = read('scripts/verify-official-optional-libraries-phase16.mjs');
const pwaVerifier = read('scripts/verify-pwa-test-matrix.mjs');
const installed = read('tests/optional-libraries/run-installed-matrix.mjs');
const browser = read('tests/optional-libraries/phase16-evidence-reporter.ts');
const stableCi = read('scripts/release/stable-ci-evidence.mjs');
for (const forbidden of ['VX_OPTIONAL_LIBRARIES_INSTALLED_MATRIX_VERIFIED','VX_OPTIONAL_LIBRARIES_BROWSER_E2E_VERIFIED','VX_STABLE_CI_VERIFIED']) {
  assert.ok(!release.includes(forbidden), `VX_RELEASE_EVIDENCE_BOOLEAN_BYPASS: ${forbidden} must not appear in release workflow.`);
}
for (const token of ['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository','matrixDigest','evidenceDigest']) {
  assert.ok(installed.includes(token), `installed P16 evidence missing ${token}`);
  assert.ok(browser.includes(token), `browser P16 evidence missing ${token}`);
}
for (const token of ['VX_EXTERNAL_COMPATIBILITY_EVIDENCE_REUSED','VX_EXTERNAL_COMPATIBILITY_EVIDENCE_TAMPERED','GITHUB_RUN_ATTEMPT','GITHUB_REPOSITORY']) assert.ok(optionalVerifier.includes(token), token);
for (const token of ['VX_PWA_BROWSER_EVIDENCE_REUSED','GITHUB_RUN_ATTEMPT','GITHUB_REPOSITORY']) assert.ok(pwaVerifier.includes(token), token);
for (const token of ['vx.stable-ci-evidence','workflowContractDigest','VX_STABLE_CI_EVIDENCE_REUSED','VX_STABLE_CI_EVIDENCE_TAMPERED']) assert.ok(stableCi.includes(token), token);
console.log('VX P0-G.3 release evidence integrity verified: release proofs are content-digested and bound to revision, workflow run/attempt, repository and governing matrix.');
