# Rendering and Hydration

VX rendering is a policy-driven pipeline for client execution, server rendering, static materialization, hydration, streaming delivery, and Render Fabric reuse. The complete, implementation-audited manual lives in [`docs/rendering/README.md`](../rendering/README.md).

## Current route policies

The public router currently exposes:

- `render: client | server | static`;
- `generation.mode: dynamic | static | incremental`;
- `hydration: full | islands | none`;
- `streaming: blocking | stream`.

These policies are separate. For example, island hydration is not a render mode, and streaming is not a hydration strategy.

## Important current boundaries

- Compiler-generated islands currently use the runtime default `load` activation strategy. The runtime also contains `lazy`, `idle`, `visible`, and `interaction` strategies, but the compiler does not currently expose them as declarative component syntax.
- Resumable boundaries exist as low-level runtime APIs, but the compiler and generated browser entry do not currently activate them automatically.
- `hydration: none` omits normal application hydration state and the client module entry; streamed routes can still require the nonce-protected stream patch bootstrap.
- The hydration recovery type contains `patch`, `replace`, and `throw`, but the current mismatch path only guarantees a distinct behavior for `throw`; `replace` is not yet a separate automatic recovery algorithm.

For server state serialization, static adapter output, adapter capability checks, hydration diagnostics, security headers, CSP, cache rules, and the exact runtime APIs, use the complete Rendering manual.
