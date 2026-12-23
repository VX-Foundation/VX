import type { VisualDesignRoleDefinition, VisualDesignSystem } from './view.js';
import type { PluginExecutionMode, PluginSourceKind } from './config.js';

export type DesignSystemSchemaVersion = 1;
export type DesignTokenPrimitive = string | number;
export type DesignTokenKind =
  | 'color'
  | 'dimension'
  | 'number'
  | 'font-family'
  | 'font-size'
  | 'font-weight'
  | 'line-height'
  | 'letter-spacing'
  | 'duration'
  | 'easing'
  | 'shadow'
  | 'radius'
  | 'border-width'
  | 'opacity'
  | 'z-index'
  | 'breakpoint'
  | 'string';

export interface DesignTokenReference {
  ref: string;
}

export interface DesignTokenDefinition {
  kind: DesignTokenKind;
  value: DesignTokenPrimitive | DesignTokenReference;
  description?: string;
  deprecated?: boolean;
}

export type DesignTokenInput = DesignTokenPrimitive | DesignTokenReference | DesignTokenDefinition;
export type DesignTokenMap = Readonly<Record<string, DesignTokenInput>>;

export interface DesignThemeIR {
  extends?: string;
  tokens: DesignTokenMap;
  description?: string;
}

export interface DesignVariantOptionIR {
  tokens: DesignTokenMap;
  description?: string;
}

export interface DesignVariantAxisIR {
  default: string;
  options: Readonly<Record<string, DesignVariantOptionIR>>;
  description?: string;
}

export type DesignComponentValueType = 'string' | 'number' | 'boolean' | 'enum' | 'token' | 'asset' | 'unknown';

export interface DesignComponentPropContractIR {
  type: DesignComponentValueType;
  required?: boolean;
  values?: readonly string[];
  tokenKinds?: readonly DesignTokenKind[];
}

export interface DesignComponentEventContractIR {
  payload?: 'none' | 'value' | 'detail';
  cancelable?: boolean;
}

export interface DesignComponentSlotContractIR {
  required?: boolean;
  multiple?: boolean;
}

export interface DesignComponentAccessibilityIR {
  role?: string;
  accessibleName?: 'required' | 'optional' | 'forbidden';
  focus?: 'none' | 'self' | 'roving' | 'trap';
  keyboard?: readonly ('enter' | 'space' | 'escape' | 'arrows' | 'tab')[];
}

export interface DesignComponentContractIR {
  /** VX widget contract implemented by this design-system component. */
  widget: string;
  props?: Readonly<Record<string, DesignComponentPropContractIR>>;
  events?: Readonly<Record<string, DesignComponentEventContractIR>>;
  slots?: Readonly<Record<string, DesignComponentSlotContractIR>>;
  parts?: readonly string[];
  states?: readonly string[];
  accessibility?: DesignComponentAccessibilityIR;
  /** Semantic component hooks mapped to design-token names. */
  tokens?: Readonly<Record<string, string>>;
}

export type DesignAssetKind = 'font' | 'image' | 'icon' | 'illustration' | 'other';
export type DesignAssetSourceKind = 'project' | 'package';

export interface DesignAssetSourceIR {
  kind: DesignAssetSourceKind;
  path: string;
  /** Required only when kind is package. */
  package?: string;
}

export interface DesignAssetIR {
  kind: DesignAssetKind;
  source: DesignAssetSourceIR;
  mediaType?: string;
  integrity?: string;
  description?: string;
}

export interface DesignSystemIR {
  schema: 'https://vx.veellv.tech/schemas/design-system/v1';
  schemaVersion: DesignSystemSchemaVersion;
  name: string;
  version: string;
  tokens: DesignTokenMap;
  /** Explicit semantic aliases. Alias names share the same namespace as tokens. */
  aliases?: Readonly<Record<string, string>>;
  themes?: Readonly<Record<string, DesignThemeIR>>;
  variants?: Readonly<Record<string, DesignVariantAxisIR>>;
  breakpoints?: Readonly<Record<string, DesignTokenPrimitive | DesignTokenReference>>;
  roles?: Readonly<Record<string, VisualDesignRoleDefinition>>;
  components?: Readonly<Record<string, DesignComponentContractIR>>;
  assets?: Readonly<Record<string, DesignAssetIR>>;
}


export interface DesignComponentMappingIR {
  /** External/provider component identity. */
  source: string;
  /** Component contract key from DesignSystemIR.components. */
  component: string;
  props?: Readonly<Record<string, string>>;
  events?: Readonly<Record<string, string>>;
  slots?: Readonly<Record<string, string>>;
}

export interface PluginDesignSystemProvenance {
  name: string;
  version: string;
  execution: PluginExecutionMode;
  deterministic: boolean;
  source?: string;
  sourceKind?: PluginSourceKind;
  sourceIntegrity?: string;
  packageVersion?: string;
  detachedManifest?: boolean;
  signer?: string;
  manifestIntegrity?: string;
}

export interface PluginDesignSystemPublication {
  /** Plugin identity retained for compatibility and conflict diagnostics. */
  plugin: string;
  /** Immutable plugin provenance bound into the design-system supply-chain source digest. */
  provenance: Readonly<PluginDesignSystemProvenance>;
  system: Readonly<DesignSystemIR>;
  mappings: readonly Readonly<DesignComponentMappingIR>[];
  /** SHA-256 of canonical Design System IR + mappings published by this plugin. */
  revision: string;
}

export interface DesignSystemSelectionIR {
  theme?: string;
  variants?: Readonly<Record<string, string>>;
}

export interface ResolvedDesignTokenIR {
  name: string;
  kind: DesignTokenKind;
  value: DesignTokenPrimitive;
  source: string;
  description?: string;
  deprecated?: boolean;
}

export interface ResolvedDesignSystemIR {
  name: string;
  version: string;
  selection: DesignSystemSelectionIR;
  tokens: Readonly<Record<string, ResolvedDesignTokenIR>>;
  components: Readonly<Record<string, DesignComponentContractIR>>;
  assets: Readonly<Record<string, DesignAssetIR>>;
  visual: VisualDesignSystem;
}

export type DesignSystemDiagnosticSeverity = 'error' | 'warning';
export type DesignSystemDiagnosticCode =
  | 'VX_DESIGN_INVALID_DOCUMENT'
  | 'VX_DESIGN_UNKNOWN_FIELD'
  | 'VX_DESIGN_UNSAFE_KEY'
  | 'VX_DESIGN_LIMIT_EXCEEDED'
  | 'VX_DESIGN_INVALID_NAME'
  | 'VX_DESIGN_INVALID_VERSION'
  | 'VX_DESIGN_INVALID_TOKEN'
  | 'VX_DESIGN_INVALID_TOKEN_VALUE'
  | 'VX_DESIGN_TOKEN_REFERENCE_MISSING'
  | 'VX_DESIGN_TOKEN_REFERENCE_CYCLE'
  | 'VX_DESIGN_TOKEN_KIND_MISMATCH'
  | 'VX_DESIGN_TOKEN_CSS_VARIABLE_COLLISION'
  | 'VX_DESIGN_ALIAS_COLLISION'
  | 'VX_DESIGN_THEME_MISSING'
  | 'VX_DESIGN_THEME_CYCLE'
  | 'VX_DESIGN_VARIANT_INVALID'
  | 'VX_DESIGN_COMPONENT_INVALID'
  | 'VX_DESIGN_COMPONENT_WIDGET_CONFLICT'
  | 'VX_DESIGN_COMPONENT_TOKEN_MISSING'
  | 'VX_DESIGN_ASSET_INVALID'
  | 'VX_DESIGN_ASSET_UNSAFE_PATH'
  | 'VX_DESIGN_RESOURCE_URL_FORBIDDEN'
  | 'VX_DESIGN_ASSET_REF_PROPERTY_INVALID'
  | 'VX_DESIGN_ASSET_REF_MISSING'
  | 'VX_DESIGN_ASSET_REF_INTEGRITY_REQUIRED'
  | 'VX_DESIGN_ASSET_REF_KIND_MISMATCH'
  | 'VX_DESIGN_BREAKPOINT_INVALID';

export interface DesignSystemDiagnostic {
  code: DesignSystemDiagnosticCode;
  severity: DesignSystemDiagnosticSeverity;
  path: string;
  message: string;
  suggestion?: string;
}

export type DesignSystemChangeKind =
  | 'token-added'
  | 'token-removed'
  | 'token-kind-changed'
  | 'token-value-changed'
  | 'theme-added'
  | 'theme-removed'
  | 'variant-added'
  | 'variant-removed'
  | 'component-added'
  | 'component-removed'
  | 'component-contract-changed'
  | 'asset-added'
  | 'asset-removed'
  | 'asset-source-changed';

export interface DesignSystemChange {
  kind: DesignSystemChangeKind;
  path: string;
  breaking: boolean;
  previous?: unknown;
  next?: unknown;
}
