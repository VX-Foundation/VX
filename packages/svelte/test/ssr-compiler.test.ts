import { describe, expect, it } from 'vitest';
import { invokeExternalAdapterCapability } from '../../interop/src/adapter.js';
import { svelteExternalFrameworkAdapter } from '../src/adapter.js';
import { compileSvelteSource } from '../src/compiler.js';

describe('Svelte & Interop SSR P0 regressions', () => {
  it('compiles Svelte 5 server target with generate: server when target is server', () => {
    const result = compileSvelteSource({
      file: '/src/Counter.svelte',
      source: '<script>let { name = "VX" } = $props();</script><p class="badge">Hello {name}</p><style>.badge { color: red; }</style>',
      mode: 'development',
      target: 'server',
      rootId: 'test',
      grantedCapabilities: ['compile']
    });
    expect(result.code).toContain('svelte/internal/server');
    expect(result.code).toContain('$$css');
    expect(result.code).not.toContain('svelte/internal/client');
  });

  it('allows invokeExternalAdapterCapability("ssr") to pass real ES module namespaces containing component functions', async () => {
    const mockAdapter = {
      ...svelteExternalFrameworkAdapter,
      hooks: {
        ...svelteExternalFrameworkAdapter.hooks,
        ssr: (req: { module: Readonly<Record<string, unknown>>; props: Readonly<Record<string, unknown>> }) => ({
          html: `<div>${typeof req.module['default']}:${String(req.props['label'])}</div>`
        })
      }
    };
    const result = await invokeExternalAdapterCapability(mockAdapter, 'ssr', {
      mode: 'production',
      target: 'server',
      rootId: 'test',
      grantedCapabilities: ['ssr'],
      moduleId: '/src/Widget.svelte',
      exportName: 'default',
      module: { default: function Widget() { return null; } },
      props: { label: 'ok' }
    });
    expect(result.html).toBe('<div>function:ok</div>');
  });
});
