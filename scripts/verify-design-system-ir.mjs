import assert from 'node:assert/strict';
import {
  canonicalizeDesignSystemValue,
  defineDesignSystemIR,
  diffDesignSystems,
  resolveDesignSystemIR,
  parseDesignSystemJson,
  toVisualDesignSystem,
  validateDesignComponentCompatibility,
  validateDesignSystemIR
} from '../packages/design-system/dist/index.js';

function fixture() {
  return {
    schema: 'https://vx.veellv.tech/schemas/design-system/v1',
    schemaVersion: 1,
    name: 'vx-verifier',
    version: '1.0.0',
    tokens: {
      'color.brand': { kind: 'color', value: '#2563eb' },
      'color.action': { kind: 'color', value: { ref: 'color.brand' } },
      'color.surface': { kind: 'color', value: '#ffffff' },
      'space.md': { kind: 'dimension', value: '1rem' },
      'radius.control': { kind: 'radius', value: '0.5rem' }
    },
    aliases: { 'color.primary': 'color.action' },
    themes: {
      dark: { tokens: { 'color.surface': '#111827' } },
      oled: { extends: 'dark', tokens: { 'color.surface': '#000000' } }
    },
    variants: {
      density: {
        default: 'comfortable',
        options: {
          comfortable: { tokens: {} },
          compact: { tokens: { 'space.md': '0.75rem' } }
        }
      }
    },
    breakpoints: { md: '48rem' },
    components: {
      PrimaryButton: {
        widget: 'Button',
        props: { tone: { type: 'enum', values: ['primary', 'secondary'] } },
        accessibility: { accessibleName: 'required', focus: 'self', keyboard: ['enter', 'space'] },
        tokens: { background: 'color.action', radius: 'radius.control' }
      }
    },
    assets: {
      logo: { kind: 'image', source: { kind: 'project', path: 'assets/logo.svg' }, mediaType: 'image/svg+xml' }
    }
  };
}

const source = fixture();
assert.deepEqual(validateDesignSystemIR(source), []);
assert.throws(() => parseDesignSystemJson('{"schemaVersion":1,"schemaVersion":1}'), /VX_DESIGN_JSON_DUPLICATE_KEY/);
const system = defineDesignSystemIR(source);
const resolved = resolveDesignSystemIR(system, { theme: 'oled', variants: { density: 'compact' } });
assert.equal(resolved.tokens['color.surface'].value, '#000000');
assert.equal(resolved.tokens['color.primary'].value, '#2563eb');
assert.equal(resolved.tokens['space.md'].value, '0.75rem');
assert.equal(resolved.tokens['color.surface'].source, 'theme:oled:color.surface');

const visual = toVisualDesignSystem(system, { theme: 'dark' });
assert.equal(visual.tokens['color.surface'], '#111827');
assert.equal(visual.breakpoints.md, '48rem');
assert.equal(visual.modes.dark['color.surface'], '#111827');

const reordered = { ...source, tokens: Object.fromEntries(Object.entries(source.tokens).reverse()) };
assert.equal(canonicalizeDesignSystemValue(source), canonicalizeDesignSystemValue(reordered));

const unknownWidget = structuredClone(source);
unknownWidget.components.PrimaryButton.widget = 'MadeUpWidget';
assert.ok(validateDesignSystemIR(unknownWidget).some((item) => item.code === 'VX_DESIGN_COMPONENT_INVALID' && item.path.endsWith('.widget')));

const accessorDocument = structuredClone(source);
let accessorExecuted = false;
Object.defineProperty(accessorDocument, 'execute', { enumerable: true, get() { accessorExecuted = true; return 'bad'; } });
assert.ok(validateDesignSystemIR(accessorDocument).some((item) => item.code === 'VX_DESIGN_INVALID_DOCUMENT' && item.path === '$.execute'));
assert.equal(accessorExecuted, false);

const cssInjection = structuredClone(source);
cssInjection.tokens['color.brand'] = { kind: 'color', value: '#fff; background:red' };
assert.ok(validateDesignSystemIR(cssInjection).some((item) => item.code === 'VX_DESIGN_INVALID_TOKEN_VALUE'));

const traversal = structuredClone(source);
traversal.assets.logo.source.path = '../secret.svg';
assert.ok(validateDesignSystemIR(traversal).some((item) => item.code === 'VX_DESIGN_ASSET_UNSAFE_PATH'));

const remoteAsset = structuredClone(source);
remoteAsset.assets.logo.source.path = 'https://example.com/logo.svg';
assert.ok(validateDesignSystemIR(remoteAsset).some((item) => item.code === 'VX_DESIGN_ASSET_UNSAFE_PATH'));

const kindChange = structuredClone(source);
kindChange.themes.dark.tokens['color.surface'] = { kind: 'dimension', value: '1rem' };
assert.ok(validateDesignSystemIR(kindChange).some((item) => item.code === 'VX_DESIGN_TOKEN_KIND_MISMATCH'));

const aliasCycle = structuredClone(source);
aliasCycle.aliases = { a: 'b', b: 'a' };
assert.ok(validateDesignSystemIR(aliasCycle).some((item) => item.code === 'VX_DESIGN_TOKEN_REFERENCE_CYCLE'));

const required = source.components.PrimaryButton;
const weakened = structuredClone(required);
weakened.accessibility.accessibleName = 'optional';
weakened.accessibility.keyboard = ['enter'];
const compatibility = validateDesignComponentCompatibility(required, weakened);
assert.ok(compatibility.some((item) => item.severity === 'error'));

const next = structuredClone(source);
delete next.components.PrimaryButton;
const changes = diffDesignSystems(source, next);
assert.ok(changes.some((item) => item.kind === 'component-removed' && item.breaking));

console.log('VX Design System IR verification passed (resolution, official widgets, deterministic canonicalization, compatibility, diffing, and security boundaries).');
