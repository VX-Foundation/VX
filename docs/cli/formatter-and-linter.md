# `vx format` and `vx lint`

VX exposes a canonical `.vx` formatter and a lint command that combines compiler diagnostics with canonical formatting policy.

## `vx format [target]`

```bash
vx format src
vx format src --check
```

`--check` reports files that would change and fails when formatting changes are required without writing them.

The formatter first processes the selected files. If any file has formatter-level error diagnostics, the command throws before applying the queued formatting changes. This gives the formatter an all-selected-files validation barrier before writes.

## `vx lint [target]`

```bash
vx lint src
vx lint src --fix
```

Lint reports compiler errors/warnings and also reports non-canonical formatting as `VX_LINT_FORMAT`.

`--fix` only applies safe canonical formatting when the formatter itself has no error diagnostic for that file. It does not rewrite arbitrary semantic/compiler errors.

## Current exit-status nuance

The current implementation throws for accumulated lint issues only when `--fix` is **not** set:

```text
issues > 0 and no --fix  → non-zero
issues > 0 with --fix    → current function does not throw at its final gate
```

That means unresolved compiler diagnostics can still be printed during `vx lint --fix` without the final `VX lint failed` exception. CI should currently run a separate `vx check`/non-fix lint gate rather than treating `vx lint --fix` as proof that the project is clean.
