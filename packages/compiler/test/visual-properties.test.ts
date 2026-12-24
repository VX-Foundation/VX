import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze } from '../src/index.js';
import { visualPropertyToCss } from '../src/visual/properties.js';
import { STYLED_PRIMITIVE_WIDGETS } from '../src/visual/primitive-styles.js';

describe('VX visual color properties', () => {
  it('preserves unitless opacity and stacking levels', () => {
    expect(visualPropertyToCss('opacity', '0.5')).toEqual([{ name: 'opacity', value: '0.5' }]);
    expect(visualPropertyToCss('z', '-2')).toEqual([{ name: 'z-index', value: '-2' }]);
    expect(visualPropertyToCss('layer', '7')).toEqual([{ name: 'z-index', value: '7' }]);
  });
  it('resolves native palette colors through the runtime types export', () => {
    expect(visualPropertyToCss('surface', '"sky-500"')).toEqual([
      { name: 'background-color', value: '#07b6d5' }
    ]);
  });

  it('resolves palette, theme, raw color, and shorthand border tokens', () => {
    expect(visualPropertyToCss('border', 'subtle')).toEqual([
      { name: 'border', value: '1px solid var(--vx-border-subtle, #e2e8f0)' }
    ]);
    expect(visualPropertyToCss('border', 'none')).toEqual([
      { name: 'border', value: 'none' }
    ]);
    expect(visualPropertyToCss('border', 'steel-800')).toEqual([
      { name: 'border', value: '1px solid #282b31' }
    ]);
    expect(visualPropertyToCss('borderTop', 'cherry-500')).toEqual([
      { name: 'border-top', value: '1px solid #f5424c' }
    ]);
    expect(visualPropertyToCss('borderBottom', 'theme.border.subtle')).toEqual([
      { name: 'border-bottom', value: '1px solid var(--vx-border-subtle)' }
    ]);
    expect(visualPropertyToCss('border', '"#334155"')).toEqual([
      { name: 'border', value: '1px solid #334155' }
    ]);
    expect(visualPropertyToCss('border', '"2px dashed steel-800"')).toEqual([
      { name: 'border', value: '2px dashed #282b31' }
    ]);
    expect(visualPropertyToCss('border', '"1px solid rgb(0, 0, 0)"')).toEqual([
      { name: 'border', value: '1px solid rgb(0, 0, 0)' }
    ]);
  });

  it('emits tree-shaken zero-specificity VX base styles for all 21 atomic primitive widgets', () => {
    expect(STYLED_PRIMITIVE_WIDGETS).toHaveLength(21);
    const { ast } = parse(`#view
  View {
    Title("Welcome")
    Input { placeholder: "Email" ariaLabel: "Email" }
    Button("Continue")
    Link("Docs") { href: "/docs" }
  }
#end view`, 'primitives.vx');
    const result = analyze(ast);
    expect(result.diagnostics).toEqual([]);
    const css = result.visual?.cssText ?? '';
    expect(css).toContain(':where([data-vx-widget="View"])');
    expect(css).toContain(':where([data-vx-widget="Title"])');
    expect(css).toContain(':where([data-vx-widget="Input"])');
    expect(css).toContain(':where([data-vx-widget="Button"])');
    expect(css).toContain(':where([data-vx-widget="Link"])');
    expect(css).not.toContain(':where([data-vx-widget="Video"])');
    expect(css).not.toContain(':where([data-vx-widget="TextArea"])');
  });
});
