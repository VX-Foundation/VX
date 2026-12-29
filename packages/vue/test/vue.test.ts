import { describe, expect, it } from 'vitest';
import { vueExternalFrameworkAdapter } from '../src/adapter.js';
import { vueHmrPlan } from '../src/hmr.js';
import { VXImage, VXLink, resolveVXImageProps, resolveVXLinkProps } from '../src/primitives.js';
import { renderVueExternal } from '../src/server.js';
import { createVueIslandWithRuntime } from '../src/testing.js';
import { createVueVitePlugin } from '../src/vite.js';

interface DependencyResolverPlugin {
  readonly name: string;
  config?(config: unknown, environment: { command: string }): unknown;
  resolveId(source: string, importer?: string, options?: { ssr?: boolean }): Promise<string | { id: string } | null>;
}

const context = Object.freeze({
  mode: 'production' as const,
  target: 'client' as const,
  rootId: 'vue-phase5-test',
  grantedCapabilities: Object.freeze(['hmr'] as const)
});

describe('@vx-foundation/vue island bridge', () => {
  it('keeps root props reactive and unmounts once through the injected runtime', () => {
    const state: Record<string, unknown> = {};
    const calls: string[] = [];
    const island = createVueIslandWithRuntime<{ label: string; removed?: boolean }>('Card', {
      reactive(value) { Object.assign(state, value); return state as typeof value; },
      createApp() { return { mount() { calls.push('mount'); }, unmount() { calls.push('unmount'); } }; },
      createSSRApp() { return { mount() { calls.push('hydrate'); }, unmount() { calls.push('unmount'); } }; }
    });
    const instance = island.mount({} as Element, { label: 'one', removed: true }, { hydrate: true });
    instance.update({ label: 'two' });
    instance.destroy();
    instance.destroy();
    expect(state).toEqual({ label: 'two' });
    expect(calls).toEqual(['hydrate', 'unmount']);
  });

  it('removes the application and throws to VX what the component threw while it was mounted', () => {
    const calls: string[] = [];
    const failure = new Error('setup failed');
    const config: { errorHandler?: ((error: unknown, instance: unknown, info: string) => void) | undefined } = {};
    const island = createVueIslandWithRuntime<{ label: string }>('Card', {
      reactive(value) { return value; },
      // Vue gives the error to the handler and goes on: mount itself does not throw.
      createApp() { return { config, mount() { calls.push('mount'); config.errorHandler?.(failure, null, 'setup function'); }, unmount() { calls.push('unmount'); } }; }
    });
    expect(() => island.mount({} as Element, { label: 'one' }, { onError() { /* VX shows the fallback. */ } })).toThrow(failure);
    expect(calls).toEqual(['mount', 'unmount']);
  });

  it('keeps Vue\'s own handling of errors when VX did not ask for them', () => {
    const config: { errorHandler?: ((error: unknown, instance: unknown, info: string) => void) | undefined } = {};
    const island = createVueIslandWithRuntime<{ label: string }>('Card', {
      reactive(value) { return value; },
      createApp() { return { config, mount() { /* Mounted. */ }, unmount() { /* Removed. */ } }; }
    });
    island.mount({} as Element, { label: 'one' });
    expect(config.errorHandler).toBeUndefined();
  });

  it('owns every neutral adapter capability required by the extraction contract', () => {
    expect(vueExternalFrameworkAdapter.capabilities).toEqual([
      'compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'
    ]);
  });

  it('accepts HMR only for Vue-owned sources', () => {
    expect(vueHmrPlan({ ...context, file: '/app/Card.vue', changedModules: Object.freeze(['/app/Card.vue']) }).accepted).toBe(true);
    expect(vueHmrPlan({ ...context, file: '/app/Card.tsx', changedModules: Object.freeze(['/app/Card.tsx']) }).accepted).toBe(false);
  });

  it('resolves Vue runtime imports from the official integration package', async () => {
    const [resolver] = createVueVitePlugin() as readonly DependencyResolverPlugin[];
    expect(resolver?.name).toBe('vx-vue-owned-dependencies');
    expect(await resolver?.resolveId('vue')).toContain('vue');
    expect(await resolver?.resolveId('vue/server-renderer')).toContain('server-renderer');
    expect(await resolver?.resolveId('unrelated-package')).toBeNull();
    await expect(async () => resolver?.resolveId('vue/../unowned')).rejects.toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
  });

  it('lets the development server prepare Vue for the browser, from the copy this package installed', async () => {
    const [resolver, vuePlugin] = createVueVitePlugin() as readonly [DependencyResolverPlugin, { config?: (...args: unknown[]) => unknown }];
    expect(resolver.config?.({}, { command: 'build' })).toBeUndefined();
    expect(resolver.config?.({}, { command: 'serve' })).toEqual({ optimizeDeps: { include: ['@vx-foundation/vue > vue'] } });
    const asked: string[] = [];
    const context = { resolve: async (source: string, importer: string) => { asked.push(importer); return { id: `/prepared/${source}` }; } };
    expect(await resolver.resolveId.call(context, 'vue', '/app/src/Card.vue', {})).toEqual({ id: '/prepared/vue' });
    expect(asked[0]).toMatch(/packages[\\/]vue[\\/]/u);
    // The Vue plugin no longer asks for Vue from the project's root, where it is not installed.
    const settings = await vuePlugin.config?.({}, { command: 'serve', mode: 'development' }) as { resolve?: { dedupe?: unknown } } | undefined;
    expect(settings?.resolve?.dedupe).toBeUndefined();
  });

  it('provides VXImage and VXLink components with /_vx/image and i18n link parity', async () => {
    const imgProps = resolveVXImageProps({ src: '/banner.png', alt: 'Banner', width: 1080, height: 540, quality: 85 });
    expect(imgProps['src']).toBe('/_vx/image?url=%2Fbanner.png&w=1080&q=85');
    expect(String(imgProps['srcset'])).toContain('/_vx/image?url=%2Fbanner.png&w=1080&q=85 1080w');

    const linkProps = resolveVXLinkProps({ href: '/pricing', locale: 'pt-BR', defaultLocale: 'en' });
    expect(linkProps['href']).toBe('/pt-BR/pricing');
    expect(linkProps['data-vx-link']).toBe('true');

    const ssrImage = await renderVueExternal(VXImage, { src: '/vue-hero.png', alt: 'Vue Hero', width: 640, height: 320 });
    expect(ssrImage).toContain('/_vx/image?url=%2Fvue-hero.png&amp;w=640&amp;q=75');
    const ssrLink = await renderVueExternal(VXLink, { href: '/about', locale: 'fr' });
    expect(ssrLink).toContain('href="/fr/about"');
  });
});
