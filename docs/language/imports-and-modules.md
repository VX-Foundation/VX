# Static imports and VX modules

VX imports used by the component project graph are static. The language syntax supports a default binding or a named binding list.

```vx
#script
  import ProductCard from "./ProductCard.vx"
  import { formatPrice, catalogQuery as loadCatalog } from "./catalog.vx"
#end script
```

The module resolver accepts safe relative `.vx` paths, TypeScript `baseUrl`/`paths` aliases that resolve to `.vx`, and installed VX package exports discovered through the VX package contract. URL-like specifiers, query/hash fragments, absolute paths, backslashes, NULs, and boundary escapes are rejected.

## Import shape by module kind

- `component` modules: default import only.
- `headless` modules: named imports of exported declarations.
- `visual` modules: named imports of exported Visual roles.
- `interop` is represented in the shared component IR and may be supplied by interoperability infrastructure; normal local `.vx` classification produces component/headless/visual.

## Server modules

A `.vx` file may import an ordinary TypeScript or JavaScript module of the project (`.ts`, `.mts`, `.js`, `.mjs`) to use it in server code:

```vx
#script
  import { saveNote } from "../lib/notes.ts"

  server action save(text: String): Any {
    return await saveNote(text)
  }
#end script
```

The import is written with the file's real extension and must stay inside the project. Its bindings exist only in the server build: they may be used by `server action`, `server query` and other `server` declarations, and using one in client state, a client action or the view is the `VX_SERVER_MODULE_CLIENT_USE` error. Nothing from the module is sent to the browser. A default binding and a named list are written as two import lines.

The component resolver does not treat arbitrary local `.js` or `.ts` as VX component graph modules. Local React `.tsx`/`.jsx`, Vue `.vue`, and Svelte `.svelte` default imports are recognized as external-component handles only when rendered through the official `External` boundary; their source is compiled by the native framework toolchain, not as VX.
