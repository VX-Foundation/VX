# Configuration troubleshooting

## `vx.config.ts` appears ignored

Check that it is at the project root passed to the VX command. If several supported config filenames exist, remember the fixed discovery order: `.ts`, `.mts`, `.js`, `.mjs`; only the first one is loaded.

## `root` inside the file has no effect

This is expected. The resolved root comes from the command/API root argument.

## `server.host` does not change `vx dev`

This is a current framework limitation. The field is typed and preserved by `loadConfig()`, but Core does not yet forward it to the dev-server API. Do not treat it as operational until that wiring is implemented.

## `server.port` does not change `vx preview`

Preview has separate `--host` and `--port` options and defaults to `127.0.0.1:4173`.

## Static style file is rejected

`styles.files` entries must be safe project-relative regular files inside the root. Symlinks and missing files are rejected at build normalization.

## Static target fails

Ensure targets include all three of:

```text
browser
server
static
```

## Library build fails with application targets

Use `targets: ['library']` alone.

## Public directory is rejected

`build.assets.publicDir` must stay under the project root, cannot be the root itself, and cannot be inside `outDir`.

## SEO base URL is unexpected

An explicit `seo.siteUrl` wins over top-level `site`.

## Plugin cannot activate

`integrations` is only the activation list. The plugin still must satisfy exact grants, execution/source policy, manifest compatibility, permissions, integrity/signature rules, and any organization ceiling.
