import type {
  AdapterConfig,
  AdapterName,
  AssetBuildConfig,
  BuildMode,
  BuildTarget,
  ChunkPolicyConfig,
  DependencyOptimizationConfig,
  DocumentLinkDescriptor,
  ServiceWorkerDescriptor,
  FaviconOption,
  LibraryBuildConfig,
  SourceMapPolicy,
  StyleConfig,
  VisualDesignSystem
} from '@vx-foundation/types';
import type { SEOConfig } from '@vx-foundation/types';
import type { ExternalFrameworkDiagnosticHint } from '@vx-foundation/compiler';
import type { AssetManifest, ResourceHintManifest } from '../assets/types.js';
import type { ServiceWorkerPrecacheManifest } from '../service-workers.js';
import type { ServiceWorkerRuntimeCacheManifest } from '../runtime-cache.js';
import type { ServiceWorkerOfflineManifest } from '../offline.js';
import type { ServiceWorkerUpdateManifest } from '../updates.js';
import type { ServiceWorkerSecurityManifest } from '../pwa-security.js';
import type { PWADeploymentManifest } from '../pwa-deployment.js';

export interface BuildOptions {
  root: string;
  outDir?: string;
  adapter?: AdapterName | AdapterConfig;
  srcDir?: string;
  mode?: BuildMode;
  targets?: readonly BuildTarget[];
  sourceMaps?: SourceMapPolicy;
  incremental?: boolean;
  deterministic?: boolean;
  reproducible?: boolean;
  bundleAnalysis?: boolean;
  chunkPolicy?: ChunkPolicyConfig;
  dependencyOptimization?: DependencyOptimizationConfig;
  assets?: AssetBuildConfig;
  library?: LibraryBuildConfig;
  styles?: StyleConfig;
  favicon?: FaviconOption;
  designSystem?: VisualDesignSystem;
  viewTransformers?: readonly string[];
  routeMiddlewares?: readonly string[];
  seo?: SEOConfig;
  /** Internal typed document links registered by integrations. */
  documentLinks?: readonly DocumentLinkDescriptor[];
  /** Internal typed service-worker registration registered by integrations. */
  serviceWorkers?: readonly ServiceWorkerDescriptor[];
  /** Host-supplied product hints used only to enrich external-framework diagnostics. */
  externalFrameworkDiagnosticHints?: readonly ExternalFrameworkDiagnosticHint[];
}

export type LibraryBuildOptions = LibraryBuildConfig;

export interface NormalizedBuildOptions {
  root: string;
  outDir: string;
  srcDir: string;
  pagesDir: string;
  publicDir: string;
  adapter: AdapterConfig;
  mode: BuildMode;
  targets: readonly BuildTarget[];
  sourceMaps: SourceMapPolicy;
  incremental: boolean;
  deterministic: boolean;
  reproducible: boolean;
  bundleAnalysis: boolean;
  chunkPolicy: Required<ChunkPolicyConfig>;
  dependencyOptimization: Required<DependencyOptimizationConfig>;
  assets: Required<AssetBuildConfig>;
  library?: LibraryBuildConfig;
  styles: Required<StyleConfig>;
  favicon?: FaviconOption;
  designSystem?: VisualDesignSystem;
  viewTransformers: readonly string[];
  routeMiddlewares: readonly string[];
  seo: SEOConfig;
  documentLinks: readonly DocumentLinkDescriptor[];
  serviceWorkers: readonly ServiceWorkerDescriptor[];
  externalFrameworkDiagnosticHints: readonly ExternalFrameworkDiagnosticHint[];
}

export interface BuildArtifact {
  path: string;
  bytes: number;
  gzipBytes: number;
  brotliBytes: number;
  hash: string;
  kind: 'entry' | 'chunk' | 'asset' | 'manifest' | 'adapter';
  target: BuildTarget | 'deployment';
}

export interface BundleAnalysis {
  version: 1;
  totals: Readonly<Record<string, { bytes: number; gzipBytes: number; brotliBytes: number; files: number }>>;
  artifacts: readonly BuildArtifact[];
  violations: readonly string[];
}

export interface BuildTimings {
  totalMs: number;
  sourceFingerprintMs?: number;
  routeDiscoveryMs?: number;
  bundlerMs?: number;
  manifestMs?: number;
  assetsMs?: number;
  deploymentMs?: number;
  routes?: number;
}

export interface BuildMetadata {
  version: 1;
  mode: BuildMode;
  adapter: string;
  targets: readonly BuildTarget[];
  sourceFingerprint: string;
  artifactFingerprint: string;
  deterministic: boolean;
  reproducible: boolean;
  timings?: BuildTimings;
}

export interface BuildResult {
  outDir: string;
  adapter: string;
  targets: readonly BuildTarget[];
  routeManifest?: string;
  capabilities?: string;
  serverEntry?: string;
  edgeEntry?: string;
  clientEntry?: string;
  assetManifest?: string;
  resourceHints?: string;
  iconManifest?: string;
  documentLinkManifest?: string;
  serviceWorkerScript?: string;
  serviceWorkerManifest?: string;
  serviceWorkerEffectiveRevision?: string;
  precacheManifest?: string;
  runtimeCacheManifest?: string;
  offlineManifest?: string;
  updatesManifest?: string;
  pwaSecurityManifest?: string;
  pwaDeploymentManifest?: string;
  analysis?: string;
  metadata: string;
  reused: boolean;
  timings?: BuildTimings;
  assets?: AssetManifest;
  hints?: ResourceHintManifest;
  precache?: ServiceWorkerPrecacheManifest;
  runtimeCache?: ServiceWorkerRuntimeCacheManifest;
  offline?: ServiceWorkerOfflineManifest;
  updates?: ServiceWorkerUpdateManifest;
  pwaSecurity?: ServiceWorkerSecurityManifest;
  pwaDeployment?: PWADeploymentManifest;
}
