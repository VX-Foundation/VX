import { describe, expect, it } from 'vitest';
import { resolveVXImageProps, resolveVXLinkProps, vxImage, vxLink } from '../src/primitives.js';
import { createSvelteIslandWithRuntime } from '../src/testing.js';
import { createSvelteVitePlugin } from '../src/vite.js';

interface DependencyResolverPlugin {
  readonly name: string;
  resolveId(source: string): string | null;
}

describe('@vx-foundation/svelte bridge', () => { it('mounts and destroys', () => { const calls: string[] = []; const island = createSvelteIslandWithRuntime('Card', { mount(){ calls.push('mount'); return {}; }, hydrate(){ calls.push('hydrate'); return {}; }, unmount(){ calls.push('unmount'); } }, { remountOnUpdate: true }); const target = { replaceChildren(){} } as unknown as Element; const instance = island.mount(target, {}, { hydrate: true }); instance.destroy(); expect(calls).toEqual(['hydrate','unmount']); }); });

describe('@vx-foundation/svelte dependency isolation', () => {
  it('resolves Svelte runtime imports from the official integration package', () => {
    const [resolver] = createSvelteVitePlugin() as readonly DependencyResolverPlugin[];
    expect(resolver?.name).toBe('vx-svelte-owned-dependencies');
    expect(resolver?.resolveId('svelte')).toContain('svelte');
    expect(resolver?.resolveId('svelte/internal/client')).toContain('client');
    expect(resolver?.resolveId('unrelated-package')).toBeNull();
    expect(() => resolver?.resolveId('svelte/../unowned')).toThrow('VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID');
  });

  it('provides vxImage and vxLink actions and prop resolvers with /_vx/image and i18n parity', () => {
    const imgAttrs = resolveVXImageProps({ src: '/svelte.png', alt: 'Svelte', width: 384, height: 200, quality: 90 });
    expect(imgAttrs['src']).toBe('/_vx/image?url=%2Fsvelte.png&w=384&q=90');
    expect(imgAttrs['data-vx-image-optimized']).toBe('endpoint');

    const linkAttrs = resolveVXLinkProps({ href: '/guide', locale: 'pt-BR', defaultLocale: 'en' });
    expect(linkAttrs['href']).toBe('/pt-BR/guide');
    expect(linkAttrs['data-vx-link']).toBe('true');

    const recordedAttrs = new Map<string, string>();
    const fakeImg = {
      setAttribute(name: string, value: string) { recordedAttrs.set(name, value); },
      removeAttribute(name: string) { recordedAttrs.delete(name); }
    } as unknown as HTMLImageElement;
    const action = vxImage(fakeImg, { src: '/card.png', alt: 'Card', width: 640 });
    expect(recordedAttrs.get('src')).toBe('/_vx/image?url=%2Fcard.png&w=640&q=75');
    action.update({ src: '/card-hd.png', alt: 'Card HD', width: 1200, quality: 85 });
    expect(recordedAttrs.get('src')).toBe('/_vx/image?url=%2Fcard-hd.png&w=1200&q=85');
    action.destroy();

    const linkRecorded = new Map<string, string>();
    const fakeAnchor = {
      setAttribute(name: string, value: string) { linkRecorded.set(name, value); },
      removeAttribute(name: string) { linkRecorded.delete(name); },
      getAttribute(name: string) { return linkRecorded.get(name) ?? null; },
      addEventListener() {},
      removeEventListener() {}
    } as unknown as HTMLAnchorElement;
    const linkAction = vxLink(fakeAnchor, { href: '/contact', locale: 'de' });
    expect(linkRecorded.get('href')).toBe('/de/contact');
    expect(linkRecorded.get('data-vx-link')).toBe('true');
    linkAction.destroy();
  });
});
