import type {
  DesignSystemDiagnostic,
  DesignSystemIR,
  DesignThemeIR,
  DesignTokenDefinition,
  DesignTokenInput,
  DesignTokenKind
} from '@vx-foundation/types';
import { DESIGN_SYSTEM_LIMITS, DESIGN_SYSTEM_SCHEMA, DESIGN_SYSTEM_SCHEMA_VERSION, UNSAFE_OBJECT_KEYS } from './constants.js';
import { ownEntry, isKnownTokenKind, isPlainObject, isSafeCssScalar, isTokenReference, tokenInputKind, tokenInputValue, tokenValueMatchesKind } from './value.js';
import { PRIMITIVE_NAMES } from '@vx-foundation/widgets';

const NAME = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/iu;
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/iu;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;
const INTEGRITY = /^(?:sha256|sha384|sha512)-[A-Za-z0-9+/]+={0,2}$/u;
const MEDIA_TYPE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu;

export class DesignSystemValidationError extends TypeError {
  readonly diagnostics: readonly DesignSystemDiagnostic[];
  constructor(diagnostics: readonly DesignSystemDiagnostic[]) {
    super(`VX design-system validation failed:\n${diagnostics.map((item) => `[${item.code}] ${item.path}: ${item.message}`).join('\n')}`);
    this.name = 'DesignSystemValidationError';
    this.diagnostics = diagnostics;
  }
}

export function validateDesignSystemIR(input: unknown): DesignSystemDiagnostic[] {
  const diagnostics: DesignSystemDiagnostic[] = [];
  validateDocument(input, '$', diagnostics);
  if (diagnostics.some((item) => item.severity === 'error')) return diagnostics;
  validateReferences(input as DesignSystemIR, diagnostics);
  return diagnostics;
}

export function parseDesignSystemIR(input: unknown): Readonly<DesignSystemIR> {
  const diagnostics = validateDesignSystemIR(input);
  if (diagnostics.some((item) => item.severity === 'error')) throw new DesignSystemValidationError(diagnostics);
  const cloned = JSON.parse(JSON.stringify(input)) as DesignSystemIR;
  return deepFreeze(cloned);
}

export function defineDesignSystemIR(input: DesignSystemIR): Readonly<DesignSystemIR> {
  return parseDesignSystemIR(input);
}

function validateDocument(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  rejectUnknown(input, ['schema', 'schemaVersion', 'name', 'version', 'tokens', 'aliases', 'themes', 'variants', 'breakpoints', 'roles', 'components', 'assets'], path, diagnostics);
  if (input['schema'] !== DESIGN_SYSTEM_SCHEMA) error(diagnostics, 'VX_DESIGN_INVALID_DOCUMENT', `${path}.schema`, `Expected '${DESIGN_SYSTEM_SCHEMA}'.`);
  if (input['schemaVersion'] !== DESIGN_SYSTEM_SCHEMA_VERSION) error(diagnostics, 'VX_DESIGN_INVALID_DOCUMENT', `${path}.schemaVersion`, `Only Design System IR version ${DESIGN_SYSTEM_SCHEMA_VERSION} is supported.`);
  if (typeof input['name'] !== 'string' || !PACKAGE_NAME.test(input['name'])) error(diagnostics, 'VX_DESIGN_INVALID_NAME', `${path}.name`, 'Design-system name must be a package-safe identifier.');
  if (typeof input['version'] !== 'string' || !VERSION.test(input['version'])) error(diagnostics, 'VX_DESIGN_INVALID_VERSION', `${path}.version`, 'Design-system version must use semantic versioning.');
  validateTokenMap(input['tokens'], `${path}.tokens`, diagnostics, true);
  if (input['aliases'] !== undefined) validateAliases(input['aliases'], `${path}.aliases`, diagnostics);
  if (input['themes'] !== undefined) validateThemes(input['themes'], `${path}.themes`, diagnostics);
  if (input['variants'] !== undefined) validateVariants(input['variants'], `${path}.variants`, diagnostics);
  if (input['breakpoints'] !== undefined) validateBreakpoints(input['breakpoints'], `${path}.breakpoints`, diagnostics);
  if (input['roles'] !== undefined) validateRoles(input['roles'], `${path}.roles`, diagnostics);
  if (input['components'] !== undefined) validateComponents(input['components'], `${path}.components`, diagnostics);
  if (input['assets'] !== undefined) validateAssets(input['assets'], `${path}.assets`, diagnostics);
  validateRoleAssetReferences(input['roles'], input['assets'], path, diagnostics);
}


const RESOURCE_VISUAL_PROPERTIES = new Set(['backgroundImage','mask','cursor','filter','backdropFilter','clip','clipPath']);
const ASSET_REF_PROPERTIES = new Set(['backgroundImage','mask','cursor']);
const ASSET_REF_KINDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  backgroundImage: Object.freeze(['image','icon','illustration']),
  mask: Object.freeze(['image','icon','illustration']),
  cursor: Object.freeze(['image','icon'])
});

function validateRoleAssetReferences(rolesInput: unknown, assetsInput: unknown, rootPath: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!isPlainObject(rolesInput)) return;
  const assets = isPlainObject(assetsInput) ? assetsInput : Object.create(null) as Record<string, unknown>;
  const check = (properties: unknown, path: string): void => {
    if (!isPlainObject(properties)) return;
    for (const [property, value] of ownEntries(properties)) {
      if (typeof value !== 'string') continue;
      if (RESOURCE_VISUAL_PROPERTIES.has(property) && /url\s*\(/iu.test(value)) {
        error(diagnostics, 'VX_DESIGN_RESOURCE_URL_FORBIDDEN', `${path}.${property}`, `Design-system property '${property}' cannot contain raw url(). Declare an asset and use asset.<name>.`);
      }
      const match = /^asset\.([A-Za-z0-9][A-Za-z0-9._-]{0,255})$/u.exec(value.trim());
      if (!match) continue;
      const assetName = match[1]!;
      if (!ASSET_REF_PROPERTIES.has(property)) {
        error(diagnostics, 'VX_DESIGN_ASSET_REF_PROPERTY_INVALID', `${path}.${property}`, `Design-system asset reference '${value}' is not supported by visual property '${property}'.`);
        continue;
      }
      const asset = assets[assetName];
      if (!isPlainObject(asset)) {
        error(diagnostics, 'VX_DESIGN_ASSET_REF_MISSING', `${path}.${property}`, `Design-system asset reference '${value}' does not resolve to a declared asset.`);
        continue;
      }
      if (typeof asset['integrity'] !== 'string' || !asset['integrity']) {
        error(diagnostics, 'VX_DESIGN_ASSET_REF_INTEGRITY_REQUIRED', `${rootPath}.assets.${assetName}.integrity`, `Asset '${assetName}' is referenced by a visual role and must declare SRI integrity.`);
      }
      const allowed = ASSET_REF_KINDS[property] ?? [];
      if (typeof asset['kind'] === 'string' && !allowed.includes(asset['kind'])) {
        error(diagnostics, 'VX_DESIGN_ASSET_REF_KIND_MISMATCH', `${path}.${property}`, `Visual property '${property}' cannot use asset '${assetName}' of kind '${asset['kind']}'.`);
      }
    }
  };
  for (const [roleName, role] of ownEntries(rolesInput)) {
    if (!isPlainObject(role)) continue;
    check(role['properties'], `${rootPath}.roles.${roleName}.properties`);
    if (isPlainObject(role['states'])) for (const [stateName, properties] of ownEntries(role['states'])) check(properties, `${rootPath}.roles.${roleName}.states.${stateName}`);
  }
}

function validateTokenMap(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[], required: boolean): void {
  if (input === undefined && !required) return;
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.tokens, path, 'tokens', diagnostics);
  for (const [name, token] of ownEntries(input)) {
    if (!validKey(name)) {
      error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.${name}`, 'Token names must use dot, dash, or underscore separated identifiers.');
      continue;
    }
    validateTokenInput(token, `${path}.${name}`, diagnostics);
  }
}

function validateTokenInput(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, 'Numeric token values must be finite.');
    return;
  }
  if (typeof input === 'string') {
    if (!isSafeString(input)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, 'Token strings must be non-empty CSS-safe scalar values.');
    return;
  }
  if (!requirePlainObject(input, path, diagnostics)) return;
  if (isTokenReference(input)) {
    if (!validKey(input.ref)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.ref`, 'Token reference must name another token or alias.');
    return;
  }
  rejectUnknown(input, ['kind', 'value', 'description', 'deprecated'], path, diagnostics);
  if (!isKnownTokenKind(input['kind'])) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.kind`, 'Unknown design-token kind.');
  validateTokenValue(input['value'], `${path}.value`, diagnostics, isKnownTokenKind(input['kind']) ? input['kind'] : undefined);
  optionalString(input['description'], `${path}.description`, diagnostics);
  if (input['deprecated'] !== undefined && typeof input['deprecated'] !== 'boolean') error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.deprecated`, 'deprecated must be boolean.');
}

function validateTokenValue(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[], kind?: DesignTokenDefinition['kind']): void {
  if (isTokenReference(input)) {
    if (!validKey(input.ref)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.ref`, 'Token reference must name another token or alias.');
    return;
  }
  if (typeof input !== 'string' && typeof input !== 'number') {
    error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, 'Token value must be a string, number, or explicit { ref } reference.');
    return;
  }
  if (typeof input === 'number' && !Number.isFinite(input)) {
    error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, 'Numeric token values must be finite.');
    return;
  }
  if (typeof input === 'string' && !isSafeString(input)) {
    error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, 'Token strings cannot contain CSS structural delimiters or control characters.');
    return;
  }
  if (kind && !tokenValueMatchesKind(kind, input)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN_VALUE', path, `Value does not match token kind '${kind}'.`);
}

function validateAliases(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.aliases, path, 'aliases', diagnostics);
  for (const [name, target] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.${name}`, 'Alias name is invalid.');
    if (typeof target !== 'string' || !validKey(target)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.${name}`, 'Alias target must be a token identifier.');
  }
}

function validateThemes(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.themes, path, 'themes', diagnostics);
  for (const [name, theme] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_THEME_MISSING', `${path}.${name}`, 'Theme name is invalid.');
    if (!requirePlainObject(theme, `${path}.${name}`, diagnostics)) continue;
    rejectUnknown(theme, ['extends', 'tokens', 'description'], `${path}.${name}`, diagnostics);
    if (theme['extends'] !== undefined && (typeof theme['extends'] !== 'string' || !validKey(theme['extends']))) error(diagnostics, 'VX_DESIGN_THEME_MISSING', `${path}.${name}.extends`, 'Theme extends must name another theme.');
    validateTokenMap(theme['tokens'], `${path}.${name}.tokens`, diagnostics, true);
    optionalString(theme['description'], `${path}.${name}.description`, diagnostics);
  }
}

function validateVariants(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.variantAxes, path, 'variant axes', diagnostics);
  for (const [axisName, axis] of ownEntries(input)) {
    if (!validKey(axisName)) error(diagnostics, 'VX_DESIGN_VARIANT_INVALID', `${path}.${axisName}`, 'Variant axis name is invalid.');
    if (!requirePlainObject(axis, `${path}.${axisName}`, diagnostics)) continue;
    rejectUnknown(axis, ['default', 'options', 'description'], `${path}.${axisName}`, diagnostics);
    if (typeof axis['default'] !== 'string' || !validKey(axis['default'])) error(diagnostics, 'VX_DESIGN_VARIANT_INVALID', `${path}.${axisName}.default`, 'Variant axis requires a valid default option name.');
    if (!requirePlainObject(axis['options'], `${path}.${axisName}.options`, diagnostics)) continue;
    checkCount(axis['options'], DESIGN_SYSTEM_LIMITS.variantOptionsPerAxis, `${path}.${axisName}.options`, 'variant options', diagnostics);
    for (const [optionName, option] of ownEntries(axis['options'])) {
      if (!validKey(optionName)) error(diagnostics, 'VX_DESIGN_VARIANT_INVALID', `${path}.${axisName}.options.${optionName}`, 'Variant option name is invalid.');
      if (!requirePlainObject(option, `${path}.${axisName}.options.${optionName}`, diagnostics)) continue;
      rejectUnknown(option, ['tokens', 'description'], `${path}.${axisName}.options.${optionName}`, diagnostics);
      validateTokenMap(option['tokens'], `${path}.${axisName}.options.${optionName}.tokens`, diagnostics, true);
      optionalString(option['description'], `${path}.${axisName}.options.${optionName}.description`, diagnostics);
    }
    if (typeof axis['default'] === 'string' && isPlainObject(axis['options']) && !hasOwn(axis['options'], axis['default'])) error(diagnostics, 'VX_DESIGN_VARIANT_INVALID', `${path}.${axisName}.default`, `Default variant '${axis['default']}' is not declared in options.`);
    optionalString(axis['description'], `${path}.${axisName}.description`, diagnostics);
  }
}

function validateBreakpoints(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.breakpoints, path, 'breakpoints', diagnostics);
  for (const [name, value] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_BREAKPOINT_INVALID', `${path}.${name}`, 'Breakpoint name is invalid.');
    if (isTokenReference(value)) {
      if (!validKey(value.ref)) error(diagnostics, 'VX_DESIGN_BREAKPOINT_INVALID', `${path}.${name}.ref`, 'Breakpoint reference is invalid.');
    } else if ((typeof value !== 'string' && typeof value !== 'number') || !tokenValueMatchesKind('breakpoint', value)) {
      error(diagnostics, 'VX_DESIGN_BREAKPOINT_INVALID', `${path}.${name}`, 'Breakpoint must be a dimension or explicit token reference.');
    }
  }
}

function validateRoles(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.roles, path, 'roles', diagnostics);
  for (const [name, role] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}`, 'Role name is invalid.');
    if (!requirePlainObject(role, `${path}.${name}`, diagnostics)) continue;
    rejectUnknown(role, ['category', 'properties', 'states', 'arguments', 'uses'], `${path}.${name}`, diagnostics);
    if (!['structural', 'semantic', 'visual', 'interaction', 'layer'].includes(String(role['category']))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}.category`, 'Role category is invalid.');
    validateStringRecord(role['properties'], `${path}.${name}.properties`, diagnostics);
    if (role['states'] !== undefined) {
      if (!requirePlainObject(role['states'], `${path}.${name}.states`, diagnostics)) continue;
      for (const [state, properties] of ownEntries(role['states'])) {
        if (!validKey(state)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}.states.${state}`, 'State name is invalid.');
        validateStringRecord(properties, `${path}.${name}.states.${state}`, diagnostics);
      }
    }
    if (role['arguments'] !== undefined) validateStringRecord(role['arguments'], `${path}.${name}.arguments`, diagnostics);
    if (role['uses'] !== undefined) validateStringArray(role['uses'], `${path}.${name}.uses`, diagnostics);
  }
}

function validateComponents(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.components, path, 'components', diagnostics);
  const widgetOwners = new Map<string, string>();
  for (const [name, contract] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}`, 'Component name is invalid.');
    if (!requirePlainObject(contract, `${path}.${name}`, diagnostics)) continue;
    validateComponentContract(contract, `${path}.${name}`, diagnostics);
    const widget = contract['widget'];
    if (typeof widget === 'string') {
      const existing = widgetOwners.get(widget);
      if (existing) error(diagnostics, 'VX_DESIGN_COMPONENT_WIDGET_CONFLICT', `${path}.${name}.widget`, `Widget '${widget}' is already implemented by component '${existing}'.`);
      else widgetOwners.set(widget, name);
    }
  }
}

function validateComponentContract(input: Record<string, unknown>, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  rejectUnknown(input, ['widget', 'props', 'events', 'slots', 'parts', 'states', 'accessibility', 'tokens'], path, diagnostics);
  if (typeof input['widget'] !== 'string' || !/^[A-Z][A-Za-z0-9]*$/u.test(input['widget'])) {
    error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.widget`, 'Component widget must be an official VX widget identifier such as Button or Input.');
  } else if (!PRIMITIVE_NAMES.includes(input['widget'] as (typeof PRIMITIVE_NAMES)[number])) {
    error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.widget`, `Unknown VX widget '${input['widget']}'. Design-system component contracts can only implement widgets published by @vx-foundation/widgets.`);
  }
  if (input['props'] !== undefined) validateNamedObjects(input['props'], `${path}.props`, diagnostics, validateProp);
  if (input['events'] !== undefined) validateNamedObjects(input['events'], `${path}.events`, diagnostics, validateEvent);
  if (input['slots'] !== undefined) validateNamedObjects(input['slots'], `${path}.slots`, diagnostics, validateSlot);
  if (input['parts'] !== undefined) validateUniqueIdentifiers(input['parts'], `${path}.parts`, diagnostics);
  if (input['states'] !== undefined) validateUniqueIdentifiers(input['states'], `${path}.states`, diagnostics);
  if (input['accessibility'] !== undefined) validateAccessibility(input['accessibility'], `${path}.accessibility`, diagnostics);
  if (input['tokens'] !== undefined) validateStringRecord(input['tokens'], `${path}.tokens`, diagnostics, true);
}

function validateProp(input: Record<string, unknown>, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  rejectUnknown(input, ['type', 'required', 'values', 'tokenKinds'], path, diagnostics);
  const type = input['type'];
  if (!['string', 'number', 'boolean', 'enum', 'token', 'asset', 'unknown'].includes(String(type))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.type`, 'Unknown component prop type.');
  if (input['required'] !== undefined && typeof input['required'] !== 'boolean') error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.required`, 'required must be boolean.');
  if (input['values'] !== undefined) {
    validateStringArray(input['values'], `${path}.values`, diagnostics);
    if (type !== 'enum') error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.values`, 'values is only valid for enum props.');
  }
  if (input['tokenKinds'] !== undefined) {
    if (!Array.isArray(input['tokenKinds']) || input['tokenKinds'].some((item) => !isKnownTokenKind(item))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.tokenKinds`, 'tokenKinds must contain known design-token kinds.');
    if (type !== 'token') error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.tokenKinds`, 'tokenKinds is only valid for token props.');
  }
}

function validateEvent(input: Record<string, unknown>, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  rejectUnknown(input, ['payload', 'cancelable'], path, diagnostics);
  if (input['payload'] !== undefined && !['none', 'value', 'detail'].includes(String(input['payload']))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.payload`, 'Event payload must be none, value, or detail.');
  if (input['cancelable'] !== undefined && typeof input['cancelable'] !== 'boolean') error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.cancelable`, 'cancelable must be boolean.');
}

function validateSlot(input: Record<string, unknown>, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  rejectUnknown(input, ['required', 'multiple'], path, diagnostics);
  for (const field of ['required', 'multiple']) if (input[field] !== undefined && typeof input[field] !== 'boolean') error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${field}`, `${field} must be boolean.`);
}

function validateAccessibility(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  rejectUnknown(input, ['role', 'accessibleName', 'focus', 'keyboard'], path, diagnostics);
  if (input['role'] !== undefined && (typeof input['role'] !== 'string' || !/^[a-z][a-z0-9-]*$/u.test(input['role']))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.role`, 'Accessibility role is invalid.');
  if (input['accessibleName'] !== undefined && !['required', 'optional', 'forbidden'].includes(String(input['accessibleName']))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.accessibleName`, 'accessibleName policy is invalid.');
  if (input['focus'] !== undefined && !['none', 'self', 'roving', 'trap'].includes(String(input['focus']))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.focus`, 'focus policy is invalid.');
  if (input['keyboard'] !== undefined) {
    if (!Array.isArray(input['keyboard']) || input['keyboard'].some((item) => !['enter', 'space', 'escape', 'arrows', 'tab'].includes(String(item)))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.keyboard`, 'keyboard contains an unsupported interaction contract.');
  }
}

function validateAssets(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.assets, path, 'assets', diagnostics);
  for (const [name, asset] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.${name}`, 'Asset name is invalid.');
    if (!requirePlainObject(asset, `${path}.${name}`, diagnostics)) continue;
    rejectUnknown(asset, ['kind', 'source', 'mediaType', 'integrity', 'description'], `${path}.${name}`, diagnostics);
    if (!['font', 'image', 'icon', 'illustration', 'other'].includes(String(asset['kind']))) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.${name}.kind`, 'Asset kind is invalid.');
    validateAssetSource(asset['source'], `${path}.${name}.source`, diagnostics);
    if (asset['mediaType'] !== undefined && (typeof asset['mediaType'] !== 'string' || !MEDIA_TYPE.test(asset['mediaType']))) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.${name}.mediaType`, 'Asset mediaType must be a valid MIME type.');
    if (asset['integrity'] !== undefined && (typeof asset['integrity'] !== 'string' || !INTEGRITY.test(asset['integrity']))) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.${name}.integrity`, 'Asset integrity must use an SRI sha256/sha384/sha512 value.');
    optionalString(asset['description'], `${path}.${name}.description`, diagnostics);
  }
}

function validateAssetSource(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  rejectUnknown(input, ['kind', 'path', 'package'], path, diagnostics);
  if (!['project', 'package'].includes(String(input['kind']))) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.kind`, 'Asset source kind must be project or package.');
  if (typeof input['path'] !== 'string' || !safeAssetPath(input['path'])) error(diagnostics, 'VX_DESIGN_ASSET_UNSAFE_PATH', `${path}.path`, 'Asset paths must be normalized relative paths without traversal, URL schemes, query strings, or fragments.');
  if (input['kind'] === 'package') {
    if (typeof input['package'] !== 'string' || !PACKAGE_NAME.test(input['package'])) error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.package`, 'Package asset source requires an exact package name.');
  } else if (input['package'] !== undefined) {
    error(diagnostics, 'VX_DESIGN_ASSET_INVALID', `${path}.package`, 'package is only valid for package asset sources.');
  }
}

function validateReferences(system: DesignSystemIR, diagnostics: DesignSystemDiagnostic[]): void {
  validateTokenCssVariableCollisions(system, diagnostics);
  const names = new Set(Object.keys(system.tokens));
  for (const [alias, target] of Object.entries(system.aliases ?? {})) {
    if (names.has(alias)) error(diagnostics, 'VX_DESIGN_ALIAS_COLLISION', `$.aliases.${alias}`, `Alias '${alias}' collides with a declared token.`);
    names.add(alias);
    if (!hasOwn(system.tokens, target) && !hasOwn(system.aliases ?? {}, target)) error(diagnostics, 'VX_DESIGN_TOKEN_REFERENCE_MISSING', `$.aliases.${alias}`, `Alias target '${target}' does not exist.`);
  }
  const maps: Array<[string, Readonly<Record<string, DesignTokenInput>>, boolean]> = [['$.tokens', system.tokens, false]];
  for (const [name, theme] of Object.entries(system.themes ?? {})) maps.push([`$.themes.${name}.tokens`, theme.tokens, true]);
  for (const [axisName, axis] of Object.entries(system.variants ?? {})) for (const [optionName, option] of Object.entries(axis.options)) maps.push([`$.variants.${axisName}.options.${optionName}.tokens`, option.tokens, true]);
  for (const [path, map, override] of maps) for (const [name, input] of Object.entries(map)) {
    if (override && !hasOwn(system.tokens, name)) error(diagnostics, 'VX_DESIGN_INVALID_TOKEN', `${path}.${name}`, `Theme/variant overrides cannot introduce token '${name}'. Declare the token in the base contract first.`);
    validateTokenReference(input, `${path}.${name}`, names, diagnostics);
  }
  for (const [name, breakpoint] of Object.entries(system.breakpoints ?? {})) if (isTokenReference(breakpoint) && !names.has(breakpoint.ref)) error(diagnostics, 'VX_DESIGN_TOKEN_REFERENCE_MISSING', `$.breakpoints.${name}.ref`, `Breakpoint references missing token '${breakpoint.ref}'.`);
  detectTokenCycles(system, diagnostics);
  validateOverrideKinds(system, diagnostics);
  validateThemeGraph(system.themes ?? {}, diagnostics);
  for (const [componentName, contract] of Object.entries(system.components ?? {})) for (const [hook, token] of Object.entries(contract.tokens ?? {})) if (!names.has(token)) error(diagnostics, 'VX_DESIGN_COMPONENT_TOKEN_MISSING', `$.components.${componentName}.tokens.${hook}`, `Component token hook references missing token '${token}'.`);
}


function validateTokenCssVariableCollisions(system: DesignSystemIR, diagnostics: DesignSystemDiagnostic[]): void {
  const owners = new Map<string, string>();
  for (const name of [...Object.keys(system.tokens), ...Object.keys(system.aliases ?? {})]) {
    const cssName = `--vx-${name.replace(/\./g, '-')}`;
    const existing = owners.get(cssName);
    if (existing && existing !== name) {
      error(diagnostics, 'VX_DESIGN_TOKEN_CSS_VARIABLE_COLLISION', `${Object.prototype.hasOwnProperty.call(system.tokens, name) ? '$.tokens' : '$.aliases'}.${name}`, `Token/alias '${name}' and '${existing}' both project to compiler variable '${cssName}'. Use names with a unique dot/dash projection.`);
      continue;
    }
    owners.set(cssName, name);
  }
}

function validateTokenReference(input: DesignTokenInput, path: string, names: Set<string>, diagnostics: DesignSystemDiagnostic[]): void {
  const value = tokenInputValue(input);
  if (isTokenReference(value) && !names.has(value.ref)) error(diagnostics, 'VX_DESIGN_TOKEN_REFERENCE_MISSING', `${path}${typeof input === 'object' && input !== null && !isTokenReference(input) ? '.value' : ''}.ref`, `Token references missing token '${value.ref}'.`);
}

function detectTokenCycles(system: DesignSystemIR, diagnostics: DesignSystemDiagnostic[]): void {
  const refs = new Map<string, string>();
  for (const [name, input] of Object.entries(system.tokens)) {
    const value = tokenInputValue(input);
    if (isTokenReference(value)) refs.set(name, value.ref);
  }
  for (const [alias, target] of Object.entries(system.aliases ?? {})) refs.set(alias, target);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string): void => {
    if (visited.has(name)) return;
    if (visiting.has(name)) {
      error(diagnostics, 'VX_DESIGN_TOKEN_REFERENCE_CYCLE', `$.tokens.${name}`, `Token/alias reference cycle contains '${name}'.`);
      return;
    }
    visiting.add(name);
    const next = refs.get(name);
    if (next) visit(next);
    visiting.delete(name);
    visited.add(name);
  };
  for (const name of refs.keys()) visit(name);
}


function validateOverrideKinds(system: DesignSystemIR, diagnostics: DesignSystemDiagnostic[]): void {
  const cache = new Map<string, DesignTokenKind>();
  const active = new Set<string>();
  const kindOf = (name: string): DesignTokenKind | undefined => {
    const cached = cache.get(name);
    if (cached) return cached;
    if (active.has(name)) return undefined;
    active.add(name);
    const input = ownEntry(system.tokens, name);
    if (input === undefined) {
      const target = ownEntry(system.aliases, name);
      const kind = target ? kindOf(target) : undefined;
      if (kind) cache.set(name, kind);
      active.delete(name);
      return kind;
    }
    const raw = tokenInputValue(input);
    const kind = typeof input === 'object' && input !== null && !isTokenReference(input)
      ? input.kind
      : isTokenReference(raw)
        ? kindOf(raw.ref)
        : tokenInputKind(input);
    if (kind) cache.set(name, kind);
    active.delete(name);
    return kind;
  };
  for (const [name, input] of Object.entries(system.tokens)) {
    if (typeof input !== 'object' || input === null || isTokenReference(input)) continue;
    const raw = tokenInputValue(input);
    if (!isTokenReference(raw)) continue;
    const targetKind = kindOf(raw.ref);
    if (targetKind && targetKind !== input.kind) error(diagnostics, 'VX_DESIGN_TOKEN_KIND_MISMATCH', `$.tokens.${name}.value.ref`, `Token '${name}' is declared as '${input.kind}' but references '${raw.ref}' of kind '${targetKind}'.`);
  }

  const check = (map: Readonly<Record<string, DesignTokenInput>>, path: string): void => {
    for (const [name, input] of Object.entries(map)) {
      const expected = kindOf(name);
      if (!expected) continue;
      const explicit = typeof input === 'object' && input !== null && !isTokenReference(input) ? input.kind : undefined;
      if (explicit && explicit !== expected) {
        error(diagnostics, 'VX_DESIGN_TOKEN_KIND_MISMATCH', `${path}.${name}.kind`, `Override changes token kind from '${expected}' to '${explicit}'.`);
        continue;
      }
      const raw = tokenInputValue(input);
      if (isTokenReference(raw)) {
        const targetKind = kindOf(raw.ref);
        if (targetKind && targetKind !== expected) error(diagnostics, 'VX_DESIGN_TOKEN_KIND_MISMATCH', `${path}.${name}`, `Override references '${raw.ref}' of kind '${targetKind}', but '${name}' is '${expected}'.`);
      } else if (!tokenValueMatchesKind(expected, raw)) {
        error(diagnostics, 'VX_DESIGN_TOKEN_KIND_MISMATCH', `${path}.${name}`, `Override value does not satisfy base token kind '${expected}'.`);
      }
    }
  };
  for (const [name, theme] of Object.entries(system.themes ?? {})) check(theme.tokens, `$.themes.${name}.tokens`);
  for (const [axisName, axis] of Object.entries(system.variants ?? {})) for (const [optionName, option] of Object.entries(axis.options)) check(option.tokens, `$.variants.${axisName}.options.${optionName}.tokens`);
}

function validateThemeGraph(themes: Readonly<Record<string, DesignThemeIR>>, diagnostics: DesignSystemDiagnostic[]): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string): void => {
    if (visited.has(name)) return;
    if (visiting.has(name)) {
      error(diagnostics, 'VX_DESIGN_THEME_CYCLE', `$.themes.${name}`, `Theme inheritance cycle contains '${name}'.`);
      return;
    }
    const theme = ownEntry(themes, name);
    if (!theme) return;
    visiting.add(name);
    if (theme.extends) {
      if (!ownEntry(themes, theme.extends)) error(diagnostics, 'VX_DESIGN_THEME_MISSING', `$.themes.${name}.extends`, `Theme '${theme.extends}' does not exist.`);
      else visit(theme.extends);
    }
    visiting.delete(name);
    visited.add(name);
  };
  for (const name of Object.keys(themes)) visit(name);
}

function validateNamedObjects(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[], validate: (input: Record<string, unknown>, path: string, diagnostics: DesignSystemDiagnostic[]) => void): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.componentFields, path, 'component fields', diagnostics);
  for (const [name, value] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}`, 'Component contract field name is invalid.');
    if (requirePlainObject(value, `${path}.${name}`, diagnostics)) validate(value, `${path}.${name}`, diagnostics);
  }
}

function validateStringRecord(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[], tokenNames = false): void {
  if (!requirePlainObject(input, path, diagnostics)) return;
  checkCount(input, DESIGN_SYSTEM_LIMITS.componentFields, path, 'fields', diagnostics);
  for (const [name, value] of ownEntries(input)) {
    if (!validKey(name)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}`, 'Field name is invalid.');
    if (typeof value !== 'string' || !isSafeString(value) || (tokenNames && !validKey(value))) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}.${name}`, 'Field value must be a safe string.');
  }
}

function validateStringArray(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!Array.isArray(input) || input.length > DESIGN_SYSTEM_LIMITS.componentFields || input.some((item) => typeof item !== 'string' || item.length === 0 || item.length > DESIGN_SYSTEM_LIMITS.stringLength)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', path, 'Expected a bounded array of non-empty strings.');
}

function validateUniqueIdentifiers(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (!Array.isArray(input)) {
    error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', path, 'Expected an array of identifiers.');
    return;
  }
  const values = new Set<string>();
  for (const [index, item] of input.entries()) {
    if (typeof item !== 'string' || !validKey(item)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}[${index}]`, 'Expected a valid identifier.');
    else if (values.has(item)) error(diagnostics, 'VX_DESIGN_COMPONENT_INVALID', `${path}[${index}]`, `Duplicate identifier '${item}'.`);
    else values.add(item);
  }
}

function requirePlainObject(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): input is Record<string, unknown> {
  if (!isPlainObject(input)) {
    error(diagnostics, 'VX_DESIGN_INVALID_DOCUMENT', path, 'Expected a plain JSON object. Class instances, arrays, functions, and exotic prototypes are not accepted here.');
    return false;
  }
  let safe = true;
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))) {
    if (UNSAFE_OBJECT_KEYS.has(key)) {
      error(diagnostics, 'VX_DESIGN_UNSAFE_KEY', `${path}.${key}`, `Object key '${key}' is not allowed.`);
      safe = false;
    }
    if (descriptor.get || descriptor.set) {
      error(diagnostics, 'VX_DESIGN_INVALID_DOCUMENT', `${path}.${key}`, 'Accessor properties are not valid Design System IR data. Use plain JSON data properties only.');
      safe = false;
    }
  }
  return safe;
}

function rejectUnknown(input: Record<string, unknown>, allowed: readonly string[], path: string, diagnostics: DesignSystemDiagnostic[]): void {
  const set = new Set(allowed);
  for (const key of Object.keys(input)) if (!set.has(key)) error(diagnostics, 'VX_DESIGN_UNKNOWN_FIELD', `${path}.${key}`, `Unknown field '${key}' is not part of Design System IR v1.`);
}

function checkCount(input: Record<string, unknown>, limit: number, path: string, label: string, diagnostics: DesignSystemDiagnostic[]): void {
  const count = Object.keys(input).length;
  if (count > limit) error(diagnostics, 'VX_DESIGN_LIMIT_EXCEEDED', path, `Design system declares ${count} ${label}; the v1 limit is ${limit}.`);
}

function optionalString(input: unknown, path: string, diagnostics: DesignSystemDiagnostic[]): void {
  if (input !== undefined && (typeof input !== 'string' || input.length === 0 || input.length > DESIGN_SYSTEM_LIMITS.stringLength)) error(diagnostics, 'VX_DESIGN_INVALID_DOCUMENT', path, 'Expected a non-empty bounded string.');
}

function validKey(value: string): boolean { return NAME.test(value) && !UNSAFE_OBJECT_KEYS.has(value); }
function isSafeString(value: string): boolean { return value.length > 0 && value.length <= DESIGN_SYSTEM_LIMITS.stringLength && isSafeCssScalar(value); }
function ownEntries(input: Record<string, unknown>): [string, unknown][] { return Object.keys(input).map((key) => [key, input[key]]); }
function hasOwn(input: object, key: string): boolean { return Object.prototype.hasOwnProperty.call(input, key); }

function safeAssetPath(value: string): boolean {
  if (value.length === 0 || value.length > 2048 || value.includes('\\') || value.includes(':') || value.startsWith('/') || value.startsWith('.') || value.includes('?') || value.includes('#') || value.includes('\0')) return false;
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/u.test(value)) return false;
  if (/%(?:2e|2f|5c)/iu.test(value)) return false;
  const segments = value.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..' && !UNSAFE_OBJECT_KEYS.has(segment));
}

function error(diagnostics: DesignSystemDiagnostic[], code: DesignSystemDiagnostic['code'], path: string, message: string): void {
  diagnostics.push({ code, severity: 'error', path, message });
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === 'object') {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    Object.freeze(value);
    for (const descriptor of Object.values(descriptors)) if ('value' in descriptor) deepFreeze(descriptor.value);
  }
  return value;
}
