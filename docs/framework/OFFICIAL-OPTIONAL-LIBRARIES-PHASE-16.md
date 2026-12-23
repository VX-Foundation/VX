# Official Optional Libraries — Phase 16 compatibility matrix

## Fidelity note

This document describes the repository after Phase 16. Phases 0–15 already extracted React, Vue and Svelte, removed compiler/bundler autodetection, isolated dependencies, consolidated SSR/hydration ownership, added neutral DevTools and hardened the adapter boundary. Phase 16 does not add a new framework feature; it makes compatibility evidence a release contract. Migration of legacy projects remains **Phase 17**.

## Compatibility invariant

`Pure VX`, `VX + React`, `VX + Vue`, and `VX + Svelte` are tested as four separate application profiles. No matrix cell is satisfied by installing multiple external frameworks in one application.

The governed scenarios are development startup, HMR, production build, source maps, SPA output, SSR, External Islands, hydration, lazy hydration, error handling, Router navigation, Forms, Render Fabric, diagnostics, DevTools and the restricted security boundary.

## Three evidence layers

Phase 16 deliberately separates evidence:

1. **Architecture/source gate** — always runnable from the source package. It verifies matrix completeness, package contracts, conflict rejection, CI wiring and release requirements.
2. **Installed matrix** — runs after `pnpm install --frozen-lockfile` and a real workspace build. It exercises the four profiles and the native optional-library adapters with their actual technical dependencies.
3. **Real browser E2E** — runs Playwright against Chromium, Firefox and WebKit and verifies navigation plus the browser-side External Island lifecycle.

The source-only archive does not claim that layers 2 and 3 ran locally when dependencies or browsers are unavailable.

## Stable release gate

Stable requires both installed and browser evidence. The release pipeline sets `VX_OPTIONAL_LIBRARIES_INSTALLED_MATRIX_VERIFIED=true` only after the installed matrix succeeds and `VX_OPTIONAL_LIBRARIES_BROWSER_E2E_VERIFIED=true` only after the real-browser suite succeeds. `verify:optional-libraries:phase16 --stable-evidence` fails closed if either proof is absent.

## Negative matrix

The suite rejects React+Vue, React+Svelte, Vue+Svelte and all-three installations. It also checks cross-owned source imports and dependency-isolation leaks. The correct result is a deterministic conflict/ownership diagnostic, never implicit activation or a second toolchain.

## VX sovereignty

Router, Forms and Render Fabric remain VX-owned in every profile. The matrix verifies that enabling an external adapter changes only the External Island implementation boundary; it does not replace routing, mutation handling, cache invalidation, server lifecycle or application hydration scheduling.

## Browser contract

The real-browser configuration uses `Desktop Chrome`, `Desktop Firefox`, and `Desktop Safari` (WebKit). Tests run serially because they start isolated preview servers for the generated profile applications and must not share ports or framework state.

## Phase 17 boundary

Phase 16 does not migrate an existing legacy project. Automatic detection of old `.tsx`, `.vue` or `.svelte` usage and adding exactly one official integration remains **Phase 17**.

## Release gate

The phase delivers implementation, tests, `docs/`, `apps/docs`, examples, diagnostics, DevTools coverage through the common protocol, and a Stable release gate. The machine-readable sources are `phase16-compatibility-matrix.json` and `phase16-compatibility-matrix-contract.json`.
