# @vx-foundation/design-system

VX declarative Design System IR, validation, resolution, compatibility analysis, and compiler projection.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`

## Exported symbols

- `canonicalizeDesignSystemValue` - function in `canonical.ts`
- `defineDesignSystemIR` - function in `validate.ts`
- `DESIGN_SYSTEM_LIMITS` - const in `constants.ts`
- `DESIGN_SYSTEM_SCHEMA` - const in `constants.ts`
- `DESIGN_SYSTEM_SCHEMA_VERSION` - const in `constants.ts`
- `DESIGN_TOKEN_KINDS` - const in `constants.ts`
- `DesignSystemContrastResult` - interface in `contrast.ts`
- `DesignSystemJsonError` - class in `json.ts`
- `DesignSystemJsonErrorCode` - type in `json.ts`
- `DesignSystemValidationError` - class in `validate.ts`
- `diffDesignSystems` - function in `diff.ts`
- `inferTokenKind` - function in `value.ts`
- `isKnownTokenKind` - function in `value.ts`
- `isPlainObject` - function in `value.ts`
- `isSafeCssScalar` - function in `value.ts`
- `isTokenReference` - function in `value.ts`
- `MAX_STRICT_JSON_DEPTH` - const in `json.ts`
- `ownEntry` - function in `value.ts`
- `parseDesignSystemIR` - function in `validate.ts`
- `parseDesignSystemJson` - function in `json.ts`
- `parseStrictDesignJson` - function in `json.ts`
- `prettyDesignSystemValue` - function in `canonical.ts`
- `resolveDesignSystemIR` - function in `resolve.ts`
- `resolveDesignTokensIR` - function in `resolve.ts`
- `tokenInputKind` - function in `value.ts`
- `tokenInputValue` - function in `value.ts`
- `tokenValueMatchesKind` - function in `value.ts`
- `toVisualDesignSystem` - function in `visual.ts`
- `UNSAFE_OBJECT_KEYS` - const in `constants.ts`
- `validateDesignComponentCompatibility` - function in `compatibility.ts`
- `validateDesignComponentMappings` - function in `mapping.ts`
- `validateDesignSystemContrast` - function in `contrast.ts`
- `validateDesignSystemIR` - function in `validate.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
