import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-optional-library-p3-'));
const shimPath = join(compiledRoot, 'node-shims.d.ts');
writeFileSync(shimPath, [
  "declare module 'node:fs' {",
  '  export const existsSync: any;',
  '  export const lstatSync: any;',
  '  export const readFileSync: any;',
  '  export const realpathSync: any;',
  '  export const statSync: any;',
  '}',
  "declare module 'node:path' {",
  '  export const dirname: any;',
  '  export const join: any;',
  '  export const resolve: any;',
  '}'
].join('\n'));
const compile = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
  'exec', 'tsc',
  '--pretty', 'false',
  '--target', 'ES2022',
  '--module', 'NodeNext',
  '--moduleResolution', 'NodeNext',
  '--strict',
  '--noUncheckedIndexedAccess',
  '--exactOptionalPropertyTypes',
  '--noImplicitOverride',
  '--noFallthroughCasesInSwitch',
  '--useUnknownInCatchVariables',
  '--skipLibCheck',
  '--verbatimModuleSyntax',
  '--declaration', 'false',
  '--sourceMap', 'false',
  '--outDir', join(compiledRoot, 'out'),
  resolve(root, 'packages/interop/src/adapter.ts'),
  resolve(root, 'packages/interop/src/optional-library-registry.ts'),
  resolve(root, 'packages/interop/src/external-framework-state.ts'),
  shimPath
], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
if (compile.status !== 0) {
  process.stderr.write(compile.stderr || '');
  process.stdout.write(compile.stdout || '');
  throw new Error('Unable to compile the Phase 3 external-framework state test target.');
}

const registryModule = await import(pathToFileURL(join(compiledRoot, 'out/optional-library-registry.js')).href);
const stateModule = await import(pathToFileURL(join(compiledRoot, 'out/external-framework-state.js')).href);
const { OfficialOptionalLibraryRegistry } = registryModule;
const {
  EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION,
  ExternalFrameworkApplicationStateError,
  discoverExternalFrameworkApplicationState,
  resolveExternalFrameworkApplicationState
} = stateModule;

function externalManifest(name) {
  return {
    name,
    version: '0.2.0',
    exports: {
      '.': './dist/index.js',
      './adapter': './dist/adapter.js',
      './client': './dist/client.js',
      './server': './dist/server.js',
      './vite': './dist/vite.js'
    },
    vx: {
      optionalLibrary: {
        schemaVersion: 1,
        authority: 'vx-foundation',
        official: true,
        id: name,
        kind: 'external-framework',
        compatibility: {
          minVXVersion: '0.2.0',
          maxVXVersionExclusive: '0.3.0'
        },
        adapter: {
          abiVersion: 1,
          entrypoint: './adapter',
          security: { policyVersion: 1, profile: 'restricted-v1', privilegedHostCapabilities: [] }
        }
      }
    }
  };
}

function capabilityManifest(name) {
  return {
    name,
    version: '0.2.0',
    exports: { '.': './dist/index.js' },
    vx: {
      optionalLibrary: {
        schemaVersion: 1,
        authority: 'vx-foundation',
        official: true,
        id: name,
        kind: 'capability',
        compatibility: {
          minVXVersion: '0.2.0',
          maxVXVersionExclusive: '0.3.0'
        }
      }
    }
  };
}

function writePackage(rootDir, manifest) {
  const path = join(rootDir, 'node_modules', ...manifest.name.split('/'));
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(path, 'index.js'), "throw new Error('P3 state resolution must never execute optional-library package code');\n");
}

test('P3 resolves zero external frameworks as immutable Pure VX state', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  registry.registerPackageManifest(capabilityManifest('@vx-foundation/example-capability'));
  const state = resolveExternalFrameworkApplicationState(registry);
  assert.equal(state.version, EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION);
  assert.equal(state.mode, 'pure-vx');
  assert.equal(state.externalFramework, null);
  assert.ok(Object.isFrozen(state));
});

test('P3 resolves exactly one external framework while allowing capability libraries to coexist', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  registry.registerPackageManifest(capabilityManifest('@vx-foundation/example-capability'));
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-external'));
  const state = resolveExternalFrameworkApplicationState(registry);
  assert.equal(state.mode, 'external-framework');
  assert.equal(state.externalFramework.id, '@vx-foundation/example-external');
  assert.equal(state.externalFramework.kind, 'external-framework');
  assert.ok(Object.isFrozen(state));
});

test('P3 rejects multiple external frameworks deterministically with VX_EXTERNAL_FRAMEWORK_CONFLICT', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-z'));
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-a'));
  assert.throws(
    () => resolveExternalFrameworkApplicationState(registry),
    (error) => {
      assert.ok(error instanceof ExternalFrameworkApplicationStateError);
      assert.equal(error.diagnostics.length, 1);
      const diagnostic = error.diagnostics[0];
      assert.equal(diagnostic.code, 'VX_EXTERNAL_FRAMEWORK_CONFLICT');
      assert.deepEqual(diagnostic.externalFrameworks, [
        '@vx-foundation/example-a',
        '@vx-foundation/example-z'
      ]);
      assert.ok(Object.isFrozen(error.diagnostics));
      assert.ok(Object.isFrozen(diagnostic));
      assert.ok(Object.isFrozen(diagnostic.externalFrameworks));
      return true;
    }
  );
});

test('P3 discovery rejects conflicting installed direct dependencies without executing their package code', () => {
  const project = mkdtempSync(join(tmpdir(), 'vx-p3-project-'));
  try {
    writeFileSync(join(project, 'package.json'), JSON.stringify({
      name: 'example-app',
      version: '1.0.0',
      dependencies: {
        '@vx-foundation/example-a': '0.2.0',
        '@vx-foundation/example-b': '0.2.0'
      }
    }, null, 2));
    writePackage(project, externalManifest('@vx-foundation/example-a'));
    writePackage(project, externalManifest('@vx-foundation/example-b'));

    assert.throws(
      () => discoverExternalFrameworkApplicationState({ root: project, hostVXVersion: '0.2.0' }),
      (error) => error instanceof ExternalFrameworkApplicationStateError && error.message.includes('VX_EXTERNAL_FRAMEWORK_CONFLICT')
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('P3 leaves the P2 registry multi-record contract intact and enforces exclusivity only at application-state resolution', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-a'));
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-b'));
  assert.equal(registry.list().filter((entry) => entry.kind === 'external-framework').length, 2);
  assert.throws(() => resolveExternalFrameworkApplicationState(registry), ExternalFrameworkApplicationStateError);
});

test('P3 fails closed for invalid state input', () => {
  assert.throws(
    () => resolveExternalFrameworkApplicationState(null),
    (error) => error instanceof ExternalFrameworkApplicationStateError && error.message.includes('VX_EXTERNAL_FRAMEWORK_STATE_INVALID')
  );
});

test('P3 policy implementation is framework-neutral and contains no adapter execution path', () => {
  const source = readFileSync(resolve(root, 'packages/interop/src/external-framework-state.ts'), 'utf8').toLowerCase();
  for (const forbidden of ['react', 'vue', 'svelte', 'import(', 'invokeexternaladaptercapability', 'node:fs', 'node:child_process', 'process.env']) {
    assert.equal(source.includes(forbidden), false, `P3 policy contains forbidden coupling '${forbidden}'`);
  }
});

process.on('exit', () => rmSync(compiledRoot, { recursive: true, force: true }));
