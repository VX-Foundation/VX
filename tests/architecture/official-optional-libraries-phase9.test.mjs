import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));
const concrete = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte|@vitejs\/plugin-react|@vitejs\/plugin-vue|@sveltejs\/vite-plugin-svelte/i;
function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(resolve(root, dir))) {
    const relative = join(dir, name);
    const stats = statSync(resolve(root, relative));
    if (stats.isDirectory()) out.push(...sourceFiles(relative));
    else if (name.endsWith('.ts')) out.push(relative);
  }
  return out;
}

test('P9 bundler source contains no concrete external-framework knowledge', () => {
  for (const path of sourceFiles('packages/bundler/src')) assert.doesNotMatch(source(path), concrete, `${path} contains concrete framework knowledge`);
  const interop = source('packages/bundler/src/interop.ts');
  for (const token of ['usage.react', 'usage.vue', 'usage.svelte']) assert.ok(!interop.includes(token), `legacy selector remains: ${token}`);
});

test('P9 toolchain selection uses opaque adapter identity and standardized Vite factory', () => {
  const interop = source('packages/bundler/src/interop.ts');
  assert.match(interop, /discoverExternalFrameworkApplicationState/);
  assert.match(interop, /const entrypoint = `\$\{host\.adapter\.id\}\/vite`/);
  assert.match(interop, /createExternalFrameworkVitePlugin/);
  assert.doesNotMatch(interop, /if\s*\([^)]*framework\s*===/);
});

test('P9 Pure VX and graphs without reachable External Islands load no toolchain', () => {
  const interop = source('packages/bundler/src/interop.ts');
  assert.match(interop, /if \(descriptors\.length === 0\) return Object\.freeze\(\[\]\)/);
  assert.match(interop, /state\.mode === 'pure-vx'/);
  assert.match(interop, /VX_EXTERNAL_FRAMEWORK_NOT_ENABLED/);
});

test('P9 virtual wrapper uses only the standardized optional-library client factory', () => {
  const interop = source('packages/bundler/src/interop.ts');
  assert.match(interop, /const clientEntrypoint = `\$\{descriptor\.framework\}\/client`/);
  assert.match(interop, /createExternalIsland/);
  assert.doesNotMatch(interop, /create(?:React|Vue|Svelte)Island/);
});

test('P9 all official external integrations expose standardized client and Vite factories', () => {
  for (const name of ['react', 'vue', 'svelte']) {
    assert.match(source(`packages/${name}/src/client.ts`), /as createExternalIsland/);
    assert.match(source(`packages/${name}/src/vite.ts`), /as createExternalFrameworkVitePlugin/);
    const manifest = json(`packages/${name}/package.json`);
    assert.ok(manifest.exports['./client']);
    assert.ok(manifest.exports['./vite']);
  }
});

test('P9 HMR does not rediscover external source ownership by source extension', () => {
  const plugin = source('packages/bundler/src/plugin.ts');
  assert.match(plugin, /if \(externalDescriptor\) \{/);
  assert.doesNotMatch(plugin, /isExternalFrameworkSource/);
  assert.doesNotMatch(plugin, concrete);
});

test('P9 preserves the neutral Phase 8 compiler boundary and declares Phase 10 as next dependency gate', () => {
  for (const path of sourceFiles('packages/compiler/src')) assert.doesNotMatch(source(path), concrete, `${path} regressed compiler neutrality`);
  const contract = json('quality/official-optional-libraries/phase9-bundler-adapter-pipeline-contract.json');
  assert.equal(contract.rules.dependencyIsolationRemainsPhase10, true);
  const manifest = json('packages/bundler/package.json');
  assert.equal(manifest.dependencies['@vx-foundation/interop'], 'workspace:*');
});
