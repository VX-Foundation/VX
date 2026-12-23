# Diagnostics

Every VX diagnostic has a code, message, severity, and source span, with optional suggestion/notes.

Parser codes are stable numeric families (`VX1001`–`VX1224`). Compiler semantic diagnostics use descriptive families such as `VX_COMPONENT_*`, `VX_QUERY_*`, `VX_VISUAL_*`, `VX_A11Y_*`, `VX_FORM_*`, and partition/security codes. TypeScript diagnostics mapped from the virtual program use `TS<code>`.

Parser recovery attempts to continue after local syntax errors. Compiler/project compilation collects source diagnostics and omits artifacts for invalid modules rather than silently lowering invalid semantics.
