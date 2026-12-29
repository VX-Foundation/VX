export type RouteParameterKind = 'string' | 'integer' | 'number' | 'boolean' | 'uuid' | 'slug' | 'path';
export type RouteRenderPolicy = 'client' | 'server' | 'static';
export type RoutePreloadPolicy = 'none' | 'intent' | 'visible' | 'eager';
export type RouteHydrationPolicy = 'full' | 'islands' | 'none';
export type RouteStreamingPolicy = 'blocking' | 'stream';
export type RouteGenerationMode = 'dynamic' | 'static' | 'incremental';
export type RouteCacheStrategy = 'none' | 'immutable' | 'ttl' | 'swr';
export type RouteCacheScope = 'public' | 'private' | 'partitioned';
export type RouteExecutionTarget = 'client' | 'server';
export type RouteMaterializationMode = 'request' | 'build' | 'on-demand';
export type RouteDeliveryMode = 'blocking' | 'stream';
export type RouteModuleKind = 'page' | 'layout' | 'loading' | 'error' | 'not-found' | 'endpoint' | 'loader' | 'middleware';
export type RouteTrailingSlashPolicy = 'preserve' | 'always' | 'never';
export type RouteNavigationKind = 'push' | 'replace' | 'pop' | 'reload';

export interface RouteParameter {
  name: string;
  kind: RouteParameterKind;
  catchAll: boolean;
  optional: boolean;
  source: string;
}

export interface RouteSegment {
  kind: 'static' | 'parameter' | 'catch-all';
  value: string;
  parameter?: RouteParameter;
}

export interface RouteSearchParameter {
  name: string;
  kind: Exclude<RouteParameterKind, 'path'>;
  required: boolean;
  repeat: boolean;
  defaultValue?: string | number | boolean;
}

export type RouteAlternateLanguage = SEOAlternateLanguage;

export type RouteOpenGraphMetadata = SEOOpenGraphMetadata;

export type RouteTwitterMetadata = SEOTwitterMetadata;

export type RouteMetadata = SEOMetadata;

export interface RouteRedirect {
  to: string;
  status: 301 | 302 | 303 | 307 | 308;
  replace: boolean;
}

export interface RoutePreservationPolicy {
  state: boolean;
  scroll: boolean;
  focus: boolean;
}

export interface RouteNavigationPolicy {
  trailingSlash: RouteTrailingSlashPolicy;
  caseSensitive: boolean;
  announce: boolean;
  viewTransition: boolean;
}

export interface RouteGenerationPolicy {
  mode: RouteGenerationMode;
  /** @deprecated Cache freshness belongs to RouteCachePolicy. Retained for 0.x compatibility. */
  revalidateSeconds?: number;
  entries: readonly Readonly<Record<string, string | number | boolean>>[];
}

/**
 * Route-level Render Fabric cache policy. Generation decides when an artifact is
 * materialized; cache decides if and how a rendered artifact can be reused.
 */
export interface RouteCachePolicy {
  strategy: RouteCacheStrategy;
  scope: RouteCacheScope;
  freshSeconds?: number;
  staleSeconds?: number;
  staleIfErrorSeconds?: number;
  tags: readonly string[];
  /** Explicit low-cardinality cache partitions such as locale, currency, or tenant. */
  vary: readonly string[];
}

export interface RouteAccessPolicy {
  readonly auth?: 'public' | 'authenticated' | undefined;
  readonly roles?: readonly string[] | undefined;
  readonly permissions?: readonly string[] | undefined;
  readonly redirectTo?: string | undefined;
  readonly statusCode?: 302 | 303 | 307 | 308 | 401 | 403 | undefined;
  readonly returnToParam?: string | undefined;
}

export interface RoutePolicy {
  render: RouteRenderPolicy;
  preload: RoutePreloadPolicy;
  hydration: RouteHydrationPolicy;
  streaming: RouteStreamingPolicy;
  generation: RouteGenerationPolicy;
  /** Optional during the compatibility window; runtime derives it from generation when absent. */
  cache?: RouteCachePolicy;
  metadata: RouteMetadata;
  preserve: RoutePreservationPolicy;
  navigation?: RouteNavigationPolicy;
  search?: readonly RouteSearchParameter[];
  redirect?: RouteRedirect;
  access?: RouteAccessPolicy | undefined;
}

/** Normalized Render Policy V2 used by the Render Fabric and deployment analysis. */
export interface RoutePolicyV2 {
  version: 2;
  execution: RouteExecutionTarget;
  materialization: RouteMaterializationMode;
  delivery: RouteDeliveryMode;
  hydration: RouteHydrationPolicy;
  preload: RoutePreloadPolicy;
  cache: RouteCachePolicy;
  entries: readonly Readonly<Record<string, string | number | boolean>>[];
  metadata: RouteMetadata;
  preserve: RoutePreservationPolicy;
  navigation?: RouteNavigationPolicy;
  search?: readonly RouteSearchParameter[];
  redirect?: RouteRedirect;
  access?: RouteAccessPolicy | undefined;
}

export interface RouteDataDeclaration {
  name: string;
  side: 'client' | 'server' | 'universal';
  modulePath: string;
}

export interface RouteActionDeclaration {
  name: string;
  side: 'client' | 'server' | 'universal';
  modulePath: string;
}

export interface RouteFormDeclaration {
  name: string;
  modulePath: string;
}

export interface RouteLoaderDeclaration {
  modulePath: string;
  scope: 'layout' | 'page';
}

export interface RouteMiddlewareDeclaration {
  modulePath: string;
  scope: 'application' | 'group' | 'route';
}

export interface RouteBoundaryPaths {
  loading?: string;
  error?: string;
  notFound?: string;
}

export type RouteInterceptionConvention = '(.)' | '(..)' | '(..)(..)' | '(...)';

export interface RouteSlotRecord {
  name: string;
  layoutIndex: number;
  path: string;
  segments: RouteSegment[];
  parameters: RouteParameter[];
  pagePath?: string;
  defaultPath?: string;
  queries: RouteDataDeclaration[];
  actions: RouteActionDeclaration[];
}

export interface RouteInterceptionRecord {
  id: string;
  convention: RouteInterceptionConvention;
  sourcePath: string;
  targetPath: string;
  segments: RouteSegment[];
  parameters: RouteParameter[];
  pagePath: string;
  slotName?: string;
  layoutIndex?: number;
  queries: RouteDataDeclaration[];
  actions: RouteActionDeclaration[];
  score: number;
}

export interface RouteRecord {
  id: string;
  name?: string;
  path: string;
  segments: RouteSegment[];
  parameters: RouteParameter[];
  pagePath?: string;
  layoutPaths: string[];
  loaderPaths?: RouteLoaderDeclaration[];
  middlewarePaths?: RouteMiddlewareDeclaration[];
  boundaries: RouteBoundaryPaths;
  policy: RoutePolicy;
  queries: RouteDataDeclaration[];
  actions: RouteActionDeclaration[];
  forms?: RouteFormDeclaration[];
  slots?: RouteSlotRecord[];
  interceptions?: RouteInterceptionRecord[];
  score: number;
}

export type EndpointMethod = 'DELETE' | 'GET' | 'HEAD' | 'OPTIONS' | 'PATCH' | 'POST' | 'PUT';

export interface EndpointRecord {
  id: string;
  path: string;
  segments: RouteSegment[];
  parameters: RouteParameter[];
  modulePath: string;
  middlewarePaths?: RouteMiddlewareDeclaration[];
  /** Access rule of the folder the endpoint lives in (its route configuration and layouts), enforced before the handler runs. */
  access?: RouteAccessPolicy;
  methods: EndpointMethod[];
  score: number;
}

export type RouteDiagnosticSeverity = 'error' | 'warning';

export interface RouteDiagnostic {
  code: string;
  severity: RouteDiagnosticSeverity;
  message: string;
  filePath: string;
  suggestion?: string;
}

export interface ApplicationGraph {
  version: 1;
  rootDir: string;
  pagesDir: string;
  routes: RouteRecord[];
  endpoints: EndpointRecord[];
  diagnostics: RouteDiagnostic[];
}

export interface VXRouteComponentInstance {
  node: DocumentFragment;
  ctx: Record<string, unknown>;
  mount?(): void;
  dispose(): void;
}

export interface VXRouteComponentModule {
  createComponent?: (
    props?: Readonly<Record<string, unknown>>,
    runtime?: Readonly<Record<string, unknown>>,
    outputs?: Readonly<Record<string, unknown>>,
    content?: Readonly<Record<string, unknown>>,
    parts?: Readonly<Record<string, unknown>>,
    options?: { readonly replaced?: (nodes: readonly Node[]) => void }
  ) => VXRouteComponentInstance;
  setup?: (
    props?: Readonly<Record<string, unknown>>,
    runtime?: Readonly<Record<string, unknown>>,
    outputs?: Readonly<Record<string, unknown>>
  ) => Record<string, unknown>;
  resolveMetadata?: (context?: Readonly<Record<string, unknown>>) => SEOMetadata;
}

export interface RouteLoaderContext {
  location: RouteLocation;
  params: Readonly<Record<string, unknown>>;
  search: Readonly<Record<string, unknown>>;
  parentData: Readonly<Record<string, unknown>>;
  signal: AbortSignal;
  request?: Request;
  locals?: Readonly<Record<string, unknown>>;
  runtime?: object;
}

export interface RouteLoaderModule {
  load?: (context: RouteLoaderContext) => unknown | Promise<unknown>;
}

export interface RouteMiddlewareContext {
  request?: Request;
  location: RouteLocation;
  params: Readonly<Record<string, unknown>>;
  signal: AbortSignal;
  locals?: Readonly<Record<string, unknown>>;
  runtime?: object;
  data?: Readonly<Record<string, unknown>>;
}

export type RouteMiddlewareResult = void | boolean | Response | RouteRedirectResult;
export interface RouteRedirectResult { redirect: string; status?: 301 | 302 | 303 | 307 | 308; replace?: boolean; }
export type RouteMiddleware = (context: RouteMiddlewareContext, next: () => Promise<RouteMiddlewareResult>) => RouteMiddlewareResult | Promise<RouteMiddlewareResult>;
export interface RouteMiddlewareModule { middleware?: RouteMiddleware; default?: RouteMiddleware; }

export interface RuntimeRouteSlotRecord extends RouteSlotRecord {
  loadPage?: () => Promise<VXRouteComponentModule>;
  loadDefault?: () => Promise<VXRouteComponentModule>;
}

export interface RuntimeRouteInterceptionRecord extends RouteInterceptionRecord {
  loadPage: () => Promise<VXRouteComponentModule>;
}

export interface RuntimeRouteRecord extends RouteRecord {
  loadPage?: () => Promise<VXRouteComponentModule>;
  loadLayouts: Array<() => Promise<VXRouteComponentModule>>;
  loadLoaders?: Array<() => Promise<RouteLoaderModule>>;
  loadMiddleware?: Array<() => Promise<RouteMiddlewareModule>>;
  loadLoading?: () => Promise<VXRouteComponentModule>;
  loadError?: () => Promise<VXRouteComponentModule>;
  loadNotFound?: () => Promise<VXRouteComponentModule>;
  loadSlots?: RuntimeRouteSlotRecord[];
  loadInterceptions?: RuntimeRouteInterceptionRecord[];
}

export interface RuntimeEndpointRecord extends EndpointRecord {
  load: () => Promise<Record<string, unknown>>;
  loadMiddleware?: Array<() => Promise<RouteMiddlewareModule>>;
}

export interface VXServerRouteComponentModule {
  __vxComponent?: Readonly<{ id: string; interactive: boolean }>;
  renderComponent?: (
    props: Readonly<Record<string, unknown>>,
    context: unknown,
    content?: Readonly<Record<string, unknown>>
  ) => string | Promise<string>;
  resolveMetadata?: (
    props?: Readonly<Record<string, unknown>>,
    context?: unknown,
    parentScope?: unknown
  ) => SEOMetadata | Promise<SEOMetadata>;
}

export interface RuntimeServerRouteSlotRecord extends RouteSlotRecord {
  loadPage?: () => Promise<VXServerRouteComponentModule>;
  loadDefault?: () => Promise<VXServerRouteComponentModule>;
}

export interface RuntimeServerRouteInterceptionRecord extends RouteInterceptionRecord {
  loadPage: () => Promise<VXServerRouteComponentModule>;
}

export interface RuntimeServerRouteRecord extends RouteRecord {
  loadPage?: () => Promise<VXServerRouteComponentModule>;
  loadLayouts: Array<() => Promise<VXServerRouteComponentModule>>;
  loadLoaders?: Array<() => Promise<RouteLoaderModule>>;
  loadMiddleware?: Array<() => Promise<RouteMiddlewareModule>>;
  loadLoading?: () => Promise<VXServerRouteComponentModule>;
  loadError?: () => Promise<VXServerRouteComponentModule>;
  loadNotFound?: () => Promise<VXServerRouteComponentModule>;
  loadSlots?: RuntimeServerRouteSlotRecord[];
  loadInterceptions?: RuntimeServerRouteInterceptionRecord[];
}

export interface RuntimeServerEndpointRecord extends EndpointRecord {
  load: () => Promise<Record<string, unknown>>;
  loadMiddleware?: Array<() => Promise<RouteMiddlewareModule>>;
}

export interface RouteLocation<TParams extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>> {
  id: string;
  name?: string;
  path: string;
  pathname: string;
  search: URLSearchParams;
  searchValues?: Readonly<Record<string, unknown>>;
  hash: string;
  params: TParams;
  url: URL;
}

export interface NavigationSnapshot {
  key: string;
  scrollX: number;
  scrollY: number;
  focusedId?: string;
  selectionStart?: number;
  selectionEnd?: number;
}

export interface RouteReference<TParams extends Readonly<Record<string, unknown>> = Readonly<Record<string, unknown>>> {
  id: string;
  name: string;
  path: string;
  build(params?: TParams, options?: RouteHrefOptions): string;
}

export interface RouteHrefOptions {
  query?: Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[] | undefined>>;
  hash?: string;
}

export interface RouteCatalog {
  readonly byId: Readonly<Record<string, RouteReference>>;
  readonly byName: Readonly<Record<string, RouteReference>>;
  get(idOrName: string): RouteReference;
}
import type {
  SEOAlternateLanguage,
  SEOMetadata,
  SEOOpenGraphMetadata,
  SEOTwitterMetadata
} from '@vx-foundation/types';
