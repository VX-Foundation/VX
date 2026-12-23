# @vx-foundation/design-system-providers

Secure declarative import providers, component mappings, and hot-reload sessions for VX Design System IR.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./dtcg` -> `./dist/dtcg.d.ts`
- `./figma` -> `./dist/figma.d.ts`
- `./file` -> `./dist/file.d.ts`
- `./session` -> `./dist/session.d.ts`
- `./style-dictionary` -> `./dist/style-dictionary.d.ts`
- `./tokens-studio` -> `./dist/tokens-studio.d.ts`
- `./vx-ir` -> `./dist/vx-ir.d.ts`

## Exported symbols

- `baseSystem` - function in `common.ts`
- `checkDepth` - function in `common.ts`
- `checkTokenCount` - function in `common.ts`
- `colorValue` - function in `common.ts`
- `cubicBezierValue` - function in `common.ts`
- `DesignSystemFileWatcher` - interface in `file.ts`
- `DesignSystemFileWatchOptions` - interface in `file.ts`
- `DesignSystemImportOptions` - interface in `types.ts`
- `DesignSystemProviderFormat` - type in `types.ts`
- `DesignSystemProviderMetadata` - interface in `types.ts`
- `DesignSystemProviderResult` - interface in `types.ts`
- `DesignSystemProviderSession` - class in `session.ts`
- `DesignSystemProviderSessionOptions` - interface in `types.ts`
- `DesignSystemProviderUpdate` - interface in `types.ts`
- `dimensionValue` - function in `common.ts`
- `durationValue` - function in `common.ts`
- `externalTokenPrimitive` - function in `common.ts`
- `FigmaVariablesImportOptions` - interface in `figma.ts`
- `finishProviderResult` - function in `common.ts`
- `importDtcgDesignTokens` - function in `dtcg.ts`
- `importFigmaVariables` - function in `figma.ts`
- `importStyleDictionary` - function in `style-dictionary.ts`
- `importTokensStudio` - function in `tokens-studio.ts`
- `importVxDesignSystemIR` - function in `vx-ir.ts`
- `MAX_EXTERNAL_DEPTH` - const in `common.ts`
- `MAX_EXTERNAL_TOKENS` - const in `common.ts`
- `MAX_PROVIDER_INPUT_BYTES` - const in `common.ts`
- `normalizeTokenName` - function in `common.ts`
- `plainRecord` - function in `common.ts`
- `providerDocument` - function in `common.ts`
- `safeDescription` - function in `common.ts`
- `tokenDefinition` - function in `common.ts`
- `tokenReference` - function in `common.ts`
- `TokensStudioFormat` - type in `tokens-studio.ts`
- `TokensStudioImportOptions` - interface in `tokens-studio.ts`
- `validateImportOptions` - function in `common.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
