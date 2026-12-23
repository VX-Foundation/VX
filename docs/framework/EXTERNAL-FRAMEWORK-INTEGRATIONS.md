# External framework integrations

VX supports four deliberate application profiles. They are separate contracts, not interchangeable syntax modes inside one project.

## Pure VX

Pure VX uses the VX compiler, runtime, router, forms, Render Fabric, widgets and deployment stack without any external-framework Optional Library. No React, Vue or Svelte toolchain is loaded.

## React integration

Install only `@vx-foundation/react`. The official Optional Library encapsulates the React runtime, React DOM and Vite integration required by VX. Application authors do not manually assemble those dependencies. `.tsx` and `.jsx` sources are owned by this adapter and are consumed through VX external-island boundaries.

## Vue integration

Install only `@vx-foundation/vue`. The official Optional Library encapsulates Vue and its SFC/Vite integration. `.vue` ownership remains outside the VX compiler core and enters through the neutral adapter contract.

## Svelte integration

Install only `@vx-foundation/svelte`. The official Optional Library encapsulates Svelte and its compiler/Vite integration. `.svelte` ownership remains outside the VX compiler core and enters through the neutral adapter contract.

## Existing projects

Legacy projects should use `vx migrate . --external-framework --write`. VX detects the single external source family in the project and adds only the matching official VX integration. Mixed external frameworks are rejected rather than merged into one application toolchain.

## Shared VX contracts

Router, Forms, Render Fabric, SSR orchestration, hydration scheduling, diagnostics and neutral DevTools observability remain VX-owned. Integration packages implement framework-specific compilation and mounting behind the `ExternalFrameworkAdapter` boundary.
