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
  resolveId(source: string): string | null;
}

const context = Object.freeze({
  mode: 'production' as const,
  target: 'client' as const,
  rootId: 'react-phase4-test',
  grantedCapabilities: Object.freeze(['compile', 'transform', 'source-map'] as const)
});

describe('@vx-foundation/react island bridge', () => {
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

  it('resolves React runtime imports from the official integration package', () => {
    const [resolver] = createReactVitePlugin() as readonly DependencyResolverPlugin[];
    expect(resolver?.name).toBe('vx-react-owned-dependencies');
    expect(resolver?.resolveId('react')).toContain('react');
    expect(resolver?.resolveId('react/jsx-runtime')).toContain('jsx-runtime');
    expect(resolver?.resolveId('unrelated-package')).toBeNull();
    expect(() => resolver?.resolveId('react/../unowned')).toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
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
