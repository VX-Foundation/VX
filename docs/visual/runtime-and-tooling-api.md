# Runtime and tooling API

Most application authors style through `.vx` source rather than calling runtime styling functions directly. VX still exposes low-level client utilities for integrations and tooling.

From `@vx-foundation/runtime/client` the current public styling/Visual surface includes:

- `attachVisualIntent`;
- `applyVisualSemantics`;
- `setVisualProperty`;
- `setVisualState`;
- `scopeCss`;
- `createCssModule`;
- `installStyleChunk`;
- `extractStyles`;
- `eliminateDeadStyles`;
- `splitStyleChunks`;
- `serializeKeyframes`;
- `StyleLayer`, `StyleChunk`, and `StyleManifest` types.

## Compiler surface

`@vx-foundation/compiler` publicly exports `resolveVisualProgram` through its main/core exports. `analyze()` also returns optional `VisualProgramIR`.

These compiler APIs are infrastructure-level contracts. Application styling should normally remain declarative in `.vx` so the full parser, validation, Design System projection, component graph, and bundler integration remain active.

## Runtime state

`setVisualState(element, state, active)` manages tokens in `data-vx-state`. Some Visual conditions recognize those markers in addition to native/ARIA state selectors.

## Generic style chunks

The runtime style-chunk API can scope, install, select, split, or serialize CSS for advanced integration scenarios. It is not a reason to bypass compiled Visual in ordinary components.
