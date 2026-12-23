# Script semantic analysis

Script semantics validate rules that cannot be reliably enforced by syntax alone.

Current semantic diagnostics cover areas such as:

- duplicate script declarations;
- undeclared identifiers;
- mutation of read-only declarations;
- state mutation outside legal action boundaries;
- const declarations that depend on reactive values;
- derive purity;
- action parameter rules;
- effect cleanup/scope rules;
- query determinism/policy conflicts;
- store key/lifetime/isolation rules;
- server action transportability;
- fragment cache safety.

The compiler uses its own semantic rules even when TypeScript checking is enabled. The TypeScript program pass supplements the language-specific checker; it does not replace VX ownership/partition/data semantics.
