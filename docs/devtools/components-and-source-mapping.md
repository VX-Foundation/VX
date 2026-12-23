# Components and `.vx` source mapping

The Components and Visual inspectors connect the live browser DOM to compiler-owned VX source identities and to the development component manifest.

## Compiler markers

VX-managed DOM nodes can carry markers such as:

```text
data-vx-source
data-vx-widget
data-vx-role
data-vx-layout
data-vx-state
```

`data-vx-source` is the key source identity used by the inspector. Client and SSR code generation qualify source IDs with component identity so source markers do not collide simply because two components contain nodes at the same local source position.

## Source locations

A `DevtoolsViewSource` records:

- source ID;
- source kind: `widget | text | if | when | collection`;
- `.vx` file;
- start line/column and optional offset;
- end line/column and optional offset;
- optional generated line range.

`sourceIndex()` creates the source-ID → component/location lookup used by DOM and accessibility inspection.

## Mounted tree

`inspectDOM()` gives each mounted element an opaque `id` that stays with that element across scans and DOM reordering. Repeated rows have distinct IDs and can share a `sourceId`. Use `sourceId` to look up the original `.vx` location.

`inspectDOM()` scans VX-managed nodes under a root and records:

- DOM tag;
- widget name when available;
- source ID and `.vx` location;
- owning component manifest record;
- Visual layout role;
- semantic role;
- state marker;
- short leaf text when useful;
- depth relative to other marked VX nodes.

This produces an inspection tree from the DOM actually mounted in the browser, not only from static imports.

## Compiled component graph

The development manifest separately records the compiled graph:

```text
component
  id/name/file/kind
  interactive
  dependencies
  queries
  cache
  sourceBytes
  cssBytes
  sources
```

The Components experience can therefore distinguish "compiled into the application graph" from "currently mounted in the DOM".

## Why a component is included

`componentInclusionReasons()` explains current graph participation using facts available in the manifest. Reasons currently include:

- page for a route;
- layout inherited by a route;
- loading/error/not-found route boundary;
- imported by another component;
- contains client-interactive behavior;
- owns fragment cache policy.

Multiple reasons may apply to one component.

## Size semantics

`sourceBytes` and `cssBytes` are development graph measurements. They are useful for local comparison and explaining graph participation, but they are **not** advertised as final compressed production transfer sizes.

Production chunk/transfer analysis belongs to production bundle analysis.
