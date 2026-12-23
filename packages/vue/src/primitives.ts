import { defineComponent, h } from 'vue';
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

export function resolveVXImageProps(options: ExternalImageOptions): Readonly<Record<string, string | number | undefined>> {
  return resolveExternalImageAttributes(options);
}

export function resolveVXLinkProps(options: ExternalLinkOptions): Readonly<Record<string, string | undefined>> {
  return resolveExternalLinkAttributes(options);
}

interface VueSetupContextLike {
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly slots?: Readonly<Record<string, (() => unknown) | undefined>>;
}

/** VX-native optimized Image component for Vue external islands. */
export const VXImage = defineComponent({
  name: 'VXImage',
  props: {
    src: { type: String, required: true },
    alt: { type: String, default: '' },
    decorative: { type: Boolean, default: false },
    width: { type: Number, default: undefined },
    height: { type: Number, default: undefined },
    intrinsicWidth: { type: Number, default: undefined },
    intrinsicHeight: { type: Number, default: undefined },
    optimize: { type: Boolean, default: true },
    quality: { type: Number, default: 75 },
    sizes: { type: String, default: undefined },
    priority: { type: String, default: 'auto' },
    loading: { type: String, default: undefined },
    decoding: { type: String, default: 'async' },
    placeholder: { type: String, default: 'none' },
    className: { type: String, default: undefined }
  },
  setup(props: ExternalImageOptions, context: VueSetupContextLike) {
    return () => {
      const resolved = resolveExternalImageAttributes(props);
      return h('img', { ...(context.attrs ?? {}), ...resolved });
    };
  }
});

/** VX-native Router & i18n Link component for Vue external islands. */
export const VXLink = defineComponent({
  name: 'VXLink',
  props: {
    href: { type: String, required: true },
    locale: { type: String, default: undefined },
    defaultLocale: { type: String, default: undefined },
    prefixDefaultLocale: { type: Boolean, default: false },
    prefetch: { type: String, default: 'intent' },
    replace: { type: Boolean, default: false },
    scroll: { type: Boolean, default: true },
    target: { type: String, default: undefined },
    rel: { type: String, default: undefined },
    className: { type: String, default: undefined }
  },
  setup(props: ExternalLinkOptions, context: VueSetupContextLike) {
    return () => {
      const resolved = resolveExternalLinkAttributes(props);
      const onClick = (event: MouseEvent) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          (props.target && props.target !== '_self')
        ) {
          return;
        }
        const href = String(resolved['href'] ?? '');
        if (!href.startsWith('/') || href.startsWith('//')) return;
        event.preventDefault();
        navigateExternalHref(props.href, {
          ...(props.locale ? { locale: props.locale } : {}),
          ...(props.defaultLocale ? { defaultLocale: props.defaultLocale } : {}),
          ...(props.prefixDefaultLocale !== undefined ? { prefixDefaultLocale: props.prefixDefaultLocale } : {}),
          ...(props.replace !== undefined ? { replace: props.replace } : {}),
          ...(props.scroll !== undefined ? { scroll: props.scroll } : {})
        });
      };
      const defaultSlot = context.slots?.['default'];
      return h('a', { ...(context.attrs ?? {}), ...resolved, onClick }, defaultSlot ? defaultSlot() : undefined);
    };
  }
});

export {
  buildExternalImageSrcSet as buildVXImageSrcSet,
  buildExternalImageUrl as buildVXImageUrl,
  formatExternalLocalizedHref as formatVXLocalizedHref,
  navigateExternalHref as navigateVX
};
export type { ExternalImageOptions, ExternalLinkOptions };
