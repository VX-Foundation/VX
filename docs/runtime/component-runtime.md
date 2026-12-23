# Component runtime

Compiled `.vx` components use wrapper-free component ranges, explicit scopes, cleanup stacks, outputs, projected content, Visual parts, forwarded bindings, and refs.

A `ComponentFactory` accepts props, runtime, output handlers, content providers, Visual part overrides, and creation options and returns a `ComponentInstance` with a root node/range, optional context/handle, optional `mount()`, and mandatory `dispose()`.

`ComponentHandle` exposes `nodes()`, `firstElement()`, and `focus()` without requiring every custom component to introduce a wrapper element.

Application code should normally define component contracts in `.vx`; the low-level factory API is primarily compiler and library infrastructure.
