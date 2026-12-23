import type {
  DispatchServerActionOptions,
  ServerActionAuthorizationContext,
  ServerResourceHint,
  ServerStyleAsset,
  ServerIconAsset,
  ServerDocumentLink,
  createRequestRuntime
} from '@vx-foundation/runtime/server';
import type { DispatchServerFormOptions, FormFlashStore, ServerFormSecurityContext } from '@vx-foundation/forms/server';
import type { RenderDependencyManifest, SEOConfig } from '@vx-foundation/types';
import type { MutationLedger } from '@vx-foundation/shared';
import type { RouteLocation, RuntimeServerEndpointRecord, RuntimeServerRouteRecord } from '../types.js';
import type { RenderCacheEntry, RenderCacheInvalidation, RenderCacheStore } from './cache.js';
import type { RenderDependencyGraph, RenderDependencyNode } from './dependency-graph.js';
import type { RenderFragmentCacheStore } from './fragment-cache.js';
import type { NavigationPayloadCacheStore } from './navigation-payload.js';
import type { PlatformCacheBridge } from './platform-cache.js';
import type { RenderFabricDiagnosticsSummary, RenderFabricEvent, RenderFabricObservabilityOptions } from './observability.js';
import type { RenderFabricDevtoolsOptions, RenderFabricInspectorSnapshot } from './server-devtools.js';
import type { DraftModeController, DraftModeOptions } from './draft-mode.js';
import type { EdgeMiddlewareHandler, EdgeMiddlewareRegistration } from './edge-middleware.js';
import type { I18nRoutingConfig } from './i18n.js';
import type { ImageOptimizerOptions } from './image-optimizer.js';

/** @deprecated Internal compatibility alias. Use RenderCacheEntry. */
export type CachedPage = RenderCacheEntry;

export interface ServerEndpointContext {
  request: Request;
  params: Readonly<Record<string, unknown>>;
  runtime: ReturnType<typeof createRequestRuntime>;
  locals: Readonly<Record<string, unknown>>;
  signal: AbortSignal;
  draftMode?: DraftModeController;
}

export interface ServerApplicationOptions {
  routes: readonly RuntimeServerRouteRecord[];
  endpoints?: readonly RuntimeServerEndpointRecord[];
  applicationId?: string;
  basePath?: string;
  clientEntry?: string;
  clientEntryIntegrity?: string;
  styles?: readonly string[];
  styleAssets?: readonly ServerStyleAsset[];
  icons?: readonly ServerIconAsset[];
  documentLinks?: readonly ServerDocumentLink[];
  resourceHints?: readonly ServerResourceHint[];
  csrfSecret?: string | Uint8Array;
  resolveSessionId?: (request: Request) => string | undefined | Promise<string | undefined>;
  /**
   * Set to true when `resolveSessionId` also returns ids for visitors who have not signed in
   * (carts, preferences, CSRF binding). A session id then stops counting as authentication:
   * `authenticated` routes, actions, streams and forms require `locals.principal` instead.
   */
  anonymousSessions?: boolean;
  /**
   * Cross-origin protection for state-changing endpoint requests (POST, PUT, PATCH, DELETE).
   * Enabled by default: a browser request whose Origin host differs from the request host is
   * rejected unless that origin is listed in `trustedOrigins`. Set to false to opt out.
   */
  endpointOriginCheck?: boolean;
  /** Additional origins (scheme://host[:port]) allowed to call state-changing endpoints. */
  trustedOrigins?: readonly string[];
  createLocals?: (request: Request) => Readonly<Record<string, unknown>> | Promise<Readonly<Record<string, unknown>>>;
  authorizeAction?: (context: ServerActionAuthorizationContext) => boolean | Promise<boolean>;
  verifyActionCsrf?: DispatchServerActionOptions['verifyCsrf'];
  authorizeForm?: (context: ServerFormSecurityContext) => boolean | Promise<boolean>;
  verifyFormCsrf?: DispatchServerFormOptions['verifyCsrf'];
  onError?: (error: unknown, request: Request) => void;
  maxActionBodyBytes?: number;
  maxFormBodyBytes?: number;
  /** Atomic mutation receipt store. Defaults to process-local memory; distributed deployments should provide a durable implementation. */
  mutationLedger?: MutationLedger;
  /** Stable partition for mutation identity. Defaults to session/CSRF binding when available. */
  resolveMutationScope?: (request: Request) => string | undefined | Promise<string | undefined>;
  mutationTtlMs?: number;
  mutationWaitMs?: number;
  formFlashStore?: FormFlashStore;
  formFlashTtlMs?: number;
  /** Enables the production CSP baseline or replaces it with an application policy. */
  contentSecurityPolicy?: boolean | string;
  /** First-party global SEO policy. indexing=false is enforced in HTML and HTTP headers. */
  seo?: SEOConfig;
  /** Returns an application-safe cache partition key, or undefined to bypass generated-route caching. */
  resolveCacheKey?: (request: Request, route: RuntimeServerRouteRecord, location: RouteLocation) => string | undefined | Promise<string | undefined>;
  /** Render Fabric cache backend. Defaults to a process-local memory store. */
  cacheStore?: RenderCacheStore;
  /** Shared dependency graph used for tag and transitive render invalidation. */
  dependencyGraph?: RenderDependencyGraph;
  /** Compiler-produced static component/query dependency manifest loaded at application startup. */
  renderManifest?: RenderDependencyManifest;
  /** Fragment-cache backend used by compiler-generated component boundaries. */
  fragmentCacheStore?: RenderFragmentCacheStore;
  /** Navigation payload cache used by client-side route transitions. */
  navigationPayloadCacheStore?: NavigationPayloadCacheStore;
  /** Low-cardinality per-request partition (for example locale or currency). */
  resolveFragmentCachePartition?: (request: Request, route: RuntimeServerRouteRecord, location: RouteLocation) => string | undefined | Promise<string | undefined>;
  /** Optional external CDN/platform purge bridge. Render Fabric stores remain authoritative. */
  platformCacheBridge?: PlatformCacheBridge;
  /** Deployment hook for SWR work that is allowed to continue after a response is returned. */
  scheduleBackgroundTask?: (task: Promise<void>) => void;
  /** Render Fabric diagnostics and external observer integration. Set false to disable in-memory recording. */
  observability?: false | RenderFabricObservabilityOptions;
  /** Development-only Render Fabric Inspector endpoint. Disabled unless explicitly enabled by tooling. */
  devtools?: boolean | RenderFabricDevtoolsOptions;
  /** Distributed regeneration lease duration. Defaults to 30 seconds. */
  cacheLeaseTtlMs?: number;
  /** Bounded wait for another instance to publish a cache fill after losing a lease. Defaults to 5 seconds. */
  cacheLeaseWaitMs?: number;
  /** Signed cookie draft/preview mode configuration for bypassing static/incremental caches. */
  draftMode?: DraftModeOptions;
  /** Edge middleware executed before route cache lookup and route matching. */
  middleware?: EdgeMiddlewareHandler | EdgeMiddlewareRegistration;
  /** Native internationalization (i18n) routing configuration. */
  i18n?: I18nRoutingConfig;
  /** On-the-fly image optimization configuration for `/_vx/image`. */
  images?: ImageOptimizerOptions;
}

export interface ServerApplication {
  handle(request: Request): Promise<Response>;
  render(path: string, init?: RequestInit): Promise<Response>;
  clearIncrementalCache(path?: string): void;
  invalidateCache(invalidation: RenderCacheInvalidation): Promise<number>;
  renderDependencySnapshot(): readonly RenderDependencyNode[];
  /** Resolves when background work currently tracked by this application settles. */
  waitForBackgroundWork(): Promise<void>;
  /** Recent privacy-safe Render Fabric diagnostic events. */
  renderDiagnosticsSnapshot(): readonly RenderFabricEvent[];
  /** Aggregated cache/lease/invalidation counters since startup or last clear. */
  renderDiagnosticsSummary(): RenderFabricDiagnosticsSummary;
  /** Clears only diagnostics; Render Fabric cache contents are not affected. */
  clearRenderDiagnostics(): void;
  /** Privacy-safe Render Fabric snapshot used by DevTools and testing. */
  renderInspectorSnapshot(sinceSequence?: number): RenderFabricInspectorSnapshot;
}
