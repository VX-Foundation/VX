# Project paths: `root`, `srcDir`, and `outDir`

VX uses three primary project path concepts.

## `root`

`root` is runtime-resolved by Core from the directory passed to the command/API. It is present in the resolved `VXConfig`, but application authors normally do not set it in `vx.config.ts`.

## `srcDir`

Default: `src`.

```ts
export default defineConfig({
  srcDir: 'app'
});
```

The router/bundler derives the pages directory from this value as `<srcDir>/pages`.

## `outDir`

Default: `dist`.

```ts
export default defineConfig({
  outDir: 'build'
});
```

During build normalization, `outDir` is resolved inside the project root. It cannot escape the root and cannot equal the project root itself.

## Path safety

Build validation rejects absolute or traversal-based project-relative directories for `srcDir`, `outDir`, and `build.assets.publicDir`. The resolved public directory also cannot live inside the output directory.

Examples rejected by the build validator include paths equivalent to:

```text
../dist
/absolute/path
.
```

for fields where the project root itself is not allowed.

## Current validation timing

`loadConfig()` normalizes `srcDir` and `outDir` but does not run the full bundler path validator by itself. The destructive build path validates before output mutation. Development components have their own path handling, so use safe project-relative directories consistently rather than relying on a later failure.
