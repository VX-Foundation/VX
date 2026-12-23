# Component contract extraction

`extractComponentContract()` creates an immutable public contract from one parsed module.

A component contract records:

```text
id
name
filePath
kind
generics
props
outputs
content
parts
forwarding
headless exports
visual exports
```

A script `model` contributes both a prop-like model contract and an output contract. Props record whether they are required, their default expression, side, and model metadata. `export` declarations eligible for headless modules become `HeadlessExportContract` values.

The contract ID is derived from the module file path using the shared content/hash helper. Contract extraction does not itself validate all use sites; `validateComponentModule()` and view/component validation operate with the full resolved project context.
