# Visual framework contract

This manual is required to match the framework source. The canonical implementation boundaries are:

- `packages/types/src/config.ts` — `StyleMode`, `StyleConfig`, and project configuration;
- `packages/types/src/view.ts` — Visual AST, resolved IR, Design System projection, style chunks, and `VisualProgramIR`;
- `packages/language/src/view-role-parser.ts` — role, state, keyframe, pseudo, selector, and raw-CSS grammar;
- `packages/compiler/src/analyze/visual-roles.ts` — role attachment and category invariants;
- `packages/compiler/src/visual/catalog.ts` — built-in roles;
- `packages/compiler/src/visual/properties.ts` — supported Visual property vocabulary and CSS lowering;
- `packages/compiler/src/visual/resolver-media.ts` — supported conditions and responsive lowering;
- `packages/compiler/src/visual/resolver.ts` — source precedence, composition, static/dynamic classification, and Visual IR construction;
- `packages/compiler/src/visual/resolver-css.ts` — static CSS, themes, keyframes, pseudo/selector emission;
- `packages/compiler/src/visual/token-contract.ts` — design-token/resource compatibility;
- `packages/compiler/src/components/contract.ts` and `components/validation-contracts.ts` — compiled Visual-module classification and restrictions;
- `packages/compiler/src/components/context.ts` / `resolver.ts` — named Visual-role imports;
- `packages/compiler/src/codegen/dom-emitter.ts` — client dynamic Visual effects;
- `packages/compiler/src/codegen/server.ts` — SSR dynamic style emission;
- `packages/runtime/src/visual.ts` — runtime Visual intent, semantics, state, and dynamic property application;
- `packages/runtime/src/styling.ts` — generic style-chunk utilities;
- `packages/bundler/src/plugin.ts` — virtual CSS modules, foundation CSS, dev Visual CSS, browser imports, and HMR invalidation;
- `packages/bundler/src/build/options.ts` — `styles.files` normalization/security;
- `packages/bundler/src/dev-server.ts` — development document stylesheet ordering.

## Fidelity rules

Documentation must not claim a Visual property, role, condition, pseudo, selector combinator, style mode, module behavior, or runtime lowering that does not exist in these sources.

Generated references must continue to derive their property/role/condition counts from compiler registries.

When a framework change alters Visual behavior, the implementation, tests, this manual, generated `apps/docs` pages, and the Visual documentation verification gate are one release contract.

## Current boundaries that must remain explicit

- `StyleMode` is currently only `static`.
- Compiled Visual modules export roles; they are not global CSS files and do not render widgets.
- A widget/part supports at most one structural and one semantic role.
- Dynamic values are supported in base role properties but not in `when` states.
- Local keyframe blocks are emitted with generated names, but source-level automatic binding to `animationName` is not currently implemented.
- Raw CSS is an explicit bypass of typed Visual property lowering.
- Design System selective incremental recompilation is not yet dependency-proven; current Design System changes can force broad invalidation/full reload.
