// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { defineFrameworkElement } from '../src/framework.js';

describe('framework custom elements', () => {
  it('returns the registered element when the same island is defined again', () => {
    const island = { mount: vi.fn(() => ({ update: vi.fn(), destroy: vi.fn() })) };
    const first = defineFrameworkElement('vx-regress-card', island as never);
    expect(defineFrameworkElement('vx-regress-card', island as never)).toBe(first);
    const other = { mount: vi.fn(() => ({ update: vi.fn(), destroy: vi.fn() })) };
    expect(() => defineFrameworkElement('vx-regress-card', other as never)).toThrow(/already defined/);
  });

  it('hydrates only the first mount and mounts fresh after the element is moved', () => {
    const mount = vi.fn(() => ({ update: vi.fn(), destroy: vi.fn() }));
    defineFrameworkElement('vx-regress-moved', { mount } as never, { hydrate: true });
    const element = document.createElement('vx-regress-moved');
    document.body.appendChild(element);
    const target = document.body.appendChild(document.createElement('section'));
    target.appendChild(element);
    expect(mount).toHaveBeenCalledTimes(2);
    expect((mount.mock.calls as unknown[][])[0]?.[2]).toEqual({ hydrate: true });
    expect((mount.mock.calls as unknown[][])[1]?.[2]).toEqual({ hydrate: false });
  });
});
