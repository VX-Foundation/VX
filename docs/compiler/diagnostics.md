# Compiler diagnostics

Compiler diagnostics use semantic codes rather than only numeric parser ranges. Major families include:

```text
VX_STATE_* / VX_READ_ONLY_*
VX_QUERY_*
VX_FORM_* / VX_SCHEMA_*
VX_COMPONENT_*
VX_VISUAL_*
VX_A11Y_*
VX_RENDER_FRAGMENT_*
VX_CLIENT_* / VX_SERVER_* / VX_ENV_*
VX_PACKAGE_*
```

TypeScript diagnostics mapped from the optional program pass use `TS<diagnosticCode>` and preserve the original `.vx` span where a virtual mapping exists.

Normal user-source diagnostics are collected rather than thrown. `UnsupportedLoweringError` represents a controlled lowering precondition failure with `VX3001`, `VX3003`, `VX3004`, or `VX3005`; project orchestration converts lowering failures into regular `Diagnostic` records.

Diagnostic messages/suggestions are part of developer tooling, but code is the stable identifier to key editor/test behavior on.
