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

## A component that fails

A React, Vue or Svelte component that fails while it is put on the page does not take the page with it. VX removes what is left of the component, puts the fallback of the island back and goes on: everything VX rendered around it keeps working.

```vx
External { component: Chart props: { range: "30d" } client: "load" Text("The chart is not available.") }
```

When `Chart` throws, the visitor sees `The chart is not available.` in its place. The host element carries `data-vx-external-status="error"`, so a stylesheet or a test can tell the state. The error is written to the browser console with the code `VX_EXTERNAL_ISLAND_ACTIVATION_FAILED`, the source of the component and the original error, and DevTools shows the island with the status `error`.

The rule is the same for the three integrations, and the VX runtime does not know which one is in use: an integration either throws while it mounts the component or reports the failure through the `onError` option of its mount contract. React renders after the mount call returns, so `@vx-foundation/react` reports what React could not hand to an error boundary of the component. Vue gives the error to the handler of its application, so `@vx-foundation/vue` removes the application and throws. Svelte throws from the mount itself.

This covers the failure of a component while it appears. An error raised later inside a component that stays on the page, in a click handler for example, is handled by the framework of that component as before.
