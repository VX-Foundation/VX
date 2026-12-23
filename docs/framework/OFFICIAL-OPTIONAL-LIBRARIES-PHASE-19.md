# Official Optional Libraries — Phase 19 documentation and release contract

Phase 19 closes the feature as a release contract rather than only an implementation.

Each of `@vx-foundation/react`, `@vx-foundation/vue`, and `@vx-foundation/svelte` must ship implementation, tests, canonical documentation, `apps/docs` coverage, examples, diagnostics, neutral External Framework DevTools compatibility, and a release gate. Documentation must distinguish Pure VX, React integration, Vue integration and Svelte integration and must not require application authors to manually assemble framework/runtime/compiler dependencies already encapsulated by the official package.

The canonical integration guide is `docs/framework/EXTERNAL-FRAMEWORK-INTEGRATIONS.md`. Package documentation remains under `docs/framework/` and `apps/docs/src/pages/packages/{react,vue,svelte}`.

`pnpm verify:optional-libraries:phase19` fails if any required release evidence disappears or if the integration guide starts teaching manual installation of encapsulated ecosystems.
