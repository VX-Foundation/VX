import { createApp, createSSRApp, h, reactive } from 'vue';
import {
  createVueIslandWithRuntime,
  type VueIsland,
  type VueIslandInstance,
  type VueIslandMountOptions
} from './testing.js';

/** Creates a Vue island using the runtime owned by @vx-foundation/vue. */
export function createVueIsland<TProps extends Record<string, unknown>>(component: unknown): VueIsland<TProps> {
  return createVueIslandWithRuntime(component, { reactive, createApp, createSSRApp, h: h as (component: unknown, props?: Record<string, unknown>) => unknown });
}

/** Mounts one Vue external component through the neutral VX External boundary. */
export function mountVueExternal<TProps extends Record<string, unknown>>(
  component: unknown,
  target: Element,
  props: TProps,
  options: VueIslandMountOptions = {}
): VueIslandInstance<TProps> {
  return createVueIsland<TProps>(component).mount(target, props, options);
}

export type { VueApplicationLike, VueIsland, VueIslandInstance, VueIslandMountOptions, VueRuntime } from './testing.js';

/** Standard VX External Island factory consumed by the neutral bundler. */
export { createVueIsland as createExternalIsland };

/** Standard direct lifecycle entrypoint described by the External Framework Adapter hydration plan. */
export { mountVueExternal as mountExternal };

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
  type ExternalLinkOptions
} from './primitives.js';
