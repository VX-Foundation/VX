# `vx build`

`vx build [root]` invokes the production/development build pipeline through `@vx-foundation/core`.

```bash
vx build
vx build ./apps/store --target browser,server --adapter node
```

## Options

```text
--mode <mode>          development | production, default production
--target <targets>     comma-separated browser,server,edge,static,library
--adapter <adapter>    official or custom deployment adapter
--sourcemap <policy>   none | linked | hidden | inline
--no-incremental       set incremental=false for this build
--no-analysis          set bundleAnalysis=false for this build
```

`--target` is split on commas and trimmed before it is passed to Core. Target compatibility is ultimately validated by the build system.

`--sourcemap none` is translated to `sourceMaps: false`; the other policies are forwarded by name.

Command-line build options are invocation-time overrides. The base build contract still comes from `vx.config.ts`.

On success the CLI prints `VX build completed.`. Build failures propagate as command failures.
