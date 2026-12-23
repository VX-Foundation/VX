# Hydration runtime

Hydration reconnects generated client behavior to existing SSR DOM using compiler-emitted source ids and comment markers.

`createHydrationRegistry()` indexes VX nodes. `claimHydrationElement`, `claimHydrationText`, and `claimHydrationComment` claim matching server nodes or create fallback nodes where the code path permits.

Recovery modes are `patch`, `replace`, and `throw`, but the current registry has a distinct hard-fail branch only for `throw`; non-throw behavior primarily reports diagnostics and lets generated callers patch/fallback. Do not assume a complete independent `replace` algorithm exists today.

Hydration diagnostic codes include missing/tag/namespace/text/comment mismatches, unclaimed nodes, external mutation, and boundary recovery.

`readHydrationState()` reads the `__VX_STATE__` payload. `installStreamingPatches()` applies deferred stream fragments. `observeExternalDOMMutations()` can report mutation drift during hydration.
