import { hydrate, mount, unmount } from 'svelte';
import { createSubscriber } from 'svelte/reactivity';
import { createSvelteIslandWithRuntime, type SvelteIsland, type SvelteIslandInstance, type SvelteIslandMountOptions, type SvelteIslandOptions, type SvelteRuntime } from './testing.js';

/** Creates a Svelte island using the runtime owned by @vx-foundation/svelte. */
export function createSvelteIsland<TProps extends Record<string, unknown>>(component: unknown, options: SvelteIslandOptions = { remountOnUpdate: true }): SvelteIsland<TProps> {
  return createSvelteIslandWithRuntime(component, { mount: mount as SvelteRuntime['mount'], hydrate: hydrate as NonNullable<SvelteRuntime['hydrate']>, unmount, createSubscriber }, options);
}

/** Mounts one Svelte external component through the neutral VX External boundary. */
export function mountSvelteExternal<TProps extends Record<string, unknown>>(
  component: unknown, target: Element, props: TProps, options: SvelteIslandMountOptions = {}
): SvelteIslandInstance<TProps> {
  return createSvelteIsland<TProps>(component).mount(target, props, options);
}

export type { SvelteIsland, SvelteIslandInstance, SvelteIslandMountOptions, SvelteIslandOptions, SvelteRuntime } from './testing.js';

/** Standard VX External Island factory consumed by the neutral bundler. */
export { createSvelteIsland as createExternalIsland };

/** Standard direct lifecycle entrypoint described by the External Framework Adapter hydration plan. */
export { mountSvelteExternal as mountExternal };

export {
  buildVXImageSrcSet,
  buildVXImageUrl,
  formatVXLocalizedHref,
  navigateVX,
  resolveVXImageProps,
  resolveVXLinkProps,
  vxImage,
  vxLink,
  type ExternalImageOptions,
  type ExternalLinkOptions,
  type SvelteActionReturn
} from './primitives.js';
