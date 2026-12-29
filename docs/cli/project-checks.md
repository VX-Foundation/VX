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
VX check: <files> files, <typescript files> TypeScript files, <errors> errors, <warnings> warnings.
```

When the target is a folder of a project that has a `tsconfig.json` and its dependencies installed, `vx check` also type checks the TypeScript files that configuration lists (services, controllers, endpoints, `vx.config.ts`) with the TypeScript the project installed, and reports each error as `[TS<code>]`. The part between commas about TypeScript files is omitted when the TypeScript files were not checked.

`vx check` is not a replacement for application tests or production build validation. `vx build` does not type check `.ts` files: run `vx check` before it, as the `verify` script of every template does.
