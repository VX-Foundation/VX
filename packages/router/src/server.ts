export { createServerApplication } from './runtime/server.js';
export type { ServerApplication, ServerApplicationOptions, ServerEndpointContext } from './runtime/server.js';
export {
  VX_DRAFT_COOKIE_NAME,
  VX_DRAFT_HEADER_NAME,
  createDraftModeController,
  createDraftModeToken,
  resolveDraftModeStatus,
  serializeDraftModeCookie,
  verifyDraftModeToken
} from './runtime/draft-mode.js';
export type { DraftModeController, DraftModeOptions, DraftModeStatus } from './runtime/draft-mode.js';
export {
  VXMiddlewareResponse,
  VX_MIDDLEWARE_NEXT_HEADER,
  VX_MIDDLEWARE_REWRITE_HEADER,
  executeEdgeMiddleware,
  matchesEdgeMiddleware
} from './runtime/edge-middleware.js';
export type {
  EdgeMiddlewareCondition,
  EdgeMiddlewareConfig,
  EdgeMiddlewareContext,
  EdgeMiddlewareExecutionResult,
  EdgeMiddlewareHandler,
  EdgeMiddlewareMatcher,
  EdgeMiddlewareMatcherObject,
  EdgeMiddlewareRegistration,
  VXMiddlewareNextOptions,
  VXMiddlewareRewriteOptions
} from './runtime/edge-middleware.js';
export {
  VX_LOCALE_COOKIE_NAME,
  VX_LOCALE_HEADER_NAME,
  buildI18nAlternates,
  formatLocalizedPath,
  negotiateAcceptLanguage,
  resolveRequestLocale,
  stripLocalePrefix
} from './runtime/i18n.js';
export type {
  I18nDomainConfig,
  I18nRoutingConfig,
  ResolvedRequestLocale
} from './runtime/i18n.js';
export {
  buildOptimizedImageSrcSet,
  buildOptimizedImageUrl,
  createImageOptimizerHandler
} from './runtime/image-optimizer.js';
export type {
  ImageOptimizerOptions,
  ImageOptimizerRemotePattern,
  ImageTransformInput,
  ImageTransformOutput
} from './runtime/image-optimizer.js';
export { generateStaticEntries } from './build/static-generation.js';
export type { StaticGenerationEntry } from './build/static-generation.js';
export type { RuntimeServerEndpointRecord, RuntimeServerRouteRecord, VXServerRouteComponentModule } from './types.js';

export { MemoryRenderCacheStore, createRenderCacheEntry, renderCacheState, resolveRouteCachePolicy } from './runtime/cache.js';
export type { RenderCacheEntry, RenderCacheInvalidation, RenderCacheResponseStatus, RenderCacheState, RenderCacheStore } from './runtime/cache.js';
export { FileSystemRenderCacheStore } from './runtime/isr-store.js';
export type { FileSystemRenderCacheStoreOptions } from './runtime/isr-store.js';
export { RenderDependencyGraph } from './runtime/dependency-graph.js';
export { MemoryRenderFragmentCacheStore } from './runtime/fragment-cache.js';
export type { MemoryCacheStoreOptions } from './runtime/memory-bounds.js';
export type { RenderFragmentCacheStore } from './runtime/fragment-cache.js';
export type { RenderDependencyNode, RenderDependencyNodeKind, RenderInvalidationResult } from './runtime/dependency-graph.js';

export {
  MemorySharedCacheBackend,
  SharedRenderCacheStore,
  SharedRenderFragmentCacheStore,
  SharedNavigationPayloadCacheStore,
  createSharedRenderCacheStores
} from './runtime/shared-cache.js';
export type { MaybePromise, SharedCacheBackend, SharedCacheIndex, SharedCacheNamespace, SharedCacheRecord } from './runtime/shared-cache.js';

export { CompositePlatformCacheBridge } from './runtime/platform-cache.js';
export type { PlatformCacheBridge, PlatformCacheBridgeCapabilities, PlatformCacheInvalidation, PlatformCacheInvalidationResult, PlatformCacheResponseContext } from './runtime/platform-cache.js';

export { MemoryRenderFabricDiagnostics, createRenderFabricDiagnostics, renderFabricCacheKeyFingerprint } from './runtime/observability.js';
export { createRenderFabricInspectorSnapshot } from './runtime/server-devtools.js';
export type { RenderFabricDevtoolsOptions, RenderFabricInspectorCapabilities, RenderFabricInspectorDependency, RenderFabricInspectorSnapshot } from './runtime/server-devtools.js';
export type { RenderFabricCacheSummary, RenderFabricDiagnostics, RenderFabricDiagnosticsSummary, RenderFabricEvent, RenderFabricEventInput, RenderFabricEventAction, RenderFabricEventScope, RenderFabricObservabilityOptions, RenderFabricObserver } from './runtime/observability.js';
