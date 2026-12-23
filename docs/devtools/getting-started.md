# Getting started with VX DevTools

VX DevTools requires no application component and no `vx.config.ts` opt-in for the normal development experience. Start the VX development server and open the application in a browser.

## Start development

Run VX directly:

```bash
vx dev
```

or use the project's package-manager script:

```bash
npm run dev
pnpm dev
yarn dev
bun run dev
```

The script must invoke `vx dev`. A different custom server does not automatically receive the VX DevTools browser entry.

## Floating indicator

When the development browser entry starts, VX mounts a small status pill. It communicates the current development state without requiring the browser console.

The current status semantics are:

- `ready` — no current DevTools error count and no active build update;
- `building` — the most recent build event is an update;
- `N errors` — runtime/build diagnostic errors or error-level quick-audit issues are present.

Click the pill to open the inspector.

## Keyboard shortcut

Use:

```text
Ctrl/Cmd + Shift + .
```

to open or close the panel.

When the element picker is active, `Escape` cancels picking.

## Refresh

The panel has a refresh action. Refresh reloads the development manifest and renders the latest bridge snapshot. HMR and build events also trigger a development-manifest refresh automatically.

The panel continues to work with runtime-only observations if the manifest endpoint is temporarily unavailable.

## Pick an element

Open the **Visual** tab and choose **Pick element**. Moving over a VX-managed node draws a DevTools-owned outline matching the element's current viewport rectangle. Selecting the element records its `data-vx-source` identifier and opens the Visual inspection for that source.

The picker:

- does not add application CSS classes;
- does not edit the selected element's inline styles;
- intercepts the selection pointer event only while picking;
- removes its listeners when selection ends, the panel closes, `Escape` is pressed, or DevTools is disposed.

## A useful debugging flow

For a rendering problem:

1. open DevTools;
2. inspect **Problems** for compiler/runtime errors;
3. inspect **Route** to verify route/layout/rendering policy;
4. inspect **Hydration** if the behavior differs between server HTML and client ownership;
5. pick the DOM node in **Visual** to inspect roles, VX CSS, tokens, and `.vx` source;
6. inspect **Reactivity** or **Data** when the problem depends on state/query/action execution;
7. use **Bundle** when the question is why a component participates in the graph.

## No production setup

Do not add DevTools to an application layout to "keep it available". Production isolation is a framework guarantee and manually mounting development tooling would defeat that boundary.
