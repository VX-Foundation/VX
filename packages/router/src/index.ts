export { normalizeRoutePolicyV2 } from './policy-v2.js';
export { MemoryNavigationPayloadCacheStore, createNavigationPayloadCacheEntry, navigationPayloadCacheState } from './runtime/navigation-payload.js';
export type { NavigationPayload, NavigationPayloadCacheEntry, NavigationPayloadCacheStore, NavigationPayloadCacheState, NavigationPayloadCacheStatus } from './runtime/navigation-payload.js';
export { buildApplicationGraph, scanRoutes } from './build/scanner.js';
export type { RouteDef, ScannerOptions, ScannerFileSystem } from './build/scanner.js';
export { generateApplicationModules, serializableGraph } from './build/codegen.js';
export type { GeneratedApplicationModules } from './build/codegen.js';
export { parseRoutePath, parseSegment, compareRouteSpecificity } from './build/segments.js';
export {
  isSlotDirectory,
  extractSlotName,
  parseInterceptPrefix,
  resolveInterceptTargetParts,
  matchRouteInterception
} from './build/slots-interception.js';
export type { MatchedRouteInterception } from './build/slots-interception.js';
export { DEFAULT_ROUTE_POLICY, mergeRoutePolicy, readRouteConfig } from './build/config.js';
export type { RouteConfigFile } from './build/config.js';

export { matchRoute, matchEndpoint, executeMatch, createRouteLocation, createRouteMatcher } from './runtime/matcher.js';
export type { MatchedRoute, RouteMatcher } from './runtime/matcher.js';
export { buildRoutePath, buildRouteHref, decodeRouteParameter, encodeRouteParameter } from './runtime/params.js';
export type { RouteParameterValues } from './runtime/params.js';
export { decodeRouteSearch, normalizeRoutePathname } from './runtime/search.js';
export { createRouteCatalog } from './runtime/catalog.js';
export { executeRoutePipeline, executeRouteLoaders, composeMiddleware, isRedirectResult } from './runtime/lifecycle.js';
export type { ExecuteRoutePipelineOptions, RoutePipelineResult } from './runtime/lifecycle.js';
export { applyRouteMetadata, renderRouteMetadata, resolveRouteTitle } from './runtime/metadata.js';
export { loadRouteModules, mountRouteModules, mountBoundary, preloadRouteData, routeActions, tryRetainLayoutBranch } from './runtime/module.js';
export type { LoadedRouteModules, MountedLayoutSegment, MountedRouteBranch } from './runtime/module.js';
export { createApplicationRouter, initRouter } from './runtime/client.js';
export type {
  ApplicationRouter,
  ApplicationRouterConfig,
  BeforeNavigationContext,
  NavigationBlocker,
  NavigationOptions,
  NavigationTransaction,
  NavigationTransactionStatus,
  RouterConfig
} from './runtime/client.js';

export type {
  ApplicationGraph,
  EndpointMethod,
  EndpointRecord,
  NavigationSnapshot,
  RouteAccessPolicy,
  RouteActionDeclaration,
  RouteFormDeclaration,
  RouteAlternateLanguage,
  RouteBoundaryPaths,
  RouteCatalog,
  RouteDataDeclaration,
  RouteDiagnostic,
  RouteDiagnosticSeverity,
  RouteHrefOptions,
  RouteHydrationPolicy,
  RoutePolicyV2,
  RouteMaterializationMode,
  RouteExecutionTarget,
  RouteDeliveryMode,
  RouteCachePolicy,
  RouteCacheScope,
  RouteCacheStrategy,
  RouteLoaderContext,
  RouteLoaderDeclaration,
  RouteLoaderModule,
  RouteLocation,
  RouteMetadata,
  RouteMiddleware,
  RouteMiddlewareContext,
  RouteMiddlewareDeclaration,
  RouteMiddlewareModule,
  RouteMiddlewareResult,
  RouteModuleKind,
  RouteNavigationKind,
  RouteNavigationPolicy,
  RouteOpenGraphMetadata,
  RouteParameter,
  RouteParameterKind,
  RoutePolicy,
  RoutePreloadPolicy,
  RouteGenerationMode,
  RouteGenerationPolicy,
  RouteInterceptionConvention,
  RouteInterceptionRecord,
  RoutePreservationPolicy,
  RouteRecord,
  RouteRedirect,
  RouteRedirectResult,
  RouteReference,
  RouteRenderPolicy,
  RouteSearchParameter,
  RouteSegment,
  RouteSlotRecord,
  RouteStreamingPolicy,
  RouteTrailingSlashPolicy,
  RouteTwitterMetadata,
  RuntimeEndpointRecord,
  RuntimeRouteInterceptionRecord,
  RuntimeRouteSlotRecord,
  RuntimeServerEndpointRecord,
  RuntimeServerRouteInterceptionRecord,
  RuntimeServerRouteRecord,
  RuntimeServerRouteSlotRecord,
  VXServerRouteComponentModule,
  RuntimeRouteRecord,
  VXRouteComponentInstance,
  VXRouteComponentModule
} from './types.js';

export {
  evaluateRouteAccess
} from './runtime/server-access.js';
export type {
  RouteAccessEvaluationContext
} from './runtime/server-access.js';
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
export { CompositePlatformCacheBridge } from './runtime/platform-cache.js';
export type { PlatformCacheBridge, PlatformCacheBridgeCapabilities, PlatformCacheInvalidation, PlatformCacheInvalidationResult, PlatformCacheResponseContext } from './runtime/platform-cache.js';

export { MemoryRenderFabricDiagnostics, createRenderFabricDiagnostics, renderFabricCacheKeyFingerprint } from './runtime/observability.js';
export { createRenderFabricInspectorSnapshot } from './runtime/server-devtools.js';
export type { RenderFabricDevtoolsOptions, RenderFabricInspectorCapabilities, RenderFabricInspectorDependency, RenderFabricInspectorSnapshot } from './runtime/server-devtools.js';
export type { RenderFabricCacheSummary, RenderFabricDiagnostics, RenderFabricDiagnosticsSummary, RenderFabricEvent, RenderFabricEventInput, RenderFabricEventAction, RenderFabricEventScope, RenderFabricObservabilityOptions, RenderFabricObserver } from './runtime/observability.js';
