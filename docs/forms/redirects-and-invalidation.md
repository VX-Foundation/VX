# Redirects and invalidation

Successful form actions participate in the same invalidation model as server actions.

Inside a server action, VX-native `invalidate(name)` and `invalidateTags(tags)` operations are recorded in the request runtime. After the form succeeds, the Router invalidation coordinator propagates those changes through QueryClient and Render Fabric dependencies before the response completes.

For enhanced submissions, normalized invalidation metadata is returned to the browser and `RuntimeContext.applyInvalidation()` updates the browser QueryClient. Redirects then use the VX Router `navigate` capability when a Router runtime is present; the fallback is normal browser navigation.

For native HTML submissions, redirects use HTTP `303` and the next request renders against the invalidated server state.

This keeps both paths aligned:

```text
server action
  -> query/tag invalidation
  -> Render Fabric invalidation
  -> form result
  -> browser QueryClient invalidation (enhanced only)
  -> Router navigation or HTTP 303
```

A form result may also carry normalized `invalidation` metadata. The server merges it with invalidation recorded by the request runtime before returning the result.

## Mutation identity and redirect ordering

Every rendered VX server Form carries `_vx_mutation`. Enhanced transport preserves that value in `x-vx-mutation-id`; unchanged retries keep the same identity, while a new user intent receives a new one. After a successful action, the Router resolves and applies Render Fabric invalidation before the idempotency receipt and response are finalized. Enhanced clients await browser invalidation/cache coordination before navigating; native HTML uses `303` only after server invalidation.

This prevents redirect, revalidation, or a lost response from being interpreted as permission to run the same mutation again. See [Mutation and cache orchestration](../router/mutation-cache-orchestration.md) for the durable-ledger boundary and offline replay contract.
