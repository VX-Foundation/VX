export { DESIGN_SYSTEM_LIMITS, DESIGN_SYSTEM_SCHEMA, DESIGN_SYSTEM_SCHEMA_VERSION, DESIGN_TOKEN_KINDS } from './constants.js';
export { canonicalizeDesignSystemValue, prettyDesignSystemValue } from './canonical.js';
export { DesignSystemJsonError, MAX_STRICT_JSON_DEPTH, parseDesignSystemJson, parseStrictDesignJson } from './json.js';
export type { DesignSystemJsonErrorCode } from './json.js';
export { DesignSystemValidationError, defineDesignSystemIR, parseDesignSystemIR, validateDesignSystemIR } from './validate.js';
export { resolveDesignSystemIR, resolveDesignTokensIR } from './resolve.js';
export { toVisualDesignSystem } from './visual.js';
export { validateDesignComponentCompatibility } from './compatibility.js';
export { validateDesignComponentMappings } from './mapping.js';
export { diffDesignSystems } from './diff.js';
export { validateDesignSystemContrast } from './contrast.js';
export type { DesignSystemContrastResult } from './contrast.js';
export type {
  DesignAssetIR,
  DesignAssetKind,
  DesignAssetSourceIR,
  DesignAssetSourceKind,
  DesignComponentAccessibilityIR,
  DesignComponentContractIR,
  DesignComponentEventContractIR,
  DesignComponentMappingIR,
  DesignComponentPropContractIR,
  DesignComponentSlotContractIR,
  DesignComponentValueType,
  DesignSystemChange,
  DesignSystemChangeKind,
  DesignSystemDiagnostic,
  DesignSystemDiagnosticCode,
  DesignSystemDiagnosticSeverity,
  DesignSystemIR,
  DesignSystemSchemaVersion,
  DesignSystemSelectionIR,
  DesignThemeIR,
  DesignTokenDefinition,
  DesignTokenInput,
  DesignTokenKind,
  DesignTokenMap,
  DesignTokenPrimitive,
  DesignTokenReference,
  DesignVariantAxisIR,
  DesignVariantOptionIR,
  ResolvedDesignSystemIR,
  ResolvedDesignTokenIR
} from '@vx-foundation/types';
