import { describe, expect, it } from 'vitest';
import { faHouse } from '@vx-foundation/icons/fa';
import { luSparkles } from '@vx-foundation/icons/lucide';
import { renderVXIcon, vxIcon } from '../src/icons.js';

function host(): Element {
  const node = { innerHTML: '', replaceChildren() { node.innerHTML = ''; } };
  return node as unknown as Element;
}

describe('Svelte icon adapter', () => {
  it('returns icon markup for {@html} templates', () => {
    const html = renderVXIcon(faHouse, { size: 20, class: 'nav-icon' });
    expect(html).toContain('width="20px"');
    expect(html).toContain('class="vx-icon vx-icon-fa-house nav-icon"');
  });

  it('paints, updates and clears the host through the use:vxIcon action', () => {
    const node = host();
    const action = vxIcon(node, { icon: faHouse, size: 24 });
    expect(node.innerHTML).toContain('data-icon="house"');
    action.update({ icon: luSparkles, color: '#6366f1' });
    expect(node.innerHTML).toContain('data-icon="sparkles"');
    expect(node.innerHTML).toContain('stroke="#6366f1"');
    action.destroy();
    expect(node.innerHTML).toBe('');
  });
});
