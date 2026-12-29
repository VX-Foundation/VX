import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase12-import-diagnostics-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `Required P12 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P12' || evidence.contract !== 'ExternalFrameworkImportDiagnostics') fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'P12 evidence identity drifted.');
for (const rule of [
  'compilerRemainsFrameworkNeutral', 'productHintsAreHostInjected', 'hintsNeverSelectOrEnableAdapters',
  'pureVXReportsRequiredIntegration', 'activeMismatchReportsRequiredAndActiveIntegration', 'diagnosticsIncludeSourceFile',
  'diagnosticsIncludeCorrection', 'mixedFrameworkInstallIsNeverSuggested', 'ambiguousHintOwnershipFailsClosed', 'phase13SSRHydrationNotImplemented'
]) if (evidence.rules?.[rule] !== true) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12 rule '${rule}' drifted.`);
for (const field of ['source file', 'required integration', 'active integration', 'correction']) if (!evidence.requiredFields?.includes(field)) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12 required diagnostic field '${field}' is missing.`);
for (const code of ['VX_EXTERNAL_FRAMEWORK_NOT_ENABLED','VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER','VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID']) if (!evidence.diagnostics?.includes(code)) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12 diagnostic '${code}' is missing.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P12');
if (!phase) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'P12 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'P12 must defer final DevTools presentation to Phase 14.');

const compiler = readFileSync(resolve(root, 'packages/compiler/src/components/external-source-contract.ts'), 'utf8');
const resolver = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const cli = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/external-framework.ts'), 'utf8');
const concrete = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i;
if (concrete.test(compiler) || concrete.test(resolver)) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'P12 compiler/resolver regained concrete framework knowledge.');
for (const token of ['VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER','Required integration:','Active integration:','Source file:']) if (!compiler.includes(token)) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12 compiler diagnostic contract is missing '${token}'.`);
if (!cli.includes('officialExternalFrameworkDiagnosticHints')) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'P12 CLI product hint catalog is missing.');
for (const path of ['packages/core/src/cli/cli.ts','packages/core/src/index.ts','packages/bundler/src/dev-server.ts','packages/bundler/src/plugin.ts','packages/bundler/src/build.ts']) {
  if (!readFileSync(resolve(root, path), 'utf8').includes('externalFrameworkDiagnosticHints')) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `P12 diagnostic hints are not propagated through ${path}.`);
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase12')) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P12.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase12')) fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P12.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase12.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_EXTERNAL_IMPORT_DIAGNOSTICS_PHASE12_TEST_FAILURE', 'P12 behavior suite failed.'); }
console.log('VX Official Optional Libraries P12 verified: import diagnostics identify source, required integration, active integration and a safe correction while compiler ownership remains registry-driven and framework-neutral.');
