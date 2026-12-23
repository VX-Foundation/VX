# Server code generation

Server codegen imports request-scoped rendering primitives from `@vx-foundation/runtime/server` and emits server setup, server actions, metadata resolution, component rendering, content composition, store/context acquisition, and cleanup.

Generated component renderers use the `ServerRenderContext` supplied by the Router/server runtime. Queries go through the context query facility; server actions are registered with transport contracts; rendered components use comment/range markers where structural identity, islands, or nested components need them.

SSR state and derives are request-local values. Browser lifecycle/effect semantics are not kept alive after the request finishes. Cleanup stacks and component scopes are registered with the server render context so request resources are disposed deterministically.
