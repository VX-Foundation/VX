import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  loadOfficialExternalFrameworkDependencyPolicies,
  validateApplicationDependencyIsolation,
  verifyWorkspaceDependencyIsolation
} from './architecture/official-optional-library-dependency-isolation.mjs';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase10-dependency-isolation-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', `Required P10 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P10' || evidence.contract !== 'OfficialOptionalLibraryApplicationDependencyIsolation') fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'P10 evidence identity drifted.');
for (const rule of [
  'pureVXApplicationHasNoExternalFrameworkIntegrationDependency',
  'pureVXApplicationHasNoEncapsulatedTechnicalDependency',
  'integratedApplicationDeclaresOnlySelectedOfficialIntegration',
  'technicalDependenciesRemainOwnedByOptionalLibrary',
  'allApplicationDependencySectionsAreGoverned',
  'officialIntegrationMustBeRuntimeDependency',
  'createVXSourceTemplatesRemainPureVX',
  'workspaceContainsNoTechnicalDependencyLeak',
  'compilerAndBundlerNeutralityRemainIntact',
  'projectCreationChoiceRemainsPhase11'
]) if (evidence.rules?.[rule] !== true) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', `P10 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P10');
if (!phase) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'P10 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', `P10.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'P10 must defer the final External Framework DevTools surface to Phase 14.');

const policies = loadOfficialExternalFrameworkDependencyPolicies(root);
if (policies.length === 0) fail('VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_MISSING', 'P10 found no official external-framework dependency-isolation policy.');
for (const policy of policies) {
  const manifest = readJson(resolve(root, policy.manifestPath));
  const metadata = manifest.vx?.optionalLibrary?.dependencyIsolation;
  if (!metadata || !Array.isArray(metadata.encapsulatedDependencies) || metadata.encapsulatedDependencies.length === 0) fail('VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_MISSING', `${policy.integrationPackage} lacks encapsulated dependency metadata.`);
}
const leaks = verifyWorkspaceDependencyIsolation(root, policies);
if (leaks.length > 0) fail('VX_EXTERNAL_DEPENDENCY_LEAK', leaks.map((entry) => `${entry.packageName} directly declares ${entry.dependency}, owned by ${entry.owner}`).join('; '));
for (const template of ['basic','starter','fullstack','library']) {
  const manifest = readJson(resolve(root, `packages/core/templates/${template}/package.json`));
  const result = validateApplicationDependencyIsolation(manifest, policies);
  if (!result.valid || result.mode !== 'pure-vx') fail('VX_EXTERNAL_DEPENDENCY_LEAK', `create-vx source template '${template}' is not Pure VX under the P10 dependency policy.`);
}

const p11 = delivery.phases?.find((entry) => entry.id === 'P11');
if (!p11) {
  const prompt = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/prompt.ts'), 'utf8');
  if (/external framework|@vx-foundation\/(?:react|vue|svelte)/i.test(prompt)) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'P10 must not pre-implement the Phase 11 project-creation choice.');
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase10')) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P10.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase10')) fail('VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P10.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase10.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_DEPENDENCY_ISOLATION_PHASE10_TEST_FAILURE', 'P10 behavior suite failed.'); }
console.log(`VX Official Optional Libraries P10 verified: ${policies.length} external integration policies own their technical dependencies, all create-vx source templates are Pure VX, and workspace dependency leakage is zero.`);
