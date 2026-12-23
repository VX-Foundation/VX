# Rendering framework contract

This manual documents current implementation, not roadmap intent.

## Primary sources of truth

```text
packages/router/src/types.ts
packages/router/src/build/config.ts
packages/router/src/build/scanner-analysis.ts
packages/router/src/build/static-generation.ts
packages/router/src/policy-v2.ts
packages/router/src/runtime/server.ts
packages/router/src/runtime/server-rendering.ts
packages/router/src/runtime/client.ts
packages/router/src/runtime/module.ts
packages/runtime/src/server-platform/render.ts
packages/runtime/src/server-platform/document.ts
packages/runtime/src/server-platform/serialization.ts
packages/runtime/src/hydration.ts
packages/runtime/src/islands.ts
packages/runtime/src/resumable.ts
packages/compiler/src/codegen/server.ts
packages/compiler/src/codegen/server-fragment.ts
packages/compiler/src/codegen/dom-emitter.ts
packages/bundler/src/plugin.ts
packages/bundler/src/adapters/static.ts
packages/bundler/src/adapters/capabilities.ts
```

## Contract rules enforced by this documentation

- Route render policies are exactly `client | server | static`.
- Hydration policies are exactly `full | islands | none`.
- Streaming policies are exactly `blocking | stream`.
- Generation modes are exactly `dynamic | static | incremental`.
- Client rendering skips route server HTML and receives effective full client ownership.
- Server/static rendering uses compiled server modules.
- Islands are compiler-selected from interactive component metadata; current compiled strategy is `load`.
- No-hydration omits state/client entry, while streamed delivery may still need a nonce stream bootstrap.
- Resumable boundaries are low-level runtime functionality, not a current declarative route mode.
- Static deployment executes the server renderer; it is not a second template engine.
- Adapter capability checks are authoritative for streaming/ISR/background/shared-cache semantics.

Any framework change that alters these facts must update the corresponding tests/gates and this manual in the same change.
