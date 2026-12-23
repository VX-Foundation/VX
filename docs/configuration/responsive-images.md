# Responsive image build configuration

The preferred application-level path is the official `Image` widget with `responsive: true` for a literal local source under `public/`; production builds discover those requests automatically. `build.assets.responsiveImages` is the advanced configuration for an explicit transform matrix or for overriding an automatically discovered source.

```ts
build: {
  assets: {
    responsiveImages: [
      {
        source: 'public/images/hero.png',
        widths: [640, 960, 1440],
        formats: ['avif', 'webp'],
        quality: 82
      }
    ]
  }
}
```

## Contract

Each entry requires:

- `source: string` — safe project-relative file path;
- `widths: number[]` — non-empty array of positive safe integers.

Optional:

- `formats` — any non-empty combination of `avif`, `webp`, `png`, `jpeg` when present;
- `quality` — finite number from 1 through 100.

An explicit entry for the same source takes precedence over automatic Image discovery. The configuration describes requested build transforms; it never invents responsive layout semantics in Visual. Rendered sizing, fit, positioning and corners remain Visual responsibilities.
