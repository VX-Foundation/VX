export { vueExternalFrameworkAdapter } from './adapter.js';
export { createVueIsland, mountVueExternal } from './client.js';
export { renderVueExternal } from './server.js';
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
export type { VueApplicationLike, VueIsland, VueIslandInstance, VueIslandMountOptions, VueRuntime } from './client.js';
export { VXIcon, createVueIcon, renderVXIcon, type VXVueIconProps } from './icons.js';
