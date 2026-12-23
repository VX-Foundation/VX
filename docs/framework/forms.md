# Forms

VX Forms use one compiler-owned contract for native HTML submission and automatic progressive enhancement. The same form schema/action/controller works with JavaScript disabled and with the client runtime enabled.

Core guarantees include server-authoritative schema validation, structured field/form errors, accessible focus restoration, Post/Redirect/Get flash restoration, Router-native enhanced redirects, QueryClient and Render Fabric invalidation, multipart uploads, controller-owned upload progress/cancellation, CSRF, method override, bounded decoding, and sensitive-field redaction.

Use `enhance: true` (the normal enhanced path) to let VX upgrade the native form. Use `enhance: false` when an application deliberately wants native browser submission only.

The complete execution contract is documented in `docs/forms/README.md` and published at `/forms` in the official documentation application.
