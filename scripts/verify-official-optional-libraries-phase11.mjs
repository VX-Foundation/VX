import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  loadOfficialExternalFrameworkDependencyPolicies,
  validateApplicationDependencyIsolation
} from './architecture/official-optional-library-dependency-isolation.mjs';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase11-create-vx-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', `Required P11 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P11' || evidence.contract !== 'OfficialOptionalLibraryCreateVXSelection') fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'P11 evidence identity drifted.');
if (evidence.defaultMode !== 'pure-vx' || evidence.choiceFlag !== '--external-framework') fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'P11 default/flag contract drifted.');
const expectedChoices = [
  ['pure-vx', null],
  ['react', '@vx-foundation/react'],
  ['vue', '@vx-foundation/vue'],
  ['svelte', '@vx-foundation/svelte']
];
if (JSON.stringify(evidence.choices?.map((entry) => [entry.id, entry.integrationPackage])) !== JSON.stringify(expectedChoices)) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'P11 choice matrix drifted.');
for (const rule of [
  'pureVXIsDefault',
  'sourceTemplatesRemainPureVX',
  'selectionAddsOnlyOneOfficialIntegration',
  'technicalDependenciesRemainEncapsulated',
  'nonInteractiveDefaultIsPureVX',
  'createAndInitShareSelectionContract',
  'createVXRemainsThinForwarder',
  'noMixedExternalFrameworkTemplates',
  'phase12DiagnosticsNotImplemented'
]) if (evidence.rules?.[rule] !== true) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', `P11 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P11');
if (!phase) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'P11 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', `P11.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'P11 must defer the final External Framework DevTools surface to Phase 14.');

const selection = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/external-framework.ts'), 'utf8');
const prompt = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/prompt.ts'), 'utf8');
const cli = readFileSync(resolve(root, 'packages/core/src/cli/cli.ts'), 'utf8');
const project = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/project.ts'), 'utf8');
if (!selection.includes("['pure-vx', 'react', 'vue', 'svelte'] as const")) fail('VX_EXTERNAL_FRAMEWORK_SELECTION_INVALID', 'P11 choice order/default is missing.');
if (!prompt.includes("externalFramework = resolveExternalFrameworkChoice(options.externalFramework).id")) fail('VX_EXTERNAL_FRAMEWORK_SELECTION_INVALID', 'P11 non-interactive default path is missing.');
if ((cli.match(/--external-framework <integration>/g) ?? []).length !== 3) fail('VX_EXTERNAL_FRAMEWORK_SELECTION_INVALID', 'new/create/init must share --external-framework.');
if (!project.includes('externalFramework.integrationPackage')) fail('VX_EXTERNAL_FRAMEWORK_SELECTION_INVALID', 'Scaffolder does not inject the selected official integration generically.');
for (const forbidden of ['react-dom', '@vitejs/plugin-react', '@vitejs/plugin-vue', '@sveltejs/vite-plugin-svelte']) {
  if (project.includes(forbidden) || prompt.includes(forbidden)) fail('VX_EXTERNAL_DEPENDENCY_LEAK', `CLI scaffolding leaked technical dependency knowledge '${forbidden}'.`);
}

const policies = loadOfficialExternalFrameworkDependencyPolicies(root);
for (const template of ['basic','starter','fullstack','library']) {
  const manifest = readJson(resolve(root, `packages/core/templates/${template}/package.json`));
  const result = validateApplicationDependencyIsolation(manifest, policies);
  if (!result.valid || result.mode !== 'pure-vx') fail('VX_EXTERNAL_DEPENDENCY_LEAK', `Source template '${template}' must remain Pure VX in P11.`);
}

const createVXManifest = readJson(resolve(root, 'packages/create-vx/package.json'));
if (JSON.stringify(Object.keys(createVXManifest.dependencies ?? {})) !== JSON.stringify(['@vx-foundation/core'])) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'create-vx must remain a thin CLI forwarder without integration/runtime dependencies.');

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase11')) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P11.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase11')) fail('VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P11.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase11.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_CREATE_VX_PHASE11_TEST_FAILURE', 'P11 behavior suite failed.'); }
console.log('VX Official Optional Libraries P11 verified: Pure VX remains the default, create/new/init expose one explicit external-framework choice, generated manifests add only the selected official integration, and technical dependencies remain encapsulated.');
