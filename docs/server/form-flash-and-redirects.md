# Form flash state and redirects

The Router server preserves failed native server-form values/errors across Post/Redirect/Get through a `FormFlashStore`.

`ServerApplicationOptions` provides `formFlashStore` and `formFlashTtlMs`. If no store is supplied, the implementation uses an in-memory process-local store; multi-instance deployments that require cross-instance redirects must provide a distributed implementation.

Flash state redacts schema fields marked sensitive, removes `_vx_*` internal values, and replaces file values. Redirect responses carrying flash state use no-store semantics.

Generated native forms carry a validated `_vx_return` hint, so normal PRG routing does not depend on the browser sending `Referer`. Enhanced requests carry `x-vx-route`. The Router still validates origin/base path/route membership before accepting a return location.

When `focusErrors` is enabled, the SSR pass after a failed native submission marks the first invalid field with `autofocus`; form-level errors may receive focus when no field error exists. Enhanced submissions perform equivalent focus restoration without a full document reload.
