# Compiler and runtime contract

The VX compiler owns the connection between declarative forms and the forms/runtime/Router subsystems.

Client codegen binds a generated `Form` element with `bindFormElement()` and passes Router navigation plus RuntimeContext invalidation capabilities. Server codegen emits the native form attributes, CSRF field, return-route field, method override, field accessibility attributes, error summary, and request-restored form state.

Ownership is deliberately split:

- `@vx-foundation/forms` owns schemas, controller state, validation, enhancement, accessibility, upload lifecycle, and server form execution.
- `@vx-foundation/runtime` owns request-local QueryClient state and normalized invalidation application.
- `@vx-foundation/router` owns route recovery, Post/Redirect/Get, flash restoration, Router navigation, and Render Fabric invalidation.
- `@vx-foundation/compiler` connects `.vx` declarations and form widgets to those public contracts.

Applications should not reproduce this wiring with custom fetch handlers merely to obtain progressive enhancement. Use custom transport only when the application intentionally opts out of the framework form execution contract.
