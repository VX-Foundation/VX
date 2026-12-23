export { svelteExternalFrameworkAdapter } from './adapter.js';
export { createSvelteIsland, mountSvelteExternal } from './client.js';
export { renderSvelteExternal } from './server.js';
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
export type { SvelteIsland, SvelteIslandInstance, SvelteIslandMountOptions, SvelteIslandOptions, SvelteRuntime } from './client.js';
export { renderVXIcon, vxIcon, type VXSvelteIconOptions } from './icons.js';
