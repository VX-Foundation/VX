# Official Optional Libraries — Phase 11 create-vx selection

## Fidelity note

This document describes the repository **after Phase 11**. Phases 8 and 9 already removed compiler and bundler autodetection, and Phase 10 already enforces dependency isolation. Phase 11 changes project creation only: it does not implement the cross-integration import diagnostics reserved for Phase 12, the final SSR/hydration consolidation in Phase 13, or the External Framework DevTools inspector in Phase 14.

## User creation contract

`create-vx` remains a thin entrypoint over the official VX CLI. A newly created application has one explicit external-framework state:

- `Pure VX` — default;
- `React` — adds `@vx-foundation/react`;
- `Vue` — adds `@vx-foundation/vue`;
- `Svelte` — adds `@vx-foundation/svelte`.

Interactive creation presents **Pure VX first and as the default**. Non-interactive creation, including `--yes`, also defaults to Pure VX when no external framework is specified.

The command-line form is:

```bash
npm create @vx-foundation/vx@next my-app -- --external-framework pure-vx
npm create @vx-foundation/vx@next my-app -- --external-framework react
npm create @vx-foundation/vx@next my-app -- --external-framework vue
npm create @vx-foundation/vx@next my-app -- --external-framework svelte
```

The underlying `vx new`, `vx create`, and `vx init` commands share the same `--external-framework <integration>` contract.

## Pure VX remains the source-template invariant

The raw templates in `packages/cli/templates/basic`, `starter`, `fullstack`, and `library` remain Pure VX. There are no React/Vue/Svelte copies of each template. The scaffolder copies the selected VX template first, then applies the selected optional integration to the generated manifest transactionally.

This avoids maintaining twelve framework-specific template forks and keeps the default VX experience independent of external toolchains.

## Generated manifest invariant

Pure VX adds no external-framework dependency.

For an integrated application, the generated `package.json` receives exactly one package:

```json
{
  "dependencies": {
    "@vx-foundation/react": "^0.2.0"
  }
}
```

or the equivalent Vue/Svelte official package.

The application **does not manually add** `react`, `react-dom`, Vue compiler/runtime packages, Svelte runtime/compiler packages, or Vite plugins. Those dependencies remain encapsulated by the selected Official Optional Library under the Phase 10 dependency-isolation contract.

## One external framework per application

Project creation cannot select multiple external integrations. The legal states remain:

```text
Pure VX
VX + React
VX + Vue
VX + Svelte
```

The Phase 3 `VX_EXTERNAL_FRAMEWORK_CONFLICT` invariant remains authoritative for invalid manifests containing multiple integrations.

## create-vx remains thin

`@vx-foundation/create-vx` does not depend on React, Vue, Svelte, their runtimes, or their Vite plugins. It resolves `@vx-foundation/cli`, normalizes the command to `create`, and forwards the user's arguments. Framework-choice logic belongs to the CLI scaffolding layer.

## Generated README

The generated project README records the selected state. Pure VX explicitly says that no external framework library is installed. An integrated project records only the official package identity and reiterates that Router, Forms, Render Fabric, server/runtime, and the External Island lifecycle remain VX-owned.

## Fail-closed selection

Unsupported values such as:

```bash
vx create app --external-framework angular
```

are rejected before project installation with the Phase 11 selection error. No fallback framework is guessed and no package is installed automatically.

Governed diagnostics include:

- `VX_EXTERNAL_FRAMEWORK_SELECTION_INVALID`;
- `VX_EXTERNAL_FRAMEWORK_CONFLICT`;
- `VX_EXTERNAL_DEPENDENCY_LEAK`;
- `VX_CREATE_VX_PHASE11_RELEASE_CONTRACT_MISSING`;
- `VX_CREATE_VX_PHASE11_TEST_FAILURE`.

## Phase 12 boundary

Phase 11 does **not** yet implement the final import-specific diagnostics. A Pure VX project importing an external source, or a React-integrated project importing a source owned by another adapter, is governed next by Phase 12. That phase will add the detailed file/integration/active-integration/correction diagnostics without changing the P11 creation contract.

## Release gate

Phase 11 is accepted only when the repository proves all of the following:

1. Pure VX is the default in interactive and non-interactive creation.
2. `new`, `create`, and `init` expose the same explicit option.
3. All four raw source templates remain Pure VX.
4. Every template composes with each single external integration without template forks.
5. Generated manifests contain only the selected official integration.
6. Phase 10 detects no encapsulated technical-dependency leak.
7. Invalid external-framework values fail before a project is committed.
8. `@vx-foundation/create-vx` remains a thin forwarder.
9. P0–P10 release contracts continue to pass.
10. `docs/`, `apps/docs`, examples, diagnostics, tests, and the release contract all describe the same behavior.
