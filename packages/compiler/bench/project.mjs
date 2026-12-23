import { fileURLToPath } from 'node:url';
import { clearTSProgramCache, getTSProgramCacheStats } from '../dist/index.js';
import { compileComponentProject } from '../dist/project.js';

const rootDir = fileURLToPath(new URL('../../cli/templates/starter/', import.meta.url));
const entry = 'src/pages/page.vx';
clearTSProgramCache();
const samples = [];
for (let run = 0; run < 6; run++) {
  const start = performance.now();
  const build = compileComponentProject(entry, { rootDir, tsCheck: true });
  const durationMs = performance.now() - start;
  const errors = build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length || !build.artifacts.has(build.entryId)) {
    throw new Error(`Compiler benchmark failed for ${entry}: ${errors.map((item) => item.message).join('\n')}`);
  }
  samples.push(durationMs);
}
const warmMs = samples.slice(1).sort((a, b) => a - b);
console.log(JSON.stringify({
  benchmark: '@vx-foundation/compiler',
  fixture: 'starter/src/pages/page.vx',
  node: process.version,
  coldMs: samples[0],
  warmMedianMs: warmMs[2],
  samplesMs: samples,
  cache: getTSProgramCacheStats()
}));
