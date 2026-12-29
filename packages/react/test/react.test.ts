import { describe, expect, it } from 'vitest';
import { reactExternalFrameworkAdapter } from '../src/adapter.js';
import { compileReactSource, reactSourceMap, transformReactSource } from '../src/compiler.js';
import { reactHmrPlan } from '../src/hmr.js';
import { VXImage, VXLink, resolveVXImageProps, resolveVXLinkProps } from '../src/primitives.js';
import { renderReactExternal } from '../src/server.js';
import { createReactIslandWithRuntime } from '../src/testing.js';
import { createReactVitePlugin } from '../src/vite.js';

interface DependencyResolverPlugin {
  readonly name: string;
  config?(config: unknown, environment: { command: string }): unknown;
  resolveId(source: string, importer?: string, options?: { ssr?: boolean }): Promise<string | { id: string } | null>;
}

const context = Object.freeze({
  mode: 'production' as const,
  target: 'client' as const,
  rootId: 'react-phase4-test',
  grantedCapabilities: Object.freeze(['compile', 'transform', 'source-map'] as const)
});

describe('@vx-foundation/react island bridge', () => {
  it('reports to VX the error React found in the component, once React has finished its work', async () => {
    const reported: unknown[] = [];
    let uncaught: ((error: unknown) => void) | undefined;
    const island = createReactIslandWithRuntime<{ count: number }>('Component', {
      react: { createElement() { return {}; } },
      client: { createRoot(_target, options) { uncaught = options?.onUncaughtError; return { render() { /* React renders later. */ }, unmount() { /* Nothing to remove. */ } }; } }
    });
    island.mount({} as Element, { count: 1 }, { onError: (error) => reported.push(error) });
    const failure = new Error('render failed');
    uncaught?.(failure);
    expect(reported).toEqual([]);
    await Promise.resolve();
    expect(reported).toEqual([failure]);
  });

  it('leaves the errors of the component to React when VX did not ask for them', () => {
    let options: unknown = 'not called';
    const island = createReactIslandWithRuntime<{ count: number }>('Component', {
      react: { createElement() { return {}; } },
      client: { createRoot(_target, rootOptions) { options = rootOptions; return { render() { /* React renders later. */ }, unmount() { /* Nothing to remove. */ } }; } }
    });
    island.mount({} as Element, { count: 1 });
    expect(options).toBeUndefined();
  });

  it('hydrates, updates and unmounts through the injected React runtime', () => {
    const calls: string[] = [];
    const root = { render() { calls.push('render'); }, unmount() { calls.push('unmount'); } };
    const island = createReactIslandWithRuntime<{ count: number }>('Component', {
      react: { createElement() { return {}; } },
      client: {
        createRoot() { calls.push('create'); return root; },
        hydrateRoot() { calls.push('hydrate'); return root; }
      }
    });
    const instance = island.mount({} as Element, { count: 1 }, { hydrate: true });
    instance.update({ count: 2 });
    instance.destroy();
    expect(calls).toEqual(['hydrate', 'render', 'unmount']);
  });

  it('owns every neutral adapter capability required by the extraction contract', () => {
    expect(reactExternalFrameworkAdapter.capabilities).toEqual([
      'compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'
    ]);
  });

  it('compiles TSX through the integration-owned compiler and emits a source map', () => {
    const compiled = compileReactSource({
      ...context,
      file: '/app/Counter.tsx',
      source: 'export default function Counter(props: { count: number }) { return <button>{props.count}</button>; }'
    });
    expect(compiled.loader).toBe('js');
    expect(compiled.code).toContain('react/jsx-runtime');
    expect(JSON.parse(compiled.map ?? '{}').version).toBe(3);
  });

  it('provides transform, HMR and source-map behavior without foundation-specific React code', () => {
    const transformed = transformReactSource({
      ...context,
      file: '/app/Card.jsx',
      code: 'export const Card = () => <article>Card</article>;'
    });
    expect(transformed.code).toContain('react/jsx-runtime');
    expect(reactHmrPlan({
      ...context,
      grantedCapabilities: Object.freeze(['hmr'] as const),
      file: '/app/Card.jsx',
      changedModules: Object.freeze(['/app/Card.jsx'])
    }).accepted).toBe(true);
    expect(JSON.parse(reactSourceMap({
      ...context,
      file: '/app/Card.jsx',
      generatedCode: transformed.code
    }).map).version).toBe(3);
  });

  it('owns React server rendering below the VX External boundary', () => {
    expect(renderReactExternal('div', { id: 'react-ssr' })).toContain('id="react-ssr"');
  });

  it('resolves React runtime imports from the official integration package', async () => {
    const [resolver] = createReactVitePlugin() as readonly DependencyResolverPlugin[];
    expect(resolver?.name).toBe('vx-react-owned-dependencies');
    expect(await resolver?.resolveId('react')).toContain('react');
    expect(await resolver?.resolveId('react/jsx-runtime')).toContain('jsx-runtime');
    expect(await resolver?.resolveId('unrelated-package')).toBeNull();
    await expect(async () => resolver?.resolveId('react/../unowned')).rejects.toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
  });

  it('lets the development server prepare React for the browser, from the copy this package installed', async () => {
    const [resolver, reactPlugins] = createReactVitePlugin() as readonly [DependencyResolverPlugin, readonly { config?: (...args: unknown[]) => unknown }[]];
    // A build keeps the files as they are: the bundler converts CommonJS itself.
    expect(resolver.config?.({}, { command: 'build' })).toBeUndefined();
    const settings = resolver.config?.({}, { command: 'serve' }) as { optimizeDeps: { include: string[] } };
    expect(settings.optimizeDeps.include).toEqual(expect.arrayContaining(['@vx-foundation/react > react', '@vx-foundation/react > react/jsx-dev-runtime', '@vx-foundation/react > react-dom/client']));

    const asked: Array<{ source: string; importer: string }> = [];
    const context = { resolve: async (source: string, importer: string) => { asked.push({ source, importer }); return { id: `/prepared/${source}` }; } };
    expect(await resolver.resolveId.call(context, 'react/jsx-dev-runtime', '/app/src/Widget.tsx', {})).toEqual({ id: '/prepared/react/jsx-dev-runtime' });
    // Resolved from this package, where React is installed, and not from the project.
    expect(asked[0]?.importer).toMatch(/packages[\\/]react[\\/]/u);
    // A server render loads the file itself.
    expect(await resolver.resolveId.call(context, 'react', '/app/src/Widget.tsx', { ssr: true })).toContain('react');
    expect(asked).toHaveLength(1);

    // The React plugin no longer asks for React from the project's root, where it is not installed.
    for (const plugin of reactPlugins.flat()) {
      const result = await plugin.config?.({}, { command: 'serve', mode: 'development' }) as { resolve?: { dedupe?: unknown }; optimizeDeps?: { include?: unknown } } | undefined;
      expect(result?.resolve?.dedupe).toBeUndefined();
      expect(result?.optimizeDeps?.include).toBeUndefined();
    }
  });

  it('provides VXImage and VXLink primitives with /_vx/image optimization and i18n routing parity', () => {
    const imgProps = resolveVXImageProps({ src: '/photo.png', alt: 'Photo', width: 640, height: 360, quality: 80 });
    expect(imgProps['src']).toBe('/_vx/image?url=%2Fphoto.png&w=640&q=80');
    expect(String(imgProps['srcSet'])).toContain('/_vx/image?url=%2Fphoto.png&w=640&q=80 640w');
    expect(imgProps['data-vx-image-optimized']).toBe('endpoint');

    const linkProps = resolveVXLinkProps({ href: '/products', locale: 'pt-BR', defaultLocale: 'en', prefetch: 'viewport' });
    expect(linkProps['href']).toBe('/pt-BR/products');
    expect(linkProps['hrefLang']).toBe('pt-BR');
    expect(linkProps['data-vx-link']).toBe('true');
    expect(linkProps['data-vx-prefetch']).toBe('viewport');

    const ssrImage = renderReactExternal(VXImage, { src: '/hero.jpg', alt: 'Hero', width: 800, height: 400 });
    expect(ssrImage).toContain('/_vx/image?url=%2Fhero.jpg&amp;w=828&amp;q=75');
    const ssrLink = renderReactExternal(VXLink, { href: '/docs', locale: 'es', children: 'Docs' });
    expect(ssrLink).toContain('href="/es/docs"');
    expect(ssrLink).toContain('data-vx-link="true"');
  });
});
