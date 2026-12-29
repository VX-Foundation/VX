import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FakeElement, installFakeDom } from './test-support/fake-dom.mjs';
import { parse } from '../packages/language/dist/index.js';
import { analyze, lower } from '../packages/compiler/dist/index.js';

async function main() {
  installFakeDom();
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const source = `#script
    state compact: Bool = false
    action toggle() { compact = !compact }
  #end script
  #view
    View @column(gap: compact ? sm : lg) @page {
      Title("Dashboard") @title
      Button(compact ? "Expand" : "Compact") @primary(width: fill) {
        click => toggle()
      }
    }
    @page {
      inset: compact ? md : xl
      when viewport(max: md) { inset: md }
    }
  #end view`;

  const parsed = parse(source, 'phase2-runtime.vx');
  assert.deepEqual(parsed.diagnostics, []);
  const analysis = analyze(parsed.ast);
  assert.deepEqual(analysis.diagnostics, []);
  const output = lower(parsed.ast, analysis.graph, analysis.visual);
  assert.match(analysis.visual?.cssText ?? '', /@media/);

  const directory = await mkdtemp(join(tmpdir(), 'vx-phase2-'));
  try {
    const runtimeUrl = pathToFileURL(join(root, 'packages/runtime/dist/client.js')).href;
    const modulePath = join(directory, 'visual.mjs');
    await writeFile(modulePath, output.clientCode.replace("'@vx-foundation/runtime/client'", JSON.stringify(runtimeUrl)), 'utf8');
    const { default: mount } = await import(`${pathToFileURL(modulePath).href}?run=${Date.now()}`);

    const mountRoot = new FakeElement('main');
    const unmount = mount(mountRoot);
    const page = mountRoot.childNodes[0];
    assert(page instanceof FakeElement);
    assert.equal(page.dataset.vxLayout, 'column');
    assert.equal(page.dataset.vxRole, 'page');
    assert.match(page.getAttribute('class') ?? '', /^vx-/);
    assert.equal(page.style.getPropertyValue('gap'), '1.5rem');
    assert.equal(page.style.getPropertyValue('padding'), '2rem');

    const heading = page.childNodes[0];
    const button = page.childNodes[1];
    assert(heading instanceof FakeElement && heading.tagName === 'H1');
    assert.equal(heading.textContent, 'Dashboard');
    assert(button instanceof FakeElement && button.tagName === 'BUTTON');
    assert.equal(button.textContent, 'Compact');
    assert.equal(document.head.childNodes.length, 0);

    button.dispatch('click');
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(page.style.getPropertyValue('gap'), '0.5rem');
    assert.equal(page.style.getPropertyValue('padding'), '1rem');
    assert.equal(button.textContent, 'Expand');

    unmount();
    assert.equal(mountRoot.childNodes.length, 0);
    assert.equal(document.head.childNodes.length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  console.log('VX Phase 2 runtime verification passed (static CSS, semantics, reactive visual bindings, cleanup).');
}

await main();
