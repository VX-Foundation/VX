# `vx check`

`vx check [target]` performs compiler-backed checks for `.vx` files through `@vx-foundation/tooling`.

```bash
vx check
vx check src
vx check src/pages/page.vx
```

If `target` is a file, it must end in `.vx`. If it is a directory, the CLI recursively collects `.vx` files while excluding:

```text
node_modules
dist
.git
.vx
coverage
build
```

For every diagnostic it prints the code, message, file, line, and column. Errors make the command fail; warnings are counted but do not by themselves trigger `VX check failed.`

The summary has the form:

```text
VX check: <files> files, <errors> errors, <warnings> warnings.
```

`vx check` is source/compiler validation. It is not a replacement for TypeScript project checking, application tests, or production build validation.
