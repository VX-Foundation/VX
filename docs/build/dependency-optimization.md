# Dependency optimization

`build.dependencyOptimization` is normalized as:

```ts
{
  enabled: true,
  include: [],
  exclude: [],
  force: false
}
```

VX forwards this object to Vite `optimizeDeps` on the **browser build configuration**.

When disabled, VX passes:

```ts
{ noDiscovery: true, include: [] }
```

Otherwise `include`, `exclude`, and `force` are forwarded.

## Scope

The current server, edge, and library build configurations do not receive this dependency-optimization block. This option should therefore be understood as Vite browser dependency-optimizer configuration, not a universal VX optimizer applied to all targets.

The exact dependency-prebundling semantics follow the Vite version used by the VX bundler. VX owns validation/defaults and forwarding; Vite owns the optimizer implementation.
