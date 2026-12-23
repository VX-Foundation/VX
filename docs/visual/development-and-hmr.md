# Development and HMR

The Vite plugin watches `.vx` component graphs and recompiles affected component artifacts during development.

## Component HMR

After recompilation VX compares HMR signatures. Compatible updates can invalidate relevant virtual component/style modules while preserving compatible runtime state. Incompatible contract changes request a full reload.

The generated development Visual stylesheet module is also invalidated when component artifacts change.

## Design System changes

Design System synchronization is a separate pipeline. The current Design System provider layer can compute revisions/diffs, but a Design System change still invalidates the broader application module graph and may cause a full reload. Do not describe Design System updates as dependency-proven selective Visual HMR today.

## Static CSS

Configured `styles.files` are ordinary Vite-served source assets. CSS editing follows Vite's CSS development behavior rather than the Visual role compiler path.

## Diagnostics during development

Visual parser/compiler errors are surfaced with VX diagnostic codes. The Vite plugin promotes the first compilation error into a build/dev error with source file location information.
