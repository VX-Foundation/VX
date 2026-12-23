import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import { faHouse } from '@vx-foundation/icons/fa';
import { luSparkles } from '@vx-foundation/icons/lucide';
import { VXIcon, createVueIcon } from '../src/icons.js';

describe('Vue icon adapter', () => {
  it('renders a real svg vnode tree through the Vue server renderer', async () => {
    const html = await renderToString(createSSRApp(createVueIcon(faHouse), { size: 24, color: '#10b981', class: 'nav-icon' }));
    expect(html).toContain('<svg');
    expect(html).toContain('viewBox="0 0 576 512"');
    expect(html).toContain('width="24px"');
    expect(html).toContain('fill="#10b981"');
    expect(html).toContain('vx-icon-fa-house');
    expect(html).toContain('nav-icon');
    expect(html).toContain('<path');
  });

  it('renders the definition passed to VXIcon with accessible titles', async () => {
    const html = await renderToString(createSSRApp(VXIcon, { icon: luSparkles, decorative: false, title: 'New' }));
    expect(html).toContain('data-icon="sparkles"');
    expect(html).toContain('stroke-width="2"');
    expect(html).toContain('role="img"');
    expect(html).toContain('<title>New</title>');
  });
});
