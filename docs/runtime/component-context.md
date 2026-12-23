# Component context and scopes

Context is scoped to the component tree, not stored in a process-global registry.

`createComponentScope(parent)` creates a scope. `provideComponentContext()` publishes one name once per scope. `acquireComponentContext()` walks ancestors and returns a `StateNode` lease.

Borrowed ancestor state is not disposed by a child. If the provided value was a plain value, the consumer creates and owns a local signal wrapper and releases it with the returned lease.

Context names must match the safe identifier grammar and cannot be `__proto__`, `prototype`, or `constructor`.

Mount callbacks registered with `onComponentScopeMount()` run once the scope is activated by `mountComponentScope()`.
