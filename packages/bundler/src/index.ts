export { vitePluginVX, VX_DEV_STYLES_PATH, VX_FOUNDATION_STYLES_PATH } from './plugin.js';
export { resolveSiteIcons, writeSiteIconManifest } from './site-icons.js';
export type { ResolveSiteIconsOptions, SiteIconLink, SiteIconManifest, SiteIconRel } from './site-icons.js';
export type { VXPluginOptions } from './plugin.js';
export { build } from './build.js';
export type { BuildOptions, BuildResult, LibraryBuildOptions } from './build.js';
export * from './assets/index.js';
export * from './build/index.js';
export * from './adapters/types.js';
export { adapterCapabilities, officialAdapters, runDeploymentAdapter } from './adapters/registry.js';
export { analyzeAdapterCompatibility, assertAdapterCompatibility, resolveAdapterCapabilities } from './adapters/capabilities.js';
export { runNodeAdapter } from './adapters/node.js';
export { runStaticAdapter } from './adapters/static.js';
export { detectExternalFrameworkUsage, loadExternalFrameworkPlugins } from './interop.js';
export type { ServiceWorkerOfflineManifest } from './offline.js';
export type { ExternalFrameworkUsage } from './interop.js';

export type { ServiceWorkerUpdateManifest } from './updates.js';

export { createPWADeploymentManifest, writePWADeploymentManifest, validatePWADeploymentManifest, renderPortableHeaders, vercelHeaderRoutes, deploymentCacheControlForPath } from './pwa-deployment.js';
export type { PWADeploymentManifest, PWADeploymentHeaderRule, PWADeploymentRuleKind } from './pwa-deployment.js';

export { calculateFontFallbackAdjustments, defineFont, defineGoogleFont } from './fonts.js';
export type {
  FontCategory,
  FontDisplay,
  FontFallbackAdjustments,
  FontMetrics,
  FontPreloadLink,
  FontSourceDescriptor,
  GoogleFontOptions,
  LocalFontOptions,
  OptimizedFontArtifact
} from './fonts.js';
