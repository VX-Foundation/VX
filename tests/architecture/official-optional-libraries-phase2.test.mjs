import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-optional-library-p2-'));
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
  shimPath
], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
if (compile.status !== 0) {
  process.stderr.write(compile.stderr || '');
  process.stdout.write(compile.stdout || '');
  throw new Error('Unable to compile the Phase 2 registry test target.');
}
const registryModule = await import(pathToFileURL(join(compiledRoot, 'out/optional-library-registry.js')).href);
const {
  OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION,
  OfficialOptionalLibraryRegistry,
  OfficialOptionalLibraryRegistryError,
  discoverInstalledOfficialOptionalLibraries,
  loadInstalledOfficialOptionalLibrary,
  validateOfficialOptionalLibraryPackageManifest
} = registryModule;

function externalManifest(name, overrides = {}) {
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
        },
        ...overrides
      }
    }
  };
}

function writePackage(rootDir, manifest) {
  const path = join(rootDir, 'node_modules', ...manifest.name.split('/'));
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(path, 'index.js'), "throw new Error('registry discovery must never execute package code');\n");
  return path;
}

test('P2 registers the existing PWA package through explicit Official Optional Library metadata', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'packages/pwa/package.json'), 'utf8'));
  assert.equal(manifest.vx.optionalLibrary.schemaVersion, OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION);
  assert.equal(manifest.vx.optionalLibrary.kind, 'capability');
  // The package in the repository supports the release line the repository is at.
  const registry = new OfficialOptionalLibraryRegistry(manifest.version);
  const registered = registry.registerPackageManifest(manifest, { manifestPath: 'packages/pwa/package.json' });
  assert.equal(registered.id, '@vx-foundation/pwa');
  assert.equal(registered.kind, 'capability');
  assert.ok(Object.isFrozen(registered));
  assert.ok(Object.isFrozen(registered.metadata));
});

test('P2 rejects forged, incompatible, malformed or unexported adapter metadata fail-closed', () => {
  const forged = externalManifest('@vx-foundation/example', { authority: 'other-authority' });
  const incompatible = externalManifest('@vx-foundation/example', {
    compatibility: { minVXVersion: '1.0.0', maxVXVersionExclusive: '2.0.0' }
  });
  const badAbi = externalManifest('@vx-foundation/example', {
    adapter: { abiVersion: 99, entrypoint: './missing' }
  });
  const identity = externalManifest('@vx-foundation/example', { id: '@vx-foundation/other' });
  const codes = new Set([
    ...validateOfficialOptionalLibraryPackageManifest(forged, '0.2.0'),
    ...validateOfficialOptionalLibraryPackageManifest(incompatible, '0.2.0'),
    ...validateOfficialOptionalLibraryPackageManifest(badAbi, '0.2.0'),
    ...validateOfficialOptionalLibraryPackageManifest(identity, '0.2.0')
  ].map((entry) => entry.code));
  for (const code of [
    'VX_OPTIONAL_LIBRARY_AUTHORITY_INVALID',
    'VX_OPTIONAL_LIBRARY_VERSION_INCOMPATIBLE',
    'VX_OPTIONAL_LIBRARY_ADAPTER_ABI_MISMATCH',
    'VX_OPTIONAL_LIBRARY_ADAPTER_EXPORT_MISSING',
    'VX_OPTIONAL_LIBRARY_IDENTITY_MISMATCH'
  ]) assert.ok(codes.has(code), `missing ${code}`);
});

test('P2 judges a prerelease host by the release line it leads to', () => {
  const library = externalManifest('@vx-foundation/example', {
    compatibility: { minVXVersion: '0.4.0', maxVXVersionExclusive: '0.5.0' }
  });
  const refused = (host) => validateOfficialOptionalLibraryPackageManifest(library, host)
    .some((entry) => entry.code === 'VX_OPTIONAL_LIBRARY_VERSION_INCOMPATIBLE');
  assert.equal(refused('0.4.0'), false);
  assert.equal(refused('0.4.0-next.1'), false, 'a prerelease of the first supported release belongs to that line');
  assert.equal(refused('0.4.0-canary.abc123.7'), false);
  assert.equal(refused('0.4.3-next.2'), false);
  assert.equal(refused('0.3.9'), true);
  assert.equal(refused('0.5.0-next.1'), true, 'a prerelease of the first unsupported release is outside the window');
  assert.equal(refused('0.5.0'), true);
});

test('P2 discovery reads only installed direct dependency manifests carrying vx.optionalLibrary metadata', () => {
  const project = mkdtempSync(join(tmpdir(), 'vx-p2-project-'));
  try {
    writeFileSync(join(project, 'package.json'), JSON.stringify({
      name: 'example-app',
      version: '1.0.0',
      dependencies: {
        '@vx-foundation/example-external': '0.2.0',
        '@vx-foundation/core': '0.2.0'
      }
    }, null, 2));
    writePackage(project, externalManifest('@vx-foundation/example-external'));
    writePackage(project, {
      name: '@vx-foundation/core',
      version: '0.2.0',
      exports: { '.': './index.js' }
    });
    mkdirSync(join(project, 'src'), { recursive: true });
    writeFileSync(join(project, 'src', 'component.foreign'), 'this source file must not trigger discovery\n');

    const registry = discoverInstalledOfficialOptionalLibraries({ root: project, hostVXVersion: '0.2.0' });
    assert.deepEqual(registry.list().map((entry) => entry.id), ['@vx-foundation/example-external']);
    assert.equal(registry.has('@vx-foundation/core'), false);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('P2 does not yet enforce one external framework: exclusivity remains Phase 3', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-a'));
  registry.registerPackageManifest(externalManifest('@vx-foundation/example-b'));
  assert.equal(registry.list().filter((entry) => entry.kind === 'external-framework').length, 2);
});

test('P2 rejects duplicate identities and explicit loads of missing libraries', () => {
  const registry = new OfficialOptionalLibraryRegistry('0.2.0');
  const manifest = externalManifest('@vx-foundation/example');
  registry.registerPackageManifest(manifest);
  assert.throws(
    () => registry.registerPackageManifest(manifest),
    (error) => error instanceof OfficialOptionalLibraryRegistryError && error.message.includes('VX_OPTIONAL_LIBRARY_DUPLICATE')
  );

  const project = mkdtempSync(join(tmpdir(), 'vx-p2-missing-'));
  try {
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'example-app', version: '1.0.0' }));
    assert.throws(
      () => loadInstalledOfficialOptionalLibrary(project, '@vx-foundation/not-installed', '0.2.0'),
      (error) => error instanceof OfficialOptionalLibraryRegistryError && error.message.includes('VX_OPTIONAL_LIBRARY_NOT_INSTALLED')
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test('P2 registry implementation contains no concrete external framework names or source-extension scanning', () => {
  const source = readFileSync(resolve(root, 'packages/interop/src/optional-library-registry.ts'), 'utf8').toLowerCase();
  for (const forbidden of ['react', 'vue', 'svelte', 'readdirsync', 'glob(', 'walkdir']) {
    assert.equal(source.includes(forbidden), false, `registry contains forbidden discovery coupling '${forbidden}'`);
  }
  assert.ok(source.includes("vx['optionallibrary']") || source.includes("vx['optionalLibrary']".toLowerCase()) || source.includes("'optionallibrary'"));
});

process.on('exit', () => rmSync(compiledRoot, { recursive: true, force: true }));
