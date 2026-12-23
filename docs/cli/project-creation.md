# `vx new` and `vx create`

`vx new <name>` creates a new application or library. `vx create <name>` is a direct alias using the same action.

```bash
vx new store --template starter
vx create store --template starter
```

## Options

```text
-t, --template <template>       basic | starter | fullstack | library
-pm, --package-manager <pm>     npm | pnpm | yarn | bun
-y, --yes                       non-interactive defaults
--overwrite                     explicitly replace an existing target directory
--library                       force the library template
```

## Templates

The canonical template registry contains:

```text
basic
starter
fullstack
library
```

`--library` forces `library` even if another template value was supplied.

## Interactive mode

Prompts are used only when stdin/stdout are TTYs and `--yes` is not set. The prompt asks for project name when needed, template, and package manager. It also currently asks about an existing non-empty directory.

## Atomic scaffold

VX copies the selected template into a staging directory, normalizes the manifest/README/configuration, validates required files, then renames the staging directory into the destination. On failure it removes the staging directory and any empty parent directories it created.

Project paths must remain inside the current working directory and must be portable. Absolute paths, traversal, Windows device names, trailing dot/space segments, and invalid path characters are rejected.

## Generated identity

The scaffold replaces application SEO placeholders with a humanized project name. For example `my-elegant-vx-app` becomes `My Elegant VX App` for the initial title, title template, and description.

## Safe `--overwrite` transaction

`vx new --overwrite` and `vx create --overwrite` explicitly opt into replacing an existing target directory. Without that flag/confirmation, an existing target is rejected, including non-interactive runs.

Replacement is transactional: VX builds the new project in staging first, renames the existing project to a temporary backup, promotes the completed staging directory, and only then removes the backup. If promotion fails, VX restores the previous target. Symlink and non-directory targets are refused.

This is a full directory replacement, not a merge. Commit or back up user work before opting into overwrite.
