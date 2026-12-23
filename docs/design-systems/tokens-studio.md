# Tokens Studio / Figma Tokens

VX has a native Tokens Studio provider.

```ts
designSystemProvider: {
  format: 'tokens-studio',
  path: 'design/tokens.json',
  name: '@acme/design',
  version: '1.0.0',
  tokensStudioFormat: 'auto'
}
```

## Formats

```text
auto
legacy
dtcg
```

Legacy tokens use `value`, `type`, and optional `description`.

DTCG-shaped Tokens Studio payloads use `$value`, `$type`, and `$description`.

`auto` refuses a payload containing both legacy and DTCG token representations.

## Supported legacy type mapping

```text
color
dimension
sizing
spacing
borderRadius
borderWidth
fontFamilies / fontFamily
fontSizes / fontSize
fontWeights / fontWeight
lineHeights / lineHeight
letterSpacing
opacity
number
duration
cubicBezier
boxShadow
string
```

Composite shadow objects are not normalized by the provider; supported shadow input is a string.

## References

A value such as `{color.brand}` becomes an IR reference.

## Normalization

Token paths are normalized to the canonical namespace. Duplicate names after normalization fail.

## Boundary

Tokens Studio import is JSON payload import. Remote acquisition, credentials, cache, and trust are separate Core/Acquisition concerns.
