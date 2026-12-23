import type { RouteParameter, RouteSegment } from '@vx-foundation/router';

export type DevtoolsCategory =
  | 'component' | 'state' | 'derive' | 'effect' | 'query' | 'action' | 'cache'
  | 'route' | 'hydration' | 'island' | 'boundary' | 'seo' | 'visual' | 'accessibility'
  | 'source' | 'bundle' | 'diagnostic' | 'build'
  | 'performance' | 'memory' | 'hmr' | 'server-payload' | 'render-fabric' | 'pwa' | 'external-framework';

export type DevtoolsEntityCategory = Exclude<
  DevtoolsCategory,
  'performance' | 'memory' | 'hmr' | 'server-payload' | 'render-fabric' | 'pwa' | 'external-framework' | 'diagnostic' | 'build'
>;

export interface DevtoolsEntity {
  id: string;
  category: DevtoolsEntityCategory;
  name: string;
  parentId?: string;
  componentId?: string;
  status?: string;
  value?: unknown;
  metadata?: Readonly<Record<string, unknown>>;
  createdAt: number;
  updatedAt: number;
}

export interface DevtoolsMetric {
  id: string;
  category: 'performance' | 'memory';
  name: string;
  value: number;
  unit: 'ms' | 'bytes' | 'count' | 'percent';
  timestamp: number;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface DevtoolsEvent {
  sequence: number;
  timestamp: number;
  category: DevtoolsCategory;
  type: 'register' | 'update' | 'remove' | 'measure' | 'error' | 'snapshot';
  id?: string;
  payload?: unknown;
}

export interface DevtoolsSnapshot {
  protocolVersion: 1;
  applicationId: string;
  sequence: number;
  entities: readonly DevtoolsEntity[];
  metrics: readonly DevtoolsMetric[];
  hmr: readonly DevtoolsEvent[];
  diagnostics: readonly DevtoolsEvent[];
  build: readonly DevtoolsEvent[];
  serverPayloads: readonly DevtoolsEvent[];
  renderFabric: readonly DevtoolsEvent[];
  pwa: readonly DevtoolsEvent[];
  externalFramework: readonly DevtoolsEvent[];
}

export interface DevtoolsSourcePoint {
  line: number;
  column: number;
  offset?: number;
}

export interface DevtoolsSourceLocation {
  file: string;
  start: DevtoolsSourcePoint;
  end: DevtoolsSourcePoint;
}

export interface DevtoolsViewSource {
  id: string;
  kind: 'widget' | 'text' | 'if' | 'when' | 'collection';
  source: DevtoolsSourceLocation;
  generated?: Readonly<{ startLine: number; endLine: number }>;
}

export interface DevtoolsComponentManifest {
  id: string;
  name: string;
  file: string;
  kind: 'component' | 'headless' | 'visual' | 'interop';
  interactive: boolean;
  sourceBytes: number;
  cssBytes: number;
  dependencies: readonly string[];
  queries: readonly Readonly<{ name: string; tags: readonly string[] }> [];
  cache?: Readonly<{
    strategy: string;
    scope: string;
    delivery?: string;
    freshTimeMs: number;
    staleTimeMs: number;
    staleIfErrorTimeMs: number;
    tags: readonly string[];
  }>;
  sources: readonly DevtoolsViewSource[];
  external?: Readonly<{ framework: string; owner: 'external-adapter' | 'native-toolchain' }>;
}

export interface DevtoolsRouteManifest {
  id: string;
  name?: string;
  path: string;
  segments?: readonly RouteSegment[];
  parameters?: readonly RouteParameter[];
  policy?: { navigation?: { caseSensitive?: boolean } };
  page?: string;
  layouts: readonly string[];
  loading?: string;
  error?: string;
  notFound?: string;
  render: string;
  hydration: string;
  streaming: string;
  preload: string;
  generation: string;
  revalidateSeconds?: number;
  slots?: readonly Readonly<{
    name: string;
    page?: string;
    defaultPage?: string;
    layoutIndex: number;
  }>[];
  interceptions?: readonly Readonly<{
    convention: string;
    targetPath: string;
    page: string;
    slotName?: string;
    layoutIndex: number;
  }>[];
  cache?: Readonly<{ strategy: string; scope: string; tags: readonly string[]; vary: readonly string[] }>;
  queries: readonly Readonly<{ name: string; side: string; module: string }>[];
  actions: readonly Readonly<{ name: string; side: string; module: string }>[];
  metadata: Readonly<Record<string, unknown>>;
}

export interface DevtoolsApplicationManifest {
  version: 1;
  generatedAt: number;
  applicationId: string;
  edgeMiddleware?: Readonly<{
    configured: boolean;
    file?: string;
  }>;
  externalFramework?: Readonly<{
    mode: 'none' | 'active';
    adapterId?: string;
    integrationVersion?: string;
    adapterAbiVersion?: number;
    extensions?: readonly string[];
  }>;
  components: readonly DevtoolsComponentManifest[];
  routes: readonly DevtoolsRouteManifest[];
}

export interface DevtoolsTransport {
  send(event: DevtoolsEvent): void;
  subscribe(listener: (event: DevtoolsEvent) => void): () => void;
}
