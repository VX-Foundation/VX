import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const limits = new Map([
  ['packages/runtime/src/server-platform/render.ts', 720],
  ['packages/runtime/src/server-platform/render-markup.ts', 400],
  ['packages/bundler/src/service-workers.ts', 700],
  ['packages/bundler/src/service-worker-client.ts', 220],
  ['packages/bundler/src/plugin.ts', 800],
  ['packages/bundler/src/plugin-entry-modules.ts', 220],
  ['packages/core/src/cli/commands/governance.ts', 700],
  ['packages/core/src/cli/commands/governance-io.ts', 180]
]);

for (const [file, maximum] of limits) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/u).length;
  assert.ok(lines <= maximum, `VX_ARCHITECTURAL_HOTSPOT_REGRESSION: ${file} has ${lines} lines; maximum is ${maximum}.`);
}
console.log('VX P1-G.2 architectural hotspot gate verified: production renderer/bundler responsibilities remain decomposed.');
