# Uploads, progress, and cancellation

`File` fields use the same form contract as scalar fields. Native submission uses `multipart/form-data`; enhanced submission sends the same `FormData` and uses the upload-capable enhanced request path whenever a file is present.

The `FormController` owns enhanced request lifecycle state. During an upload its snapshot can expose structured progress:

```ts
controller.snapshot.progress
// { loaded, total?, ratio? }
```

`controller.cancel()` aborts the active enhanced HTTP request as well as controller-owned validation/submission work. Starting a replacement enhanced submission cancels the previous active request, preventing two submissions from competing for one controller lifecycle.

Progress is not a security signal. Server body limits, schema `File` rules such as `maxSize`, `mime`, and `extension`, authorization, and CSRF remain authoritative.

Cancellation is best-effort at the transport boundary: once a server-side operation has irreversibly committed, aborting the browser request cannot undo that external side effect. Server actions that require transactional rollback must implement it at the data/service layer.
