# @vx-foundation/interop

> **Stability: internal.** Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Neutral interoperability infrastructure for Foundation VX.

This package owns only framework-agnostic contracts: the External Framework Adapter ABI, Official Optional Library discovery metadata, external-framework application state, external-island lifecycle helpers, serialization boundaries, hydration strategy normalization, JavaScript/TypeScript interop contracts, package resolution, and common diagnostics.

Concrete external framework runtimes, compilers, SSR helpers, HMR implementations, source-map tooling, and Vite integrations do not belong here. They are owned by their corresponding Official Optional Libraries.

The interop package does not infer an adapter from a source-file extension and does not contain a closed list of external framework identities. Adapter identity and source ownership are supplied by registered optional-library metadata and the neutral adapter contract.

Compiler and bundler legacy source selectors are intentionally outside this package and remain scheduled for their dedicated migration phases.
