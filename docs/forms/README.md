# VX Forms and Progressive Enhancement

VX forms use one compiler-owned contract for native HTML submission, enhanced client submission, server validation, Router redirects, Render Fabric invalidation, upload lifecycle, accessibility, and request security.

A form does not require JavaScript to submit. When client runtime is present and `enhance` is enabled, VX intercepts the same native form and upgrades submission without changing the server contract.

## Documents

- `progressive-enhancement.md` — JavaScript-off and JavaScript-on execution paths.
- `validation-errors-and-focus.md` — field errors, summaries, ARIA, flash restoration, and focus.
- `redirects-and-invalidation.md` — Router-native redirects and query/tag/Render Fabric invalidation.
- `uploads-progress-and-cancellation.md` — multipart files, progress, abort ownership, and replacement submissions.
- `security-and-native-submission.md` — CSRF, method override, return routing, redaction, and body limits.
- `compiler-runtime-contract.md` — compiler, forms, runtime, and Router ownership boundaries.
- `testing-and-troubleshooting.md` — conformance gates and failure diagnosis.
