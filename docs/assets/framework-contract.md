# Assets framework contract

The implementation sources of truth for this manual are:

```text
packages/types/src/config.ts
packages/bundler/src/build/options.ts
packages/bundler/src/build/validation.ts
packages/bundler/src/build.ts
packages/bundler/src/assets/types.ts
packages/bundler/src/assets/pipeline.ts
packages/bundler/src/assets/classify.ts
packages/bundler/src/assets/hash.ts
packages/bundler/src/assets/metadata.ts
packages/bundler/src/assets/optimize.ts
packages/bundler/src/assets/hints.ts
packages/bundler/src/assets/responsive.ts
packages/bundler/src/assets/image-transformer.ts
packages/bundler/src/assets/image-discovery.ts
packages/bundler/src/site-icons.ts
packages/bundler/src/adapters/bootstrap.ts
packages/bundler/src/dev-server.ts
packages/server/src/node.ts
```

## Current truths that documentation must preserve

- default `publicDir` is `public`;
- default public asset mode is `both`;
- default integrity is `sha384`;
- public output walk refuses symbolic links and common secret/key material;
- general optimization is deterministic/lossless and format-limited;
- literal local public `Image` sources with `responsive: true` are discovered automatically; explicit `build.assets.responsiveImages` entries remain advanced overrides; responsive transforms require the optional Sharp path in the official build;
- favicon formats are SVG/PNG/ICO, with PNG-only Apple touch icon;
- favicon candidates are validated but not generated from one master artwork;
- site icons are emitted through document metadata, not hydration;
- no favicon preload is produced;
- the Node adapter currently gives the long immutable static header specifically to `/assets/`, not every root-level hashed public filename.

Any implementation change to these contracts requires the verification script and manual to change in the same release.
