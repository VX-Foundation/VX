import type { BuildTarget } from '@vx-foundation/types';

export interface DeploymentContext {
  outDir: string;
  clientDir: string;
  serverEntry?: string;
  edgeEntry?: string;
  clientEntry: string;
  options: Readonly<Record<string, unknown>>;
}

export interface DeploymentResult {
  name: string;
  primaryEntry?: string;
  files: readonly string[];
}

export type AdapterBackgroundTaskCapability = 'none' | 'process' | 'wait-until';

export interface AdapterCacheCapabilities {
  /** Process-local VX cache can be used in this runtime. */
  processLocal?: boolean;
  /** Adapter itself provisions a cross-instance cache backend. */
  sharedBackend?: boolean;
  /** Provisioned shared backend exposes compare-and-set style regeneration leases. */
  atomicLeases?: boolean;
  /** Provisioned/default shared cache has read-after-write / transaction semantics required by Render Fabric. */
  strongConsistency?: boolean;
  /** Provisioned/default cache supports tag indexes and invalidation. */
  tagInvalidation?: boolean;
}

export interface AdapterCapabilities {
  name: string;
  targets: readonly BuildTarget[];
  runtime: 'node' | 'edge' | 'static' | 'bun' | 'deno';
  streaming: boolean;
  incrementalStaticRegeneration: boolean;
  backgroundTasks?: AdapterBackgroundTaskCapability;
  cache?: AdapterCacheCapabilities;
}

export interface ResolvedAdapterCapabilities extends Omit<AdapterCapabilities, 'backgroundTasks' | 'cache'> {
  backgroundTasks: AdapterBackgroundTaskCapability;
  cache: Readonly<Required<AdapterCacheCapabilities>>;
}

export interface AdapterCapabilityRequirements {
  streaming: boolean;
  incrementalStaticRegeneration: boolean;
  backgroundTasks: boolean;
  statefulRenderCache: boolean;
  sharedCache: boolean;
  atomicLeases: boolean;
  strongConsistency: boolean;
  tagInvalidation: boolean;
}

export interface ExternalSharedCacheCapabilities {
  provider?: string;
  strongConsistency: boolean;
  atomicLeases: boolean;
  tagInvalidation: boolean;
}


export type AdapterCapabilityDecisionStatus = 'satisfied' | 'unsatisfied' | 'not-required' | 'warning';
export type AdapterCapabilityDecisionSource = 'adapter' | 'external-cache' | 'configuration' | 'runtime';

export interface AdapterCapabilityDecision {
  readonly capability: keyof AdapterCapabilityRequirements;
  readonly required: boolean;
  readonly available: boolean;
  readonly status: AdapterCapabilityDecisionStatus;
  readonly source: AdapterCapabilityDecisionSource;
  readonly routes: readonly string[];
  readonly detail: string;
}

export interface AdapterCapabilityDiagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface AdapterCapabilityReport {
  version: 1;
  adapter: ResolvedAdapterCapabilities;
  requirements: Readonly<AdapterCapabilityRequirements>;
  /** Machine-readable explanation of why each deployment capability passed or failed. */
  decisions: readonly AdapterCapabilityDecision[];
  diagnostics: readonly AdapterCapabilityDiagnostic[];
}

export interface DeploymentAdapter extends AdapterCapabilities {
  deploy(context: DeploymentContext): Promise<DeploymentResult> | DeploymentResult;
}
