import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

import { parse } from '../packages/language/dist/index.js';
import { analyze, lower } from '../packages/compiler/dist/index.js';

async function main() {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const source = `#script
  state count: Int = 0
  derive doubled: Int = count * 2
  action increment() { count++ }
  #end script
  #view
  Text("Value: " + count)
  Text("Double: " + doubled)
  Button("Increment") { click => increment() }
  #end view`;

  const parsed = parse(source, 'counter.vx');
  assert.deepEqual(parsed.diagnostics, []);
  const analysis = analyze(parsed.ast);
  assert.deepEqual(analysis.diagnostics, []);
  const lowered = lower(parsed.ast, analysis.graph);
  assert.match(lowered.clientCode, /count\.value\+\+/);
  assert.doesNotMatch(lowered.clientCode, /ctx:\s*any|ctxVar/);

  const window = installDom(root);
  const directory = await mkdtemp(join(tmpdir(), 'vx-phase1-'));
  try {
    const runtimeUrl = pathToFileURL(join(root, 'packages/runtime/dist/client.js')).href;
    const modulePath = join(directory, 'counter.mjs');
    await writeFile(
      modulePath,
      lowered.clientCode.replace("'@vx-foundation/runtime/client'", JSON.stringify(runtimeUrl)),
      'utf8'
    );

    const { default: mount } = await import(`${pathToFileURL(modulePath).href}?run=${Date.now()}`);
    const mountRoot = window.document.createElement('main');
    window.document.body.append(mountRoot);
    const unmount = mount(mountRoot);
    const texts = () => [...mountRoot.querySelectorAll('[data-vx-widget="Text"]')].map((node) => node.textContent);
    const button = mountRoot.querySelector('button');

    assert.ok(button, 'The counter must render its button.');
    assert.deepEqual(texts(), ['Value: 0', 'Double: 0']);
    button.click();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(texts(), ['Value: 1', 'Double: 2']);

    unmount();
    assert.equal(mountRoot.childNodes.length, 0);
    window.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  console.log('VX Phase 1 runtime verification passed (counter, derived value, event, cleanup).');

}

// The runtime is exercised against a real DOM implementation, the one its own tests use, so this
// check follows the runtime as it grows instead of a hand-written imitation of the DOM.
function installDom(root) {
  const { JSDOM } = createRequire(join(root, 'packages/runtime/package.json'))('jsdom');
  const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  for (const name of Object.getOwnPropertyNames(window)) {
    if (name in globalThis) continue;
    Object.defineProperty(globalThis, name, { configurable: true, get: () => window[name] });
  }
  return window;
}

await main();
