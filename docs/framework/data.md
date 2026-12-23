# Data and Mutations

VX Runtime owns the universal QueryClient, query resource, action transaction, store, dehydration/hydration, cancellation, invalidation, and server-action client foundations. Application-facing `.vx` `query`, `action`, and `store` declarations compile to those primitives.

For the complete execution contract, including query policies, optimistic rollback, offline queue boundaries, SSR hydration, state/derive/effect, scheduler, ownership, and request runtime, use the [VX Runtime manual](../runtime/README.md).

`@vx-foundation/data` is a separate extension package. It adds persistence, broadcast synchronization, offline mutation queues, infinite data, realtime clients, and hubs on top of the Runtime foundation. In particular, Runtime `QueryPolicy.persist` does not install durable browser persistence by itself.
