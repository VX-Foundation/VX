# Configuration framework contract

This manual is tied to implementation, not to intended future behavior.

## Authoritative implementation points

- `packages/types/src/config.ts` — public project/nested configuration types.
- `packages/core/src/config.ts` — config discovery, Core defaults, SEO/site integration, organization-policy application.
- `packages/core/src/index.ts` — dev/build/preview orchestration and override precedence.
- `packages/bundler/src/build/options.ts` — normalized build defaults, target selection, path containment.
- `packages/bundler/src/build/validation.ts` — runtime validation before build mutation.
- `packages/bundler/src/dev-server.ts` — dev-server options actually consumed.
- `packages/core/src/preview.ts` — preview host/port and output behavior.
- `packages/bundler/src/adapters/registry.ts` — official adapter capabilities/names.
- Plugin, SEO, Design System, governance, and asset packages — nested subsystem semantics.

## Fidelity rules

Documentation must change when any of these happen:

1. a public `VXConfig` or documented nested field is added/removed;
2. a build enum/default changes;
3. config filename discovery changes;
4. Core changes precedence or forwards a new server field;
5. adapter defaults/official names change;
6. a validation/safety boundary changes.

## Current known limit kept explicit

`ServerConfig.host` exists and survives `loadConfig()`, but current Core `dev()` does not pass it into the development server. This manual therefore does not claim that `server.host` controls `vx dev` today.

Likewise, no top-level `env`, `alias`, `resolve`, or `typescript` field is documented because the current public `VXConfig` does not define those contracts.
