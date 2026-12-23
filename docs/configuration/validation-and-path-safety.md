# Runtime validation and path safety

VX validates build configuration before destructive filesystem work. This matters because JavaScript configuration files are supported and TypeScript types alone cannot be trusted at runtime.

## Validated categories

The build validator checks:

- build mode and targets;
- source-map policy;
- boolean build flags;
- adapter shape;
- chunk budgets;
- dependency optimization;
- assets and responsive images;
- library builds;
- static style configuration;
- favicon paths;
- inline Design System object shape;
- transform/middleware operation identifiers;
- SEO normalization.

## Safe paths

Project-relative directories/files reject absolute paths, `..` traversal, NUL bytes, and invalid file forms according to the field. Static style files additionally must exist, be regular files, and not be symlinks.

`outDir` cannot escape the project root or equal the root. `assets.publicDir` cannot escape/equal the root and cannot be inside `outDir`.

## Numeric bounds

Chunk sizes/counts and responsive widths must be safe positive integers. Image quality must be between 1 and 100. `inlineLimitBytes` may be zero but not negative.

## Specialized validators

Not every subsystem is validated by the bundler's generic build validator. Design System security is validated during Core config loading; SEO has its own normalizer; plugin manifests/grants are validated by the Plugin Kernel/Host; organization policy is verified by governance code.
