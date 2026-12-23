# Tooling and editor integration

The registry generator emits metadata used by compiler tooling and editor/snippet surfaces. Widget names, contracts and native mapping should therefore be changed at the canonical source, not patched in individual consumers.

Useful generated/public metadata includes:

```ts
PRIMITIVE_NAMES
WIDGET_REGISTRY
PRIMITIVE_SOURCES
PRIMITIVE_CONTRACT_SOURCES
```

Language tooling can use this data for completion, hover/reference information and validation. The generated documentation itself is another registry consumer.

After changing a widget contract, run the repository's widget generation/check/lowering verification commands before release.
