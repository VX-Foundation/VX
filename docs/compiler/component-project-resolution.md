# Component project resolution

`resolveComponentProject(entryPath, options)` canonicalizes the project root and builds a cycle-free module graph before executable code is emitted.

Current default safety limits are:

```text
maxModules   512
maxDepth      64
maxFileBytes  1 MiB
```

Each target is realpath-resolved, checked against its allowed boundary, required to be a regular `.vx` file, and optionally verified against package integrity metadata.

Cycles are diagnosed with the import chain. Dependency order is built so imports are compiled before consumers.

The resolver also loads TypeScript `baseUrl`/`paths` aliases and tries only alias candidates that resolve to readable `.vx` files inside the current boundary.
