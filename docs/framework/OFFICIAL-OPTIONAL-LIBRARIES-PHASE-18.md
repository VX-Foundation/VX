# Official Optional Libraries — Phase 18 legacy removal

After the official adapters are proven by P16 and migration is available in P17, the legacy ownership paths are permanently removed from the VX execution core.

The governed core is `packages/core`, `packages/compiler`, `packages/bundler`, `packages/runtime`, and `packages/server`. These packages may know the neutral `ExternalFrameworkAdapter`, opaque adapter identities, capabilities and registry metadata, but may not import or depend on React, React DOM, Vue, Svelte, their Vite plugins, or the concrete VX integration packages.

`pnpm verify:optional-libraries:phase18` scans source and package manifests and fails with `VX_EXTERNAL_FRAMEWORK_LEGACY_COUPLING_FORBIDDEN` if concrete coupling returns.
