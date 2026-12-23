# Validation, errors, and focus

Server validation is authoritative. Enhanced client validation may provide earlier feedback but does not replace server schema validation.

Field failures are associated with controls by field path. VX applies `aria-invalid`, links field messages with `aria-describedby`, and renders `FieldError`/`ErrorSummary` from the same form snapshot.

## JavaScript enabled

After a failed enhanced submission, VX focuses the first invalid field. If the failure has no field issue, focus falls back to the form-level error or error summary when present. Live-region announcements remain bounded to form results rather than ordinary debug output.

## JavaScript disabled

After Post/Redirect/Get, flash state restores safe submitted values and validation errors. `serverFieldAttributes()` marks only the first invalid field with native `autofocus` when `focusErrors` is enabled. A form-level failure can receive autofocus when there are no field errors.

Sensitive schema fields, file values, and VX internal fields are not persisted into flash state.

Set `focusErrors: false` only when the application intentionally owns an equivalent focus strategy.
