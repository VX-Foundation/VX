import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileComponentProject } from '../packages/compiler/dist/project.js';
import {
  assertExternalSerializable,
  cloneExternalSerializable,
  normalizeExternalIslandStrategy
} from '../packages/interop/dist/external.js';
import { createReactIslandWithRuntime } from '../packages/react/dist/testing.js';
import { createVueIslandWithRuntime } from '../packages/vue/dist/testing.js';
import { createSvelteIslandWithRuntime } from '../packages/svelte/dist/testing.js';
import { mountExternalIsland } from '../packages/runtime/dist/external-islands.js';
import { detectExternalFrameworkUsage, discoverExternalComponents, loadExternalFrameworkPlugins } from '../packages/bundler/dist/interop.js';
import { vitePluginVX } from '../packages/bundler/dist/plugin.js';

const root = mkdtempSync(join(tmpdir(), 'vx-multi-framework-'));
const pages = join(root, 'src', 'pages');
mkdirSync(pages, { recursive: true });
writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'vx-interop-smoke', private: true, type: 'module' }));
writeFileSync(join(pages, 'Reviews.tsx'), `export default function Reviews(props: { message?: string; onSelected?: (value: string) => void }) { return null; }`);
writeFileSync(join(pages, 'Chart.vue'), `<template><div>{{ message }}</div></template>\n<script setup lang="ts">defineProps<{ message?: string }>()</script>`);
writeFileSync(join(pages, 'Chat.svelte'), `<script lang="ts">let { message = '', onSelected } = $props();</script>\n<button onclick={() => onSelected?.('ok')}>{message}</button>`);
writeFileSync(join(pages, 'Unused.tsx'), `export default function Unused() { return null; }`);

const pageSource = `#script
  import Reviews from "./Reviews.tsx"
  import Chart from "./Chart.vue"
  import Chat from "./Chat.svelte"
  state message: String = "hello"
#end script

#view
  View {
    External @externalHost {
      component: Reviews
      props: { message: message }
      client: "visible"
      selected => console.log($event)
      Text("Loading reviews")
    }
    External {
      component: Chart
      props: { message: message }
      client: "idle"
    }
    External {
      component: Chat
      props: { message: message }
      client: "interaction"
      selected => console.log($event)
    }
  }

  @externalHost { width: fill maxWidth: 800 }
#end view
`;
writeFileSync(join(pages, 'page.vx'), pageSource);

const compiled = compileComponentProject(join(pages, 'page.vx'), { rootDir: root });
assert.equal(compiled.diagnostics.filter((diagnostic) => diagnostic.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED').length, 3);
assert.equal(compiled.diagnostics.length, 3);
assert.equal(compiled.artifacts.size, 0, 'Pure VX must not emit executable artifacts for disabled external sources.');
writeFileSync(join(pages, 'Reviews.tsx'), `${readFileSync(join(pages, 'Reviews.tsx'), 'utf8')}\n// revision change`);
const recompiled = compileComponentProject(join(pages, 'page.vx'), { rootDir: root });
assert.equal(recompiled.diagnostics.filter((diagnostic) => diagnostic.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED').length, 3);
assert.equal(recompiled.diagnostics.length, 3);
assert.equal(recompiled.artifacts.size, 0, 'Pure VX must remain fail-closed after external source changes.');

const externals = discoverExternalComponents(root);
assert.equal(externals.length, 0, 'Pure VX must not discover disabled external components as active graph entries.');
assert.deepEqual(detectExternalFrameworkUsage(root), { reachableComponents: 0 });

const emptyRoot = mkdtempSync(join(tmpdir(), 'vx-multi-framework-unused-'));
mkdirSync(join(emptyRoot, 'src', 'pages'), { recursive: true });
writeFileSync(join(emptyRoot, 'package.json'), JSON.stringify({ name: 'vx-unused-external', private: true, type: 'module' }));
writeFileSync(join(emptyRoot, 'src', 'pages', 'page.vx'), '#view\n  Text("VX only")\n#end view\n');
writeFileSync(join(emptyRoot, 'src', 'pages', 'Unused.tsx'), 'export default function Unused() { return null; }');
assert.deepEqual(detectExternalFrameworkUsage(emptyRoot), { reachableComponents: 0 });

function writeFakePackage(projectRoot, packageName, source, packageJson = {}) {
  const segments = packageName.split('/');
  const directory = join(projectRoot, 'node_modules', ...segments);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: packageName, version: '0.0.0-test', type: 'module', main: './index.js', ...packageJson }));
  writeFileSync(join(directory, 'index.js'), source);
}

const toolchainRoot = mkdtempSync(join(tmpdir(), 'vx-multi-framework-toolchains-'));
mkdirSync(join(toolchainRoot, 'src', 'pages'), { recursive: true });
writeFileSync(join(toolchainRoot, 'package.json'), JSON.stringify({ name: 'vx-toolchain-loader-smoke', private: true, type: 'module' }));
writeFileSync(join(toolchainRoot, 'src', 'pages', 'Reviews.tsx'), 'export default function Reviews() { return null; }');
writeFileSync(join(toolchainRoot, 'src', 'pages', 'Chart.vue'), '<template><div /></template>');
writeFileSync(join(toolchainRoot, 'src', 'pages', 'Chat.svelte'), '<div />');
writeFileSync(join(toolchainRoot, 'src', 'pages', 'page.vx'), `#script
  import Reviews from "./Reviews.tsx"
  import Chart from "./Chart.vue"
  import Chat from "./Chat.svelte"
#end script
#view
  External { component: Reviews }
  External { component: Chart }
  External { component: Chat }
#end view
`);
writeFakePackage(toolchainRoot, '@vx-foundation/react', 'export function createReactVitePlugin(){ return { name: "fake-react" }; }', { exports: { './vite': './index.js' } });
writeFakePackage(toolchainRoot, '@vx-foundation/vue', 'export function createVueVitePlugin(){ return { name: "fake-vue" }; }', { exports: { './vite': './index.js' } });
writeFakePackage(toolchainRoot, '@vx-foundation/svelte', 'export function createSvelteVitePlugin(){ return { name: "fake-svelte" }; }', { exports: { './vite': './index.js' } });
const nativePlugins = await loadExternalFrameworkPlugins(toolchainRoot);
assert.deepEqual(nativePlugins, [], 'Pure VX must not load optional framework toolchains.');

const missingToolchainRoot = mkdtempSync(join(tmpdir(), 'vx-multi-framework-missing-toolchain-'));
mkdirSync(join(missingToolchainRoot, 'src', 'pages'), { recursive: true });
writeFileSync(join(missingToolchainRoot, 'package.json'), JSON.stringify({ name: 'vx-missing-toolchain-smoke', private: true, type: 'module' }));
writeFileSync(join(missingToolchainRoot, 'src', 'pages', 'Reviews.tsx'), 'export default function Reviews() { return null; }');
writeFileSync(join(missingToolchainRoot, 'src', 'pages', 'page.vx'), '#script\n  import Reviews from "./Reviews.tsx"\n#end script\n#view\n  External { component: Reviews }\n#end view\n');
assert.deepEqual(await loadExternalFrameworkPlugins(missingToolchainRoot), [], 'A project without an enabled integration must not load a toolchain.');

assert.equal(normalizeExternalIslandStrategy(undefined), 'visible');
assert.equal(normalizeExternalIslandStrategy('interaction'), 'interaction');
assert.throws(() => normalizeExternalIslandStrategy('eager'), /VX external island strategy/);

const valid = { id: 'product-1', nested: { flags: [true, null, 3] } };
assert.doesNotThrow(() => assertExternalSerializable(valid));
const cloned = cloneExternalSerializable(valid);
assert.deepEqual(JSON.parse(JSON.stringify(cloned)), valid);
assert.throws(() => assertExternalSerializable({ fn() {} }), /not serializable/);
assert.throws(() => assertExternalSerializable({ missing: undefined }), /cannot be undefined/);
assert.throws(() => assertExternalSerializable({ value: Number.NaN }), /finite number/);
assert.throws(() => assertExternalSerializable({ date: new Date() }), /plain objects/);
const cyclic = {}; cyclic.self = cyclic;
assert.throws(() => assertExternalSerializable(cyclic), /circular reference/);

const reactCalls = [];
const reactRoot = { render(node) { reactCalls.push(['render', node]); }, unmount() { reactCalls.push(['unmount']); } };
const react = createReactIslandWithRuntime('ReactComponent', {
  react: { createElement(component, props) { return { component, props }; } },
  client: { createRoot() { reactCalls.push(['create']); return reactRoot; }, hydrateRoot(_target, node) { reactCalls.push(['hydrate', node]); return reactRoot; } }
});
const reactInstance = react.mount({} , { count: 1 }, { hydrate: true });
reactInstance.update({ count: 2 });
reactInstance.destroy();
assert.deepEqual(reactCalls.map(([name]) => name), ['hydrate', 'render', 'unmount']);

const vueState = {};
let vueUnmounts = 0;
const vue = createVueIslandWithRuntime('VueComponent', {
  reactive(value) { Object.assign(vueState, value); return vueState; },
  createApp() { return { mount() {}, unmount() { vueUnmounts += 1; } }; }
});
const vueInstance = vue.mount({}, { label: 'first', removed: true });
vueInstance.update({ label: 'second' });
vueInstance.destroy();
assert.deepEqual(vueState, { label: 'second' });
assert.equal(vueUnmounts, 1);

const svelteCalls = [];
const targetForSvelte = { replaceChildren() { svelteCalls.push('clear'); } };
let svelteSequence = 0;
const svelte = createSvelteIslandWithRuntime('SvelteComponent', {
  mount(_component, options) { svelteCalls.push(`mount:${options.props.value}`); return { id: ++svelteSequence }; },
  unmount(instance) { svelteCalls.push(`unmount:${instance.id}`); }
}, { remountOnUpdate: true });
const svelteInstance = svelte.mount(targetForSvelte, { value: 1 });
svelteInstance.update({ value: 2 });
svelteInstance.destroy();
assert.deepEqual(svelteCalls, ['mount:1', 'unmount:1', 'clear', 'mount:2', 'unmount:2']);

const runtimeCalls = [];
const attrs = new Map();
attrs.set('data-vx-external-framework', '@example/adapter');
attrs.set('data-vx-external-module', 'vx:external:test');
const target = {
  // The fallback VX rendered inside the host: an element always has its list of children.
  childNodes: [],
  replaceChildren() { runtimeCalls.push('clear'); },
  getAttribute(name) { return attrs.get(name) ?? null; },
  setAttribute(name, value) { attrs.set(name, value); },
  addEventListener() {}, removeEventListener() {}
};
let mountedProps;
const module = {
  __vxExternal: { id: 'vx:external:test', framework: '@example/adapter', source: './Reviews.ext', exportName: 'default' },
  mountExternal(_target, props) {
    mountedProps = props;
    runtimeCalls.push('mount');
    return { update(next) { mountedProps = next; runtimeCalls.push('update'); }, destroy() { runtimeCalls.push('destroy'); } };
  }
};
let eventPayload;
assert.throws(() => mountExternalIsland(target, module, { value: 0 }, 'none', { selected() {} }), /VX_EXTERNAL_EVENT_DISABLED/);
const controller = mountExternalIsland(target, module, { value: 1 }, 'load', { selected(payload) { eventPayload = payload; } });
assert.equal(typeof mountedProps.onSelected, 'function');
mountedProps.onSelected('chosen');
assert.equal(eventPayload, 'chosen');
controller.update({ value: 2 });
assert.equal(mountedProps.value, 2);
assert.throws(() => controller.update({ value: 3, onSelected: 'collision' }), /VX_EXTERNAL_EVENT_PROP_CONFLICT/);
controller.dispose();
assert.deepEqual(runtimeCalls, ['clear', 'mount', 'update', 'destroy']);

const writeCase = (name, source) => {
  const file = join(pages, `${name}.vx`);
  writeFileSync(file, source);
  return compileComponentProject(file, { rootDir: root });
};
const direct = writeCase('direct-external', '#script\n  import Reviews from "./Reviews.tsx"\n#end script\n#view\n  Reviews {}\n#end view\n');
assert(direct.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
const named = writeCase('named-external', '#script\n  import { Reviews } from "./Reviews.tsx"\n#end script\n#view\n  Text("x")\n#end view\n');
assert(named.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
const noneWithEvent = writeCase('none-event', '#script\n  import Reviews from "./Reviews.tsx"\n#end script\n#view\n  External {\n    component: Reviews\n    client: "none"\n    selected => console.log($event)\n  }\n#end view\n');
assert(noneWithEvent.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
const invalidStrategy = writeCase('invalid-strategy', '#script\n  import Reviews from "./Reviews.tsx"\n#end script\n#view\n  External {\n    component: Reviews\n    client: "eager"\n  }\n#end view\n');
assert(invalidStrategy.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
const none = writeCase('none-static', '#script\n  import Reviews from "./Reviews.tsx"\n#end script\n#view\n  External {\n    component: Reviews\n    client: "none"\n    Text("fallback")\n  }\n#end view\n');
assert.equal(none.artifacts.size, 0);
assert(none.diagnostics.some((entry) => entry.code === 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));

const plugin = vitePluginVX({ root });
plugin.configResolved?.({ root, command: 'serve' });
const watchFiles = [];
const browserEntry = await plugin.load.call({ addWatchFile(file) { watchFiles.push(file); } }, '\0vx-browser-app');
const browserCode = typeof browserEntry === 'string' ? browserEntry : browserEntry?.code;
assert.equal(typeof browserCode, 'string');
for (const descriptor of externals) assert.match(browserCode, new RegExp(`virtual:vx-external/${encodeURIComponent(descriptor.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
assert.doesNotMatch(browserCode, /Unused\.tsx/);
for (const descriptor of externals) {
  const virtualId = `\0vx-external:${descriptor.id}`;
  const wrapper = await plugin.load.call({ addWatchFile(file) { watchFiles.push(file); } }, virtualId);
  const wrapperCode = typeof wrapper === 'string' ? wrapper : wrapper?.code;
  assert.equal(typeof wrapperCode, 'string');
  assert.match(wrapperCode, new RegExp(descriptor.framework));
  if (descriptor.framework === 'react') {
    assert.match(wrapperCode, /@vx-foundation\/react\/client/);
    assert.doesNotMatch(wrapperCode, /react-dom\/client|from ['"]react['"]/);
  }
  if (descriptor.framework === 'vue') assert.match(wrapperCode, /createVueIsland/);
  if (descriptor.framework === 'svelte') assert.match(wrapperCode, /createSvelteIsland/);
}
assert(externals.every((descriptor) => watchFiles.includes(descriptor.resolvedPath)));
const nativeHmrResult = await plugin.handleHotUpdate?.({ file: join(root, 'package.json') });
assert.equal(nativeHmrResult, undefined, 'VX must not filter native framework HMR modules');

console.log('Multi-framework interop verification passed (External boundary, serialization/events, native adapters/toolchain loading, reachable-graph discovery, SSR isolation, revisions, and Vite wrappers).');
