/**
 * Immutable cross-module information consumed by code generation. Generated
 * imports come only from the previously validated component project graph.
 */
import type { ComponentContract, ComponentModuleKind, ExternalComponentDescriptor, HeadlessExportContract } from '@vx-foundation/types';

export interface ComponentCodegenImport {
  local: string;
  imported: 'default' | string;
  moduleId: string;
  specifier: string;
  moduleKind: ComponentModuleKind;
  contract: ComponentContract;
  exported?: HeadlessExportContract;
  external?: ExternalComponentDescriptor;
}

export interface ComponentCodegenContext {
  contract: ComponentContract;
  moduleKind: ComponentModuleKind;
  imports: ComponentCodegenImport[];
  /** Server-only module imports, emitted in the server build and nowhere else. */
  serverModules?: readonly { readonly specifier: string; readonly defaultImport?: string; readonly bindings: readonly { readonly local: string; readonly imported: string }[] }[];
  /** Dev server only: the component reports its local state so a hot update can keep it. */
  hot?: boolean;
  /** Transitive source revision used to isolate persistent render-fragment cache entries across deployments. */
  revision?: string;
}
