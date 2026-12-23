# Rendering troubleshooting

## “My server page is empty before JavaScript”

Check `route.json`. `render: "client"` intentionally skips server page/layout HTML. Use `render: "server"` or `render: "static"` if the initial document must contain route content.

## “`hydration: islands` hydrated everything immediately”

Compiler-generated islands currently use the runtime default `load` strategy. `visible`, `interaction`, `idle`, and `lazy` are low-level runtime strategies and are not yet exposed as a declarative component strategy.

## “`hydration: none` still emitted a script”

If the route streams, the script may be the nonce-protected stream patch bootstrap or `data-vx-stream` payloads. `hydration: none` removes the application hydration state and client module entry; it does not disable server streaming transport.

## “Streaming does not stream”

A stream policy alone is not enough. `renderDocument()` creates a real `ReadableStream` only when deferred boundaries were registered. If all work completed synchronously, the response is a complete document.

## “Static dynamic route was not generated”

Generated routes with parameters require explicit `generation.entries` that exactly match the typed parameter contract.

## “Build rejects streaming/ISR on my adapter”

Read `vx.capabilities.json`. VX rejects a deployment when the selected adapter does not prove the required semantics.

## “Hydration mismatch appears”

Use hydration diagnostics to compare expected source id/tag/namespace/text with actual DOM. Third-party DOM mutation before hydration can produce `VX_HYDRATION_EXTERNAL_MUTATION` in island observation paths.

## “I set recovery to replace but behavior looks like patch”

The low-level type includes `replace`, but the current hydration registry only distinguishes `throw` from non-throw mismatch behavior. A distinct automatic replace algorithm is not currently guaranteed.
