# Design System IR v1

`DesignSystemIR` is the canonical declarative contract between importers/plugins and the VX host.

## Identity

```ts
{
  schema: 'https://vx.veellv.tech/schemas/design-system/v1',
  schemaVersion: 1,
  name: '@acme/design',
  version: '1.0.0',
  tokens: {}
}
```

The parser uses strict shape validation, safe object-key policy, bounded collection sizes, and deterministic canonicalization.

## Top-level fields

```text
schema
schemaVersion
name
version
tokens
aliases?
themes?
variants?
breakpoints?
roles?
components?
assets?
```

Unknown or unsafe document structures are diagnostics/errors.

## Token kinds

IR v1 exposes:

```text
color
dimension
number
font-family
font-size
font-weight
line-height
letter-spacing
duration
easing
shadow
radius
border-width
opacity
z-index
breakpoint
string
```

There is no boolean token kind.

## Provider identity versus design identity

Provider metadata identifies the importer, while IR separately identifies the design system using `name` and `version`.

A lock binds both provider/source identity and semantic design-system identity.
