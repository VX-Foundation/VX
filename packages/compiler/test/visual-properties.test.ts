import { describe, expect, it } from 'vitest';
import { visualPropertyToCss } from '../src/visual/properties.js';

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
});
