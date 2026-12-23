# Architectural hotspot decomposition

P1-G.2 reduces production hotspot modules without changing public behavior.

The server render facade now delegates SSR markup/attribute/island/collection serialization to `render-markup.ts`. The service-worker facade delegates browser registration/update source generation to `service-worker-client.ts`. The Vite plugin delegates generated browser, edge and Node entry modules to `plugin-entry-modules.ts`.

Public entrypoints remain unchanged. A dedicated line-budget gate prevents these responsibilities from collapsing back into monolithic files. This cut intentionally does not mix feature work with refactoring.

The remaining large CLI governance and documentation portal generators are tracked separately and are not treated as completed by this cut.
