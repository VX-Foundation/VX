# Runtime troubleshooting

## Effect keeps running after a component disappears

Ensure the effect is owned by the component cleanup stack or explicitly disposed. For custom runtime integrations, register cleanup with a `ResourceOwner` or cleanup stack.

## Query never executes

Check `enabled`, `networkMode`, online state, execution side, and whether the resource was disposed before an offline-paused request resumed.

## `persist: true` did not survive reload

That flag alone does not install persistent storage. Use `@vx-foundation/data` persistence infrastructure or an application adapter.

## Offline action does not queue

Provide an `ActionQueue` and use `networkMode: 'offline-first'`. Runtime does not create a default durable queue.

## Hydration mismatch

Collect hydration diagnostics and inspect source ids/markers. `throw` is the strict recovery mode; non-throw modes currently rely on generated patch/fallback paths rather than a completely distinct replace engine.

## Memory/leak concerns

Enable leak detection in development, inspect ownership snapshots, and verify component/query/store/action cleanup. External resources not registered with runtime ownership require their own diagnostics.
