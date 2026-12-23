# Schema and form semantic analysis

`validateForms()` builds per-component schema/form maps and validates their static contract before codegen.

Important current rules include:

- duplicate schemas, fields, rules, or forms are errors;
- schema field types must be supported primitives, `List<T>`, `File`, or another schema in the same component;
- schema cycles are rejected;
- each rule must be legal for the field type and use the correct argument arity;
- form option names are closed;
- `initial` is required;
- `method`, authorization, CSRF, validation phases, booleans, and step maps are statically validated where required;
- a configured form action must resolve to a server-owned action with the expected arity/schema parameter.

This is a compiler contract, not a browser-only validation layer. The server/forms runtime later enforces request-time parsing, authorization, CSRF, and validation behavior.
