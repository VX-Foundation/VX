export { reactExternalFrameworkAdapter } from './adapter.js';
export { createReactIsland, mountReactExternal } from './client.js';
export { renderReactExternal } from './server.js';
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
export type {
  ReactIsland,
  ReactIslandInstance,
  ReactIslandMountOptions,
  ReactRootLike,
  ReactClientRuntime,
  ReactRuntime
} from './client.js';
export { VXIcon, createReactIcon, renderVXIcon, type ReactIconComponent, type VXReactDynamicIconProps, type VXReactIconProps } from './icons.js';
