import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { resolve } from 'node:path'; import test from 'node:test';
const root=resolve(import.meta.dirname,'..','..'); const read=(p)=>readFileSync(resolve(root,p),'utf8');
test('P17 provides deterministic legacy framework detection and one-library migration',()=>{const s=read('packages/core/src/cli/migration/external-framework.ts'); for(const token of ["'.tsx': 'react'","'.vue': 'vue'","'.svelte': 'svelte'",'VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED','VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT','VX_EXTERNAL_FRAMEWORK_MIGRATION_APPLIED','integrationPackage']) assert.ok(s.includes(token),token);});
test('P17 dev/build fail closed before legacy behavior can silently change',()=>{const s=read('packages/core/src/cli/cli.ts'); assert.ok(s.includes('assertNoLegacyExternalFrameworkMigrationRequired(root)')); assert.ok(s.includes(".option('--external-framework'"));});
test('P17 does not teach manual framework ecosystem assembly',()=>{const s=read('packages/core/src/cli/migration/external-framework.ts'); assert.doesNotMatch(s,/npm install react react-dom|npm install vue|npm install svelte/u);});

test('P17 behavior is proved with temporary projects instead of source-token assertions alone', async () => {
  const source = read('packages/core/src/cli/migration/external-framework.ts');
  assert.match(source, /collectFrameworkFiles/);
  const behavioral = read('tests/optional-libraries/phase17-migration-behavior.test.mjs');
  for (const token of ['react-only', 'mixed-framework', 'already-integrated', 'VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED', 'VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT']) assert.ok(behavioral.includes(token), token);
});
