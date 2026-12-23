# Local files and JSON sources

`designSystemProvider.path` is the standard local-source entry point.

## Safe path contract

The path must be non-empty and project-relative. Provider loading and file watching prevent escaping the project boundary.

The watcher additionally refuses symlinks and verifies file identity while reading.

## Supported local JSON

A local JSON file must match the configured provider format:

```text
vx-ir
dtcg
tokens-studio
figma-variables
style-dictionary
```

There is no generic arbitrary-JSON mapper in `designSystemProvider`.

## Watching

Local providers accept `watch?: boolean`; remote providers do not.

The watcher uses a debounced filesystem watcher and a serialized `DesignSystemProviderSession`.

An older in-flight generation cannot publish after a newer source event has begun.

## Import cache

When enabled by policy, local provider semantics can be cached under `.vx/cache/design-systems/`. Cached results are reparsed/revalidated before reuse.
