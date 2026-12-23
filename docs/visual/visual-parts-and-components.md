# Visual parts and components

VX component contracts can expose named Visual parts. A consumer can attach Visual roles to those parts without reaching into private DOM structure.

The compiler resolves part bindings with the same structural/semantic role rules as root widgets:

- at most one structural role;
- at most one semantic role;
- duplicate role use is rejected;
- dynamic part properties participate in generated component override contracts.

Each bound part receives its own deterministic generated class derived from the component Visual scope.

## Why parts matter

Visual parts let a component expose a stable styling boundary while preserving implementation freedom. A reusable component can change internal markup without asking consumers to target private CSS selectors.

## Component versus Visual module

A component module renders widgets and can declare component-facing Visual parts. A compiled Visual module renders no widgets and cannot declare component contract members; it only exports roles.

This distinction keeps reusable styling and reusable UI separate even though both use `.vx` modules.
