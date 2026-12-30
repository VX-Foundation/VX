import { describe, expect, it } from 'vitest';
import {
  renderSvgString,
  normalizeSize,
  escapeHtml,
  getIcon,
  hasIcon,
  listRegisteredIcons,
  renderIconByName,
  Icon,
  describeIconSvg
} from '../src/index.js';
import '../src/register.js';

import { FaHouse, FaBrandGithub, faHouse } from '../src/fa/index.js';
import { HiBars3 } from '../src/heroic/index.js';
import { LuSparkles, LuSearch, LuCheck } from '../src/lucide/index.js';

describe('@vx-foundation/icons — Enterprise Scale Test Suite', () => {
  describe('Font Awesome Provider (2,060 icons)', () => {
    it('renders FaHouse with correct solid fill attributes', () => {
      const svg = FaHouse({ size: 32, color: '#10b981' });
      expect(svg).toContain('viewBox="0 0 576 512"');
      expect(svg).toContain('width="32px"');
      expect(svg).toContain('height="32px"');
      expect(svg).toContain('fill="#10b981"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('class="vx-icon vx-icon-fa-house"');
    });

    it('renders FaBrandGithub with accessible title', () => {
      const svg = FaBrandGithub({ decorative: false, title: 'GitHub' });
      expect(svg).toContain('role="img"');
      expect(svg).toContain('aria-label="GitHub"');
      expect(svg).toContain('<title>GitHub</title>');
    });

    it('describes the svg as neutral data for framework integrations', () => {
      const description = describeIconSvg(faHouse, { size: 24, class: 'nav', decorative: false, title: 'Home' });
      expect(description.attributes).toMatchObject({ width: '24px', viewBox: '0 0 576 512', class: 'vx-icon vx-icon-fa-house nav', role: 'img', 'aria-label': 'Home' });
      expect(description.title).toBe('Home');
      expect(description.elements).toBe(faHouse.elements);
    });

    it('ships no framework-specific variants', async () => {
      const exports = new Set(Object.keys(await import('../src/index.js')));
      for (const name of ['createReactIcon', 'createSvelteIcon', 'createVueIcon', 'IconReact', 'IconSvelte', 'createDynamicVueIcon', 'FaHouseReact', 'FaHouseSvelte', 'FaHouseVue', 'HiBars3React', 'LuSparklesVue']) {
        expect(exports.has(name), name).toBe(false);
      }
    });
  });

  describe('Heroicons Provider (648 icons)', () => {
    it('renders HiBars3 with outline stroke attributes', () => {
      const svg = HiBars3({ size: '24px', strokeWidth: 1.5 });
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('fill="none"');
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('stroke-width="1.5"');
      expect(svg).toContain('class="vx-icon vx-icon-heroic-bars-3"');
    });
  });

  describe('Lucide Provider (2,029 icons)', () => {
    it('renders LuSparkles with stroke attributes', () => {
      const svg = LuSparkles({ size: 20, color: '#6366f1' });
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('fill="none"');
      expect(svg).toContain('stroke="#6366f1"');
      expect(svg).toContain('stroke-width="2"');
      expect(svg).toContain('class="vx-icon vx-icon-lucide-sparkles"');
    });

    it('renders LuSearch and LuCheck', () => {
      expect(LuSearch()).toContain('vx-icon-lucide-search');
      expect(LuCheck()).toContain('vx-icon-lucide-check');
    });
  });

  describe('Dynamic Registry & Registration (4,700+ icons)', () => {
    it('lists registered icons across all 3 providers', () => {
      const icons = listRegisteredIcons();
      expect(icons.length).toBeGreaterThan(4000);
      expect(hasIcon('fa:house')).toBe(true);
      expect(hasIcon('heroic:bars-3')).toBe(true);
      expect(hasIcon('lucide:sparkles')).toBe(true);
    });

    it('renders dynamically by name', () => {
      const faSvg = renderIconByName('fa:house', { size: 28 });
      expect(faSvg).not.toBeNull();
      expect(faSvg).toContain('vx-icon-fa-house');

      const hiSvg = renderIconByName('heroic:bars-3', { size: 24 });
      expect(hiSvg).not.toBeNull();
      expect(hiSvg).toContain('vx-icon-heroic-bars-3');

      const luSvg = renderIconByName('lucide:sparkles', { size: 20 });
      expect(luSvg).not.toBeNull();
      expect(luSvg).toContain('vx-icon-lucide-sparkles');
    });

    it('renders with the official universal Icon component', () => {
      const svg = Icon({ name: 'github', size: '16px' });
      expect(svg).toContain('data-icon="github"');
      expect(svg).toContain('vx-icon-fa-github');
      expect(svg).toContain('width="16px"');
    });
  });
});

describe('missing icon placeholder', () => {
  it('never lets the size leave the style attribute', () => {
    const hostile = Icon({ name: 'does-not-exist', size: '1px" onmouseover="alert(1)' });
    expect(hostile).not.toContain('onmouseover');
    expect(Icon({ name: 'does-not-exist', size: 24 })).toContain('width:24px;height:24px;');
    expect(Icon({ name: 'does-not-exist', size: '1.5rem' })).toContain('width:1.5rem;height:1.5rem;');
  });

  // The name of an element and the name of an attribute are written as they are: there is no way to
  // escape a name. A definition whose name carries more than a name would add markup of its own.
  it.each([
    ['an element name with an attribute in it', { tag: 'path onload="x()"', attrs: {} }],
    ['an element name that closes the element', { tag: 'path><script', attrs: {} }],
    ['an empty element name', { tag: '', attrs: {} }],
    ['an attribute name with another attribute in it', { tag: 'path', attrs: { 'd onload': 'x' } }],
    ['an attribute name that closes the element', { tag: 'path', attrs: { 'd><script': 'x' } }]
  ])('refuses %s', (_label, element) => {
    const definition = { name: 'custom', provider: 'lucide' as const, viewBox: '0 0 24 24', elements: [element] };
    expect(() => renderSvgString(definition as never)).toThrow(TypeError);
  });

  it('still renders the names SVG has, with a namespace or a hyphen', () => {
    const definition = { name: 'custom', provider: 'lucide' as const, viewBox: '0 0 24 24', elements: [
      { tag: 'path', attrs: { d: 'M0 0', 'stroke-width': 2, 'xlink:href': '#a' } },
      { tag: 'linearGradient', attrs: { gradientUnits: 'userSpaceOnUse' } }
    ] };
    const svg = renderSvgString(definition as never);
    expect(svg).toContain('<path d="M0 0" stroke-width="2" xlink:href="#a" />');
    expect(svg).toContain('<linearGradient gradientUnits="userSpaceOnUse" />');
  });
});
