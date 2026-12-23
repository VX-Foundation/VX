# Production and performance

Visual is designed so ordinary static styling has no per-component stylesheet installation cost at runtime.

## Static extraction

Static Visual declarations become CSS and are emitted through Vite. Reusable compiled Visual modules are resolved into consumer CSS rather than shipping a styling interpreter.

## Reactive cost

Only properties that reference reactive graph nodes require client effects. Keep values static when they do not need to change at runtime.

## Conditions

Pseudo-class/media/container state is emitted as CSS whenever possible, so hover/responsive/preference behavior stays in the browser CSS engine rather than creating JavaScript listeners.

## Global CSS discipline

Keep `styles.files` focused on truly global requirements. Large application-specific global stylesheets lose the locality, diagnostics, and component-graph benefits that Visual provides.

## Design Systems

Use token modes and CSS custom properties for theme variation rather than generating separate component implementations. Verified design assets are emitted through the governed asset pipeline.

## SSR/static

Ensure production adapters preserve emitted CSS assets in the application document. The framework's own adapters do this as part of the document/bootstrap contract, including non-hydrated pages.

## Build verification

A release should run the documentation/source gates plus normal VX check/build/test pipelines. Style failures should be treated as compiler/build contract failures, not corrected by client-side emergency injection.
