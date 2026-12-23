# Dependency optimization

`build.dependencyOptimization` controls the dependency-optimization layer used by the bundler.

```ts
build: {
  dependencyOptimization: {
    enabled: true,
    include: ['some-package'],
    exclude: ['another-package'],
    force: false
  }
}
```

Current defaults:

- `enabled: true`
- `include: []`
- `exclude: []`
- `force: false`

`include` and `exclude` must be arrays of non-empty strings. `force` requests a fresh optimization pass where supported by the bundler integration.

This configuration is about dependency processing for the build tool. It is not the same as package installation, `packageManager`, VX dependency metadata, or Plugin API permission policy.
