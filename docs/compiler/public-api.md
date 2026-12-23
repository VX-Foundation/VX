# Compiler public API

The root `@vx-foundation/compiler` entry exports the core analyze/lower surface, component project resolver, and type-checking helpers.

Important root exports include:

```text
analyze
lower
UnsupportedLoweringError
resolveVisualProgram
buildDataProgram
DiagnosticCollector
createComponentBindingContext
analyzeScriptWithTSProgram
resolveComponentProject
```


`@vx-foundation/compiler/core` exposes the core analyze/lower compiler surface as an explicit subpath.

`@vx-foundation/compiler/project` exports project compilation plus TypeScript path-alias helpers, including `compileComponentProject`, `loadTSConfigPathAliases`, and `resolveTypeScriptPathAlias`.

`@vx-foundation/compiler/package` exports package discovery/build/integrity/generated-manifest APIs.

Internal source paths are not public compatibility surface. Consumers should use package export subpaths declared by `packages/compiler/package.json`.
