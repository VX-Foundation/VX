import {
  buildExternalImageSrcSet,
  buildExternalImageUrl,
  formatExternalLocalizedHref,
  navigateExternalHref,
  resolveExternalImageAttributes,
  resolveExternalLinkAttributes,
  type ExternalImageOptions,
  type ExternalLinkOptions
} from '@vx-foundation/interop/external';

export interface SvelteActionReturn<T> {
  update(options: T): void;
  destroy(): void;
}

export function resolveVXImageProps(options: ExternalImageOptions): Readonly<Record<string, string | number | undefined>> {
  return resolveExternalImageAttributes(options);
}

export function resolveVXLinkProps(options: ExternalLinkOptions): Readonly<Record<string, string | undefined>> {
  return resolveExternalLinkAttributes(options);
}

function applyAttributes(element: Element, attributes: Readonly<Record<string, string | number | undefined>>): void {
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined) element.removeAttribute(key);
    else element.setAttribute(key, String(value));
  }
}

/** Svelte `use:vxImage` action for VX-native image optimization and responsive srcset. */
export function vxImage(node: HTMLImageElement, initialOptions: ExternalImageOptions): SvelteActionReturn<ExternalImageOptions> {
  applyAttributes(node, resolveExternalImageAttributes(initialOptions));
  return {
    update(nextOptions: ExternalImageOptions) {
      applyAttributes(node, resolveExternalImageAttributes(nextOptions));
    },
    destroy() {
      // No teardown required for static image attributes.
    }
  };
}

/** Svelte `use:vxLink` action for VX-native router navigation, prefetching, and i18n. */
export function vxLink(node: HTMLAnchorElement, initialOptions: ExternalLinkOptions): SvelteActionReturn<ExternalLinkOptions> {
  let current = initialOptions;
  applyAttributes(node, resolveExternalLinkAttributes(current));

  const onClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (current.target && current.target !== '_self')
    ) {
      return;
    }
    const href = node.getAttribute('href') ?? '';
    if (!href.startsWith('/') || href.startsWith('//')) return;
    event.preventDefault();
    navigateExternalHref(current.href, {
      ...(current.locale ? { locale: current.locale } : {}),
      ...(current.defaultLocale ? { defaultLocale: current.defaultLocale } : {}),
      ...(current.prefixDefaultLocale !== undefined ? { prefixDefaultLocale: current.prefixDefaultLocale } : {}),
      ...(current.replace !== undefined ? { replace: current.replace } : {}),
      ...(current.scroll !== undefined ? { scroll: current.scroll } : {})
    });
  };

  node.addEventListener('click', onClick);
  return {
    update(nextOptions: ExternalLinkOptions) {
      current = nextOptions;
      applyAttributes(node, resolveExternalLinkAttributes(current));
    },
    destroy() {
      node.removeEventListener('click', onClick);
    }
  };
}

export {
  buildExternalImageSrcSet as buildVXImageSrcSet,
  buildExternalImageUrl as buildVXImageUrl,
  formatExternalLocalizedHref as formatVXLocalizedHref,
  navigateExternalHref as navigateVX
};
export type { ExternalImageOptions, ExternalLinkOptions };
