# @vx-foundation/shared

Shared deterministic utilities used across VX public packages.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`

## Exported symbols

- `createMemoryMutationLedger` - function in `mutation.ts`
- `createRenderInvalidationEnvelope` - function in `render-coordination.ts`
- `ensureLeadingDotSlash` - function in `path.ts`
- `formatDiagnostic` - function in `diagnostics.ts`
- `formatDiagnostics` - function in `diagnostics.ts`
- `hasFileExtension` - function in `fs.ts`
- `hashContent` - function in `hash.ts`
- `MutationClaim` - type in `mutation.ts`
- `MutationKind` - type in `mutation.ts`
- `MutationLedger` - interface in `mutation.ts`
- `mutationLedgerKey` - function in `mutation.ts`
- `MutationLedgerRecord` - interface in `mutation.ts`
- `mutationStoredResponse` - function in `mutation.ts`
- `MutationStoredResponse` - interface in `mutation.ts`
- `normalizeMutationId` - function in `mutation.ts`
- `normalizeToPosixPath` - function in `path.ts`
- `parseRenderInvalidationEnvelope` - function in `render-coordination.ts`
- `RenderInvalidationEnvelope` - interface in `render-coordination.ts`
- `RenderInvalidationInput` - interface in `render-coordination.ts`
- `RenderInvalidationSource` - type in `render-coordination.ts`
- `replayMutationResponse` - function in `mutation.ts`
- `resolveFromRoot` - function in `path.ts`
- `toProjectRelativePath` - function in `path.ts`
- `VX_MUTATION_ID_HEADER` - const in `mutation.ts`
- `VX_MUTATION_REPLAYED_HEADER` - const in `mutation.ts`
- `VX_MUTATION_SCHEMA` - const in `mutation.ts`
- `VX_MUTATION_VERSION` - const in `mutation.ts`
- `VX_PWA_RENDER_INVALIDATION_MESSAGE` - const in `render-coordination.ts`
- `VX_RENDER_INVALIDATION_EVENT` - const in `render-coordination.ts`
- `VX_RENDER_INVALIDATION_SCHEMA` - const in `render-coordination.ts`
- `VX_RENDER_INVALIDATION_VERSION` - const in `render-coordination.ts`
- `WalkFilesOptions` - interface in `fs.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
