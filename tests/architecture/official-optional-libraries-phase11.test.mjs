import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test, { after } from 'node:test';
import {
  loadOfficialExternalFrameworkDependencyPolicies,
  validateApplicationDependencyIsolation
} from '../../scripts/architecture/official-optional-library-dependency-isolation.mjs';

const root = resolve(import.meta.dirname, '..', '..');
const temporary = [];
const policies = loadOfficialExternalFrameworkDependencyPolicies(root);
const integrationByChoice = Object.freeze({
  'pure-vx': undefined,
  react: '@vx-foundation/react',
  vue: '@vx-foundation/vue',
  svelte: '@vx-foundation/svelte'
});

after(() => { for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true }); });

async function loadScaffolder() {
  const harness = mkdtempSync(join(tmpdir(), 'vx-p11-scaffold-'));
  temporary.push(harness);
  const outputRoot = join(harness, 'packages', 'core', 'dist');
  const sourceFiles = [
    'packages/core/src/cli/scaffold/external-framework.ts',
    'packages/core/src/cli/scaffold/templates.ts',
    'packages/core/src/cli/scaffold/project.ts'
  ];
  const tsc = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const result = spawnSync(tsc, [
    ...(process.platform === 'win32' ? ['exec', 'tsc'] : ['exec', 'tsc']),
    ...sourceFiles,
    '--target', 'ES2022',
    '--module', 'NodeNext',
    '--moduleResolution', 'NodeNext',
    '--rootDir', 'packages/core/src',
    '--outDir', outputRoot,
    '--skipLibCheck',
    '--noEmitOnError', 'false',
    '--strict', 'false'
  ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const projectModule = join(outputRoot, 'cli', 'scaffold', 'project.js');
  if (!existsSync(projectModule)) {
    throw new Error(`P11 could not compile the scaffolder harness.\n${result.stdout}\n${result.stderr}`);
  }
  if (result.status !== 0) {
    const diagnostics = `${result.stdout}\n${result.stderr}`.split(/\r?\n/u).filter(Boolean);
    const unexpected = diagnostics.filter((line) => !/TS2307: Cannot find module 'node:/u.test(line));
    if (unexpected.length > 0) throw new Error(`P11 scaffolder TypeScript diagnostics:\n${unexpected.join('\n')}`);
  }
  cpSync(resolve(root, 'packages/core/templates'), join(harness, 'packages', 'core', 'templates'), { recursive: true });
  return import(`${pathToFileURL(projectModule).href}?p11=${Date.now()}`);
}

function readManifest(projectRoot) {
  return JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'));
}

test('P11 exposes exactly Pure VX, React, Vue and Svelte choices with Pure VX first/default', () => {
  const source = readFileSync(resolve(root, 'packages/core/src/cli/scaffold/external-framework.ts'), 'utf8');
  assert.match(source, /\['pure-vx', 'react', 'vue', 'svelte'\] as const/u);
  for (const [choice, integration] of Object.entries(integrationByChoice)) {
    if (integration) assert.match(source, new RegExp(`${choice}:[\\s\\S]*?integrationPackage: '${integration.replace('/', '\\/')}'`, 'u'));
  }
});

test('P11 create/new/init CLI commands expose one explicit external-framework option', () => {
  const source = readFileSync(resolve(root, 'packages/core/src/cli/cli.ts'), 'utf8');
  assert.equal((source.match(/--external-framework <integration>/gu) ?? []).length, 3);
  assert.doesNotMatch(source, /--react|--vue|--svelte/u);
});

test('P11 generated manifests are Pure VX by default across every source template', async () => {
  const { scaffoldProject } = await loadScaffolder();
  for (const template of ['basic', 'starter', 'fullstack', 'library']) {
    const cwd = mkdtempSync(join(tmpdir(), `vx-p11-${template}-`)); temporary.push(cwd);
    const result = scaffoldProject({ cwd, name: `p11-${template}`, template, frameworkVersion: '0.2.0', packageManager: 'npm' });
    assert.equal(result.externalFramework, 'pure-vx');
    const validation = validateApplicationDependencyIsolation(readManifest(result.root), policies);
    assert.equal(validation.valid, true, template);
    assert.equal(validation.mode, 'pure-vx', template);
    assert.match(readFileSync(join(result.root, 'README.md'), 'utf8'), /External framework integration: Pure VX/u);
  }
});

test('P11 each external choice adds only its official VX integration package', async () => {
  const { scaffoldProject } = await loadScaffolder();
  for (const [choice, expectedIntegration] of Object.entries(integrationByChoice).filter(([, value]) => value)) {
    const cwd = mkdtempSync(join(tmpdir(), `vx-p11-${choice}-`)); temporary.push(cwd);
    const result = scaffoldProject({ cwd, name: `p11-${choice}`, template: 'starter', frameworkVersion: '0.2.0', packageManager: 'npm', externalFramework: choice });
    assert.equal(result.externalFramework, choice);
    const manifest = readManifest(result.root);
    const validation = validateApplicationDependencyIsolation(manifest, policies);
    assert.equal(validation.valid, true, choice);
    assert.equal(validation.mode, 'external-framework', choice);
    assert.equal(validation.selectedIntegration, expectedIntegration, choice);
    assert.equal(manifest.dependencies[expectedIntegration], '^0.2.0');
    const selectedOfficial = policies.map((policy) => policy.integrationPackage).filter((name) => Object.prototype.hasOwnProperty.call(manifest.dependencies ?? {}, name));
    assert.deepEqual(selectedOfficial, [expectedIntegration]);
    for (const policy of policies) {
      for (const dependency of policy.encapsulatedDependencies) {
        for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
          assert.equal(Boolean(manifest[section]?.[dependency]), false, `${choice} leaked ${dependency} through ${section}`);
        }
      }
    }
  }
});

test('P11 selection composes with every project template without duplicating framework-specific templates', async () => {
  const { scaffoldProject } = await loadScaffolder();
  for (const template of ['basic', 'starter', 'fullstack', 'library']) {
    for (const choice of ['react', 'vue', 'svelte']) {
      const cwd = mkdtempSync(join(tmpdir(), `vx-p11-matrix-${template}-${choice}-`)); temporary.push(cwd);
      const result = scaffoldProject({ cwd, name: `${template}-${choice}`, template, frameworkVersion: '0.2.0', externalFramework: choice });
      const validation = validateApplicationDependencyIsolation(readManifest(result.root), policies);
      assert.equal(validation.valid, true, `${template}/${choice}`);
      assert.equal(validation.selectedIntegration, integrationByChoice[choice], `${template}/${choice}`);
    }
  }
  for (const template of ['basic', 'starter', 'fullstack', 'library']) {
    const raw = readManifest(resolve(root, `packages/core/templates/${template}`));
    assert.equal(validateApplicationDependencyIsolation(raw, policies).mode, 'pure-vx', template);
  }
});

test('P11 invalid external-framework selections fail closed before creating a project', async () => {
  const { scaffoldProject } = await loadScaffolder();
  const cwd = mkdtempSync(join(tmpdir(), 'vx-p11-invalid-')); temporary.push(cwd);
  assert.throws(() => scaffoldProject({ cwd, name: 'invalid-framework', template: 'basic', frameworkVersion: '0.2.0', externalFramework: 'angular' }), /Unsupported external framework/);
  assert.equal(existsSync(join(cwd, 'invalid-framework')), false);
});

test('P11 init supports the same single-integration contract', async () => {
  const { initializeProject } = await loadScaffolder();
  const rootDir = mkdtempSync(join(tmpdir(), 'vx-p11-init-')); temporary.push(rootDir);
  const result = initializeProject({ root: rootDir, template: 'basic', frameworkVersion: '0.2.0', packageManager: 'npm', externalFramework: 'vue' });
  assert.equal(result.externalFramework, 'vue');
  const validation = validateApplicationDependencyIsolation(readManifest(rootDir), policies);
  assert.equal(validation.valid, true);
  assert.equal(validation.selectedIntegration, '@vx-foundation/vue');
});

test('P11 create-vx remains a thin forwarder and does not own framework runtimes or toolchains', () => {
  const source = readFileSync(resolve(root, 'packages/create-vx/src/index.ts'), 'utf8');
  assert.match(source, /normalizeCreateArguments/u);
  assert.match(source, /\[cliPath, \.\.\.args\]/u);
  assert.doesNotMatch(source, /react-dom|@vitejs\/plugin-react|@vitejs\/plugin-vue|@sveltejs\/vite-plugin-svelte/u);
  const manifest = JSON.parse(readFileSync(resolve(root, 'packages/create-vx/package.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.dependencies ?? {}), ['@vx-foundation/core']);
});
