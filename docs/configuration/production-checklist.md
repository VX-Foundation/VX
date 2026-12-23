# Project configuration production checklist

Before shipping a VX application, verify the project-level contract against the deployment you actually intend to run.

## Paths and output

- Keep `srcDir`, `outDir`, `assets.publicDir`, static styles, responsive image sources, and library entries project-relative and traversal-free.
- Do not place `publicDir` inside `outDir`.
- Confirm the selected output directory is the one your deployment system publishes.

## Adapter and targets

- Select an adapter matching the deployment platform.
- Confirm target compatibility.
- For static generation, include `browser + server + static`.
- For libraries, use `library` alone.

## Build quality

- Keep `deterministic` and `reproducible` enabled unless you have a documented reason not to.
- Choose the intended source-map policy for production.
- Review bundle analysis and set/enforce chunk budgets where appropriate.
- Review asset integrity, optimization, preload, and public asset mode.

## Document identity and discovery

- Set `site`/`seo.siteUrl` for public absolute metadata where required.
- Confirm favicon candidates exist and pass the favicon quality contract.
- Verify private/internal applications use noindex policy **and** real authentication/authorization.

## External trust

- Lock and verify governed Design System sources when required.
- Grant Plugin API capabilities/permissions explicitly.
- Apply organization policy in CI/deployment where enterprise governance requires it.
- Never place secret values directly in project configuration when a subsystem offers a credential reference.

## Command-specific behavior

- Remember `server` is development configuration.
- Configure preview host/port through `vx preview` options.
- Use build CLI/programmatic overrides only for intentional one-run changes; keep durable production policy in `vx.config.ts`.
