# Precedence and configuration ownership

VX has several precedence layers. Understanding them avoids configuration that appears to be ignored.

## Project file discovery

Only the first existing candidate wins:

```text
vx.config.ts
vx.config.mts
vx.config.js
vx.config.mjs
```

There is no merge between these files.

## Core normalization

Authored fields win over Core defaults. Special cases include:

- `site` fills `seo.siteUrl` only when SEO does not set `siteUrl`;
- organization governance can narrow/effectively replace project plugin and Design System security policy;
- top-level `styles: string[]` is normalized to static `StyleConfig`.

## Plugin orchestration

A successfully activated plugin that is authorized to register an adapter can override the project adapter for build orchestration.

## Build API/CLI overrides

Core calls the bundler with:

```text
config.build
then
programmatic/CLI overrides
```

so overrides win for the same property.

## Route and page ownership

Project configuration does not override route-local routing policies or page/layout `#meta` by simply duplicating concepts. Each subsystem defines its own merge rules; for example SEO resolves app defaults with layout/page metadata, while Router owns route render/hydration/cache policies.
