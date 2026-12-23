# `compileComponentProject()`

The project compiler is the normal API when a `.vx` entry imports other VX modules.

```ts
const build = compileComponentProject(entryPath, {
  rootDir,
  frameworkVersion,
  designSystem,
  failFast: false
});
```

The resolver runs first. If the project graph is valid, each module is analyzed with TypeScript checking enabled and compiled in dependency order. A module is not emitted when it or one of its required dependencies fails validation.

Each `ComponentArtifact` contains:

```text
id
filePath
outputFileName
clientCode
serverCode
cssText
viewSourceMap
contract
optional externalImports
optional render fragment
```

Module revisions include the module's source plus sorted dependency revisions. For `externalImports`, VX hashes the canonical external framework source bytes together with framework/path identity, so React/Vue/Svelte source edits deterministically invalidate the owning VX revision without compiling that source as `.vx`.

The returned `ComponentProjectBuild` contains:

```text
entryId
artifacts
diagnostics
optional renderManifest
optional metrics
```

When present, `metrics` exposes compiler observability without changing artifact semantics:

```text
totalMs
moduleCount
compiledModules
dependencyEdges
revisions
```

`revisions` is a deterministic module-id-to-revision map. `moduleCount` and `dependencyEdges` describe the resolved graph, `compiledModules` describes successful module emission, and `totalMs` measures the project compilation operation.

`artifacts` is a map keyed by canonical module ID. `renderManifest` is produced from the successfully emitted module fragments when render dependencies are available.


## External component artifacts

`externalImports` is a readonly list of `ExternalComponentDescriptor` values referenced by the artifact. Each descriptor contains the stable external module ID, detected framework, authored source specifier, canonical resolved path, and default-export contract. External modules do not receive their own VX `ComponentArtifact`; the bundler/native toolchain consumes the descriptor and builds the framework adapter separately.
