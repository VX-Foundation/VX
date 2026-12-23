import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const overlay = [
  'packages/devtools/src/overlay.ts',
  'packages/devtools/src/overlay-ui.ts',
  'packages/devtools/src/overlay-tabs-components.ts',
  'packages/devtools/src/overlay-tabs-data.ts',
  'packages/devtools/src/overlay-tabs-audit.ts',
  'packages/devtools/src/overlay-styles-base.ts',
  'packages/devtools/src/overlay-styles-components.ts',
  'packages/devtools/src/overlay-styles-panels.ts'
].map(read).join('\n');
const inspector = read('packages/devtools/src/inspector.ts');
const protocol = read('packages/devtools/src/protocol.ts');
const store = read('packages/devtools/src/store.ts');
const runtimeState = read('packages/runtime/src/state.ts');
const query = read('packages/runtime/src/query/resource.ts');
const router = read('packages/router/src/runtime/client.ts') + read('packages/router/src/runtime/client-navigation.ts');
const bundler = read('packages/bundler/src/plugin.ts') + read('packages/bundler/src/plugin-entry-modules.ts');
const clientEmitter = read('packages/compiler/src/codegen/dom-emitter.ts');
const serverEmitter = read('packages/compiler/src/codegen/server.ts');
const docs = read('docs/runtime/devtools.md');

for (const tab of ['components','reactivity','data','route','seo','hydration','visual','a11y','bundle','pwa','problems']) {
  assert.ok(overlay.includes(`'${tab}'`), `VX DevTools is missing the ${tab} tab.`);
}
assert.ok(overlay.includes("attachShadow({ mode: 'open' })"), 'DevTools overlay must use Shadow DOM isolation.');
assert.ok(overlay.includes("host.id = 'vx-devtools-root'"), 'Floating DevTools root is missing.');
assert.ok(overlay.includes('picker-outline') && overlay.includes('getBoundingClientRect()'), 'DOM picker highlight is missing.');
assert.ok(inspector.includes('inspectDOM') && inspector.includes('matchedCSSRules') && inspector.includes('resolvedVisualTokens'), 'DOM/Visual/CSS inspection is incomplete.');
assert.ok(inspector.includes('auditAccessibility') && inspector.includes('inspectHydration') && inspector.includes('componentInclusionReasons'), 'A11y/hydration/bundle inspection is incomplete.');
for (const category of ['component','state','derive','effect','query','action','cache','route','hydration','island','seo','visual','accessibility','source','bundle','diagnostic','build','performance','hmr','render-fabric','pwa']) {
  assert.ok(protocol.includes(`'${category}'`), `DevTools protocol category '${category}' is missing.`);
}
assert.ok(store.includes('diagnostics') && store.includes('renderFabric') && store.includes('serverPayloads') && store.includes('pwa'), 'DevTools store does not retain required observation channels.');
assert.ok(runtimeState.includes('dependencies: dependencyIds(subscriber)'), 'Reactive dependency instrumentation is missing.');
assert.ok(query.includes("tags") && query.includes("hash"), 'Query key/tag observation is missing.');
assert.ok(router.includes("'route:current'") && router.includes("'seo:current'"), 'Router/SEO current-state observation is missing.');
assert.ok(bundler.includes("pathname === '/_vx/devtools/manifest'"), 'Development manifest endpoint is missing.');
assert.ok(bundler.includes("config?.command === 'serve'") && bundler.includes("const devtoolsSetup = development ?") && bundler.includes("await import('@vx-foundation/devtools')"), 'DevTools source must only be generated for the Vite serve command.');
assert.ok(!/^import .*@vx-foundation\/devtools/m.test(bundler), 'Bundler must not statically import DevTools into production code.');
assert.ok(bundler.includes("name: 'hydration.startup'") && bundler.includes("name: 'hydration.islands'") && bundler.includes("...(development ?"), 'Hydration timing instrumentation is missing.');
assert.ok(clientEmitter.includes("this.component?.contract.id") && serverEmitter.includes("this.component?.contract.id"), 'Client/SSR source markers must be component-qualified.');
for (const phrase of ['mounted `.vx` tree','reactive','Queries, actions, cache, and tags','Resolved SEO','Hydration and islands','Visual, DOM, CSS, tokens','Accessibility','Bundle participation','Production builds','PWA']) {
  assert.ok(docs.includes(phrase), `DevTools documentation is missing '${phrase}'.`);
}

console.log('VX integrated DevTools verification passed.');
