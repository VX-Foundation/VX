import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { faHouse } from '@vx-foundation/icons/fa';
import { luSparkles } from '@vx-foundation/icons/lucide';
import { VXIcon, createReactIcon, renderVXIcon } from '../src/icons.js';

describe('React icon adapter', () => {
  it('renders a real svg element tree that React can serialize', () => {
    const html = renderToString(renderVXIcon(faHouse, { size: 24, color: '#10b981', className: 'nav-icon' }));
    expect(html).toContain('<svg');
    expect(html).toContain('viewBox="0 0 576 512"');
    expect(html).toContain('width="24px"');
    expect(html).toContain('fill="#10b981"');
    expect(html).toContain('class="vx-icon vx-icon-fa-house nav-icon"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('<path');
    expect(html).not.toContain('dangerouslySetInnerHTML');
  });

  it('translates stroke attributes and exposes accessible titles', () => {
    const html = renderToString(renderVXIcon(luSparkles, { decorative: false, title: 'New' }));
    expect(html).toContain('stroke-width="2"');
    expect(html).toContain('stroke-linecap="round"');
    expect(html).toContain('role="img"');
    expect(html).toContain('<title>New</title>');
  });

  it('creates bound components and a definition-driven VXIcon', () => {
    const House = createReactIcon(faHouse);
    expect(House.definition).toBe(faHouse);
    expect(House.displayName).toBe('VXIcon(fa:house)');
    expect(renderToString(House({ size: 16 }))).toContain('width="16px"');
    expect(renderToString(VXIcon({ icon: faHouse }))).toContain('data-icon="house"');
  });
});
