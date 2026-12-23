# Widget architecture

The widget system has one canonical contract and several generated consumers.

```text
packages/widgets/registry/widgets.mjs
             +
packages/widgets/src/primitives/*.vx
             |
             v
scripts/widgets/generate-widget-registry.mjs
             |
     +-------+---------+----------------+----------------+
     |                 |                |                |
     v                 v                v                v
widgets registry   compiler maps   runtime defaults  tooling/snippets
     |                 |                |                |
     +-----------------+----------------+----------------+
                       |
                       v
                application #view
                       |
             +---------+----------+
             |                    |
             v                    v
         client DOM             SSR HTML
```

The generator verifies that registry entries and primitive source files match exactly, parses the public contract, validates the call property, and emits generated definitions consumed by the compiler and documentation.

## Widget identity

Client and SSR output carry widget identity (`data-vx-widget`) in addition to the native element. This lets runtime/tooling preserve VX semantics without inventing a parallel DOM model.

## Native lowering

A canonical widget has a registry-owned native element. For example `Button` lowers to `button`, `Modal` to `dialog`, `Image` to `img`, and `View` to `div`. The primitive `.vx` source can contain prototype/internal view code, but direct canonical widget lowering is driven by the generated registry/native-element contract; application code must not assume that internal prototype view is instantiated.
