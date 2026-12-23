# Official Optional Libraries — Phase 17 migration

Phase 17 makes migration from the legacy built-in framework recognition explicit and predictable. Existing projects are never silently reinterpreted.

## Migration diagnostic

`vx dev` and `vx build` scan project source ownership before execution. A project containing `.tsx`/`.jsx`, `.vue`, or `.svelte` sources without the matching official VX library fails with `VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED`. Mixed external-framework source families fail closed with `VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT`.

## Automatic migration

Run `vx migrate . --external-framework --write`. VX detects the single framework actually present and adds only its matching integration: `@vx-foundation/react`, `@vx-foundation/vue`, or `@vx-foundation/svelte`. The official library owns its encapsulated compiler/runtime/toolchain dependencies; application authors do not manually assemble the external framework ecosystem.

Pure VX projects are unchanged. Projects already using the correct official integration are unchanged.

## Release gate

`pnpm verify:optional-libraries:phase17` proves detection, fail-closed ambiguity, CLI preflight, and the one-library migration contract.
