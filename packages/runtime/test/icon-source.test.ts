import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasIconRenderer, loadIcon, registerIcons, renderIconNow, resetIconSource, setIconSource } from '../src/icon-source.js';
import { renderElement } from '../src/server-platform/render-markup.js';

afterEach(() => {
  resetIconSource();
  delete (globalThis as { __VX_ICON_RESOLVER__?: unknown }).__VX_ICON_RESOLVER__;
  vi.restoreAllMocks();
});

describe('where icons come from', () => {
  it('renders nothing and names the missing package once when the application has no icon source', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(renderIconNow('bars')).toBeNull();
    expect(renderIconNow('check')).toBeNull();
    expect(loadIcon('bars')).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('VX_OPTIONAL_PACKAGE_REQUIRED');
    expect(String(warn.mock.calls[0]?.[0])).toContain("vx add icons");
  });

  it('uses the renderer the application entry gives', () => {
    setIconSource({ render: (name, props) => `<svg data-name="${name}" data-size="${String(props?.['size'])}"></svg>` });
    expect(hasIconRenderer()).toBe(true);
    expect(renderIconNow('bars', { size: '1em' })).toBe('<svg data-name="bars" data-size="1em"></svg>');
  });

  it('waits for the loader when no renderer answers at once, without reporting a missing package', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setIconSource({ load: async (name) => `<svg data-name="${name}"></svg>` });
    expect(hasIconRenderer()).toBe(false);
    expect(renderIconNow('bars')).toBeNull();
    await expect(loadIcon('bars')).resolves.toBe('<svg data-name="bars"></svg>');
    expect(warn).not.toHaveBeenCalled();
  });

  it('answers at once for an icon that came with the code of a view, and waits only for the others', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const loaded: string[] = [];
    setIconSource({ load: async (name) => { loaded.push(name); return `<svg data-loaded="${name}"></svg>`; } });
    registerIcons((definition: { viewBox: string }, props) => `<svg viewBox="${definition.viewBox}" data-size="${String(props?.['size'])}"></svg>`, { bars: { viewBox: '0 0 448 512' } });
    expect(renderIconNow('bars', { size: '1em' })).toBe('<svg viewBox="0 0 448 512" data-size="1em"></svg>');
    // Not a renderer of every icon: a name that only exists at run time still goes to the loader.
    expect(hasIconRenderer()).toBe(false);
    expect(renderIconNow('house')).toBeNull();
    await expect(loadIcon('house')).resolves.toBe('<svg data-loaded="house"></svg>');
    expect(loaded).toEqual(['house']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('still honours a renderer an application published itself', () => {
    (globalThis as { __VX_ICON_RESOLVER__?: unknown }).__VX_ICON_RESOLVER__ = (name: string) => `<svg data-name="${name}"></svg>`;
    expect(renderIconNow('bars')).toBe('<svg data-name="bars"></svg>');
  });

  it('puts the icon of the application source into server-rendered markup', () => {
    setIconSource({ render: (name) => `<svg data-name="${name}"></svg>` });
    expect(renderElement('span', { 'data-icon': 'bars' }, '')).toContain('<svg data-name="bars"></svg>');
    expect(renderElement('button', { iconLeft: 'check' }, 'Save', undefined, 'Button')).toContain('<svg data-name="check"></svg>');
  });

  it('server-renders the host element without the icon when the package is missing', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const html = renderElement('span', { 'data-icon': 'bars' }, '');
    expect(html).toContain('data-icon="bars"');
    expect(html).not.toContain('<svg');
  });
});
