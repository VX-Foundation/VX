# Command model and global behavior

VX uses `cac` for command parsing. Commands are registered in `packages/core/src/cli/cli.ts`; the command registry is the source of truth for names, positional arguments, options, help text, and aliases.

## Positional notation

```text
<value>   required positional value
[value]   optional positional value
```

For example:

```text
new <name>
build [root]
plugins:inspect <name> [root]
```

Commands that accept `[root]` default to `process.cwd()` when the argument is omitted.

## Global behavior

The CLI enables:

```text
--help
--version
```

through CAC's `help()` and `version()` registration.

The top-level parse is wrapped in a synchronous `try/catch`. Errors that reach that boundary are printed in red and set `process.exitCode = 1`.

Async command failures are handled by the promise behavior of the registered actions/runtime rather than by converting every command into a single custom VX error envelope. Therefore command-specific diagnostics remain the primary source of failure detail.

## Configuration versus command overrides

Some commands only select a root and delegate to the framework configuration. Others provide explicit command-line overrides. `vx build`, for example, can override mode, targets, adapter, source maps, incremental caching, and bundle analysis for that invocation.

See the Project Configuration manual for the underlying `vx.config.ts` contract.
