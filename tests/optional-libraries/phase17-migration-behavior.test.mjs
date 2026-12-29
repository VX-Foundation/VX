import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applyExternalFrameworkMigration, assertNoLegacyExternalFrameworkMigrationRequired, detectLegacyExternalFramework } from '../../packages/core/dist/cli/migration/external-framework.js';

function fixture(name, files, dependencies = { '@vx-foundation/vx': '^0.2.0' }) {
  const root = mkdtempSync(join(tmpdir(), `vx-p17-${name}-`)); mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name, private: true, dependencies }, null, 2)}\n`);
  for (const [file, source] of Object.entries(files)) writeFileSync(join(root, 'src', file), source);
  return root;
}
function cleanup(root) { rmSync(root, { recursive: true, force: true }); }

test('react-only project is diagnosed, migrated once, then accepted', () => {
  const root = fixture('react-only', { 'Probe.tsx': 'export default function Probe(){ return <div /> }' });
  try {
    const before = detectLegacyExternalFramework(root); assert.equal(before.framework, 'react'); assert.equal(before.packageName, '@vx-foundation/react'); assert.equal(before.installed, false); assert.equal(before.diagnostics[0]?.code, 'VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED');
    assert.throws(() => assertNoLegacyExternalFrameworkMigrationRequired(root), /VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED/);
    const applied = applyExternalFrameworkMigration(root); assert.equal(applied.diagnostics[0]?.code, 'VX_EXTERNAL_FRAMEWORK_MIGRATION_APPLIED');
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')); assert.equal(manifest.dependencies['@vx-foundation/react'], '^0.2.0'); assert.equal(manifest.dependencies['@vx-foundation/vue'], undefined); assert.equal(manifest.dependencies['@vx-foundation/svelte'], undefined);
    assert.doesNotThrow(() => assertNoLegacyExternalFrameworkMigrationRequired(root));
  } finally { cleanup(root); }
});

test('mixed-framework project fails closed and is not mutated', () => {
  const root = fixture('mixed-framework', { 'Probe.tsx': 'export default function Probe(){ return <div /> }', 'Other.vue': '<template><div /></template>' });
  try {
    const before = readFileSync(join(root, 'package.json'), 'utf8'); const plan = applyExternalFrameworkMigration(root);
    assert.equal(plan.diagnostics[0]?.code, 'VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT'); assert.equal(readFileSync(join(root, 'package.json'), 'utf8'), before);
    assert.throws(() => assertNoLegacyExternalFrameworkMigrationRequired(root), /VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT/);
  } finally { cleanup(root); }
});

test('already-integrated project is accepted without mutation', () => {
  const root = fixture('already-integrated', { 'Probe.svelte': '<div />' }, { '@vx-foundation/vx': '^0.2.0', '@vx-foundation/svelte': '^0.2.0' });
  try { const before = readFileSync(join(root, 'package.json'), 'utf8'); const plan = applyExternalFrameworkMigration(root); assert.equal(plan.installed, true); assert.deepEqual(plan.diagnostics, []); assert.equal(readFileSync(join(root, 'package.json'), 'utf8'), before); } finally { cleanup(root); }
});
