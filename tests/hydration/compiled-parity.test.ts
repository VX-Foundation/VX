// @vitest-environment jsdom
import { describe, expect, it, onTestFinished } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '@vx-foundation/compiler/core';
import {
  createHydrationRegistry, hydrateIslands, nextTick,
  type HydratableComponentModule, type RuntimeContextInput
} from '@vx-foundation/runtime/client';
import { createRequestRuntime, createServerRenderContext } from '@vx-foundation/runtime/server';

interface ClientModule extends HydratableComponentModule {
  default(root: Element, props: object, runtime: RuntimeContextInput): () => void;
}

// Native data: modules need an absolute URL for the emitted runtime import.
async function loadGenerated(code: string, target: 'client' | 'server') {
  const specifier = `@vx-foundation/runtime/${target}`;
  const source = code.replace(specifier, import.meta.resolve(specifier));
  return import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

async function render(source: string, hydration: 'full' | 'islands') {
  const parsed = parse(source, 'src/pages/parity.vx');
  expect(parsed.diagnostics).toEqual([]);
  const analysis = analyze(parsed.ast);
  expect(analysis.diagnostics).toEqual([]);
  const output = lower(parsed.ast, analysis.graph, analysis.visual, analysis.data);
  const client: ClientModule = await loadGenerated(output.clientCode, 'client');
  const server = await loadGenerated(output.serverCode, 'server');
  const runtime = createRequestRuntime({ requestId: 'parity', routeId: 'home' });
  const context = createServerRenderContext({ runtime, routeId: 'home', requestURL: new URL('https://vx.test/'), hydration });
  const root = document.createElement('main');
  try {
    root.innerHTML = await server.renderComponent({}, context);
    return { root, client, islands: context.islands };
  } finally {
    context.dispose();
    runtime.dispose();
  }
}

function mountFull(root: Element, client: ClientModule) {
  const hydration = createHydrationRegistry(root, { recovery: 'throw' });
  try {
    onTestFinished(client.default(root, {}, { hydration }));
    expect(hydration.finalize()).toEqual([]);
  } finally {
    hydration.dispose();
  }
}

describe('compiled DOM and SSR parity', () => {
  it('keeps a reversed column through hydration and updates its direction on click', async () => {
    const { root, client } = await render(`#script
  state flipped: Bool = true
  action toggle() { flipped = !flipped }
#end script
#view
  View @column(reverse: flipped) { Button("Toggle") { click => toggle() } }
#end view`, 'full');
    const column = root.querySelector('div')!;
    expect(column.style.flexDirection).toBe('column-reverse');
    mountFull(root, client);
    expect(column.style.flexDirection).toBe('column-reverse');
    column.querySelector('button')!.click();
    await nextTick();
    expect(column.style.flexDirection).toBe('column');
  });

  it.each(['full', 'islands'] as const)('mounts new branches after %s hydration ends', async (mode) => {
    const { root, client, islands } = await render(`#script
  state open: Bool = false
  action toggle() { open = !open }
#end script
#view
  Button("Toggle") { click => toggle() }
  if open { Text("Open") } else { Text("Closed") }
#end view`, mode);
    const button = root.querySelector('button')!;
    if (mode === 'full') mountFull(root, client);
    else {
      expect(islands).toHaveLength(1);
      onTestFinished(await hydrateIslands({
        root, state: { routeId: 'home', url: '/', islands },
        modules: { [islands[0]!.moduleId]: async () => client },
        recovery: 'throw', onError(error) { throw error; }
      }));
    }
    expect(root.querySelector('button')).toBe(button);
    for (const expected of ['Open', 'Closed']) {
      button.click();
      await nextTick();
      expect(root.querySelector('span')?.textContent).toBe(expected);
    }
  });

  it.each([['["a"]', 'a'], ['[]', 'Empty']])('reuses a collection with an empty branch for %s', async (items, expected) => {
    const { root, client } = await render(`#script
  state items: String[] = ${items}
#end script
#view
  View {
    for item in items keyed(item) { Text(item) } empty { Text("Empty") }
  }
#end view`, 'full');
    const span = root.querySelector('span');
    expect(root.textContent).toBe(expected);
    mountFull(root, client);
    expect(root.querySelectorAll('span')).toHaveLength(1);
    expect(root.querySelector('span')).toBe(span);
    expect(root.textContent).toBe(expected);
  });

  it('initializes forward dependencies before derived values on both targets', async () => {
    const { root, client } = await render(`#script
  derive doubled: Int = count * 2
  state count: Int = 2
#end script
#view
  Text(doubled)
#end view`, 'full');
    expect(root.textContent).toBe('4');
    mountFull(root, client);
    expect(root.textContent).toBe('4');
  });
});
