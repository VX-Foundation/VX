import type { VisualDesignSystem } from './view.js';
import type { SEOConfig } from './seo.js';
import type { DesignComponentMappingIR, DesignSystemIR } from './design-system-ir.js';

// Config and Integrations
export type OfficialAdapterName =
  | 'node'
  | 'node-standalone'
  | 'docker'
  | 'static'
  | 'cloudflare-workers'
  | 'cloudflare-pages'
  | 'vercel'
  | 'netlify'
  | 'aws-lambda'
  | 'serverless'
  | 'generic-serverless'
  | 'bun'
  | 'deno'
  | 'edge'
  | 'edge-runtime';
export type AdapterName = OfficialAdapterName | (string & {});
export interface AdapterConfig {
  name: AdapterName;
  options?: Readonly<Record<string, unknown>>;
}
export type BuildMode = 'development' | 'production';
export type BuildTarget = 'browser' | 'server' | 'edge' | 'static' | 'library';
export type SourceMapPolicy = false | 'hidden' | 'linked' | 'inline';
export interface ChunkPolicyConfig {
  maxInitialBytes?: number;
  maxAsyncBytes?: number;
  maxChunkBytes?: number;
  maxChunkCount?: number;
  minimumSharedBytes?: number;
  enforce?: boolean;
}
export interface DependencyOptimizationConfig {
  enabled?: boolean;
  include?: readonly string[];
  exclude?: readonly string[];
  force?: boolean;
}
export interface ResponsiveImageBuildConfig {
  source: string;
  widths: readonly number[];
  formats?: readonly ('avif' | 'webp' | 'png' | 'jpeg')[];
  quality?: number;
}
export interface AssetBuildConfig {
  publicDir?: string;
  publicAssetMode?: 'preserve' | 'hashed' | 'both';
  inlineLimitBytes?: number;
  integrity?: 'sha256' | 'sha384' | 'sha512' | false;
  preload?: boolean;
  prefetch?: boolean;
  optimize?: boolean;
  responsiveImages?: readonly ResponsiveImageBuildConfig[];
}
export interface LibraryBuildConfig {
  entry?: string | readonly string[];
  name?: string;
  formats?: readonly ('es' | 'cjs')[];
  fileName?: string;
  external?: readonly string[];
}
export interface BuildConfig {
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
}

export interface IntegrationRef {
  name: string;
  options?: Record<string, unknown>;
}

/** Safe document-level link registered by an integration. Arbitrary head HTML is intentionally unsupported. */
export interface DocumentLinkDescriptor {
  rel: 'manifest';
  href: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

/** Declarative P3 precache policy. The bundler resolves this policy against the final browser Asset Manifest. */
export interface ServiceWorkerPrecacheDescriptor {
  strategy: 'critical';
  additionalAssets: readonly string[];
  maxEntries: number;
  maxBytes: number;
  maxAssetBytes: number;
}

export type ServiceWorkerRuntimeCacheStrategy = 'network-only' | 'cache-only' | 'cache-first' | 'network-first' | 'stale-while-revalidate';
export type ServiceWorkerRuntimeCacheResource = 'image' | 'font' | 'style' | 'script' | 'media';

/** Declarative P4 runtime-cache rule. Navigation and generic fetch/API traffic are intentionally excluded. */
export interface ServiceWorkerRuntimeCacheRuleDescriptor {
  resource: ServiceWorkerRuntimeCacheResource;
  strategy: ServiceWorkerRuntimeCacheStrategy;
  maxEntries: number;
  maxBytes: number;
  maxResponseBytes: number;
  maxAgeSeconds: number;
  networkTimeoutMs?: number;
}

export interface ServiceWorkerRuntimeCacheDescriptor {
  rules: readonly ServiceWorkerRuntimeCacheRuleDescriptor[];
}

export interface ServiceWorkerOfflineDocumentCacheDescriptor {
  maxEntries: number;
  maxBytes: number;
  maxDocumentBytes: number;
  maxAgeSeconds: number;
}

/** Declarative P5 offline-navigation policy. The bundler validates fallback ownership against the VX route graph. */
export interface ServiceWorkerOfflineDescriptor {
  fallback: string;
  strategy: 'network-first';
  networkTimeoutMs: number;
  documents: false | ServiceWorkerOfflineDocumentCacheDescriptor;
}

/** P6 update lifecycle policy. Activation remains revision-gated and cache cleanup is coordinated across clients. */
export interface ServiceWorkerUpdateDescriptor {
  strategy: 'prompt' | 'on-reload' | 'automatic-safe' | 'manual';
  coordinationTimeoutMs: number;
}

/** P8 Push API capability. VX intentionally permits only user-visible subscriptions. */
export interface ServiceWorkerPushDescriptor {
  mode: 'user-visible';
}

/** P8 persistent notification capability and bounded push-envelope parser. */
export interface ServiceWorkerNotificationsDescriptor {
  maxPushPayloadBytes: number;
}

/** P9 one-shot/periodic background capability gate. Runtime support is always feature-detected. */
export interface ServiceWorkerBackgroundCapabilityDescriptor {
  fallback: 'foreground';
}

/** P9 background capabilities are opt-in and never imply universal availability. */
export interface ServiceWorkerBackgroundDescriptor {
  sync?: ServiceWorkerBackgroundCapabilityDescriptor;
  periodicSync?: ServiceWorkerBackgroundCapabilityDescriptor;
}

/** Strict service-worker registration descriptor owned by the VX build/runtime. */
export interface ServiceWorkerDescriptor {
  src: string;
  scope: string;
  type: 'classic';
  updateViaCache: 'none' | 'imports' | 'all';
  revision: string;
  precache?: ServiceWorkerPrecacheDescriptor;
  runtimeCache?: ServiceWorkerRuntimeCacheDescriptor;
  offline?: ServiceWorkerOfflineDescriptor;
  updates?: ServiceWorkerUpdateDescriptor;
  push?: ServiceWorkerPushDescriptor;
  notifications?: ServiceWorkerNotificationsDescriptor;
  background?: ServiceWorkerBackgroundDescriptor;
}

export type PluginExecutionMode = 'sandboxed' | 'trusted';
export type PluginSourceKind = 'package' | 'workspace' | 'local';

/** Explicit project grant for one plugin identity. Grants are deny-by-default and exact. */
export interface PluginApprovalConfig {
  /** Exact approved plugin version. */
  version?: string;
  /** Exact approved source integrity. */
  integrity?: string;
  /** Approved execution class. */
  execution?: PluginExecutionMode;
}

export interface PluginGrantConfig {
  capabilities: readonly PluginCapability[];
  permissions?: readonly PluginPermission[];
  execution?: PluginExecutionMode;
  /** Project-relative file or directory rules (`path` or `path/**`) available to read-project. */
  projectRead?: readonly string[];
  /** Build-output-relative file or directory rules (`path` or `path/**`) available to write-output. */
  outputWrite?: readonly string[];
  /** Optional exact source-integrity pin. */
  integrity?: string;
  /** Optional required detached-manifest signer identity. */
  signer?: string;
  /** Required for local/workspace plugins; binds the grant to one source specifier. */
  source?: string;
}

export interface PluginPolicyConfig {
  /** Every executable integration must have an exact grant. */
  grants?: Readonly<Record<string, PluginGrantConfig>>;
  /** Optional organization-wide ceiling applied after the per-plugin grant. */
  allowedCapabilities?: readonly PluginCapability[];
  /** Optional organization-wide permission ceiling applied after the per-plugin grant. */
  allowedPermissions?: readonly PluginPermission[];
  publicKeys?: Readonly<Record<string, string>>;
  requireSignatures?: boolean;
  /** Optional signer ceiling. A valid signature from any other signer remains denied. */
  allowedSigners?: readonly string[];
  /** Optional exact plugin identity allowlist. */
  allowedPlugins?: readonly string[];
  /** Explicit plugin identities denied even when otherwise allowed. */
  deniedPlugins?: readonly string[];
  /** Trusted/in-process execution can be disabled organization-wide. */
  allowTrustedPlugins?: boolean;
  /** Require an integrity pin in every exact project grant. */
  requireIntegrityPins?: boolean;
  /** Require organization approvals for trusted or all plugins. */
  approvalMode?: 'trusted' | 'all';
  /** Signed organization approvals projected into the effective plugin policy. */
  approvals?: Readonly<Record<string, PluginApprovalConfig>>;
  /** Project-relative plugin modules are blocked unless explicitly enabled. */
  allowLocalPlugins?: boolean;
  /** Workspace-linked plugin packages are local code and require a separate explicit opt-in. */
  allowWorkspacePlugins?: boolean;
  defaultTimeoutMs?: number;
  maxDiagnostics?: number;
  maxEmittedBytes?: number;
  maxOperationsPerCall?: number;
  maxIpcBytes?: number;
}

export interface ServerConfig {
  port?: number;
  strictPort?: boolean;
  host?: string | boolean;
  https?: boolean;
}

/** Foundation VX emits CSS as static build assets. */
export type StyleMode = 'static';

export interface StyleConfig {
  mode?: StyleMode;
  files?: readonly string[];
}

/** Favicon source paths are relative to the configured public directory. */
export interface FaviconConfig {
  /** Primary favicon. Omit to discover favicon.svg/favicon.png/favicon.ico automatically. */
  source?: string;
  /** Optional compatibility fallback. Omit to auto-use favicon.ico when present. */
  fallback?: string | false;
  /** Optional home-screen icon. Omit to auto-use apple-touch-icon.png when present. */
  appleTouchIcon?: string | false;
}

/** false disables favicon discovery; a string selects one explicit public asset. */
export type FaviconOption = false | string | FaviconConfig;

export type DesignSystemProviderConfigFormat = 'vx-ir' | 'dtcg' | 'tokens-studio' | 'figma-variables' | 'style-dictionary';
export type DesignSystemSourceKind = 'inline' | 'file' | 'remote' | 'plugin';

export type DesignSystemRemoteCredentialConfig =
  | Readonly<{ type: 'bearer'; env: string }>
  | Readonly<{ type: 'header'; env: string; header: string }>;

export type DesignSystemRemoteSourceConfig =
  | Readonly<{ kind: 'https'; url: string; credential?: DesignSystemRemoteCredentialConfig }>
  | Readonly<{ kind: 'figma'; fileKey: string; credentialEnv: string; authentication?: 'figma-token' | 'bearer'; host?: 'api.figma.com' | 'api.figma-gov.com' }>;

export type DesignSystemContrastLevel = 'aa-large' | 'aa' | 'aaa';

/** Build-time contrast requirement between two resolved color tokens. */
export interface DesignSystemContrastCheckConfig {
  foreground: string;
  background: string;
  /** WCAG-style preset. Defaults to `aa` (4.5:1). */
  level?: DesignSystemContrastLevel;
  /** Explicit ratio from 1 through 21. Mutually exclusive with `level`. */
  minimumRatio?: number;
}

export interface DesignSystemRemoteSecurityConfig {
  /** Remote acquisition is disabled unless explicitly enabled. */
  enabled?: boolean;
  /** Exact DNS host allowlist. Wildcards are intentionally unsupported. */
  allowedHosts?: readonly string[];
  /** Exact DNS hosts denied even if project policy would otherwise allow them. */
  deniedHosts?: readonly string[];
  /** Permit loopback/private/link-local destinations. Defaults to false. Intended only for controlled internal infrastructure. */
  allowPrivateNetwork?: boolean;
  /** Total response body limit. Defaults to 4 MiB, hard-capped at 16 MiB. */
  maxBytes?: number;
  /** End-to-end request timeout. Defaults to 10 seconds, hard-capped at 30 seconds. */
  timeoutMs?: number;
  /** Enable the raw-response cache used for conditional requests/offline builds. Defaults to true. */
  cache?: boolean;
  /** Never access the network; require a cached response whose bytes still pass the supply-chain lock. */
  offline?: boolean;
}

export interface DesignSystemSecurityConfig {
  /** Project-relative lockfile path. Defaults to vx.design.lock.json. */
  lockfile?: string;
  /** Require a lockfile entry for the active design system. */
  requireLockfile?: boolean;
  /** Reject any source/revision drift from the lockfile. */
  frozenLockfile?: boolean;
  /** Require a valid Ed25519 attestation signed by a configured trust root. */
  requireSignatures?: boolean;
  /** Require provider-backed signing so private-key files cannot be used to mint a design-system lock. */
  managedSigningRequired?: boolean;
  /** Require every declared design-system asset to carry SRI metadata and match the referenced bytes. */
  requireAssetIntegrity?: boolean;
  /** PEM/SPKI public keys indexed by stable signer identity. */
  publicKeys?: Readonly<Record<string, string>>;
  /** Optional organization-wide signer allowlist. */
  allowedSigners?: readonly string[];
  /** Optional source-kind allowlist. Inline/file/remote/plugin are distinct trust boundaries. */
  allowedSourceKinds?: readonly DesignSystemSourceKind[];
  /** Explicit source kinds denied even when otherwise allowed. */
  deniedSourceKinds?: readonly DesignSystemSourceKind[];
  /** Optional provider-format allowlist. */
  allowedFormats?: readonly DesignSystemProviderConfigFormat[];
  /** Explicit provider formats denied even when otherwise allowed. */
  deniedFormats?: readonly DesignSystemProviderConfigFormat[];
  /** Optional exact design-system identity allowlist. */
  allowedDesignSystems?: readonly string[];
  /** Explicit design-system identities denied even when otherwise allowed. */
  deniedDesignSystems?: readonly string[];
  /** Require a signed organization approval for all or only remote design systems. */
  approvalMode?: 'all' | 'remote';
  /** Signed organization approvals projected into the effective design-system policy. */
  approvals?: Readonly<Record<string, Readonly<{ version?: string; revision?: string; sourceIntegrity?: string }>>>;
  /** Content-addressed import cache. Verification still runs against the real source bytes. Defaults to true when security policy is configured. */
  cacheImports?: boolean;
  /** Controlled remote-acquisition policy. Remote network access remains disabled when omitted. */
  remote?: DesignSystemRemoteSecurityConfig;
}

interface DesignSystemProviderBaseConfig {
  format: DesignSystemProviderConfigFormat;
  name: string;
  version: string;
  /** Tokens Studio format. `auto` refuses mixed legacy/DTCG documents. */
  tokensStudioFormat?: 'auto' | 'legacy' | 'dtcg';
  /** Figma Variables collection id or exact collection name. */
  collection?: string;
  includeCollectionPrefix?: boolean;
  mappings?: readonly DesignComponentMappingIR[];
  /** Optional build-time contrast checks evaluated after token resolution. */
  contrast?: readonly DesignSystemContrastCheckConfig[];
}

export type DesignSystemProviderConfig = DesignSystemProviderBaseConfig & (
  | Readonly<{ path: string; remote?: never; /** Development-only file watch. Defaults to true for vx dev. */ watch?: boolean }>
  | Readonly<{ remote: DesignSystemRemoteSourceConfig; path?: never; watch?: never }>
);


export interface OrganizationPolicyReferenceConfig {
  /** Signed organization policy JSON. Project-relative unless externally forced by VX_ORGANIZATION_POLICY_FILE. */
  policyFile?: string;
  /** Public trust-store JSON used to verify the organization policy signature. */
  trustStoreFile?: string;
  /** Fail configuration when no organization policy can be loaded. External CI enforcement can force this on. */
  required?: boolean;
}

export interface VXConfig {
  root: string;
  srcDir: string;
  outDir: string;
  /** Canonical production origin. Core maps it to seo.siteUrl when that field is not explicitly configured. */
  site?: string;
  styles?: StyleConfig | readonly string[];
  /** Convention-first favicon handling backed by assets in public/. */
  favicon?: FaviconOption;
  designSystem?: VisualDesignSystem;
  designSystemProvider?: DesignSystemProviderConfig;
  designSystemSecurity?: DesignSystemSecurityConfig;
  organizationPolicy?: OrganizationPolicyReferenceConfig;
  server?: ServerConfig;
  adapter: AdapterName | AdapterConfig;
  integrations: IntegrationRef[];
  build?: BuildConfig;
  plugins?: PluginPolicyConfig;
  /** Search/document metadata defaults. `false` disables indexing but never suppresses page `<title>` metadata. */
  seo?: SEOConfig | false;
  experimental?: Record<string, boolean>;
}

export interface AdapterRegistration {
  name: string;
  module: string;
}

export type PluginManifestVersion = 1;
export type PluginApiVersion = '1';
export type PluginCapability = 'config' | 'view-transform' | 'route-middleware' | 'build' | 'emit-file' | 'adapter' | 'design-system-provider' | 'document-metadata' | 'service-worker';
export type PluginPermission = 'read-project' | 'write-output';
export type PluginHookName = 'configResolved' | 'devServerStart' | 'buildStart' | 'buildEnd' | 'close';

export interface PluginManifest {
  manifestVersion: PluginManifestVersion;
  name: string;
  version: string;
  apiVersion: PluginApiVersion;
  /** VX framework versions this plugin is compatible with. Uses the restricted VX semver-range grammar. */
  framework: string;
  /** Other explicitly configured VX plugins required before this plugin can activate. */
  requires?: Readonly<Record<string, string>>;
  capabilities: readonly PluginCapability[];
  permissions: readonly PluginPermission[];
  deterministic: boolean;
  timeoutMs?: number;
  cacheVersion?: string;
  integrity?: string;
  signatureAlgorithm?: 'ed25519';
  signature?: string;
  signer?: string;
}

export interface PluginDiagnostic {
  plugin: string;
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestion?: string;
}

export interface PluginHookContext {
  root: string;
  outDir?: string;
  mode?: BuildMode;
  targets?: readonly BuildTarget[];
  adapter?: string;
  signal: AbortSignal;
  metadata: Readonly<Record<string, unknown>>;
}

export type PluginHook = (context: PluginHookContext) => void | Promise<void>;

/** A project-relative or package module plus optional named export (`module#export`). */
export type PluginOperationIdentifier = string;

export interface IntegrationContext {
  root: string;
  addRouteMiddleware(identifier: PluginOperationIdentifier): void;
  transformView(identifier: PluginOperationIdentifier): void;
  registerAdapter(adapter: AdapterRegistration): void;
  registerHook(name: PluginHookName, hook: PluginHook): void;
  addDiagnostic(diagnostic: Omit<PluginDiagnostic, 'plugin'>): void;
  emitFile(relativePath: string, content: string | Uint8Array): void;
  registerDocumentLink(link: DocumentLinkDescriptor): void;
  registerServiceWorker(worker: ServiceWorkerDescriptor): void;
  publishDesignSystem(system: DesignSystemIR, mappings?: readonly DesignComponentMappingIR[]): void;
  readProjectFile(relativePath: string): Promise<string>;
  cache<T>(key: string, factory: () => T | Promise<T>): Promise<T>;
}

export interface Integration {
  name: string;
  manifest?: PluginManifest;
  setup(context: IntegrationContext): void | Promise<void>;
  dispose?(): void | Promise<void>;
}
