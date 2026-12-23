# Compiler troubleshooting

## `VX3004` unresolved custom component

You called isolated `lower()` on an AST whose view uses a custom/imported component. Resolve/compile the component graph with `compileComponentProject()`.

## TypeScript diagnostic differs from VX semantic diagnostic

The compiler intentionally has two layers. VX semantics own reactive/partition/component rules; TypeScript adds deeper expression/body typing. Some TypeScript codes are suppressed to prevent duplicate or false-positive diagnostics.

## Import works in TypeScript but not as a VX component

The component graph requires the alias/package entry to resolve to a safe `.vx` module. A normal `.ts` alias is not automatically a VX component module.

## Package integrity mismatch

A compiler-generated package manifest says the `.vx` file must have a particular integrity value, but bytes differ. Reinstall/rebuild the package rather than bypassing the integrity check.

## Compiler is slow on repeated checks

Ensure the caller is reusing the process where appropriate so the bounded TypeScript program cache can help. Avoid enabling full `tsCheck` for parser-only operations that do not need it.
