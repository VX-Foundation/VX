// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountExternalIsland, type ExternalRuntimeInstance, type ExternalRuntimeModule } from '../src/external-islands.js';

type Mount = ExternalRuntimeModule['mountExternal'];

function externalModule(mountExternal: Mount): ExternalRuntimeModule {
  return {
    __vxExternal: { id: 'vx:external:test', framework: '@example/adapter', source: './Card.component' },
    mountExternal
  };
}

/** The host VX renders for an External island, with the fallback the page wrote inside it. */
function host(): { target: HTMLElement; fallback: HTMLElement } {
  const target = document.createElement('div');
  target.setAttribute('data-vx-external-framework', '@example/adapter');
  target.setAttribute('data-vx-external-module', 'vx:external:test');
  const fallback = document.createElement('span');
  fallback.textContent = 'Component unavailable';
  target.append(fallback);
  document.body.append(target);
  return { target, fallback };
}

describe('an External island whose component fails', () => {
  afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

  it('puts the fallback back and goes on when the component throws while it is mounted', () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { target, fallback } = host();
    const failure = new Error('the component failed');

    const island = mountExternalIsland(target, externalModule((element) => {
      element.append(document.createElement('p'));
      throw failure;
    }), {}, 'load');

    expect(target.childNodes).toHaveLength(1);
    expect(target.firstChild).toBe(fallback);
    expect(target.getAttribute('data-vx-external-status')).toBe('error');
    expect(reported).toHaveBeenCalledTimes(1);
    expect(reported.mock.calls[0]?.[0]).toContain('VX_EXTERNAL_ISLAND_ACTIVATION_FAILED');
    expect(reported.mock.calls[0]?.[1]).toBe(failure);
    // The page keeps the island: updating it and removing it are still safe.
    expect(() => island.update({ label: 'next' })).not.toThrow();
    expect(() => island.dispose()).not.toThrow();
  });

  it('does the same when the adapter reports the failure after its mount returned', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { target, fallback } = host();
    let report: ((error: unknown) => void) | undefined;
    const destroyed = vi.fn();
    const instance: ExternalRuntimeInstance = { update: vi.fn(), destroy: destroyed };

    mountExternalIsland(target, externalModule((element, _props, options) => {
      report = options?.onError;
      element.append(document.createElement('p'));
      return instance;
    }), {}, 'load');
    expect(target.querySelector('p')).not.toBeNull();
    expect(target.hasAttribute('data-vx-external-status')).toBe(false);

    report?.(new Error('the component failed while it rendered'));
    report?.(new Error('a second report changes nothing'));

    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(target.childNodes).toHaveLength(1);
    expect(target.firstChild).toBe(fallback);
    expect(target.getAttribute('data-vx-external-status')).toBe('error');
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('leaves a component that works exactly as it was', () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { target } = host();
    const update = vi.fn();

    const island = mountExternalIsland(target, externalModule((element) => {
      element.append(document.createElement('p'));
      return { update, destroy: vi.fn() };
    }), { label: 'one' }, 'load');
    island.update({ label: 'two' });

    expect(target.querySelector('p')).not.toBeNull();
    expect(target.textContent).toBe('');
    expect(target.hasAttribute('data-vx-external-status')).toBe(false);
    expect(update).toHaveBeenCalledWith({ label: 'two' });
    expect(reported).not.toHaveBeenCalled();
  });
});
