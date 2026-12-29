import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8');

test('P1-G.2 render public API remains owned by render.ts facade', () => {
  const facade = read('packages/runtime/src/server-platform/render.ts');
  assert.ok(facade.includes("from './render-markup.js'"));
  for (const name of ['renderText','renderElement','renderCollection','renderExternalIsland']) assert.ok(facade.includes(name), name);
});

test('P1-G.2 service worker client generator remains exported from service-workers facade', () => {
  assert.ok(read('packages/bundler/src/service-workers.ts').includes("export { serviceWorkerClientRegistrationSource } from './service-worker-client.js'"));
});

test('P1-G.2 Vite plugin delegates generated runtime entries', () => {
  const plugin = read('packages/bundler/src/plugin.ts');
  assert.ok(plugin.includes("from './plugin-entry-modules.js'"));
  assert.ok(!plugin.includes('function nodeStandaloneEntryModule'));
  assert.ok(!plugin.includes('function browserEntryModule'));
});

test('P1-G.2 governance command surface delegates bounded IO helpers', () => {
  const command = read('packages/core/src/cli/commands/governance.ts');
  assert.ok(command.includes("from './governance-io.js'"));
  assert.ok(!command.includes('async function readTransparencyLogFile'));
});
