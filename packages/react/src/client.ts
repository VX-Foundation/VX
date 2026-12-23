import * as React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import {
  createReactIslandWithRuntime,
  type ReactIsland,
  type ReactIslandInstance,
  type ReactIslandMountOptions
} from './testing.js';

/** Creates a React island using the React runtime owned by @vx-foundation/react. */
export function createReactIsland<TProps extends Record<string, unknown>>(
  component: unknown
): ReactIsland<TProps> {
  return createReactIslandWithRuntime<TProps>(component, {
    react: React,
    client: { createRoot, hydrateRoot }
  });
}

/** Mounts one React component inside a VX-owned External island host. */
export function mountReactExternal<TProps extends Record<string, unknown>>(
  component: unknown,
  target: Element,
  props: TProps,
  options: ReactIslandMountOptions = {}
): ReactIslandInstance<TProps> {
  return createReactIsland<TProps>(component).mount(target, props, options);
}

export type {
  ReactIsland,
  ReactIslandInstance,
  ReactIslandMountOptions,
  ReactRootLike,
  ReactClientRuntime,
  ReactRuntime
} from './testing.js';

/** Standard VX External Island factory consumed by the neutral bundler. */
export { createReactIsland as createExternalIsland };

/** Standard direct lifecycle entrypoint described by the External Framework Adapter hydration plan. */
export { mountReactExternal as mountExternal };

export {
  VXImage,
  VXLink,
  buildVXImageSrcSet,
  buildVXImageUrl,
  formatVXLocalizedHref,
  navigateVX,
  resolveVXImageProps,
  resolveVXLinkProps,
  type ExternalImageOptions,
  type ExternalLinkOptions,
  type VXReactImageProps,
  type VXReactLinkProps
} from './primitives.js';
