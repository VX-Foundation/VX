# `vx init`

`vx init` installs a VX template into the current directory rather than creating a new child directory.

```bash
mkdir existing-project
cd existing-project
vx init --template basic
```

## Options

```text
-t, --template <template>      default: basic
-pm, --package-manager <pm>    npm | pnpm | yarn | bun
--library                      initialize the library template
```

When the package manager is not supplied, `init()` uses the same invocation-based detector used by scaffolding.

## Non-destructive behavior

`initializeProject()` computes every template destination before installation. If a destination already exists, or an ancestor file blocks a required directory, initialization fails before VX replaces user files.

Files are moved from a temporary staging directory into the target. If installation fails after moving some files, the implementation removes the files/directories it created where that is still safe.

`vx init` intentionally has no overwrite flag in the current command surface.
