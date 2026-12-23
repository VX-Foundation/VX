# Testing and troubleshooting

The repository gate `pnpm verify:forms` checks the Forms Progressive Enhancement 1.0 contract across forms, compiler, runtime, Router, tests, and documentation wiring.

The contract requires coverage for native focus restoration, enhanced request ownership, progress/cancellation, route hints independent of `Referer`, Router-native navigation, client QueryClient invalidation, server Render Fabric invalidation, and compiler wiring.

Browser E2E coverage must exercise both JavaScript-enabled and JavaScript-disabled submission. A production release should additionally exercise validation failure, success redirect, CSRF, method override, multipart upload, cancellation, flash restoration, sensitive-field redaction, double submission, and the deployment adapters used by that release.

When debugging, first identify which side owns the failure: form controller/validation, HTTP transport, registered server form, request runtime invalidation, Router redirect/flash state, or the final rendered field binding. DevTools and structured diagnostics should be preferred over ad-hoc DOM mutation.
