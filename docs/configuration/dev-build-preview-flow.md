# How configuration flows through dev, build, and preview

The same project file is loaded by all top-level Core entrypoints, but each command consumes different parts.

## `dev(root)`

```text
loadConfig
  → runIntegrations
  → configResolved hook
  → devServerStart hook
  → load/resolve active Design System
  → startDevServer
```

Core forwards `srcDir`, development port/strictPort/https, static styles, public directory, favicon policy, active Design System, plugin view transforms/route middleware, and SEO to the dev server.

Current limit: `server.host` is not forwarded.

## `build(root, overrides)`

```text
loadConfig
  → runIntegrations
  → select plugin adapter or configured adapter
  → hooks
  → resolve Design System
  → bundlerBuild(config.build + overrides)
```

Call-site/CLI overrides win over `config.build` for matching build fields.

## `preview(root, options)`

Preview loads configuration only to obtain `root` and `outDir`. Host and port come from preview options/CLI, not from `server`. It either starts the generated Node server entry or serves `dist/client` statically.

This separation prevents development-server policy from being mistaken for production-preview policy.
