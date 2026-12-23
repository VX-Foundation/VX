# Security and native submission

VX server forms validate method, authorization, CSRF policy, content type, bounded body decoding, schema rules, and protected field names before executing application logic.

Native HTML supports `POST` directly. VX represents `PUT` and `PATCH` through the reserved `_vx_method` field and validates the override server-side.

For internal generated form endpoints, SSR includes the validated `_vx_return` return-route hint. Enhanced submission also sends the current route in `x-vx-route`. The Router accepts only a same-application route that resolves under the configured base path; it does not trust an arbitrary external redirect target. The `Referer` header remains only a compatibility fallback, so strict `Referrer-Policy` does not break normal form routing.

Reserved `_vx_*` values are framework-owned and excluded from application form values. Flash state redacts sensitive fields, removes framework internals, and replaces file values. Redirect responses carrying flash data use no-store semantics.

Default server form body limits remain enforced even when the browser exposes client-side accept/size hints.
