# Diagnostics and tooling

The scanner accumulates `RouteDiagnostic` objects with code, severity, message, file path, and optional suggestion. Representative diagnostics include route/page/layout/boundary/config collisions, malformed configs, invalid dynamic segments, missing typed parameter props, invalid generation entries, incompatible render/generation/streaming policies, loader/middleware export errors, endpoint errors, and route-shape/name conflicts.

`buildApplicationGraph()` returns diagnostics instead of hiding scanner failures.

Render Fabric adds bounded privacy-safe diagnostics for cache hits/misses, lease contention, invalidation, fragments, payloads, and platform purge integration. The server can expose a development-only `/_vx/devtools/render-fabric` inspector endpoint when explicitly enabled.

Use project-level `vx check`, build, and inspect tooling to validate routing before production deployment.
