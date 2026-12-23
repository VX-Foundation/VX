# Compiler limits and safety budgets

Several compiler subsystems use explicit bounds to prevent hostile or accidental source graphs from consuming unbounded resources.

Important current component resolver defaults are:

```text
maxModules    512
maxDepth       64
maxFileBytes   1 MiB
```

The TypeScript program cache holds up to 64 entries. Package-manifest/package-discovery code also defines separate byte/file/export limits for package metadata and staged source.

These are compiler safety limits, not application runtime budgets. Build chunk budgets, asset budgets, request body limits, server serialization limits, and Plugin API limits live in their respective subsystems.
