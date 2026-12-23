import * as React from 'react';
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

export interface VXReactMouseEventLike {
  readonly defaultPrevented?: boolean;
  readonly button?: number;
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  preventDefault(): void;
}

export interface VXReactImageProps extends ExternalImageOptions {
  readonly id?: string;
  readonly style?: Readonly<Record<string, string | number>>;
  readonly onLoad?: (event: unknown) => void;
  readonly onError?: (event: unknown) => void;
}

export interface VXReactLinkProps extends ExternalLinkOptions {
  readonly id?: string;
  readonly style?: Readonly<Record<string, string | number>>;
  readonly children?: unknown;
  readonly onClick?: (event: VXReactMouseEventLike) => void;
}

export function resolveVXImageProps(options: ExternalImageOptions): Readonly<Record<string, unknown>> {
  const raw = resolveExternalImageAttributes(options);
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (key === 'class') mapped['className'] = value;
    else if (key === 'srcset') mapped['srcSet'] = value;
    else if (key === 'fetchpriority') mapped['fetchPriority'] = value;
    else mapped[key] = value;
  }
  return Object.freeze(mapped);
}

export function resolveVXLinkProps(options: ExternalLinkOptions): Readonly<Record<string, unknown>> {
  const raw = resolveExternalLinkAttributes(options);
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (key === 'class') mapped['className'] = value;
    else if (key === 'hreflang') mapped['hrefLang'] = value;
    else mapped[key] = value;
  }
  return Object.freeze(mapped);
}

/** VX-native optimized Image primitive for React external islands. */
export function VXImage(props: VXReactImageProps): unknown {
  const resolved = resolveVXImageProps(props);
  return React.createElement('img', {
    ...resolved,
    ...(props.id ? { id: props.id } : {}),
    ...(props.style ? { style: props.style } : {}),
    ...(props.onLoad ? { onLoad: props.onLoad } : {}),
    ...(props.onError ? { onError: props.onError } : {})
  });
}

/** VX-native Router & i18n Link primitive for React external islands. */
export function VXLink(props: VXReactLinkProps): unknown {
  const resolved = resolveVXLinkProps(props);
  const handleClick = (event: VXReactMouseEventLike): void => {
    props.onClick?.(event);
    if (
      event.defaultPrevented ||
      (event.button !== undefined && event.button !== 0) ||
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
  return React.createElement(
    'a',
    {
      ...resolved,
      ...(props.id ? { id: props.id } : {}),
      ...(props.style ? { style: props.style } : {}),
      onClick: handleClick
    },
    props.children
  );
}

export {
  buildExternalImageSrcSet as buildVXImageSrcSet,
  buildExternalImageUrl as buildVXImageUrl,
  formatExternalLocalizedHref as formatVXLocalizedHref,
  navigateExternalHref as navigateVX
};
export type { ExternalImageOptions, ExternalLinkOptions };
