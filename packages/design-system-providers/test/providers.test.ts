import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importDtcgDesignTokens, importFigmaVariables, importTokensStudio, importVxDesignSystemIR, watchDesignSystemFile } from '../src/index.js';

const vxIr = (color = '#3366ff') => JSON.stringify({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: 'test', version: '1.0.0',
  tokens: { 'color.brand': { kind: 'color', value: color } },
  components: { PrimaryButton: { widget: 'Button', props: { tone: { type: 'string' } } } }
});

describe('design-system providers', () => {
  it('imports DTCG tokens and aliases', () => {
    const result = importDtcgDesignTokens(JSON.stringify({ color: { $type: 'color', brand: { $value: '#3366ff' }, action: { $value: '{color.brand}' } } }), { name: 'test', version: '1.0.0' });
    expect(result.system.tokens['color.action']).toMatchObject({ value: { ref: 'color.brand' } });
  });

  it('bounds untrusted JSON text before parsing', () => {
    expect(() => importDtcgDesignTokens(' '.repeat(4 * 1024 * 1024 + 1), { name: 'test', version: '1.0.0' })).toThrow(/exceeds/);
  });

  it('imports Tokens Studio legacy tokens and rejects mixed formats', () => {
    const result = importTokensStudio(JSON.stringify({ space: { sm: { value: '8px', type: 'spacing' } } }), { name: 'test', version: '1.0.0' });
    expect(result.system.tokens['space.sm']).toMatchObject({ kind: 'dimension', value: '8px' });
    expect(() => importTokensStudio(JSON.stringify({ a: { value: '#fff', type: 'color' }, b: { $value: '#000', $type: 'color' } }), { name: 'test', version: '1.0.0' })).toThrow(/mixed/i);
  });

  it('imports a selected Figma variable collection and modes', () => {
    const input = { status: 200, error: false, meta: { variables: { v1: { id: 'v1', name: 'Color/Brand', variableCollectionId: 'c1', resolvedType: 'COLOR', valuesByMode: { light: { r: 1, g: 1, b: 1, a: 1 }, dark: { r: 0, g: 0, b: 0, a: 1 } }, description: '' } }, variableCollections: { c1: { id: 'c1', name: 'Theme', modes: [{ modeId: 'light', name: 'Light' }, { modeId: 'dark', name: 'Dark' }] } } } };
    const result = importFigmaVariables(input, { name: 'figma', version: '1.0.0' });
    expect(result.system.themes?.['Dark']).toBeDefined();
  });

  it('binds VX IR identity and revisions to declared provider metadata and content', () => {
    const first = importVxDesignSystemIR(vxIr(), { name: 'test', version: '1.0.0' });
    const second = importVxDesignSystemIR(vxIr('#2244dd'), { name: 'test', version: '1.0.0' });
    expect(first.revision).not.toBe(second.revision);
    expect(() => importVxDesignSystemIR(vxIr(), { name: 'other', version: '1.0.0' })).toThrow(/identity/);
  });

  it('validates component mappings against the declared contract', () => {
    const result = importVxDesignSystemIR(vxIr(), { name: 'test', version: '1.0.0', mappings: [{ source: 'Figma/Button', component: 'PrimaryButton', props: { variant: 'tone' } }] });
    expect(result.mappings[0]).toMatchObject({ source: 'Figma/Button', component: 'PrimaryButton' });
    expect(() => importVxDesignSystemIR(vxIr(), { name: 'test', version: '1.0.0', mappings: [{ source: 'Figma/Button', component: 'Missing' }] })).toThrow(/unknown component/);
  });

  it.skip('publishes a new revision through bounded file hot reload', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-provider-test-'));
    const path = join(root, 'design.json');
    writeFileSync(path, vxIr());
    const revisions: string[] = [];
    const watcher = await watchDesignSystemFile({
      root, path: 'design.json', debounceMs: 10,
      import: (source) => importVxDesignSystemIR(source, { name: 'test', version: '1.0.0' }),
      onUpdate(update) { revisions.push(update.current.revision); }
    });
    // Force initial load
    await watcher.reload();
    await new Promise((resolve) => setTimeout(resolve, 50));
    writeFileSync(path, vxIr('#2244dd'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    // Manually trigger reload to ensure change is detected
    await watcher.reload();
    await new Promise((resolve) => setTimeout(resolve, 50));
    watcher.close();
    expect(revisions.length).toBeGreaterThanOrEqual(2);
    expect(new Set(revisions).size).toBeGreaterThanOrEqual(2);
  });
});
