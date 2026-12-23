import type { DesignComponentMappingIR, DesignSystemChange, DesignSystemIR } from '@vx-foundation/types';

export type DesignSystemProviderFormat = 'vx-ir' | 'dtcg' | 'tokens-studio-legacy' | 'tokens-studio-dtcg' | 'figma-variables' | 'style-dictionary';

export interface DesignSystemProviderMetadata {
  id: string;
  format: DesignSystemProviderFormat;
  source?: string;
  deterministic: true;
  pipelineVersion: 1;
}

export interface DesignSystemProviderResult {
  metadata: Readonly<DesignSystemProviderMetadata>;
  system: Readonly<DesignSystemIR>;
  mappings: readonly Readonly<DesignComponentMappingIR>[];
  revision: string;
  warnings: readonly string[];
}

export interface DesignSystemProviderUpdate {
  previous?: DesignSystemProviderResult;
  current: DesignSystemProviderResult;
  changes: readonly DesignSystemChange[];
}

export interface DesignSystemImportOptions {
  name: string;
  version: string;
  source?: string;
  mappings?: readonly DesignComponentMappingIR[];
}

export interface DesignSystemProviderSessionOptions {
  onUpdate(update: DesignSystemProviderUpdate): void | Promise<void>;
  onError?(error: Error): void | Promise<void>;
}
