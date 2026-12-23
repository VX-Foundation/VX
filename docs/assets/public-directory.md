# The `public/` directory

`build.assets.publicDir` selects the application public directory. The default is `public`.

```ts
export default defineConfig({
  build: {
    assets: {
      publicDir: 'public'
    }
  }
});
```

The path must be project-relative, must remain inside the project root, cannot be the project root itself, and cannot live inside `outDir`.

## URL mapping

A file such as:

```text
public/images/logo.svg
```

has a stable public representation at:

```text
/images/logo.svg
```

when the selected publication mode includes preserved paths.

## Symlinks

The production asset walk refuses symbolic links anywhere in the public tree. This prevents a public directory from becoming an accidental escape hatch into files outside the intended tree.

## Sensitive files

The pipeline refuses sensitive directories and common secret/key material before copying output. See the security chapter for the exact policy.
