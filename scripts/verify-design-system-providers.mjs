import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importDtcgDesignTokens,
  importFigmaVariables,
  importStyleDictionary,
  importTokensStudio,
  importVxDesignSystemIR,
  watchDesignSystemFile
} from '../packages/design-system-providers/dist/index.js';
import { PluginHost } from '../packages/plugins/dist/host.js';
import { loadIsolatedIntegration } from '../packages/plugins/dist/sandbox.js';
import { loadDesignSystemProvider, resolveActiveDesignSystem } from '../packages/core/dist/design-system-provider.js';

const dtcg = importDtcgDesignTokens(JSON.stringify({
  color: {
    brand: { $type: 'color', $value: '#2563eb' },
    action: { $type: 'color', $value: '{color.brand}' }
  },
  space: { md: { $type: 'dimension', $value: { value: 16, unit: 'px' } } }
}), { name: 'dtcg-fixture', version: '1.0.0', source: 'tokens.json' });
assert.equal(dtcg.system.tokens['color.action'].value.ref, 'color.brand');
assert.match(dtcg.revision, /^sha256-/);

const styleDictionary = importStyleDictionary(JSON.stringify({
  color: {
    surface: { type: 'color', value: '#ffffff' },
    text: { type: 'color', value: '#111111' },
    action: { type: 'color', value: '{color.text}' }
  },
  spacing: { md: { value: '16px', comment: 'Type-less primitive is inferred safely.' } }
}), { name: 'style-dictionary-fixture', version: '1.0.0', source: 'style-dictionary.json' });
assert.equal(styleDictionary.metadata.format, 'style-dictionary');
assert.equal(styleDictionary.system.tokens['color.action'].value.ref, 'color.text');
assert.equal(styleDictionary.system.tokens['spacing.md'], '16px');
assert.throws(() => importStyleDictionary(JSON.stringify({ shadow: { card: { value: { x: 0, y: 1 } } } }), { name: 'style-dictionary-composite', version: '1.0.0' }), /declare a supported type/);

const legacy = importTokensStudio(JSON.stringify({
  color: { brand: { type: 'color', value: '#2563eb' } },
  spacing: { md: { type: 'spacing', value: '1rem' } }
}), { name: 'tokens-studio-fixture', version: '1.0.0', format: 'legacy' });
assert.equal(legacy.metadata.format, 'tokens-studio-legacy');
assert.throws(() => importDtcgDesignTokens(' '.repeat(4 * 1024 * 1024 + 1), { name: 'oversized', version: '1.0.0' }), /exceeds/);
assert.throws(() => importTokensStudio(JSON.stringify({ group: { typo: 42 } }), { name: 'invalid-legacy', version: '1.0.0', format: 'legacy' }), /must be a token\/group object/);
assert.throws(() => importTokensStudio(JSON.stringify({ a: { type: 'color', value: '#fff' }, b: { $type: 'color', $value: '#000' } }), { name: 'mixed', version: '1.0.0', format: 'auto' }), /mixed/i);

const figma = importFigmaVariables(JSON.stringify({ meta: {
  variableCollections: { 'VariableCollection:1': { id: 'VariableCollection:1', name: 'Theme', modes: [{ modeId: '1:0', name: 'Light' }, { modeId: '1:1', name: 'Dark' }] } },
  variables: {
    'Variable:1': { id: 'Variable:1', name: 'color/brand', variableCollectionId: 'VariableCollection:1', resolvedType: 'COLOR', valuesByMode: { '1:0': { r: 1, g: 1, b: 1, a: 1 }, '1:1': { r: 0, g: 0, b: 0, a: 1 } } },
    'Variable:2': { id: 'Variable:2', name: 'color/action', variableCollectionId: 'VariableCollection:1', resolvedType: 'COLOR', valuesByMode: { '1:0': { type: 'VARIABLE_ALIAS', id: 'Variable:1' }, '1:1': { type: 'VARIABLE_ALIAS', id: 'Variable:1' } } }
  }
} }), { name: 'figma-fixture', version: '1.0.0' });
assert.equal(figma.system.tokens['color.action'].value.ref, 'color.brand');
assert.ok(figma.system.themes?.Dark);
assert.throws(() => importFigmaVariables(JSON.stringify({ meta: { variableCollections: { c: { id: 'c', name: 'Theme', modes: [{ modeId: 'm0', name: 'Light' }, { modeId: 'm1', name: 'Dark Theme' }, { modeId: 'm2', name: 'Dark.Theme' }] } }, variables: {} } }), { name: 'figma-collision', version: '1.0.0' }), /duplicate theme/);

const irSource = JSON.stringify({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'mapped', version: '1.0.0',
  tokens: { 'color.brand': { kind: 'color', value: '#2563eb' } },
  components: { PrimaryButton: { widget: 'Button', props: { tone: { type: 'string' } }, events: { press: {} }, slots: { label: {} } } }
});
const mapped = importVxDesignSystemIR(irSource, { name: 'mapped', version: '1.0.0', mappings: [{ source: 'Figma/Button/Primary', component: 'PrimaryButton', props: { variant: 'tone' }, events: { click: 'press' }, slots: { text: 'label' } }] });
assert.equal(mapped.mappings[0].component, 'PrimaryButton');
assert.throws(() => importVxDesignSystemIR(irSource, { name: 'different-name', version: '1.0.0' }), /identity/);
assert.throws(() => importVxDesignSystemIR(irSource, { name: 'mapped', version: '2.0.0' }), /version/);
assert.throws(() => importVxDesignSystemIR(irSource, { name: 'mapped', version: '1.0.0', mappings: [{ source: 'Bad', component: 'Missing' }] }), /component/i);
const mappedChanged = importVxDesignSystemIR(irSource.replace('#2563eb', '#1d4ed8'), { name: 'mapped', version: '1.0.0' });
assert.notEqual(mapped.revision, mappedChanged.revision, 'VX IR revision must follow content, not only version metadata.');

const host = new PluginHost(process.cwd(), { grants: { 'design-provider': { execution: 'trusted', capabilities: ['design-system-provider'], permissions: [] } } });
await host.installTrusted({
  name: 'design-provider',
  manifest: { manifestVersion: 1, name: 'design-provider', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['design-system-provider'], permissions: [], deterministic: true },
  setup(context) { context.publishDesignSystem(mapped.system, mapped.mappings); }
});
assert.equal(host.designSystems.length, 1);
assert.equal(host.designSystems[0].plugin, 'design-provider');

const sandboxRoot = mkdtempSync(join(tmpdir(), 'vx-design-provider-sandbox-'));
const packageRoot = join(sandboxRoot, 'node_modules', 'sandbox-design-provider');
mkdirSync(packageRoot, { recursive: true });
writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({ name: 'sandbox-design-provider', version: '1.0.0', type: 'module', exports: './index.js' }));
const sandboxManifest = { manifestVersion: 1, name: 'sandbox-design-provider', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['design-system-provider'], permissions: [], deterministic: true };
writeFileSync(join(packageRoot, 'index.js'), `export default { name: 'sandbox-design-provider', manifest: ${JSON.stringify(sandboxManifest)}, setup(context) { context.publishDesignSystem(${JSON.stringify(mapped.system)}, ${JSON.stringify(mapped.mappings)}); } };`);
const deniedIsolated = await loadIsolatedIntegration('sandbox-design-provider', undefined, { root: sandboxRoot });
await assert.rejects(() => new PluginHost(sandboxRoot).install(deniedIsolated), /VX_PLUGIN_GRANT_REQUIRED/);
const sandboxHost = new PluginHost(sandboxRoot, { grants: { 'sandbox-design-provider': { capabilities: ['design-system-provider'], permissions: [] } } });
const allowedIsolated = await loadIsolatedIntegration('sandbox-design-provider', undefined, { root: sandboxRoot });
await sandboxHost.install(allowedIsolated);
assert.equal(sandboxHost.designSystems[0].plugin, 'sandbox-design-provider');
await sandboxHost.runHook('close', { root: sandboxRoot });

const root = mkdtempSync(join(tmpdir(), 'vx-design-provider-'));
const file = join(root, 'design.json');
writeFileSync(file, irSource);
let updates = 0;
let latestRevision = '';
const watcher = await watchDesignSystemFile({
  root, path: 'design.json', debounceMs: 10,
  import: (source) => importVxDesignSystemIR(source, { name: 'mapped', version: '1.0.0', source: 'design.json' }),
  onUpdate(update) { updates += 1; latestRevision = update.current.revision; }
});
const firstRevision = latestRevision;
writeFileSync(file, irSource.replace('#2563eb', '#1d4ed8'));
await new Promise((resolve) => setTimeout(resolve, 120));
assert.ok(updates >= 2, 'Design-system file watcher must publish a changed revision.');
assert.notEqual(firstRevision, latestRevision);
watcher.close();

writeFileSync(join(root, 'style-dictionary.json'), JSON.stringify({ color: { surface: { type: 'color', value: '#ffffff' }, text: { type: 'color', value: '#111111' } } }));
const governedStyleDictionary = loadDesignSystemProvider(root, { format: 'style-dictionary', path: 'style-dictionary.json', name: 'style-dictionary-core', version: '1.0.0', contrast: [{ foreground: 'color.text', background: 'color.surface', level: 'aa' }] });
assert.equal(governedStyleDictionary.metadata.format, 'style-dictionary');
assert.throws(() => loadDesignSystemProvider(root, { format: 'style-dictionary', path: 'style-dictionary.json', name: 'style-dictionary-core', version: '1.0.0', contrast: [{ foreground: 'color.surface', background: 'color.surface', level: 'aa' }] }), /VX_DESIGN_CONTRAST_FAILED/);

const coreProvider = loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: 'mapped', version: '1.0.0' });
assert.equal(resolveActiveDesignSystem(undefined, coreProvider, []).tokens['color.brand'], '#1d4ed8');
assert.throws(() => resolveActiveDesignSystem({ name: 'manual' }, coreProvider, []), /VX_DESIGN_SYSTEM_SOURCE_CONFLICT/);
assert.throws(() => loadDesignSystemProvider(root, { format: 'unknown', path: 'design.json', name: 'mapped', version: '1.0.0' }), /unsupported/);

console.log('VX Design System Providers verification passed (DTCG, Tokens Studio, Style Dictionary, Figma Variables, contrast policy, mappings, plugin publication, deterministic revisions, and hot reload).');
