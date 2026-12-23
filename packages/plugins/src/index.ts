export { PluginHost, canonicalPluginManifest } from './host.js';
export type { PluginExecutionContext, PluginHostPolicy, PluginHostRuntimeOptions, PluginSecurityRecord } from './host.js';
export type { PluginCacheMode } from './cache-mode.js';
export { default as sitemap } from './sitemap/index.js';
export type { SitemapOptions } from './sitemap/index.js';
export { loadIsolatedIntegration } from './sandbox.js';
export type { IsolatedPluginOptions } from './sandbox.js';
export { signPluginManifest } from './signing.js';
export { snapshotPluginSource } from './source-integrity.js';
export type { PluginSourceSnapshot } from './source-integrity.js';

export { KNOWN_PLUGIN_CAPABILITIES, KNOWN_PLUGIN_PERMISSIONS, PRIVILEGED_PLUGIN_CAPABILITIES, validatePluginManifest } from './policy.js';

export { PluginKernel } from './kernel.js';
export type { PluginKernelOptions, PluginKernelRecord, PluginKernelSnapshot, PluginKernelState } from './kernel.js';
export { discoverPluginCandidates, officialPluginCatalog } from './registry.js';
export type { PluginCandidate, PluginCandidateAvailability, PluginCandidateOrigin, PluginDiscoveryOptions } from './registry.js';
export { satisfiesPluginVersion, validatePluginVersionRange } from './version-range.js';
