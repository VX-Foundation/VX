/**
 * Target-neutral contracts for resolved VX component projects.
 * These types intentionally exclude filesystem and runtime objects so analysis,
 * tooling, bundlers, and alternate backends can share the same graph safely.
 */
import type {
  ContentCardinality,
  Diagnostic,
  ExecutionSide,
  ProgramNode,
  SourceSpan,
  StoreLifetime,
  ViewSourceMapEntry,
  VisualPartKind,
  VisualRoleDeclarationNode
} from './index.js';
import type { RenderDependencyManifest, RenderManifestFragment } from './render-ir.js';

export type ComponentModuleKind = 'component' | 'headless' | 'visual' | 'interop';
export type ExternalFrameworkId = string;
/** @deprecated Use ExternalFrameworkId. Kept as a source-compatible neutral alias during the migration. */
export type ExternalFramework = ExternalFrameworkId;
export type ExternalIslandStrategy = 'load' | 'lazy' | 'idle' | 'visible' | 'interaction' | 'none';

export interface ExternalComponentDescriptor {
  id: string;
  framework: ExternalFrameworkId;
  source: string;
  resolvedPath: string;
  exportName: 'default';
}

export interface ComponentGenericContract {
  name: string;
  constraint?: string;
  span: SourceSpan;
}

export interface ComponentPropContract {
  name: string;
  type: string;
  required: boolean;
  defaultExpression?: string;
  side: ExecutionSide;
  model?: boolean;
  modelOutput?: string;
  span: SourceSpan;
}

export interface ComponentOutputContract {
  name: string;
  type: string;
  span: SourceSpan;
}

export interface ComponentContentContract {
  name: string;
  cardinality: ContentCardinality;
  span: SourceSpan;
}

export interface ComponentVisualPartContract {
  name: string;
  partType: VisualPartKind;
  span: SourceSpan;
}

export interface HeadlessExportContract {
  name: string;
  kind: 'const' | 'derive' | 'query' | 'action' | 'store' | 'schema' | 'form';
  type?: string;
  lifetime?: StoreLifetime;
  reactive: boolean;
  side: ExecutionSide;
  span: SourceSpan;
}

export interface VisualRoleExport {
  name: string;
  declaration: VisualRoleDeclarationNode;
  span: SourceSpan;
}

export interface ComponentForwardingContract {
  attributes: boolean;
  events: boolean;
  class: boolean;
  style: boolean;
}

export interface ComponentContract {
  id: string;
  name: string;
  filePath: string;
  kind: ComponentModuleKind;
  generics: ComponentGenericContract[];
  props: ComponentPropContract[];
  outputs: ComponentOutputContract[];
  content: ComponentContentContract[];
  parts: ComponentVisualPartContract[];
  forwarding: ComponentForwardingContract;
  exports: HeadlessExportContract[];
  /** Exported visual roles — populated only when kind === 'visual'. */
  visualExports: VisualRoleExport[];
  /** Prop that receives the argument of call syntax (`Badge("New")`) when it is not the single required prop. */
  callProperty?: string;
}

export interface ResolvedImportBinding {
  local: string;
  imported: 'default' | string;
}

export interface ResolvedComponentImport {
  source: string;
  resolvedPath: string;
  moduleId: string;
  moduleKind: ComponentModuleKind;
  bindings: ResolvedImportBinding[];
  /** Present when the import is delegated to a native external framework toolchain. */
  external?: ExternalComponentDescriptor;
  span: SourceSpan;
}

export interface ComponentModuleIR {
  id: string;
  filePath: string;
  source: string;
  ast: ProgramNode;
  contract: ComponentContract;
  imports: ResolvedComponentImport[];
  /** Ordinary TypeScript/JavaScript modules imported for server declarations only. */
  serverImports?: ResolvedServerModuleImport[];
}

export interface ResolvedServerModuleImport {
  source: string;
  resolvedPath: string;
  defaultImport?: string;
  bindings: ResolvedImportBinding[];
  span: SourceSpan;
}

export interface ComponentProjectIR {
  rootDir: string;
  entryId: string;
  modules: Map<string, ComponentModuleIR>;
  order: string[];
}

export interface ComponentProjectResult {
  project?: ComponentProjectIR;
  diagnostics: Diagnostic[];
}

export interface ComponentArtifact {
  id: string;
  filePath: string;
  outputFileName: string;
  clientCode: string;
  serverCode: string;
  /** Source text the artifact was compiled from. A built-in widget has no file on disk to read it back from. */
  source?: string;
  /** Compiler-generated visual CSS. Present for artifacts produced by Foundation VX 0.2. */
  cssText?: string;
  viewSourceMap: ViewSourceMapEntry[];
  contract: ComponentContract;
  /** External framework modules referenced by this artifact. They are not compiled as VX modules. */
  externalImports?: readonly ExternalComponentDescriptor[];
  render?: RenderManifestFragment;
  /**
   * Optional VX packages this file needs and the framework does not install by itself, such as
   * `@vx-foundation/icons` for a view that shows an icon. Omitted when it needs none.
   */
  optionalPackages?: readonly string[];
  /** Icon names the view writes as text; a build puts these icons into the application. */
  iconNames?: readonly string[];
}

export interface ComponentCompileMetrics {
  totalMs: number;
  moduleCount: number;
  compiledModules: number;
  dependencyEdges: number;
  revisions: Readonly<Record<string, string>>;
}

export interface ComponentProjectBuild {
  entryId: string;
  artifacts: Map<string, ComponentArtifact>;
  diagnostics: Diagnostic[];
  renderManifest?: RenderDependencyManifest;
  metrics?: ComponentCompileMetrics;
}
