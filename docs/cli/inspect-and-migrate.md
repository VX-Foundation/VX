# `vx inspect` and `vx migrate`

## `vx inspect <file>`

`inspect` emits the tooling inspection object as formatted JSON.

```bash
vx inspect src/pages/page.vx
vx inspect src/pages/page.vx --generated
```

`--generated` asks tooling to include generated client/server output in the inspection. If the inspection contains an error diagnostic, the command prints the JSON and then fails.

Inspection is useful for compiler graphs, boundaries, diagnostics, generated output, and advanced debugging without changing source files.

## `vx migrate [target]`

`migrate` applies deterministic migrations implemented by `migrateVXSource()`.

```bash
vx migrate src
vx migrate src --write
```

Without `--write`, a single changed file prints the migrated source. With `--write`, files are updated only when their migration has no manual-review items.

Manual migration items are printed as warnings and cause the overall command to fail. A file that has manual items is not written by the automatic migration path.
