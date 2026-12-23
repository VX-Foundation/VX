# Server framework contract

This chapter defines the implementation boundaries that documentation and code must keep synchronized.

## Sources of truth

- `packages/server/src/types.ts`
- `packages/server/src/platform.ts`
- `packages/server/src/cookies.ts`
- `packages/server/src/sessions.ts`
- `packages/server/src/body.ts`
- `packages/server/src/security.ts`
- `packages/server/src/authorization.ts`
- `packages/server/src/rate-limit.ts`
- `packages/server/src/endpoints.ts`
- `packages/server/src/environment.ts`
- `packages/server/src/observability.ts`
- `packages/server/src/node.ts`
- `packages/server/src/application.ts`
- `packages/router/src/runtime/server-contract.ts`
- `packages/runtime/src/server-platform/actions.ts`
- `packages/runtime/src/server-platform/csrf.ts`
- `packages/forms/src/server.ts`

## Current truth that must remain explicit

- `@vx-foundation/server` is Node-oriented; Fetch-style Router server execution is the adapter-portable layer.
- memory sessions, rate limiter, form flash, and default Render Fabric stores are process-local.
- `trustProxy` and `trustRequestId` are opt-in.
- session cookies default to secure `__Host-vx-session`.
- body parsers and action/form transports have explicit byte/depth/node limits.
- the package has no built-in ORM/database layer.
- `EnvironmentField.secret` is not automatic secret redaction/management today.
- Node compression helper is gzip-only.
- Node immutable static caching defaults to `/assets/`.

A code change to these contracts requires tests and documentation changes in the same release.
