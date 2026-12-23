# Library build configuration

Use the `library` target with `build.library` to package VX components/modules as a library.

```ts
build: {
  targets: ['library'],
  library: {
    entry: [
      'src/components/Card.vx',
      'src/modules/labels.vx'
    ],
    name: 'AcmeUI',
    formats: ['es'],
    fileName: 'index',
    external: ['some-peer']
  }
}
```

## Fields

- `entry?: string | string[]` — one safe relative path or a non-empty list;
- `name?: string` — library name;
- `formats?: ('es' | 'cjs')[]`;
- `fileName?: string` — file name only, not a path;
- `external?: string[]` — dependencies left external.

## Target isolation

A build containing `library` cannot also contain `browser`, `server`, `edge`, or `static` targets. This is enforced during target normalization.

The library template currently uses the `static` adapter at project level but explicitly selects only the `library` target; target selection, not the adapter name, determines the library build path.
