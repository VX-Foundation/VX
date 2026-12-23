import { describe, expect, it } from 'vitest';
import {
  defineDesignSystemIR,
  diffDesignSystems,
  parseDesignSystemJson,
  resolveDesignSystemIR,
  toVisualDesignSystem,
  validateDesignComponentCompatibility,
  validateDesignSystemIR
} from '../src/index.js';
import type { DesignSystemIR } from '@vx-foundation/types';

function fixture(): DesignSystemIR {
  return {
    schema: 'https://vx.veellv.tech/schemas/design-system/v1',
    schemaVersion: 1,
    name: '@acme/design',
    version: '1.0.0',
    tokens: {
      'color.surface': { kind: 'color', value: '#ffffff' },
      'color.text': { kind: 'color', value: '#111827' },
      'color.brand': { kind: 'color', value: '#2563eb' },
      'space.md': { kind: 'dimension', value: '1rem' },
      'radius.control': { kind: 'radius', value: '0.5rem' }
    },
    aliases: {
      'color.action': 'color.brand'
    },
    themes: {
      dark: {
        tokens: {
          'color.surface': '#111827',
          'color.text': '#f9fafb'
        }
      },
      oled: {
        extends: 'dark',
        tokens: {
          'color.surface': '#000000'
        }
      }
    },
    variants: {
      density: {
        default: 'comfortable',
        options: {
          comfortable: { tokens: { 'space.md': '1rem' } },
          compact: { tokens: { 'space.md': '0.75rem' } }
        }
      }
    },
    breakpoints: {
      md: '48rem'
    },
    components: {
      PrimaryButton: {
        widget: 'Button',
        props: {
          disabled: { type: 'boolean' },
          tone: { type: 'enum', values: ['primary', 'danger'] }
        },
        events: { press: { payload: 'none' } },
        states: ['disabled', 'focus'],
        accessibility: { accessibleName: 'required', focus: 'self', keyboard: ['enter', 'space'] },
        tokens: { background: 'color.action', radius: 'radius.control' }
      }
    },
    assets: {
      logo: { kind: 'image', source: { kind: 'project', path: 'assets/logo.svg' }, mediaType: 'image/svg+xml' },
      inter: { kind: 'font', source: { kind: 'package', package: '@acme/assets', path: 'fonts/inter.woff2' }, mediaType: 'font/woff2' }
    }
  };
}

describe('Design System IR', () => {
  it('resolves themes, variants, aliases and compiler projection deterministically', () => {
    const system = defineDesignSystemIR(fixture());
    const resolved = resolveDesignSystemIR(system, { theme: 'oled', variants: { density: 'compact' } });
    expect(resolved.tokens['color.surface']?.value).toBe('#000000');
    expect(resolved.tokens['color.action']?.value).toBe('#2563eb');
    expect(resolved.tokens['space.md']?.value).toBe('0.75rem');
    const visual = toVisualDesignSystem(system, { variants: { density: 'compact' } });
    expect(visual.modes?.['dark']?.['color.surface']).toBe('#111827');
    expect(visual.breakpoints?.['md']).toBe('48rem');
  });

  it('rejects duplicate keys in declarative JSON', () => {
    expect(() => parseDesignSystemJson('{"schemaVersion":1,"schemaVersion":1}')).toThrow(/VX_DESIGN_JSON_DUPLICATE_KEY/);
  });

  it('rejects component mappings to non-official widgets', () => {
    const document = fixture();
    document.components = {
      FancyButton: {
        widget: 'TotallyCustomWidget',
        accessibility: { accessibleName: 'required', focus: 'self' }
      }
    };
    const diagnostics = validateDesignSystemIR(document);
    expect(diagnostics.some((item) => item.code === 'VX_DESIGN_COMPONENT_INVALID' && item.path.endsWith('.widget'))).toBe(true);
  });

  it('rejects accessor properties without evaluating them', () => {
    const document = fixture() as DesignSystemIR & Record<string, unknown>;
    let executed = false;
    Object.defineProperty(document, 'execute', { enumerable: true, get() { executed = true; return 'bad'; } });
    const diagnostics = validateDesignSystemIR(document);
    expect(executed).toBe(false);
    expect(diagnostics.some((item) => item.code === 'VX_DESIGN_INVALID_DOCUMENT' && item.path === '$.execute')).toBe(true);
  });

  it('rejects CSS injection, traversal, unknown fields and prototype-bearing documents', () => {
    const cssInjection = fixture();
    cssInjection.tokens['color.brand'] = { kind: 'color', value: '#fff; background:red' };
    expect(validateDesignSystemIR(cssInjection).some((item) => item.code === 'VX_DESIGN_INVALID_TOKEN_VALUE')).toBe(true);

    const traversal = fixture();
    traversal.assets!.logo = { kind: 'image', source: { kind: 'project', path: '../secret.svg' } };
    expect(validateDesignSystemIR(traversal).some((item) => item.code === 'VX_DESIGN_ASSET_UNSAFE_PATH')).toBe(true);

    const unknown = fixture() as DesignSystemIR & { execute?: string };
    unknown.execute = 'malicious';
    expect(validateDesignSystemIR(unknown).some((item) => item.code === 'VX_DESIGN_UNKNOWN_FIELD')).toBe(true);

    const exotic = Object.create({ inherited: true }) as DesignSystemIR;
    Object.assign(exotic, fixture());
    expect(validateDesignSystemIR(exotic).some((item) => item.code === 'VX_DESIGN_INVALID_DOCUMENT')).toBe(true);
  });

  it('keeps token contracts stable across themes and variants', () => {
    const invalid = fixture();
    invalid.themes!.dark!.tokens['color.brand'] = { kind: 'dimension', value: '1rem' };
    expect(validateDesignSystemIR(invalid).some((item) => item.code === 'VX_DESIGN_TOKEN_KIND_MISMATCH')).toBe(true);
  });

  it('checks component compatibility without weakening accessibility', () => {
    const required = fixture().components!.PrimaryButton!;
    const provided = {
      ...required,
      accessibility: { accessibleName: 'optional' as const, focus: 'self' as const, keyboard: ['enter'] as const }
    };
    const diagnostics = validateDesignComponentCompatibility(required, provided);
    expect(diagnostics.some((item) => item.path.includes('accessibleName'))).toBe(true);
    expect(diagnostics.some((item) => item.message.includes('space'))).toBe(true);
  });

  it('classifies breaking and non-breaking design-system changes', () => {
    const before = fixture();
    const after = fixture();
    after.tokens['color.brand'] = { kind: 'color', value: '#1d4ed8' };
    delete after.components!.PrimaryButton;
    const changes = diffDesignSystems(before, after);
    expect(changes.some((item) => item.kind === 'token-value-changed' && !item.breaking)).toBe(true);
    expect(changes.some((item) => item.kind === 'component-removed' && item.breaking)).toBe(true);
  });
});

describe('value and name hardening', () => {
  it('rejects string values that would escape their declaration', () => {
    for (const value of ['red" , x: ', 'url(https://x.test/a', 'a\\3b b', '</style><script>']) {
      const system = fixture();
      system.tokens['font.note'] = { kind: 'string', value };
      expect(validateDesignSystemIR(system).some((diagnostic) => diagnostic.code === 'VX_DESIGN_INVALID_TOKEN_VALUE'), value).toBe(true);
    }
    const system = fixture();
    system.tokens['font.body'] = { kind: 'font-family', value: '"Inter", system-ui, sans-serif' };
    expect(validateDesignSystemIR(system)).toEqual([]);
  });
});
